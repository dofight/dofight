import { expect, it } from "vitest";
import { restoreRoom, roomFor, saveRoom, shownAfterZoneRead } from "../src/room";
import { makeSnapshot } from "./fixtures";

const s = makeSnapshot();

it("a dungeon result loads its monsters", () => {
  const r = roomFor(s, { kind: "dungeon", label: "Autel de la Déchireuse", info: "", dungeonId: 165 });
  expect(r.dungeon?.id).toBe(165);
  expect(r.monsters.map((m) => m.id)).toEqual([8037, 8040]);
});

it("a monster in a dungeon loads that dungeon, pinned: the one searched for is shown first (owner, 2026-11-22)", () => {
  const r = roomFor(s, { kind: "monster", label: "Voracle", info: "", monsterId: 8040 });
  expect(r.dungeon?.id).toBe(165);
  expect(r.pinned).toBe(8040);
});

it("a monster outside dungeons loads its sub-area", () => {
  const r = roomFor(s, { kind: "monster", label: "Bouftou", info: "", monsterId: 36 });
  expect(r.dungeon).toBeNull();
  expect(r.title).toBe("Coin des Bouftous");
  expect(r.monsters.map((m) => m.id)).toEqual([36]);
});

it("a monster with neither shows alone", () => {
  const r = roomFor(s, { kind: "monster", label: "Bouftou", info: "", monsterId: 3332 });
  expect(r.monsters.map((m) => m.id)).toEqual([3332]);
  expect(r.title).toBe("Bouftou");
  // no sub-zone to show (owner, 2026-11-26): the panel leaves out the header card, a reload too
  expect(r.placeless).toBe(true);
  expect(restoreRoom(s, saveRoom(r))?.placeless).toBe(true);
  expect(roomFor(s, { kind: "monster", label: "Bouftou", info: "", monsterId: 36 }).placeless).toBeUndefined();
});

it("a sub-area result lists its monsters", () => {
  const r = roomFor(s, { kind: "subarea", label: "Cour du Bouftou Royal", info: "", subarea: "Cour du Bouftou Royal" });
  expect(r.monsters.map((m) => m.id)).toEqual([101]);
});

it("a boss's key summon loads its boss's dungeon, pinned", () => {
  const snap = makeSnapshot();
  snap.monsters.set(900, { ...snap.monsters.get(8040)!, id: 900, name: "Disciple", dungeonIds: [] });
  snap.summaries.set(165, { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "draft", strategy: "", bossSummons: { "8037": [900] }, monsters: {} });
  const r = roomFor(snap, { kind: "monster", label: "Disciple", info: "", monsterId: 900 });
  expect(r.dungeon?.id).toBe(165);
  expect(r.pinned).toBe(900);
});

it("a saved zone comes back with the same monsters, and an unknown one does not", () => {
  const r = roomFor(s, { kind: "dungeon", label: "Autel de la Déchireuse", info: "", dungeonId: 165 });
  const back = restoreRoom(s, saveRoom(r));
  expect(back?.title).toBe(r.title);
  expect(back?.dungeon?.id).toBe(165);
  expect(back?.monsters.map((m) => m.id)).toEqual([8037, 8040]);
  expect(restoreRoom(s, null)).toBeNull();
  expect(restoreRoom(s, "not json")).toBeNull();
  expect(restoreRoom(s, JSON.stringify({ title: "X", dungeonId: null, monsterIds: [] }))).toBeNull();
});

// owner, 2026-11-30 (F6): a search keeps its result; the zone read on screen does not replace it by itself, the
// « back to the zone » button does
it("a zone read on screen does not replace a search result", () => {
  const searched = roomFor(s, { kind: "dungeon", label: "Autel de la Déchireuse", info: "", dungeonId: 165 });
  const read = { ...searched, title: "Plaine des Scarafeuilles" };
  expect(shownAfterZoneRead(searched, read, true)).toBe(searched);
  expect(shownAfterZoneRead(searched, read, false)).toBe(read);
  expect(shownAfterZoneRead(null, read, true)).toBe(read);
});
