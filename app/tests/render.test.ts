import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { patchStats, phaseThresholds, renderMonster, renderPeek, renderSpells, renderStats, renderTags } from "../src/render/monster";
import type { CardLevel } from "../src/levels";
import { renderRoom } from "../src/render/panel";
import { renderTrip } from "../src/travel";
import { descriptionHtml, renderSpellSheet } from "../src/render/spellSheet";
import { renderStatSheet, STATS_WIDTH } from "../src/render/statSheet";
import { setLang } from "../src/i18n";
import { unpackGrades } from "../src/load";
import { prose, sentences } from "../src/render/html";
import { renderMechanicSheet } from "../src/render/mechanic";
import type { Characteristics, Display, Monster, RoomSummary } from "../src/types";
import { shownMonster } from "../src/sheetLevel";
import { badgeText, makeSnapshot, monster, plain, res, spell, VOCAB } from "./fixtures";

const ALL: Display = {
  roomSummary: true, thumbnails: true, tagsDanger: true, tagsMechanic: true,
  resistances: true, spells: true, spellBadges: true, details: true,
};
const everyIcon = (p: string) => `icons/${p}`;
const noIcon = () => null;

/** The level chip chosen on a card: its grade index and its label. */
function chosen(el: Element): { value: string; label: string } | null {
  const r = el.querySelector<HTMLInputElement>(".lvlchips input:checked");
  return r ? { value: r.value, label: (r.nextElementSibling?.textContent ?? "").trim() } : null;
}
const chipLabels = (el: Element) => [...el.querySelectorAll(".lvlchips label > span")].map((x) => (x.textContent ?? "").trim());

function dom(html: string): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
}

const hemorasoir = spell({
  id: 30921, name: "Hémorasoir", ap: 3, rangeMin: 1, rangeMax: 4, lineOfSight: true, perTurn: 2, perTarget: 1,
  critical: 20, categories: ["dmg_f", "boost", "hinder", "move"],
  effects: [
    { text: "46 à 54 dommages Feu", icon: 7, dispellable: false },
    { text: "-4 PA (1 tour)", icon: 28, dispellable: true },
  ],
  conditions: ["Ne pas posséder l'état Barbarisme"],
});

describe("renderSpellSheet", () => {
  it("shows the game's description folded, just before the effects", () => {
    const sheet = dom(renderSpellSheet({ ...hemorasoir, description: "<b>Mode aventure :</b>\nPV < 50 % & plus" }, everyIcon));
    const block = sheet.querySelector("details.pdesc")!;
    expect(block.hasAttribute("open")).toBe(false);
    expect(block.querySelector("summary")!.textContent).toBe("Description du jeu");
    expect(block.querySelector(".pdtext b")!.textContent).toBe("Mode aventure :");
    expect(block.querySelector(".pdtext")!.textContent).toBe("Mode aventure :\nPV < 50 % & plus");
    // before the effects (owner, 2026-12-21)
    expect(block.nextElementSibling).toBe(sheet.querySelector(".effs"));
  });

  it("has no description block when the spell has none", () => {
    expect(dom(renderSpellSheet(hemorasoir, everyIcon)).querySelector(".pdesc")).toBeNull();
  });

  it("keeps only balanced bold and italic from the game's text", () => {
    expect(descriptionHtml("a</b> <b>b <i>c</i> <u>d</u>")).toBe("a <b>b <i>c</i> &lt;u&gt;d&lt;/u&gt;</b>");
  });

  const sheet = dom(renderSpellSheet(hemorasoir, everyIcon));
  const text = plain(sheet.textContent);

  it("shows range, cost and critical chance", () => {
    expect(text).toContain("1–4 PO");
    expect(text).toContain("3 PA");
    expect(text).toContain("20 % CC");
  });

  it("shows effects, limits and conditions", () => {
    expect(text).toContain("46 à 54 dommages Feu");
    expect(text).toContain("Lancers par tour : 2");
    expect(text).toContain("Lancers par cible : 1");
    expect(text).not.toContain("Ligne de vue"); // the rule: only « Sans ligne de vue » is said
    expect(text).toContain("Ne pas posséder l'état Barbarisme");
  });

  it("marks dispellable effects only", () => {
    expect(sheet.querySelectorAll('[title="Désenvoûtable"]').length).toBe(1);
  });
});

describe("effect target and area", () => {
  const rinse = spell({
    id: 991, name: "Rinçage", rangeMin: 0, rangeMax: 0,
    effects: [
      { text: "Durée des effets : -2", icon: 73, dispellable: false, target: "enemies", zone: "cercle 2" },
      { text: "51 à 75 soins Feu", icon: 40, dispellable: false, target: "allies", zone: "cercle 2" },
      { text: "16 Dommages Renvoyés", icon: 1, dispellable: false, target: "self", zone: null },
    ],
  });
  const sheet = dom(renderSpellSheet(rinse, everyIcon));
  const effects = [...sheet.querySelectorAll(".eff")];

  it("says who each effect hits", () => {
    expect(effects.map((e) => e.querySelector(".who")?.textContent)).toEqual(["Ennemis", "Alliés", "Lui-même"]);
    expect(effects[0].querySelector(".who")!.className).toContain("enemies");
  });

  it("names summons as summons, never as itself (S4: the Béco Maléfique's vol Air read « Lui-même »)", () => {
    const steal = spell({
      id: 992, name: "Vol", rangeMin: 1, rangeMax: 5,
      effects: (["enemy_summons", "ally_summons", "summons", "self_and_summons"] as const).map((target) =>
        ({ text: "Vol Air", icon: 13, dispellable: false, target, zone: null })),
    });
    const rows = [...dom(renderSpellSheet(steal, everyIcon)).querySelectorAll(".eff .who")];
    expect(rows.map((r) => r.textContent)).toEqual(["Invocations des joueurs", "Invocations de son camp", "Invocations", "Lui et ses invocations"]);
    expect(rows[0].className).toContain("enemy_summons");
  });

  it("draws its one area in the big drawing, none on the rows (owner, 2026-11-26)", () => {
    // a single zone (the self effect on its own cell does not count): the rows get no thumbnail
    expect(sheet.querySelector(".zthumb, .eff .zone")).toBeNull();
    const grid = sheet.querySelector(".pgrid svg")!;
    expect(grid.getAttribute("aria-label")).toContain("Cercle 2 autour de lui");
    expect(grid.querySelectorAll("polygon.ar").length).toBe(12); // a circle of radius 2, the caster's cell aside
  });
});

