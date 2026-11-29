defmodule RelayWeb.Router do
  use Phoenix.Router

  pipeline :api do
    plug :accepts, ["json"]
  end

  scope "/api", RelayWeb do
    pipe_through :api

    post "/rooms", RoomController, :create
    post "/rooms/:id/knock", RoomController, :knock
    post "/rooms/code/:code/knock", RoomController, :knock_code
    post "/rooms/:id/knocks", RoomController, :knocks
    post "/rooms/:id/approve", RoomController, :approve
    post "/rooms/:id/wait", RoomController, :wait
    post "/rooms/:id/leave", RoomController, :leave
    post "/rooms/:id/remove", RoomController, :remove
    post "/rooms/:id/close", RoomController, :close
    post "/rooms/:id/wrap", RoomController, :wrap
    post "/rooms/:id/signal", RoomController, :signal
    post "/rooms/:id/livekit", RoomController, :livekit
    post "/rooms/:id/fanout", RoomController, :fanout
    post "/rooms/:id/avatar", RoomController, :avatar_put
    post "/rooms/:id/avatar/read", RoomController, :avatar_get
    post "/rooms/:id/avatar/done", RoomController, :avatar_done
    post "/rooms/:id/avatar/remove", RoomController, :avatar_remove
    get "/runtime", RoomController, :runtime
  end
end
