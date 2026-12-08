#!/bin/zsh
cd "$(dirname "$0")"
if ! lsof -iTCP:8765 -sTCP:LISTEN >/dev/null 2>&1; then
  mkdir -p ./logs || exit 1
  nohup /usr/bin/ruby ./server/sanguo-server.rb >./logs/server.log 2>&1 &
  sleep 0.6
fi
open "http://127.0.0.1:8765/"
