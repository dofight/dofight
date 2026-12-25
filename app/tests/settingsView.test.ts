import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { plain } from "./fixtures";

/** A shortcut button's keys, drawn one by one as keys on Windows (owner, 2026-11-28), read « Ctrl + Maj + F ». */
const caps = (button: Element | null) => [...(button?.querySelectorAll("kbd") ?? [])].map((k) => k.textContent).join(" + ");

// the real overlay page, its real data, and Tauri replaced by inert stubs
const emitted: { event: string; payload: any }[] = [];
const listeners = new Map<string, (e: { payload: unknown }) => unknown>();
// the panel window's own handlers (onMoved…), kept here: mock call histories are cleared between tests
const windowHandlers = new Map<string, () => unknown>();
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async (event: string, cb: (e: { payload: unknown }) => unknown) => (listeners.set(event, cb), () => {})), emit: vi.fn((event: string, payload: unknown) => emitted.push({ event, payload })) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
// the clipboard: what « Copier mes réglages » wrote is what « Coller des réglages » reads
let clipboard = "";
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  readText: vi.fn(async () => clipboard),
  writeText: vi.fn(async (text: string) => void (clipboard = text)),
}));
vi.mock("@tauri-apps/plugin-window-state", () => ({ saveWindowState: vi.fn(), StateFlags: { ALL: 63, VISIBLE: 2 } }));
vi.mock("@tauri-apps/api/window", () => {
  const win = {
    show: vi.fn(), hide: vi.fn(), isVisible: vi.fn(async () => true), setSize: vi.fn(), setPosition: vi.fn(), scaleFactor: vi.fn(async () => 1),
    startDragging: vi.fn(), setResizable: vi.fn(async () => {}), onResized: vi.fn(async () => () => {}), onMoved: vi.fn(async (cb: () => unknown) => (windowHandlers.set("moved", cb), () => {})), onCloseRequested: vi.fn(async () => () => {}), isMinimized: vi.fn(async () => false),
    outerPosition: vi.fn(async () => ({ x: 1590, y: 40 })), outerSize: vi.fn(async () => ({ width: 320, height: 1000 })),
    innerPosition: vi.fn(async () => ({ x: 1590, y: 40 })), innerSize: vi.fn(async () => ({ width: 320, height: 1000 })),
  };
  const monitor = { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
  return {
    getCurrentWindow: () => win, currentMonitor: vi.fn(async () => monitor), LogicalSize: class {}, LogicalPosition: class {}, PhysicalSize: class {}, PhysicalPosition: class {},
    // the panel asks where the pointer is, macOS telling an unfocused window nothing (main.ts): far away, so no preview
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
  localStorage.setItem("dofight.guide", "1"); // the guide (guide.test.ts) stays out of these tests
  await import("../src/main");
  await vi.waitFor(() => expect(document.getElementById("status")!.textContent).toBe(""), { timeout: 5000 });
});

/** The handler main.ts gave to `listen(event)` (the Rust side's events, called by hand here). */
function handler(event: string): (e: { payload: unknown }) => unknown {
  return listeners.get(event)!;
}

it("explains the empty first screen, and says when Dofus is not open", async () => {
  expect(plain(document.getElementById("room")!.textContent)).toContain("Dès que Dofight lit ta sous-zone dans Dofus, ses monstres s'affichent ici.");
  const tick = handler("screen:tick");
  await tick({ payload: { front: false, lines: [], error: "no-dofus", bar: null } });
  expect(plain(document.getElementById("room")!.textContent)).toContain("Dofus n'est pas ouvert.");
  expect(plain(document.getElementById("room")!.textContent)).toContain("passer par la recherche");
});

it("draws the settings button as a stroked gear, like the other title bar icons", () => {
  expect(document.querySelector("#gear svg.ic-gear")).not.toBeNull();
  expect(document.getElementById("gear")!.textContent).toBe("");
});

it("opens the settings view quickly, with the example shown by default; the player can turn it off", () => {
  const started = performance.now();
  (document.getElementById("gear") as HTMLButtonElement).click();
  const elapsed = performance.now() - started;
  expect(document.getElementById("view-settings")!.hidden).toBe(false);
  // on by default
  expect(emitted.filter((e) => e.event === "preview:render").length).toBeGreaterThan(0);
  expect(document.getElementById("eye")!.getAttribute("aria-pressed")).toBe("true");
  (document.getElementById("eye") as HTMLButtonElement).click();
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).preview).toBe(false); // the player's choice is kept
  (document.getElementById("eye") as HTMLButtonElement).click();
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).preview).toBe(true);
  const last = emitted.filter((e) => e.event === "preview:render").at(-1)!;
  expect(plain(last.payload.label)).toBe("Donjon : Tertre du long sommeil");
  // the dungeon's six monsters, and under each Malter its Malterego, a key summon of the summary (« bossSummons »)
  expect(last.payload.html.match(/class="mob(?:(?!summon)[^"])*"/g)).toHaveLength(6);
  expect(last.payload.html.match(/class="mob[^"]* summon"/g)).toHaveLength(5);
  // « Afficher le détail des monstres dans les résultats » off by default: the boss is open (to show the other options), the rest folded
  expect(last.payload.html.match(/data-open="true"/g)).toHaveLength(1);
  expect(last.payload.html).toContain('class="mob boss" data-monster="107" data-open="true"');
  expect(elapsed).toBeLessThan(500);
});

it("toggles a switch quickly", () => {
  const input = document.querySelector<HTMLInputElement>('#view-settings input[data-key="spells"]')!;
  const started = performance.now();
  input.click();
  expect(performance.now() - started).toBeLessThan(500);
  const last = emitted.filter((e) => e.event === "preview:render").at(-1)!;
  expect(last.payload.html).not.toContain('class="spells"');
});

it("moves the opacity slider quickly", () => {
  const slider = document.getElementById("opacity") as HTMLInputElement;
  const started = performance.now();
  for (let i = 0; i < 20; i++) {
    slider.value = String(0.3 + i * 0.03);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }
  expect(performance.now() - started).toBeLessThan(2000);
});

