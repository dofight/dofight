import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unpackGrades } from "../src/load";
import { cardCombat, cardStats, clampSonge, shownLevel, distinctGrades, defaultGrade, gradeOfLevel, MORE_IDS, readLevel, sheetStats, SONGE_MAX, SONGE_MIN, songeHp, songeStats } from "../src/levels";
import type { Grade, Monster, Scale } from "../src/types";

// the Bouftou (101): reference grade level 30, 280 HP, 5 AP, 4 MP, no initiative bonus
const bouftou: Scale = {
  level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
  ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
};
const g = (level: number, hp: number, init: number, n: number): Grade =>
  ({ level, hp, init, ap: 7, mp: 3, res: { n, e: 0, f: 0, w: 0, a: 0 } });
const abraknyde = { grades: [g(38, 440, 600, 4), g(41, 500, 660, 8), g(44, 560, 720, 12), g(47, 630, 780, 16), g(50, 690, 840, 20)] };

describe("the Songes scaling", () => {
  it.each([
    // without the reference grade's characteristics, the Initiative from the ratios; past 200, at the HP's slower
    // level (200 + 0.4 per level: 520 for 1000, 2120 for 5000)
    [60, 3580, 8, 7, 1076], [200, 6100, 8, 7, 4808], [1000, 28860, 8, 7, 15960], [5000, 283220, 8, 7, 93632],
  ])("a Songes Bouftou at level %i", (level, hp, ap, mp, init) => {
    expect(songeStats(bouftou, level)).toMatchObject({ level, hp, ap, mp, init, res: bouftou.res });
  });

  // the Terristocrate (3747): reference grade level 212, 6,600 HP, 850 in each element, initiative 3,400. The game's
  // bestiary in a Songe of level 200 shows that grade unchanged (owner's screenshot, 2026-12-17)
  const terristocrate: Scale = {
    level: 212, hp: 6600, initBonus: 0, ap: 12, mp: 4, res: { n: 15, e: 30, f: 10, w: -20, a: 25 },
    ratios: { hp: 1.1, str: 0.929735, int: 0.929735, cha: 0.929735, agi: 0.929735, wis: 0.929735, power: 0.001162 },
    combat: { str: 850, int: 850, cha: 850, agi: 850, power: 0, fixed: 0, heal: 0, crit: 0, flat: { n: 0, e: 0, f: 0, w: 0, a: 0 } },
  };
  it.each([200, 212, 60])("keeps the reference grade as it is at or below its level (%i)", (level) => {
    const m = { scale: terristocrate };
    expect(cardStats(m, { kind: "songe", level })).toMatchObject({ level, hp: 6600, init: 3400, ap: 12, mp: 4, res: terristocrate.res });
    expect(cardCombat(m, { kind: "songe", level })).toEqual({ combat: terristocrate.combat, level, flatMult: 1, finalMult: 1 });
    expect(sheetStats(m, { kind: "songe", level })!.value(14)).toBe(850);
  });
  it("gives the game's HP above the reference level, floored to ten", () => {
    // the game's bestiary in a Songe of level 200 (owner's screenshot, 2026-12-17): the Chafer Rōnin (reference 40,
    // 1,000 HP) 13,670, before rounding 13,671.8; the Tofu Royal (reference 120, 5,000 HP) 11,460, before 11,467.6
    expect(songeStats({ ...bouftou, level: 40, hp: 1000 }, 200).hp).toBe(13670);
    expect(songeStats({ ...bouftou, level: 120, hp: 5000 }, 200).hp).toBe(11460);
    expect([songeHp(9.9), songeHp(0.4), songeHp(10), songeHp(283225.1)]).toEqual([9, 1, 10, 283220]);
  });
  it("scales only above the reference level", () => {
    // one level above: 7 + q × 3,400, q = 213^1.26 / (7 + 212^1.26) = 0.9942
    expect(cardStats({ scale: terristocrate }, { kind: "songe", level: 213 })!.init).toBe(3387);
  });

});