describe("renderMonster", () => {
  const s = makeSnapshot();
  s.spells.set(hemorasoir.id, hemorasoir);
  const m = monster({ id: 8037, name: "Déchireuse", boss: true, res: { n: 25, e: -10, f: 15, w: 15, a: 20 }, spellIds: [30921] });
  const tags = [{ id: "phase", param: "à 50 % PV" }, { id: "kill_first" }, { id: "one_shot", param: "au CaC" }, { id: "laser" }];

  it("shows the resistances right under the level, HP, AP and MP, before the badges", () => {
    const card = dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    const order = [...card.querySelectorAll(".lvl, .resrow, .tags")].map((c) => c.className.split(" ")[0]);
    expect(order).toEqual(["lvl", "resrow", "tags"]);
    expect(card.querySelector(".lvl")?.nextElementSibling?.className).toBe("resrow");
  });

  it("shows the states it keeps the whole fight on a line of their own, before the badges", () => {
    // Boostache, from the game data: Enraciné and Lourd from its start-of-fight spell (owner, 2026-11-27)
    const boostache = monster({ id: 1, name: "Boostache", states: [
      { name: "Enraciné", text: "Empêche la cible d'être déplacée, d'être taclée et de tacler.", icon: "stateRooted" },
      { name: "Lourd", text: "Empêche la cible d'être portée", icon: "stateImmovable" }] });
    const card = dom(renderMonster(boostache, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    const order = [...card.querySelectorAll(".resrow, .states, .tags")].map((c) => c.className.split(" ")[0]);
    expect(order).toEqual(["resrow", "states", "tags"]);
    const chips = [...card.querySelectorAll(".states .st")];
    expect(chips.map((c) => c.textContent)).toEqual(["Enraciné", "Lourd"]);
    expect(chips[0].querySelector("img")?.getAttribute("src")).toBe("icons/states/stateRooted.webp");
    expect(chips[1].getAttribute("title")).toBe("Empêche la cible d’être portée"); // French typography, as every text (frenchSpaces)
    // none: no line
    expect(dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, true, VOCAB)).querySelector(".states")).toBeNull();
  });

  it("gives no hover text to an entry whose name already is its text (the game's move flags, owner, 2026-12-14)", () => {
    // the Wa Wobot: no state as such, but the game forbids carrying it; its line says so in the game's own words
    const waWobot = monster({ id: 3460, name: "Wa Wobot", states: [
      { name: "Ne peut pas être porté", text: "Ne peut pas être porté", icon: "stateImmovable" }] });
    const chip = dom(renderMonster(waWobot, s.spells, { tags }, ALL, everyIcon, true, VOCAB)).querySelector(".states .st");
    expect(chip?.textContent).toBe("Ne peut pas être porté");
    expect(chip?.hasAttribute("title")).toBe(false);
  });

  it("lists the spell it casts as the fight begins first, as « Passif », when it says more than its states", () => {
    // the Ravalame's Fanatisme (owner, 2026-11-27: the player should understand it from the card)
    const fanatisme = spell({ id: 15341, name: "Fanatisme", rangeMin: 0, rangeMax: 0, effects: [
      { text: "Fanatisme", icon: 0, dispellable: false, target: "self", trigger: "Si dommages ennemis subis",
        then: [{ text: "Frappe Cardinale : -1 de relance", icon: 0, dispellable: false, target: "all" }] }] });
    s.spells.set(fanatisme.id, fanatisme);
    const ravalame = monster({ id: 6021, name: "Ravalame", spellIds: [30921], startSpellId: 15341 });
    const rows = [...dom(renderMonster(ravalame, s.spells, { tags }, ALL, everyIcon, true, VOCAB)).querySelectorAll(".spells .sp")];
    expect(rows[0].getAttribute("data-spell")).toBe("15341");
    expect(rows[0].classList.contains("passive")).toBe(true);
    expect(rows[0].querySelector(".rng")?.textContent).toBe("Passif");
    expect(rows.length).toBe(2);
    // a start spell that only puts the states already on their line (Boostache's): no row
    const nuit = spell({ id: 2443, name: "Une nuit en enfer", rangeMin: 0, rangeMax: 0, effects: [
      { text: "État Enraciné", icon: 54, dispellable: false, target: "self" }, { text: "État Lourd", icon: 54, dispellable: false, target: "self" }] });
    s.spells.set(nuit.id, nuit);
    const boostache = monster({ id: 1, name: "Boostache", spellIds: [30921], startSpellId: 2443, states: [
      { name: "Enraciné", text: "", icon: "stateRooted" }, { name: "Lourd", text: "", icon: "stateImmovable" }] });
    const card = dom(renderMonster(boostache, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    expect(card.querySelector(".sp.passive")).toBeNull();
  });

  it("shows the passive spell once when the monster also lists it among its spells (review of 1.19.0, 2026-11-29)", () => {
    // the Comte Harebourg's « Tic, Tac », the Cambrioleuse's « Doublage »: their start spell is in spellIds too
    const tic = spell({ id: 7001, name: "Tic, Tac", rangeMin: 0, rangeMax: 0, effects: [
      { text: "Tic, Tac", icon: 0, dispellable: false, target: "self", trigger: "Au début du tour" }] });
    s.spells.set(tic.id, tic);
    const comte = monster({ id: 8184, name: "Comte Harebourg", spellIds: [30921, 7001], startSpellId: 7001 });
    const rows = [...dom(renderMonster(comte, s.spells, { tags }, ALL, everyIcon, true, VOCAB)).querySelectorAll(".spells .sp")];
    expect(rows.map((r) => r.getAttribute("data-spell"))).toEqual(["7001", "30921"]);
    expect(rows[0].classList.contains("passive")).toBe(true);
    // a start spell with no row of its own (it says only the states) stays among the spells
    const etat = spell({ id: 7002, name: "Lourdeur", rangeMin: 0, rangeMax: 0, effects: [{ text: "État Lourd", icon: 54, dispellable: false, target: "self" }] });
    s.spells.set(etat.id, etat);
    const lourd = monster({ id: 2, name: "Lourd", spellIds: [30921, 7002], startSpellId: 7002, states: [{ name: "Lourd", text: "", icon: "stateImmovable" }] });
    const ids = [...dom(renderMonster(lourd, s.spells, { tags }, ALL, everyIcon, true, VOCAB)).querySelectorAll(".spells .sp")].map((r) => r.getAttribute("data-spell"));
    expect(ids).toContain("7002");
  });

  it("shows a folded monster's danger badges as icons on its line (at most 3, then a count)", () => {
    const vocab = { tags: { ...VOCAB.tags, big: { category: "danger" as const, label: "Gros dégâts", param: "optional" as const, icon: null },
      inv: { category: "danger" as const, label: "Invulnérable", param: "optional" as const, icon: null }, heal: { category: "danger" as const, label: "Soigne", param: "optional" as const, icon: null } } };
    const danger = [{ id: "one_shot", param: "au CaC" }, { id: "big" }, { id: "inv" }, { id: "heal" }, { id: "phase" }];
    const folded = dom(renderMonster(m, s.spells, { tags: danger }, ALL, everyIcon, false, vocab));
    const cue = folded.querySelector(".mh .mdanger")!;
    expect(cue.querySelectorAll(".ic-d")).toHaveLength(3);
    expect(cue.textContent).toContain("+1");
    expect(cue.getAttribute("aria-label")).toBe("One-shot · au CaC, Gros dégâts, Invulnérable, Soigne");
    expect(cue.getAttribute("title")).toBe(cue.getAttribute("aria-label"));
    // right before the chevron, which `.mdanger+.chev` holds beside them: the button to open the card in its own
    // window came between them, and the icons drifted to the middle of the line (owner, 2026-12-16)
    expect(cue.nextElementSibling?.classList.contains("chev")).toBe(true);
    // that button is in their group, placed on its left: over them, it hid the danger of the row pointed at
    expect(folded.querySelector(".mh .mdanger>.mdetach")).not.toBeNull();
    expect(folded.querySelectorAll(".mdetach")).toHaveLength(1);
    // the hover preview shows the badges: no native tooltip over it then (the labels stay for screen readers)
    const peeking = dom(renderMonster(m, s.spells, { tags: danger }, { ...ALL, hoverPeek: true }, everyIcon, false, vocab)).querySelector(".mdanger")!;
    expect(peeking.hasAttribute("title")).toBe(false);
    expect(peeking.getAttribute("aria-label")).toBe(cue.getAttribute("aria-label"));
    // no danger badge, or danger badges hidden in the settings: nothing
    expect(dom(renderMonster(m, s.spells, { tags: [{ id: "phase" }] }, ALL, everyIcon, false, vocab)).querySelector(".mdanger")).toBeNull();
    expect(dom(renderMonster(m, s.spells, { tags: danger }, { ...ALL, tagsDanger: false }, everyIcon, false, vocab)).querySelector(".mdanger")).toBeNull();
    // an open card shows the badges themselves
    expect(dom(renderMonster(m, s.spells, { tags: danger }, ALL, everyIcon, true, vocab)).querySelector(".mdanger")).toBeNull();
  });

  it("shows a state badge with its state's own icon (French or English name), the generic one otherwise", () => {
    const vocab = { tags: { ...VOCAB.tags, inflicts: { category: "danger" as const, label: "Met en état", param: "what" as const, icon: "spell/effect/54.webp" } },
      stateIcons: { Pesanteur: "states/stateImmobilization.webp", Gravity: "states/stateImmobilization.webp" } };
    const src = (param: string) => dom(renderMonster(m, s.spells, { tags: [{ id: "inflicts", param }] }, ALL, everyIcon, true, vocab)).querySelector(".tag img")?.getAttribute("src");
    expect(src("Pesanteur au CaC")).toBe("icons/states/stateImmobilization.webp");
    expect(src("Affaibli, Pesanteur")).toBe("icons/spell/effect/54.webp"); // the first state names the icon
    expect(src("Gravity in melee")).toBe("icons/states/stateImmobilization.webp");
    // the folded line uses it too
    const folded = dom(renderMonster(m, s.spells, { tags: [{ id: "inflicts", param: "Pesanteur" }] }, ALL, everyIcon, false, vocab));
    expect(folded.querySelector(".mdanger img")?.getAttribute("src")).toBe("icons/states/stateImmobilization.webp");
  });

  it("orders tags danger then mechanic and skips unknown ids (owner, 2026-11-24; no tips since 2026-11-30)", () => {
    // (without the stats line, the phase stays a badge)
    const card = dom(renderMonster(m, s.spells, { tags }, { ...ALL, details: false }, everyIcon, true, VOCAB));
    expect([...card.querySelectorAll(".tag")].map((t) => t.className.split(" ")[1])).toEqual(["danger", "mechanic", "mechanic"]);
  });

  it("reads the HP thresholds of the phases, not other percentages", () => {
    expect(phaseThresholds(["à 75, 50 et 25 % PV"])).toEqual([75, 50, 25]);
    expect(phaseThresholds(["à 70 % et 40 % PV, début de tour"])).toEqual([70, 40]);
    expect(phaseThresholds(["monture à 50 %, soin 25 % à 1 PV"])).toEqual([50]);
    expect(phaseThresholds(["at 75, 50 and 25% HP"])).toEqual([75, 50, 25]);
    expect(phaseThresholds(["à la mort du Professeur Xa"])).toEqual([]);
  });

  it("shows the initiative in the stats line, after the MP (owner, 2026-12-12)", () => {
    const abraknyde = monster({ id: 47, name: "Abraknyde", initMin: 600, initMax: 840 });
    const card = dom(renderMonster(abraknyde, s.spells, { tags: [] }, ALL, everyIcon, true, VOCAB));
    // last, held with the stats sheet's chevron in one item (F18)
    const spans = [...card.querySelectorAll(".stats > span")];
    expect(spans[spans.length - 1].classList.contains("initmore")).toBe(true);
    const init = spans[spans.length - 1].firstElementChild!;
    expect(init.querySelector("img")?.getAttribute("src")).toBe("icons/characteristics/tx_initiative.webp");
    expect(init.getAttribute("aria-label")).toBe("Initiative 600 – 840");
    expect(init.textContent!.replace(/ /g, " ")).toBe("600 – 840");
    // without icons, the word says it
    const plainCard = dom(renderMonster(abraknyde, s.spells, { tags: [] }, ALL, noIcon, true, VOCAB));
    expect(plainCard.querySelector(".stats")!.textContent!.replace(/ /g, " ")).toContain("Initiative 600 – 840");
  });

  it("shows « Phases » beside the HP, the thresholds on the badge", () => {
    const card = dom(renderMonster(m, s.spells, { tags: [...tags, { id: "phase", param: "à 25 % PV" }] }, ALL, everyIcon, true, VOCAB));
    const phase = card.querySelector(".stats .phase")!;
    expect(phase.hasAttribute("title")).toBe(false); // no tooltip: the badge says the thresholds
    expect(phase.textContent!.replace(/ /g, " ")).toBe("Phases"); // the details are on the badge
    expect(card.querySelector(".tag.mechanic")).not.toBeNull(); // the badge stays, with P1… on hover
    expect(badgeText(card.querySelector(".tag.mechanic")).replace(/ /g, " ")).toBe("Change de phase · 50 %");
    expect(card.querySelector(".tag.mechanic")!.hasAttribute("title")).toBe(false);
    expect(dom(renderMonster(m, s.spells, { tags: [{ id: "one_shot", param: "au CaC" }] }, ALL, everyIcon, true, VOCAB)).querySelector(".phase")).toBeNull();
  });

  it("writes the label, then the parameter", () => {
    const card = dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    expect(badgeText(card.querySelector(".tag.danger"))).toBe("One-shot · au CaC");
    expect(badgeText([...card.querySelectorAll(".tag.mechanic")].at(-1) ?? null)).toBe("Tuer en premier");
    expect(card.querySelector(".tag.danger img")).not.toBeNull();
  });

  it("says when a monster is harmless", () => {
    const card = dom(renderMonster(m, s.spells, { tags: [] }, ALL, everyIcon, true, VOCAB));
    expect(card.textContent).toContain("Rien de dangereux à signaler");
  });

  it("marks weaknesses and shows every spell badge", () => {
    const card = dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    expect(card.querySelector(".r.neg")?.textContent).toContain("-10");
    // a resistance of 0 is muted, a positive one stays in the text colour (no class)
    const zero = dom(renderMonster({ ...m, res: { ...m.res, n: 0 } }, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    expect(zero.querySelectorAll(".r.zero")).toHaveLength(1);
    expect(zero.querySelectorAll(".r:not(.neg):not(.zero)")).toHaveLength(3);
    // four categories on a row of three places: two badges, the damage element first, then « +2 » (owner, 2026-11-26)
    expect(card.querySelectorAll(".sp .cats img").length).toBe(2);
    expect(card.querySelector(".sp .cats .more")?.textContent).toBe("+2");
    // the hover preview shows a spell's sheet: no native tooltip over it then (the name stays for screen readers)
    const sp = card.querySelector(".sp")!;
    expect(sp.getAttribute("aria-label")).toBeTruthy();
    expect(sp.hasAttribute("title")).toBe(true);
    const peeking = dom(renderMonster(m, s.spells, { tags }, { ...ALL, hoverPeek: true }, everyIcon, true, VOCAB)).querySelector(".sp")!;
    expect(peeking.hasAttribute("title")).toBe(false);
    expect(peeking.getAttribute("aria-label")).toBe(sp.getAttribute("aria-label"));
  });

  it("hides what the display turns off", () => {
    const off = { ...ALL, resistances: false, details: false, tagsMechanic: false, spells: false };
    const card = dom(renderMonster(m, s.spells, { tags }, off, everyIcon, true, VOCAB));
    expect(card.querySelector(".resrow")).toBeNull();
    expect(card.querySelector(".stats [aria-label^='Initiative']")).toBeNull();
    expect(card.querySelector(".spells")).toBeNull();
    expect(card.querySelector(".tag.mechanic")).toBeNull();
  });

  it("renders a bare monster without broken images", () => {
    const bare = monster({ id: 1, name: "Rien" });
    const card = dom(renderMonster(bare, s.spells, undefined, ALL, noIcon));
    expect(card.querySelectorAll("img").length).toBe(0);
    expect(card.querySelector(".spells")).toBeNull();
  });

  it("escapes names", () => {
    const evil = monster({ id: 2, name: "<b>x</b>" });
    expect(dom(renderMonster(evil, s.spells, undefined, ALL, noIcon)).querySelector("b")).toBeNull();
  });
});

describe("an anomaly boss's achievements (owner, 2026-11-25: on its card, it has no dungeon)", () => {
  const s = makeSnapshot();
  const boss = [...s.monsters.values()][0];
  const rows = [{ id: 5742, kind: "Élémentaire", boss: "Julith", challenge: "Élémentaire", rule: "Un seul élément.", icon: 20 }];
  it("a « Succès » button on its card names it", () => {
    const card = dom(renderMonster(boss, s.spells, undefined, ALL, noIcon, true, VOCAB, undefined, undefined, undefined, undefined, rows));
    const btn = card.querySelector(".achv")!;
    expect(btn.getAttribute("data-boss")).toBe(String(boss.id));
    // next to its name (owner, 2026-11-25), folded or not
    expect(btn.closest(".mline")).not.toBeNull();
    const folded = dom(renderMonster(boss, s.spells, undefined, ALL, noIcon, false, VOCAB, undefined, undefined, undefined, undefined, rows));
    expect(folded.querySelector(".mline .achv")).not.toBeNull();
    expect(btn.textContent).toContain("Succès");
  });
  it("none without achievements", () => {
    expect(dom(renderMonster(boss, s.spells, undefined, ALL, noIcon, true, VOCAB)).querySelector(".achv")).toBeNull();
  });
});

describe("renderRoom", () => {
  const s = makeSnapshot();
  const autel = s.dungeons.get(165)!;
  const monsters = autel.monsterIds.map((id) => s.monsters.get(id)!).reverse(); // boss last on purpose

  it("« Partager » ends the title line, the actions line untouched, only when the list has a link (F20)", () => {
    const trip = renderTrip(null, { special: true });
    const args = [undefined, undefined, undefined, undefined, trip, false, true, false, () => undefined, false] as const;
    const head = dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon, ...args, true)).querySelector(".roomhead")!;
    expect(head.querySelector(".dj")!.lastElementChild!.matches("[data-share]")).toBe(true);
    expect([...head.querySelector(".dj-acts")!.children].map((c) => c.className.split(" ")[0])).toEqual(["achv", "trip"]);
    // a sub-area: its name alone, then the icon
    const zone = dom(renderRoom(null, monsters, undefined, s, ALL, noIcon, "Champs d'Astrub", undefined, undefined, undefined, "", false, false, false, () => undefined, false, true));
    expect([...zone.querySelector(".roomhead .dj")!.children].map((c) => c.tagName)).toEqual(["B", "BUTTON"]);
    const share = head.querySelector<HTMLElement>("[data-share]")!;
    expect(share.querySelector(".lbl")?.textContent).toBe("Partager"); // travel.ts showCopied writes « Copié » there
    expect(share.title).toBe("Copier le lien vers la version web");
    expect(dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon, ...args)).querySelector("[data-share]")).toBeNull();
  });

  it("puts the level beside the name, « Succès » and the way there on a line of their own (owner, 2026-11-26)", () => {
    const trip = renderTrip(null, { special: true }); // « Comment y aller » alone
    const room = dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon, undefined, undefined, undefined, undefined, trip, false, true));
    // the title line: the name, then the level, nothing between
    const line = room.querySelector(".roomhead .dj")!;
    expect(line.querySelector(".achv")).toBeNull();
    expect(line.lastElementChild?.tagName).toBe("SMALL");
    // the actions line: « Succès » first (left), then the trip (right)
    const acts = room.querySelector(".roomhead .dj-acts")!;
    expect(acts.previousElementSibling).toBe(line);
    const achv = acts.firstElementChild!;
    expect(achv.classList.contains("achv")).toBe(true);
    expect(achv.textContent).toContain("Succès");
    expect(achv.hasAttribute("title")).toBe(false); // no tooltip: the label says it (owner, 2026-11-26)
    expect(achv.querySelector("img")?.getAttribute("src")).toBe("/icons/hud/achievements.png");
    expect(achv.nextElementSibling?.classList.contains("trip")).toBe(true);
    // « Comment y aller » behind the game's footprints, as a /travel is
    expect(acts.querySelector(".access img")?.getAttribute("src")).toBe("/icons/hud/steps.png");
    // no « Succès »: the trip alone on the line; neither: no line
    const noAchv = dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon, undefined, undefined, undefined, undefined, trip));
    expect(noAchv.querySelector(".achv")).toBeNull();
    expect(noAchv.querySelector(".dj-acts")!.firstElementChild?.classList.contains("trip")).toBe(true);
    expect(dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon)).querySelector(".dj-acts")).toBeNull();
  });

  // a monster with no sub-zone and no dungeon (« Sans sous-zone »): its card alone, no header card saying « Rien de
  // spécial dans cette sous-zone » under its own name (owner, 2026-11-26)
  it("a monster with no place: its card alone, no header card", () => {
    const m = s.monsters.get(3332)!;
    const room = dom(renderRoom(null, [m], undefined, s, ALL, noIcon, m.name, undefined, undefined, undefined, "", false, false, true));
    expect(room.querySelector(".roomhead")).toBeNull();
    expect(room.querySelectorAll(".mob")).toHaveLength(1);
    expect(dom(renderRoom(null, [m], undefined, s, ALL, noIcon, m.name)).querySelector(".roomhead")).not.toBeNull();
  });

  // La Source (3.8): the open sub-areas are always in Aventure (monsters at the player's level, their own copies of
  // the spells); a dungeon shows the Avancé monster (the guide, Arène Vitrifiée, mode aventure)
  it("a La Source monster shows its Aventure spells in a sub-area, and in a dungeon by the chosen mode", () => {
    const strong = spell({ id: 32782, name: "Écaillassage", effects: [{ text: "25 dommages Terre", icon: 4, dispellable: false }] });
    const weak = spell({ id: 33756, name: "Écaillassage", effects: [{ text: "8 à 10 dommages Terre", icon: 4, dispellable: false }] });
    const ss = makeSnapshot();
    ss.spells.set(strong.id, strong);
    ss.spells.set(weak.id, weak);
    const m = monster({
      id: 8379, name: "Ignécaille", levelMin: 200, levelMax: 212, ap: 12, mp: 5, spellIds: [32782], dungeonIds: [211, 212],
      subareas: ["Écailles Pourpres"],
      adventure: { levelMin: 25, levelMax: 25, hpMin: 67, hpMax: 67, ap: 8, mp: 1, res, spellIds: [33756] },
    });
    const zone = dom(renderRoom(null, [m], undefined, ss, ALL, noIcon, "Écailles Pourpres"));
    expect(zone.querySelector("[data-spell]")?.getAttribute("data-spell")).toBe("33756");
    const arena = { id: 212, name: "Arène Vitrifiée", level: 200, monsterIds: [8379], maps: [] };
    const chosen = dom(renderRoom(arena, [m], undefined, ss, ALL, noIcon));
    expect(chosen.querySelector("[data-spell]")?.getAttribute("data-spell")).toBe("33756"); // the default mode is Aventure
    const dungeon = dom(renderRoom(arena, [m], undefined, ss, { ...ALL, sourceMode: "avance" }, noIcon));
    expect(dungeon.querySelector("[data-spell]")?.getAttribute("data-spell")).toBe("32782");
    const sub = dom(renderRoom(null, [m], undefined, ss, { ...ALL, sourceMode: "avance" }, noIcon, "Écailles Pourpres"));
    expect(sub.querySelector("[data-spell]")?.getAttribute("data-spell")).toBe("33756"); // a sub-area is always Aventure
  });

  describe("La Source's mode switch", () => {
    const strong = spell({ id: 32782, name: "Écaillassage", effects: [{ text: "25 dommages Terre", icon: 4, dispellable: false }] });
    const ss = makeSnapshot();
    ss.spells.set(strong.id, strong);
    const m = monster({
      id: 8379, name: "Ignécaille", levelMin: 200, levelMax: 200, ap: 12, mp: 5, spellIds: [32782], dungeonIds: [212],
      adventure: { levelMin: 25, levelMax: 25, hpMin: 67, hpMax: 67, ap: 8, mp: 1, res, spellIds: [32782] },
    });
    const arena = { id: 212, name: "Arène Vitrifiée", level: 200, monsterIds: [8379], maps: [] };
    const sum = {
      dungeonId: 212, dungeon: "Arène Vitrifiée", status: "reviewed", strategy: "Texte avancé.", monsters: {},
      adventure: { strategy: "Texte aventure." },
    } as unknown as RoomSummary;

    it("a La Source dungeon has the switch, Aventure pressed by default", () => {
      const html = renderRoom(arena, [m], sum, ss, ALL, noIcon);
      expect(html).toContain('data-source-mode="aventure" aria-pressed="true"');
      expect(html).toContain('data-source-mode="avance" aria-pressed="false"');
      expect(renderRoom(arena, [m], sum, ss, { ...ALL, sourceMode: "avance" }, noIcon)).toContain('data-source-mode="avance" aria-pressed="true"');
    });

    it("no switch outside La Source", () => {
      expect(renderRoom(autel, monsters, undefined, s, ALL, noIcon)).not.toContain("data-source-mode");
    });

    it("a La Source sub-area shows the Aventure label, no switch", () => {
      const room = dom(renderRoom(null, [m], undefined, ss, { ...ALL, sourceMode: "avance" }, noIcon, "Écailles Pourpres"));
      expect(room.querySelector(".srcmode-label")?.textContent).toBe("Aventure");
      expect(room.querySelector("[data-source-mode]")).toBeNull();
    });

    it("Avancé shows the base strategy, Aventure the adventure one", () => {
      const text = (mode: "aventure" | "avance") => dom(renderRoom(arena, [m], sum, ss, { ...ALL, sourceMode: mode }, noIcon)).querySelector(".strat")?.textContent;
      expect(text("aventure")).toBe("Texte aventure.");
      expect(text("avance")).toBe("Texte avancé.");
    });

    it("the card follows the switch: level 200 in Avancé", () => {
      const card = (mode: "aventure" | "avance") => dom(renderRoom(arena, [m], sum, ss, { ...ALL, sourceMode: mode }, noIcon)).querySelector(".mob")?.textContent ?? "";
      expect(card("avance")).toContain("Niv. 200");
      expect(card("aventure")).not.toContain("Niv.");
    });

    it("an Aventure card has no level, grade chips, life nor initiative; AP, MP and resistances stay", () => {
      const aventure = dom(renderRoom(arena, [m], sum, ss, ALL, everyIcon));
      expect(aventure.querySelector(".lvlchips")).toBeNull();
      const stats = aventure.querySelector(".mob .stats")?.textContent ?? "";
      expect(stats).not.toContain("67");
      expect(aventure.querySelector('[aria-label^="Initiative"]')).toBeNull();
      expect(stats).toContain("8");
      expect(aventure.querySelector(".resrow")).not.toBeNull();
      const avance = dom(renderRoom(arena, [m], sum, ss, { ...ALL, sourceMode: "avance" }, everyIcon));
      expect(avance.querySelector('[aria-label^="Initiative"]')).not.toBeNull();
    });

    it("the header shows the dungeon's level in Avancé only", () => {
      const head = (mode: "aventure" | "avance") => dom(renderRoom(arena, [m], sum, ss, { ...ALL, sourceMode: mode }, noIcon)).querySelector(".dj")?.textContent ?? "";
      expect(head("aventure")).not.toContain("Niv.");
      expect(head("avance")).toContain("Niv. 200");
      expect(dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon)).querySelector(".dj")?.textContent).toContain("Niv.");
    });

    it("the stats sheet of an Aventure card has no level line, life nor initiative", () => {
      const table = { hp: { id: 0, name: { fr: "Points de vie", en: "HP" }, icon: "" }, groups: [{ name: { fr: "G", en: "G" }, rows: [{ id: 1, name: { fr: "PA", en: "AP" }, icon: "" }, { id: 44, name: { fr: "Initiative", en: "Initiative" }, icon: "" }] }] } as unknown as Characteristics;
      const g = (level: number) => ({ level, hp: 60, init: 90, ap: 8, mp: 1, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
      const withGrades = { ...m, grades: [g(200)], adventure: { ...m.adventure!, grades: [g(10)] } };
      const sheet = (mon: Monster) => dom(renderStatSheet(mon, table, undefined, false, noIcon));
      const av = sheet(shownMonster(withGrades, "aventure"));
      expect(av.querySelector(".lvl.stats")).toBeNull();
      expect(av.querySelector('[data-id="0"]')).toBeNull();
      expect(av.querySelector('[data-id="44"]')).toBeNull();
      expect(av.querySelector('[data-id="1"]')).not.toBeNull();
      const adv = sheet(shownMonster(withGrades, "avance"));
      expect(adv.querySelector(".lvl.stats")).not.toBeNull();
      expect(adv.querySelector('[data-id="44"]')).not.toBeNull();
    });

    it("a sub-area stays Aventure in Avancé", () => {
      const room = dom(renderRoom(null, [m], undefined, ss, { ...ALL, sourceMode: "avance" }, noIcon, "Écailles Pourpres"));
      expect(room.querySelector(".mob")?.textContent).not.toContain("Niv.");
    });

    it("the switch group is named for screen readers, not only by its tooltip", () => {
      const group = dom(renderRoom(arena, [m], sum, ss, ALL, noIcon)).querySelector('.srcmode[role="group"]');
      expect(group?.getAttribute("aria-label")).toBe(group?.getAttribute("title"));
      expect(group?.getAttribute("aria-label")).toBeTruthy();
    });

    // a boss's key summons follow the switch like the room's own monsters (208: Scorpioche, Reptikal, Ékocâtrix)
    describe("a boss's summons", () => {
      const boss = monster({
        id: 8380, name: "Boss", boss: true, levelMin: 200, levelMax: 200, spellIds: [], dungeonIds: [208],
        adventure: { levelMin: 25, levelMax: 25, hpMin: 500, hpMax: 500, ap: 8, mp: 1, res, spellIds: [] },
      });
      const summon = monster({
        id: 8375, name: "Scorpioche", levelMin: 200, levelMax: 200, spellIds: [], dungeonIds: [],
        adventure: { levelMin: 25, levelMax: 25, hpMin: 67, hpMax: 67, ap: 8, mp: 1, res, spellIds: [] },
      });
      const ss2 = makeSnapshot();
      ss2.monsters.set(summon.id, summon);
      const lair = { id: 208, name: "Antre", level: 200, monsterIds: [8380], maps: [] };
      const sum2 = { dungeonId: 208, dungeon: "Antre", status: "reviewed", monsters: {}, bossSummons: { "8380": [8375] } } as unknown as RoomSummary;
      const summonCard = (room: DocumentFragment | Element) => [...room.querySelectorAll(".mob")].find((c) => c.textContent?.includes("Scorpioche"))?.textContent ?? "";

      it("a summon under its boss has no level in Aventure, its level in Avancé", () => {
        expect(summonCard(dom(renderRoom(lair, [boss], sum2, ss2, ALL, noIcon)))).not.toContain("Niv.");
        expect(summonCard(dom(renderRoom(lair, [boss], sum2, ss2, { ...ALL, sourceMode: "avance" }, noIcon)))).toContain("Niv. 200");
      });

      it("a searched summon, shown first, has no level in Aventure", () => {
        const room = dom(renderRoom(lair, [boss], sum2, ss2, ALL, noIcon, undefined, undefined, 8375));
        expect(summonCard(room)).toContain("Scorpioche");
        expect(summonCard(room)).not.toContain("Niv.");
      });
    });
  });

  it("puts the boss first and says nothing when there is no summary", () => {
    const room = dom(renderRoom(autel, monsters, undefined, s, ALL, noIcon));
    expect(room.querySelector(".mob")?.classList.contains("boss")).toBe(true);
    expect(room.querySelector(".empty")).toBeNull();
  });

  it("shows the strategy and the guide link", () => {
    const summary: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "reviewed", strategy: "Tuer le Voracle d'abord.", guide: "https://www.dofuspourlesnoobs.com/autel-de-la-dechireuse.html", monsters: {} };
    const room = dom(renderRoom(autel, monsters, summary, s, ALL, noIcon));
    expect(room.querySelector(".strat")?.textContent).toBe("Tuer le Voracle d’abord."); // the typographic apostrophe
    const link = room.querySelector("a.guide") as HTMLAnchorElement;
    expect(link.textContent).toContain("Guide complet sur Dofus pour les Noobs");
    expect(link.href).toBe(summary.guide);
  });

  it("rows a dungeon's monsters as pictures, the boss alone outlined; none in a sub-area, nor with the pictures off", () => {
    const pics = (path: string) => (path.startsWith("monsters/") ? `icons/${path}` : null);
    const many = [...monsters, ...monsters.filter((m) => !m.boss).flatMap((m) => [{ ...m, id: m.id + 900000 }, { ...m, id: m.id + 910000 }])];
    const row = dom(renderRoom(autel, many, undefined, s, ALL, pics)).querySelector(".goto")!;
    expect(row.querySelectorAll("[data-goto]")).toHaveLength(many.length);
    expect([...row.querySelectorAll(".boss")].map((b) => b.getAttribute("aria-label"))).toEqual(many.filter((m) => m.boss).map((m) => m.name));
    expect([...row.children].every((b) => b.getAttribute("title") === b.getAttribute("aria-label"))).toBe(true); // the name on hover
    expect(row.firstElementChild!.classList.contains("boss")).toBe(true);
    expect(dom(renderRoom(null, many, undefined, s, ALL, pics, "Zone")).querySelector(".goto")).toBeNull();
    expect(dom(renderRoom(autel, many, undefined, s, { ...ALL, thumbnails: false }, pics)).querySelector(".goto")).toBeNull();
  });

  it("keeps the guide link's arrow on the line of its last word", () => {
    const summary: RoomSummary = { dungeonId: 165, dungeon: "x", status: "reviewed", strategy: "x", guide: "https://www.dofuspourlesnoobs.com/autel-de-la-dechireuse.html", monsters: {} };
    const end = dom(renderRoom(autel, monsters, summary, s, ALL, noIcon)).querySelector("a.guide .end")!;
    expect(end.textContent).toBe("Noobs");
    expect(end.querySelector("svg")).not.toBeNull();
  });

  it("shows room-level tags under the room summary", () => {
    const summary: RoomSummary = { dungeonId: 165, dungeon: "x", status: "reviewed", strategy: "x", roomTags: [{ id: "phase", param: "plus forts au tour 4" }], monsters: {} };
    const room = dom(renderRoom(autel, monsters, summary, s, ALL, noIcon));
    expect(badgeText(room.querySelector(".roomtags .tag.mechanic"))).toBe("Change de phase · plus forts au tour 4");
  });

  it("only links to https guide pages", () => {
    const bad: RoomSummary = { dungeonId: 165, dungeon: "x", status: "reviewed", strategy: "x", guide: "javascript:alert(1)", monsters: {} };
    expect(dom(renderRoom(autel, monsters, bad, s, ALL, noIcon)).querySelector("a.guide")).toBeNull();
  });

  it("never shows a draft marker", () => {
    const draft: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "draft", strategy: "x", monsters: {} };
    expect(dom(renderRoom(autel, monsters, draft, s, ALL, noIcon)).querySelector(".draft")).toBeNull();
    const done: RoomSummary = { ...draft, status: "reviewed" };
    expect(dom(renderRoom(autel, monsters, done, s, ALL, noIcon)).querySelector(".draft")).toBeNull();
  });

  it("hides the strategy when the display turns it off", () => {
    const summary: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "reviewed", strategy: "x", monsters: {} };
    const room = dom(renderRoom(autel, monsters, summary, s, { ...ALL, roomSummary: false }, noIcon));
    expect(room.querySelector(".strat")).toBeNull();
  });
});