it("groups the window options in their own card; Apparence keeps language, theme, text size and opacity", () => {
  const card = (title: string) => [...document.querySelectorAll("#view-settings .card")].find((c) => plain(c.querySelector("h2")?.textContent) === title)!;
  const names = (c: Element) => [...c.querySelectorAll(".switch .optname label")].map((s) => plain(s.textContent));
  const win = card("Fenêtre et raccourcis");
  expect(names(win)).toEqual(["Verrouiller la position et la taille"]);
  expect(win.querySelector("#shortcut")).not.toBeNull();
  // the search shortcut (global) and the filter one (inside Dofight) next to it (owner, 2026-11-25)
  expect(caps(win.querySelector("#search-shortcut"))).toBe("Ctrl + F");
  expect(caps(win.querySelector("#filter-shortcut"))).toBe("Ctrl + Maj + F");
  // everything that looks at the game sits under the screen reading's own switch (owner, 2026-11-18)
  const reading = card("Lecture de l'écran");
  expect(names(reading)).toEqual(["Suivre ta sous-zone automatiquement", "Ouvrir automatiquement en combat", "Mode Songes automatique", "Masquer hors du jeu"]);
  expect(reading.querySelector('.switch:has([data-key="hideWhenAway"]) .info')).not.toBeNull();
  expect(reading.querySelector(".cardtitle #opt-reading")).not.toBeNull(); // the card's own switch, in its title
  const look = card("Apparence");
  expect(look.querySelector("#lang")).not.toBeNull();
  expect(look.querySelector("#themes")).not.toBeNull();
  expect(look.querySelector("#text-size")).not.toBeNull();
  expect(look.querySelector("#opacity")).not.toBeNull();
  expect(card("Accessibilité")).toBeUndefined();
  expect([...document.querySelectorAll("#opts-kinds .optname")].map((s) => plain(s.textContent))).toEqual(["Archimonstres", "Avis de recherche", "Monstres spéciaux", "Monstres d'événement"]);
  expect(plain(document.querySelector('.switch:has([data-key="expandAll"]) .optname')!.textContent)).toBe("Déplier tous les monstres");
  expect(plain(document.querySelector('.switch:has([data-key="thumbnails"]) .optname')!.textContent)).toBe("Image du monstre");
});

it("shows both languages, with their flags, right on the Langue row", () => {
  const langs = document.getElementById("lang")!;
  expect(langs.hidden).toBe(false);
  expect(langs.querySelectorAll(".lang .flag")).toHaveLength(2);
  expect(document.getElementById("lang-current")).toBeNull();
  expect(langs.closest(".theme-row")).not.toBeNull();
});

it("toggles an option by its name too; its « i » does not", () => {
  const input = document.querySelector<HTMLInputElement>('#view-settings input[data-key="thumbnails"]')!;
  const was = input.checked;
  input.closest(".switch")!.querySelector<HTMLElement>("label")!.click();
  expect(input.checked).toBe(!was);
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).thumbnails).toBe(!was);
  input.closest(".switch")!.querySelector<HTMLElement>("label")!.click();
  expect(input.checked).toBe(was);
  const hide = document.querySelector<HTMLInputElement>('#view-settings input[data-key="hideWhenAway"]')!;
  const before = hide.checked;
  hide.closest(".switch")!.querySelector<HTMLElement>(".info")!.click();
  expect(hide.checked).toBe(before);
});

it("sets the text size (90 to 110 %) on the panel, remembered for the other windows", () => {
  const pick = (size: number) => document.querySelector<HTMLElement>(`#text-size [data-size="${size}"]`)!;
  expect(pick(100).getAttribute("aria-checked")).toBe("true");
  pick(110).click();
  expect(document.documentElement.style.getPropertyValue("--zoom")).toBe("1.1");
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).textSize).toBe(110);
  expect(pick(110).getAttribute("aria-checked")).toBe("true");
  pick(100).click();
  expect(document.documentElement.style.getPropertyValue("--zoom")).toBe("1");
});

it("lists the two kinds of badges under one card (no tips since 2026-11-30)", () => {
  const labels = [...document.querySelectorAll("#opts-badges .switch .optname")].map((s) => s.textContent);
  expect(labels).toEqual(["Danger", "Mécanique"]);
});

it("shows a search result's picture before its name, its kind left to screen readers", () => {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "bouftou";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  const rows = [...document.querySelectorAll("#results .res-item")];
  const monster = rows.find((r) => r.querySelector('.pic img[src*="monsters/"]'))!;
  expect(monster.querySelector(".pic img")!.getAttribute("src")).toContain("icons/monsters/");
  expect(monster.querySelector(".pic .sr-only")!.textContent).toContain("Monstre");
  const dungeon = rows.find((r) => r.querySelector('.pic img[src*="hud/dungeon"]'))!;
  expect(dungeon.querySelector(".pic")!.getAttribute("title")).toBe("Donjon");
  expect(rows.some((r) => r.querySelector(".kind"))).toBe(false); // the word itself took the names' room
  q.value = "";
  q.dispatchEvent(new Event("input", { bubbles: true }));
});

