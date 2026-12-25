import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootWebPanel, dataIn, searchAndPick, seen, type Booted } from "./webPage";

// The panel as the web version shows it, opened by a link to a dungeon, over settings saved with the reading and the
// Songes mode on: none of it may come back (owner, 2026-12-14).
vi.stubEnv("VITE_WEB", "1");
vi.mock("@tauri-apps/api/core", () => import("../src/web/tauri/core"));
vi.mock("@tauri-apps/api/event", () => import("../src/web/tauri/event"));
vi.mock("@tauri-apps/api/app", () => import("../src/web/tauri/app"));
vi.mock("@tauri-apps/api/window", () => import("../src/web/tauri/window"));
vi.mock("@tauri-apps/plugin-updater", () => import("../src/web/tauri/updater"));
vi.mock("@tauri-apps/plugin-process", () => import("../src/web/tauri/process"));
vi.mock("@tauri-apps/plugin-opener", () => import("../src/web/tauri/opener"));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => import("../src/web/tauri/clipboard"));

const SAVED = { reading: true, songe: true, autoSonge: true, fromHeader: true, autoFight: true, opacity: 0.3, referenceWindow: "Perso", locked: false };
let booted: Booted;
const $ = (id: string) => document.getElementById(id);

beforeAll(async () => {
  booted = await bootWebPanel({ settings: SAVED, search: "?d=1" });
  await dataIn();
});

describe("the web version hides what only the installed app does", () => {
  it("shows no Songes button, zone line, scan, OCR install, guide, report or window button, whatever is saved", () => {
    for (const id of ["songe", "zone", "scan", "scan-go", "songe-off", "ocr-fix", "songe-reset", "backzone", "lock", "hide", "quit", "guide-open", "report-app", "view-guide", "view-report", "update"]) {
      expect(seen($(id)), id).toBe(false);
    }
    expect(document.querySelector("#room .songelvl")).toBeNull(); // no Songes level field on a card
    expect(document.querySelector("#room .songe-wait")).toBeNull();
  });

  it("hides the settings rows that mean nothing in a browser tab, and these only", () => {
    const off = [...document.querySelectorAll<HTMLElement>("[data-host-off]")].map((el) => el.id || el.dataset.card || el.dataset.go || el.querySelector("[for], [data-i18n]")?.getAttribute("for") || el.querySelector("[data-i18n]")?.getAttribute("data-i18n") || el.getAttribute("for") || el.tagName);
    expect(off).toEqual([
      "lock", "hide", "quit", // the window's buttons
      "guide-open", "report-app", // the ☰ menu: the guide, the report form
      "songe", "zone", "ocr-fix", "scan", "songe-off", "backzone", "songe-reset", // what follows the screen
      "reading", // « Lecture de l'écran » and its options, the Dofus window to read
      "opt-locked", "settings.shortcut", "shortcut-hint", "settings.opacity", "opacity", // the window, the global shortcut
      "diagnostic", // the log and its folder
      "guide-open", "report-app",
      "view-report", "view-guide", "update",
    ]);
    // kept: the language, theme and text size, every display option, the search and filter shortcuts, import / export
    for (const id of ["lang", "theme-current", "text-size", "opts-display", "opts-card", "search-shortcut", "filter-shortcut", "settings-export", "settings-import", "discord", "support"]) {
      expect(document.getElementById(id)!.closest("[data-host-off]"), id).toBeNull();
    }
  });

  it("says in the settings what exists only in the installed app, and which release the data is", async () => {
    expect(seen($("web-note"))).toBe(true);
    expect($("web-note")!.textContent).toContain("n’existent que dans l’application installée");
    await vi.waitFor(() => expect($("version")!.textContent).toMatch(/^Version web, données de Dofight /));
  });

  it("keeps the menu's Discord and leaves out the report", () => {
    expect(seen(document.querySelector('#menu [data-go="discord"]'))).toBe(true);
    expect(seen(document.querySelector('#menu [data-go="report-app"]'))).toBe(false);
  });

  it("saves nothing of the reading: the stored settings keep what they had, the shown ones are off", () => {
    (document.querySelector('#opts-display input[data-key="expandAll"]') as HTMLInputElement).click();
    const stored = JSON.parse(localStorage.getItem("dofight.settings")!);
    expect(stored.expandAll).toBe(true);
    expect(stored).toMatchObject({ reading: true, songe: true, opacity: 0.3, referenceWindow: "Perso" }); // as saved
  });

  it("exports only the settings the page shows, and an import cannot turn the reading on", async () => {
    let clip = "";
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void (clip = t), readText: async () => clip }, configurable: true });
    $("settings-export")!.click();
    await vi.waitFor(() => expect(clip).not.toBe(""));
    const exported = JSON.parse(clip).settings;
    for (const key of ["reading", "songe", "fromHeader", "autoFight", "autoSonge", "hideWhenAway", "readingBefore", "opacity", "locked", "shortcut"]) expect(exported, key).not.toHaveProperty(key);
    expect(exported).toHaveProperty("theme");
    // a set of settings from the installed app, pasted here: its display options come, its reading does not
    clip = JSON.stringify({ dofight: "settings", version: 1, settings: { reading: true, songe: true, fromHeader: true, opacity: 0.5, showArch: true } });
    $("settings-import")!.click();
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem("dofight.settings")!).showArch).toBe(true));
    expect(JSON.parse(localStorage.getItem("dofight.settings")!).opacity).toBe(0.3); // untouched
    for (const id of ["songe", "zone", "scan", "reading"]) expect(seen($(id) ?? document.querySelector(`[data-card="${id}"]`)), id).toBe(false);
  });
});

describe("a link to a place", () => {
  it("opens the dungeon it names, and the address keeps it", () => {
    expect(document.querySelector("#room .roomhead")!.textContent).toContain("Cour du Bouftou Royal");
    expect(location.search).toBe("?d=1");
  });

  it("then follows the place picked in the search, kept for the next visit", async () => {
    await searchAndPick("Bouftou Royal", "Monstre Bouftou Royal");
    await vi.waitFor(() => expect(location.search).toMatch(/^\?m=\d+$/));
    expect(JSON.parse(localStorage.getItem("dofight.place")!)).toEqual({ m: Number(location.search.slice(3)) });
  });
});

describe("the suggestion under a list", () => {
  it("is a link to the Discord", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const button = document.querySelector<HTMLElement>("#room .suggest")!;
    expect(button.textContent).toBe("Discord");
    expect(button.title.replace(/\s/g, " ")).toBe("Une erreur, un oubli ? Dis-le sur le Discord");
    button.click();
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/discord\.gg\//), "_blank", "noopener");
    expect(seen($("view-report"))).toBe(false);
  });
});

it("boots with no page error and asks for no English data on a French page", () => {
  expect(booted.fetched.filter((u) => u.includes("/en/"))).toEqual([]);
});
