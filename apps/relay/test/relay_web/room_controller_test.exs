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

  test "a guest can wait for approval" do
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
  end

  test "a guest gives a sealed avatar, the host takes it, and the relay drops the bytes" do
    conn = build_conn()
    {created, guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    host = %{"hostSecret" => created["hostSecret"]}
    cipher = :crypto.strong_rand_bytes(4096)

    # Only an accepted guest gives an avatar. The host and an unknown secret do not.
    assert put_avatar(conn, room, "unknown", cipher).status == 403
    assert put_avatar(conn, room, created["participantSecret"], cipher).status == 403
    assert post_json(conn, "#{room}/knocks", host)["avatars"] == %{}

    stored = put_avatar(conn, room, secret, cipher)
    assert stored["stored"] == true
    assert Relay.AvatarStore.used_bytes() == 4096
    assert post_json(conn, "#{room}/knocks", host)["avatars"] == %{guest => stored["avatarId"]}

    # Only the host reads it, as raw bytes.
    assert post_json(conn, "#{room}/avatar/read", %{"hostSecret" => "wrong", "participantId" => guest}).status == 403
    read = post_raw(conn, "#{room}/avatar/read", Map.put(host, "participantId", guest))
    assert read.status == 200
    assert read.resp_body == cipher
    assert get_resp_header(read, "cache-control") == ["no-store"]

    # The host has the avatar: the bytes go, and the guest still shares it.
    assert post_json(conn, "#{room}/avatar/done", Map.merge(host, %{"participantId" => guest, "avatarId" => "other"})).status == 404
    done = post_json(conn, "#{room}/avatar/done", Map.merge(host, %{"participantId" => guest, "avatarId" => stored["avatarId"]}))
    assert done["done"] == true
    assert Relay.AvatarStore.used_bytes() == 0
    assert post_raw(conn, "#{room}/avatar/read", Map.put(host, "participantId", guest)).status == 404
    assert post_json(conn, "#{room}/knocks", host)["avatars"] == %{guest => stored["avatarId"]}

    # A new avatar replaces the old one and has a new ID.
    again = put_avatar(conn, room, secret, cipher)
    assert again["avatarId"] != stored["avatarId"]
    assert Relay.AvatarStore.used_bytes() == 4096

    # The guest takes it back.
    assert post_json(conn, "#{room}/avatar/remove", %{"participantSecret" => secret})["removed"] == true
    assert Relay.AvatarStore.used_bytes() == 0
    assert post_json(conn, "#{room}/knocks", host)["avatars"] == %{}
  end

  test "the avatar of a guest goes with the guest and with the room" do
    conn = build_conn()
    {created, guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    host = %{"hostSecret" => created["hostSecret"]}

    assert put_avatar(conn, room, secret, "cipher")["stored"] == true
    assert Relay.AvatarStore.used_bytes() == 6
    assert post_json(conn, "#{room}/remove", Map.put(host, "participantId", guest))["removed"] == true
    assert Relay.AvatarStore.used_bytes() == 0

    {created, _guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    assert put_avatar(conn, room, secret, "cipher")["stored"] == true
    assert post_json(conn, "#{room}/close", %{"hostSecret" => created["hostSecret"]})["closed"] == true
    assert Relay.AvatarStore.used_bytes() == 0
  end

  test "an avatar over the budget of the relay gets 507, and one over the size limit gets 413" do
    conn = build_conn()
    {created, _guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    Application.put_env(:relay, :avatar_budget_bytes, 8)
    on_exit(fn -> Application.delete_env(:relay, :avatar_budget_bytes) end)

    assert put_avatar(conn, room, secret, "123456789").status == 507
    assert Relay.AvatarStore.used_bytes() == 0
    assert put_avatar(conn, room, secret, "12345678")["stored"] == true

    assert Relay.AvatarStore.reserve(Relay.AvatarStore.max_bytes() + 1) == {:error, :avatar_too_large}
    assert Relay.AvatarStore.reserve(0) == {:error, :avatar_too_large}
    assert Relay.AvatarStore.put("") == {:error, :avatar_too_large}
  end

  test "the room does not keep the bytes of an avatar that the host has" do
    conn = build_conn()
    {created, guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    host = %{"hostSecret" => created["hostSecret"]}
    [{pid, _}] = Registry.lookup(Relay.Registry, created["roomId"])
    held = fn ->
      {:binary, binaries} = Process.info(pid, :binary)
      Enum.reduce(binaries, 0, fn {_id, size, _refs}, total -> total + size end)
    end

    stored = put_avatar(conn, room, secret, :crypto.strong_rand_bytes(4 * 1024 * 1024))
    assert held.() >= 4 * 1024 * 1024
    done = post_json(conn, "#{room}/avatar/done", Map.merge(host, %{"participantId" => guest, "avatarId" => stored["avatarId"]}))
    assert done["done"] == true
    # The room process has no more hold of the 4 MiB, not only the count of the store.
    assert held.() < 1024 * 1024

    put_avatar(conn, room, secret, :crypto.strong_rand_bytes(4 * 1024 * 1024))
    assert post_json(conn, "#{room}/avatar/remove", %{"participantSecret" => secret})["removed"] == true
    assert held.() < 1024 * 1024
  end

  test "a participant that sends a new offer loses its old connection and its channel" do
    # The connection process of "a" is gone, as after a failed try. The close of it must not stop the room.
    gone = spawn(fn -> :ok end)
    ref = Process.monitor(gone)
    assert_receive {:DOWN, ^ref, :process, ^gone, _reason}
    other = self()
    channel_a = make_ref()
    channel_b = make_ref()
    state = %{pcs: %{"a" => gone, "b" => other}, channel_refs: %{channel_a => "a", channel_b => "b"}}

    assert Relay.Transport.ExWebRTC.drop_connection(state, "a") == %{pcs: %{"b" => other}, channel_refs: %{channel_b => "b"}}
    assert Relay.Transport.ExWebRTC.drop_connection(state, "none") == state
  end

  test "a room that its host does not read any more ends" do
    conn = build_conn()
    {created, _guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    assert put_avatar(conn, room, secret, "cipher")["stored"] == true
    [{pid, _}] = Registry.lookup(Relay.Registry, created["roomId"])
    ref = Process.monitor(pid)

    # A host that read the join requests a moment ago keeps the room.
    assert post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]})["guests"] != nil
    send(pid, :check_host)
    refute_receive {:DOWN, ^ref, :process, ^pid, _reason}, 100

    # No read for the host time: the room ends, with its code and the avatar bytes.
    :sys.replace_state(pid, fn state -> %{state | host_seen_at: state.host_seen_at - Relay.RoomServer.host_ttl_ms()} end)
    send(pid, :check_host)
    assert_receive {:DOWN, ^ref, :process, ^pid, :normal}, 1000
    assert post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]}).status == 404
    assert Relay.AvatarStore.used_bytes() == 0
  end

  test "the relay reads an avatar only when it knows the size and the size is the size of the body" do
    conn = build_conn()
    {created, guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    upload = fn headers, body ->
      Enum.reduce(headers, conn, fn {key, value}, conn -> put_req_header(conn, key, value) end)
      |> put_req_header("content-type", "application/octet-stream")
      |> put_req_header("x-participant-secret", secret)
      |> post("#{room}/avatar", body)
    end

    # A size over the limit gets 413 before the relay reads the body.
    assert upload.([{"content-length", Integer.to_string(Relay.AvatarStore.max_bytes() + 1)}], "x").status == 413
    # A body that is not as long as its header says is not an avatar, and the store gets its bytes back.
    assert upload.([{"content-length", "9"}], "cipher").status == 400
    assert upload.([{"content-length", "3"}], "cipher").status == 400
    assert Relay.AvatarStore.used_bytes() == 0
    assert post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]})["avatars"] == %{}

    # The data stays in its parts, and the host reads the same bytes.
    {:ok, blob} = Relay.AvatarStore.put(["ci", "ph", ["er"]])
    assert {:ok, %{"stored" => true}} = Relay.RoomServer.put_avatar(created["roomId"], secret, blob)
    assert Relay.AvatarStore.used_bytes() == 6
    read = post_raw(conn, "#{room}/avatar/read", %{"hostSecret" => created["hostSecret"], "participantId" => guest})
    assert read.resp_body == "cipher"
  end

  test "an avatar that the host did not take goes after the TTL" do
    refute Relay.AvatarStore.expired?(0, Relay.AvatarStore.ttl_ms() - 1)
    assert Relay.AvatarStore.expired?(0, Relay.AvatarStore.ttl_ms())

    conn = build_conn()
    {created, _guest, secret} = room_with_guest(conn)
    room = "/api/rooms/#{created["roomId"]}"
    assert put_avatar(conn, room, secret, "cipher")["stored"] == true

    # The sweep keeps an avatar that is not old.
    [{pid, _}] = Registry.lookup(Relay.Registry, created["roomId"])
    send(pid, :sweep_avatars)
    assert map_size(post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]})["avatars"]) == 1

    # It drops one that is older than the TTL.
    :sys.replace_state(pid, fn state ->
      update_in(state.participants, fn participants ->
        Map.new(participants, fn
          {id, %{avatar: %{} = avatar} = participant} -> {id, %{participant | avatar: %{avatar | stored_at: 0}}}
          other -> other
        end)
      end)
    end)

    send(pid, :sweep_avatars)
    assert post_json(conn, "#{room}/knocks", %{"hostSecret" => created["hostSecret"]})["avatars"] == %{}
    assert Relay.AvatarStore.used_bytes() == 0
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

    assert post_json(conn, "#{room}/knocks", host) == %{"knocks" => [], "guests" => [], "avatars" => %{}}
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

  # A room with one accepted guest: the reply of the room, the guest ID, and the participant secret of the guest.
  defp room_with_guest(conn) do
    created = post_json(conn, "/api/rooms", %{"name" => "host"})
    knocked = post_json(conn, "/api/rooms/#{created["roomId"]}/knock", %{"name" => "guest", "linkSecret" => created["linkSecret"]})

    approved =
      post_json(conn, "/api/rooms/#{created["roomId"]}/approve", %{
        "hostSecret" => created["hostSecret"],
        "participantId" => knocked["participantId"]
      })

    # The room and its avatar bytes go at the end of the test, so each test starts with a count of 0.
    on_exit(fn -> Relay.RoomServer.close(created["roomId"], created["hostSecret"]) end)
    {created, knocked["participantId"], approved["participantSecret"]}
  end

  defp put_avatar(conn, room, secret, bytes) do
    conn =
      conn
      |> put_req_header("content-type", "application/octet-stream")
      |> put_req_header("x-participant-secret", secret)
      |> put_req_header("content-length", Integer.to_string(byte_size(bytes)))
      |> post("#{room}/avatar", bytes)

    if conn.status in 200..299, do: Jason.decode!(conn.resp_body), else: conn
  end

  defp post_raw(conn, path, body) do
    conn
    |> put_req_header("content-type", "application/json")
    |> post(path, Jason.encode!(body))
  end

  defp post_json(conn, path, body) do
    conn =
      conn
      |> put_req_header("content-type", "application/json")
      |> post(path, Jason.encode!(body))

    if conn.status in 200..299, do: Jason.decode!(conn.resp_body), else: conn
  end
end