it("opens a monster row on click", async () => {
  (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Royalmouth";
  q.dispatchEvent(new Event("input"));
  (document.querySelector(".res-item") as HTMLElement).click();
  // the first folded monster (the boss is open by default)
  const id = document.querySelector<HTMLElement>('#room .mob[data-open="false"]')!.dataset.monster;
  const head = () => document.querySelector<HTMLElement>(`#room .mob[data-monster="${id}"] .mh`)!;
  const card = () => head().closest<HTMLElement>(".mob")!;
  expect(head().getAttribute("aria-expanded")).toBe("false");
  head().querySelector<HTMLElement>(".mname")!.click();
  expect(head().getAttribute("aria-expanded")).toBe("true");
  expect(card().querySelector(".resrow, .spells")).not.toBeNull();
});

it("shows badges for zone monsters (spell-derived) and a zone summary", async () => {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Solfataré";
  q.dispatchEvent(new Event("input"));
  const res = [...document.querySelectorAll<HTMLElement>(".res-item")];
  res[0].click();
  const card = document.querySelector<HTMLElement>('#room .mob[data-open="false"]')!;
  card.querySelector<HTMLElement>(".mh")!.click();
  expect(document.querySelector("#room .mob .tag")).not.toBeNull();
});

it("moves through the search results with the arrows and opens one with Enter", () => {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Bouftou";
  q.dispatchEvent(new Event("input"));
  const selected = () => document.querySelector("#results [aria-selected='true']")?.id;
  expect(selected()).toBe("res-0");
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  expect(selected()).toBe("res-1");
  expect(q.getAttribute("aria-activedescendant")).toBe("res-1");
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
  expect(selected()).toBe(`res-${document.querySelectorAll("#results .res-item").length - 1}`); // wraps around
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(q.value).toBe("");
  expect(document.querySelector("#room .mob")).not.toBeNull();
});

it("switches the whole interface to English and back from the settings", () => {
  (document.getElementById("gear") as HTMLButtonElement).click();
  const pick = (l: string) => document.querySelector<HTMLElement>(`#lang .lang[data-lang="${l}"]`)!;
  expect(pick("fr").getAttribute("aria-checked")).toBe("true");
  pick("en").click();
  expect(pick("en").getAttribute("aria-checked")).toBe("true");
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).lang).toBe("en");
  expect(document.documentElement.lang).toBe("en");
  expect(document.querySelector("#view-settings .back b")!.textContent).toBe("Settings");
  expect(document.getElementById("q")!.getAttribute("placeholder")).toBe("Monster, subarea or dungeon…");
  const badges = [...document.querySelectorAll("#opts-badges .switch .optname")].map((s) => s.textContent);
  expect(badges).toEqual(["Danger", "Mechanic"]);
  // the switches keep their state when they are written again
  const spells = document.querySelector<HTMLInputElement>('#view-settings input[data-key="spells"]')!;
  expect(spells.checked).toBe(JSON.parse(localStorage.getItem("dofight.settings")!).spells);
  const last = emitted.filter((e) => e.event === "preview:render").at(-1)!;
  expect(last.payload.label).toBe("Dungeon: Tertre du long sommeil");
  expect(document.getElementById("theme-current")!.textContent).toContain("Default");
  expect([...document.querySelectorAll("#report-kind option")].map((o) => o.textContent)).toContain("Dofight bug");
  pick("fr").click();
  expect(document.querySelector("#view-settings .back b")!.textContent).toBe("Paramètres");
  expect(plain(emitted.filter((e) => e.event === "preview:render").at(-1)!.payload.label)).toBe("Donjon : Tertre du long sommeil");
});

it("empties the list when Songe mode is turned on, and waits for a hovered group", () => {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Royalmouth";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  expect(document.querySelectorAll("#room .mob").length).toBeGreaterThan(0);
  const before = document.querySelector("#room .roomhead b")!.textContent;
  const songe = document.getElementById("songe") as HTMLButtonElement;
  songe.click();
  expect(document.querySelectorAll("#room .mob")).toHaveLength(0);
  expect(document.querySelector("#room .songe-wait")?.textContent).toContain("Survole un groupe");
  expect(document.getElementById("songe-reset")!.hidden).toBe(true);
  songe.click(); // off again: no zone was read meanwhile, so the room shown before comes back
  expect(document.querySelector("#room .songe-wait")).toBeNull();
  expect(document.querySelector("#room .roomhead b")!.textContent).toBe(before);
});

it("a monster searched for stays unfolded after « Filtrer les résultats » is cleared and after Songes on and off (review, 2026-11-22)", () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Ogivol Scalarcin";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  const hit = [...document.querySelectorAll<HTMLElement>("#results .res-item")].find((r) => r.textContent?.includes("Ogivol Scalarcin"))!;
  hit.click();
  const open = () => document.querySelector<HTMLElement>("#room .mob")!;
  expect(plain(open().querySelector(".mname")?.textContent)).toBe("Ogivol Scalarcin");
  expect(open().dataset.open).toBe("true");
  const find = document.getElementById("find-q") as HTMLInputElement;
  find.value = "o";
  find.dispatchEvent(new Event("input", { bubbles: true }));
  find.value = "";
  find.dispatchEvent(new Event("input", { bubbles: true }));
  expect(plain(open().querySelector(".mname")?.textContent)).toBe("Ogivol Scalarcin");
  expect(open().dataset.open).toBe("true");
  const songe = document.getElementById("songe") as HTMLButtonElement;
  songe.click();
  songe.click();
  expect(plain(open().querySelector(".mname")?.textContent)).toBe("Ogivol Scalarcin");
  expect(open().dataset.open).toBe("true");
});

it("counts the monsters the filter keeps, and says right under it when none matches (UX review, 2026-12-24)", () => {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Repaire de Skeunk";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  [...document.querySelectorAll<HTMLElement>("#results .res-item")].find((r) => r.textContent?.includes("Repaire de Skeunk"))!.click();
  const find = document.getElementById("find-q") as HTMLInputElement;
  const filter = (text: string) => {
    find.value = text;
    find.dispatchEvent(new Event("input", { bubbles: true }));
    return plain(document.getElementById("find-count")!.textContent);
  };
  const count = (text: string) => [filter(text), document.querySelectorAll("#room .mob").length] as const;
  expect(count("Rubise")[0]).toMatch(/^(1 monstre|[2-9] monstres)$/);
  const [many, rows] = count("e");
  expect(rows).toBeGreaterThan(1);
  expect(many).toBe(`${rows} monstres`);
  expect(filter("zzzz")).toBe("0 monstre");
  expect(document.querySelector("#room .room")!.firstElementChild!.textContent).toBe("Aucun monstre de la liste ne correspond.");
  filter("");
});

