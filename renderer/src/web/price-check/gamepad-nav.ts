import { nextTick } from "vue";
import { MainProcess } from "@/web/background/IPC";
import type { GamepadAction } from "@ipc/types";

// Steam Deck Gaming Mode: the main process reads the controller and sends
// actions here, because the overlay never gets input focus under gamescope.
//
// D-pad moves a focus frame spatially over every control of the widget:
// filter rows (data-gamepad="row"), buttons, tabs, toggles. A presses it.
// X on a row with number inputs enters edit mode: left/right change the min
// value, up/down the max; X or A leaves edit mode.
// Elements inside [data-gamepad-skip] are left out (e.g. the window close button,
// which would hide the widget without the main process knowing).

const FOCUS_CLASS = "gamepad-focus";
const EDIT_CLASS = "gamepad-edit";
const FOCUSABLE = '[data-gamepad="row"], button, a[href], select';

type Direction = "up" | "down" | "left" | "right";

export interface GamepadNavOptions {
  // the widget the controller acts on (settings when open, else the price check)
  getRoot: () => HTMLElement | null;
  openSettings: () => void;
  // B: return true if something was closed (e.g. settings), false to close the overlay
  back: () => boolean;
}

export function useGamepadNav({ getRoot, openSettings, back }: GamepadNavOptions) {
  let focused: HTMLElement | undefined;
  let editing = false;

  injectStyle();

  function focusables(): HTMLElement[] {
    const root = getRoot();
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) =>
        el.offsetParent !== null &&
        !el.closest("[data-gamepad-skip]") &&
        !(el instanceof HTMLButtonElement && el.disabled) &&
        // a button inside a row is driven through the row
        (el.dataset.gamepad === "row" ||
          !el.parentElement?.closest('[data-gamepad="row"]')),
    );
  }

  function setFocus(el: HTMLElement | undefined) {
    getRoot()
      ?.querySelectorAll(`.${FOCUS_CLASS}, .${EDIT_CLASS}`)
      .forEach((e) => e.classList.remove(FOCUS_CLASS, EDIT_CLASS));
    focused = el;
    if (!el) return;
    el.classList.add(editing ? EDIT_CLASS : FOCUS_CLASS);
    el.scrollIntoView({ block: "nearest" });
  }

  // after a click the DOM may change: keep the element or the nearest one
  function ensureFocus() {
    const all = focusables();
    if (focused && all.includes(focused)) {
      setFocus(focused);
      return;
    }
    editing = false;
    setFocus(all[0]);
  }

  function move(direction: Direction) {
    const all = focusables();
    if (!focused || !all.includes(focused)) {
      setFocus(all[0]);
      return;
    }
    const next = nearestInDirection(focused, all, direction);
    if (next) setFocus(next);
  }

  function handle(action: GamepadAction, amount?: number) {
    switch (action) {
      case "up":
      case "down":
        if (editing) {
          stepInput(focused, 1, action === "up" ? 1 : -1);
        } else {
          move(action);
        }
        break;
      case "left":
      case "right":
        if (editing) {
          stepInput(focused, 0, action === "right" ? 1 : -1);
        } else {
          move(action);
        }
        break;
      case "max-down":
      case "max-up":
        stepInput(focused, 1, action === "max-up" ? 1 : -1);
        break;
      case "edit":
        if (editing) {
          editing = false;
        } else if (focused?.querySelector("input")) {
          editing = true;
        }
        setFocus(focused);
        break;
      case "toggle": {
        if (editing) {
          editing = false;
          setFocus(focused);
          break;
        }
        if (!focused) {
          ensureFocus();
          break;
        }
        const target =
          focused.dataset.gamepad === "row" &&
          !(focused instanceof HTMLButtonElement)
            ? focused.querySelector("button")
            : focused;
        if (target) press(target);
        nextTick(ensureFocus);
        break;
      }
      case "search":
        {
          const search = getRoot()?.querySelector<HTMLElement>(
            '[data-gamepad="search"]',
          );
          if (search) press(search);
        }
        nextTick(ensureFocus);
        break;
      case "scroll":
        scrollResults(getRoot(), amount ?? 0);
        break;
      case "settings":
        editing = false;
        openSettings();
        nextTick(() => {
          focused = undefined;
          ensureFocus();
        });
        break;
      case "back":
        if (editing) {
          editing = false;
          setFocus(focused);
        } else if (back()) {
          nextTick(() => {
            focused = undefined;
            ensureFocus();
          });
        } else {
          MainProcess.sendEvent({
            name: "OVERLAY->MAIN::focus-game",
            payload: undefined,
          });
        }
        break;
    }
  }

  MainProcess.onEvent("MAIN->OVERLAY::gamepad", (e) => {
    handle(e.action, e.amount);
  });

  // a new item was opened: start from the first control
  MainProcess.onEvent("MAIN->CLIENT::item-text", () => {
    editing = false;
    focused = undefined;
    nextTick(ensureFocus);
  });

}

