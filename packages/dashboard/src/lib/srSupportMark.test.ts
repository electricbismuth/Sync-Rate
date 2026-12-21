import { describe, expect, it } from "vitest";
import { createThemeTapGuard } from "./srSupportMark";

describe("createThemeTapGuard", () => {
  it("unlocks after 10 taps on the same theme within the window", () => {
    let unlocked = 0;
    let t = 0;
    const tap = createThemeTapGuard(() => {
      unlocked += 1;
    }, { now: () => t });

    for (let i = 0; i < 9; i++) {
      t += 100;
      tap("preset:classic");
    }
    expect(unlocked).toBe(0);
    t += 100;
    tap("preset:classic");
    expect(unlocked).toBe(1);
  });

  it("resets when the theme id changes", () => {
    let unlocked = 0;
    let t = 0;
    const tap = createThemeTapGuard(() => {
      unlocked += 1;
    }, { now: () => t });

    for (let i = 0; i < 9; i++) {
      t += 100;
      tap("preset:classic");
    }
    t += 100;
    tap("preset:other"); // 1 — counter resets on theme change
    for (let i = 0; i < 8; i++) {
      t += 100;
      tap("preset:other");
    }
    expect(unlocked).toBe(0);
    t += 100;
    tap("preset:other"); // 10
    expect(unlocked).toBe(1);
  });

  it("drops taps that fall outside the window", () => {
    let unlocked = 0;
    let t = 0;
    const tap = createThemeTapGuard(() => {
      unlocked += 1;
    }, { windowMs: 5000, now: () => t });

    for (let i = 0; i < 9; i++) {
      t += 100;
      tap("graphic:starship");
    }
    t += 6000;
    tap("graphic:starship");
    expect(unlocked).toBe(0);
  });
});
