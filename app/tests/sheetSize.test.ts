import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { overlayScrollbar, sheetHeight } from "../src/render/sheetBar";
import { sideHeight } from "../src/previewSide";
import { drawnScale } from "../src/theme";

it("measures a sheet's whole height as drawn, zoomed by « Taille du texte », with its cap lifted (Fable, 2026-11-22)", () => {
  const card = document.createElement("div");
  // drawn: 1400 tall in full, but capped to 250 while max-height applies; offsetHeight would say the unzoomed 200
  card.getBoundingClientRect = () => ({ height: card.style.maxHeight === "none" ? 1400 : 250 }) as DOMRect;
  Object.defineProperty(card, "offsetHeight", { value: 200 });
  card.style.maxHeight = "";
  expect(sheetHeight(card)).toBe(1400);
  expect(card.style.maxHeight).toBe(""); // the cap is back
});

it("keeps a sheet no taller than the screen (it scrolls inside), and never a fraction shorter than it", () => {
  expect(sideHeight(300, 1.5, 2160)).toBe(450);
  expect(sideHeight(300.2, 1.25, 2160)).toBe(376); // 375.25: rounded down, the sheet's last line would scroll
  expect(sideHeight(1600, 1.5, 2160)).toBe(2160);
});

it("lets a sheet scroll inside its window, and a detached one fill the window the player sized", () => {
  const css = readFileSync("src/styles.css", "utf8");
  // the window's height in the zoomed page's pixels, set by the page (theme.ts pagePx); 100vh / zoom until then
  expect(css).toContain("#peek>:not(.toast){max-height:var(--view-h,calc(100vh / var(--zoom,1)));overflow-y:auto;overflow-x:hidden;box-sizing:border-box}");
  // a detached sheet is held by the window's edges, not sized from vh: the Mac cut its bottom border (owner, 2026-11-26)
  expect(css).toMatch(/#peek\.detached>:not\(\.toast\)\{position:fixed;inset:0;max-height:none;/);
  expect(css).not.toMatch(/#peek\.detached>:not\(\.toast\)\{[^}]*height:calc/);
  // « Copié » goes inside #peek (toast.ts): a rule for every child stretched it to the window's height
  expect(css).not.toMatch(/#peek(\.detached)?>\*\{/);
});

it("gives a detached sheet's bar its own sheet's colour, a spell's as well as a monster's", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/#peek\.detached \.peek-bar\{[^}]*background:inherit[^}]*\}/);
});

it("gives a spell's sheet the colour of the other sheets (« Comment y aller », a monster's), not the lighter grey of the pills (owner, 2026-11-24)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.pop\{background:var\(--card\);/);
});

it("borders the sheets as the panel and the cards are, not in gold (owner, 2026-11-26)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.pop\{[^}]*border:1px solid var\(--line\)/);
});

it("draws the sheet's grip instead of a font's « ⠿ », so it takes the same room on Windows and the Mac (owner, 2026-11-26)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.peek-bar \.grip\{width:8px;height:12px;/);
  expect(readFileSync("src/render/sheetBar.ts", "utf8")).not.toContain("⠿");
});

it("puts the zaap and its footprints close together, the name keeping its gap (owner, 2026-11-24)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.travel\{[^}]*gap:4px/);
  expect(css).toMatch(/\.travel img\+img\{margin-left:-3px\}/);
});

it("turns a measured length into the window's pixels whichever way the engine counts the text size's zoom (owner, 2026-11-26)", () => {
  const measure = HTMLElement.prototype.getBoundingClientRect;
  const root = document.documentElement;
  root.style.setProperty("--zoom", "0.9");
  try {
    // WebKit (the Mac): the unzoomed length, so a spell's 420 drawn 378 wide must become 378
    HTMLElement.prototype.getBoundingClientRect = function () { return { width: parseFloat(this.style.width) || 0 } as DOMRect; };
    expect(420 * drawnScale(document)).toBeCloseTo(378);
    // WebView2 (Windows): already the drawn length
    HTMLElement.prototype.getBoundingClientRect = function () { return { width: (parseFloat(this.style.width) || 0) * 0.9 } as DOMRect; };
    expect(drawnScale(document)).toBeCloseTo(1);
    expect(document.body.children).toHaveLength(0); // the probe is gone
  } finally {
    HTMLElement.prototype.getBoundingClientRect = measure;
    root.style.removeProperty("--zoom");
  }
});

it("pads a sheet itself when its scrollbar takes no room, as the Mac's overlay scrollbars do (owner, 2026-11-26)", () => {
  const sheet = (offset: number, client: number) => {
    const el = document.createElement("div");
    el.style.border = "1px solid";
    Object.defineProperty(el, "offsetWidth", { value: offset });
    Object.defineProperty(el, "clientWidth", { value: client });
    return el;
  };
  expect(overlayScrollbar(sheet(420, 418))).toBe(true); // the Mac: borders only
  expect(overlayScrollbar(sheet(420, 410))).toBe(false); // Windows: the 8 px gutter
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/#peek\.pinned>\.sb-overlay,#peek\.detached>\.sb-overlay\{padding-right:10px\}/);
  // after the 2 px rule, so it wins at the same specificity
  expect(css.indexOf("#peek.pinned>.sb-overlay")).toBeGreaterThan(css.indexOf("#peek.pinned>:not(.toast),#peek.detached>:not(.toast){scrollbar-gutter:stable;padding-right:2px}"));
});