describe("a card's stats at its level", () => {
  it("is the lowest grade by default (owner, 2026-12-15: « grade minimum »)", () => {
    expect(cardStats(abraknyde, undefined)).toMatchObject({ level: 38, hp: 440, init: 600 });
    // the grades out of order: still the lowest level, wherever it sits
    expect(defaultGrade([g(50, 690, 840, 20), g(38, 440, 600, 4), g(44, 560, 720, 12)])).toBe(1);
  });
  it("is the grade picked, and nothing for a level that is no grade", () => {
    expect(cardStats(abraknyde, { kind: "grade", index: 2 })).toMatchObject({ hp: 560, init: 720, res: { n: 12 } });
    // a grade chosen in Avancé can be past the Aventure grades after a mode change: the last one
    expect(cardStats({ grades: [g(25, 67, 10, 1), g(25, 80, 12, 2)] }, { kind: "grade", index: 4 })).toMatchObject({ hp: 80 });
    expect(cardStats({ grades: [] }, { kind: "grade", index: 1 })).toBeNull();
  });
  it("a grade chosen in Avancé is clamped to the Aventure grades", () => {
    const combat = { str: 1, int: 2, cha: 3, agi: 4, power: 0, fixed: 0, heal: 0, crit: 0, flat: { n: 0, e: 0, f: 0, w: 0, a: 0 } };
    const adventure = { grades: [{ ...g(25, 67, 10, 1), combat }] };
    const at = { kind: "grade", index: 3 } as const;
    expect(cardStats(adventure, at)).toMatchObject({ level: 25, hp: 67 });
    expect(cardCombat(adventure, at)).toMatchObject({ combat, level: 25 });
    expect(sheetStats(adventure, at)?.level).toBe(25);
  });
  it("computes nothing for an Aventure card (its level is a stand-in), as in Avancé it does", () => {
    const combat = { str: 1, int: 2, cha: 3, agi: 4, power: 0, fixed: 0, heal: 0, crit: 0, flat: { n: 0, e: 0, f: 0, w: 0, a: 0 } };
    const grades = [{ ...g(10, 67, 10, 1), combat }];
    expect(cardCombat({ grades, aventure: true }, undefined)).toBeNull();
    expect(cardCombat({ grades }, undefined)).toMatchObject({ combat, level: 10 });
  });
  it("is the scaling in the Songes, within its bounds, and nothing without a level or a scaling", () => {
    const m = { ...abraknyde, scale: bouftou };
    expect(cardStats(m, { kind: "songe", level: 60 })).toMatchObject({ level: 60, hp: 3580 });
    expect(cardStats(m, { kind: "songe", level: 12 })?.level).toBe(SONGE_MIN);
    expect(cardStats(m, { kind: "songe", level: 20000 })?.level).toBe(SONGE_MAX);
    expect(cardStats(m, { kind: "songe", level: null })).toBeNull();
    expect(cardStats(abraknyde, { kind: "songe", level: 60 })).toBeNull();
  });
  it("is nothing for a monster without grades", () => {
    expect(cardStats({}, undefined)).toBeNull();
    expect(cardStats({ grades: [] }, undefined)).toBeNull();
  });
});

describe("the Songes field", () => {
  it("takes a number within the Songes levels, nothing otherwise", () => {
    expect(["", "abc", "12", "60", "20000", "60.6"].map(clampSonge)).toEqual([null, null, 50, 60, 9999, 61]);
  });
});

describe("grades at one level (review, 2026-12-12)", () => {
  // the Gelée Royale Bleuet (58): five grades at level 60, 1,400 to 2,000 HP
  const gelee = { grades: [g(60, 1400, 1000, 70), g(60, 1500, 1080, 70), g(60, 1700, 1160, 70), g(60, 1800, 1240, 70), g(60, 2000, 1320, 70)] };

  it("tells grades at the same level apart by their place", () => {
    expect(cardStats(gelee, { kind: "grade", index: 1 })?.hp).toBe(1500);
    expect(cardStats(gelee, { kind: "grade", index: 4 })?.hp).toBe(2000);
  });

  it("shows by default the grade with the lowest level, the first of equals: the game's grade 1", () => {
    // the Arakne perverse (472): five grades at level 12 and 170 HP, the first two with 4 AP
    const arakne = { grades: [1, 2, 3, 4, 5].map((i) => ({ ...g(12, 170, 0, 0), ap: i <= 2 ? 4 : 5 })) };
    expect(defaultGrade(arakne.grades)).toBe(0);
    expect(cardStats(arakne, undefined)?.ap).toBe(4);
    // La Surpuissante (42): its first grade (140 HP), not the least HP (its last, 14 HP)
    const surpuissante = { grades: [g(1, 140, 50, 2), g(1, 180, 75, 6), g(1, 250, 100, 10), g(1, 19, 70, 6), g(1, 14, 80, 8)] };
    expect(cardStats(surpuissante, undefined)?.hp).toBe(140);
    expect(defaultGrade(gelee.grades)).toBe(0);
  });

  it("finds a level read on screen only when one grade has it", () => {
    expect(gradeOfLevel(abraknyde.grades, 44)).toBe(2);
    expect(gradeOfLevel(abraknyde.grades, 45)).toBeNull();
    expect(gradeOfLevel(gelee.grades, 60)).toBeNull();
  });
});

