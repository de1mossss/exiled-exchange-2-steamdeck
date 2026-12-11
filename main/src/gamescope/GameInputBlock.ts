import { spawn, type ChildProcess } from "node:child_process";
import type { Logger } from "../RemoteLogger";
import { hostEnv } from "./hostEnv";

// While the price check is open, the game must not receive the controller:
// D-pad and A would move and pick up items in the inventory.
// The game reads Steam's virtual Xbox 360 pad through evdev, so an exclusive
// EVIOCGRAB on that device silences it. Node has no ioctl, so a tiny python3
// helper (python3 ships with SteamOS) holds the grab until its stdin closes:
// if EE2 dies, the pipe closes and the game gets its controller back.
const GRAB_SCRIPT = `
import fcntl, glob, os, sys
EVIOCGRAB = 0x40044590
held = []
for dev in glob.glob("/sys/class/input/event*"):
    try:
        name = open(dev + "/device/name").read().strip()
    except OSError:
        continue
    if not name.startswith("Microsoft X-Box 360 pad"):
        continue
    try:
        fd = os.open("/dev/input/" + os.path.basename(dev), os.O_RDONLY | os.O_NONBLOCK)
        fcntl.ioctl(fd, EVIOCGRAB, 1)
        held.append(fd)
    except OSError as e:
        print("skip", dev, e, file=sys.stderr, flush=True)
print("grabbed", len(held), flush=True)
sys.stdin.read()
`;

export class GameInputBlock {
  private helper?: ChildProcess;

  constructor(private logger: Logger) {}

  get isBlocked() {
    return this.helper != null;
  }

  block() {
    if (this.helper) return;
    const helper = spawn("python3", ["-I", "-c", GRAB_SCRIPT], {
      stdio: ["pipe", "pipe", "pipe"],
      env: hostEnv(),
    });
    helper.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text === "grabbed 0") {
        this.logger.write("warn [GameInputBlock] No virtual gamepad to block.");
      }
    });
    helper.stderr.on("data", (chunk: Buffer) => {
      this.logger.write(`warn [GameInputBlock] ${chunk.toString().trim()}`);
    });
    helper.on("error", (err) => {
      this.logger.write(`error [GameInputBlock] ${err.message}`);
    });
    helper.on("exit", () => {
      if (this.helper === helper) this.helper = undefined;
    });
    this.helper = helper;
  }

  unblock() {
    const helper = this.helper;
    if (!helper) return;
    this.helper = undefined;
    helper.stdin?.end();
    setTimeout(() => {
      if (helper.exitCode == null) helper.kill();
    }, 500);
  }
}