it("folds « + N autres sorts » back once the filter that opened it is cleared; one the player opened stays (review, 2026-11-27)", async () => {
  // the spells shown (a test before may have turned them off)
  const spellsOpt = document.getElementById("opt-spells") as HTMLInputElement;
  const spellsWere = spellsOpt.checked;
  if (!spellsWere) spellsOpt.click();
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Repaire de Skeunk";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  [...document.querySelectorAll<HTMLElement>("#results .res-item")].find((r) => r.textContent?.includes("Repaire de Skeunk"))!.click();
  // Rubise's card unfolded (a folded card draws no spells); the list is drawn again each time
  const unfold = () => {
    const rubise = [...document.querySelectorAll<HTMLElement>("#room .mob")].find((m) => plain(m.querySelector(".mname")?.textContent) === "Rubise")!;
    if (rubise.dataset.open !== "true") rubise.querySelector<HTMLElement>(".mh")!.click();
  };
  unfold();
  const more = () => document.querySelector<HTMLDetailsElement>("#room details.spmore")!;
  expect(more()).not.toBeNull(); // Rubise has more than 6 spells
  const monster = more().dataset.monster!;
  const folded = more().querySelector(".spn")!.textContent!;
  const find = document.getElementById("find-q") as HTMLInputElement;
  const filter = async (text: string) => {
    find.value = text;
    find.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0)); // « toggle » comes as a task of its own
  };
  await filter(folded);
  const mine = () => document.querySelector<HTMLDetailsElement>(`#room details.spmore[data-monster="${monster}"]`)!;
  expect(mine().open).toBe(true); // the match is shown
  await filter("");
  unfold();
  expect(mine().open).toBe(false); // the filter opened it, not the player
  // opened by the player: kept across a redraw
  mine().open = true;
  await new Promise((r) => setTimeout(r, 0));
  await filter("x");
  await filter("");
  unfold();
  expect(mine().open).toBe(true);
  mine().open = false;
  await new Promise((r) => setTimeout(r, 0));
  if (!spellsWere) spellsOpt.click();
});

it("opens the suggestion from the bottom of the results, about the room shown; the subject can be searched", () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const shown = document.querySelector("#room .roomhead b, #room .roomhead h2")?.textContent ?? "";
  document.querySelector<HTMLElement>("#room .suggest")!.click();
  expect(document.getElementById("view-report")!.hidden).toBe(false);
  const subject = document.getElementById("report-subject") as HTMLInputElement;
  expect(subject.value).not.toBe("");
  expect(shown).toContain(subject.value);
  // the title never names the subject (its field does)
  expect(document.getElementById("report-title")!.textContent).toBe("Suggestion");
  expect(plain(document.querySelector('label[for="report-subject"]')!.textContent)).toBe("Sujet (facultatif)");
  expect(plain(document.getElementById("report-hint")!.textContent)).toContain("Envoyé anonymement");
  // a counter once the text nears its 1000 characters
  const text = document.getElementById("report-text") as HTMLTextAreaElement;
  text.value = "x".repeat(500);
  text.dispatchEvent(new Event("input", { bubbles: true }));
  expect(document.getElementById("report-count")!.textContent).toBe("");
  text.value = "x".repeat(850);
  text.dispatchEvent(new Event("input", { bubbles: true }));
  expect(plain(document.getElementById("report-count")!.textContent)).toContain("850 / 1000");
  text.value = "";
  text.dispatchEvent(new Event("input", { bubbles: true }));
  // another subject, from the search
  subject.value = "Tofu Royal";
  subject.dispatchEvent(new Event("input", { bubbles: true }));
  const pick = [...document.querySelectorAll<HTMLElement>("#report-subject-list button")].find((b) => b.textContent!.includes("Tofu Royal"))!;
  pick.click();
  expect(subject.value).toBe("Tofu Royal");
  expect(document.getElementById("report-subject-list")!.hidden).toBe(true);
  // no subject: a general suggestion
  subject.value = "";
  subject.dispatchEvent(new Event("input", { bubbles: true }));
  expect(document.getElementById("report-title")!.textContent).toBe("Suggestion");
  (document.getElementById("report-cancel") as HTMLButtonElement).click();
  expect(document.getElementById("view-main")!.hidden).toBe(false);
});

it("closes the suggestion page with Escape, like the settings, but never drops a typed text", () => {
  (document.getElementById("report-app") as HTMLButtonElement).click();
  expect(document.getElementById("view-report")!.hidden).toBe(false);
  const text = document.getElementById("report-text") as HTMLTextAreaElement;
  text.value = "Le boss retire aussi des PM";
  text.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.getElementById("view-report")!.hidden).toBe(false);
  text.value = "";
  text.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.getElementById("view-report")!.hidden).toBe(true);
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
});

it("says a failed sending in words; the raw error goes to the diagnostic log only", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  (document.getElementById("report-app") as HTMLButtonElement).click();
  const text = document.getElementById("report-text") as HTMLTextAreaElement;
  text.value = "Un message assez long";
  vi.mocked(invoke).mockImplementation(async (cmd: string) => {
    if (cmd === "send_report") throw "http-500";
    return [];
  });
  (document.getElementById("report-send") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(plain(document.getElementById("report-status")!.textContent)).toBe("Envoi impossible. Réessaie plus tard."));
  vi.mocked(invoke).mockImplementation(async () => []);
  (document.getElementById("report-cancel") as HTMLButtonElement).click();
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
});

it("copies the travel command; the button says « Copié » for 1 s", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  // the copy goes through the clipboard plugin, not navigator.clipboard: the web one needs the document focused and
  // the panel never takes the focus on macOS (main.ts)
  clipboard = "";
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Cour du Bouftou Royal";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  vi.useFakeTimers();
  const button = document.querySelector<HTMLElement>("#room .travel")!;
  const text = button.querySelector(".lbl")!.textContent;
  button.click();
  await vi.waitFor(() => expect(button.querySelector(".lbl")!.textContent).toBe("Copié"));
  expect(clipboard.startsWith("/travel ")).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(button.querySelector(".lbl")!.textContent).toBe(text);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("announces « Aucun résultat » in the status line, not inside the list", () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "zzzzqqq";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  expect(document.getElementById("results")!.innerHTML).toBe("");
  expect(plain(document.getElementById("status")!.textContent)).toBe("Aucun résultat pour « zzzzqqq »");
  q.value = "";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  expect(document.getElementById("status")!.textContent).toBe("");
});

