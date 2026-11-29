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

  def avatar_put(conn, %{"id" => id, "participantSecret" => secret, "bytes" => bytes})
      when is_binary(bytes) do
    case Base.decode64(bytes) do
      {:ok, raw} -> reply(conn, Relay.RoomServer.put_avatar(id, secret, raw))
      :error -> error(conn, 400, :bad_avatar)
    end
  end

  def avatar_put(conn, _params), do: error(conn, 400, :bad_avatar)

  def avatar_get(conn, %{"id" => id, "hostSecret" => secret}) do
    reply(conn, Relay.RoomServer.get_avatar(id, secret))
  end

  def avatar_get(conn, _params), do: error(conn, 403, :forbidden)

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
