defmodule Relay.IceAdvertiseTest do
  use ExUnit.Case, async: true

  alias Relay.Transport.ExWebRTC

  test "advertise_candidate keeps the port and replaces the address" do
    line = "candidate:abc 1 UDP 1234 10.0.0.8 50042 typ host"

    assert ExWebRTC.advertise_candidate(line, "172.86.148.32") ==
             "candidate:abc 1 UDP 1234 172.86.148.32 50042 typ host"
  end

  test "advertise_sdp rewrites candidate lines only" do
    sdp = "v=0\r\na=candidate:abc 1 UDP 1234 10.0.0.8 50042 typ host\r\na=mid:0\r\n"

    rewritten = ExWebRTC.advertise_sdp(sdp, "172.86.148.32")

    assert rewritten =~ "172.86.148.32 50042"
    assert rewritten =~ "a=mid:0"
    refute rewritten =~ "10.0.0.8"
  end

  test "srflx_for maps one bind address of the same family" do
    bind = [{10, 0, 0, 8}]
    public = {172, 86, 148, 32}

    assert ExWebRTC.srflx_for({10, 0, 0, 8}, bind, public) == public
    assert ExWebRTC.srflx_for({10, 1, 1, 1}, bind, public) == nil
    assert ExWebRTC.srflx_for({0xFD, 0, 0, 0, 0, 0, 0, 1}, bind, public) == nil
  end
end
