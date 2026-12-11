---
title: Command-line options
---

# Command-line options


- `--no-overlay`
Disables the creation of the Overlay Window completely.
Can be useful for Linux users using APT in the browser.

- `--listen=[host][:port]`
Changes the listening address for the built-in server.
Can be useful for people with buggy VPN clients that won't let connect to a local address.
Use `--listen=0.0.0.0` in that case.
By default, the server gets a random port, so bookmarking the page in the browser is useless.
You can change that as well.

- `--no-updates` Disables automatic downloading of updates and, consequently,
their installation.

- `--clipboard-watch`
Opens the price check whenever item text appears in the clipboard,
instead of on the price check hotkey. Global hotkeys and simulated key
presses are not started. You copy the item in game yourself (Ctrl+C),
for example from a Steam Deck back button bound to Ctrl+C in Steam Input.
Meant for Steam Deck Gaming Mode, usually together with `--no-overlay`.

- `--gamescope-overlay`
Steam Deck Gaming Mode. The overlay becomes a gamescope external overlay
over the game, run EE2 on the Steam display (`DISPLAY=:0`). Input comes from
the Deck controller instead of hotkeys: L4 copies the item under the cursor
(Ctrl+Alt+C sent to the game) and opens the price check, R4 opens settings,
and the D-pad, A, X, Y, B, LB, RB and sticks drive the window. While the window
is open, the game's virtual controller is held so the game doesn't react.
Includes `--clipboard-watch`. Normally started by `deck/ee2-deck.sh`.

- `--game-display=:1`
With `--gamescope-overlay`: the X display the game runs on, where the copy
shortcut is sent. Default `:1`.

Since this tool is built on top of Electron/Chromium,
it also inherits all [their command-line options](https://www.electronjs.org/docs/latest/api/command-line-switches).
