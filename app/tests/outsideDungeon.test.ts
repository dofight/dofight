import { describe, expect, it } from "vitest";
import { cardIn, dungeonMates } from "../src/outsideDungeon";
import type { Monster, MonsterSummary, Snapshot, Spell } from "../src/types";

// owner, 2026-12-09: the Kwaks of the Montagne des Craqueleurs read « À sa mort, le Kwakwa perd 40 % de résistance
// Air », a dungeon fight the zone does not have. A monster's own card leaves out what names a monster of its dungeon
// that is not in the room shown; the dungeon's summary, and a room that holds that monster, keep it.
const monster = (id: number, name: string, boss: boolean, spellIds: number[] = []) =>
  ({ id, name, boss, dungeonIds: [32], subareas: [], spellIds }) as unknown as Monster;

const KWAK: MonsterSummary = {
  tags: [{ id: "moves", param: "repousse de 3 cases" }, { id: "heals", param: "le Kwakwa, par personnage touché" }, { id: "buffs_allies", param: "PM, Kwakwa compris" }],
  detail: "Wakolanterne : sa cible subit 10 % de dommages en plus. À sa mort, le Kwakwa perd 40 % de résistance Air.",
};

function snap(cards: Record<number, MonsterSummary> = {}): Snapshot {
  const monsters = [
    monster(81, "Kwak de Vent", false, [1]),
    monster(85, "Kwakwa", true),
    monster(86, "Poupée Affamée", false),
    monster(87, "Champa Explosif", false),
  ];
  const s: Snapshot = {
    dungeons: new Map([[32, { id: 32, name: "Nid du Kwakwa", level: 50, monsterIds: [81, 85, 86, 87], maps: [] }]]),
    monsters: new Map(monsters.map((m) => [m.id, m])),
    spells: new Map([[1, { id: 1, name: "Champaïsation", effects: [{ text: "Invoque : Champa Explosif", icon: 0, dispellable: false }] } as unknown as Spell]]),
    vocabulary: { tags: {} },
    icons: new Set(),
    summaries: new Map([[32, { dungeonId: 32, dungeon: "Nid du Kwakwa", status: "draft", monsters: { "81": KWAK } }]]),
    monsterSummaries: new Map(Object.entries({ 81: KWAK, ...cards }).map(([id, c]) => [Number(id), c])),
  };
  return { ...s, dungeonMates: dungeonMates(s) };
}

const zone = (s: Snapshot) => [s.monsters.get(81)!];

describe("a monster's own card outside its dungeon", () => {
  it("leaves out, in an open zone, the badges and sentences that name its dungeon's boss", () => {
    const s = snap();
    const card = cardIn(s, undefined, zone(s), 81)!;
    expect(card.tags.map((t) => t.param)).toEqual(["repousse de 3 cases", "PM"]);
    expect(card.detail).toBe("Wakolanterne : sa cible subit 10 % de dommages en plus.");
  });

  it("keeps everything in the dungeon's summary, and in a room that holds the boss (an expedition, a Songe)", () => {
    const s = snap();
    expect(cardIn(s, s.summaries.get(32), zone(s), 81)).toBe(KWAK);
    expect(cardIn(s, undefined, [s.monsters.get(81)!, s.monsters.get(85)!], 81)).toBe(KWAK);
  });

  it("leaves out a dungeon-only monster named in passing, and « le boss », in French and in English", () => {
    const s = snap({
      82: { tags: [], detail: "Il donne des PA à un autre monstre, sauf à la Poupée Affamée. Déplacé, le boss ressuscite ses alliés." },
      83: { tags: [], detail: "Photosynthesis heals the monsters around him, the Kwakwa included. Drhessing makes another monster, except the Poupée Affamée, cast Bodhy." },
    });
    s.monsters.set(82, monster(82, "Koalak Sanguin", false));
    s.monsters.set(83, monster(83, "Bambouto", false));
    const t = { ...s, dungeonMates: dungeonMates(s) };
    expect(cardIn(t, undefined, [t.monsters.get(82)!], 82)!.detail).toBe("Il donne des PA à un autre monstre.");
    expect(cardIn(t, undefined, [t.monsters.get(83)!], 83)!.detail).toBe("Photosynthesis heals the monsters around him. Drhessing makes another monster cast Bodhy.");
  });

  it("keeps what names its own summons, met wherever it is (the Champ à Gnons's Champa Explosif)", () => {
    const s = snap({ 81: { tags: [{ id: "summons", param: "Champa Explosif" }], detail: "Il invoque un Champa Explosif." } });
    expect(s.dungeonMates!.get(81)).toEqual([85, 86]);
    expect(cardIn(s, undefined, zone(s), 81)!.detail).toBe("Il invoque un Champa Explosif.");
  });

  it("drops a detail left empty, and changes nothing for a name that only holds the boss's", () => {
    const s = snap({ 81: { tags: [{ id: "moves", param: "Crache-Kwakwa" }], detail: "À sa mort, le Kwakwa perd 40 % de résistance Air." } });
    const card = cardIn(s, undefined, zone(s), 81)!;
    expect(card.detail).toBeUndefined();
    expect(card.tags.map((t) => t.param)).toEqual(["Crache-Kwakwa"]);
  });

  it("keeps a sentence where the name is inside one of its own spells (the Krèvladal's Sheer Misery, not Misère)", () => {
    const s = snap({ 81: { tags: [], detail: "Sheer Kwakwa also hits the monsters in the area. The Kwakwa revives." } });
    s.spells.set(2, { id: 2, name: "Sheer Kwakwa", effects: [] } as unknown as Spell);
    s.monsters.set(81, { ...s.monsters.get(81)!, spellIds: [1, 2] });
    expect(cardIn(s, undefined, zone(s), 81)!.detail).toBe("Sheer Kwakwa also hits the monsters in the area.");
  });

  it("gives a boss no mates: its card is its own fight", () => {
    expect(snap().dungeonMates!.has(85)).toBe(false);
  });
});