describe("a level read on a group tooltip", () => {
  it("is a Songes level in a Songe, nothing under the Songes levels (a misreading)", () => {
    expect(readLevel(68, true, abraknyde.grades)).toEqual({ kind: "songe", level: 68 });
    expect(readLevel(6, true, abraknyde.grades)).toEqual({ kind: "songe", level: null });
    expect(readLevel(null, true, abraknyde.grades)).toEqual({ kind: "songe", level: null });
  });
  it("is a grade outside a Songe, when exactly one grade has it", () => {
    expect(readLevel(44, false, abraknyde.grades)).toEqual({ kind: "grade", index: 2 });
    expect(readLevel(45, false, abraknyde.grades)).toBeUndefined();
    expect(readLevel(null, false, abraknyde.grades)).toBeUndefined();
  });
});

describe("the combat characteristics at the card's level", () => {
  const combat = { str: 180, int: 150, cha: 0, agi: 300, power: 20, fixed: 3, heal: 10, crit: 7, flat: { n: 0, e: 0, f: 5, w: 0, a: 0 } };
  const graded = { grades: [{ ...g(44, 560, 720, 12), combat: { ...combat, str: 100 } }, { ...g(50, 690, 840, 20), combat }] };

  it("is a grade's own, multipliers 1, the default grade by default", () => {
    expect(cardCombat(graded, { kind: "grade", index: 0 })).toEqual({ combat: { ...combat, str: 100 }, level: 44, flatMult: 1, finalMult: 1 });
    expect(cardCombat(graded, undefined)?.level).toBe(44);
  });

  it("is the Songes scaling at a Songes level", () => {
    const m = { scale: { ...bouftou, combat: { ...combat, heal: 10, crit: 7 } } };
    const c = cardCombat(m, { kind: "songe", level: 60 })!;
    // 7 + q × the reference grade's (180, 150, 0, 300), q = 60^1.26 / (7 + 30^1.26) = 2.1845
    expect(c.combat).toMatchObject({ str: 400, int: 335, cha: 7, agi: 662, power: 60, fixed: 0, heal: 10, crit: 7, flat: { n: 6, e: 6, f: 6, w: 6, a: 6 } });
    expect(c.level).toBe(60);
    expect(c.flatMult).toBeCloseTo(1.02);
    expect(c.finalMult).toBeCloseTo(1.43);
  });

  it("is the reference grade's own when it is at or above the level (no negative Puissance)", () => {
    const high = { scale: { ...bouftou, level: 200, combat } };
    expect(cardCombat(high, { kind: "songe", level: 60 })).toEqual({ combat, level: 60, flatMult: 1, finalMult: 1 });
  });

  it("is nothing without a grade, without characteristics, or in the Songes without a scaling", () => {
    expect(cardCombat({}, undefined)).toBeNull();
    expect(cardCombat(abraknyde, undefined)).toBeNull();
    expect(cardCombat(graded, { kind: "songe", level: 60 })).toBeNull();
    expect(cardCombat({ scale: { ...bouftou, combat } }, { kind: "songe", level: null })).toBeNull();
  });
});

it("lists the reference grade's spells at a Songes level", () => {
  expect(cardStats({ scale: { ...bouftou, spellIds: [1000205] } }, { kind: "songe", level: 60 })?.spellIds).toEqual([1000205]);
  expect(cardStats({ scale: bouftou }, { kind: "songe", level: 60 })?.spellIds).toBeUndefined();
});

