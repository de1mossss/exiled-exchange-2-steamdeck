#!/bin/bash
# Install Exiled Exchange 2 for Steam Deck Gaming Mode.
#
# Run once in Desktop Mode (Konsole):  bash install.sh
#   or straight from GitHub:  curl -fsSL <release>/install.sh | bash
# When ExiledExchange2.AppImage is next to this script, the files are taken
# from this folder; otherwise the latest release is downloaded from GitHub and
# checked against its SHA256SUMS. Running it again updates or repairs.
# Nothing is installed system-wide: everything goes to your home folder,
# and the read-only SteamOS system partition is left alone.
set -euo pipefail

# set by the release build; override with EE2_DECK_REPO=owner/repo
REPO="${EE2_DECK_REPO:-__GITHUB_REPOSITORY__}"
FILES=(ExiledExchange2.AppImage ee2-deck.sh ee2-deck.service uninstall.sh update.sh)

APP_DIR="$HOME/.local/share/ee2-deck"
UNIT_DIR="$HOME/.config/systemd/user"
CONF_DIR="$HOME/.config/ee2-deck"
# empty when the script is piped into bash: then there is no local copy
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-/nonexistent/x}")" 2>/dev/null && pwd || true)"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

command -v systemctl >/dev/null || die "systemd is required (SteamOS)."
for tool in python3 xdotool xprop; do
  command -v "$tool" >/dev/null || die "'$tool' is missing. It ships with SteamOS; is this a Steam Deck?"
done

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/ExiledExchange2.AppImage" ]; then
  for file in "${FILES[@]}"; do
    [ -f "$SCRIPT_DIR/$file" ] || die "$file is missing next to install.sh."
    cp "$SCRIPT_DIR/$file" "$tmp/$file"
  done
  # a build from source has no VERSION
  if [ -f "$SCRIPT_DIR/VERSION" ]; then cp "$SCRIPT_DIR/VERSION" "$tmp/VERSION"; fi
else
  case "$REPO" in
    __*__ | "") die "ExiledExchange2.AppImage is not next to install.sh and no release repository is set (EE2_DECK_REPO)." ;;
  esac
  for file in "${FILES[@]}" VERSION SHA256SUMS; do
    say "Downloading $file..."
    curl -fL --progress-bar -o "$tmp/$file" \
      "https://github.com/$REPO/releases/latest/download/$file" ||
      die "could not download $file from github.com/$REPO"
  done
  (cd "$tmp" && sha256sum --quiet -c --ignore-missing SHA256SUMS) || die "the download is damaged; run the installer again."
fi

say "Installing to $APP_DIR"
mkdir -p "$APP_DIR" "$UNIT_DIR" "$CONF_DIR"
# stop a running copy before replacing the AppImage
systemctl --user stop ee2-deck.service 2>/dev/null || true
install -m 755 "$tmp/ExiledExchange2.AppImage" "$APP_DIR/ExiledExchange2.AppImage"
install -m 755 "$tmp/ee2-deck.sh" "$APP_DIR/ee2-deck.sh"
install -m 755 "$tmp/uninstall.sh" "$APP_DIR/uninstall.sh"
install -m 755 "$tmp/update.sh" "$APP_DIR/update.sh"
install -m 644 "$tmp/ee2-deck.service" "$UNIT_DIR/ee2-deck.service"
if [ -f "$tmp/VERSION" ]; then install -m 644 "$tmp/VERSION" "$APP_DIR/VERSION"; else rm -f "$APP_DIR/VERSION"; fi
# an update downloaded earlier is older than or the same as this install
rm -rf "$APP_DIR/pending" "$APP_DIR/pending.part"

if [ ! -f "$CONF_DIR/env" ]; then
  cat >"$CONF_DIR/env" <<'EOF'
# Exiled Exchange 2 for Steam Deck: settings. Restart to apply:
#   systemctl --user restart ee2-deck
#
# Also show the price check in a browser on another device at http://<deck-ip>:8584.
# Opens the EE2 server (config, trade proxy) to your whole network: trusted networks only.
#EE2_LISTEN=0.0.0.0:8584
#
# Updates are downloaded in the background and installed the next time Gaming
# Mode starts. To turn that off:
#EE2_AUTO_UPDATE=0
EOF
fi

systemctl --user daemon-reload
systemctl --user enable ee2-deck.service >/dev/null
if systemctl --user is-active --quiet gamescope-session.target; then
  systemctl --user restart ee2-deck.service
fi

say "Done$( [ -f "$APP_DIR/VERSION" ] && echo ": $(cat "$APP_DIR/VERSION")"). Exiled Exchange 2 starts with Gaming Mode."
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
