// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cardSheetTarget, drawCard } from "../src/render/cardWindow";
import { setLang } from "../src/i18n";

const card = (stats: string, rest = "") => `<div class="mob peek card-own" data-monster="1"><div class="mh">Bwork</div><div class="lvlstats" data-monster="1">${stats}</div>${rest}</div>`;
const lvl = (value: string) => `<div class="lvl stats"><span class="lvlrow"><label class="songelvl"><input type="number" value="${value}"></label></span><span>480</span></div>`;
const res = '<div class="resrow"><span class="r">2 %</span></div>';

describe("drawCard (F7: a monster's card in its own window)", () => {
  it("puts its bar on top the first time, its name in it as every sheet's title", () => {
    const box = document.createElement("div");
    drawCard(box, card(lvl("")).replace('<div class="mh">Bwork</div>', '<div class="mh"><span class="mname">Bwork</span><small class="mkind">Invocation</small></div>'));
    expect(box.querySelector(".mob > .peek-bar .bar-head")?.innerHTML).toBe('<b>Bwork</b><small class="mkind">Invocation</small>');
  });

  it("writes its name again in the bar when the card comes back in another language", () => {
    const box = document.createElement("div");
    drawCard(box, card(lvl("")).replace('<div class="mh">Bwork</div>', '<div class="mh"><span class="mname">Bouftou</span></div>'));
    drawCard(box, card(lvl("")).replace('<div class="mh">Bwork</div>', '<div class="mh"><span class="mname">Gobball</span></div>'));
    expect(box.querySelector(".bar-head")?.textContent).toBe("Gobball");
  });

  it("keeps the level field being typed in, its bar, and « + N autres sorts » opened", () => {
    const box = document.createElement("div");
    drawCard(box, card(lvl(""), '<details class="spmore"><summary>+2</summary></details>'));
    const field = box.querySelector(".lvlstats input")!;
    const bar = box.querySelector(".peek-bar");
    box.querySelector("details")!.open = true;
    drawCard(box, card(lvl("60"), '<details class="spmore"><summary>+2</summary></details>'));
    expect(box.querySelector(".lvlstats input")).toBe(field);
    expect(field.value).toBe("60");
    expect(box.querySelector(".peek-bar")).toBe(bar);
    expect(box.querySelector("details")!.open).toBe(true);
  });

  it("keeps the stats sheet's chevron, still expanded, when the card comes back at another level (F18)", () => {
    const box = document.createElement("div");
    const more = (init: string) => `<span class="initmore"><span aria-label="Initiative ${init}">${init}</span><button type="button" class="allstats" data-stats="1" aria-expanded="false" aria-label="Voir toutes les caractéristiques"></button></span>`;
    const stats = (value: string, init: string) => lvl(value).replace("</div>", `${more(init)}</div>`);
    drawCard(box, card(stats("", "300")));
    const btn = box.querySelector<HTMLButtonElement>(".allstats")!;
    btn.setAttribute("aria-expanded", "true");
    drawCard(box, card(stats("60", "420")));
    expect(box.querySelector(".allstats")).toBe(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(box.querySelector(".initmore")!.textContent).toContain("420");
  });

  it("follows a display setting that takes a part of its stats away (the resistances)", () => {
    const box = document.createElement("div");
    drawCard(box, card(lvl("") + res));
    drawCard(box, card(lvl("")));
    expect(box.querySelector(".resrow")).toBeNull();
    expect(box.querySelectorAll(".lvlstats")).toHaveLength(1);
  });

  it("says its bar's buttons in the language shown when the card comes back in another one (Fable, 2026-12-16)", () => {
    setLang("fr");
    const box = document.createElement("div");
    drawCard(box, card(lvl("")));
    expect(box.querySelector(".peek-close")?.getAttribute("title")).toContain("Fermer");
    setLang("en");
    drawCard(box, card(lvl("")));
    expect(box.querySelector(".peek-close")?.getAttribute("title")).toContain("Close");
    expect(box.querySelector(".peek-fold")?.getAttribute("aria-label")).toBe("Collapse the sheet to its bar");
    setLang("fr");
  });
});

describe("what a card's window asks a sheet for (F7, F18)", () => {
  const box = (html: string) => {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div;
  };

  it("asks for the stats sheet from the chevron after the initiative, the button or its icon", () => {
    const el = box('<span class="initmore"><span>300</span><button class="allstats" data-stats="7222"><svg class="ic"><use></use></svg></button></span>');
    const found = cardSheetTarget(el.querySelector("use")!);
    expect(found?.ask).toEqual({ stats: true });
    expect(found?.el).toBe(el.querySelector(".allstats"));
  });

  it("still asks for a spell, a chip, the « Songes » chip and « Succès », and nothing elsewhere", () => {
    const el = box('<button class="sp" data-spell="12"></button><button class="mech" data-mechanic="m1"></button><button class="mech songes" data-songes="6654"></button><button class="achv"></button><span class="initmore">300</span>');
    expect(cardSheetTarget(el.querySelector(".sp")!)?.ask).toEqual({ spell: 12 });
    expect(cardSheetTarget(el.querySelector("[data-mechanic]")!)?.ask).toEqual({ mechanic: "m1" });
    expect(cardSheetTarget(el.querySelector(".songes")!)?.ask).toEqual({ songes: 6654 });
    expect(cardSheetTarget(el.querySelector(".achv")!)?.ask).toEqual({ achievements: true });
    expect(cardSheetTarget(el.querySelector(".initmore")!)).toBeNull();
  });
});