describe("the grades worth a choice (Fable's review, 2026-12-12)", () => {
  it("keeps one grade of each set of identical ones, the first", () => {
    expect(distinctGrades(abraknyde.grades)).toEqual([0, 1, 2, 3, 4]);
    // the Tofu lancé: five identical grades, nothing to choose
    const same = [g(5, 20, 0, 0), g(5, 20, 0, 0), g(5, 20, 0, 0)];
    expect(distinctGrades(same)).toEqual([0]);
    expect(distinctGrades([g(5, 20, 0, 0), g(5, 20, 0, 0), g(6, 25, 0, 0)])).toEqual([0, 2]);
    expect(distinctGrades([])).toEqual([]);
  });

  it("tells apart grades that differ only by their other characteristics (owner, 2026-12-17: they change the stats)", () => {
    // 36 monsters: same level, HP, AP, MP and resistances, another Esquive PA or Tacle
    const base = g(60, 900, 600, 0);
    expect(distinctGrades([base, { ...base, more: { 27: 10 } }, { ...base, more: { 27: 10 } }, { ...base, more: { 79: 5 } }])).toEqual([0, 1, 3]);
    // the same values written in another order are the same grade, the whole grade compared, not its text
    expect(distinctGrades([{ ...base, more: { 27: 10, 79: 5 } }, { more: { 79: 5, 27: 10 }, ...base }])).toEqual([0]);
    expect(distinctGrades([{ ...base, more: {} }, base])).toEqual([0]); // no other characteristic: all 0
  });
});

describe("the stats sheet's values (F18)", () => {
  const combat = { str: 180, int: 150, cha: 0, agi: 300, power: 20, fixed: 3, heal: 10, crit: 7, flat: { n: 1, e: 2, f: 5, w: 4, a: 3 } };
  const grade = (level: number, more?: Record<number, number>): Grade =>
    ({ level, hp: 41000, init: 13200, ap: 25, mp: 2, res: { n: 15, e: 16, f: 17, w: 18, a: 19 }, combat, ...(more ? { more } : {}) });
  const m = { grades: [grade(900, { 27: 51, 28: 1000, 83: 36, 79: 70, 78: 100, 12: 640, 26: 1 }), { ...grade(910), hp: 42000 }] };

  it("reads a grade's every characteristic by the game's id, 0 for one it lacks", () => {
    const s = sheetStats(m, { kind: "grade", index: 0 })!;
    expect(s.level).toBe(900);
    expect([0, 1, 23, 44].map(s.value)).toEqual([41000, 25, 2, 13200]);
    expect([10, 15, 13, 14, 25, 16, 49, 86].map(s.value)).toEqual([180, 150, 0, 300, 20, 3, 10, 7]);
    expect([92, 88, 89, 90, 91].map(s.value)).toEqual([1, 2, 5, 4, 3]);
    expect([37, 33, 34, 35, 36].map(s.value)).toEqual([15, 16, 17, 18, 19]);
    // the game's derived values: the bonus plus a tenth of Agilité (300) or Sagesse (640)
    expect([27, 28, 83, 79, 78, 12, 26].map(s.value)).toEqual([115, 1064, 100, 100, 130, 640, 1]);
    expect([18, 19, 50, 58, 87].map(s.value)).toEqual([0, 0, 0, 0, 0]);
    expect(s.value(82)).toBe(64); // Retrait PA: no bonus, a tenth of Sagesse
    expect(s.reference.size).toBe(0);
    expect(sheetStats(m, { kind: "grade", index: 1 })!.value(27)).toBe(0);
  });

  it("is the default grade by default, like the card", () => {
    expect(sheetStats(m, undefined)!.level).toBe(900);
  });

  it("gives ranges over the grades when no level is sure", () => {
    const s = sheetStats({ ...m, scale: { ...bouftou, combat } }, { kind: "songe", level: null })!;
    expect(s.level).toBeNull();
    expect(s.value(0)).toEqual([41000, 42000]);
    expect(s.value(27)).toEqual([0, 115]); // the derived values: 51 + 640 / 10, and 0 with no Sagesse
    expect(s.value(1)).toBe(25); // the same in every grade: one number
  });

  it("scales in the Songes what the card scales, and keeps the reference grade's value for the others", () => {
    const songe = { scale: { ...bouftou, combat, more: { 79: 70, 55: -5 } } };
    const s = sheetStats(songe, { kind: "songe", level: 60 })!;
    expect(s.level).toBe(60);
    const card = cardStats(songe, { kind: "songe", level: 60 })!;
    const c = cardCombat(songe, { kind: "songe", level: 60 })!.combat;
    expect([0, 1, 23, 44].map(s.value)).toEqual([card.hp, card.ap, card.mp, card.init]);
    expect([10, 25, 16, 89].map(s.value)).toEqual([c.str, c.power, c.fixed, c.flat.f]);
    // Tacle: floor(7.7 + q × (70 + 300 / 10)), q = 2.1845; the fixed resistance unscaled; Esquive PA with no bonus
    // and no Sagesse 7.7 floored
    expect([79, 55, 27].map(s.value)).toEqual([226, -5, 7]);
    // the ids the Songes are not known to scale: the reference grade's, the sheet marks them « * »; the derived ones
    // and the bonus ones « ≈ »
    expect([...s.reference].sort((a, b) => a - b)).toEqual([11, 18, 19, 26, 50, 69, 70]);
    expect([...s.approx].sort((a, b) => a - b)).toEqual([27, 28, 78, 79, 82, 83, 84, 85, 87]);
    expect(MORE_IDS).toHaveLength(22);
    expect(s.reference.has(0) || s.reference.has(10) || s.reference.has(12)).toBe(false);
  });

  it("is nothing without a grade, or in the Songes without a scaling", () => {
    expect(sheetStats({}, undefined)).toBeNull();
    expect(sheetStats({ grades: [] }, { kind: "songe", level: null })).toBeNull();
    expect(sheetStats({ grades: m.grades }, { kind: "songe", level: 60 })).toBeNull();
  });
});

