import { describe, expect, it } from "vitest";
import { cardIn, dungeonMates } from "../src/outsideDungeon";
import { modeAt } from "../src/sourceMode";
import type { Monster, MonsterSummary, RoomSummary, Snapshot, Spell } from "../src/types";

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
    const card = cardIn(s, undefined, zone(s), 81, "aventure")!;
    expect(card.tags.map((t) => t.param)).toEqual(["repousse de 3 cases", "PM"]);
    expect(card.detail).toBe("Wakolanterne : sa cible subit 10 % de dommages en plus.");
  });

  it("keeps everything in the dungeon's summary, and in a room that holds the boss (an expedition, a Songe)", () => {
    const s = snap();
    expect(cardIn(s, s.summaries.get(32), zone(s), 81, "aventure")).toBe(KWAK);
    expect(cardIn(s, undefined, [s.monsters.get(81)!, s.monsters.get(85)!], 81, "aventure")).toBe(KWAK);
  });

  it("leaves out a dungeon-only monster named in passing, and « le boss », in French and in English", () => {
    const s = snap({
      82: { tags: [], detail: "Il donne des PA à un autre monstre, sauf à la Poupée Affamée. Déplacé, le boss ressuscite ses alliés." },
      83: { tags: [], detail: "Photosynthesis heals the monsters around him, the Kwakwa included. Drhessing makes another monster, except the Poupée Affamée, cast Bodhy." },
    });
    s.monsters.set(82, monster(82, "Koalak Sanguin", false));
    s.monsters.set(83, monster(83, "Bambouto", false));
    const t = { ...s, dungeonMates: dungeonMates(s) };
    expect(cardIn(t, undefined, [t.monsters.get(82)!], 82, "aventure")!.detail).toBe("Il donne des PA à un autre monstre.");
    expect(cardIn(t, undefined, [t.monsters.get(83)!], 83, "aventure")!.detail).toBe("Photosynthesis heals the monsters around him. Drhessing makes another monster cast Bodhy.");
  });

  it("keeps what names its own summons, met wherever it is (the Champ à Gnons's Champa Explosif)", () => {
    const s = snap({ 81: { tags: [{ id: "summons", param: "Champa Explosif" }], detail: "Il invoque un Champa Explosif." } });
    expect(s.dungeonMates!.get(81)).toEqual([85, 86]);
    expect(cardIn(s, undefined, zone(s), 81, "aventure")!.detail).toBe("Il invoque un Champa Explosif.");
  });

  it("drops a detail left empty, and changes nothing for a name that only holds the boss's", () => {
    const s = snap({ 81: { tags: [{ id: "moves", param: "Crache-Kwakwa" }], detail: "À sa mort, le Kwakwa perd 40 % de résistance Air." } });
    const card = cardIn(s, undefined, zone(s), 81, "aventure")!;
    expect(card.detail).toBeUndefined();
    expect(card.tags.map((t) => t.param)).toEqual(["Crache-Kwakwa"]);
  });

  it("keeps a sentence where the name is inside one of its own spells (the Krèvladal's Sheer Misery, not Misère)", () => {
    const s = snap({ 81: { tags: [], detail: "Sheer Kwakwa also hits the monsters in the area. The Kwakwa revives." } });
    s.spells.set(2, { id: 2, name: "Sheer Kwakwa", effects: [] } as unknown as Spell);
    s.monsters.set(81, { ...s.monsters.get(81)!, spellIds: [1, 2] });
    expect(cardIn(s, undefined, zone(s), 81, "aventure")!.detail).toBe("Sheer Kwakwa also hits the monsters in the area.");
  });

  // stage 0 of the web page (2026-12-14): done for every monster of the game at each start, it took 262 ms of a
  // phone's CPU before the first list; a monster's mates are worked out when its card asks
  it("works out nothing until a card asks, and only that card's monster", () => {
    const s = snap();
    // reading a monster's spells is how its summons are found: never for a monster no card asked about
    Object.defineProperty(s.monsters.get(86)!, "spellIds", { get: () => { throw new Error("read at start"); } });
    const mates = dungeonMates(s);
    expect(mates.get(81)).toEqual([85, 86]);
    expect(mates.get(81)).toBe(mates.get(81)); // kept once worked out
  });

  it("gives a boss no mates: its card is its own fight", () => {
    expect(snap().dungeonMates!.has(85)).toBe(false);
  });
});

