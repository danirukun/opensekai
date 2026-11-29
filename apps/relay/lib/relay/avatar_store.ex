defmodule Relay.AvatarStore do
  @moduledoc """
  The sealed avatars of the guests. The relay cannot read them: each one is ciphertext from a guest
  for the host of its room.

  This store keeps the bytes in memory, in the room that owns them, and counts the bytes of all
  rooms against one budget. A caller reserves the size of a blob before it reads the bytes, so the
  bytes on their way in count too. ADR 0001 names object storage with a TTL for the blobs. That
  change replaces this module.
  """

  # GUEST_AVATAR_MAX_BYTES (256 MiB, the import limit of the desktop app) plus the nonce and the tag of the seal.
  @max_bytes 256 * 1024 * 1024 + 28
  @ttl_ms 10 * 60 * 1000
  # One model of the largest size, and some models of a common size.
  @default_budget 288 * 1024 * 1024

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

  @doc """
  Takes `size` bytes from the budget, before the caller reads them. The caller gives the bytes to
  `blob/2`, or gives the size back with `release/1`.
  """
  def reserve(size) when is_integer(size) do
    cond do
      size <= 0 or size > @max_bytes ->
        {:error, :avatar_too_large}

      :atomics.add_get(counter(), 1, size) > budget_bytes() ->
        :atomics.sub(counter(), 1, size)
        {:error, :relay_full}

      true ->
        :ok
    end
  end

  def release(size) when is_integer(size) do
    :atomics.sub(counter(), 1, size)
    :ok
  end

  @doc "One sealed avatar of a reserved size. The data stays in the parts in which it came: a copy would use the memory two times."
  def blob(data, size) when is_integer(size), do: %{data: data, size: size}

  @doc "Reserves the size of the data and makes the blob in one step."
  def put(data) do
    size = IO.iodata_length(data)

    with :ok <- reserve(size) do
      {:ok, blob(data, size)}
    end
  end

  def data(%{data: data}), do: data
  def data(nil), do: nil

  def delete(%{size: size}), do: release(size)
  def delete(nil), do: :ok

  @doc "True when a blob that came at `stored_at` is older than the TTL."
  def expired?(stored_at, now) when is_integer(stored_at) and is_integer(now) do
    now - stored_at >= @ttl_ms
  end

  defp counter, do: :persistent_term.get(__MODULE__)
end
