import { describe, expect, it } from "vitest";
import { missedZone, type MissedZone } from "../src/screen/missedZone";
import { initialStatus, statusText, statusWarns, steadyStatus } from "../src/screen/status";

// the UX review of 2026-12-24: a player without the coordinates option waited with no word, and a place Dofight does
// not know kept the last zone's monsters on screen with no word either
const header = (x: number | null, cut = false) => ({ title: "Zone inconnue (Nulle part)", x, y: x, cut });
const read = (over: Partial<MissedZone> = {}): MissedZone => ({ header: null, found: false, bar: "calm", follows: true, songe: false, coordsSeen: false, ...over });

describe("missedZone", () => {
  it("points to the coordinates option when the corner gives no header, or a text without coordinates", () => {
    expect(missedZone(read())).toBe("noHeader");
    expect(missedZone(read({ header: header(null) }))).toBe("noHeader");
  });

  it("does not once coordinates were read: the option is on, something covers the corner", () => {
    expect(missedZone(read({ coordsSeen: true }))).toBeNull();
    expect(missedZone(read({ header: header(null), coordsSeen: true }))).toBeNull();
  });

  it("says a place with coordinates is not recognised, unless its name is cut", () => {
    expect(missedZone(read({ header: header(99), coordsSeen: true }))).toBe("unplaced");
    expect(missedZone(read({ header: header(99, true), coordsSeen: true }))).toBeNull();
  });

  it("says nothing for a zone found, in a fight, without the game's bar, in Songes, or when the zone is not followed", () => {
    expect(missedZone(read({ header: header(99), found: true }))).toBeNull();
    expect(missedZone(read({ bar: "fight" }))).toBeNull();
    expect(missedZone(read({ bar: "unknown" }))).toBeNull(); // the login screen
    expect(missedZone(read({ bar: null }))).toBeNull(); // Dofight itself in front: the game was not read
    expect(missedZone(read({ songe: true }))).toBeNull();
    expect(missedZone(read({ follows: false }))).toBeNull();
  });
});

describe("its line", () => {
  it.each(["noHeader", "unplaced"] as const)("%s waits for readings in a row, even as the first message", (kind) => {
    const next = { kind, text: "aide" };
    let st = steadyStatus(initialStatus(), next, 0);
    expect(statusText(st.shown)).toBe("");
    st = steadyStatus(st, next, 1000);
    expect(statusText(st.shown)).toBe("");
    st = steadyStatus(st, next, 2500);
    expect(statusText(st.shown)).toBe("aide");
    expect(steadyStatus(st, { kind: "found", text: "Astrub" }, 2600).shown?.kind).toBe("found");
  });

  it("an unrecognised place already said takes its new text at once (a search opened over the list)", () => {
    const st = { shown: { kind: "unplaced" as const, text: "avec la liste" }, pending: null, count: 0 };
    expect(steadyStatus(st, { kind: "unplaced", text: "sans la liste" }, 0).shown?.text).toBe("sans la liste");
  });

  it("an unrecognised place is a note, not a warning", () => {
    expect(statusWarns({ kind: "unplaced", text: "x" })).toBe(false);
  });
});
