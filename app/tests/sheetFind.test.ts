// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearMarks, markSheet, SheetFind } from "../src/render/sheetFind";
import { sheetBar, startsSheetDrag } from "../src/render/sheetBar";
import { drawCard } from "../src/render/cardWindow";
import { setLang } from "../src/i18n";

const sheet = () => {
  const box = document.createElement("div");
  box.innerHTML = `<div class="peek pop"><p>Pose un glyphe qui érode.</p><details class="spmore"><summary>+1</summary><p>Un autre Glyphe</p></details></div>`;
  const el = box.firstElementChild as HTMLElement;
  el.insertAdjacentHTML("afterbegin", sheetBar(true, "<b>Glyphe ardent</b>"));
  document.body.replaceChildren(box);
  return el;
};

describe("« Chercher dans la fiche » (a pinned sheet's own search)", () => {
  beforeEach(() => setLang("fr"));

  it("highlights the sheet's text, accents and case ignored, never its bar's title", () => {
    const el = sheet();
    const marks = markSheet(el, "GLYPHE");
    expect(marks.map((m) => m.textContent)).toEqual(["glyphe", "Glyphe"]);
    expect(el.querySelector(".peek-bar mark")).toBeNull();
    expect(markSheet(el, "erode").map((m) => m.textContent)).toEqual(["érode"]);
  });

  it("opens « + N autres sorts » for a match folded there, and folds it back once the search is gone", () => {
    const el = sheet();
    markSheet(el, "autre");
    expect(el.querySelector("details")!.open).toBe(true);
    clearMarks(el);
    expect(el.querySelector("details")!.open).toBe(false);
    expect(el.querySelector("p")!.textContent).toBe("Pose un glyphe qui érode.");
    expect(el.querySelector("p")!.childNodes.length).toBe(1); // its text in one piece again
  });

  it("leaves a « + N autres sorts » the player opened as it is", () => {
    const el = sheet();
    el.querySelector("details")!.open = true;
    markSheet(el, "autre");
    clearMarks(el);
    expect(el.querySelector("details")!.open).toBe(true);
  });

  it("goes from match to match, round, and says which one of how many", () => {
    const el = sheet();
    const find = new SheetFind(() => el);
    find.open();
    const input = el.querySelector<HTMLInputElement>(".sheet-find-q")!;
    input.value = "glyphe";
    find.run();
    const count = () => el.querySelector(".sheet-find-count")!.textContent;
    const cur = () => el.querySelector("mark.cur")!.textContent;
    expect([count(), cur()]).toEqual(["1 sur 2", "glyphe"]);
    find.step(1);
    expect([count(), cur()]).toEqual(["2 sur 2", "Glyphe"]);
    find.step(1);
    expect(count()).toBe("1 sur 2");
    find.step(-1);
    expect(count()).toBe("2 sur 2");
    input.value = "bouftou";
    find.run();
    expect(count()).toBe("Aucun résultat");
  });

  it("closes with its highlights and what was typed", () => {
    const el = sheet();
    const find = new SheetFind(() => el);
    find.open();
    el.querySelector<HTMLInputElement>(".sheet-find-q")!.value = "glyphe";
    find.run();
    find.close();
    expect(find.isOpen).toBe(false);
    expect(el.querySelector("mark")).toBeNull();
    expect(el.querySelector<HTMLInputElement>(".sheet-find-q")!.value).toBe("");
  });

  it("does not move the sheet from its search row", () => {
    const el = sheet();
    expect(startsSheetDrag(el.querySelector(".sheet-find-q")!)).toBe(false);
    expect(startsSheetDrag(el.querySelector(".sheet-find")!)).toBe(false);
    expect(startsSheetDrag(el.querySelector(".peek-bar")!)).toBe(true);
  });

  it("finds again in a card's window drawn again by the panel, the search kept", () => {
    const box = document.createElement("div");
    document.body.replaceChildren(box);
    const card = (word: string) => `<div class="mob peek card-own" data-monster="1"><div class="mh"><span class="mname">Bwork</span></div><p class="detail">${word}</p></div>`;
    drawCard(box, card("Il pose un glyphe"));
    const find = new SheetFind(() => box.firstElementChild as HTMLElement);
    find.open();
    box.querySelector<HTMLInputElement>(".sheet-find-q")!.value = "glyphe";
    find.run();
    drawCard(box, card("Il pose deux glyphes"));
    find.run(true);
    expect(find.isOpen).toBe(true);
    expect(box.querySelector(".detail mark.hit.cur")?.textContent).toBe("glyphe");
  });
});