describe("collapsed rows", () => {
  const s = makeSnapshot();
  s.spells.set(hemorasoir.id, hemorasoir);
  const m = monster({ id: 8037, name: "Déchireuse", boss: true, spellIds: [30921] });
  const tags = [{ id: "one_shot", param: "au CaC" }];

  it("a closed row shows only the thumbnail and the name", () => {
    const card = dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, false, VOCAB));
    expect(card.querySelector(".mh .mname")?.textContent).toBe("Déchireuse");
    expect(card.querySelector(".mh img.thumb")).not.toBeNull();
    expect(card.querySelector(".tags")).toBeNull();
    expect(card.querySelector(".resrow")).toBeNull();
    expect(card.querySelector(".spells")).toBeNull();
    expect(card.querySelector(".mh")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("an open row shows everything", () => {
    const card = dom(renderMonster(m, s.spells, { tags }, ALL, everyIcon, true, VOCAB));
    expect(card.querySelector(".tags")).not.toBeNull();
    expect(card.querySelector(".mh")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("the room opens only the rows asked", () => {
    const autel = s.dungeons.get(165)!;
    const monsters = autel.monsterIds.map((id) => s.monsters.get(id)!);
    const room = dom(renderRoom(autel, monsters, undefined, s, ALL, everyIcon, undefined, (id) => id === 8040));
    const open = [...room.querySelectorAll('.mob[data-open="true"]')].map((e) => (e as HTMLElement).dataset.monster);
    expect(open).toEqual(["8040"]);
  });
});

describe("suggest button", () => {
  it("shows one « Suggestion » button at the bottom of the results, none on the monsters", async () => {
    const { renderMonster } = await import("../src/render/monster");
    const { DEFAULTS } = await import("../src/settings");
    const { monster } = await import("./fixtures");
    const m = monster({ id: 7, name: "Tofu" });
    expect(renderMonster(m, new Map(), undefined, DEFAULTS, () => null)).not.toContain("suggest");
    const s = { ...makeSnapshot(), vocabulary: VOCAB };
    const room = dom(renderRoom(null, [m], undefined, s, { ...ALL, suggest: true }, () => null, "Zone"));
    const buttons = room.querySelectorAll("button.suggest");
    expect(buttons).toHaveLength(1);
    expect(room.querySelector(".room")!.lastElementChild).toBe(buttons[0]);
    // the pencil of the menu's « Envoyer une suggestion »; one word, the sentence on hover (owner, 2026-11-28: it took
    // two lines in a narrow panel)
    expect(buttons[0].querySelector("svg.ic-edit")).not.toBeNull();
    expect(buttons[0].textContent).toBe("Suggestion");
    expect(plain(buttons[0].getAttribute("title"))).toBe("Une erreur, un oubli ? Envoyer une suggestion");
    // the settings' example has none
    expect(dom(renderRoom(null, [m], undefined, s, { ...ALL, suggest: false }, () => null, "Zone")).querySelector(".suggest")).toBeNull();
  });
});

describe("zone order", () => {
  it("lists the zone's own monsters, then archmonsters, wanted, special and event monsters, each labelled", async () => {
    const { monster } = await import("./fixtures");
    const s = makeSnapshot();
    const ms = [
      { ...monster({ id: 1, name: "Évent" }), kind: "event" as const },
      { ...monster({ id: 2, name: "Quêteux" }), kind: "special" as const },
      { ...monster({ id: 3, name: "Recherché" }), kind: "wanted" as const },
      { ...monster({ id: 4, name: "Archi" }), kind: "archmonster" as const },
      { ...monster({ id: 5, name: "Local" }), kind: "normal" as const },
    ];
    const room = dom(renderRoom(null, ms, undefined, s, ALL, noIcon, "Zone"));
    expect([...room.querySelectorAll(".mname")].map((e) => e.textContent)).toEqual(["Local", "Archi", "Recherché", "Quêteux", "Évent"]);
    expect([...room.querySelectorAll(".mkind")].map((e) => e.textContent)).toEqual(["Archimonstre", "Avis de recherche", "Spécial", "Événement"]);
    // stacked under the name, not on the same line
    expect(room.querySelectorAll(".mh > .mkind")).toHaveLength(0);
    expect([...room.querySelectorAll(".mtitle")].map((e) => [e.querySelector(".mname")?.textContent, e.querySelector(":scope > .mkind")?.textContent ?? null]))
      .toEqual([["Local", null], ["Archi", "Archimonstre"], ["Recherché", "Avis de recherche"], ["Quêteux", "Spécial"], ["Évent", "Événement"]]);
  });
});

describe("zone summary", () => {
  it("says nothing special, or names the zone's own monsters with danger badges", async () => {
    const { zoneSummary } = await import("../src/render/panel");
    const { monster, VOCAB } = await import("./fixtures");
    const s = { ...makeSnapshot(), vocabulary: VOCAB };
    const calm = { ...monster({ id: 1, name: "Bouftou" }), kind: "normal" as const };
    const mean = { ...monster({ id: 2, name: "Solfataré" }), kind: "normal" as const };
    const wanted = { ...monster({ id: 3, name: "Bandit" }), kind: "wanted" as const };
    s.monsterSummaries = new Map([
      [2, { tags: [{ id: "one_shot", param: "au CaC" }, { id: "flees" }] }],
      [3, { tags: [{ id: "one_shot", param: "toujours" }] }],
    ]);
    expect(zoneSummary([calm], s)).toBe("Rien de spécial dans cette sous-zone.");
    expect(plain(zoneSummary([calm, mean, wanted], s))).toBe("Dangers : Solfataré (one-shot au CaC).");
    // a yellow kind marked as a danger by `index` is listed and drawn red; the same kind unmarked is not (F22)
    const tags = [{ id: "phase", param: "à 50 %" }, { id: "phase", param: "à 20 %", danger: true as const }];
    s.monsterSummaries = new Map([[1, { tags }]]);
    expect(plain(zoneSummary([calm], s))).toBe("Dangers : Bouftou (change de phase à 20 %).");
    const inflicts = { category: "mechanic" as const, label: "Met en état", param: "what", icon: null };
    const states = { ...s, vocabulary: { tags: { ...VOCAB.tags, inflicts } } };
    states.monsterSummaries = new Map([[1, { tags: [{ id: "inflicts", param: "Pacifiste au CaC", danger: true as const }] }]]);
    expect(plain(zoneSummary([calm], states))).toBe("Dangers : Bouftou (Pacifiste au CaC).");
    const { renderTags } = await import("../src/render/monster");
    const { DEFAULTS } = await import("../src/settings");
    const html = renderTags(tags, VOCAB, DEFAULTS, () => null);
    expect([...html.matchAll(/class="tag (\w+)"/g)].map((m) => m[1])).toEqual(["danger", "mechanic"]);
  });
});

describe("a hovered group's summary", () => {
  it("never calls the group a sub-area", async () => {
    const { DEFAULTS } = await import("../src/settings");
    const { monster } = await import("./fixtures");
    const calm = { ...monster({ id: 1, name: "Volkorne" }), kind: "normal" as const };
    const html = (counts?: Map<number, number>) => renderRoom(null, [calm], undefined, makeSnapshot(), DEFAULTS, () => "", "Titre", () => false, undefined, counts);
    expect(html(new Map([[1, 2]]))).toContain("Rien de spécial à signaler.");
    expect(html(new Map([[1, 2]]))).not.toContain("sous-zone.");
    expect(html()).toContain("Rien de spécial dans cette sous-zone.");
  });
});

describe("special monsters", () => {
  it("are hidden from zone lists unless the option is on", async () => {
    const { monster } = await import("./fixtures");
    const s = makeSnapshot();
    const ms = [{ ...monster({ id: 1, name: "Local" }), kind: "normal" as const }, { ...monster({ id: 2, name: "Œuf de Pwâk" }), kind: "special" as const }];
    const names = (showSpecial: boolean) => [...dom(renderRoom(null, ms, undefined, s, { ...ALL, showSpecial }, noIcon, "Zone")).querySelectorAll(".mname")].map((e) => e.textContent);
    expect(names(false)).toEqual(["Local"]);
    expect(names(true)).toEqual(["Local", "Œuf de Pwâk"]);
    // the monster the player searched for stays visible, first, above « Sous-zone associée »
    const el = dom(renderRoom(null, ms, undefined, s, { ...ALL, showSpecial: false }, noIcon, "Zone", () => true, 2));
    expect([...el.querySelectorAll(".mname")].map((e) => e.textContent)).toEqual(["Œuf de Pwâk", "Local"]);
    expect(plain(el.querySelector(".room-sep")?.textContent)).toBe("Sous-zone associée");
  });
});

describe("archmonsters", () => {
  it("are hidden from zone lists unless the option is on", async () => {
    const { monster } = await import("./fixtures");
    const s = makeSnapshot();
    const ms = [{ ...monster({ id: 1, name: "Local" }), kind: "normal" as const }, { ...monster({ id: 2, name: "Archi" }), kind: "archmonster" as const }];
    const names = (showArch: boolean) => [...dom(renderRoom(null, ms, undefined, s, { ...ALL, showArch }, noIcon, "Zone")).querySelectorAll(".mname")].map((e) => e.textContent);
    expect(names(false)).toEqual(["Local"]);
    expect(names(true)).toEqual(["Local", "Archi"]);
  });
});

describe("wanted-poster monsters", () => {
  it("are hidden from zone lists unless the option is on", async () => {
    const { monster } = await import("./fixtures");
    const s = makeSnapshot();
    const ms = [{ ...monster({ id: 1, name: "Local" }), kind: "normal" as const }, { ...monster({ id: 2, name: "Bandit" }), kind: "wanted" as const }];
    const names = (showWanted: boolean) => [...dom(renderRoom(null, ms, undefined, s, { ...ALL, showWanted }, noIcon, "Zone")).querySelectorAll(".mname")].map((e) => e.textContent);
    expect(names(false)).toEqual(["Local"]);
    expect(names(true)).toEqual(["Local", "Bandit"]);
  });
});

describe("hover preview", () => {
  const bite = spell({ id: 77, name: "Morsure", rangeMin: 1, rangeMax: 1, categories: ["dmg_n"], effects: [{ text: "10 dommages Neutre", icon: 1, dispellable: false, target: "enemies", zone: null }] });
  const m = monster({ id: 1, name: "Bouftou", boss: true, spellIds: [77] });
  const spells = new Map([[77, bite]]);
  const summary = { tags: [{ id: "one_shot", param: "au CaC" }, { id: "phase", param: "à 50 %" }], detail: "Le garder loin." };

  it("shows the whole card, its spells too, as it reads unfolded (owner, 2026-11-26)", () => {
    const el = dom(renderPeek(m, spells, summary, ALL, everyIcon, VOCAB));
    expect(el.querySelector(".mob.peek.boss")).not.toBeNull();
    expect(el.querySelectorAll(".tag")).toHaveLength(2);
    expect(plain(el.querySelector(".detail")?.textContent)).toBe("Le garder loin.");
    expect(el.querySelector(".stats")).not.toBeNull();
    expect(el.querySelector('.spells .sp[data-spell="77"] .spn')?.textContent).toBe("Morsure");
  });

  it("marks an ordinary monster's card as a preview too, and lists every spell (it cannot be clicked)", () => {
    const many = Array.from({ length: 8 }, (_, i) => spell({ id: 200 + i, name: `Sort ${i}`, rangeMin: 1, rangeMax: 8 - i, categories: ["dmg_n"], effects: bite.effects }));
    const plain = monster({ id: 2, name: "Bouftou", spellIds: many.map((s) => s.id) });
    const el = dom(renderPeek(plain, new Map(many.map((s) => [s.id, s])), summary, ALL, everyIcon, VOCAB));
    expect(el.querySelector(".mob.peek:not(.boss)")).not.toBeNull();
    expect(el.querySelector<HTMLDetailsElement>("details.spmore")!.open).toBe(true);
  });

  it("follows the display settings, as the card does", () => {
    const el = dom(renderPeek(m, spells, summary, { ...ALL, tagsDanger: false, spells: false }, everyIcon, VOCAB));
    expect([...el.querySelectorAll(".tag")].map((t) => t.classList.contains("mechanic"))).toEqual([true]);
    expect(el.querySelector(".spells")).toBeNull();
  });
});

describe("boss summons", () => {
  it("are shown right under their boss, labelled, and fold with it", () => {
    const snap = makeSnapshot();
    snap.monsters.set(900, monster({ id: 900, name: "Disciple" }));
    const summary: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "draft", strategy: "", bossSummons: { "8037": [900] }, monsters: { "900": { tags: [], detail: "Ses glyphes comptent." } } };
    const d = snap.dungeons.get(165)!;
    const el = dom(renderRoom(d, d.monsterIds.map((id) => snap.monsters.get(id)!), summary, snap, ALL, noIcon, d.name, () => true));
    const ids = [...el.querySelectorAll<HTMLElement>(".mob")].map((m) => m.dataset.monster);
    expect(ids).toEqual(["8037", "900", "8040"]);
    expect(el.querySelector<HTMLElement>('.mob[data-monster="8037"]')!.dataset.summons).toBe("900");
    const summon = el.querySelector('.mob[data-monster="900"]')!;
    expect(summon.classList.contains("summon") && summon.classList.contains("boss")).toBe(true);
    expect(plain(summon.querySelector(".mkind")?.textContent)).toBe("Invocation");
    expect(summon.querySelector(".mkind")?.hasAttribute("title")).toBe(true);
    // the hover preview shows the card: no native tooltip over it then
    const peeking = dom(renderRoom(d, d.monsterIds.map((id) => snap.monsters.get(id)!), summary, snap, { ...ALL, hoverPeek: true }, noIcon, d.name, () => true));
    expect(peeking.querySelector('.mob[data-monster="900"] .mkind')?.hasAttribute("title")).toBe(false);
    expect(summon.querySelector(".detail")?.textContent).toBe("Ses glyphes comptent.");
  });

  it("a summon that is also one of the dungeon's monsters keeps its own card, not a second one under the boss", () => {
    // owner, 2026-11-30: a boss's summon already listed in the dungeon is not shown twice
    const snap = makeSnapshot();
    const summary: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "draft", strategy: "", bossSummons: { "8037": [8040] }, monsters: {} };
    const d = snap.dungeons.get(165)!;
    const el = dom(renderRoom(d, d.monsterIds.map((id) => snap.monsters.get(id)!), summary, snap, ALL, noIcon, d.name, () => true));
    expect([...el.querySelectorAll<HTMLElement>(".mob")].map((m) => m.dataset.monster)).toEqual(["8037", "8040"]);
    expect(el.querySelector('.mob[data-monster="8040"]')!.classList.contains("summon")).toBe(false);
  });
});

describe("a monster searched for (owner, 2026-11-22: « ogivol »)", () => {
  const ids = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(".mob")].map((m) => m.dataset.monster);
  const sep = (el: HTMLElement) => plain(el.querySelector(".room-sep")?.textContent);
  // the room's blocks in order: a monster's id, « sep » for the label, « head » for the zone's card
  const blocks = (el: HTMLElement) =>
    [...el.querySelectorAll(".room > .mob, .room > .room-sep, .room > .roomhead")].map((e) =>
      e.classList.contains("room-sep") ? "sep" : e.classList.contains("roomhead") ? "head" : (e as HTMLElement).dataset.monster,
    );
  const room = (pinned?: number, summary?: RoomSummary) => {
    const snap = makeSnapshot();
    snap.monsters.set(900, monster({ id: 900, name: "Disciple" }));
    const d = snap.dungeons.get(165)!;
    return dom(renderRoom(d, d.monsterIds.map((id) => snap.monsters.get(id)!), summary, snap, ALL, noIcon, d.name, () => true, pinned));
  };
  const summons: RoomSummary = { dungeonId: 165, dungeon: "Autel de la Déchireuse", status: "draft", strategy: "", bossSummons: { "8037": [900] }, monsters: {} };

  it("comes first, above the dungeon's own card (labelled « Donjon associé ») and the rest, itself not repeated", () => {
    // Fable's review, approved by the owner: the answer first; the zone's card, with how to get there, under it
    const el = room(8040);
    expect(blocks(el)).toEqual(["8040", "sep", "head", "8037"]);
    expect(sep(el)).toBe("Donjon associé");
    expect(plain(el.querySelector(".roomhead b")?.textContent)).toBe("Autel de la Déchireuse");
  });

  it("a boss searched for comes first with its summons under it, and none of them again below", () => {
    expect(blocks(room(8037, summons))).toEqual(["8037", "900", "sep", "head", "8040"]);
  });

  it("a boss's summon searched for comes first, and not again under its boss", () => {
    const el = room(900, summons);
    expect(blocks(el)).toEqual(["900", "sep", "head", "8037", "8040"]);
    expect(el.querySelector<HTMLElement>('.mob[data-monster="900"]')!.classList.contains("summon")).toBe(true);
  });

  it("nothing searched for: the zone's card on top, no label, the zone's own order", () => {
    const el = room(undefined);
    expect(blocks(el)).toEqual(["head", "8037", "8040"]);
  });

  it("alone in its zone: still first, its zone's card under it", () => {
    const s = makeSnapshot();
    const el = dom(renderRoom(null, [monster({ id: 1, name: "Seul" })], undefined, s, ALL, noIcon, "Zone", () => true, 1));
    expect(blocks(el)).toEqual(["1", "sep", "head"]);
    expect(sep(el)).toBe("Sous-zone associée");
  });
});

describe("written summaries as bullets", () => {
  it("splits sentences, not abbreviations", () => {
    expect(sentences("Tours impairs : +3 PO. Tsukuyomi gagne. 0 rés. poussée.")).toEqual(["Tours impairs : +3 PO.", "Tsukuyomi gagne.", "0 rés. poussée."]);
  });
  it("keeps a numbered step with its text: one line per step (Zuhul's story fights)", () => {
    expect(sentences("Joris à tes côtés : 1. Matrice Turquoise. 2. + Ouragan Émeraude, Typhon. 3. Geyser Ocre.")).toEqual(
      ["Joris à tes côtés : 1. Matrice Turquoise.", "2. + Ouragan Émeraude, Typhon.", "3. Geyser Ocre."]);
  });
  it("still cuts after a sentence that ends in a number", () => {
    expect(sentences("Il passe en phase 2. À 0 PV, il se soigne.")).toEqual(["Il passe en phase 2.", "À 0 PV, il se soigne."]);
    expect(sentences("Elle l'attire de 4. Si elle subit des dommages, elle fuit.")).toEqual(
      ["Elle l'attire de 4.", "Si elle subit des dommages, elle fuit."]);
  });
  it("keeps one sentence as a line and lists several", () => {
    expect(prose("Le garder loin.", "detail")).toBe('<div class="detail">Le garder loin.</div>');
    const el = document.createElement("div");
    el.innerHTML = prose("Le garder loin. Puis le taper.", "detail");
    expect([...el.querySelectorAll("ul.detail li")].map((li) => li.textContent)).toEqual(["Le garder loin.", "Puis le taper."]);
  });
  it("writes French ordinals with a raised suffix (« 1er », « 2e »), after escaping", () => {
    const el = document.createElement("div");
    el.innerHTML = prose("Au 1er tour, puis au 2e et au 13e <b>", "detail");
    expect([...el.querySelectorAll("sup")].map((s) => s.textContent)).toEqual(["er", "e", "e"]);
    expect(el.textContent).toBe("Au 1er tour, puis au 2e et au 13e <b>");
    // not inside a number or a word, and never in English
    expect(prose("2 PM, 3 PA, 1e5, F2e", "detail")).not.toContain("<sup>");
    const room = document.createElement("div");
    room.innerHTML = renderTags([{ id: "one_shot", param: "au 3e tour" }], VOCAB, ALL, () => null);
    expect(room.querySelector(".tag sup")?.textContent).toBe("e");
  });
});

describe("many badges (owner, 2026-11-24)", () => {
  it("shows every badge, however many, with no « +N »", () => {
    const many = [{ id: "one_shot", param: "x" }, ...Array.from({ length: 9 }, (_, i) => ({ id: "phase", param: `à ${90 - i * 10} % PV` }))];
    const room = document.createElement("div");
    room.innerHTML = renderTags(many, VOCAB, ALL, () => null);
    expect(room.querySelectorAll(".tag")).toHaveLength(10);
    expect(room.querySelector(".folded, .tag.more, .tagpop")).toBeNull();
  });
});

describe("a zone's watch list", () => {
  it("lists each dangerous monster as a bullet", () => {
    const s = { ...makeSnapshot(), vocabulary: VOCAB };
    const mean = { ...monster({ id: 2, name: "Solfataré" }), kind: "normal" as const };
    s.monsterSummaries = new Map([[2, { tags: [{ id: "one_shot", param: "au CaC" }] }]]);
    const el = document.createElement("div");
    el.innerHTML = renderRoom(null, [mean], undefined, s, ALL, () => null, "Zone");
    expect([...el.querySelectorAll(".strat li")].map((li) => plain(li.textContent))).toEqual(["Solfataré (one-shot au CaC)"]);
  });
});

describe("a zone's watch list, grouped", () => {
  const s = { ...makeSnapshot(), vocabulary: VOCAB };
  const mob = (id: number, name: string) => ({ ...monster({ id, name }), kind: "normal" as const });
  const items = (list: ReturnType<typeof mob>[]) => {
    const el = document.createElement("div");
    el.innerHTML = renderRoom(null, list, undefined, s, ALL, () => null, "Zone");
    return [...el.querySelectorAll(".strat li")].map((li) => plain(li.textContent));
  };
  it("merges monsters with the same badges, and says « every monster » when all share them", () => {
    s.monsterSummaries = new Map([
      [1, { tags: [{ id: "one_shot", param: "au CaC" }] }],
      [2, { tags: [{ id: "one_shot", param: "au CaC" }] }],
      [3, { tags: [{ id: "one_shot", param: "toujours" }] }],
    ]);
    expect(items([mob(1, "Piou Jaune"), mob(2, "Piou Rose"), mob(3, "Bwork")])).toEqual(["Piou Jaune, Piou Rose (one-shot au CaC)", "Bwork (one-shot toujours)"]);
    expect(items([mob(1, "Piou Jaune"), mob(2, "Piou Rose")])).toEqual(["Tous les monstres (one-shot au CaC)"]);
  });
});

describe("mechanic sheets", () => {
  const lunar = { title: "Cycle lunaire", gist: "Une phase par tour.", points: ["Pleine lune : renvoie 200 dommages.", "Ne pas tuer en Pleine lune."], guide: "https://www.dofuspourlesnoobs.com/sanctuaire-de-torkelonia.html" };
  const room = (summary: RoomSummary, show = ALL, d = true) => {
    const s = { ...makeSnapshot(), vocabulary: VOCAB, mechanics: new Map([["lunar-cycle", lunar]]) };
    const el = document.createElement("div");
    el.innerHTML = d ? renderRoom(s.dungeons.get(165) ?? null, [], summary, s, show, () => null) : renderRoom(null, [], summary, s, show, () => null, "Zone");
    return el;
  };
  const base: RoomSummary = { dungeonId: 165, dungeon: "x", status: "draft", strategy: "x", monsters: {} };

  it("shows a chip per known mechanic in the room header, skipping unknown ids", () => {
    const chips = room({ ...base, mechanics: ["lunar-cycle", "nope"] }).querySelectorAll(".roomhead .mech");
    expect([...chips].map((c) => [c.getAttribute("data-mechanic"), c.textContent])).toEqual([["lunar-cycle", "Cycle lunaire"]]);
  });

  it("shows no chip when the room summary is turned off", () => {
    expect(room({ ...base, mechanics: ["lunar-cycle"] }, { ...ALL, roomSummary: false }).querySelector(".mech")).toBeNull();
  });

  it("shows a monster's own sheet as a chip on its open card, not in the room header", () => {
    const s = { ...makeSnapshot(), vocabulary: VOCAB, mechanics: new Map([["lunar-cycle", lunar]]) };
    const boss = monster({ id: 8037, name: "Déchireuse", boss: true });
    const summary = { ...base, monsters: { "8037": { tags: [], mechanics: ["lunar-cycle", "nope"] } } };
    const el = document.createElement("div");
    el.innerHTML = renderRoom(s.dungeons.get(165) ?? null, [boss], summary, s, ALL, () => null);
    expect(el.querySelector(".roomhead .mech")).toBeNull();
    const chips = el.querySelectorAll('.mob[data-monster="8037"] .mech');
    expect([...chips].map((c) => c.getAttribute("data-mechanic"))).toEqual(["lunar-cycle"]);
  });

  it("lists every point of a sheet; only a pinned sheet links to its guide", () => {
    const el = document.createElement("div");
    el.innerHTML = renderMechanicSheet({ ...lunar, guide: "javascript:alert(1)" });
    expect(el.querySelector("b")?.textContent).toBe("Cycle lunaire");
    expect([...el.querySelectorAll("li")].map((li) => plain(li.textContent))).toEqual(lunar.points);
    expect(el.querySelector("a")).toBeNull();
    el.innerHTML = renderMechanicSheet(lunar);
    expect(el.querySelector("a")).toBeNull();
    // a pinned sheet (opened by a click) can be reached: it links to its guide section
    el.innerHTML = renderMechanicSheet(lunar, { link: true });
    expect(el.querySelector("a.guide")?.getAttribute("href")).toBe(lunar.guide);
    el.innerHTML = renderMechanicSheet({ ...lunar, guide: "javascript:alert(1)" }, { link: true });
    expect(el.querySelector("a")).toBeNull();
    // the term before the colon stands out, to scan the points
    el.innerHTML = renderMechanicSheet(lunar);
    expect(el.querySelector("li b")?.textContent).toBe("Pleine lune");
  });

  it("keeps a zone's generated watch list when its summary has mechanics but no written strategy", () => {
    const s = { ...makeSnapshot(), vocabulary: VOCAB, mechanics: new Map([["lunar-cycle", lunar]]) };
    const mean = { ...monster({ id: 2, name: "Solfataré" }), kind: "normal" as const };
    s.monsterSummaries = new Map([[2, { tags: [{ id: "one_shot", param: "au CaC" }] }]]);
    const zone: RoomSummary = { zone: "Zone", dungeonId: 165, dungeon: "x", status: "draft", mechanics: ["lunar-cycle"], monsters: {} };
    const el = document.createElement("div");
    el.innerHTML = renderRoom(null, [mean], zone, s, ALL, () => null, "Zone");
    expect([...el.querySelectorAll(".strat li")].map((li) => plain(li.textContent))).toEqual(["Solfataré (one-shot au CaC)"]);
    expect(el.querySelector(".mech")).not.toBeNull();
  });
});

describe("a sub-area with no monsters (owner, 2026-11-20)", () => {
  it("says so under its name, with no list", () => {
    const html = renderRoom(null, [], undefined, makeSnapshot(), ALL, noIcon, "Village des Éleveurs", undefined, undefined, undefined, "", true);
    const room = dom(html);
    expect(plain(room.querySelector(".dj")!.textContent!)).toBe("Village des Éleveurs");
    expect(plain(room.textContent!)).toContain("Aucun monstre dans cette sous-zone.");
    expect(room.querySelectorAll(".mob")).toHaveLength(0);
  });
});

// owner, 2026-12-08: « Se rend invisible · dans sa Brume, dès son 4e tour » broke into three columns: the badge is a
// flexbox, and the raised « e » of the ordinal split its text into three flex items. The text is one item.
describe("a badge with an ordinal", () => {
  it("keeps its text in one piece", () => {
    const html = renderTags([{ id: "kill_first", param: "dès son 4e tour" }], VOCAB, ALL, noIcon);
    const tag = dom(html).querySelector(".tag")!;
    const pieces = [...tag.childNodes].filter((n) => n.nodeType === 3 ? n.textContent!.trim() : !(n as Element).matches(".sr-only, img, .dot"));
    expect(pieces).toHaveLength(1);
    expect(plain(pieces[0].textContent)).toContain("dès son 4e tour");
  });
});

describe("the card at one level (owner, 2026-12-12)", () => {
  const s = makeSnapshot();
  const norm = (el: Element | null) => (el?.textContent ?? "").replace(/[  ]/g, " ");
  const g = (level: number, hp: number, init: number, n: number) => ({ level, hp, init, ap: 7, mp: 3, res: { n, e: 0, f: 0, w: 0, a: 0 } });
  const abra = monster({
    id: 47, name: "Abraknyde", levelMin: 38, levelMax: 50, hpMin: 440, hpMax: 690, initMin: 600, initMax: 840,
    grades: [g(38, 440, 600, 4), g(41, 500, 660, 8), g(44, 560, 720, 12), g(47, 630, 780, 16), g(50, 690, 840, 20)],
  });
  const scale = {
    level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
    ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
  };
  const card = (m: typeof abra, at?: CardLevel, songe = false) =>
    dom(renderMonster(m, s.spells, { tags: [] }, ALL, everyIcon, true, VOCAB, undefined, undefined, undefined, undefined, undefined, at, songe));

  it("shows the lowest grade by default, one value each (owner, 2026-12-15)", () => {
    const c = card(abra);
    expect(norm(c.querySelector(".stats"))).toContain("440");
    expect(norm(c.querySelector(".stats"))).toContain("600");
    expect(norm(c.querySelector(".stats"))).not.toContain("–");
    expect(chosen(c)).toEqual({ value: "0", label: "38" });
    expect(chipLabels(c)).toEqual(["38", "41", "44", "47", "50"]);
    expect(norm(c.querySelector(".resrow"))).toContain("4 %");
  });

  it("shows the grade picked", () => {
    const c = card(abra, { kind: "grade", index: 2 });
    expect(norm(c.querySelector(".stats"))).toContain("560");
    expect(norm(c.querySelector(".stats"))).toContain("720");
    expect(chosen(c)).toEqual({ value: "2", label: "44" });
    expect(norm(c.querySelector(".resrow"))).toContain("12 %");
  });

  it("has no slider for a monster with one grade, or none, and keeps today's ranges without grades", () => {
    expect(card({ ...abra, grades: [g(50, 690, 840, 20)] }).querySelector(".lvlchips")).toBeNull();
    // identical grades: nothing changes from one to the other, so no choice (2,175 monsters)
    const twins = card({ ...abra, grades: [g(50, 690, 840, 20), g(50, 690, 840, 20)] });
    expect(twins.querySelector(".lvlchips")).toBeNull();
    expect(norm(twins.querySelector(".stats"))).toContain("Niv. 50");
    const none = card({ ...abra, grades: undefined });
    expect(none.querySelector(".lvlchips")).toBeNull();
    expect(norm(none.querySelector(".stats"))).toContain("440 – 690");
  });

  it("shows a Songes level in its field, and the ranges when none was read", () => {
    const c = card({ ...abra, scale }, { kind: "songe", level: 60 }, true);
    const field = c.querySelector(".songelvl input") as HTMLInputElement;
    expect(field.value).toBe("60");
    expect(norm(c.querySelector(".songelvl"))).toContain("Niv.");
    expect(norm(c.querySelector(".stats"))).toContain("3 580");
    const unread = card({ ...abra, scale }, { kind: "songe", level: null }, true);
    expect((unread.querySelector(".songelvl input") as HTMLInputElement).value).toBe("");
    expect(norm(unread.querySelector(".stats"))).toContain("440 – 690");
  });

  it("shows the level read, its field off, and the ranges for a monster the game does not scale", () => {
    const c = card(abra, { kind: "songe", level: 60 }, true);
    const field = c.querySelector(".songelvl input") as HTMLInputElement;
    expect(field.value).toBe("60");
    expect(field.disabled).toBe(true);
    expect(norm(c.querySelector(".stats"))).toContain("440 – 690");
  });

  it("draws no grade chips, level, life nor initiative on an Aventure card in an open sub-area", () => {
    const m = { ...abra, adventure: { levelMin: 10, levelMax: 12, hpMin: 40, hpMax: 46, initMin: 100, initMax: 109, ap: 6, mp: 2, res: abra.res, spellIds: [], grades: [g(10, 40, 100, 1), g(12, 46, 109, 2)] } };
    const room = dom(renderRoom(null, [m], undefined, s, ALL, everyIcon, "Zone"));
    expect(chipLabels(room)).toEqual([]);
    expect(norm(room.querySelector(".stats"))).not.toContain("40");
    expect(norm(room.querySelector(".stats"))).not.toContain("Niv.");
  });

  it("draws the stats on their own, to be replaced in place", () => {
    const html = renderStats(abra, { kind: "grade", index: 1 }, false, everyIcon, ALL);
    const el = dom(html).firstElementChild!;
    expect(el.classList.contains("lvlstats")).toBe(true);
    expect(el.getAttribute("data-monster")).toBe("47");
    expect(norm(el)).toContain("500");
  });
});

describe("a card's stats redrawn in place", () => {
  const g = (level: number, hp: number) => ({ level, hp, init: hp, ap: 7, mp: 3, res: { n: level, e: 0, f: 0, w: 0, a: 0 } });
  const m = monster({ id: 47, name: "Abraknyde", grades: [g(38, 440), g(44, 560), g(50, 690)] });

  it("keeps the very control the player is moving, and updates the rest", () => {
    const host = dom(renderStats(m, undefined, false, everyIcon, ALL));
    document.body.append(host);
    const node = host.querySelector<HTMLElement>(".lvlstats")!;
    const radio = node.querySelector(".lvlchips input") as HTMLInputElement;
    patchStats(node, renderStats(m, { kind: "grade", index: 1 }, false, everyIcon, ALL));
    expect(host.querySelector(".lvlchips input")).toBe(radio);
    expect(chosen(host)?.value).toBe("1");
    expect(host.querySelector(".stats")!.textContent).toContain("560");
    expect(chosen(host)?.label).toBe("44");
    expect(host.querySelector(".resrow")!.textContent).toContain("44 %");
    host.remove();
  });
});

describe("grades at one level, and the Songes field kept true (review, 2026-12-12)", () => {
  const s = makeSnapshot();
  const norm = (el: Element | null) => (el?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ");
  const g = (level: number, hp: number) => ({ level, hp, init: hp, ap: 10, mp: 5, res: { n: 70, e: 0, f: 0, w: 0, a: 0 } });
  const gelee = monster({ id: 58, name: "Gelée Royale Bleuet", levelMin: 60, levelMax: 60, grades: [g(60, 1400), g(60, 1500), g(60, 1700), g(60, 1800), g(60, 2000)] });
  const scale = {
    level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
    ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
  };

  it("moves through grades that share a level, and says which grade it shows", () => {
    const first = dom(renderStats(gelee, undefined, false, everyIcon, ALL));
    expect(chosen(first)).toEqual({ value: "0", label: "1" });
    expect(norm(first.querySelector(".stats"))).toContain("1 400");
    const second = dom(renderStats(gelee, { kind: "grade", index: 1 }, false, everyIcon, ALL));
    expect(chosen(second)).toEqual({ value: "1", label: "2" });
    expect(norm(second.querySelector(".stats"))).toContain("1 500");
    expect(norm(second.querySelector(".stats"))).toContain("Niv. 60");
    expect(norm(second.querySelector(".lvlrow"))).toContain("grade");
  });

  it("in a Songe, writes the grade's level beside an empty field when a grade is shown", () => {
    const abra = { ...gelee, scale };
    const grade = dom(renderStats(abra, { kind: "grade", index: 1 }, true, everyIcon, ALL));
    expect((grade.querySelector(".songelvl input") as HTMLInputElement).value).toBe("");
    expect(norm(grade.querySelector(".lvlnow"))).toContain("Niv. 60");
    const songe = dom(renderStats(abra, { kind: "songe", level: 80 }, true, everyIcon, ALL));
    expect((songe.querySelector(".songelvl input") as HTMLInputElement).value).toBe("80");
    expect(norm(songe.querySelector(".lvlnow"))).toBe("");
  });

  it("keeps the Songes field but empties it when the slider takes a grade", () => {
    const abra = { ...gelee, scale };
    const host = dom(renderStats(abra, { kind: "songe", level: 80 }, true, everyIcon, ALL));
    document.body.append(host);
    const node = host.querySelector<HTMLElement>(".lvlstats")!;
    const field = node.querySelector(".songelvl input") as HTMLInputElement;
    patchStats(node, renderStats(abra, { kind: "grade", index: 1 }, true, everyIcon, ALL));
    expect(host.querySelector(".songelvl input")).toBe(field);
    expect(field.value).toBe("");
    expect(norm(host.querySelector(".lvlnow"))).toContain("Niv. 60");
    host.remove();
  });
});

describe("the hover preview at one level", () => {
  const s = makeSnapshot();
  const norm = (el: Element | null) => (el?.textContent ?? "").replace(/[  ]/g, " ");
  const g = (level: number, hp: number) => ({ level, hp, init: hp, ap: 7, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
  const scale = {
    level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
    ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
  };
  const abra = monster({ id: 47, name: "Abraknyde", grades: [g(38, 440), g(44, 560), g(50, 690)], scale });

  it("writes the level, with no control the pointer could never reach", () => {
    const peek = dom(renderPeek(abra, s.spells, { tags: [] }, ALL, everyIcon, VOCAB, { kind: "grade", index: 1 }));
    expect(peek.querySelector("input")).toBeNull();
    expect(norm(peek.querySelector(".stats"))).toContain("Niv. 44");
    expect(norm(peek.querySelector(".stats"))).toContain("560");
    const songe = dom(renderPeek(abra, s.spells, { tags: [] }, ALL, everyIcon, VOCAB, { kind: "songe", level: 60 }, true));
    expect(songe.querySelector("input")).toBeNull();
    expect(norm(songe.querySelector(".stats"))).toContain("Niv. 60");
    expect(norm(songe.querySelector(".stats"))).toContain("3 580");
  });
});

describe("the spells at the grade shown (owner, 2026-12-12)", () => {
  const base = makeSnapshot();
  const sp = (id: number, name: string) => spell({ id, name, ap: 3, rangeMin: 1, rangeMax: 4, categories: ["dmg_f"], effects: [{ text: name, icon: 7, dispellable: false }] });
  const spells = new Map([[10197, sp(10197, "Bâton de feu 5")], [1010197, sp(1010197, "Bâton de feu 1")]]);
  const g = (level: number, ids: number[]) => ({ level, hp: level * 6, init: 400, ap: 6, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 }, spellIds: ids });
  const mage = monster({ id: 53, name: "Bwork Mage", spellIds: [10197], grades: [g(42, [1010197]), g(50, [10197])] });
  const ids = (el: Element) => [...el.querySelectorAll(".sp")].map((b) => b.getAttribute("data-spell"));

  it("lists the spells of the grade the slider is on, its own list by default", () => {
    const lowest = dom(renderMonster(mage, spells, { tags: [] }, ALL, everyIcon, true, VOCAB));
    expect(ids(lowest)).toEqual(["1010197"]);
    const top = dom(renderMonster(mage, spells, { tags: [] }, ALL, everyIcon, true, VOCAB, undefined, undefined, undefined, undefined, undefined, { kind: "grade", index: 1 }));
    expect(ids(top)).toEqual(["10197"]);
  });

  it("draws the spells on their own, to be replaced when the grade changes", () => {
    const html = renderSpells(mage, { kind: "grade", index: 0 }, spells, ALL, everyIcon);
    const el = dom(html).firstElementChild!;
    expect(el.classList.contains("spellbox")).toBe(true);
    expect(el.getAttribute("data-monster")).toBe("53");
    expect(ids(el)).toEqual(["1010197"]);
    void base;
  });
});

describe("a spell's sheet at the card's level (owner, 2026-12-12)", () => {
  const combat = { str: 200, int: 150, cha: 0, agi: 300, power: 20, fixed: 3, heal: 10, crit: 7, flat: { n: 0, e: 0, f: 5, w: 0, a: 0 } };
  const at = { combat: { combat, level: 50, flatMult: 1, finalMult: 1 }, computed: true };
  const fiery = spell({
    id: 30921, name: "Hémorasoir", ap: 3, rangeMin: 1, rangeMax: 4, categories: ["dmg_f"],
    effects: [{ text: "46 à 54 dommages Feu", icon: 7, dispellable: false, n: [46, 54], k: "d", el: "f", crit: { n: [56, 64] } }],
    critEffects: [{ text: "10 dommages Air", icon: 13, dispellable: false, n: [10, 10], k: "d", el: "a" }],
  });
  const rows = (el: Element) => [...el.querySelectorAll(".eff")].map((r) => (r.textContent ?? "").replace(/[  ]/g, " "));

  it("shows the numbers at the card's level, no tooltip, the critical-only lines after", () => {
    const sheet = dom(renderSpellSheet(fiery, everyIcon, at));
    expect(rows(sheet)[0]).toContain("132 à 153 dommages Feu");
    // the critical numbers after the game's critical icon, not a word (owner, 2026-12-12)
    const crit = sheet.querySelector(".eff .crit")!;
    expect(crit.querySelector("img")?.getAttribute("src")).toBe("icons/spell/critical.webp");
    expect((crit.textContent ?? "").replace(/[\u00a0\u202f]/g, " ").trim()).toBe("166 à 187");
    expect(rows(sheet)[0]).not.toContain("critique");
    // no tooltip with the base numbers (owner, 2026-12-12): the setting off shows them
    expect(sheet.querySelector(".eff > span[title]")).toBeNull();
    expect(rows(sheet)[1]).toContain(`${10 + Math.floor(10 * 320 / 100) + 3 + 7} dommages Air`);
    expect(rows(sheet)[1]).not.toContain("(critique)");
    expect(sheet.querySelectorAll(".eff")[1].querySelector(".critonly img")?.getAttribute("src")).toBe("icons/spell/critical.webp");
  });

  it("is today's sheet with the setting off, or opened from no card", () => {
    for (const sheet of [dom(renderSpellSheet(fiery, everyIcon, { ...at, computed: false })), dom(renderSpellSheet(fiery, everyIcon))]) {
      expect(rows(sheet)).toHaveLength(1);
      expect(rows(sheet)[0]).toContain("46 à 54 dommages Feu");
      expect(rows(sheet)[0]).not.toContain("critique");
      expect(sheet.querySelector(".eff span[title]")).toBeNull();
    }
  });
});

describe("critical-only lines and what they cast (review, 2026-12-12)", () => {
  it("draws the lines a critical-only line casts under it", () => {
    const combat = { str: 0, int: 0, cha: 0, agi: 0, power: 0, fixed: 0, heal: 0, crit: 0, flat: { n: 0, e: 0, f: 0, w: 0, a: 0 } };
    const glyph = spell({
      id: 1, name: "Blyphe", effects: [{ text: "10 dommages Feu", icon: 7, dispellable: false, n: [10, 10], k: "d", el: "f" }],
      critEffects: [{ text: "Pose un glyphe (4 tours)", icon: 44, dispellable: false, then: [{ text: "20 dommages Feu", icon: 7, dispellable: false }] }],
    });
    const sheet = dom(renderSpellSheet(glyph, everyIcon, { combat: { combat, level: 50, flatMult: 1, finalMult: 1 }, computed: true }));
    const texts = [...sheet.querySelectorAll(".eff")].map((r) => r.textContent ?? "");
    expect(texts.some((t) => t.includes("20 dommages Feu"))).toBe(true);
    expect(sheet.querySelector(".eff.sub")).not.toBeNull();
  });
});

describe("the Songes field beside the grades (Fable's review, 2026-12-12)", () => {
  const s0 = makeSnapshot();
  void s0;
  const g = (level: number, hp: number) => ({ level, hp, init: hp, ap: 7, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
  const scale = {
    level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
    ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
  };
  const m = monster({ id: 3, name: "Mominotor", grades: [g(108, 4000), g(120, 4800)], scale });

  it("puts the field first, lit when it speaks, marked when nothing was read, the grades after", () => {
    const read = dom(renderStats(m, { kind: "songe", level: 812 }, true, everyIcon, ALL));
    const row = read.querySelector(".lvlrow")!;
    expect(row.firstElementChild?.classList.contains("songelvl")).toBe(true);
    expect(read.querySelector(".songelvl")!.classList.contains("on")).toBe(true);
    expect(chosen(read)).toBeNull();
    expect(row.classList.contains("in-songe")).toBe(true);
    const unread = dom(renderStats(m, { kind: "songe", level: null }, true, everyIcon, ALL));
    expect(unread.querySelector(".songelvl")!.classList.contains("unread")).toBe(true);
    expect(unread.querySelector<HTMLInputElement>(".songelvl input")!.placeholder).toBe("?");
    const grade = dom(renderStats(m, { kind: "grade", index: 0 }, true, everyIcon, ALL));
    expect(grade.querySelector(".songelvl")!.classList.contains("on")).toBe(false);
    expect(chosen(grade)?.label).toBe("108");
  });

  it("lights the chip and unlights the field in place when a grade is picked", () => {
    const host = dom(renderStats(m, { kind: "songe", level: 812 }, true, everyIcon, ALL));
    document.body.append(host);
    const node = host.querySelector<HTMLElement>(".lvlstats")!;
    patchStats(node, renderStats(m, { kind: "grade", index: 1 }, true, everyIcon, ALL));
    expect(host.querySelector(".songelvl")!.classList.contains("on")).toBe(false);
    expect(chosen(host)?.label).toBe("120");
    expect(host.querySelector<HTMLInputElement>(".songelvl input")!.value).toBe("");
    host.remove();
  });
});

describe("the critical icon falls back to words without icons", () => {
  it("writes « critique » when the icons are off", () => {
    const combat = { str: 0, int: 0, cha: 0, agi: 0, power: 0, fixed: 0, heal: 0, crit: 0, flat: { n: 0, e: 0, f: 0, w: 0, a: 0 } };
    const sp = spell({ id: 2, name: "x", effects: [{ text: "10 dommages Feu", icon: 7, dispellable: false, n: [10, 10], k: "d", el: "f", crit: { n: [12, 12] } }],
      critEffects: [{ text: "Affaibli (1 tour)", icon: 1, dispellable: false }] });
    const sheet = dom(renderSpellSheet(sp, noIcon, { combat: { combat, level: 1, flatMult: 1, finalMult: 1 }, computed: true }));
    const texts = [...sheet.querySelectorAll(".eff")].map((r) => (r.textContent ?? "").replace(/[\u00a0\u202f]/g, " "));
    expect(texts[0]).toContain("10 dommages Feu · critique 12");
    expect(texts[1]).toContain("Affaibli (1 tour) (critique)");
  });
});

describe("the stats sheet (F18, owner 2026-12-17)", () => {
  const table = JSON.parse(readFileSync("../data/snapshot/characteristics.json", "utf8")) as Characteristics;
  const norm = (el: Element | null) => (el?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ").trim();
  const flat = { n: 0, e: 0, f: 0, w: 0, a: 0 };
  const g = (level: number, hp: number, more: Record<number, number>) => ({
    level, hp, init: hp, ap: 7, mp: 3, res: { n: 10, e: 0, f: 0, w: 0, a: 0 },
    combat: { str: level * 2, int: 0, cha: 0, agi: 0, power: 0, fixed: 0, heal: 0, crit: 0, flat }, more,
  });
  const scale = {
    level: 30, hp: 280, initBonus: 0, ap: 5, mp: 4, res: { n: 5, e: 0, f: 0, w: 0, a: 0 },
    ratios: { hp: 1.1, str: 1.50679, int: 1.50679, cha: 1.50679, agi: 1.50679, wis: 1.130093, power: 0.012557 },
    more: { 27: 5 },
  };
  const bwork = monster({ id: 7222, name: "Bwork", grades: [g(10, 100, { 27: 51, 79: 70 }), g(20, 200, { 27: 60, 79: 80 })] });
  const sheet = (at?: CardLevel, songe = false, controls = true, icon = everyIcon, m = bwork) => dom(renderStatSheet(m, table, at, songe, icon, controls));
  const ids = (el: Element) => [...el.querySelectorAll(".srow")].map((r) => Number(r.getAttribute("data-id")));
  const value = (el: Element, id: number) => norm(el.querySelector(`.srow[data-id="${id}"] .sv`));
  const row = (el: Element, id: number) => el.querySelector(`.srow[data-id="${id}"]`)!;

  it("lists the HP, then every characteristic of the game's table, in its groups and its order", () => {
    const el = sheet();
    expect(ids(el)).toEqual([0, ...table.groups.flatMap((gr) => gr.rows.map((r) => r.id))]);
    expect([...el.querySelectorAll(".sgroup > h4")].map(norm)).toEqual(table.groups.map((gr) => gr.name.fr));
    expect(el.querySelector(".pop.statsheet")?.getAttribute("data-monster")).toBe("7222");
    expect(norm(el.querySelector(".pname"))).toBe("Bwork");
    expect(norm(el.querySelector(".prange"))).toBe("Caractéristiques");
    expect(STATS_WIDTH).toBe(320);
  });

  it("keeps the zeros, dimmed, and the others plain", () => {
    const el = sheet();
    expect(row(el, 50).classList.contains("zero")).toBe(true);
    expect(value(el, 50)).toBe("0");
    expect(row(el, 27).classList.contains("zero")).toBe(false);
    expect(row(el, 0).classList.contains("zero")).toBe(false);
  });

  it("shows the grade's raw values, following the grade chosen", () => {
    const first = sheet();
    expect(value(first, 0)).toBe("100");
    expect(value(first, 27)).toBe("51");
    expect(value(first, 10)).toBe("20");
    const second = sheet({ kind: "grade", index: 1 });
    expect(value(second, 0)).toBe("200");
    expect(value(second, 27)).toBe("60");
    expect(value(second, 79)).toBe("80");
    expect(value(second, 10)).toBe("40");
    expect(value(second, 37)).toBe("10");
    expect(second.querySelector<HTMLInputElement>(".lvlchips input:checked")?.value).toBe("1");
  });

  it("says its labels in English with the English client's names", () => {
    setLang("en");
    try {
      const el = sheet();
      expect(norm(row(el, 79).querySelector(".sn"))).toBe("Lock");
      expect(norm(el.querySelector(".prange"))).toBe("Characteristics");
      expect(norm(el.querySelector(".sgroup > h4"))).toBe("Primary characteristics");
    } finally {
      setLang("fr");
    }
    expect(norm(row(sheet(), 79).querySelector(".sn"))).toBe("Tacle");
  });

  it("writes the level instead of its controls in the hover preview", () => {
    const el = sheet({ kind: "grade", index: 1 }, false, false);
    expect(el.querySelector("input")).toBeNull();
    expect(norm(el.querySelector(".stats"))).toContain("Niv. 20");
  });

  it("in a Songe, has the level field, marks « ≈ » the values within 1 with their note, and no « * » (owner, 2026-12-17)", () => {
    const m = { ...bwork, scale: { ...scale, more: { 27: 5, 19: 2 } } };
    const el = sheet({ kind: "songe", level: 60 }, true, true, everyIcon, m);
    expect(el.querySelector<HTMLInputElement>(".songelvl input")?.value).toBe("60");
    expect(row(el, 19).classList.contains("ref")).toBe(true);
    expect(value(el, 19)).toBe("2");
    // Esquive PA above the reference level: floor(7.7 + q × 5), q = 60^1.26 / (7 + 30^1.26) = 2.1845
    expect(row(el, 27).classList.contains("approx")).toBe(true);
    expect(row(el, 27).classList.contains("ref")).toBe(false);
    expect(value(el, 27)).toBe("≈ 18");
    expect(row(el, 0).classList.contains("ref") || row(el, 0).classList.contains("approx")).toBe(false);
    expect(value(el, 0)).not.toMatch(/[*≈]/);
    const notes = el.querySelector(".srefnote")!.innerHTML.split("<br>").map(plain);
    expect(notes).toEqual(["≈ calculé comme le jeu, à 1 près : le jeu arrondit en deux temps"]);
    // at or below the reference level, the reference grade as it is: nothing « ≈ »
    const at = sheet({ kind: "songe", level: 50 }, true, true, everyIcon, { ...m, scale: { ...m.scale, level: 60 } });
    expect(value(at, 27)).toBe("5");
    expect(at.querySelector(".srefnote")).toBeNull();
    expect(sheet({ kind: "grade", index: 0 }, true, true, everyIcon, m).querySelector(".srefnote")).toBeNull();
  });

  it("shows the game's Esquive PA: the bonus plus a tenth of Sagesse (owner, 2026-12-17: the Tofu Royal's 42)", () => {
    const tofu = monster({ id: 382, name: "Tofu Royal" });
    unpackGrades(tofu, JSON.parse(readFileSync("../data/snapshot/grades.json", "utf8"))["382"]);
    const el = sheet({ kind: "grade", index: 0 }, false, true, everyIcon, tofu);
    expect(value(el, 27)).toBe("42"); // -18 + 600 / 10
    expect(value(el, 79)).toBe("70"); // 0 + 700 / 10
  });

  it("shows « min – max » when no level is sure", () => {
    const el = sheet({ kind: "songe", level: null }, true, true, everyIcon, { ...bwork, scale });
    expect(value(el, 27)).toBe("51 – 60");
    expect(value(el, 0)).toBe("100 – 200");
    expect(el.querySelector(".srefnote")).toBeNull();
  });

  it("draws the game's icon, and the label alone when it is missing", () => {
    const el = sheet();
    expect(row(el, 27).querySelector("img")?.getAttribute("src")).toBe("icons/characteristics/tx_dodgeAP.webp");
    const bare = sheet(undefined, false, true, noIcon);
    expect(bare.querySelector(".srow img")).toBeNull();
    expect(norm(row(bare, 27).querySelector(".sn"))).toBe("Esquive PA");
    expect(value(bare, 27)).toBe("51");
  });
});

describe("the card's stats line and the stats sheet draw the same icons (owner, 2026-12-17)", () => {
  it("HP, AP, MP, initiative and the % resistances take the game's icons from characteristics.json", () => {
    type Row = { id: number; icon: string };
    const table = JSON.parse(readFileSync("../data/snapshot/characteristics.json", "utf8")) as { hp: Row; groups: { rows: Row[] }[] };
    const byId = new Map([table.hp, ...table.groups.flatMap((g) => g.rows)].map((r) => [r.id, `icons/${r.icon}`]));
    const m = monster({ id: 47, name: "Abraknyde" });
    const el = dom(renderStats(m, undefined, false, everyIcon, ALL));
    const stats = [...el.querySelectorAll(".stats img")].map((i) => i.getAttribute("src"));
    // HP 0, AP 1, MP 23, initiative 44
    expect(stats).toEqual([0, 1, 23, 44].map((id) => byId.get(id)));
    const res = [...el.querySelectorAll(".resrow img")].map((i) => i.getAttribute("src"));
    // neutral, earth, fire, water, air (%): 37, 33, 34, 35, 36
    expect(res).toEqual([37, 33, 34, 35, 36].map((id) => byId.get(id)));
    expect([...stats, ...res].every((src) => src!.startsWith("icons/characteristics/tx_"))).toBe(true);
  });
});

describe("the stats sheet's button after the initiative (F18)", () => {
  const g = (level: number, hp: number) => ({ level, hp, init: hp, ap: 7, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
  const m = monster({ id: 47, name: "Abraknyde", grades: [g(38, 440), g(44, 560), g(50, 690)] });
  const s = makeSnapshot();

  it("puts a button right after the initiative, in the same item that does not wrap", () => {
    const el = dom(renderStats(m, undefined, false, everyIcon, ALL));
    const btn = el.querySelector<HTMLButtonElement>(".stats .initmore > button.allstats")!;
    expect(btn).not.toBeNull();
    expect(btn.previousElementSibling?.getAttribute("aria-label")).toContain("Initiative");
    expect(btn.nextElementSibling).toBeNull();
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.dataset.stats).toBe("47");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.getAttribute("aria-label")).toBe("Voir toutes les caractéristiques");
    expect(el.querySelector(".stats")!.lastElementChild?.classList.contains("initmore")).toBe(true);
  });

  it("draws a document icon, not a chevron (owner, 2026-12-17)", () => {
    const btn = dom(renderStats(m, undefined, false, everyIcon, ALL)).querySelector(".allstats")!;
    expect(btn.querySelector("svg.ic.ic-sheet")).not.toBeNull();
    expect(btn.querySelector(".ic-chevron")).toBeNull();
  });

  it("has its tooltip whether the hover preview is on or off (owner, 2026-12-17: the bubble did not show)", () => {
    for (const hoverPeek of [false, true]) {
      const btn = dom(renderStats(m, undefined, false, everyIcon, { ...ALL, hoverPeek })).querySelector(".allstats")!;
      expect(btn.getAttribute("title")).toBe("Voir toutes les caractéristiques");
      expect(btn.getAttribute("aria-label")).toBe("Voir toutes les caractéristiques");
    }
  });

  it("keeps its tooltip when the level redraws the stats with the hover preview on", () => {
    const peek = { ...ALL, hoverPeek: true };
    const host = dom(renderStats(m, undefined, false, everyIcon, peek));
    const node = host.querySelector<HTMLElement>(".lvlstats")!;
    patchStats(node, renderStats(m, { kind: "grade", index: 2 }, false, everyIcon, peek));
    expect(host.querySelector(".allstats")?.getAttribute("title")).toBe("Voir toutes les caractéristiques");
  });

  it("says it in English", () => {
    setLang("en");
    try {
      expect(dom(renderStats(m, undefined, false, everyIcon, ALL)).querySelector(".allstats")?.getAttribute("aria-label")).toBe("See all characteristics");
    } finally {
      setLang("fr");
    }
  });

  it("is not in the hover preview", () => {
    expect(dom(renderPeek(m, s.spells, { tags: [] }, ALL, everyIcon, VOCAB)).querySelector(".allstats")).toBeNull();
    expect(dom(renderStats(m, undefined, false, everyIcon, ALL, undefined, false)).querySelector(".allstats")).toBeNull();
    expect(dom(renderMonster(m, s.spells, { tags: [] }, ALL, everyIcon)).querySelector(".allstats")).not.toBeNull();
  });

  describe("with HP, AP, MP and initiative hidden (owner, 2026-12-29)", () => {
    const off = { ...ALL, details: false };
    const phases = { tags: [{ id: "phase", param: "à 50 % PV" }] };
    const numbers = (el: Element) => [...el.querySelectorAll(".stats img")].map((i) => i.getAttribute("src")!).filter((src) => src.includes("characteristics/"));

    it("keeps the level choice, the phases and the button, on one line", () => {
      const el = dom(renderStats(m, undefined, false, everyIcon, off, phases));
      expect(numbers(el)).toEqual([]);
      expect(el.querySelector('[aria-label^="Initiative"]')).toBeNull();
      expect([...el.querySelector(".stats.bare")!.children].map((c) => c.classList[0])).toEqual(["lvlrow", "phase", "allstats"]);
      expect(el.querySelectorAll(".lvlchips input")).toHaveLength(3);
      expect(el.querySelector(".resrow .allstats")).toBeNull();
    });

    it("keeps the Songes level field", () => {
      const el = dom(renderStats(m, { kind: "songe", level: 215 }, true, everyIcon, off));
      expect(el.querySelector(".stats.bare .songelvl input")).not.toBeNull();
      expect(el.querySelector(".stats.bare > .allstats")).not.toBeNull();
    });

    it("puts the button after an Aventure card's resistances: it has no level; alone when they are hidden too", () => {
      const adventure = { ...m, aventure: true } as Monster;
      const el = dom(renderStats(adventure, undefined, false, everyIcon, off));
      expect(el.querySelector(".stats")).toBeNull();
      expect(el.querySelector(".resrow")!.lastElementChild!.classList.contains("allstats")).toBe(true);
      const alone = dom(renderStats(adventure, undefined, false, everyIcon, { ...off, resistances: false }));
      expect(alone.querySelector(".stats.bare > .allstats.named")!.textContent).toBe("Caractéristiques");
      expect(alone.querySelectorAll(".allstats")).toHaveLength(1);
      expect(dom(renderStats(adventure, undefined, false, everyIcon, off, phases)).querySelectorAll(".allstats")).toHaveLength(1);
    });

    it("writes the level in the hover preview, without the button, and no empty line", () => {
      const el = dom(renderStats(m, undefined, false, everyIcon, off, undefined, false));
      expect(el.querySelector(".stats")!.textContent).toContain("Niv.");
      expect(el.querySelector(".allstats")).toBeNull();
      expect(renderStats({ ...m, aventure: true } as Monster, undefined, false, everyIcon, { ...off, resistances: false }, undefined, false)).toBe("");
    });

    it("keeps the very button when the level changes", () => {
      const host = dom(renderStats(m, undefined, false, everyIcon, off));
      const btn = host.querySelector(".allstats")!;
      patchStats(host.querySelector<HTMLElement>(".lvlstats")!, renderStats(m, { kind: "grade", index: 1 }, false, everyIcon, off));
      expect(host.querySelector(".allstats")).toBe(btn);
      expect(host.querySelector<HTMLInputElement>(".lvlchips input:checked")!.value).toBe("1");
    });
  });

  it("keeps the very button, still expanded, when the level redraws the stats, and the chip keeps the focus", () => {
    const host = dom(renderStats(m, undefined, false, everyIcon, ALL));
    document.body.append(host);
    const node = host.querySelector<HTMLElement>(".lvlstats")!;
    const btn = node.querySelector<HTMLButtonElement>(".allstats")!;
    btn.setAttribute("aria-expanded", "true");
    const chip = node.querySelectorAll<HTMLInputElement>(".lvlchips input")[1];
    chip.focus();
    patchStats(node, renderStats(m, { kind: "grade", index: 1 }, false, everyIcon, ALL));
    expect(host.querySelector(".allstats")).toBe(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector(".stats")!.textContent).toContain("560");
    expect(document.activeElement).toBe(chip);
    host.remove();
  });
});
