FROM hexpm/elixir:1.17.3-erlang-27.3.4.20-debian-bookworm-20261123 AS build

RUN apt-get update && apt-get install -y --no-install-recommends build-essential git ca-certificates curl pkg-config libssl-dev \
  && rm -rf /var/lib/apt/lists/*

RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain 1.93.1
ENV PATH="/root/.cargo/bin:${PATH}"

WORKDIR /app
COPY mix.exs mix.lock* ./
RUN mix local.hex --force && mix local.rebar --force && mix deps.get --only prod
COPY config config
COPY lib lib
RUN MIX_ENV=prod mix release

FROM hexpm/elixir:1.17.3-erlang-27.3.4.20-debian-bookworm-20261123

RUN apt-get update && apt-get install -y --no-install-recommends libssl3 ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app/_build/prod/rel/relay /app

ENV MIX_ENV=prod
CMD ["/app/bin/relay", "start"]
