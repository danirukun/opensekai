defmodule Relay.Transport.ExWebRTC do
  @moduledoc false

  require Logger

  alias ExWebRTC.{ICECandidate, PeerConnection, SessionDescription}

  def negotiate(state, participant_id, %{"description" => %{"type" => "offer", "sdp" => sdp}} = message) do
    # An offer is a new session of the client: the client makes a new connection for each try. A connection
    # that this participant had before has no more use. When it failed, it cannot take the new offer, and
    # each later try of the client failed with it.
    state = drop_connection(state, participant_id)
    {:ok, pc} = PeerConnection.start_link(ice_opts())
    state = put_in(state, [:pcs, participant_id], pc)
    offer = %SessionDescription{type: :offer, sdp: sdp}

    with :ok <- PeerConnection.set_remote_description(pc, offer),
         :ok <- add_remote_candidates(pc, Map.get(message, "candidates", [])),
         {:ok, answer} <- PeerConnection.create_answer(pc),
         :ok <- PeerConnection.set_local_description(pc, answer) do
      {candidates, channel_ref} = gather(pc, [], nil, System.monotonic_time(:millisecond) + 2_000)
      local = PeerConnection.get_local_description(pc) || answer
      advertise = System.get_env("RELAY_SRFLX_IP")
      sdp = advertise_sdp(local.sdp, advertise)
      candidates = Enum.map(candidates, &advertise_ice(&1, advertise))

      if is_binary(advertise) and advertise != "" do
        Logger.info(
          "advertised ice #{inspect(Enum.map(candidates, & &1.candidate), charlists: :as_lists)}"
        )
      end

      state =
        if is_reference(channel_ref) do
          put_in(state, [:channel_refs, channel_ref], participant_id)
        else
          state
        end

      {:ok,
       %{
         "description" => %{"type" => "answer", "sdp" => sdp},
         "candidates" => Enum.map(candidates, &encode_candidate/1)
       }, state}
    else
      {:error, reason} -> {:error, reason, state}
      other -> {:error, other, state}
    end
  end

  def negotiate(state, _participant_id, _message), do: {:error, :bad_signal, state}

  @doc "Closes the connection of one participant and forgets its channel."
  def drop_connection(state, participant_id) do
    case Map.get(state.pcs, participant_id) do
      nil ->
        state

      pc ->
        try do
          PeerConnection.close(pc)
        catch
          :exit, _reason -> :ok
        end

        %{
          state
          | pcs: Map.delete(state.pcs, participant_id),
            channel_refs: Map.reject(state.channel_refs, fn {_ref, owner} -> owner == participant_id end)
        }
    end
  end

  def forward(state, from_id, bytes) do
    deliveries = Relay.Fanout.fanout(state.participants, from_id, bytes)

    Enum.each(deliveries, fn {id, payload} ->
      case Map.get(state.pcs, id) do
        nil ->
          :ok

        pc ->
          ref = ref_for(state, id)

          if is_reference(ref) do
            PeerConnection.send_data(pc, ref, payload, :binary)
          end
      end
    end)
  end

  def ice_opts do
    start_port = port_env("RELAY_ICE_PORT_START", 50_000)
    end_port = port_env("RELAY_ICE_PORT_END", 50_099)

    opts = [
      controlling_process: self(),
      ice_port_range: start_port..end_port,
      ice_aggressive_nomination: true,
      features: []
    ]

    case advertise_tuple() do
      nil ->
        opts

      advertise ->
        case fly_global_ips() do
          [] ->
            Logger.warning("RELAY_SRFLX_IP is set and fly-global-services did not resolve")
            opts

          bind_ips ->
            opts
            |> Keyword.put(:ice_ip_filter, fn ip -> ip in bind_ips end)
            |> Keyword.put(:host_to_srflx_ip_mapper, fn ip -> srflx_for(ip, bind_ips, advertise) end)
        end
    end
  end

  def advertise_candidate(candidate, ip) when is_binary(candidate) and is_binary(ip) do
    parts = String.split(candidate, " ")

    if length(parts) < 6 do
      candidate
    else
      parts |> List.replace_at(4, ip) |> Enum.join(" ")
    end
  end

  def advertise_sdp(sdp, nil), do: sdp
  def advertise_sdp(sdp, ""), do: sdp

  def advertise_sdp(sdp, ip) when is_binary(sdp) and is_binary(ip) do
    sdp
    |> String.split("\n")
    |> Enum.map_join("\n", fn line ->
      {body, ending} =
        if String.ends_with?(line, "\r") do
          {String.trim_trailing(line, "\r"), "\r"}
        else
          {line, ""}
        end

      if String.starts_with?(body, "a=candidate:") or String.starts_with?(body, "candidate:") do
        advertise_candidate(body, ip) <> ending
      else
        line
      end
    end)
  end

  def srflx_for(host_ip, bind_ips, advertise) do
    if host_ip in bind_ips and tuple_size(host_ip) == tuple_size(advertise) do
      advertise
    else
      nil
    end
  end

  defp advertise_ice(candidate, nil), do: candidate
  defp advertise_ice(candidate, ""), do: candidate

  defp advertise_ice(%ICECandidate{} = candidate, ip) do
    %{candidate | candidate: advertise_candidate(candidate.candidate, ip)}
  end

  defp advertise_tuple do
    case System.get_env("RELAY_SRFLX_IP") do
      nil -> nil
      "" -> nil
      value ->
        case :inet.parse_address(String.to_charlist(value)) do
          {:ok, ip} -> ip
          {:error, _} ->
            Logger.warning("RELAY_SRFLX_IP is not an IP address")
            nil
        end
    end
  end

  defp fly_global_ips do
    name = ~c"fly-global-services"

    Enum.flat_map([:inet, :inet6], fn family ->
      case :inet.getaddr(name, family) do
        {:ok, ip} -> [ip]
        {:error, _} -> []
      end
    end)
  end

  defp port_env(name, default) do
    case System.get_env(name) do
      nil -> default
      value -> String.to_integer(value)
    end
  end

  defp add_remote_candidates(_pc, []), do: :ok

  defp add_remote_candidates(pc, candidates) do
    Enum.reduce_while(candidates, :ok, fn candidate, :ok ->
      case decode_candidate(candidate) do
        {:ok, ice} ->
          case PeerConnection.add_ice_candidate(pc, ice) do
            :ok -> {:cont, :ok}
            {:error, reason} -> {:halt, {:error, reason}}
          end

        :skip ->
          {:cont, :ok}
      end
    end)
  end

  defp decode_candidate(%{"candidate" => ""}), do: :skip

  defp decode_candidate(%{"candidate" => candidate} = map) do
    {:ok,
     %ICECandidate{
       candidate: strip_prefix(candidate),
       sdp_mid: map["sdpMid"] || "0",
       sdp_m_line_index: map["sdpMLineIndex"] || 0,
       username_fragment: map["usernameFragment"]
     }}
  end

  defp decode_candidate(_), do: :skip

  defp strip_prefix("a=" <> rest), do: rest
  defp strip_prefix(other), do: other

  defp encode_candidate(candidate) do
    ICECandidate.to_json(candidate)
  end

  defp gather(_pc, acc, channel_ref, deadline) when deadline < 0 do
    {Enum.reverse(acc), channel_ref}
  end

  defp gather(pc, acc, channel_ref, deadline) do
    timeout = max(deadline - System.monotonic_time(:millisecond), 0)

    receive do
      {:ex_webrtc, _from, {:ice_candidate, candidate}} ->
        gather(pc, [candidate | acc], channel_ref, deadline)

      {:ex_webrtc, _from, {:data_channel, channel}} ->
        gather(pc, acc, channel.ref, deadline)

      {:ex_webrtc, _from, {:ice_gathering_state_change, :complete}} ->
        drain_candidates(acc, channel_ref)

      {:ex_webrtc, _from, _other} ->
        gather(pc, acc, channel_ref, deadline)
    after
      timeout -> {Enum.reverse(acc), channel_ref}
    end
  end

  defp drain_candidates(acc, channel_ref) do
    receive do
      {:ex_webrtc, _from, {:ice_candidate, candidate}} ->
        drain_candidates([candidate | acc], channel_ref)

      {:ex_webrtc, _from, {:data_channel, channel}} ->
        drain_candidates(acc, channel.ref)

      {:ex_webrtc, _from, _other} ->
        drain_candidates(acc, channel_ref)
    after
      50 -> {Enum.reverse(acc), channel_ref}
    end
  end

  defp ref_for(state, participant_id) do
    Enum.find_value(state.channel_refs, fn {ref, id} ->
      if id == participant_id, do: ref
    end)
  end
end
