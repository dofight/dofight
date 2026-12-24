import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { renderStats } from "../src/render/monster";
import { monster } from "./fixtures";

// The panel can be as narrow as 240 px (tauri.conf.json), at 90, 100 or 110 % text size. At 240 px the list was cut
// on the right at 100 % and 110 % (owner, 2026-11-26): measured in the panel's page at 240 px, the dungeon's header
// held it 2 px too wide at 100 %, 24 at 110 %; the settings' « Affichage » header 3 px at 110 %; the gear went under
// the title (6 px at 100 %, 19 at 110 %). After these rules nothing passes the right edge on 13 dungeons, the
// settings, the guide and the report form, at the three sizes.
const css = readFileSync("src/styles.css", "utf8");

it("keeps a dungeon's level beside its name, the name wrapping, and never stairs its actions down (owner, 2026-11-26)", () => {
  expect(css).toMatch(/\.dj\{display:flex;justify-content:space-between;/);
  expect(css).toMatch(/\.dj small\{flex:none;/);
  // space-between and no margin: wrapped, the way there starts its own line on the left
  expect(css).toMatch(/\.dj-acts\{display:flex;flex-wrap:wrap;justify-content:space-between;/);
  expect(css).not.toContain(".dj-acts>.achv+.trip{margin-left:auto}");
});

it("keeps the settings' « Aperçu » pill to its eye in a narrow card, the card no wider than the panel", () => {
  expect(css).toContain("#view-settings .cardhead:has(>.eye){container-type:inline-size}");
  expect(css).not.toMatch(/\.card\{container-type/); // a card as a container buries its info bubbles under the next card
  expect(css).toMatch(/@container \(max-width:199px\)\{\.eye span\{display:none\}\}/);
});

it("never puts the title bar's buttons under its title: even sides no narrower than their buttons, the logo alone when narrow", () => {
  expect(css).toMatch(/\.topbar\{[^}]*grid-template-columns:minmax\(min-content,1fr\) auto minmax\(min-content,1fr\)/);
  expect(css).not.toMatch(/\.topbar\{[^}]*minmax\(0,1fr\)/);
  expect(css).toMatch(/@container \(max-width:269px\)\{\.brand~\.title\{font-size:0;gap:0\}\}/); // not the example window's « Aperçu »
});

it("ends a placeholder too long for the field in « … »", () => {
  expect(css).toContain("#q,#find-q{text-overflow:ellipsis}");
});

it("lets « Revenir à ta sous-zone » shrink, its name ending in « … », instead of widening the whole list", () => {
  expect(css).toMatch(/\.backzone\{[^}]*max-width:100%;min-width:0;/);
});

it("holds each column that the list sits in to its box, so no line ever widens the page (a field's default width, a long name)", () => {
  // an auto column grew to its widest child: typing in the filter, its count and ✕ widened the page at 110 %
  for (const rule of [".view{", ".view.paged>.pagebody{", ".mainhead{", ".room{", ".mob{"]) {
    const i = css.indexOf(rule);
    expect(i, rule).toBeGreaterThanOrEqual(0);
    expect(css.slice(i, css.indexOf("}", i)), rule).toContain("grid-template-columns:minmax(0,1fr)");
  }
});

// the narrow panel at 90 and 110 % (owner's Mac, 2026-11-28; the language buttons on Windows too): a monster's « Avis de
// recherche » broke after « de », « English » went past the card's edge, « Tendancieux » fell to « Tendancieu » / « x »
it("puts a monster's kind on its own line, wraps the language buttons, and cuts a monster's name between syllables", () => {
  expect(css).toContain(".mh:has(.mkind) .mkind{grid-column:2/4;grid-row:2;justify-self:start;white-space:nowrap}");
  expect(css).toMatch(/\.langs\{display:flex;flex-wrap:wrap;/);
  expect(css).toMatch(/\.mname\{[^}]*hyphens:auto/);
});

// the chevron sat in the middle of the name and the kind, under the danger icons that sit on the name's line: the
// icons and the chevron now share that line (owner's screenshot, 2026-11-28); the kind keeps its own line, as wide
it("lines the chevron up with the danger icons on the name's line when the kind has a line of its own", () => {
  expect(css).toMatch(/\.mh:has\(\.mkind\)>\.chev\{grid-column:4;grid-row:1;align-self:center;/);
  expect(css).toContain(".mh:has(.mkind) .mkind{grid-column:2/4;grid-row:2;");
});

it("starts a mechanic chip's wrapped title on the left, not centred like a button's (owner, 2026-12-14)", () => {
  // « Nimpatience · un cumul s'il ne tape pas » wraps in a narrow panel: its second line sat in the middle
  expect(css).toMatch(/\.mech\{[^}]*text-align:left/);
});

// the Songes level row (« Niv. [215] · 62 64 66 68 70 ») ran 11 px past the card's right edge at 340 px (2026-12-15):
// its « songe » modifier was also the class of the « Songes » button, whose rule gave the row a border and 10 px of
// padding on each side on top of its 100 % width
it("keeps the Songes level row free of the « Songes » button's look, so it fits its card", () => {
  const g = (level: number) => ({ level, hp: level * 10, init: level, ap: 7, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 } });
  const m = monster({ id: 1, name: "Volkorne", grades: [g(62), g(64), g(66), g(68), g(70)] });
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  const box = document.createElement("div");
  box.innerHTML = renderStats(m, { kind: "songe", level: 215 }, true, () => null, { details: true, resistances: false } as never);
  document.body.append(box);
  try {
    const row = box.querySelector(".lvlrow")!;
    expect(row).not.toBeNull();
    const look = getComputedStyle(row);
    expect(look.paddingLeft || "0px").toBe("0px");
    expect(look.paddingRight || "0px").toBe("0px");
    expect(look.borderLeftStyle || "none").toBe("none");
    expect(look.cursor).not.toBe("pointer");
  } finally {
    box.remove();
    style.remove();
  }
});

it("gives the filter bar its own background, so it stays visible over the map at opacity 0", () => {
  // the panel's background is rgba(--win, --alpha): at 0 the dashed border and the placeholder vanished on the map;
  // the search box above it holds because it has --card (F10, owner 2026-11-25)
  expect(css).toMatch(/\.find\{[^}]*background:var\(--card\)/);
  expect(css).toMatch(/#q\{[^}]*background:var\(--card\)/);
});

// Paramètres > Apparence: the language buttons filled the right column, the theme button was narrower, the text sizes
// narrower still (owner, 2026-12-15). Two equal grid columns, or one when they do not fit: measured at 240, 340 and
// 420 px, French and English, 90 to 110 %, the three controls share their left and right edges.
it("gives the language buttons, the theme button and the text sizes one width and one right edge", () => {
  expect(css).toContain("#card-look>.theme-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));");
  expect(css).toContain("#card-look>.theme-row>*{min-width:0}");
});

// the stats sheet (F18): two columns of characteristics in its 320 px, one when the sheet is narrower than 260 px
it("lays the stats sheet's rows in two columns, one under 260 px", () => {
  expect(css).toMatch(/\.statsheet \.sgroups\{[^}]*container-type:inline-size/);
  expect(css).toMatch(/\.statsheet \.srows\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  expect(css).toContain("@container (max-width:259px){.statsheet .srows{grid-template-columns:minmax(0,1fr)}}");
  expect(css).toMatch(/\.statsheet \.srow\.zero\{[^}]*opacity/);
});

it("keeps the stats sheet's chevron beside the initiative, 22 px, gold while open, never turned (F18)", () => {
  expect(css).toMatch(/\.stats \.initmore\{[^}]*white-space:nowrap/);
  expect(css).toMatch(/\.allstats\{[^}]*width:22px;height:22px/);
  expect(css).toMatch(/\.allstats\{[^}]*color:var\(--muted\)/);
  expect(css).toContain('.allstats[aria-expanded="true"]{color:var(--gold)}');
  expect(css).toMatch(/\.allstats:focus-visible\{outline:2px solid var\(--blue\)/);
  expect(css).not.toMatch(/\.allstats[^{]*\{[^}]*rotate/);
});

// « middle » put the « i » up to 2.8 px under the middle of the option's name (owner, 2026-12-24)
it("centres an option's « i » on the capitals of its name, at the name's own size", () => {
  expect(css).toMatch(/\.optname \.info\{font-size:inherit;vertical-align:calc\(\.35em - 9px\)/);
});