// La Source (F21): a card reads in the mode of its place
describe("a card in La Source's modes", () => {
  const ADV: MonsterSummary = { tags: [{ id: "moves" }], detail: "Avancé", adventure: { detail: "Aventure", tags: [] } };

  it("a fallback card gets its Aventure text, or its Avancé one", () => {
    const s = snap({ 8379: ADV });
    const here = [monster(8379, "Lez", false)];
    expect(cardIn(s, undefined, here, 8379, "aventure")?.detail).toBe("Aventure");
    expect(cardIn(s, undefined, here, 8379, "avance")?.detail).toBe("Avancé");
    expect(cardIn(s, undefined, here, 8379, "aventure")).not.toHaveProperty("adventure");
  });

  it("a zone file's own entry follows the mode", () => {
    const s = snap();
    const own = { ...s.summaries.get(32)!, monsters: { "8379": ADV } };
    expect(cardIn(s, own, [], 8379, "aventure")?.tags).toEqual([]);
    expect(cardIn(s, own, [], 8379, "avance")?.tags).toEqual([{ id: "moves" }]);
  });

  it("an Aventure and an Avancé result of the same trimmed card never collide", () => {
    const card: MonsterSummary = { tags: [], detail: "Avancé. Le Kwakwa meurt. Sain.", adventure: { detail: "Aventure. Le Kwakwa meurt. Sain." } };
    const s = snap({ 81: card });
    const first = cardIn(s, undefined, zone(s), 81, "avance")!.detail;
    const second = cardIn(s, undefined, zone(s), 81, "aventure")!.detail;
    expect(first).toBe("Avancé. Sain.");
    expect(second).toBe("Aventure. Sain.");
    expect(cardIn(s, undefined, zone(s), 81, "avance")!.detail).toBe("Avancé. Sain.");
  });

  it("a sub-area reads Aventure whatever the choice", () => {
    expect(modeAt(false, "avance")).toBe("aventure");
  });
});

// owner, 2026-12-21: in a La Source sub-area, each monster card from the family's dungeon carries the family's chip
describe("La Source sub-area family chip", () => {
  const zoneSummary = { zone: "Jardin Ocre", dungeonId: 32, dungeon: "Nid du Kwakwa", status: "draft", monsters: {}, mechanics: ["la-source-modes", "gen-room"] } as RoomSummary;
  it("adds the family's mechanic once, keeping the card's own", () => {
    const s = snap({ 81: { ...KWAK, mechanics: ["own"] } });
    const card = cardIn(s, zoneSummary, zone(s), 81, "aventure")!;
    expect(card.mechanics).toEqual(["own", "gen-room"]);
  });
  it("adds nothing when the card has it already", () => {
    const s = snap({ 81: { ...KWAK, mechanics: ["gen-room"] } });
    expect(cardIn(s, zoneSummary, zone(s), 81, "aventure")!.mechanics).toEqual(["gen-room"]);
  });
  it("adds nothing in the dungeon itself, nor in a zone without the La Source mark", () => {
    const s = snap();
    const dungeon = { ...zoneSummary, zone: undefined, monsters: { "81": KWAK } } as RoomSummary;
    expect(cardIn(s, dungeon, zone(s), 81, "aventure")!.mechanics).toBeUndefined();
    const other = { ...zoneSummary, mechanics: ["gen-room"] } as RoomSummary;
    expect(cardIn(s, other, zone(s), 81, "aventure")!.mechanics).toBeUndefined();
  });
  it("works on a card with an Aventure block, and on a card the zone file writes itself", () => {
    const s = snap({ 81: { tags: [], detail: "Avancé", adventure: { detail: "Aventure" } } });
    expect(cardIn(s, zoneSummary, zone(s), 81, "aventure")).toEqual({ tags: [], detail: "Aventure", mechanics: ["gen-room"] });
    const own = { ...zoneSummary, monsters: { "81": KWAK } } as RoomSummary;
    expect(cardIn(s, own, zone(s), 81, "aventure")!.mechanics).toEqual(["gen-room"]);
  });
  it("leaves the card alone when the zone has no family mechanic", () => {
    const s = snap();
    const only = { ...zoneSummary, mechanics: ["la-source-modes"] } as RoomSummary;
    expect(cardIn(s, only, zone(s), 81, "aventure")!.mechanics).toBeUndefined();
  });
});
