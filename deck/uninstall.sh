#!/bin/bash
# Remove Exiled Exchange 2 for Steam Deck.
# --purge also removes the Deck settings (~/.config/ee2-deck) and the EE2
# configuration (~/.config/exiled-exchange-2: league, filters, hotkeys).
set -euo pipefail

systemctl --user disable --now ee2-deck.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/ee2-deck.service"
systemctl --user daemon-reload
rm -rf "$HOME/.local/share/ee2-deck"

if [ "${1:-}" = "--purge" ]; then
  rm -rf "$HOME/.config/ee2-deck" "$HOME/.config/exiled-exchange-2"
fi
echo "Exiled Exchange 2 for Steam Deck removed."
