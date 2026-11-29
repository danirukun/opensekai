defmodule RelayWeb.RoomControllerTest do
  use ExUnit.Case, async: false

  import Plug.Conn
  import Phoenix.ConnTest

  @endpoint RelayWeb.Endpoint

  test "knock has no secret and signal is rejected until approval" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})
    assert created["participantSecret"]
    refute Map.has_key?(created, "poseKey")

    knocked = post_json(conn, "/api/rooms/#{created["roomId"]}/knock", %{"name" => "guest", "linkSecret" => created["linkSecret"]})
    assert knocked["status"] == "pending"
    refute Map.has_key?(knocked, "participantSecret")

    denied =
      post_json(conn, "/api/rooms/#{created["roomId"]}/signal", %{
        "description" => %{"type" => "offer", "sdp" => "v=0"}
      })

    assert denied.status == 403

    approved =
      post_json(conn, "/api/rooms/#{created["roomId"]}/approve", %{
        "hostSecret" => created["hostSecret"],
        "participantId" => knocked["participantId"]
      })

    assert approved["participantSecret"]
    refute Map.has_key?(approved, "poseKey")

    livekit =
      post_json(conn, "/api/rooms/#{created["roomId"]}/livekit", %{
        "participantSecret" => knocked["participantId"]
      })

    assert livekit.status == 403
  end

  test "fanout returns the same bytes for the other approved participant" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})

    knocked = post_json(conn, "/api/rooms/#{created["roomId"]}/knock", %{"name" => "guest", "linkSecret" => created["linkSecret"]})

    approved =
      post_json(conn, "/api/rooms/#{created["roomId"]}/approve", %{
        "hostSecret" => created["hostSecret"],
        "participantId" => knocked["participantId"]
      })

    assert approved["participantSecret"]

    body =
      post_json(conn, "/api/rooms/#{created["roomId"]}/fanout", %{
        "hostSecret" => created["hostSecret"],
        "fromId" => created["participantId"],
        "bytes" => Base.encode64(<<9, 9, 9>>)
      })

    [delivery] = body["deliveries"]
    assert delivery["participantId"] == knocked["participantId"]
    assert Base.decode64!(delivery["bytes"]) == <<9, 9, 9>>
  end

  test "livekit without configuration is unconfigured" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})

    result =
      post_json(conn, "/api/rooms/#{created["roomId"]}/livekit", %{
        "participantSecret" => created["participantSecret"]
      })

    assert result.status == 503
  end

  test "an avatar stays until the room is gone and a guest can wait for approval" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})
    knocked = post_json(conn, "/api/rooms/#{created["roomId"]}/knock", %{"name" => "guest", "linkSecret" => created["linkSecret"]})
    waiting = post_json(conn, "/api/rooms/#{created["roomId"]}/wait", %{
      "participantId" => knocked["participantId"],
      "waitSecret" => knocked["waitSecret"]
    })
    assert waiting["status"] == "pending"

    approved = post_json(conn, "/api/rooms/#{created["roomId"]}/approve", %{
      "hostSecret" => created["hostSecret"],
      "participantId" => knocked["participantId"]
    })
    ready = post_json(conn, "/api/rooms/#{created["roomId"]}/wait", %{
      "participantId" => knocked["participantId"],
      "waitSecret" => knocked["waitSecret"]
    })
    assert ready["participantSecret"] == approved["participantSecret"]

    stored = post_json(conn, "/api/rooms/#{created["roomId"]}/avatar", %{
      "participantSecret" => approved["participantSecret"],
      "bytes" => Base.encode64("cipher")
    })
    assert stored["stored"] == true
    read = post_json(conn, "/api/rooms/#{created["roomId"]}/avatar/read", %{"hostSecret" => created["hostSecret"]})
    assert Base.decode64!(read["bytes"]) == "cipher"
  end

  test "a join request with the invite link needs the link secret" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})
    room = "/api/rooms/#{created["roomId"]}/knock"

    assert post_json(conn, room, %{"name" => "guest"}).status == 403
    assert post_json(conn, room, %{"name" => "guest", "linkSecret" => String.duplicate("0", 32)}).status == 403

    knocked = post_json(conn, room, %{"name" => "guest", "linkSecret" => created["linkSecret"]})
    assert knocked["status"] == "pending"
    assert knocked["roomId"] == created["roomId"]
    # The guest learns which participant is the host, for the motion that the host shares.
    assert knocked["hostParticipantId"] == created["participantId"]
  end

  test "a join request with the room code finds the room and waits for the host" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host", "roomCode" => "QA7Z"})
    assert created["roomCode"] == "QA7Z"

    # A person types the code, so the case does not matter.
    knocked = post_json(conn, "/api/rooms/code/qa7z/knock", %{"name" => "guest"})
    assert knocked["status"] == "pending"
    assert knocked["roomId"] == created["roomId"]
    refute Map.has_key?(knocked, "participantSecret")

    listed = post_json(conn, "/api/rooms/#{created["roomId"]}/knocks", %{"hostSecret" => created["hostSecret"]})
    assert Enum.map(listed["knocks"], & &1["participantId"]) == [knocked["participantId"]]

    assert post_json(conn, "/api/rooms/code/ZZZ9/knock", %{"name" => "guest"}).status == 404
    assert post_json(conn, "/api/rooms/code/toolong/knock", %{"name" => "guest"}).status == 404
  end

  test "each room has its own code" do
    conn = build_conn()
    first = post_json(conn, "/api/rooms", %{"name" => "host", "roomCode" => "DUPE"})
    second = post_json(conn, "/api/rooms", %{"name" => "host", "roomCode" => "DUPE"})
    none = post_json(conn, "/api/rooms", %{"name" => "host"})

    assert first["roomCode"] == "DUPE"
    assert Relay.Collab.room_code_ok?(second["roomCode"])
    assert second["roomCode"] != "DUPE"
    assert Relay.Collab.room_code_ok?(none["roomCode"])

    knocked = post_json(conn, "/api/rooms/code/DUPE/knock", %{"name" => "guest"})
    assert knocked["roomId"] == first["roomId"]
  end

  test "a guest leaves, the host removes a guest, and the host refuses a request" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host"})
    room = "/api/rooms/#{created["roomId"]}"
    host = %{"hostSecret" => created["hostSecret"]}
    join = fn name -> post_json(conn, "#{room}/knock", %{"name" => name, "linkSecret" => created["linkSecret"]}) end
    accept = fn guest -> post_json(conn, "#{room}/approve", Map.put(host, "participantId", guest["participantId"])) end
    wait = fn guest -> post_json(conn, "#{room}/wait", Map.take(guest, ["participantId", "waitSecret"])) end

    aki = join.("Aki")
    xiu = join.("Xiu")
    mio = join.("Mio")
    assert accept.(aki)["participantSecret"]
    assert accept.(xiu)["participantSecret"]

    listed = post_json(conn, "#{room}/knocks", host)
    assert Enum.sort(listed["guests"]) == Enum.sort([aki["participantId"], xiu["participantId"]])
    assert Enum.map(listed["knocks"], & &1["participantId"]) == [mio["participantId"]]

    # A guest needs its own wait secret to leave.
    assert post_json(conn, "#{room}/leave", %{"participantId" => aki["participantId"], "waitSecret" => xiu["waitSecret"]}).status == 403
    assert post_json(conn, "#{room}/leave", Map.take(aki, ["participantId", "waitSecret"]))["left"] == true
    assert wait.(aki).status == 403

    # Only the host removes a guest or refuses a request, and the host does not remove itself.
    assert post_json(conn, "#{room}/remove", %{"hostSecret" => "wrong", "participantId" => xiu["participantId"]}).status == 403
    assert post_json(conn, "#{room}/remove", Map.put(host, "participantId", created["participantId"])).status == 404
    assert post_json(conn, "#{room}/remove", Map.put(host, "participantId", xiu["participantId"]))["removed"] == true
    assert post_json(conn, "#{room}/remove", Map.put(host, "participantId", mio["participantId"]))["removed"] == true
    assert wait.(xiu).status == 403
    assert wait.(mio).status == 403

    assert post_json(conn, "#{room}/knocks", host) == %{"knocks" => [], "guests" => []}
  end

  test "the host closes the room, and the room and its code are gone" do
    conn = build_conn()
    created = post_json(conn, "/api/rooms", %{"name" => "host", "roomCode" => "CL0S"})
    room = "/api/rooms/#{created["roomId"]}"
    guest = post_json(conn, "#{room}/knock", %{"name" => "guest", "linkSecret" => created["linkSecret"]})

    assert post_json(conn, "#{room}/close", %{"hostSecret" => "wrong"}).status == 403
    assert post_json(conn, "#{room}/close", %{"hostSecret" => created["hostSecret"]})["closed"] == true

    assert post_json(conn, "#{room}/wait", Map.take(guest, ["participantId", "waitSecret"])).status == 404
    assert post_json(conn, "/api/rooms/code/CL0S/knock", %{"name" => "guest"}).status == 404
    # The supervisor does not start the closed room again.
    Process.sleep(50)
    assert post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]}).status == 404
  end

  defp post_json(conn, path, body) do
    conn =
      conn
      |> put_req_header("content-type", "application/json")
      |> post(path, Jason.encode!(body))

    if conn.status in 200..299, do: Jason.decode!(conn.resp_body), else: conn
  end
end
