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

  @room_code_alphabet ~c"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

  @doc "A random room code: 4 characters, A-Z and 0-9."
  def room_code do
    for <<byte <- :crypto.strong_rand_bytes(4)>>, into: "" do
      <<Enum.at(@room_code_alphabet, rem(byte, length(@room_code_alphabet)))>>
    end
  end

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

  def put_avatar(bytes) when is_binary(bytes), do: %{bytes: bytes}

  def avatar_bytes(%{bytes: bytes}) when is_binary(bytes), do: bytes
  def avatar_bytes(_blob), do: nil
end
