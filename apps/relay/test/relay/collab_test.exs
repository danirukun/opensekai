defmodule Relay.CollabTest do
  use ExUnit.Case, async: true

  test "a knock stays open for 5 minutes" do
    assert Relay.Collab.knock_ttl_ms() == 300_000
    assert Relay.Collab.knock_open?(1_000, 1_000 + 299_999)
    refute Relay.Collab.knock_open?(1_000, 1_000 + 300_000)
  end

  test "a room code is 4 characters from A-Z and 0-9" do
    assert Relay.Collab.room_code_ok?("A1B2")
    refute Relay.Collab.room_code_ok?("ab12")
    refute Relay.Collab.room_code_ok?("ABCD1")
  end

  test "a public key is 32 bytes" do
    raw = :crypto.strong_rand_bytes(32)
    assert {:ok, ^raw} = Relay.Collab.public_key(Base.encode64(raw))
    assert Relay.Collab.public_key(nil) == {:ok, nil}
    assert Relay.Collab.public_key("nope") == :error
  end

  test "the link secret is stored as a hash and the avatar stays in memory" do
    hash = Relay.Collab.hash_secret("secret")
    assert hash == :crypto.hash(:sha256, "secret")
    assert hash != "secret"
    blob = Relay.Collab.put_avatar(nil, "cipher", 10, 50)
    assert Relay.Collab.avatar_bytes(blob, 59) == "cipher"
    assert Relay.Collab.avatar_bytes(blob, 60) == nil
    assert Relay.Collab.sweep(blob, 60) == nil
  end
end
