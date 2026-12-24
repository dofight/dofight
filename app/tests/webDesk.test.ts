import { beforeEach, describe, expect, it, vi } from "vitest";
import { Bus, Desk, findDesk, installDesk, NARROW_MARGIN, NARROW_TOP, type DeskLayout } from "../src/web/desk";
import { BUDGET, FRENCH_DATA, overBudget } from "../src/web/budget";

// The web page's desk (web/desk.ts): the event bus the frames share and the windows it places for them, as Tauri
// does for the installed app's windows.

describe("the bus between the frames", () => {
  it("reaches every listener of the event, in every frame, the emitter's own included", () => {
    const bus = new Bus();
    const got: string[] = [];
    bus.listen("peek:render", "peek", (json) => got.push(`peek ${json}`));
    bus.listen("peek:render", "panel", (json) => got.push(`panel ${json}`));
    bus.listen("peek:size", "panel", () => got.push("wrong event"));
    bus.emit("peek:render", '{"token":1}');
    expect(got).toEqual(['peek {"token":1}', 'panel {"token":1}']);
  });

  it("forgets a frame's listeners when it goes, and one whose frame no longer runs", () => {
    const bus = new Bus();
    const got: string[] = [];
    bus.listen("e", "peek-1", () => got.push("peek-1"));
    bus.listen("e", "dead", () => {
      throw new Error("can't execute code from a freed script");
    });
    const id = bus.listen("e", "panel", () => got.push("panel"));
    bus.drop("peek-1");
    bus.emit("e");
    bus.unlisten(id);
    bus.emit("e");
    expect(got).toEqual(["panel"]);
    expect(bus.events("dead")).toEqual([]);
  });
});

describe("the windows on the desk", () => {
  let desk: Desk;
  let layer: HTMLElement;
  const box = (label: string) => layer.querySelector<HTMLElement>(`.desk-window[data-label="${label}"]`);

  beforeEach(() => {
    document.body.innerHTML = '<div id="layer"></div><div id="panel"></div>';
    layer = document.getElementById("layer")!;
    desk = new Desk(window, layer, { peek: "/app/peek.html", preview: "/app/preview.html" });
    const panel = document.getElementById("panel")!;
    panel.getBoundingClientRect = () => ({ left: 12, top: 12, width: 340, height: 876 }) as DOMRect;
    desk.setPanel(panel);
    desk.addWindow("peek", "/app/peek.html", { width: 320, height: 200 });
  });

  it("opens a window as a hidden frame named after its label, laid out at its size", () => {
    const frame = box("peek")!.querySelector("iframe")!;
    expect(frame.name).toBe("peek");
    expect(frame.getAttribute("src")).toBe("/app/peek.html");
    // hidden but laid out: a sheet measures itself before it is shown
    expect(box("peek")!.style.visibility).toBe("hidden");
    expect(box("peek")!.style.width).toBe("320px");
    expect(desk.visible("peek")).toBe(false);
  });

  it("loads a window's page later when asked, the window already there for the panel", () => {
    desk.addWindow("preview", "/app/preview.html", { width: 320, height: 900 }, true);
    const frame = box("preview")!.querySelector("iframe")!;
    expect(frame.hasAttribute("src")).toBe(false);
    expect(desk.exists("preview")).toBe(true);
    desk.startFrames();
    expect(frame.getAttribute("src")).toBe("/app/preview.html");
    expect(box("peek")!.querySelector("iframe")!.getAttribute("src")).toBe("/app/peek.html"); // loaded at once
  });

  it("sizes, places, shows and hides a sheet, and tells its page when its size changes", () => {
    const sizes: string[] = [];
    desk.onResized("peek", (w, h) => sizes.push(`${w}x${h}`));
    desk.setSize("peek", 420, 396.4);
    desk.setPosition("peek", 356, 492);
    desk.show("peek", true);
    expect(desk.rect("peek")).toEqual({ x: 356, y: 492, width: 420, height: 396 });
    expect(box("peek")!.style.cssText).toContain("left: 356px; top: 492px; width: 420px; height: 396px; visibility: visible");
    expect(box("peek")!.classList.contains("resizable")).toBe(true); // a pinned sheet: its edge detaches it
    expect(sizes).toEqual(["420x396"]);
    desk.hide("peek");
    expect(desk.visible("peek")).toBe(false);
  });

  it("leaves the panel where the page put it", () => {
    desk.setSize("panel", 100, 100);
    desk.setPosition("panel", 500, 500);
    desk.startDragging("panel");
    expect(desk.rect("panel")).toEqual({ x: 12, y: 12, width: 340, height: 876 });
    expect(desk.visible("panel")).toBe(true);
  });

  it("makes a new sheet window for the next sheets, at the first free label, and closes one with its listeners", () => {
    expect(desk.makeSide()).toBe("peek-1");
    expect(desk.makeSide()).toBe("peek-2");
    desk.bus.listen("peek:render", "peek-1", () => {});
    desk.close("peek-1");
    expect(desk.exists("peek-1")).toBe(false);
    expect(box("peek-1")).toBeNull();
    expect(desk.bus.events("peek-1")).toEqual([]);
    expect(desk.makeSide()).toBe("peek-1");
    expect(box("peek-1")!.querySelector("iframe")!.getAttribute("src")).toBe("/app/peek.html");
  });

  it("drags a sheet with the pointer until the button is released", () => {
    desk.setPosition("peek", 356, 492);
    desk.pointerMoved(400, 500, 1400, 600, 1);
    desk.startDragging("peek");
    desk.pointerMoved(450, 530, 1450, 630, 1);
    expect(desk.rect("peek")).toMatchObject({ x: 406, y: 522 });
    expect(desk.pointer()).toEqual({ x: 450, y: 530 });
    desk.pointerReleased();
    desk.pointerMoved(600, 600, 1600, 700, 0);
    expect(desk.rect("peek")).toMatchObject({ x: 406, y: 522 });
  });

  it("folds a detached sheet to its bar and back", () => {
    desk.setSize("peek", 420, 300);
    desk.detach("peek");
    expect(box("peek")!.classList.contains("detached")).toBe(true);
    desk.fold("peek", true, 34);
    expect(desk.rect("peek").height).toBe(34);
    expect(box("peek")!.style.maxHeight).toBe("34px");
    desk.fold("peek", false, 300);
    expect(desk.rect("peek").height).toBe(300);
    expect(box("peek")!.style.maxHeight).toBe("");
  });

  it("tells the panel when the page is resized", () => {
    const cb = vi.fn();
    desk.onResized("panel", cb);
    window.dispatchEvent(new Event("resize"));
    expect(cb).toHaveBeenCalledWith(340, 876);
  });
});

