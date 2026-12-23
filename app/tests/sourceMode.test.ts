import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inMode, isSourceRoom, modeAt, mechanicAt } from "../src/sourceMode";
import { spellsMatching } from "../src/findInList";
import { shownMonster } from "../src/sheetLevel";
import { renderMechanicChips } from "../src/render/mechanic";
import { monster, spell } from "./fixtures";

describe("La Source modes", () => {
  it("a sub-area is Aventure whatever is chosen", () => {
    expect(modeAt(false, "avance")).toBe("aventure");
  });
  it("a dungeon follows the choice", () => {
    expect(modeAt(true, "avance")).toBe("avance");
    expect(modeAt(true, "aventure")).toBe("aventure");
  });
  it("lays adventure over the base in Aventure", () => {
    const x = { detail: "A", tags: [1], adventure: { detail: "B" } };
    expect(inMode(x, "aventure")).toEqual({ detail: "B", tags: [1] });
    expect(inMode(x, "avance")).toEqual({ detail: "A", tags: [1] });
    expect(x.adventure).toEqual({ detail: "B" });
  });
  it("tells a La Source room", () => {
    const adventure = { levelMin: 1, levelMax: 1, hpMin: 1, hpMax: 1, initMin: 0, initMax: 0, ap: 6, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 }, spellIds: [], grades: undefined };
    expect(isSourceRoom([monster({ id: 1, name: "A", adventure })])).toBe(true);
    expect(isSourceRoom([monster({ id: 2, name: "B" })])).toBe(false);
  });
});

// F21: a mechanic sheet is read in the mode of the place its chip belongs to (main.ts showMechanic, cardSheet, the
// settings' example)
describe("a mechanic sheet's mode", () => {
  const sheet = { title: "Charbosaures", gist: "Avancé", points: ["a"], adventure: { gist: "Aventure" } };
  it("a sheet opened from a sub-area is Aventure even in Avancé", () => {
    expect(mechanicAt(sheet, false, "avance").gist).toBe("Aventure");
  });
  it("a sheet opened from a dungeon (its chip, or a card window of a dungeon monster) follows the switch", () => {
    expect(mechanicAt(sheet, true, "avance")).toEqual({ title: "Charbosaures", gist: "Avancé", points: ["a"] });
    expect(mechanicAt(sheet, true, "aventure").gist).toBe("Aventure");
  });
});

// F21 final review: the hover preview and « Chercher dans la liste » read a La Source monster in the place's mode, as
// its card does (Arène Vitrifiée in Aventure: a folded Ignécaille's preview showed « Niv. 200 » and its Avancé spells)
describe("main.ts reads La Source monsters in the place's mode", () => {
  const main = readFileSync("src/main.ts", "utf8");
  const body = (name: string) => {
    const at = main.indexOf(`function ${name}(`);
    return main.slice(at, main.indexOf("\n}\n", at));
  };
  it("the hover preview draws the mode's monster", () => {
    expect(body("renderPeekOf")).toMatch(/renderPeek\(shownMonster\(m, mode\)/);
  });
  it("the filter matches on the mode's monster, its text and its spells", () => {
    expect(body("roomHtml")).toMatch(/monsterText\(shownMonster\(m, mode\)/);
    expect(body("showFind")).toMatch(/spellsMatching\(shownMonster\(m, mode\)/);
  });
  it("an Avancé-only spell does not match in Aventure", () => {
    const strong = spell({ id: 32782, name: "Écaillassage", effects: [] });
    const weak = spell({ id: 33756, name: "Morsure", effects: [] });
    const spells = new Map([[strong.id, strong], [weak.id, weak]]);
    const adventure = { levelMin: 25, levelMax: 25, hpMin: 67, hpMax: 67, initMin: 0, initMax: 0, ap: 8, mp: 1, res: { n: 0, e: 0, f: 0, w: 0, a: 0 }, spellIds: [33756] };
    const m = monster({ id: 8379, name: "Ignécaille", spellIds: [32782], adventure });
    expect(spellsMatching(shownMonster(m, "aventure"), spells, "écaillassage")).toEqual([]);
    expect(spellsMatching(shownMonster(m, "avance"), spells, "écaillassage")).toEqual([32782]);
  });
});

// a sheet that exists only in Avancé (owner, 2026-12-22: 208's reinforcements) has no chip in Aventure
describe("a sheet absent in Aventure", () => {
  const mechanics = new Map([
    ["renforts", { title: "Renforts", gist: "Avancé", points: ["a"], adventure: { absent: true as const } }],
    ["cycle", { title: "Cycle", gist: "G", points: ["b"] }],
  ]);
  it("its chip is left out in Aventure", () => {
    const html = renderMechanicChips(["renforts", "cycle"], mechanics, "", true);
    expect(html).not.toContain("renforts");
    expect(html).toContain("cycle");
  });
  it("its chip shows in Avancé", () => {
    expect(renderMechanicChips(["renforts", "cycle"], mechanics)).toContain("renforts");
  });
  it("no row at all when it was the only one", () => {
    expect(renderMechanicChips(["renforts"], mechanics, "", true)).toBe("");
  });
});
