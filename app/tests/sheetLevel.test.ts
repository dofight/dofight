import { describe, expect, it } from "vitest";
import { askedLevel, retarget, shownMonster, updateEffects, updateStatSheet } from "../src/sheetLevel";
import { renderSpellSheet } from "../src/render/spellSheet";
import { monster, spell } from "./fixtures";

const dom = (html: string) => {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
};

describe("a sheet that follows its card's level", () => {
  it("takes the monster as the panel shows it: its Aventure self in an open sub-area", () => {
    const g = { level: 10, hp: 46, init: 109, ap: 6, mp: 2, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } };
    const m = monster({ id: 8374, name: "Murhaine", adventure: { levelMin: 10, levelMax: 10, hpMin: 46, hpMax: 46, initMin: 109, initMax: 109, ap: 6, mp: 2, res: g.res, spellIds: [33777], grades: [g] } });
    expect(shownMonster(m, "aventure").spellIds).toEqual([33777]);
    expect(shownMonster(m, "avance").levelMin).toBe(m.levelMin);
    expect(shownMonster(m, "avance")).not.toHaveProperty("adventure");
    expect(shownMonster(m, "avance").spellIds).toEqual(m.spellIds);
    const plain = monster({ id: 1 });
    expect(shownMonster(plain, "aventure")).toBe(plain);
  });

  it("finds the same spell in the redrawn spells, at its new level, or nothing", () => {
    const spells = new Map([
      [10205, spell({ id: 10205, name: "Bâton" })],
      [1010205, spell({ id: 1010205, spellId: 10205, name: "Bâton" })],
      [10208, spell({ id: 10208, name: "Autre" })],
    ]);
    const box = dom('<div class="spellbox"><button class="sp" data-spell="1010205"></button><button class="sp" data-spell="10208"></button></div>');
    expect(retarget(box, 10205, spells)?.dataset.spell).toBe("1010205");
    expect(retarget(box, 99999, spells)).toBeNull();
  });

  it("replaces a sheet's effects only, the rest of the window untouched", () => {
    const page = dom('<div class="pop"><div class="bar">grip</div><div class="effs"><div class="eff">46 à 54</div></div></div>');
    const bar = page.querySelector(".bar");
    expect(updateEffects(page, '<div class="pop"><div class="effs"><div class="eff">132 à 153</div></div></div>')).toBe(true);
    expect(page.querySelector(".eff")?.textContent).toBe("132 à 153");
    expect(page.querySelector(".bar")).toBe(bar);
    expect(updateEffects(dom("<div></div>"), "<div class='effs'></div>")).toBe(false);
  });

  it("leaves the game's description as the player left it, opened or folded (F3)", () => {
    const sp = spell({ id: 1, name: "Chambranle", effects: [{ text: "46 à 54", icon: 7, dispellable: false }], description: "Texte" });
    const page = dom(renderSpellSheet(sp, () => null));
    page.querySelector("details.pdesc")!.setAttribute("open", "");
    const other = renderSpellSheet({ ...sp, effects: [{ text: "132 à 153", icon: 7, dispellable: false }] }, () => null);
    expect(updateEffects(page, other)).toBe(true);
    expect(page.querySelector(".eff")?.textContent).toContain("132 à 153");
    expect(page.querySelector("details.pdesc")!.hasAttribute("open")).toBe(true);
  });
});

describe("the level a chip or the Songes field asks for (F18: a card, a card's window, a stats sheet)", () => {
  const g = (level: number) => ({ level, hp: 10, init: 0, ap: 6, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
  const m = monster({ id: 7222, name: "Bwork", grades: [g(10), g(20)] });

  it("takes a grade's chip by its place, and nothing for a grade the monster does not have", () => {
    expect(askedLevel(m, true, "1", true)).toEqual({ kind: "grade", index: 1 });
    expect(askedLevel(m, true, "5", true)).toBeNull();
  });

  it("follows a typed Songes level only within the Songes levels until the field is left, then clamps it", () => {
    expect(askedLevel(m, false, "6", false)).toBeNull(); // « 6 » on the way to « 60 »
    expect(askedLevel(m, false, "60", false)).toEqual({ kind: "songe", level: 60 });
    expect(askedLevel(m, false, "6", true)).toEqual({ kind: "songe", level: 50 });
    expect(askedLevel(m, false, "", true)).toEqual({ kind: "songe", level: null });
  });
});

describe("a stats sheet drawn again at another level (F18)", () => {
  const chips = (checked: number) => `<span class="lvlchips">${[0, 1].map((i) => `<label><input type="radio" name="lvl-7222" value="${i}"${i === checked ? " checked" : ""}><span>${i + 1}</span></label>`).join("")}</span>`;
  const field = (value: string) => `<label class="songelvl on">Niveau <input type="number" value="${value}"></label>`;
  const sheet = (lvl: string, hp: string, note = "") =>
    `<div class="pop statsheet" data-monster="7222"><b class="pname">Bwork</b><div class="lvl stats"><span class="lvlrow">${lvl}</span></div><div class="sgroups"><div class="srows hp"><div class="srow" data-id="0"><span class="sv">${hp}</span></div></div></div>${note}</div>`;

  it("replaces its values, keeps its bar, and keeps the chip that was clicked, checked as the new drawing says", () => {
    const page = dom(sheet(chips(0), "100"));
    page.querySelector(".statsheet")!.insertAdjacentHTML("afterbegin", '<div class="peek-bar">grip</div>');
    const bar = page.querySelector(".peek-bar");
    const second = page.querySelectorAll<HTMLInputElement>(".lvlchips input")[1];
    expect(updateStatSheet(page, sheet(chips(1), "200"))).toBe(true);
    expect(page.querySelector(".srow .sv")?.textContent).toBe("200");
    expect(page.querySelector(".peek-bar")).toBe(bar);
    expect(page.querySelectorAll<HTMLInputElement>(".lvlchips input")[1]).toBe(second);
    expect(second.checked).toBe(true);
    expect(page.querySelectorAll<HTMLInputElement>(".lvlchips input")[0].checked).toBe(false);
  });

  it("keeps the Songes field being typed in, and its note follows (shown, then gone)", () => {
    const page = dom(sheet(field("6"), "100"));
    const input = page.querySelector<HTMLInputElement>(".songelvl input")!;
    document.body.append(page);
    input.focus();
    expect(updateStatSheet(page, sheet(field("50"), "4 000", '<p class="srefnote">valeurs du niveau 200</p>'))).toBe(true);
    expect(page.querySelector(".songelvl input")).toBe(input);
    expect(input.value).toBe("6"); // the player is still typing
    expect(page.querySelector(".srefnote")?.textContent).toBe("valeurs du niveau 200");
    expect(page.querySelector(".srow .sv")?.textContent).toBe("4 000");
    input.blur();
    expect(updateStatSheet(page, sheet(field("60"), "4 800"))).toBe(true);
    expect(input.value).toBe("60");
    expect(page.querySelector(".srefnote")).toBeNull();
    page.remove();
  });

  it("does nothing where no stats sheet is shown", () => {
    expect(updateStatSheet(dom('<div class="pop"></div>'), sheet(chips(0), "1"))).toBe(false);
  });
});