it("quits at once on the × of the title bar, with no confirmation", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  vi.mocked(invoke).mockClear();
  (document.getElementById("quit") as HTMLButtonElement).click();
  expect(invoke).toHaveBeenCalledWith("quit");
  expect(document.getElementById("quit-confirm")).toBeNull();
});

it("pins a mechanic's sheet on a click, with its guide link; a second click or Escape closes it", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Torkélonia";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const chip = document.querySelector<HTMLButtonElement>("#room .mech")!;
  expect(chip).not.toBeNull();
  vi.useFakeTimers();
  chip.click();
  vi.runAllTimers();
  vi.useRealTimers();
  expect(chip.getAttribute("aria-expanded")).toBe("true");
  // sent once the width of the window it goes beside is known (the sheet is laid out at it)
  const sheet = await vi.waitFor(() => {
    const r = emitted.filter((e) => e.event === "peek:render").at(-1);
    expect(r).toBeDefined();
    return r!;
  });
  expect(sheet.payload.html).toContain('class="guide"');
  expect(sheet.payload.fit).toBe(320);
  chip.click();
  expect(chip.getAttribute("aria-expanded")).toBe("false");
  chip.click();
  expect(chip.getAttribute("aria-expanded")).toBe("true");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(chip.getAttribute("aria-expanded")).toBe("false");
});

it("opens the boss of a dungeon by default, like the settings' example; the others stay folded", () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const open = [...document.querySelectorAll<HTMLElement>('#room .mob[data-open="true"]')];
  expect(open.map((m) => m.classList.contains("boss"))).toEqual([true]);
  expect(document.querySelectorAll('#room .mob[data-open="false"]').length).toBeGreaterThan(0);
});

it("« Lecture de l'écran » off: the options go off and grey, Rust stops capturing, Songe says why", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  const reading = document.getElementById("opt-reading") as HTMLInputElement;
  const saved = () => JSON.parse(localStorage.getItem("dofight.settings")!);
  const options = ["fromHeader", "autoFight", "autoSonge", "hideWhenAway"].map((k) => document.getElementById(`opt-${k}`) as HTMLInputElement);
  expect(reading.checked).toBe(true);
  vi.mocked(invoke).mockClear();
  reading.checked = false;
  reading.dispatchEvent(new Event("change", { bubbles: true }));
  expect(invoke).toHaveBeenCalledWith("set_reading", { on: false });
  expect(saved()).toMatchObject({ reading: false, fromHeader: false, autoSonge: false, autoFight: false, songe: false });
  for (const input of options) {
    expect(input.checked).toBe(false);
    expect(input.disabled).toBe(true);
    expect(plain(input.closest(".switch")!.getAttribute("title"))).toBe("Active « Lecture de l'écran » pour changer cette option");
  }
  expect((document.getElementById("reference") as HTMLSelectElement).disabled).toBe(false); // « Scanner ma sous-zone » reads that window
  expect(plain(document.getElementById("zone")!.textContent)).toBe("Lecture de l'écran coupée (Paramètres)");
  await handler("screen:tick")({ payload: { front: true, lines: [], error: "off", bar: null } });
  (document.getElementById("back") as HTMLButtonElement).click();
  // Songe: dimmed, and a click leaves it off with the reason and a way to the switch
  const songe = document.getElementById("songe") as HTMLButtonElement;
  expect(songe.classList.contains("off")).toBe(true);
  vi.mocked(invoke).mockClear();
  songe.click();
  expect(saved().songe).toBe(false);
  expect(songe.getAttribute("aria-pressed")).toBe("false");
  expect(invoke).not.toHaveBeenCalledWith("set_songe", expect.anything());
  expect(invoke).not.toHaveBeenCalledWith("set_reading", expect.anything());
  expect(document.getElementById("songe-off")!.hidden).toBe(false);
  (document.getElementById("songe-off-go") as HTMLButtonElement).click();
  expect(document.getElementById("view-settings")!.hidden).toBe(false);
  expect(document.activeElement).toBe(reading);
  // on again: exactly the options that were on come back, Songe stays off
  vi.mocked(invoke).mockClear();
  reading.checked = true;
  reading.dispatchEvent(new Event("change", { bubbles: true }));
  expect(invoke).toHaveBeenCalledWith("set_reading", { on: true });
  expect(saved()).toMatchObject({ reading: true, fromHeader: true, autoSonge: true, autoFight: true, hideWhenAway: false, songe: false, readingBefore: [] });
  for (const input of options) expect(input.disabled).toBe(false);
  expect(songe.classList.contains("off")).toBe(false);
  expect(plain(document.getElementById("zone")!.textContent)).toBe("");
  (document.getElementById("back") as HTMLButtonElement).click();
});

it("the four options off one by one: the switch stays on, the capture stops quietly, Songe still works", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  const reading = document.getElementById("opt-reading") as HTMLInputElement;
  const flip = (key: string, on: boolean) => {
    const input = document.getElementById(`opt-${key}`) as HTMLInputElement;
    input.checked = on;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  vi.mocked(invoke).mockClear();
  for (const key of ["fromHeader", "autoSonge", "autoFight", "hideWhenAway"]) flip(key, false);
  expect(reading.checked).toBe(true);
  expect(invoke).toHaveBeenCalledWith("set_reading", { on: false }); // nothing uses the capture
  await handler("screen:tick")({ payload: { front: true, lines: [], error: "off", bar: null } });
  expect(plain(document.getElementById("zone")!.textContent)).toBe(""); // the switch is on: nothing is « coupée »
  (document.getElementById("back") as HTMLButtonElement).click();
  const songe = document.getElementById("songe") as HTMLButtonElement;
  expect(songe.classList.contains("off")).toBe(false);
  vi.mocked(invoke).mockClear();
  songe.click();
  expect(songe.getAttribute("aria-pressed")).toBe("true");
  expect(invoke).toHaveBeenCalledWith("set_songe", { on: true });
  expect(invoke).toHaveBeenCalledWith("set_reading", { on: true });
  songe.click();
  (document.getElementById("gear") as HTMLButtonElement).click();
  for (const key of ["fromHeader", "autoSonge", "autoFight"]) flip(key, true);
  (document.getElementById("back") as HTMLButtonElement).click();
});