describe("the windows on a phone (a narrow page) and a touch screen", () => {
  let desk: Desk;
  let layer: HTMLElement;
  const layout = { narrow: true, noHover: true };
  const box = (label: string) => layer.querySelector<HTMLElement>(`.desk-window[data-label="${label}"]`);
  // the panel at the whole width, under the two tabs
  const PANEL = { left: 0, top: 40, width: 390, height: 804 };

  beforeEach(() => {
    Object.assign(layout, { narrow: true, noHover: true });
    document.body.innerHTML = '<div id="layer"></div><div id="panel"></div>';
    layer = document.getElementById("layer")!;
    const asked: DeskLayout = { narrow: () => layout.narrow, noHover: () => layout.noHover };
    desk = new Desk(window, layer, { peek: "/app/peek.html", preview: "/app/preview.html" }, asked);
    const panel = document.getElementById("panel")!;
    panel.getBoundingClientRect = () => PANEL as DOMRect;
    desk.setPanel(panel);
    desk.addWindow("preview", "/app/preview.html", { width: 320, height: 900 });
    desk.addWindow("peek", "/app/peek.html", { width: 320, height: 200 });
  });

  it("lays a sheet over the panel, inside the page, whatever width and place the panel asks for", () => {
    // the panel's placing code (main.ts) asks for a spell's 420 px beside the panel: on a phone it was cut on the
    // right, its « Ennemis » tag and its ✕ out of the page (stage 2)
    expect(desk.rect("peek").width).toBe(390 - 2 * NARROW_MARGIN); // laid out at the layer's width from the start
    desk.setSize("peek", 420, 300);
    desk.setPosition("peek", 0, 500);
    desk.show("peek", true);
    const r = desk.rect("peek");
    expect(r).toEqual({ x: NARROW_MARGIN, y: 40 + 804 - NARROW_MARGIN - 300, width: 390 - 2 * NARROW_MARGIN, height: 300 });
    expect(r.x + r.width).toBeLessThanOrEqual(390);
    // no edge to pull, and it is not dragged off the panel
    expect(box("peek")!.classList.contains("resizable")).toBe(false);
    desk.pointerMoved(100, 600, 100, 600, 1);
    desk.startDragging("peek");
    desk.pointerMoved(150, 400, 150, 400, 1);
    expect(desk.rect("peek")).toEqual(r);
  });

  it("leaves some of the panel above a tall sheet, which scrolls inside", () => {
    desk.setSize("peek", 420, 2000);
    expect(desk.rect("peek")).toMatchObject({ y: 40 + NARROW_TOP, height: 804 - NARROW_TOP - NARROW_MARGIN });
  });

  it("never shows a hover card where nothing is hovered, nor the settings' example over the settings", () => {
    const told: string[][] = [];
    desk.onSheets((shown) => told.push(shown));
    desk.show("peek", false); // a hover preview (side_show, not resizable)
    expect(desk.visible("peek")).toBe(false);
    desk.show("preview");
    expect(desk.visible("preview")).toBe(false);
    expect(told).toEqual([]);
    desk.show("peek", true); // pinned by a tap
    expect(told).toEqual([["peek"]]);
    desk.hide("peek");
    expect(told).toEqual([["peek"], []]);
  });

  it("closes the sheets (through the panel) when the page goes from narrow to wide, and keeps them as a layer when only resized", () => {
    const asked: string[] = [];
    desk.bus.listen("peek:close", "panel", (json) => asked.push(json!));
    const resized: string[] = [];
    desk.onResized("peek", (w, h) => resized.push(`${w}x${h}`));
    desk.setSize("peek", 420, 300);
    desk.show("peek", true);
    resized.length = 0;
    PANEL.width = 844; // turned sideways, still narrow by the page's own measure
    window.dispatchEvent(new Event("resize"));
    expect(desk.rect("peek").width).toBe(844 - 2 * NARROW_MARGIN);
    expect(resized).toEqual([]); // not told: the sheet would take it for the player's and come off the panel
    expect(asked).toEqual([]);
    layout.narrow = false;
    window.dispatchEvent(new Event("resize"));
    expect(asked).toEqual(['{"label":"peek"}']);
    PANEL.width = 390;
  });

  it("shows a hover card where the pointer hovers, and tells only of the pinned sheets", () => {
    Object.assign(layout, { narrow: false, noHover: false });
    const told: string[][] = [];
    desk.onSheets((shown) => told.push(shown));
    desk.show("peek", false);
    expect(desk.visible("peek")).toBe(true);
    expect(desk.shownSheets()).toEqual([]);
    expect(told).toEqual([[]]);
    desk.show("peek", true);
    expect(desk.shownSheets()).toEqual(["peek"]);
    expect(box("peek")!.classList.contains("resizable")).toBe(true);
  });

  it("names its frames for a screen reader in the page's language", () => {
    desk.titleOf = (label) => (label === "preview" ? "Exemple de paramètres" : "Fiche");
    desk.retitle();
    expect(box("peek")!.querySelector("iframe")!.title).toBe("Fiche");
    expect(box("preview")!.querySelector("iframe")!.title).toBe("Exemple de paramètres");
    desk.makeSide();
    expect(box("peek-1")!.querySelector("iframe")!.title).toBe("Fiche");
  });
});

