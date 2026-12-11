import { clipboard, screen } from "electron";
import type { ServerEvents } from "../server";
import type { Logger } from "../RemoteLogger";
import { isPoeItem } from "./HostClipboard";

const POLL_INTERVAL = 50;
// If the marker could not replace the item text in the clipboard,
// the same text must not fire the price check on every poll.
const SAME_TEXT_COOLDOWN = 1000;

export const CLIPBOARD_WATCH_FLAG = "--clipboard-watch";

// Price check without hotkeys or simulated key presses:
// the player copies an item in game (e.g. Ctrl+C bound to a Steam Deck
// back button) and the copied item text triggers the price check.
export class ClipboardWatcher {
  private timer?: NodeJS.Timeout;
  private lastText = "";
  private lastTime = 0;

  constructor(
    private server: ServerEvents,
    private logger: Logger,
    private onItem?: () => void,
  ) {}

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.poll();
    }, POLL_INTERVAL);
    this.logger.write("info [ClipboardWatcher] Watching the clipboard.");
  }

  private poll() {
    const text = clipboard.readText();
    if (!isPoeItem(text)) return;

    const now = Date.now();
    if (text === this.lastText && now - this.lastTime < SAME_TEXT_COOLDOWN) {
      return;
    }
    this.lastText = text;
    this.lastTime = now;

    // The marker makes a second copy of the same item count as new.
    clipboard.writeText(`__EE2_FORCE_EMPTY_${now}`);

    const { bounds } = screen.getPrimaryDisplay();
    // broadcast: the overlay and a browser on another device can both show it
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::item-text",
      payload: {
        target: "price-check",
        clipboard: text,
        position: {
          x: Math.round(bounds.x + bounds.width / 2),
          y: Math.round(bounds.y + bounds.height / 2),
        },
        focusOverlay: true,
      },
    });
    this.onItem?.();
  }
}