// the closest element in the given direction, by the gap between the edges
// (rows are wide: comparing centers would skip them). Elements that overlap
// the current one across the movement axis win; ties go to the aligned start edge.
function nearestInDirection(
  from: HTMLElement,
  all: HTMLElement[],
  direction: Direction,
): HTMLElement | undefined {
  const a = from.getBoundingClientRect();
  const vertical = direction === "up" || direction === "down";
  let best: HTMLElement | undefined;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const b = el.getBoundingClientRect();
    let gap: number;
    switch (direction) {
      case "up":
        gap = a.top - b.bottom;
        break;
      case "down":
        gap = b.top - a.bottom;
        break;
      case "left":
        gap = a.left - b.right;
        break;
      case "right":
        gap = b.left - a.right;
        break;
    }
    if (gap < -2) continue;
    const cross = vertical
      ? Math.max(0, b.left - a.right, a.left - b.right)
      : Math.max(0, b.top - a.bottom, a.top - b.bottom);
    const align = vertical
      ? Math.abs(b.left - a.left)
      : Math.abs(b.top - a.top);
    const score = Math.max(0, gap) + cross * 3 + align * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

// a mouse-like click: EE2 handlers treat detail === 0 as keyboard activation
// (e.g. a filter row then submits the search instead of toggling)
function press(el: HTMLElement) {
  if (el instanceof HTMLSelectElement) {
    // no dropdown with a controller: A cycles through the options
    if (!el.options.length) return;
    el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  el.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
      view: window,
    }),
  );
}

function stepInput(row: HTMLElement | undefined, which: 0 | 1, dir: 1 | -1) {
  const inputs = row?.querySelectorAll("input");
  const input = inputs?.[which];
  if (!inputs || !input) return;
  // an empty max starts from the min value
  const fallback = which === 1 ? Number(inputs[0].value) || 0 : 0;
  const base = input.value !== "" ? Number(input.value) : fallback;
  const isFractional = !Number.isInteger(base);
  const step = isFractional ? 0.1 : 1;
  const next = Math.round((base + dir * step) * 10) / 10;
  input.value = String(next);
  // v-model listens to "input"
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function scrollResults(root: HTMLElement | null, amount: number) {
  if (!root) return;
  const scrollable = Array.from(root.querySelectorAll<HTMLElement>("*")).find(
    (el) =>
      el.scrollHeight > el.clientHeight + 1 &&
      /(auto|scroll)/.test(getComputedStyle(el).overflowY),
  );
  scrollable?.scrollBy({ top: amount });
}

function injectStyle() {
  if (document.getElementById("gamepad-nav-style")) return;
  const style = document.createElement("style");
  style.id = "gamepad-nav-style";
  // inset shadow instead of outline: tabs and others sit in overflow:hidden boxes
  style.textContent = `
  .${FOCUS_CLASS} {
    box-shadow: inset 0 0 0 2px #f59e0b !important;
    border-radius: 0.25rem;
  }
  .${EDIT_CLASS} {
    box-shadow: inset 0 0 0 3px #22d3ee !important;
    border-radius: 0.25rem;
  }`;
  document.head.appendChild(style);
}