describe("the desk a page finds", () => {
  it("is its own, with no frames, when the page is opened alone", () => {
    const own = findDesk(window);
    expect(findDesk(window)).toBe(own);
    expect(own.exists("panel")).toBe(true);
    expect(own.exists("peek")).toBe(false);
    expect(() => own.makeSide()).toThrow();
    const desk = installDesk(window, new Desk(window));
    expect(findDesk(window)).toBe(desk);
  });
});

describe("the web build's size budget", () => {
  it("passes within it and names what is over", () => {
    const within = { js: 68 * 1024, css: 10.3 * 1024, frenchData: 1.7 * 1024 * 1024, total: 80 * 1024 * 1024 };
    expect(overBudget(within)).toEqual([]);
    expect(overBudget({ ...within, css: 12.5 * 1024 })).toEqual(["css: 12.5 KB > 12.0 KB"]);
    expect(BUDGET.css).toBe(12 * 1024); // 10 KB failed at 1.25.0 (stage 0: 10.3 KB)
  });

  it("measures the French data the app fetches at start", async () => {
    const asked: string[] = [];
    const { loadSnapshot } = await import("../src/load");
    await loadSnapshot(async (path) => (asked.push(path), path.endsWith("s.json") && !path.includes("index") ? [] : {})).catch(() => {});
    expect([...asked].sort()).toEqual([...FRENCH_DATA].sort());
  });
});
