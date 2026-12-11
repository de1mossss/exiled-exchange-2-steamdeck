import { execFile } from "node:child_process";
import type { Logger } from "../RemoteLogger";
import { hostEnv } from "./hostEnv";

// One player button press -> one Ctrl+Alt+C to the game, the same thing the
// price check hotkey does on Windows. The game runs on its own Xwayland
// display under gamescope, so the key goes there through xdotool (XTest).
export class GameCopy {
  constructor(
    private logger: Logger,
    private gameDisplay: string,
  ) {}

  copyItem() {
    execFile(
      "xdotool",
      ["key", "--clearmodifiers", "ctrl+alt+c"],
      { env: hostEnv({ DISPLAY: this.gameDisplay }), timeout: 2000 },
      (err) => {
        if (err) {
          this.logger.write(`error [GameCopy] xdotool: ${err.message}`);
        }
      },
    );
  }
}