// data/snapshot/grades.json, as the app reads it; the expected values are the game's bestiary's
const packed = JSON.parse(readFileSync("../data/snapshot/grades.json", "utf8"));
const of = (id: number): Monster => {
  const m = { id } as Monster;
  unpackGrades(m, packed[String(id)]);
  return m;
};

describe("the stats sheet's Tacle, Fuite, Esquive and Retrait PA/PM: the game's values (owner, 2026-12-17)", () => {
  // [Tacle 79, Fuite 78, Retrait PA 82, Retrait PM 83, Esquive PA 27, Esquive PM 28, Initiative 44]
  const derived = [79, 78, 82, 83, 27, 28, 44];

  it.each([
    ["the Tofu Royal, grade 1", 382, 0, [70, 70, 60, 60, 42, 60, 1200]],
    ["the Terristocrate, grade 5", 3747, 4, [5, 165, 85, 85, 60, 85, 3400]],
    ["the Poulpée, grade 5", 4440, 4, [60, 100, 80, 80, 56, 80, 3200]],
    ["the Frimar, grade 5", 3390, 4, [100, 50, 70, 70, 49, 70, 2800]],
  ] as const)("are the game's for %s", (_, id, index, expected) => {
    const s = sheetStats(of(id), { kind: "grade", index })!;
    expect(derived.map(s.value)).toEqual(expected);
  });

  it("are the reference grade's, unmarked, at or below its level in the Songes, and « ≈ » above it", () => {
    const m = of(3747);
    const at = sheetStats(m, { kind: "songe", level: 200 })!;
    expect([79, 78, 27, 28].map(at.value)).toEqual([5, 165, 60, 85]);
    expect([79, 78, 82, 83, 27, 28].some((id) => at.reference.has(id) || at.approx.has(id))).toBe(false);
    expect(at.reference.has(19)).toBe(true); // those the Songes are not known to scale stay marked
    const above = sheetStats(m, { kind: "songe", level: 213 })!;
    // floor(7.7 + q × (bonus + 850 / 10)), q = 0.9942: the bonus and the characteristic scaled
    expect([79, 78, 27, 28].map(above.value)).toEqual([12, 171, 67, 92]);
    expect([79, 78, 82, 83, 27, 28].every((id) => above.approx.has(id) && !above.reference.has(id))).toBe(true);
  });

  it("give min – max over the grades' own derived values when no level is sure", () => {
    const s = sheetStats(of(3747), { kind: "songe", level: null })!;
    expect(s.value(78)).toEqual([145, 165]); // 80 + 650 / 10 … 80 + 850 / 10
    expect(s.value(27)).toEqual([46, 60]); // -19 + 65 … -25 + 85
  });
});