it("« Lecture de l'écran » turned off with only Songe on: one click is enough", async () => {
  const saved = () => JSON.parse(localStorage.getItem("dofight.settings")!);
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  const flip = (id: string, on: boolean) => {
    const input = document.getElementById(id) as HTMLInputElement;
    input.checked = on;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  for (const key of ["fromHeader", "autoSonge", "autoFight", "hideWhenAway"]) flip(`opt-${key}`, false);
  (document.getElementById("back") as HTMLButtonElement).click();
  (document.getElementById("songe") as HTMLButtonElement).click();
  expect(saved().songe).toBe(true);
  (document.getElementById("gear") as HTMLButtonElement).click();
  flip("opt-reading", false);
  expect(saved()).toMatchObject({ reading: false, songe: false });
  expect((document.getElementById("opt-reading") as HTMLInputElement).checked).toBe(false);
  flip("opt-reading", true);
  for (const key of ["fromHeader", "autoSonge", "autoFight"]) flip(`opt-${key}`, true);
  (document.getElementById("back") as HTMLButtonElement).click();
});

it("settings cards fold: folded at first, a click on a title unfolds it (remembered), the switch keeps its click", () => {
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  const cards = ["reading", "display", "window", "look", "diagnostic"];
  // localStorage was empty at launch: every card started folded
  for (const card of cards) expect(document.querySelector(`.card[data-card="${card}"] .fold`)!.getAttribute("aria-expanded")).toBe(localStorage.getItem("dofight.cards")?.includes(`"${card}":true`) ? "true" : "false");
  const head = document.querySelector<HTMLElement>('.card[data-card="window"] h2')!;
  const body = document.getElementById("card-window")!;
  const was = body.hidden;
  head.click();
  expect(body.hidden).toBe(!was);
  expect(JSON.parse(localStorage.getItem("dofight.cards")!).window).toBe(was);
  (document.querySelector('.card[data-card="window"] .fold') as HTMLButtonElement).click();
  expect(body.hidden).toBe(was);
  // the reading switch in a title: it switches, it does not fold
  const reading = document.getElementById("card-reading")!;
  const folded = reading.hidden;
  (document.getElementById("opt-reading") as HTMLInputElement).click();
  expect(reading.hidden).toBe(folded);
  (document.getElementById("opt-reading") as HTMLInputElement).click();
  expect((document.getElementById("opt-reading") as HTMLInputElement).checked).toBe(true);
  // « Aperçu » sits in the « Affichage » title, and its click does not fold the card
  const eye = document.getElementById("eye") as HTMLButtonElement;
  expect(eye.closest('.card[data-card="display"] .cardhead')).not.toBeNull();
  const display = document.getElementById("card-display")!;
  const displayFolded = display.hidden;
  eye.click();
  expect(display.hidden).toBe(displayFolded);
  eye.click();
  // the guide, the suggestion, the Discord and the support are the ☰ menu's alone (owner, 2026-12-25)
  for (const id of ["guide-open", "report-app", "discord", "support"]) expect(document.getElementById(id)!.closest("#menu"), id).not.toBeNull();
  expect(document.getElementById("version")!.closest("#view-settings")).not.toBeNull();
  (document.getElementById("back") as HTMLButtonElement).click();
});

it("× does nothing while an update downloads or installs", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  document.getElementById("update")!.hidden = false;
  document.getElementById("update-bar")!.hidden = false;
  vi.mocked(invoke).mockClear();
  (document.getElementById("quit") as HTMLButtonElement).click();
  expect(invoke).not.toHaveBeenCalledWith("quit");
  document.getElementById("update")!.hidden = true;
});

it("copies the settings as text and pastes them back (another PC): the theme comes back, the character stays", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async (t: string) => void (clipboard = t)) }, configurable: true });
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  const saved = () => JSON.parse(localStorage.getItem("dofight.settings")!);
  const before = saved();
  (document.getElementById("settings-export") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(clipboard).toContain('"dofight":"settings"'));
  expect(plain(document.getElementById("backup-status")!.textContent)).toContain("Paramètres copiés");
  // another PC: other settings, then the paste
  const exported = JSON.parse(clipboard);
  clipboard = JSON.stringify({ ...exported, settings: { ...exported.settings, theme: "bonta", textSize: 90 } });
  (document.getElementById("settings-import") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(saved().theme).toBe("bonta"));
  expect(saved().textSize).toBe(90);
  expect(saved().referenceWindow).toBe(before.referenceWindow);
  expect(plain(document.getElementById("backup-status")!.textContent)).toBe("Paramètres appliqués.");
  // not Dofight's settings: nothing changes, and the reason is said
  clipboard = "bonjour";
  (document.getElementById("settings-import") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(plain(document.getElementById("backup-status")!.textContent)).toContain("ne contient pas de paramètres Dofight"));
  expect(saved().theme).toBe("bonta");
  // back as it was, for the other tests
  clipboard = JSON.stringify({ ...exported });
  (document.getElementById("settings-import") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(saved().theme).toBe(before.theme));
  (document.getElementById("back") as HTMLButtonElement).click();
});

it("locks the panel's position and size from the padlock, and the settings switch follows", async () => {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow() as unknown as { setResizable: ReturnType<typeof vi.fn>; startDragging: ReturnType<typeof vi.fn> };
  const lock = document.getElementById("lock")!;
  expect(lock.getAttribute("aria-pressed")).toBe("false");
  lock.click();
  expect(lock.getAttribute("aria-pressed")).toBe("true");
  expect(lock.title).toContain("Déverrouiller");
  expect(win.setResizable).toHaveBeenLastCalledWith(false);
  expect((document.getElementById("opt-locked") as HTMLInputElement).checked).toBe(true);
  // locked: a press and a move on the panel no longer moves the window
  win.startDragging.mockClear();
  const room = document.getElementById("room")!;
  room.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, screenX: 0, screenY: 0 }));
  room.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, screenX: 20, screenY: 0 }));
  expect(win.startDragging).not.toHaveBeenCalled();
  lock.click();
  expect(win.setResizable).toHaveBeenLastCalledWith(true);
  expect(lock.getAttribute("aria-pressed")).toBe("false");
});

