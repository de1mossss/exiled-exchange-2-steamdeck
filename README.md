# Exiled Exchange 2 for Steam Deck

A fork of [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (by Kvan7) that adds a **Steam Deck
Gaming Mode** mode: the Path of Exile 2 price check opens over the game and is driven by the Deck's controller.
No keyboard, mouse or Desktop Mode needed while you play.

> **Unofficial.** This is not the official Exiled Exchange 2 and not supported by its author. Please report
> Steam Deck problems [here](https://github.com/de1mossss/exiled-exchange-2-steamdeck/issues), not upstream.
> For Windows and desktop Linux use the [official release](https://github.com/Kvan7/Exiled-Exchange-2/releases).

**Status: early testing.** Overlay, controller navigation, settings and installer work on a Deck (SteamOS 3.8).
Price checking an item from the game with L4 is still being tested.

## Install

1. Switch to **Desktop Mode** and open **Konsole**.
2. Run:
   ```bash
   curl -fsSL https://github.com/de1mossss/exiled-exchange-2-steamdeck/releases/latest/download/install.sh | bash
   ```
   Or download `install.sh` from the [latest release](https://github.com/de1mossss/exiled-exchange-2-steamdeck/releases/latest)
   and run `bash install.sh`.
3. Go back to **Gaming Mode** and start Path of Exile 2. Exiled Exchange 2 starts by itself in the background.
4. Press **R4**, open *Price check* in the settings and choose your **league**, then *Save*.

Everything goes to your home folder (`~/.local/share/ee2-deck`); the SteamOS system is not changed and nothing is
installed with `pacman`. It uses only tools that ship with SteamOS (`python3`, `xdotool`, `xprop`).

## Controls

| Button | In game | In the price check |
| --- | --- | --- |
| **L4** | price check the item under the cursor | close |
| **R4** | open settings | settings |
| **D-pad / left stick** | | move between filters, tabs, buttons |
| **A** | | press: tick a filter, open a tab, choose an option |
| **X** | | edit values: ←→ change min, ↑↓ change max, A or B to finish |
| **Y** | | search |
| **LB / RB** | | lower / raise the focused max value |
| **Right stick** | | scroll the results |
| **B** | | back, close settings (without saving), close; hold 1 s to force close |

While the price check is open, the game does not get controller input. The game client language must be
**English**.

Keep **L4 and R4 unbound** in the game's Steam Input layout, or the game also reacts to them.

## Updates

Item, mod and unique data comes with Exiled Exchange 2 releases. A new upstream release is merged here
automatically and released as a new Steam Deck version. The Deck checks for it when Gaming Mode starts, downloads
it in the background, checks it against the release checksums, and installs it the next time Gaming Mode starts.
EE2's own updater is turned off: it would replace this build with one without the Steam Deck mode.

To update right away, run the install command again. To turn automatic updates off, see Settings.

## Settings

`~/.config/ee2-deck/env`, then `systemctl --user restart ee2-deck`:

| Setting | |
| --- | --- |
| `EE2_AUTO_UPDATE=0` | don't check for updates |
| `EE2_LISTEN=0.0.0.0:8584` | also show the price check in a browser on another device, at `http://<deck-ip>:8584`. **This opens the EE2 server (settings, trade proxy) to your whole network: trusted home networks only.** |

## Uninstall

```bash
bash ~/.local/share/ee2-deck/uninstall.sh           # keep your EE2 settings
bash ~/.local/share/ee2-deck/uninstall.sh --purge   # remove them too
```

## Troubleshooting

- Logs: `journalctl --user -u ee2-deck`
- Is it running? `systemctl --user status ee2-deck`
- Nothing happens on L4: check the game language is English and the cursor is on an item.

## How it works

In Gaming Mode, gamescope runs the game on its own X display (`:1`) and Steam on `:0`. EE2 runs on `:0` as a
gamescope *external overlay*, drawn over the game. Gamescope overlays get no input, so EE2 reads the Deck controller
directly (`/dev/hidraw`, alongside Steam) and, while its window is open, holds the virtual game controller
(`EVIOCGRAB`) so the game doesn't move. **L4** sends the game's own "copy item" shortcut (Ctrl+Alt+C) to the game's
display; the item text arrives in the clipboard and EE2 checks its price as usual.

Command-line options added to EE2: `--gamescope-overlay`, `--game-display`, `--clipboard-watch`
(see [docs/cmd-flags.md](docs/cmd-flags.md)). Without them EE2 works as upstream.

## Game rules

One button press is one action by the player: L4 copies one item, the same as pressing Ctrl+Alt+C yourself. The
game's memory is not read, nothing is injected into the game, and no game actions are automated.

## Building

See [DEVELOPING.md](DEVELOPING.md). The Steam Deck files are in [`deck/`](deck); the release build is
[`.github/workflows/steamdeck.yml`](.github/workflows/steamdeck.yml).

## Credits and license

[MIT](LICENSE). Exiled Exchange 2 is by [Kvan7](https://github.com/Kvan7/Exiled-Exchange-2) and its contributors, a
fork of [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) by SnosMe. The Steam Deck mode was
written with an AI coding assistant; for that reason it is not submitted upstream, whose
[AI policy](AI_POLICY.md) does not accept such code.

Not affiliated with or endorsed by Grinding Gear Games.