describe("the Songes characteristics above the reference level: the game's (owner's screenshots, a Songe of level 200, 2026-12-17)", () => {
  // the game's bestiary: [Initiative, Fuite, Tacle, Esquive PA, Esquive PM] (null: not on the screenshot)
  it.each([
    ["the Chafer Rōnin", 3238, [4279, 78, 221, 92, 178]],
    ["the Tofu Royal", 382, [2253, 139, 139, 86, 119]],
    ["the Kartouche", 3731, [3397, 59, 93, 67, 93]],
    ["the Tromblion", 3733, [3397, 127, 127, 67, 93]],
    ["the Douzdoa", 5230, [4787, 77, 176, 77, 97]],
    ["the Kwakus", 901, [3938, 133, 133, 100, null]],
    ["the Éklatleth", 3857, [3451, 75, 113, 70, null]],
    ["the Lucrane", 3737, [3218, 87, 132, 64, null]],
    ["the Elsoummo", 3734, [3397, 25, 364, 67, 93]],
    ["the Brutopak", 3568, [2543, 49, 113, 51, 92]],
    ["the Gliglidoudur", 4551, [2375, 109, 109, 49, 82]],
    ["the Gloutoblop", 1181, [8596, 617, 617, 82, 109]],
    ["the Bizarbwork", 4543, [4120, 104, 104, 77, 80]],
    ["the Bouftonmouth", 2853, [3451, 94, 94, 56, 74]],
    ["the Chika Rat", 6743, [3176, 108, 98, 51, 80]],
    ["the Serpyn", 7216, [3008, 104, 62, 65, 47]],
    ["the Noctulule", 3566, [2543, 70, 49, 51, 92]],
    // the in-fight panel, not the bestiary (owner, 2026-12-17): HP 5 990, PA 9, PM 7 as well
    ["the Forgeron Sombre", 119, [1972, 105, 105, 89, 160]],
  ] as const)("%s: Initiative exact, Fuite, Tacle and Esquive PA/PM within 1, marked « ≈ »", (_, id, [init, ...derived]) => {
    const m = of(id);
    expect(m.scale!.level).toBeLessThan(200);
    expect(cardStats(m, { kind: "songe", level: 200 })!.init).toBe(init);
    const s = sheetStats(m, { kind: "songe", level: 200 })!;
    expect(s.value(44)).toBe(init);
    [78, 79, 27, 28].forEach((cid, i) => {
      const game = derived[i];
      if (game === null) return;
      expect(Math.abs((s.value(cid) as number) - game), `characteristic ${cid}`).toBeLessThanOrEqual(1);
      expect(s.approx.has(cid)).toBe(true);
      expect(s.reference.has(cid)).toBe(false);
    });
  });

  it("scales Sagesse and Résistance Poussée, keeps the fixed resistances, marks « * » only what has no evidence", () => {
    // the Chafer Rōnin (reference 40): Résistance Poussée -40 shows -292, its fixed resistances stay 9/15/12/9/7
    const s = sheetStats(of(3238), { kind: "songe", level: 200 })!;
    expect(s.value(85)).toBe(-292);
    expect([54, 55, 56, 57, 58].map(s.value)).toEqual([9, 15, 12, 9, 7]);
    expect([54, 85, 12, 44, 14].some((id) => s.reference.has(id))).toBe(false);
    expect([19, 26, 11].every((id) => s.reference.has(id))).toBe(true);
    // the Tofu Royal (reference 120, Sagesse 600): 7 + q × 600
    const q = 200 ** 1.26 / (7 + 120 ** 1.26);
    expect(sheetStats(of(382), { kind: "songe", level: 200 })!.value(12)).toBe(Math.round(7 + q * 600));
  });
});

// « Partager » shares the level each card shows: a grade's level is read from the monster as the card shows it (a
// La Source monster's Aventure grades), its index clamped to its grades as the card's stats are (F21)
describe("the level a card shows, for « Partager »", () => {
  const grades = [10, 20, 30].map((level) => ({ level, hp: 1, init: 0, ap: 6, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } }) as unknown as Grade);
  it("is the grade's level, clamped to the grades the card has", () => {
    expect(shownLevel({ grades }, { kind: "grade", index: 1 })).toBe(20);
    expect(shownLevel({ grades }, { kind: "grade", index: 4 })).toBe(30);
    expect(shownLevel({ grades: [] }, { kind: "grade", index: 0 })).toBeUndefined();
    expect(shownLevel(undefined, { kind: "grade", index: 0 })).toBeUndefined();
  });
  it("is the Songes level as set", () => {
    expect(shownLevel({ grades }, { kind: "songe", level: 180 })).toBe(180);
    expect(shownLevel({ grades }, { kind: "songe", level: null })).toBeNull();
  });
});
