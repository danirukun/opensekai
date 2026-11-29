import Config

if config_env() == :dev and System.get_env("PORT") do
  config :relay, RelayWeb.Endpoint,
    http: [ip: {127, 0, 0, 1}, port: String.to_integer(System.get_env("PORT"))]
end

if budget = System.get_env("AVATAR_BUDGET_BYTES") do
  config :relay, avatar_budget_bytes: String.to_integer(budget)
end

if config_env() == :prod do
  secret =
    System.get_env("SECRET_KEY_BASE") ||
      raise "SECRET_KEY_BASE is missing"

  port = String.to_integer(System.get_env("PORT", "4000"))

  config :relay, RelayWeb.Endpoint,
    http: [ip: {0, 0, 0, 0}, port: port, protocol_options: [idle_timeout: 660_000]],
    secret_key_base: secret,
    server: true
end
