import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { plain } from "./fixtures";

// the real overlay page, its real data, and Tauri replaced by inert stubs
const emitted: { event: string; payload: any }[] = [];
const listeners = new Map<string, (e: { payload: unknown }) => unknown>();
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async (event: string, cb: (e: { payload: unknown }) => unknown) => (listeners.set(event, cb), () => {})), emit: vi.fn((event: string, payload: unknown) => emitted.push({ event, payload })) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
vi.mock("@tauri-apps/plugin-window-state", () => ({ saveWindowState: vi.fn(), StateFlags: { ALL: 63, VISIBLE: 2 } }));
vi.mock("@tauri-apps/api/window", () => {
  const win = {
    show: vi.fn(), hide: vi.fn(), isVisible: vi.fn(async () => true), setSize: vi.fn(), setPosition: vi.fn(), scaleFactor: vi.fn(async () => 1),
    startDragging: vi.fn(), setResizable: vi.fn(async () => {}), onResized: vi.fn(async () => () => {}), onMoved: vi.fn(async () => () => {}), onCloseRequested: vi.fn(async () => () => {}), isMinimized: vi.fn(async () => false),
    outerPosition: vi.fn(async () => ({ x: 1590, y: 40 })), outerSize: vi.fn(async () => ({ width: 320, height: 1000 })),
    innerPosition: vi.fn(async () => ({ x: 1590, y: 40 })), innerSize: vi.fn(async () => ({ width: 320, height: 1000 })),
  };
  const monitor = { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
  return {
    getCurrentWindow: () => win, currentMonitor: vi.fn(async () => monitor), LogicalSize: class {}, LogicalPosition: class {}, PhysicalSize: class {}, PhysicalPosition: class {},
    // the panel asks where the pointer is (main.ts): far away, so the guide's own steps are what is tested
    cursorPosition: vi.fn(async () => ({ x: -1, y: -1 })),
    primaryMonitor: vi.fn(async () => null),
    Window: { getByLabel: vi.fn(async () => win) },
  };
});

const DATA = resolve(__dirname, "../../data");

beforeAll(async () => {
  const html = readFileSync(resolve(__dirname, "../index.html"), "utf-8");
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  vi.stubGlobal("fetch", async (url: string) => {
    try {
      const text = readFileSync(resolve(DATA, url.replace(/^\//, "")), "utf-8");
      return { ok: true, status: 200, json: async () => JSON.parse(text) };
    } catch {
      return { ok: false, status: 404, json: async () => null };
    }
  });
  await import("../src/main");
  await vi.waitFor(() => expect(document.getElementById("status")!.textContent).toBe(""), { timeout: 5000 });
});

/** The handler main.ts gave to `listen(event)` (the Rust side's events, called by hand here). */
function handler(event: string): (e: { payload: unknown }) => unknown {
  return listeners.get(event)!;
}

// a map header as the Windows OCR reads it: the subarea, then the coordinates
const at = (text: string, y: number) => ({ text, x: 8, y, w: 220, h: 18 });
const HEADER = [at("Landes de Sidimote (Gisgoul)", 40), at("-16,19 • Niveau 170", 66)];
const view = () => document.getElementById("view-guide")!;
const click = (id: string) => (document.getElementById(id) as HTMLButtonElement).click();
const last = () => emitted.filter((e) => e.event === "preview:tour").at(-1)!.payload;
const count = () => plain(document.getElementById("tour-count")!.textContent);
const card = () => document.querySelector<HTMLElement>("#guide-steps .guide-step:not([hidden])")!.dataset.step;
/** Clicks « Suivant » until the last step (its button then closes the guide). */
const toLast = () => {
  for (let i = 0; i < 20 && !document.getElementById("guide-skip")!.hidden; i++) click("tour-next");
};

it("has none of the web page's Back button in the installed app: no address told, no « leave » heard", () => {
  expect(emitted.filter((e) => e.event.startsWith("web:"))).toEqual([]);
  expect([...listeners.keys()].filter((event) => event.startsWith("web:"))).toEqual([]);
});

it("opens by itself on the very first use, at its first step, over the monster list", () => {
  expect(view().hidden).toBe(false);
  expect(document.getElementById("view-main")!.hidden).toBe(true);
  expect(card()).toBe("reads");
  expect(plain(document.getElementById("guide-shortcut")!.textContent)).toBe("Ctrl + Maj + D affiche ou masque Dofight, même depuis le jeu.");
  expect(localStorage.getItem("dofight.guide")).toBe("0"); // opened by itself, not seen until the player closes it
  expect(document.activeElement).toBe(document.getElementById("tour-next")); // not the back arrow, which closes it
});

it("shows ✓ once the coordinates and the icon bar are seen in the game, not before", async () => {
  expect(document.getElementById("guide-coords-seen")!.hidden).toBe(true);
  expect(document.getElementById("guide-bar-seen")!.hidden).toBe(true);
  await handler("screen:tick")({ payload: { front: true, lines: HEADER, error: null, bar: "calm" } });
  expect(document.getElementById("guide-coords-seen")!.hidden).toBe(false);
  expect(document.getElementById("guide-bar-seen")!.hidden).toBe(false);
});

it("goes step by step: the setup in the game's corner, then the panel's tour, « C'est parti » at the end", async () => {
  await vi.waitFor(() => expect(count()).toBe("Étape 1 / 4")); // the setup's own count
  expect((document.getElementById("tour-prev") as HTMLButtonElement).disabled).toBe(true);
  expect(document.getElementById("guide-top")!.hidden).toBe(false); // the language and the intro: step 1 only
  expect(last().sel).toBe('.corner-part[data-part="all"]');
  expect(last().html).toContain("/guide/corner-fr.png");
  const corner = last().html;
  // the icon bar, then the coordinates: the corner from its top down (owner, 2026-11-28)
  click("tour-next");
  expect(card()).toBe("bar");
  expect(document.getElementById("guide-top")!.hidden).toBe(true);
  expect(last().sel).toBe('.corner-part[data-part="bar"]');
  expect(last().html).toBe(corner); // the same picture: it loads once
  click("tour-next");
  expect(card()).toBe("coords");
  expect(last().sel).toBe('.corner-part[data-part="coords"]');
  click("tour-next");
  expect(card()).toBe("shortcut");
  expect(last().sel).toBe(".tour-bar");
  expect(plain(last().text)).toBe("Tout le panneau se masque, puis revient avec le même raccourci.");
  // the setup is done: the tour is offered, not imposed (UX review, 2026-12-24)
  expect(count()).toBe("Étape 4 / 4");
  expect(plain(document.getElementById("tour-next")!.textContent)).toBe("Visiter le panneau");
  expect(plain(document.getElementById("guide-skip")!.textContent)).toBe("Commencer sans la visite");
  click("tour-next");
  expect(card()).toBe("tour");
  expect(last().sel).toBe(".tour-search");
  expect(count()).toBe("Étape 1 / 13"); // Torkélonia has them all
  expect(plain(document.getElementById("guide-skip")!.textContent)).toBe("Quitter le tutoriel");
  click("tour-next");
  expect(last().sel).toBe(".tour-filter"); // right after the search, just under it (owner, 2026-11-28)
  for (let i = 0; i < 3; i++) click("tour-next");
  expect(count()).toBe("Étape 5 / 13");
  expect(last().sel).toBe(".roomhead .mech");
  expect(last().html).toContain('class="mech"');
  expect(plain(document.getElementById("tour-text")!.textContent)).toBe(plain(last().text)); // the same text in the panel
  // the open card from its top down, as it is drawn (owner, 2026-11-28): level, HP, AP, MP and resistances together,
  // its states (none on the sample's boss: no step), its badges, then its spells
  click("tour-next");
  expect(last().sel).toContain(".stats");
  expect(last().sel).toContain(".resrow");
  click("tour-next");
  expect(last().sel).toContain(".tags");
  // its summary and its chips, the « Songes » one with them (owner, 2026-12-16)
  click("tour-next");
  expect(last().sel).toBe('.mob.boss[data-open="true"] .detail, .mob.boss[data-open="true"] .mechs');
  expect(plain(last().text)).toBe(plain("Son résumé dit l'essentiel de ce qu'il fait. En dessous, ses pastilles : sa mécanique et « Songes », ce que les Songes changent pour lui. Survole pour un aperçu, clique pour épingler."));
  const boss = document.createElement("div");
  boss.innerHTML = last().html;
  expect(boss.querySelector('.mob.boss[data-open="true"] .mechs .mech.songes')).not.toBeNull();
  click("tour-next");
  expect(last().sel).toContain(".spells");
  expect(document.getElementById("guide-skip")!.hidden).toBe(false);
  toLast();
  expect(count()).toBe("Étape 13 / 13");
  expect(last().sel).toBe(".tour-menu"); // last: where to find the guide again
  expect(document.getElementById("guide-skip")!.hidden).toBe(true);
  expect(plain(document.getElementById("tour-next")!.textContent)).toBe("C'est parti");
  click("tour-prev");
  expect(count()).toBe("Étape 12 / 13");
  expect(last().sel).toBe(".tour-lock"); // the step before: the padlock
  click("tour-prev");
  expect(last().sel).toBe(".tour-gear"); // and before it the gear, the settings
  click("tour-prev");
  expect(last().sel).toBe('.mob[data-open="false"] .mh'); // and the folded monsters before them
  click("tour-next");
  click("tour-next");
  expect(plain(document.getElementById("tour-next")!.textContent)).toBe("Suivant");
});

it("goes to a setting and comes back to the guide, at the same step, with the settings' back arrow", () => {
  click("guide-to-shortcut");
  expect(document.getElementById("view-settings")!.hidden).toBe(false);
  expect(document.getElementById("card-window")!.hidden).toBe(false);
  expect(document.activeElement).toBe(document.getElementById("shortcut"));
  click("back");
  expect(view().hidden).toBe(false);
  expect(count()).toBe("Étape 12 / 13"); // at the same step
  expect(document.activeElement).toBe(document.getElementById("guide-to-shortcut")); // back on the link it left by
});

it("switches language from the guide itself, staying at its step; the game's corner follows", () => {
  (document.querySelector('#guide-lang .lang[data-lang="en"]') as HTMLButtonElement).click();
  expect(plain(document.getElementById("guide-title")!.textContent)).toBe("Getting started");
  expect(document.querySelector('#guide-lang .lang[data-lang="en"]')!.getAttribute("aria-checked")).toBe("true");
  expect(document.querySelector('#guide-lang .lang[data-lang="fr"]')!.getAttribute("aria-checked")).toBe("false");
  expect(count()).toBe("Step 12 of 13");
  for (let i = 0; i < 16; i++) click("tour-prev");
  expect(last().html).toContain("/guide/corner-en.png");
  (document.querySelector('#guide-lang .lang[data-lang="fr"]') as HTMLButtonElement).click();
  expect(plain(document.getElementById("guide-title")!.textContent)).toBe("Bien démarrer");
  expect(last().html).toContain("/guide/corner-fr.png");
});

it("a fight closes it without marking it seen", async () => {
  // straight from the icon bar: the heart (a fight)
  await handler("screen:tick")({ payload: { front: true, lines: HEADER, error: null, bar: "fight" } });
  await vi.waitFor(() => expect(view().hidden).toBe(true));
  expect(localStorage.getItem("dofight.guide")).toBe("0"); // not closed by the player: it opens again next launch
  await handler("screen:tick")({ payload: { front: true, lines: HEADER, error: null, bar: "calm" } });
});

it("hiding the panel (the shortcut, « – ») leaves the guide where it is", async () => {
  click("guide-open");
  const toggle = handler("panel:toggle");
  await toggle({ payload: null });
  await toggle({ payload: null });
  expect(view().hidden).toBe(false);
  expect(document.getElementById("view-main")!.hidden).toBe(true);
});

it("the settings left another way than their back arrow no longer lead back to the guide", () => {
  click("guide-open");
  click("guide-to-reading");
  click("gear"); // the gear closes the settings too: to the list
  expect(view().hidden).toBe(true);
  click("gear"); // later, the settings opened as usual: their back arrow goes to the list
  click("back");
  expect(view().hidden).toBe(true);
  expect(document.getElementById("view-main")!.hidden).toBe(false);
});

it("says when Windows has no French or English reader, and offers to install one", async () => {
  await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
  expect(document.getElementById("guide-ocr")!.hidden).toBe(false);
  expect(document.getElementById("ocr-fix")!.hidden).toBe(false);
});

it("installs the reader for the interface's language, and says how it went", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  const mocked = vi.mocked(invoke);
  const outcomes: Array<[() => Promise<unknown>, string]> = [
    [async () => undefined, "lira l"],
    [async () => Promise.reject("cancelled"), "Installation annulée"],
    [async () => Promise.reject("restart"), "redémarrer ton PC"],
    [async () => Promise.reject("timeout"), "prend trop de temps"],
    [async () => Promise.reject("exit code 2"), "Envoie une suggestion"],
  ];
  for (const [answer, expected] of outcomes) {
    mocked.mockImplementationOnce(answer as never);
    document.getElementById("ocr-install")!.click();
    await vi.waitFor(() => expect(document.getElementById("ocr-msg")!.textContent).toContain(expected));
    expect(mocked).toHaveBeenCalledWith("install_ocr", { lang: "fr" });
    expect((document.getElementById("ocr-install") as HTMLButtonElement).disabled).toBe(false);
  }
});

it("offers the same install inside the guide, which hides the button under the zone line", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  const mocked = vi.mocked(invoke);
  await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
  const fix = document.getElementById("guide-ocr-fix")!;
  expect(fix.hidden).toBe(false);
  let release: () => void = () => {};
  mocked.mockImplementationOnce((() => new Promise<void>((r) => (release = r))) as never);
  fix.querySelector<HTMLButtonElement>(".ocr-install")!.click();
  // while it installs, both buttons wait and both say so
  await vi.waitFor(() => expect(fix.querySelector(".ocr-msg")!.textContent).toContain("Windows PowerShell"));
  expect((document.getElementById("ocr-install") as HTMLButtonElement).disabled).toBe(true);
  release();
  await vi.waitFor(() => expect(document.getElementById("ocr-msg")!.textContent).toContain("installé"));
});

it("says each stage: Windows' prompt, the download with its time, then « installé » as soon as the screen is read", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  const mocked = vi.mocked(invoke);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  try {
    await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
    let release: () => void = () => {};
    mocked.mockImplementationOnce((() => new Promise<void>((r) => (release = r))) as never);
    document.getElementById("ocr-install")!.click();
    const msg = () => document.getElementById("ocr-msg")!;
    expect(msg().textContent).toContain("réponds Oui");
    expect(msg().classList.contains("busy")).toBe(true);
    await handler("ocr:downloading")({ payload: null });
    expect(msg().textContent).toContain("0 s");
    vi.advanceTimersByTime(80_000);
    expect(msg().textContent).toContain("1 min 20 s");
    // Windows makes the reader usable before its install ends: the first reading says it is done
    await handler("screen:tick")({ payload: { front: true, lines: [{ text: "Astrub", x: 0, y: 0, w: 10, h: 10 }], error: null, bar: null } });
    expect(msg().textContent).toContain("lit de nouveau");
    expect(msg().classList.contains("busy")).toBe(false);
    expect(document.getElementById("ocr-fix")!.hidden).toBe(false); // left on screen a moment
    release(); // the install's own end says nothing more
    await vi.runOnlyPendingTimersAsync();
    expect(msg().textContent).toContain("lit de nouveau");
    vi.advanceTimersByTime(8000);
    expect(document.getElementById("ocr-fix")!.hidden).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("says so when Windows reports the install done but still gives Dofight no reader", async () => {
  // the player of 2026-12-14: « OCR install: ok », then « readers: none » at every reading and after a restart
  const { invoke } = await import("@tauri-apps/api/core");
  const mocked = vi.mocked(invoke);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  try {
    await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
    mocked.mockImplementationOnce((async () => undefined) as never);
    document.getElementById("ocr-install")!.click();
    const msg = () => document.getElementById("ocr-msg")!;
    await vi.waitFor(() => expect(msg().textContent).toContain("lira l"));
    vi.advanceTimersByTime(30_000);
    expect(msg().textContent).toContain("ne la donne toujours pas");
    expect(document.getElementById("ocr-fix")!.hidden).toBe(false);
    // the reading coming back later still says it is done
    await handler("screen:tick")({ payload: { front: true, lines: [{ text: "Astrub", x: 0, y: 0, w: 10, h: 10 }], error: null, bar: null } });
    expect(document.getElementById("ocr-fix")!.hidden).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("shows the install with the reading off too, when « Scanner ma sous-zone » finds no reader", async () => {
  await handler("screen:tick")({ payload: { front: true, lines: [{ text: "Astrub", x: 0, y: 0, w: 10, h: 10 }], error: null, bar: null } });
  expect(document.getElementById("ocr-fix")!.hidden).toBe(true);
  const reading = document.getElementById("opt-reading") as HTMLInputElement;
  reading.checked = false;
  reading.dispatchEvent(new Event("change", { bubbles: true }));
  try {
    document.getElementById("scan-go")!.click();
    await vi.waitFor(async () => {
      await handler("screen:scan")({ payload: { lines: [], bar: null, error: "no-ocr", left: 0 } });
      expect(document.getElementById("ocr-fix")!.hidden).toBe(false);
    });
  } finally {
    reading.checked = true;
    reading.dispatchEvent(new Event("change", { bubbles: true }));
  }
});

it("never offers an install on a Mac", async () => {
  const { setPlatform } = await import("../src/i18n");
  await handler("screen:tick")({ payload: { front: true, lines: [{ text: "Astrub", x: 0, y: 0, w: 10, h: 10 }], error: null, bar: null } });
  setPlatform("macos");
  try {
    await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
    expect(document.getElementById("ocr-fix")!.hidden).toBe(true);
    expect(document.getElementById("guide-ocr-fix")!.hidden).toBe(true);
  } finally {
    setPlatform("windows");
  }
});

it("hides the install once something is read (a reader was installed)", async () => {
  await handler("screen:tick")({ payload: { front: true, lines: [], error: "no-ocr", bar: null } });
  await handler("screen:tick")({ payload: { front: true, lines: [{ text: "Astrub", x: 0, y: 0, w: 10, h: 10 }], error: null, bar: null } });
  expect(document.getElementById("ocr-fix")!.hidden).toBe(true);
  expect(document.getElementById("guide-ocr")!.hidden).toBe(true);
});

it("reopens from the menu at its first step, « J'ai compris » at the end; it, back and Escape close it and mark it seen", () => {
  for (const close of ["done", "guide-skip", "guide-back", "escape"]) {
    localStorage.removeItem("dofight.guide");
    click("menu-btn");
    (document.querySelector('#menu [data-go="guide-open"]') as HTMLButtonElement).click();
    expect(view().hidden).toBe(false);
    expect(card()).toBe("reads");
    if (close === "escape") document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    else if (close === "done") {
      toLast();
      expect(plain(document.getElementById("tour-next")!.textContent)).toBe("J'ai compris");
      click("tour-next");
    } else click(close);
    expect(view().hidden).toBe(true);
    expect(document.getElementById("view-main")!.hidden).toBe(false);
    expect(localStorage.getItem("dofight.guide")).toBe("1");
  }
});

it("Dofus closed: the two settings in Dofus say « later », until the game shows them (then ✓)", async () => {
  await handler("screen:tick")({ payload: { front: false, lines: [], error: "no-dofus", bar: null } });
  click("guide-open");
  click("tour-next"); // the coordinates
  const later = () => document.querySelector<HTMLElement>('#guide-steps .guide-step[data-step="coords"] .later')!;
  // already seen in an earlier test this session: the ✓ stays and « later » does not show
  expect(later().hidden).toBe(!document.getElementById("guide-coords-seen")!.hidden);
  click("guide-back");
});

it("opens the whole of what it reads on the website, at its « reads » part", async () => {
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  click("guide-more");
  expect(openUrl).toHaveBeenLastCalledWith("https://dofight.github.io/#reads");
});
