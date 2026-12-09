import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installTooltip, nextDelay, placeTip } from "../src/tooltip";

// owner, 2026-12-07, on Fable's design: the page draws its own tooltip from the `title` texts (the system's does not
// show on the Mac while Dofus has focus)

describe("placeTip", () => {
  const view = { w: 240, h: 600 };
  it("goes above when there is room, centred on the target", () => {
    const at = placeTip({ x: 100, y: 200, w: 40, h: 20 }, { w: 80, h: 30 }, view);
    expect(at.side).toBe("top");
    expect(at.x).toBe(80);
    expect(at.y).toBe(200 - 7 - 30);
    expect(at.arrowX).toBe(40);
  });
  it("goes below a target at the top of the window", () => {
    expect(placeTip({ x: 100, y: 5, w: 40, h: 20 }, { w: 80, h: 30 }, view).side).toBe("bottom");
  });
  it("takes the side with more room when neither fits", () => {
    const at = placeTip({ x: 10, y: 20, w: 40, h: 20 }, { w: 80, h: 200 }, { w: 240, h: 180 });
    expect(at.side).toBe("bottom");
    expect(at.y).toBeGreaterThanOrEqual(4);
  });
  it("stays 4 px inside the left and right edges, its arrow still on the target", () => {
    const left = placeTip({ x: 0, y: 200, w: 20, h: 20 }, { w: 150, h: 30 }, view);
    expect(left.x).toBe(4);
    expect(left.arrowX).toBe(10); // the target's centre (10 - 4 = 6) is nearer the corner than 10
    const right = placeTip({ x: 220, y: 200, w: 20, h: 20 }, { w: 150, h: 30 }, view);
    expect(right.x).toBe(240 - 4 - 150);
    expect(right.arrowX).toBe(150 - 10); // the centre (230 - 86) is past the corner: kept 10 from it
  });
  it("a tooltip as wide as the view still starts at the margin", () => {
    expect(placeTip({ x: 100, y: 200, w: 20, h: 20 }, { w: 240, h: 30 }, view).x).toBe(4);
  });
});

describe("nextDelay", () => {
  it("waits the first time, not while one shows nor right after one closed", () => {
    expect(nextDelay(1000, false, 0)).toBe(300);
    expect(nextDelay(1000, true, 0)).toBe(0);
    expect(nextDelay(1000, false, 1400)).toBe(0);
    expect(nextDelay(1500, false, 1400)).toBe(300);
  });
});

describe("installTooltip", () => {
  let off: () => void;
  const tip = () => document.getElementById("tip")!;
  // jsdom has no PointerEvent: a MouseEvent of the same type carries what the module reads (target, relatedTarget)
  const over = (el: Element) => el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `<button id="a" title="Masquer le panneau"></button><span id="b" title="Empêche la cible d'être portée">Lourd</span><span id="c" title="x &lt;b&gt;y&lt;/b&gt;">c</span>`;
    off = installTooltip(document, { now: () => Date.now() });
  });
  afterEach(() => {
    off();
    vi.useRealTimers();
  });

  it("takes the title away and shows its text after 300 ms", () => {
    const a = document.getElementById("a")!;
    over(a);
    expect(a.hasAttribute("title")).toBe(false);
    expect(tip().classList.contains("on")).toBe(false);
    vi.advanceTimersByTime(300);
    expect(tip().classList.contains("on")).toBe(true);
    expect(tip().textContent).toBe("Masquer le panneau");
  });

  it("an icon-only control keeps its name for screen readers", () => {
    over(document.getElementById("a")!);
    expect(document.getElementById("a")!.getAttribute("aria-label")).toBe("Masquer le panneau");
    expect(document.getElementById("b")!.hasAttribute("aria-label")).toBe(false);
  });

  it("shows nothing if the pointer leaves before the delay", () => {
    const a = document.getElementById("a")!;
    over(a);
    a.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
    vi.advanceTimersByTime(400);
    expect(tip().classList.contains("on")).toBe(false);
  });

  it("the next target right after shows at once", () => {
    over(document.getElementById("a")!);
    vi.advanceTimersByTime(300);
    over(document.getElementById("b")!);
    vi.advanceTimersByTime(0);
    expect(tip().textContent).toBe("Empêche la cible d'être portée");
  });

  it("Escape, a press, a scroll and the window's blur each close it", () => {
    for (const shut of [
      () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
      () => document.dispatchEvent(new MouseEvent("pointerdown")),
      () => document.dispatchEvent(new Event("scroll")),
      () => window.dispatchEvent(new Event("blur")),
    ]) {
      vi.advanceTimersByTime(1000); // out of the warm window
      over(document.getElementById("b")!);
      vi.advanceTimersByTime(300);
      expect(tip().classList.contains("on")).toBe(true);
      shut();
      expect(tip().classList.contains("on")).toBe(false);
      over(document.getElementById("a")!); // leave b, so the next round hovers it anew
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    }
  });

  // owner, 2026-12-08: native tooltips still showed: a suppressed element kept its `title`, so the system drew it
  // (the badges inside a spell row, with « Aperçu au survol » on). Its text moves to `data-tip`, no tooltip at all.
  it("a suppressed element gets no tooltip, neither ours nor the system's", () => {
    off();
    off = installTooltip(document, { now: () => Date.now(), suppress: (el) => el.id === "a" });
    const a = document.getElementById("a")!;
    over(a);
    vi.advanceTimersByTime(400);
    expect(a.hasAttribute("title")).toBe(false);
    expect(a.dataset.tip).toBe("Masquer le panneau");
    expect(tip().classList.contains("on")).toBe(false);
  });

  it("sets its text as text, never as HTML", () => {
    over(document.getElementById("c")!);
    vi.advanceTimersByTime(300);
    expect(tip().textContent).toBe("x <b>y</b>");
    expect(tip().querySelector("b")).toBeNull();
  });

  it("shows nothing for a target removed from the page before the delay", () => {
    const a = document.getElementById("a")!;
    over(a);
    a.remove();
    vi.advanceTimersByTime(300);
    expect(tip().classList.contains("on")).toBe(false);
  });

  it("a title set again later (the lock) is the one shown at the next hover", () => {
    const a = document.getElementById("a")!;
    over(a);
    vi.advanceTimersByTime(300);
    document.dispatchEvent(new MouseEvent("pointerdown"));
    a.title = "Déverrouiller la position et la taille du panneau";
    over(document.getElementById("b")!);
    over(a);
    vi.advanceTimersByTime(300);
    expect(tip().textContent).toBe("Déverrouiller la position et la taille du panneau");
  });
});

// owner, 2026-12-08: the spell rows' badges, « +N » and range marks lost their tooltip: the « Aperçu au survol »
// rule suppressed everything inside a spell row. Only what opens the preview itself is suppressed; what is inside it
// keeps its own tooltip.
describe("opensPreview", () => {
  it("is the element that opens the preview, not one inside it", async () => {
    const { opensPreview } = await import("../src/tooltip");
    document.body.innerHTML = `<div id="room"><button class="sp" id="row"><img id="badge" title="Dommages Feu"><span class="mk" id="mk" title="Ligne de vue"></span></button>
      <div class="mob" data-open="false" id="mob"><span class="mdanger" id="danger"></span></div></div>`;
    expect(opensPreview(document.getElementById("row")!)).toBe(true);
    expect(opensPreview(document.getElementById("mob")!)).toBe(true);
    expect(opensPreview(document.getElementById("badge")!)).toBe(false);
    expect(opensPreview(document.getElementById("mk")!)).toBe(false);
  });
});
