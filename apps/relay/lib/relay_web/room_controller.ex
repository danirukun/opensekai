defmodule RelayWeb.RoomController do
  use Phoenix.Controller, formats: [:json]

  def create(conn, %{"name" => name} = params) when is_binary(name) do
    with {:ok, key} <- Relay.Collab.public_key(Map.get(params, "hostPublicKey")) do
      case Relay.RoomServer.create(name, Map.get(params, "roomCode"), key) do
        {:ok, body} -> json(conn, body)
        {:error, :bad_room_code} -> error(conn, 400, :bad_room_code)
        {:error, reason} -> error(conn, 500, reason)
      end
    else
      :error -> error(conn, 400, :bad_public_key)
    end
  end

  def create(conn, _params), do: error(conn, 400, :bad_request)

  def knock(conn, %{"id" => id, "name" => name} = params) do
    case Relay.Collab.public_key(Map.get(params, "publicKey")) do
      {:ok, key} -> reply(conn, Relay.RoomServer.knock(id, name, key, Map.get(params, "linkSecret")))
      :error -> error(conn, 400, :bad_public_key)
    end
  end

  def knock(conn, _params), do: error(conn, 400, :bad_request)

  def knock_code(conn, %{"code" => code, "name" => name} = params)
      when is_binary(code) and is_binary(name) do
    code = String.upcase(code)

    with true <- Relay.Collab.room_code_ok?(code),
         {:ok, key} <- Relay.Collab.public_key(Map.get(params, "publicKey")) do
      reply(conn, Relay.RoomServer.knock_by_code(code, name, key))
    else
      false -> error(conn, 404, :not_found)
      :error -> error(conn, 400, :bad_public_key)
    end
  end

  def knock_code(conn, _params), do: error(conn, 400, :bad_request)

  def knocks(conn, %{"id" => id, "hostSecret" => secret}) do
    reply(conn, Relay.RoomServer.knocks(id, secret))
  end

  def knocks(conn, _params), do: error(conn, 403, :forbidden)

  def approve(conn, %{"id" => id, "hostSecret" => secret, "participantId" => participant_id}) do
    reply(conn, Relay.RoomServer.approve(id, secret, participant_id))
  end

  def approve(conn, _params), do: error(conn, 400, :bad_request)

  def signal(conn, %{"id" => id, "participantSecret" => secret} = params) do
    reply(conn, Relay.RoomServer.signal(id, secret, Map.drop(params, ["id", "participantSecret"])))
  end

  def signal(conn, _params), do: error(conn, 403, :not_approved)

  def livekit(conn, %{"id" => id, "participantSecret" => secret}) do
    reply(conn, Relay.RoomServer.livekit(id, secret))
  end

  def livekit(conn, _params), do: error(conn, 403, :not_approved)

  def fanout(conn, %{"id" => id, "hostSecret" => secret, "fromId" => from_id, "bytes" => bytes})
      when is_binary(bytes) do
    reply(conn, Relay.RoomServer.fanout_preview(id, secret, from_id, Base.decode64!(bytes)))
  end

  def fanout(conn, _params), do: error(conn, 400, :bad_request)

  def wait(conn, %{"id" => id, "participantId" => participant_id, "waitSecret" => wait_secret})
      when is_binary(participant_id) and is_binary(wait_secret) do
    reply(conn, Relay.RoomServer.wait(id, participant_id, wait_secret))
  end

  def wait(conn, _params), do: error(conn, 403, :forbidden)

  def wrap(conn, %{"id" => id, "hostSecret" => secret, "participantId" => participant_id, "wrappedKey" => wrapped})
      when is_binary(participant_id) and is_binary(wrapped) do
    reply(conn, Relay.RoomServer.put_wrap(id, secret, participant_id, wrapped))
  end

  def wrap(conn, _params), do: error(conn, 403, :forbidden)

  # The body is the sealed avatar as raw bytes. The participant secret is in a header, because the body is not JSON.
  # The relay reads the body only for a guest of the room, and only after the store has room for its size.
  def avatar_put(conn, %{"id" => id}) do
    with [secret] <- get_req_header(conn, "x-participant-secret"),
         true <- Relay.RoomServer.guest?(id, secret),
         {:ok, size} <- content_length(conn),
         :ok <- Relay.AvatarStore.reserve(size) do
      case read_avatar(conn, size, [], 0) do
        {:ok, data, conn} ->
          result = Relay.RoomServer.put_avatar(id, secret, Relay.AvatarStore.blob(data, size))
          if not match?({:ok, _}, result), do: Relay.AvatarStore.release(size)
          reply(conn, result)

        {:error, conn} ->
          Relay.AvatarStore.release(size)
          error(conn, 400, :bad_avatar)
      end
    else
      :no_length -> error(conn, 411, :length_required)
      {:error, reason} -> reply(conn, {:error, reason})
      _ -> error(conn, 403, :not_approved)
    end
  end

  defp content_length(conn) do
    with [value] <- get_req_header(conn, "content-length"),
         {size, ""} <- Integer.parse(value) do
      {:ok, size}
    else
      _ -> :no_length
    end
  end

  def avatar_get(conn, %{"id" => id, "hostSecret" => secret, "participantId" => participant_id})
      when is_binary(participant_id) do
    reply(conn, Relay.RoomServer.get_avatar(id, secret, participant_id))
  end

  def avatar_get(conn, _params), do: error(conn, 403, :forbidden)

  def avatar_done(conn, %{"id" => id, "hostSecret" => secret, "participantId" => participant_id, "avatarId" => avatar_id})
      when is_binary(participant_id) and is_binary(avatar_id) do
    reply(conn, Relay.RoomServer.avatar_done(id, secret, participant_id, avatar_id))
  end

  def avatar_done(conn, _params), do: error(conn, 403, :forbidden)

  def avatar_remove(conn, %{"id" => id, "participantSecret" => secret}) do
    reply(conn, Relay.RoomServer.remove_avatar(id, secret))
  end

  def avatar_remove(conn, _params), do: error(conn, 403, :not_approved)

  # Reads the body in parts and keeps the parts. The body must have the size that the store reserved.
  defp read_avatar(conn, size, parts, read) do
    case read_body(conn, length: 1_000_000, read_length: 1_000_000, read_timeout: 30_000) do
      {:ok, part, conn} ->
        if read + byte_size(part) == size, do: {:ok, Enum.reverse([part | parts]), conn}, else: {:error, conn}

      {:more, part, conn} ->
        read = read + byte_size(part)
        if read > size, do: {:error, conn}, else: read_avatar(conn, size, [part | parts], read)

      {:error, _reason} ->
        {:error, conn}
    end
  end

  def leave(conn, %{"id" => id, "participantId" => participant_id, "waitSecret" => wait_secret})
      when is_binary(participant_id) and is_binary(wait_secret) do
    reply(conn, Relay.RoomServer.leave(id, participant_id, wait_secret))
  end

  def leave(conn, _params), do: error(conn, 403, :forbidden)

  def remove(conn, %{"id" => id, "hostSecret" => secret, "participantId" => participant_id})
      when is_binary(participant_id) do
    reply(conn, Relay.RoomServer.remove(id, secret, participant_id))
  end

  def remove(conn, _params), do: error(conn, 403, :forbidden)

  def close(conn, %{"id" => id, "hostSecret" => secret}) do
    reply(conn, Relay.RoomServer.close(id, secret))
  end

  def close(conn, _params), do: error(conn, 403, :forbidden)

  def runtime(conn, _params) do
    {runtime, _wall} = :erlang.statistics(:runtime)
    json(conn, %{"erlangRuntimeMs" => runtime})
  end

  defp reply(conn, {:ok, body}) when is_map(body), do: json(conn, body)

  # A sealed avatar goes out in the parts in which it came, one part at a time. One send of the full data
  # would copy up to 256 MiB into the send queue of the socket, and a slow reader would not finish in its time.
  defp reply(conn, {:ok, {:bytes, parts}}) do
    conn =
      conn
      |> put_resp_content_type("application/octet-stream")
      |> put_resp_header("cache-control", "no-store")
      |> send_chunked(200)

    Enum.reduce_while(List.wrap(parts), conn, fn part, conn ->
      case chunk(conn, part) do
        {:ok, conn} -> {:cont, conn}
        {:error, _closed} -> {:halt, conn}
      end
    end)
  end

  defp reply(conn, {:ok, list}) when is_list(list) do
    json(conn, %{
      "deliveries" =>
        Enum.map(list, fn {id, bytes} ->
          %{"participantId" => id, "bytes" => Base.encode64(bytes)}
        end)
    })
  end

  defp reply(conn, {:error, :knock_expired}), do: error(conn, 410, :knock_expired)
  defp reply(conn, {:error, :bad_wrap}), do: error(conn, 400, :bad_wrap)
  defp reply(conn, {:error, :not_found}), do: error(conn, 404, :not_found)
  defp reply(conn, {:error, :not_approved}), do: error(conn, 403, :not_approved)
  defp reply(conn, {:error, :forbidden}), do: error(conn, 403, :forbidden)
  defp reply(conn, {:error, :room_full}), do: error(conn, 409, :room_full)
  defp reply(conn, {:error, :avatar_too_large}), do: error(conn, 413, :avatar_too_large)
  defp reply(conn, {:error, :relay_full}), do: error(conn, 507, :relay_full)
  defp reply(conn, {:error, :livekit_unconfigured}), do: error(conn, 503, :livekit_unconfigured)
  defp reply(conn, {:error, :livekit_cloud_refused}), do: error(conn, 403, :livekit_cloud_refused)
  defp reply(conn, {:error, reason}) do
    error(conn, 400, inspect(reason))
  end

  defp error(conn, status, reason) do
    conn
    |> put_status(status)
    |> json(%{"error" => inspect(reason)})
  end
end
