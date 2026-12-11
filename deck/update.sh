#!/bin/bash
# Exiled Exchange 2 for Steam Deck: background update check.
#
# ee2-deck.sh starts this with Gaming Mode. When the latest GitHub release
# differs from the installed one, it is downloaded and checked against the
# release checksums into pending/. ee2-deck.sh installs it the next time
# Gaming Mode starts, before EE2 runs, so a running EE2 is never replaced.
#
# Turn off with EE2_AUTO_UPDATE=0 in ~/.config/ee2-deck/env.
set -euo pipefail

# set by the release build; override with EE2_DECK_REPO=owner/repo
REPO="${EE2_DECK_REPO:-__GITHUB_REPOSITORY__}"
FILES=(ExiledExchange2.AppImage ee2-deck.sh ee2-deck.service uninstall.sh update.sh VERSION)
APP_DIR="$(cd "$(dirname "$0")" && pwd)"

case "$REPO" in __*__ | "") exit 0 ;; esac # a build from source: no release to follow
[ "${EE2_AUTO_UPDATE:-1}" = 0 ] && exit 0

url="https://github.com/$REPO/releases/latest/download"
# Gaming Mode starts before the network is up after a boot or wake
sleep "${EE2_UPDATE_DELAY:-60}"
latest="$(curl -fsSL --retry 5 --retry-delay 30 --retry-all-errors "$url/VERSION")" || exit 0
current="$(cat "$APP_DIR/VERSION" 2>/dev/null || true)"
[ -n "$latest" ] && [ "$latest" != "$current" ] || exit 0
[ "$(cat "$APP_DIR/pending/VERSION" 2>/dev/null || true)" = "$latest" ] && exit 0

echo "Downloading update $latest (installed: ${current:-unknown})"
part="$APP_DIR/pending.part"
rm -rf "$part"
mkdir -p "$part"
trap 'rm -rf "$part"' ERR # a failed or damaged download is not kept
for file in "${FILES[@]}" SHA256SUMS; do
  curl -fsSL --retry 3 -o "$part/$file" "$url/$file"
done
(cd "$part" && sha256sum --quiet -c --ignore-missing SHA256SUMS)
[ "$(cat "$part/VERSION")" = "$latest" ] # the release did not change mid-download

rm -rf "$APP_DIR/pending"
mv "$part" "$APP_DIR/pending"
echo "Update $latest is ready: it is installed the next time Gaming Mode starts."