it("clears « Filtrer les résultats » when a new search result is opened", () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const find = document.getElementById("find-q") as HTMLInputElement;
  find.value = "pousse";
  find.dispatchEvent(new Event("input", { bubbles: true }));
  q.value = "Cour du Bouftou Royal";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  expect(find.value).toBe("");
  expect(document.querySelectorAll("#room .mob").length).toBeGreaterThan(1);
});

it("pins a spell's sheet beside the panel on a click, not inside the card; a second click closes it", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  const spells = document.querySelector<HTMLInputElement>('#view-settings input[data-key="spells"]')!;
  if (!spells.checked) {
    spells.checked = true; // an earlier test turned the spells off
    spells.dispatchEvent(new Event("change", { bubbles: true }));
  }
  q.value = "Cour du Bouftou Royal";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  if (!document.querySelector("#room .sp")) document.querySelector<HTMLElement>("#room .mob .mh")!.click(); // unfold one
  const sp = document.querySelector<HTMLElement>("#room .sp")!;
  emitted.length = 0;
  sp.click();
  await vi.waitFor(() => expect(emitted.some((e) => e.event === "peek:render" && /class="sheet|spell/.test(String(e.payload?.html)))).toBe(true));
  expect(sp.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector("#room .mob .sheet")).toBeNull(); // nothing opens inside the card
  sp.click();
  expect(sp.getAttribute("aria-pressed")).toBe("false");
});

it("a pinned sheet stays when the list scrolls; only a click closes it (owner, 2026-11-28)", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Bouftou Royal";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  if (!document.querySelector("#room .sp")) document.querySelector<HTMLElement>("#room .mob .mh")!.click(); // unfold one
  const sp = document.querySelector<HTMLElement>("#room .sp")!;
  sp.click();
  expect(sp.getAttribute("aria-pressed")).toBe("true");
  document.getElementById("main-body")!.dispatchEvent(new Event("scroll"));
  expect(document.querySelector<HTMLElement>(`#room .sp[data-spell="${sp.dataset.spell}"]`)!.getAttribute("aria-pressed")).toBe("true");
  document.querySelector<HTMLElement>(`#room .sp[data-spell="${sp.dataset.spell}"]`)!.click();
  expect(document.querySelector<HTMLElement>(`#room .sp[data-spell="${sp.dataset.spell}"]`)!.getAttribute("aria-pressed")).toBe("false");
});

it("« Comment y aller » stays open through a redraw and a scroll, and closes on the player's next action (owner, 2026-11-20)", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const access = await vi.waitFor(() => document.querySelector<HTMLElement>("#room .access")!);
  access.click();
  const render = await vi.waitFor(() => {
    const r = emitted.filter((e) => e.event === "peek:render").at(-1)!;
    expect(r.payload.html).toContain("access-sheet");
    return r;
  });
  await handler("peek:size")({ payload: { token: render.payload.token, height: 300, label: "peek" } }); // the sheet is shown
  const hide = (await (await import("@tauri-apps/api/window")).Window.getByLabel("peek"))!.hide as unknown as { mock: { calls: unknown[] } };
  const before = hide.mock.calls.length;
  // the zone read while travelling redraws the list, which scrolls it: the sheet stays
  document.getElementById("main-body")!.dispatchEvent(new Event("scroll"));
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  await new Promise((r) => setTimeout(r, 50));
  expect(hide.mock.calls.length).toBe(before);
  // the player clicks in Dofight: it closes
  document.getElementById("view-main")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await vi.waitFor(() => expect(hide.mock.calls.length).toBeGreaterThan(before));
});

it("search and filter shortcuts work inside Dofight, set in Fenêtre, never registered globally (owner, 2026-11-25)", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const press = (code: string, mods: KeyboardEventInit = {}) =>
    document.dispatchEvent(new KeyboardEvent("keydown", { code, key: code === "Backspace" ? "Backspace" : code.replace("Key", "").toLowerCase(), bubbles: true, cancelable: true, ...mods }));
  // Ctrl+F: the cursor in the search box
  (document.activeElement as HTMLElement | null)?.blur();
  press("KeyF", { ctrlKey: true });
  expect(document.activeElement).toBe(document.getElementById("q"));
  // changing one in the settings registers nothing global
  vi.mocked(invoke).mockClear();
  document.getElementById("gear")?.click();
  (document.getElementById("search-shortcut") as HTMLButtonElement).click();
  press("KeyG", { ctrlKey: true });
  await vi.waitFor(() => expect(caps(document.getElementById("search-shortcut"))).toBe("Ctrl + G"));
  expect(vi.mocked(invoke).mock.calls.some(([cmd]) => String(cmd).startsWith("set_shortcut"))).toBe(false);
  // Backspace turns one off, a combination another Dofight shortcut uses is refused
  (document.getElementById("filter-shortcut") as HTMLButtonElement).click();
  press("Backspace");
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem("dofight.settings") ?? "{}").filterShortcut).toBe(""));
  (document.getElementById("filter-shortcut") as HTMLButtonElement).click();
  press("KeyG", { ctrlKey: true });
  await vi.waitFor(() => expect(plain(document.getElementById("filter-shortcut-hint")!.textContent)).toContain("Ctrl + G"));
  // the defaults back
  (document.getElementById("search-shortcut") as HTMLButtonElement).click();
  press("KeyF", { ctrlKey: true });
  await vi.waitFor(() => expect(caps(document.getElementById("search-shortcut"))).toBe("Ctrl + F"));
  (document.getElementById("filter-shortcut") as HTMLButtonElement).click();
  press("KeyF", { ctrlKey: true, shiftKey: true });
  await vi.waitFor(() => expect(caps(document.getElementById("filter-shortcut"))).toBe("Ctrl + Maj + F"));
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
});

