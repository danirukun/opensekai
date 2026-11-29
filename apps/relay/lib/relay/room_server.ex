defmodule Relay.RoomServer do
  @moduledoc false
  # A room that its host closed stays closed. A room that stopped with an error starts again.
  use GenServer, restart: :transient

  alias Relay.AvatarStore
  alias Relay.Fanout

  # A room without a host has no use. The host reads the join requests each 2 s while it has the room.
  # When no read came for this time, the host app is gone, and the room ends with its avatars and connections.
  @host_ttl_ms 5 * 60 * 1000
  @host_check_ms 60 * 1000

  def host_ttl_ms, do: @host_ttl_ms

  def start_link(opts) do
    id = Keyword.fetch!(opts, :id)
    GenServer.start_link(__MODULE__, opts, name: via(id))
  end

  def create(host_name, room_code \\ nil, host_public_key \\ nil)

  def create(host_name, room_code, host_public_key) when is_binary(host_name) do
    if room_code != nil and not Relay.Collab.room_code_ok?(room_code) do
      {:error, :bad_room_code}
    else
      create_room(host_name, room_code || Relay.Collab.room_code(), host_public_key, 8)
    end
  end

  # A room code names one room. When another room has the code, the relay makes a new code.
  defp create_room(_host_name, _room_code, _host_public_key, 0), do: {:error, :room_code_taken}

  defp create_room(host_name, room_code, host_public_key, tries) do
    id = random_id()
    host_secret = random_id()
    host_id = random_id()
    host_participant_secret = random_id()
    link_secret = link_secret()

    spec =
      {__MODULE__,
       [
         id: id,
         host_secret: host_secret,
         host_id: host_id,
         host_name: host_name,
         host_participant_secret: host_participant_secret,
         link_secret_hash: Relay.Collab.hash_secret(link_secret),
         room_code: room_code,
         host_public_key: host_public_key
       ]}

    case DynamicSupervisor.start_child(Relay.RoomSupervisor, spec) do
      {:ok, _pid} ->
        {:ok,
         %{
           "roomId" => id,
           "hostSecret" => host_secret,
           "participantId" => host_id,
           "participantSecret" => host_participant_secret,
           "linkSecret" => link_secret,
           "roomCode" => room_code
         }}

      {:error, {:shutdown, :room_code_taken}} ->
        create_room(host_name, Relay.Collab.room_code(), host_public_key, tries - 1)

      other ->
        other
    end
  end

  # A join request with the invite link: the room ID and the link secret.
  def knock(room_id, name, public_key \\ nil, link_secret \\ nil) when is_binary(name) do
    call(room_id, {:knock, name, public_key, {:link, link_secret}})
  end

  # A join request with the room code. The code has no secret, so the host approval is the only gate.
  def knock_by_code(code, name, public_key \\ nil) when is_binary(code) and is_binary(name) do
    case Registry.lookup(Relay.Registry, {:code, code}) do
      [{pid, _}] -> GenServer.call(pid, {:knock, name, public_key, :code})
      [] -> {:error, :not_found}
    end
  end

  def knocks(room_id, host_secret) do
    call(room_id, {:knocks, host_secret})
  end

  def approve(room_id, host_secret, participant_id) do
    call(room_id, {:approve, host_secret, participant_id})
  end

  def signal(room_id, participant_secret, message) do
    call(room_id, {:signal, participant_secret, message})
  end

  def livekit(room_id, participant_secret) do
    call(room_id, {:livekit, participant_secret})
  end

  def fanout_preview(room_id, host_secret, from_id, bytes) do
    call(room_id, {:fanout_preview, host_secret, from_id, bytes})
  end

  # True when the secret is the participant secret of a guest in the room. The relay asks before it reads an avatar.
  def guest?(room_id, secret) do
    call(room_id, {:guest?, secret})
  end

  # A guest gives its sealed avatar, as a blob of the avatar store. The participant secret names the guest.
  def put_avatar(room_id, secret, blob) when is_map(blob) do
    call(room_id, {:put_avatar, secret, blob})
  end

  # A guest takes its avatar back.
  def remove_avatar(room_id, secret) do
    call(room_id, {:remove_avatar, secret})
  end

  # The host has the avatar of a guest, so the relay drops the bytes.
  def avatar_done(room_id, host_secret, participant_id, avatar_id) do
    call(room_id, {:avatar_done, host_secret, participant_id, avatar_id})
  end

  def wait(room_id, participant_id, wait_secret) do
    call(room_id, {:wait, participant_id, wait_secret})
  end

  def put_wrap(room_id, host_secret, participant_id, wrapped) when is_binary(wrapped) do
    call(room_id, {:put_wrap, host_secret, participant_id, wrapped})
  end

  def get_avatar(room_id, host_secret, participant_id) do
    call(room_id, {:get_avatar, host_secret, participant_id})
  end

  # A guest leaves the room, or takes back a join request. The wait secret names the guest.
  def leave(room_id, participant_id, wait_secret) do
    call(room_id, {:leave, participant_id, wait_secret})
  end

  # The host removes a guest, or refuses a join request.
  def remove(room_id, host_secret, participant_id) do
    call(room_id, {:remove, host_secret, participant_id})
  end

  # The host closes the room. The room process stops, and its code, keys, and avatar go with it.
  def close(room_id, host_secret) do
    call(room_id, {:close, host_secret})
  end

  def via(id), do: {:via, Registry, {Relay.Registry, id}}

  @impl true
  def init(opts) do
    host = %{
      name: Keyword.fetch!(opts, :host_name),
      role: :host,
      status: :approved,
      secret: Keyword.fetch!(opts, :host_participant_secret),
      wait_secret: nil,
      wrapped_key: nil,
      avatar: nil
    }

    code = Keyword.get(opts, :room_code)

    # The code names the room in the registry, so a guest can find the room with the code only.
    case code && Registry.register(Relay.Registry, {:code, code}, nil) do
      {:error, _taken} ->
        {:stop, {:shutdown, :room_code_taken}}

      _registered ->
        Process.send_after(self(), :check_host, @host_check_ms)

        {:ok,
         %{
           host_seen_at: System.monotonic_time(:millisecond),
           id: Keyword.fetch!(opts, :id),
           host_secret: Keyword.fetch!(opts, :host_secret),
           participants: %{Keyword.fetch!(opts, :host_id) => host},
           pcs: %{},
           channel_refs: %{},
           link_secret_hash: Keyword.fetch!(opts, :link_secret_hash),
           room_code: code,
           host_public_key: Keyword.get(opts, :host_public_key)
         }}
    end
  end

  @impl true
  def handle_call({:knock, name, public_key, proof}, _from, state) do
    cond do
      not proof_ok?(proof, state) ->
        {:reply, {:error, :forbidden}, state}

      # A request that ended does not hold a place in the room.
      Enum.count(state.participants, fn {_id, participant} -> not expired_knock?(participant) end) >=
          Fanout.room_cap() ->
        {:reply, {:error, :room_full}, state}

      true ->
        knock_reply(name, public_key, state)
    end
  end

  def handle_call({:knocks, host_secret}, _from, state) do
    if host_secret != state.host_secret do
      {:reply, {:error, :forbidden}, state}
    else
      now = System.system_time(:millisecond)

      knocks =
        state.participants
        |> Enum.flat_map(fn {id, participant} ->
          if participant.status == :pending and Relay.Collab.knock_open?(participant.knocked_at, now) do
            [
              %{
                "participantId" => id,
                "name" => participant.name,
                "knockedAt" => participant.knocked_at,
                "publicKey" => encode_key(participant.public_key)
              }
            ]
          else
            []
          end
        end)

      # The guests in the room, so that the host sees when a guest left.
      guests =
        for {id, %{role: :guest, status: :approved}} <- state.participants, do: id

      # The avatar that each guest shares. The host takes one that it does not have.
      avatars =
        for {id, %{role: :guest, status: :approved, avatar: %{id: avatar_id}}} <- state.participants,
            into: %{},
            do: {id, avatar_id}

      state = %{state | host_seen_at: System.monotonic_time(:millisecond)}
      {:reply, {:ok, %{"knocks" => knocks, "guests" => guests, "avatars" => avatars}}, state}
    end
  end

  def handle_call({:leave, participant_id, wait_secret}, _from, state) do
    case state.participants do
      %{^participant_id => %{role: :guest, wait_secret: ^wait_secret}} ->
        {:reply, {:ok, %{"left" => true}}, drop_participant(state, participant_id), :hibernate}

      _ ->
        {:reply, {:error, :forbidden}, state}
    end
  end

  def handle_call({:remove, host_secret, participant_id}, _from, state) do
    cond do
      host_secret != state.host_secret ->
        {:reply, {:error, :forbidden}, state}

      match?(%{role: :guest}, state.participants[participant_id]) ->
        {:reply, {:ok, %{"removed" => true}}, drop_participant(state, participant_id), :hibernate}

      true ->
        {:reply, {:error, :not_found}, state}
    end
  end

  def handle_call({:close, host_secret}, _from, state) do
    if host_secret == state.host_secret do
      {:stop, :normal, {:ok, %{"closed" => true}}, state}
    else
      {:reply, {:error, :forbidden}, state}
    end
  end

  def handle_call({:approve, host_secret, participant_id}, _from, state) do
    cond do
      host_secret != state.host_secret ->
        {:reply, {:error, :forbidden}, state}

      not Map.has_key?(state.participants, participant_id) ->
        {:reply, {:error, :not_found}, state}

      expired_knock?(state.participants[participant_id]) ->
        {:reply, {:error, :knock_expired}, state}

      true ->
        secret = random_id()

        state =
          update_in(state, [:participants, participant_id], fn participant ->
            %{participant | status: :approved, secret: secret}
          end)

        {:reply, {:ok, %{"participantSecret" => secret}}, state}
    end
  end

  def handle_call({:signal, secret, message}, _from, state) do
    case find_by_secret(state, secret) do
      nil ->
        {:reply, {:error, :not_approved}, state}

      {id, %{status: :approved}} ->
        case Relay.Transport.ExWebRTC.negotiate(state, id, message) do
          {:ok, reply, state} -> {:reply, {:ok, reply}, state}
          {:error, reason, state} -> {:reply, {:error, reason}, state}
        end
    end
  end

  def handle_call({:livekit, secret}, _from, state) do
    case find_by_secret(state, secret) do
      nil ->
        {:reply, {:error, :not_approved}, state}

      {id, %{status: :approved}} ->
        {:reply, Relay.Transport.LiveKit.token(state.id, id), state}
    end
  end

  def handle_call({:wait, participant_id, wait_secret}, _from, state) do
    case state.participants do
      %{^participant_id => %{wait_secret: ^wait_secret} = participant} ->
        cond do
          participant.status == :approved and is_binary(participant.secret) ->
            {:reply,
             {:ok,
              %{
                "status" => "approved",
                "participantSecret" => participant.secret,
                "wrappedKey" => participant.wrapped_key
              }}, state}

          expired_knock?(participant) ->
            {:reply, {:error, :knock_expired}, state}

          true ->
            {:reply, {:ok, %{"status" => "pending"}}, state}
        end

      _ ->
        {:reply, {:error, :forbidden}, state}
    end
  end

  def handle_call({:put_wrap, host_secret, participant_id, wrapped}, _from, state) do
    cond do
      host_secret != state.host_secret ->
        {:reply, {:error, :forbidden}, state}

      not Map.has_key?(state.participants, participant_id) ->
        {:reply, {:error, :not_found}, state}

      byte_size(wrapped) > 4096 ->
        {:reply, {:error, :bad_wrap}, state}

      true ->
        state =
          update_in(state, [:participants, participant_id], fn participant ->
            %{participant | wrapped_key: wrapped}
          end)

        {:reply, {:ok, %{"stored" => true}}, state}
    end
  end

  def handle_call({:guest?, secret}, _from, state) do
    {:reply, match?({_id, %{role: :guest, status: :approved}}, find_by_secret(state, secret)), state}
  end

  # The room drops the bytes of an avatar in the calls below. The state no longer names the bytes, but the
  # process keeps them until its next full collection, which can be far away for a room that only passes
  # poses. `:hibernate` runs that collection at once, so the memory is free when the store says that it is.
  def handle_call({:put_avatar, secret, blob}, _from, state) do
    case find_by_secret(state, secret) do
      {id, %{role: :guest, status: :approved} = participant} ->
        # The new avatar replaces the old one.
        AvatarStore.delete(participant.avatar && participant.avatar.blob)
        avatar = %{id: random_id(), blob: blob, stored_at: System.system_time(:millisecond)}
        Process.send_after(self(), :sweep_avatars, AvatarStore.ttl_ms() + 1000)
        {:reply, {:ok, %{"stored" => true, "avatarId" => avatar.id}}, put_in(state, [:participants, id, :avatar], avatar), :hibernate}

      _ ->
        {:reply, {:error, :not_approved}, state}
    end
  end

  def handle_call({:remove_avatar, secret}, _from, state) do
    case find_by_secret(state, secret) do
      {id, %{role: :guest} = participant} ->
        AvatarStore.delete(participant.avatar && participant.avatar.blob)
        {:reply, {:ok, %{"removed" => true}}, put_in(state, [:participants, id, :avatar], nil), :hibernate}

      _ ->
        {:reply, {:error, :not_approved}, state}
    end
  end

  def handle_call({:get_avatar, host_secret, participant_id}, _from, state) do
    cond do
      host_secret != state.host_secret ->
        {:reply, {:error, :forbidden}, state}

      true ->
        case state.participants[participant_id] do
          %{avatar: %{blob: blob}} when blob != nil -> {:reply, {:ok, {:bytes, AvatarStore.data(blob)}}, state}
          _ -> {:reply, {:error, :not_found}, state}
        end
    end
  end

  def handle_call({:avatar_done, host_secret, participant_id, avatar_id}, _from, state) do
    cond do
      host_secret != state.host_secret ->
        {:reply, {:error, :forbidden}, state}

      true ->
        case state.participants[participant_id] do
          # The guest still shares this avatar. Only the bytes go.
          %{avatar: %{id: ^avatar_id, blob: blob} = avatar} ->
            AvatarStore.delete(blob)
            {:reply, {:ok, %{"done" => true}}, put_in(state, [:participants, participant_id, :avatar], %{avatar | blob: nil}), :hibernate}

          _ ->
            {:reply, {:error, :not_found}, state}
        end
    end
  end

  def handle_call({:fanout_preview, host_secret, from_id, bytes}, _from, state) do
    if host_secret == state.host_secret do
      {:reply, {:ok, Fanout.fanout(state.participants, from_id, bytes)}, state}
    else
      {:reply, {:error, :forbidden}, state}
    end
  end

  @impl true
  def handle_info({:ex_webrtc, _pc, {:data, ref, bytes}}, state) when is_binary(bytes) do
    from_id = Map.get(state.channel_refs, ref)

    if is_binary(from_id) do
      Relay.Transport.ExWebRTC.forward(state, from_id, bytes)
    end

    {:noreply, state}
  end

  def handle_info({:ex_webrtc, pc, {:data_channel, channel}}, state) do
    state =
      case Enum.find(state.pcs, fn {_id, pid} -> pid == pc end) do
        {id, _pid} -> put_in(state, [:channel_refs, channel.ref], id)
        nil -> state
      end

    {:noreply, state}
  end

  def handle_info({:ex_webrtc, _pc, _message}, state), do: {:noreply, state}

  # An avatar that the host did not take in the TTL goes. The guest does not share it any more.
  def handle_info(:sweep_avatars, state) do
    now = System.system_time(:millisecond)

    participants =
      Map.new(state.participants, fn
        {id, %{avatar: %{blob: blob, stored_at: stored_at}} = participant} when blob != nil ->
          if AvatarStore.expired?(stored_at, now) do
            AvatarStore.delete(blob)
            {id, %{participant | avatar: nil}}
          else
            {id, participant}
          end

        other ->
          other
      end)

    {:noreply, %{state | participants: participants}, :hibernate}
  end

  def handle_info(:check_host, state) do
    if System.monotonic_time(:millisecond) - state.host_seen_at >= @host_ttl_ms do
      {:stop, :normal, state}
    else
      Process.send_after(self(), :check_host, @host_check_ms)
      {:noreply, state}
    end
  end

  @impl true
  def terminate(_reason, state) do
    Enum.each(state.pcs, fn {_id, pc} -> close_pc(pc) end)
    Enum.each(state.participants, fn {_id, participant} -> drop_avatar(participant) end)
  end

  defp call(room_id, message) do
    case Registry.lookup(Relay.Registry, room_id) do
      [{_pid, _}] ->
        try do
          GenServer.call(via(room_id), message, 15_000)
        catch
          # The room ended between the lookup and the call.
          :exit, {reason, _call} when reason in [:noproc, :normal, :shutdown] -> {:error, :not_found}
        end

      [] ->
        {:error, :not_found}
    end
  end

  defp find_by_secret(state, secret) when is_binary(secret) do
    Enum.find(state.participants, fn {_id, participant} -> participant.secret == secret end)
  end

  defp find_by_secret(_state, _secret), do: nil

  # The participant, its pose connection, and its channel leave the room.
  defp drop_participant(state, id) do
    close_pc(state.pcs[id])
    drop_avatar(state.participants[id])

    %{
      state
      | participants: Map.delete(state.participants, id),
        pcs: Map.delete(state.pcs, id),
        channel_refs: Map.reject(state.channel_refs, fn {_ref, owner} -> owner == id end)
    }
  end

  defp drop_avatar(%{avatar: %{blob: blob}}), do: AvatarStore.delete(blob)
  defp drop_avatar(_participant), do: :ok

  defp close_pc(nil), do: :ok

  defp close_pc(pc) do
    ExWebRTC.PeerConnection.close(pc)
  catch
    :exit, _reason -> :ok
  end

  defp proof_ok?(:code, _state), do: true

  defp proof_ok?({:link, secret}, state) when is_binary(secret) do
    Plug.Crypto.secure_compare(Relay.Collab.hash_secret(secret), state.link_secret_hash)
  end

  defp proof_ok?(_proof, _state), do: false

  defp knock_reply(name, public_key, state) do
    id = random_id()

    participant = %{
      name: name,
      role: :guest,
      status: :pending,
      secret: nil,
      knocked_at: System.system_time(:millisecond),
      public_key: public_key,
      wait_secret: random_id(),
      wrapped_key: nil,
      avatar: nil
    }

    state = put_in(state, [:participants, id], participant)

    reply = %{
      "roomId" => state.id,
      "participantId" => id,
      "status" => "pending",
      # The guest needs the ID of the host to name the poses that the host shares.
      "hostParticipantId" => host_id(state),
      "hostPublicKey" => encode_key(state.host_public_key),
      "waitSecret" => participant.wait_secret
    }

    {:reply, {:ok, reply}, state}
  end

  defp host_id(state) do
    Enum.find_value(state.participants, fn {id, participant} -> participant.role == :host && id end)
  end

  defp random_id do
    :crypto.strong_rand_bytes(16) |> Base.url_encode64(padding: false)
  end

  defp expired_knock?(%{knocked_at: knocked_at}) when is_integer(knocked_at) do
    not Relay.Collab.knock_open?(knocked_at, System.system_time(:millisecond))
  end

  defp expired_knock?(_participant), do: false

  defp encode_key(nil), do: nil
  defp encode_key(key), do: Base.encode64(key)

  defp link_secret do
    :crypto.strong_rand_bytes(16) |> Base.encode16(case: :lower)
  end
end
