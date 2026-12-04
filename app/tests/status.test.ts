import { describe, expect, it } from "vitest";
import { initialStatus, MISSES_BEFORE_CHANGE, statusText, statusWarns, steadyStatus, type Status, type StatusKind } from "../src/screen/status";

const s = (kind: StatusKind, text = ""): Status => ({ kind, text });
const feed = (ticks: Status[]) => ticks.reduce((st, x) => steadyStatus(st, x), initialStatus()).shown;
const missing = s("noHeader", "Nom de zone introuvable");

it("shows a found zone at once", () => {
  expect(feed([s("found", "A"), s("found", "B")])).toEqual(s("found", "B"));
});

it("ignores one or two bad readings between good ones", () => {
  expect(feed([s("found", "A"), s("unknown", "os)"), s("found", "A")])).toEqual(s("found", "A"));
  expect(feed([s("found", "A"), missing, missing])).toEqual(s("found", "A"));
});

it("gives way after three failed readings of the same kind in a row", () => {
  expect(feed([s("found", "A"), missing, missing, missing])).toEqual(missing);
});

it("shows the first message even when it is a failure", () => {
  expect(feed([s("noDofus", "Dofus n'est pas ouvert")])).toEqual(s("noDofus", "Dofus n'est pas ouvert"));
});

it("counts garbled unknown names as the same kind of failure", () => {
  expect(feed([s("found", "A"), s("unknown", "Vilage"), s("unknown", "Vlage"), s("unknown", "Vilag")])).toEqual(s("unknown", "Vilag"));
});

it("with timed readings, a failure must also last two seconds before it replaces a zone", () => {
  const timed = (ticks: [Status, number][]) => ticks.reduce((st, [x, at]) => steadyStatus(st, x, at), initialStatus()).shown;
  expect(timed([[s("found", "A"), 0], [missing, 300], [missing, 600], [missing, 900]])).toEqual(s("found", "A"));
  expect(timed([[s("found", "A"), 0], [missing, 300], [missing, 600], [missing, 2400]])).toEqual(missing);
});

it("shows only the messages a player can act on, whatever their wording", () => {
  expect(statusText(s("found", "Landes de Cania"))).toBe("");
  expect(statusText(s("unknown", "Plaines de Gl"))).toBe("");
  expect(statusText(s("noDofus", "Dofus n'est pas ouvert"))).toBe("");
  expect(statusText(missing)).toBe("Nom de zone introuvable");
  expect(statusText(null)).toBe("");
});

it("marks the messages that block the reading as a warning", () => {
  expect(statusWarns(missing)).toBe(true);
  expect(statusWarns(s("noOcr", "x"))).toBe(true);
  expect(statusWarns(s("found", "A"))).toBe(false);
  expect(statusWarns(s("noDofus", "x"))).toBe(false);
  expect(statusWarns(null)).toBe(false);
});

// a player's Mac captured nothing on its second display for days, and the panel kept the last zone without a word
// (Discord, 2026-12-02): the tick said « no-capture » and nothing showed it
describe("captures failing", () => {
  it("is a warning shown as is, once it lasts", () => {
    const failing = { kind: "noCapture" as const, text: "Dofight n'arrive pas à capturer" };
    expect(statusWarns(failing)).toBe(true);
    expect(statusText(failing)).toBe("Dofight n'arrive pas à capturer");
    let st = steadyStatus(initialStatus(), { kind: "found", text: "Landes de Cania" }, 0);
    for (let i = 1; i <= MISSES_BEFORE_CHANGE; i++) st = steadyStatus(st, failing, i * 1000);
    expect(st.shown).toEqual(failing);
    // captures again: the zone read replaces it at once
    expect(steadyStatus(st, { kind: "found", text: "Landes de Cania" }, 9000).shown?.kind).toBe("found");
  });
});

describe("screen recording not allowed (macOS)", () => {
  it("is a warning the player acts on, shown as is", () => {
    const s = { kind: "noPermission" as const, text: "Autorise Dofight" };
    expect(statusWarns(s)).toBe(true);
    expect(statusText(s)).toBe("Autorise Dofight");
  });
});