it("hides the settings' example from its own title bar, as the card's eye does (owner, 2026-11-26)", async () => {
  if (document.getElementById("view-settings")!.hidden) (document.getElementById("gear") as HTMLButtonElement).click();
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).preview).toBe(true);
  await handler("preview:hide")({ payload: null });
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem("dofight.settings")!).preview).toBe(false));
  expect(document.getElementById("eye")!.getAttribute("aria-pressed")).toBe("false"); // the card says it too
  (document.getElementById("eye") as HTMLButtonElement).click(); // back with the card's eye, as before
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).preview).toBe(true);
  // the button itself, in the example window's bar, named in both languages
  const page = readFileSync("preview.html", "utf8");
  expect(page).toMatch(/<button id="preview-hide" class="tb"[^>]*data-i18n-title="preview.hide"/);
});

it("a preview from the settings' example window stays while the pointer is on that window (owner, 2026-11-25)", async () => {
  // the pointer is outside the panel (the mock puts it far away): over the example window, not the panel
  emitted.length = 0;
  await handler("preview:peek")({ payload: { mechanic: "bonbombs", top: 10 } });
  const render = await vi.waitFor(() => {
    const r = emitted.find((e) => e.event === "peek:render");
    expect(r).toBeDefined();
    return r!;
  });
  await handler("peek:size")({ payload: { token: (render.payload as { token: number }).token, height: 200, label: "peek" } });
  const hide = (await (await import("@tauri-apps/api/window")).Window.getByLabel("peek"))!.hide as unknown as { mock: { calls: unknown[] } };
  const before = hide.mock.calls.length;
  await new Promise((r) => setTimeout(r, 400)); // several of the panel's pointer looks (every 120 ms)
  expect(hide.mock.calls.length).toBe(before);
  await handler("preview:peek")({ payload: null }); // the pointer leaves the example: it goes
});

it("a boss's « Songes » chip in the settings' example previews its Aberration (Fable, 2026-12-16)", async () => {
  emitted.length = 0;
  await handler("preview:peek")({ payload: { songes: 6654, top: 10 } });
  const render = await vi.waitFor(() => {
    const r = emitted.find((e) => e.event === "peek:render");
    expect(r).toBeDefined();
    return r!;
  });
  expect((render.payload as { html: string }).html).toContain("songes-sheet");
  await handler("preview:peek")({ payload: null });
});

it("« Comment y aller » previews on hover, unpinned (owner, 2026-11-25)", async () => {
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const access = await vi.waitFor(() => document.querySelector<HTMLElement>("#room .access")!);
  emitted.length = 0;
  access.dispatchEvent(new Event("pointerover", { bubbles: true }));
  await vi.waitFor(() => expect(emitted.find((e) => e.event === "peek:render")?.payload).toMatchObject({ pinned: false, to: "peek" }), { timeout: 1000 });
  document.getElementById("room")!.dispatchEvent(new Event("pointerleave"));
});

it("a pinned sheet dragged away stays, and the next sheet goes to a new side window (owner, 2026-11-20)", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  if (!document.getElementById("view-settings")!.hidden) (document.getElementById("back") as HTMLButtonElement).click();
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = "Antre du Korriandre";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLElement>("#results .res-item")!.click();
  const access = await vi.waitFor(() => document.querySelector<HTMLElement>("#room .access")!);
  emitted.length = 0;
  access.click();
  const render = await vi.waitFor(() => {
    const r = emitted.find((e) => e.event === "peek:render");
    expect(r).toBeDefined();
    return r!;
  });
  expect(render.payload).toMatchObject({ pinned: true, to: "peek" });
  await handler("peek:size")({ payload: { token: render.payload.token, height: 300, label: "peek" } });
  // a pinned sheet is shown resizable (its edges detach it, owner 2026-11-24), then told it is placed: from then on a
  // new size is the player's
  expect(invoke).toHaveBeenCalledWith("side_show", { label: "peek", resizable: true });
  expect(emitted.find((e) => e.event === "peek:placed")?.payload).toEqual({ token: render.payload.token, to: "peek" });
  const hide = (await (await import("@tauri-apps/api/window")).Window.getByLabel("peek"))!.hide as unknown as { mock: { calls: unknown[] } };
  const before = hide.mock.calls.length;
  // the player drags it away: a new side window is made for the next sheet (Rust names it)
  vi.mocked(invoke).mockImplementationOnce(async () => "peek-1");
  await handler("peek:detach")({ payload: { label: "peek" } });
  expect(invoke).toHaveBeenCalledWith("side_window");
  // the player's next click in Dofight leaves the detached sheet
  document.getElementById("view-main")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 50));
  expect(hide.mock.calls.length).toBe(before);
  // the next sheet waits for the new window, then goes to it
  emitted.length = 0;
  access.click();
  await new Promise((r) => setTimeout(r, 50));
  expect(emitted.some((e) => e.event === "peek:render")).toBe(false);
  await handler("peek:ready")({ payload: { label: "peek-1" } });
  await vi.waitFor(() => expect(emitted.find((e) => e.event === "peek:render")?.payload).toMatchObject({ to: "peek-1", pinned: true }));
});

it("dev builds: Diagnostic has a switch that outlines the areas read in red (owner, 2026-11-20)", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  const row = document.getElementById("debug-areas-row")!;
  expect(row.hidden).toBe(false); // vitest runs as a dev build
  const box = document.getElementById("debug-areas") as HTMLInputElement;
  box.checked = true;
  box.dispatchEvent(new Event("change"));
  expect(invoke).toHaveBeenCalledWith("set_debug_areas", { on: true });
});

it("saves the panel's place from Rust on the main thread after a move, never through the plugin's call (a deadlock on macOS)", async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  const { saveWindowState } = await import("@tauri-apps/plugin-window-state");
  const moved = windowHandlers.get("moved")!;
  vi.mocked(invoke).mockClear();
  vi.useFakeTimers();
  try {
    moved();
    vi.advanceTimersByTime(400);
  } finally {
    vi.useRealTimers();
  }
  expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "save_geometry")).toBe(true);
  expect(saveWindowState).not.toHaveBeenCalled();
});
