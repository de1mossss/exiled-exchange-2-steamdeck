#!/bin/bash
# Install Exiled Exchange 2 for Steam Deck Gaming Mode.
#
# Run once in Desktop Mode (Konsole):  bash install.sh
# Files are taken from the folder of this script when they are there
# (ExiledExchange2.AppImage, ee2-deck.sh, ee2-deck.service, uninstall.sh), otherwise
# downloaded from the latest release on GitHub.
# Nothing is installed system-wide: everything goes to your home folder,
# and the read-only SteamOS system partition is left alone.
set -euo pipefail

# set by the release build; override with EE2_DECK_REPO=owner/repo
REPO="${EE2_DECK_REPO:-__GITHUB_REPOSITORY__}"
FILES=(ExiledExchange2.AppImage ee2-deck.sh ee2-deck.service uninstall.sh)

APP_DIR="$HOME/.local/share/ee2-deck"
UNIT_DIR="$HOME/.config/systemd/user"
CONF_DIR="$HOME/.config/ee2-deck"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

command -v systemctl >/dev/null || die "systemd is required (SteamOS)."
for tool in python3 xdotool xprop; do
  command -v "$tool" >/dev/null || die "'$tool' is missing. It ships with SteamOS; is this a Steam Deck?"
done

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

for file in "${FILES[@]}"; do
  if [ -f "$SCRIPT_DIR/$file" ]; then
    cp "$SCRIPT_DIR/$file" "$tmp/$file"
  else
    case "$REPO" in
      __*__ | "") die "$file not found next to install.sh and no release repository is set (EE2_DECK_REPO)." ;;
    esac
    say "Downloading $file..."
    curl -fL --progress-bar -o "$tmp/$file" \
      "https://github.com/$REPO/releases/latest/download/$file" ||
      die "could not download $file from github.com/$REPO"
  fi
done

say "Installing to $APP_DIR"
mkdir -p "$APP_DIR" "$UNIT_DIR" "$CONF_DIR"
# stop a running copy before replacing the AppImage
systemctl --user stop ee2-deck.service 2>/dev/null || true
install -m 755 "$tmp/ExiledExchange2.AppImage" "$APP_DIR/ExiledExchange2.AppImage"
install -m 755 "$tmp/ee2-deck.sh" "$APP_DIR/ee2-deck.sh"
install -m 755 "$tmp/uninstall.sh" "$APP_DIR/uninstall.sh"
install -m 644 "$tmp/ee2-deck.service" "$UNIT_DIR/ee2-deck.service"

if [ ! -f "$CONF_DIR/env" ]; then
  cat >"$CONF_DIR/env" <<'EOF'
# Exiled Exchange 2 for Steam Deck: settings. Restart to apply:
#   systemctl --user restart ee2-deck
#
# Also show the price check in a browser on another device at http://<deck-ip>:8584.
# Opens the EE2 server (config, trade proxy) to your whole network: trusted networks only.
#EE2_LISTEN=0.0.0.0:8584
EOF
fi

systemctl --user daemon-reload
systemctl --user enable ee2-deck.service >/dev/null
if systemctl --user is-active --quiet gamescope-session.target; then
  systemctl --user restart ee2-deck.service
fi

say "Done. Exiled Exchange 2 starts with Gaming Mode."
cat <<'EOF'

In Gaming Mode, in the game:
  L4          price check the item under the cursor
  R4          settings (choose your league here first)
  D-pad       move   A  press   X  edit values   Y  search
  Right stick scroll the results
  B           back / close (hold 1 second to force close)

Logs:       journalctl --user -u ee2-deck
Uninstall:  bash ~/.local/share/ee2-deck/uninstall.sh
EOF
