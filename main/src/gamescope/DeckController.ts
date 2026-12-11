import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import type { Logger } from "../RemoteLogger";
import { hostEnv } from "./hostEnv";

// Reads the Steam Deck built-in controller from hidraw, next to Steam.
// hidraw gives every reader a copy of each report: nothing is grabbed here,
// the game and Steam Input keep receiving the controller as usual.
// Report layout: linux drivers/hid/hid-steam.c, ID_CONTROLLER_DECK_STATE.
//
// The reading happens in a python3 helper (python3 ships with SteamOS):
// blocking reads of hidraw nodes that never send anything would otherwise
// hold libuv threadpool threads forever and stall file I/O of the app.
// The helper prints a line only when buttons or sticks change:
//   <buttons bytes 8-15 as hex> <left x> <left y> <right x> <right y>
// with sticks as -32..31 (deadzone applied, so a resting stick prints nothing).
const READER_SCRIPT = `
import glob, os, select, sys, time
REPORT_DECK_STATE = 9
def devices():
    found = []
    for path in sorted(glob.glob("/dev/hidraw*")):
        try:
            uevent = open("/sys/class/hidraw/%s/device/uevent" % os.path.basename(path)).read()
            if "000028DE:00001205" in uevent:
                found.append(os.open(path, os.O_RDONLY | os.O_NONBLOCK))
        except OSError as e:
            print("skip", path, e, file=sys.stderr, flush=True)
    return found
fds = devices()
if not fds:
    print("no controller", file=sys.stderr, flush=True)
    sys.exit(3)
last = None
while True:
    ready, _, _ = select.select(fds, [], [], 1.0)
    for fd in ready:
        try:
            data = os.read(fd, 64)
        except BlockingIOError:
            continue
        if len(data) < 56 or data[2] != REPORT_DECK_STATE:
            continue
        sticks = [int.from_bytes(data[i:i + 2], "little", signed=True) >> 10 for i in (48, 50, 52, 54)]
        sticks = [0 if abs(v) <= 3 else v for v in sticks]
        line = data[8:16].hex() + " " + " ".join(map(str, sticks))
        if line != last:
            last = line
            sys.stdout.write(line + "\\n")
            sys.stdout.flush()
`;

export type DeckButton =
  | "A"
  | "B"
  | "X"
  | "Y"
  | "LB"
  | "RB"
  | "UP"
  | "DOWN"
  | "LEFT"
  | "RIGHT"
  | "VIEW"
  | "MENU"
  | "L4"
  | "R4"
  | "L5"
  | "R5";

// [button, byte in the report, bit]
const BUTTON_BITS: ReadonlyArray<[DeckButton, number, number]> = [
  ["A", 8, 7],
  ["B", 8, 5],
  ["X", 8, 6],
  ["Y", 8, 4],
  ["LB", 8, 3],
  ["RB", 8, 2],
  ["UP", 9, 0],
  ["RIGHT", 9, 1],
  ["LEFT", 9, 2],
  ["DOWN", 9, 3],
  ["VIEW", 9, 4],
  ["MENU", 9, 6],
  ["L5", 9, 7],
  ["R5", 10, 0],
  ["L4", 13, 1],
  ["R4", 13, 2],
];

export interface DeckSticks {
  // -1..1, up and right are positive
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
}

// events: "down" / "up" (DeckButton), "sticks" (DeckSticks)
export class DeckController extends EventEmitter {
  private pressed = new Set<DeckButton>();
  private helper?: ChildProcess;
  private buffered = "";

  constructor(private logger: Logger) {
    super();
  }

  start() {
    if (this.helper) return;
    const helper = spawn("python3", ["-I", "-u", "-c", READER_SCRIPT], {
      stdio: ["ignore", "pipe", "pipe"],
      env: hostEnv(),
    });
    helper.stdout.setEncoding("utf-8");
    helper.stdout.on("data", (chunk: string) => {
      this.buffered += chunk;
      const lines = this.buffered.split("\n");
      this.buffered = lines.pop()!;
      for (const line of lines) this.handleLine(line);
    });
    helper.stderr.on("data", (chunk: Buffer) => {
      this.logger.write(`warn [DeckController] ${chunk.toString().trim()}`);
    });
    helper.on("error", (err) => {
      this.logger.write(`error [DeckController] ${err.message}`);
    });
    helper.on("exit", (code) => {
      if (this.helper !== helper) return;
      this.helper = undefined;
      this.releaseAll();
      this.logger.write(
        `warn [DeckController] Reader exited (${code}), restarting in 5s.`,
      );
      setTimeout(() => {
        this.start();
      }, 5000);
    });
    this.helper = helper;
    process.on("exit", () => {
      helper.kill();
    });
    this.logger.write("info [DeckController] Reading the Steam Deck controller.");
  }

  private releaseAll() {
    for (const button of this.pressed) this.emit("up", button);
    this.pressed.clear();
  }

  private handleLine(line: string) {
    const [hex, ...sticks] = line.trim().split(" ");
    if (!hex || hex.length !== 16 || sticks.length !== 4) return;
    const bytes = Buffer.from(hex, "hex"); // report bytes 8..15

    for (const [button, byte, bit] of BUTTON_BITS) {
      const isDown = (bytes[byte - 8] & (1 << bit)) !== 0;
      if (isDown === this.pressed.has(button)) continue;
      if (isDown) {
        this.pressed.add(button);
        this.emit("down", button);
      } else {
        this.pressed.delete(button);
        this.emit("up", button);
      }
    }

    const [leftX, leftY, rightX, rightY] = sticks.map((v) => Number(v) / 31);
    this.emit("sticks", { leftX, leftY, rightX, rightY } satisfies DeckSticks);
  }
}
