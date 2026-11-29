defmodule Relay.AvatarStore do
  @moduledoc """
  The sealed avatars of the guests. The relay cannot read them: each one is ciphertext from a guest
  for the host of its room.

  This store keeps the bytes in memory, in the room that owns them, and counts the bytes of all
  rooms against one budget. ADR 0001 names object storage with a TTL for the blobs. That change
  replaces this module.
  """

  # GUEST_AVATAR_MAX_BYTES (64 MiB) plus the nonce and the tag of the seal.
  @max_bytes 64 * 1024 * 1024 + 28
  @ttl_ms 10 * 60 * 1000
  @default_budget 256 * 1024 * 1024

  def max_bytes, do: @max_bytes
  def ttl_ms, do: @ttl_ms

  @doc "The sealed avatar bytes that this relay keeps in all rooms at one time."
  def budget_bytes, do: Application.get_env(:relay, :avatar_budget_bytes, @default_budget)

  @doc "Makes the count of the stored bytes. The application calls it one time at its start."
  def init do
    :persistent_term.put(__MODULE__, :atomics.new(1, signed: true))
    :ok
  end

  def used_bytes, do: :atomics.get(counter(), 1)

  @doc "Keeps one sealed avatar. The room holds the blob that this returns, and gives it to `delete/1`."
  def put(bytes) when is_binary(bytes) do
    size = byte_size(bytes)

    cond do
      size == 0 or size > @max_bytes ->
        {:error, :avatar_too_large}

      :atomics.add_get(counter(), 1, size) > budget_bytes() ->
        :atomics.sub(counter(), 1, size)
        {:error, :relay_full}

      true ->
        {:ok, %{bytes: bytes, size: size}}
    end
  end

  def bytes(%{bytes: bytes}), do: bytes
  def bytes(nil), do: nil

  def delete(%{size: size}) do
    :atomics.sub(counter(), 1, size)
    :ok
  end

  def delete(nil), do: :ok

  @doc "True when a blob that came at `stored_at` is older than the TTL."
  def expired?(stored_at, now) when is_integer(stored_at) and is_integer(now) do
    now - stored_at >= @ttl_ms
  end

  defp counter, do: :persistent_term.get(__MODULE__)
end
