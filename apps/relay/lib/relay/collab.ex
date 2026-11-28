defmodule Relay.Collab do
  @moduledoc false

  @knock_ttl_ms 5 * 60 * 1000

  def knock_ttl_ms, do: @knock_ttl_ms

  def knock_open?(knocked_at, now) when is_integer(knocked_at) and is_integer(now) do
    now >= knocked_at and now - knocked_at < @knock_ttl_ms
  end

  def room_code_ok?(code) when is_binary(code) do
    String.match?(code, ~r/^[A-Z0-9]{4}$/)
  end

  def room_code_ok?(_), do: false

  def hash_secret(secret) when is_binary(secret) do
    :crypto.hash(:sha256, secret)
  end

  def public_key(nil), do: {:ok, nil}

  def public_key(value) when is_binary(value) do
    case Base.decode64(value) do
      {:ok, key} when byte_size(key) == 32 -> {:ok, key}
      _ -> :error
    end
  end

  def public_key(_), do: :error

  def put_avatar(nil, bytes, now, ttl) when is_binary(bytes) and is_integer(ttl) and ttl > 0 do
    %{bytes: bytes, expires_at: now + ttl}
  end

  def put_avatar(_previous, bytes, now, ttl), do: put_avatar(nil, bytes, now, ttl)

  def avatar_bytes(%{bytes: bytes, expires_at: expires_at}, now) when now < expires_at, do: bytes
  def avatar_bytes(_blob, _now), do: nil

  def sweep(blob, now), do: avatar_bytes(blob, now) && blob
end
