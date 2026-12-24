import { describe, expect, it } from "vitest";
import { rangeCaption, rangeMarks, rangeTip, spellOrder, spellReach, touchesYou } from "../src/reach";
import { renderMonster } from "../src/render/monster";
import { renderSpellSheet } from "../src/render/spellSheet";
import type { Display, SpellEffect } from "../src/types";
import { monster, spell } from "./fixtures";

const hit = (zone: string | null = null, target: SpellEffect["target"] = "enemies"): SpellEffect =>
  ({ text: "36 à 40 dommages Feu", icon: 1, dispellable: false, target, zone });

// the Floristile's spells (5 PM): a line spell with an area, a melee one, a buff on himself
const pistirage = spell({ id: 1, name: "Pistirage", rangeMin: 1, rangeMax: 8, inLine: true, effects: [hit("cercle 2")] });
const petaclier = spell({ id: 2, name: "Pétaclier", rangeMin: 1, rangeMax: 5, effects: [hit()] });
const nez = spell({ id: 3, name: "Nez Bulleux", rangeMin: 1, rangeMax: 1, lineOfSight: false, effects: [hit("cercle 2")] });
const buff = spell({ id: 4, name: "Racines", rangeMin: 0, rangeMax: 0, effects: [{ ...hit(), text: "+100 Puissance", target: "self" }] });
const summon = spell({ id: 5, name: "Appel", rangeMin: 1, rangeMax: 3, effects: [{ ...hit(), text: "Invoque : Tofu", target: "all" }] });
const floristile = monster({ id: 6320, name: "Floristile", mp: 5, spellIds: [3, 4, 2, 1] });

describe("reach", () => {
  it("adds the PM, the longest range and the area", () => {
    expect(spellReach(pistirage, 5)).toBe(15);
    expect(spellReach(petaclier, 5)).toBe(10);
    expect(spellReach(nez, 5)).toBe(8);
  });

  it("is null for spells that cannot touch you: buffs on himself, summons", () => {
    expect(touchesYou(buff)).toBe(false);
    expect(touchesYou(summon)).toBe(false);
    // on the players' summons only: it does not land on you (S4)
    expect(touchesYou(spell({ id: 7, name: "Abolissement", rangeMin: 1, rangeMax: 6,
      effects: [{ ...hit(), text: "Tue la cible", target: "enemy_summons" }] }))).toBe(false);
    expect(spellReach(buff, 5)).toBeNull();
  });

  it("covers the whole room for an area over the whole map", () => {
    const quake = spell({ id: 7, name: "Séisme", rangeMin: 0, rangeMax: 0, effects: [hit("toute la carte")] });
    expect(spellReach(quake, 3)).toBe(Infinity);
  });

  it("says the range in words, on hover", () => {
    const at = (rangeMin: number, rangeMax: number) => rangeTip(spell({ id: 9, name: "Loin", rangeMin, rangeMax })).replace(/\s/g, " ");
    expect([at(1, 8), at(1, 1), at(0, 0), at(0, 5), at(6, 63), at(1, 63)]).toEqual([
      "Portée : 1 à 8 PO", "Portée : 1 PO", "Portée : 0 PO (sur sa propre case)", "Portée : 0 à 5 PO", "Portée : à partir de 6 PO", "Portée : illimitée",
    ]);
  });

  it("captions the range and marks its shape beyond melee only", () => {
    expect(rangeCaption(pistirage)).toBe("1–8");
    expect(rangeCaption(nez)).toBe("1"); // melee: a number like any other range (owner, 2026-11-26)
    expect(rangeCaption(buff)).toBe("0"); // on itself
    expect(rangeMarks(pistirage).map((m) => m.icon)).toEqual(["inLine"]);
    expect(rangeMarks(nez)).toEqual([]); // melee: line and sight do not matter
    const diag = spell({ id: 8, name: "Biais", rangeMin: 2, rangeMax: 6, inDiagonal: true, lineOfSight: false });
    expect(rangeMarks(diag).map((m) => m.icon)).toEqual(["inDiagonal", "noSight"]);
  });
});

describe("reach on screen", () => {
  const show = { details: true, spells: true, spellBadges: false, resistances: false, thumbnails: false, suggest: false,
    tagsDanger: true, tagsMechanic: true } as unknown as Display;
  const spells = new Map([pistirage, petaclier, nez, buff].map((s) => [s.id, s]));

  it("shows each spell's range, sorted by reach, and no reach in words", () => {
    const html = renderMonster(floristile, spells, undefined, show, () => null);
    expect(html).not.toContain("Touche");
    const order = [...html.matchAll(/data-spell="(\d+)"/g)].map((m) => Number(m[1]));
    expect(order).toEqual([1, 2, 3, 4]);
    expect(html).toContain('<span class="rng" title="Portée\u202f: 1 à 8 PO">1–8</span><span class="mks"><span class="mk" title="En ligne"><svg class="ic ic-inLine"');
    expect(html).toContain('<span class="rng" title="Portée\u202f: 1 PO">1</span><span class="mks"></span>'); // melee: 1, no shape
    expect(html).toContain('class="sp off"'); // the buff on himself, last and greyed
  });

  it("puts the range and the shape at the top of the sheet", () => {
    const sheet = renderSpellSheet(pistirage, () => null);
    expect(sheet).toContain("1–8 PO");
    expect(sheet).toMatch(/<span class="shape warn"><svg class="ic ic-inLine"[^]*?<\/svg>En ligne<\/span>/);
    expect(sheet).toContain("Cercle 2 sur la case ciblée");
    expect(sheet).not.toContain("vous touche");
    const blind = renderSpellSheet(spell({ id: 9, name: "Biais", rangeMin: 2, rangeMax: 6, lineOfSight: false }), () => null);
    expect(blind).toMatch(/ic-noSight[^]*?Sans ligne de vue/);
  });
});

describe("the order of a monster's spells on its card (owner, 2026-11-26)", () => {
  const sp = (id: number, rangeMax: number, categories: string[], target: SpellEffect["target"] = "enemies") =>
    spell({ id, name: `S${id}`, rangeMin: 1, rangeMax, categories, effects: [{ ...hit(), target }] });

  it("puts the damage first, then the moves, then the rest, each by reach; what cannot touch you apart", () => {
    const list = [
      sp(1, 9, ["hinder"]), // far, but no damage
      sp(2, 3, ["dmg_f"]),
      sp(3, 6, ["dmg_e", "move"]), // damage and a push: a damage spell
      sp(4, 5, ["move"]),
      sp(5, 4, ["move"], "self"), // it teleports itself: a move, though it cannot touch you
      sp(6, 0, ["boost"], "self"),
    ];
    const { listed, calm } = spellOrder(list, 3);
    expect(listed.map((s) => s.id)).toEqual([3, 2, 4, 5, 1]);
    expect(calm.map((s) => s.id)).toEqual([6]);
  });
});