it("keeps a sheet's ✕ out of its scrollbar where the scrollbar takes room, the Mac's overlay one unchanged (owner, 2026-11-26)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.peek-bar\{[^}]*margin:-4px -6px 0 -4px/); // the Mac: -6 into its 10 px of padding
  // Windows: 2 px of padding then the 8 px gutter, so no more than -2
  expect(css).toMatch(/#peek\.pinned>:not\(\.sb-overlay\) \.peek-bar,#peek\.detached>:not\(\.sb-overlay\) \.peek-bar\{margin-right:-2px\}/);
});

it("starts a detached sheet's bar at its top, where it sticks, so it never moves when the sheet scrolls (owner, 2026-11-26)", () => {
  const css = readFileSync("src/styles.css", "utf8");
  // sticky sticks below the scrolling box's padding: the sheet has none on top, the bar carries 4 px itself, so it
  // sits at the very top and nothing scrolls above it
  expect(css).toMatch(/#peek\.detached \.peek-bar\{position:sticky;top:0;margin-top:0;padding-top:4px;/);
  expect(css).toMatch(/#peek\.detached>:not\(\.toast\)\{position:fixed;inset:0;max-height:none;padding-top:0;/);
});

// WebKit's 100vh is already in the zoomed page's pixels: `100vh / zoom` divided by the zoom twice on the Mac, and at
// 110 % a pinned sheet in a 408-point window was capped at 337 px (371 drawn), its last line scrolled away (owner's
// Mac, 2026-11-28). The cap is the window's height over the zoom, from the window itself.
it("caps a sheet at its window's height in the zoomed page's pixels, whatever the engine", async () => {
  const { pagePx, applyViewHeight } = await import("../src/theme");
  expect(pagePx(408, 1.1)).toBeCloseTo(370.909, 3);
  expect(pagePx(408, 1)).toBe(408);
  expect(pagePx(408, 0)).toBe(408);
  const root = document.createElement("html");
  root.style.setProperty("--zoom", "1.1");
  applyViewHeight(root, 408);
  expect(parseFloat(root.style.getPropertyValue("--view-h"))).toBeCloseTo(370.909, 3);
});

// review of 1.19.0 (2026-11-29): at 125 % on Windows a pinned sheet widened to fit its bar's title was drawn wider than
// its window (the measured width, zoom included, set as CSS pixels the zoom multiplies again), and a folded sheet's
// window was a few pixels short (its padding and border added unzoomed)
describe("lengths under the text size's zoom, whichever engine", () => {
  const engines = [
    ["WebView2 (Windows), lengths with the zoom", 1.25],
    ["WebKit (the Mac), lengths without it", 1],
  ] as const;
  for (const [name, counted] of engines) {
    it(`a measured width becomes the CSS pixels a style takes: ${name}`, async () => {
      const { stylePx } = await import("../src/theme");
      const measure = HTMLElement.prototype.getBoundingClientRect;
      const root = document.documentElement;
      root.style.setProperty("--zoom", "1.25");
      HTMLElement.prototype.getBoundingClientRect = function () { return { width: (parseFloat(this.style.width) || 0) * counted } as DOMRect; };
      try {
        // a sheet drawn 375 window pixels wide: 300 CSS pixels, which the zoom draws 375 wide again
        expect(stylePx(document, 375 / 1.25 * counted)).toBeCloseTo(300);
      } finally {
        HTMLElement.prototype.getBoundingClientRect = measure;
        root.style.removeProperty("--zoom");
      }
    });
  }
  it("a folded sheet's window: the bar's measured bottom, then the padding and border under it zoomed", async () => {
    const { foldedHeight } = await import("../src/render/sheetBar");
    // Windows at 125 %: the bar ends at 40 window pixels (drawnScale 1), 8 CSS pixels below it are 10 drawn
    expect(foldedHeight(40, 1, 8, 1.25)).toBe(50);
    // the Mac at 125 %: the bar's bottom is 32 unzoomed (drawnScale 1.25), the same 50
    expect(foldedHeight(32, 1.25, 8, 1.25)).toBe(50);
  });
  it("the bar's title measured as the rest of the sheet is, not with scrollWidth", async () => {
    const { measureBarWidth } = await import("../src/render/sheetBar");
    const card = document.createElement("div");
    card.innerHTML = '<div class="peek-bar"><span class="bar-head">Comment y aller : Antre du Korriandre</span></div>';
    const head = card.querySelector<HTMLElement>(".bar-head")!;
    // WebView2 at 125 %: the title wants 250 drawn (200 CSS, which scrollWidth would say), has 150 in a 300 sheet
    Object.defineProperty(head, "scrollWidth", { value: 200 });
    head.getBoundingClientRect = () => ({ width: head.style.flex ? 250 : 150 }) as DOMRect;
    card.getBoundingClientRect = () => ({ width: 300 }) as DOMRect;
    expect(measureBarWidth(card)).toBe(400);
  });
});
