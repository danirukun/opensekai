defmodule Relay.FlyConfigTest do
  use ExUnit.Case, async: true

  test "fly config names ams and one udp service per pose port" do
    toml = File.read!("fly.toml")
    assert toml =~ "primary_region = \"ams\""
    refute toml =~ "livekit.cloud"
    refute toml =~ "start_port"

    for port <- 50_000..50_099 do
      assert toml =~ "internal_port = #{port}"
      assert toml =~ "port = #{port}"
    end
  end
end
