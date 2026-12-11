import type { GamepadAction } from "../../../ipc/types";
import type { ServerEvents } from "../server";
import type { Logger } from "../RemoteLogger";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import { DeckController, type DeckButton, type DeckSticks } from "./DeckController";
import { GameInputBlock } from "./GameInputBlock";
import { GameCopy } from "./GameCopy";

// Steam Deck Gaming Mode: the overlay is a gamescope external overlay that
// only draws, so the price check is driven by the controller from here.
//
//   L4 (overlay closed)  copy the item under the cursor -> price check opens
//   R4                   open the settings (league etc.)
//   B (open)             back: leave settings, else close the overlay
//   B held 1s, L4 (open) close the overlay, the game gets the controller back
//   D-pad / left stick   move the focus over the controls of the price check
//   A                    press the focused control (filter, tab, button)
//   X                    edit mode on a filter: left/right min, up/down max
//   LB / RB              change the max value
//   Y                    search again with the changed filters
//   right stick          scroll the results
export const GAMESCOPE_OVERLAY_FLAG = "--gamescope-overlay";

export function gameDisplayFromArgs(): string {
  const arg = process.argv.find((a) => a.startsWith("--game-display="));
  return arg ? arg.slice("--game-display=".length) : ":1";
}

const REPEAT_DELAY = 350;
const REPEAT_INTERVAL = 110;
const STICK_THRESHOLD = 0.6;
const SCROLL_DEADZONE = 0.2;
const SCROLL_SPEED = 1400; // px per second at full deflection
const SCROLL_TICK = 33;
// holding B closes the overlay even if the page doesn't answer "back"
const FORCE_CLOSE_HOLD = 1000;

type Direction = "up" | "down" | "left" | "right";
const DPAD: Partial<Record<DeckButton, Direction>> = {
  UP: "up",
  DOWN: "down",
  LEFT: "left",
  RIGHT: "right",
};

export class GamescopeMode {
  private isOpen = false;
  private controller: DeckController;
  private inputBlock: GameInputBlock;
  private gameCopy: GameCopy;
  private repeatTimers = new Map<string, NodeJS.Timeout>();
  private stickDirection?: Direction;
  private scrollVelocity = 0;
  private scrollTimer?: NodeJS.Timeout;
  private forceCloseTimer?: NodeJS.Timeout;

  constructor(
    private server: ServerEvents,
    private logger: Logger,
    private overlay: OverlayWindow,
  ) {
    this.controller = new DeckController(logger);
    this.inputBlock = new GameInputBlock(logger);
    this.gameCopy = new GameCopy(logger, gameDisplayFromArgs());
  }

  start() {
    this.controller.on("down", this.handleDown);
    this.controller.on("up", this.handleUp);
    this.controller.on("sticks", this.handleSticks);
    this.controller.start();
    // the page asks to close after "back" with nothing left to go back from
    this.server.onEventAnyClient("OVERLAY->MAIN::focus-game", () => {
      this.close();
    });
    process.on("exit", () => {
      this.inputBlock.unblock();
    });
  }

  // called when an item was copied and the price check was sent to the clients
  open = () => {
    if (!this.isOpen) {
      this.isOpen = true;
      this.inputBlock.block();
      this.overlay.showGamescopeOverlay();
    }
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::focus-change",
      payload: { game: false, overlay: true, usingHotkey: false },
    });
  };

  private close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.stopAllRepeats();
    this.setScroll(0);
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::focus-change",
      payload: { game: true, overlay: false, usingHotkey: false },
    });
    this.overlay.hideGamescopeOverlay();
    // a button still held at this moment must not reach the game on release
    setTimeout(() => {
      this.inputBlock.unblock();
    }, 150);
  }

  private handleDown = (button: DeckButton) => {
    if (!this.isOpen) {
      if (button === "L4") this.gameCopy.copyItem();
      if (button === "R4") {
        this.open();
        this.send("settings");
      }
      return;
    }

    const direction = DPAD[button];
    if (direction) {
      this.startRepeat(button, direction);
      return;
    }
    switch (button) {
      case "B":
        this.send("back");
        this.forceCloseTimer = setTimeout(() => {
          this.forceCloseTimer = undefined;
          this.close();
        }, FORCE_CLOSE_HOLD);
        break;
      case "L4":
        this.close();
        break;
      case "R4":
        this.send("settings");
        break;
      case "A":
        this.send("toggle");
        break;
      case "X":
        this.send("edit");
        break;
      case "Y":
        this.send("search");
        break;
      case "LB":
        this.startRepeat(button, "max-down");
        break;
      case "RB":
        this.startRepeat(button, "max-up");
        break;
    }
  };

  private handleUp = (button: DeckButton) => {
    this.stopRepeat(button);
    if (button === "B" && this.forceCloseTimer) {
      clearTimeout(this.forceCloseTimer);
      this.forceCloseTimer = undefined;
    }
  };

  private handleSticks = (sticks: DeckSticks) => {
    if (!this.isOpen) return;

    const direction = stickDirection(sticks.leftX, sticks.leftY);
    if (direction !== this.stickDirection) {
      this.stopRepeat("stick");
      this.stickDirection = direction;
      if (direction) this.startRepeat("stick", direction);
    }

    const y = Math.abs(sticks.rightY) > SCROLL_DEADZONE ? -sticks.rightY : 0;
    this.setScroll(y);
  };

  private setScroll(velocity: number) {
    this.scrollVelocity = velocity;
    if (velocity !== 0 && !this.scrollTimer) {
      this.scrollTimer = setInterval(() => {
        const amount = Math.round(
          (this.scrollVelocity * SCROLL_SPEED * SCROLL_TICK) / 1000,
        );
        if (amount !== 0) this.send("scroll", amount);
      }, SCROLL_TICK);
    } else if (velocity === 0 && this.scrollTimer) {
      clearInterval(this.scrollTimer);
      this.scrollTimer = undefined;
    }
  }

  private startRepeat(key: string, action: GamepadAction) {
    this.stopRepeat(key);
    this.send(action);
    this.repeatTimers.set(
      key,
      setTimeout(() => {
        this.repeatTimers.set(
          key,
          setInterval(() => {
            this.send(action);
          }, REPEAT_INTERVAL),
        );
      }, REPEAT_DELAY),
    );
  }

  private stopRepeat(key: string) {
    const timer = this.repeatTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      clearInterval(timer);
      this.repeatTimers.delete(key);
    }
  }

  private stopAllRepeats() {
    for (const key of [...this.repeatTimers.keys()]) this.stopRepeat(key);
    this.stickDirection = undefined;
  }

  private send(action: GamepadAction, amount?: number) {
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::gamepad",
      payload: { action, amount },
    });
  }
}

function stickDirection(x: number, y: number): Direction | undefined {
  if (Math.max(Math.abs(x), Math.abs(y)) < STICK_THRESHOLD) return undefined;
  if (Math.abs(y) >= Math.abs(x)) return y > 0 ? "up" : "down";
  return x > 0 ? "right" : "left";
}
