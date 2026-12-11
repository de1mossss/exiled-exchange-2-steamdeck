#!/bin/bash
# Exiled Exchange 2 for Steam Deck Gaming Mode.
#
# Started by the ee2-deck user service together with Gaming Mode (gamescope).
# The price check is a gamescope external overlay driven by the Deck controller:
#   L4  check the item under the cursor     R4  settings
#   B   back / close (hold 1s: force close)
#
# Settings in ~/.config/ee2-deck/env (read by the service):
#   EE2_LISTEN=0.0.0.0:8584   also show the price check in a browser on another
#                             device at http://<deck-ip>:8584. This opens the EE2
#                             server (config, trade proxy) to your whole network:
#                             use it on a trusted home network only.
#   EE2_AUTO_UPDATE=0         don't check GitHub for updates (see update.sh)
#   EE2_EXTRA_ARGS="..."      extra command-line options for EE2
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
APPIMAGE="$APP_DIR/ExiledExchange2.AppImage"

# install the update update.sh downloaded last time, while EE2 is not running
if [ -f "$APP_DIR/pending/VERSION" ]; then
  for file in "$APP_DIR"/pending/*; do
    name="$(basename "$file")"
    case "$name" in
      SHA256SUMS) ;;
      ee2-deck.service)
        install -m 644 "$file" "$HOME/.config/systemd/user/ee2-deck.service"
        systemctl --user daemon-reload || true
        ;;
      *.sh | *.AppImage) install -m 755 "$file" "$APP_DIR/$name" ;;
      *) install -m 644 "$file" "$APP_DIR/$name" ;;
    esac
  done
  rm -rf "$APP_DIR/pending"
  echo "Installed update $(cat "$APP_DIR/VERSION")"
  # continue with the new version of this script
  exec "$APP_DIR/ee2-deck.sh" "$@"
fi

if [ -x "$APP_DIR/update.sh" ]; then
  "$APP_DIR/update.sh" &
fi

# gamescope runs two Xwayland servers: :0 (Steam, overlays) and :1 (the game).
# EE2 lives on :0 next to the overlay; gamescope syncs the clipboard between them.
OVERLAY_DISPLAY="${EE2_DISPLAY:-:0}"
GAME_DISPLAY="${EE2_GAME_DISPLAY:-:1}"

# the service starts with the session: wait until gamescope's Xwayland is up
for _ in $(seq 1 60); do
  [ -S "/tmp/.X11-unix/X${OVERLAY_DISPLAY#:}" ] && [ -S "/tmp/.X11-unix/X${GAME_DISPLAY#:}" ] && break
  sleep 1
done

export DISPLAY="$OVERLAY_DISPLAY"
unset WAYLAND_DISPLAY

# --no-updates: the built-in updater would replace this build with the upstream
# release, which has no Steam Deck mode.
# shellcheck disable=SC2086 # EE2_EXTRA_ARGS is a list of options
exec "$APPIMAGE" --ozone-platform=x11 \
  --gamescope-overlay --game-display="$GAME_DISPLAY" --no-updates \
  --listen="${EE2_LISTEN:-127.0.0.1:8584}" ${EE2_EXTRA_ARGS:-}
