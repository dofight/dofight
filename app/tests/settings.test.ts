import { describe, expect, it } from "vitest";
import { DEFAULTS, loadSettings, saveSettings } from "../src/settings";

const store = (value: string | null) => ({ getItem: () => value });

describe("settings", () => {
  it("defaults: the resistances shown; HP, AP, MP and initiative in the stats sheet only (owner, 2026-12-29)", () => {
    expect(DEFAULTS.spells).toBe(true);
    expect(DEFAULTS.tagsMechanic).toBe(true);
    expect(DEFAULTS.details).toBe(false);
    expect(DEFAULTS.resistances).toBe(true);
    expect(DEFAULTS.preview).toBe(true);
    expect(DEFAULTS.expandAll).toBe(false);
    expect(DEFAULTS).toMatchObject({ opacity: 1, autoFight: true, showWanted: true, hideWhenAway: false, showSpecial: false, referenceWindow: null });
  });

  it("an empty store gives the defaults", () => {
    expect(loadSettings(store(null))).toEqual(DEFAULTS);
  });

  it("text size: 100 % by default, one of 90, 100 or 110 % (the nearest)", () => {
    expect(DEFAULTS.textSize).toBe(100);
    expect(loadSettings(store('{"textSize":110}')).textSize).toBe(110);
    expect(loadSettings(store('{"textSize":500}')).textSize).toBe(110);
    expect(loadSettings(store('{"textSize":10}')).textSize).toBe(90);
    expect(loadSettings(store('{"textSize":104}')).textSize).toBe(100);
    expect(loadSettings(store('{"textSize":"big"}')).textSize).toBe(100);
  });

  it("bad JSON gives the defaults", () => {
    expect(loadSettings(store("{not json"))).toEqual(DEFAULTS);
  });

  it("keeps known keys, drops unknown ones", () => {
    const s = loadSettings(store('{"spells":false,"bogus":1}'));
    expect(s.spells).toBe(false);
    expect("bogus" in s).toBe(false);
  });

  it("keeps the old « monstres de quête » choice for the special monsters", () => {
    expect(loadSettings(store('{"showQuest":true}')).showSpecial).toBe(true);
    expect(loadSettings(store('{"showQuest":true,"showSpecial":false}')).showSpecial).toBe(false);
  });

  it("ignores values of the wrong type, clamps the opacity, and drops settings that no longer exist", () => {
    expect(loadSettings(store('{"opacity":"half"}')).opacity).toBe(1);
    expect(loadSettings(store('{"opacity":7}')).opacity).toBe(1);
    expect(loadSettings(store('{"lang":"de"}')).lang).toBe("fr");
    expect("width" in loadSettings(store('{"width":400,"side":"left"}'))).toBe(false);
  });

  it("saves under dofight.settings", () => {
    const saved: Record<string, string> = {};
    saveSettings({ setItem: (k: string, v: string) => (saved[k] = v) }, { ...DEFAULTS, spells: false });
    expect(JSON.parse(saved["dofight.settings"]).spells).toBe(false);
  });
});

describe("updateSettings", () => {
  it("applies a patch on top of what is saved now, not on a stale copy", async () => {
    const { updateSettings } = await import("../src/settings");
    const data: Record<string, string> = {};
    const store = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => (data[k] = v) };
    updateSettings(store, { spells: false }); // window A
    const s = updateSettings(store, { opacity: 0.5 }); // window B, never saw A's change
    expect(s.spells).toBe(false);
    expect(s.opacity).toBe(0.5);
    expect(JSON.parse(data["dofight.settings"]).spells).toBe(false);
  });
});

it("allows a fully see-through background", async () => {
  const { loadSettings } = await import("../src/settings");
  expect(loadSettings({ getItem: () => JSON.stringify({ opacity: 0 }) }).opacity).toBe(0);
  expect(loadSettings({ getItem: () => JSON.stringify({ opacity: -1 }) }).opacity).toBe(0);
});

describe("computed damage (owner, 2026-12-12)", () => {
  it("is on by default, for a player whose saved settings predate it too", () => {
    expect(DEFAULTS.computedDamage).toBe(true);
    expect(loadSettings(store('{"textSize":110,"spellBadges":false}')).computedDamage).toBe(true);
    expect(loadSettings(store('{"computedDamage":false}')).computedDamage).toBe(false);
  });
});

describe("every setting survives a save and a restart (owner, 2026-12-16)", () => {
  // a setting changed by the player must come back the same after Dofight restarts or updates: no key may fall back
  // to its default on reading (a new key whose default has another type than its values would, silently)
  const changed = (key: string, def: unknown): unknown => {
    if (key === "lang") return "en";
    if (key === "sourceMode") return "avance";
    if (key === "theme") return "graphite";
    if (key === "referenceWindow") return "Dofus - test";
    if (key === "readingBefore") return ["autoFight", "hideWhenAway"];
    if (key === "reading") return false; // readingBefore is kept only while reading is off
    if (key === "opacity") return 0.35;
    if (key === "textSize") return 110;
    if (typeof def === "boolean") return !def;
    if (typeof def === "string") return def === "" ? "Ctrl+KeyK" : "Ctrl+Alt+KeyK";
    if (typeof def === "number") return def + 1;
    throw new Error(`no changed value for « ${key} » (${typeof def}): add one here`);
  };

  it("every key, set away from its default, reads back unchanged", () => {
    const data: Record<string, string> = {};
    const mem = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => (data[k] = v) };
    const mine = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, changed(k, v)]));
    saveSettings(mem, mine as never);
    const back = loadSettings(mem);
    for (const key of Object.keys(DEFAULTS)) expect([key, back[key as keyof typeof back]]).toEqual([key, mine[key]]);
  });

  it("a settings key the app does not know yet is dropped, every known one is kept", () => {
    const saved = JSON.stringify({ ...DEFAULTS, showEvent: true, fromAFutureVersion: 1 });
    expect(loadSettings(store(saved)).showEvent).toBe(true);
  });
  it("sourceMode defaults to aventure and rejects junk", () => {
    expect(loadSettings(store("{}")).sourceMode).toBe("aventure");
    expect(loadSettings(store('{"sourceMode":"x"}')).sourceMode).toBe("aventure");
    expect(loadSettings(store('{"sourceMode":"avance"}')).sourceMode).toBe("avance");
  });
});
