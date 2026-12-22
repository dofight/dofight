import { beforeAll, expect, it, vi } from "vitest";
import { bootWebPanel, dataIn, searchAndPick } from "./webPage";
import type { Desk } from "../src/web/desk";

// F21: the « Aventure | Avancé » switch in a La Source dungeon's header, clicked in the real panel page (the web
// build's, which is main.ts): the choice is saved, the list drawn again, a mechanic sheet pinned from the dungeon's
// chip drawn again in the new mode. The Arène Vitrifiée's room sheet is given an Aventure gist the data has not yet.
vi.stubEnv("VITE_WEB", "1");
vi.mock("@tauri-apps/api/core", () => import("../src/web/tauri/core"));
vi.mock("@tauri-apps/api/event", () => import("../src/web/tauri/event"));
vi.mock("@tauri-apps/api/app", () => import("../src/web/tauri/app"));
vi.mock("@tauri-apps/api/window", () => import("../src/web/tauri/window"));
vi.mock("@tauri-apps/plugin-updater", () => import("../src/web/tauri/updater"));
vi.mock("@tauri-apps/plugin-process", () => import("../src/web/tauri/process"));
vi.mock("@tauri-apps/plugin-opener", () => import("../src/web/tauri/opener"));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => import("../src/web/tauri/clipboard"));

const SHEET = "gen-212-room";
const GIST = "Gist en Aventure";
let desk: Desk;
const sheets: { html: string; pinned?: boolean }[] = [];

beforeAll(async () => {
  ({ desk } = await bootWebPanel({
    patch: (path, json) => {
      if (path !== "summaries/mechanics.json") return json;
      const all = json as Record<string, { adventure?: object }>;
      return { ...all, [SHEET]: { ...all[SHEET], adventure: { gist: GIST } } };
    },
  }));
  desk.bus.listen("peek:render", "peek", (json) => {
    const r = JSON.parse(json!);
    sheets.push(r);
    desk.bus.emit("peek:size", JSON.stringify({ token: r.token, height: 300, label: "peek" }));
  });
  await dataIn();
  await searchAndPick("Arène Vitrifiée", "Arène Vitrifiée");
  await vi.waitFor(() => expect(document.querySelector("#room [data-source-mode]")).not.toBeNull());
});

const pressed = () => document.querySelector<HTMLElement>('#room [data-source-mode][aria-pressed="true"]')?.dataset.sourceMode;
const chip = () => document.querySelector<HTMLElement>(`#room .mech[data-mechanic="${SHEET}"]`)!;

it("starts in Aventure, its sheet pinned from the dungeon's chip in Aventure", async () => {
  expect(pressed()).toBe("aventure");
  chip().click();
  await vi.waitFor(() => expect(sheets.at(-1)?.html).toContain(GIST));
  expect(sheets.at(-1)?.pinned).toBe(true);
});

it("a click on « Avancé » saves the choice, draws the list again and the pinned sheet in Avancé", async () => {
  const before = sheets.length;
  document.querySelector<HTMLElement>('#room [data-source-mode="avance"]')!.click();
  expect(JSON.parse(localStorage.getItem("dofight.settings")!).sourceMode).toBe("avance");
  expect(pressed()).toBe("avance");
  await vi.waitFor(() => expect(sheets.length).toBeGreaterThan(before));
  expect(sheets.at(-1)!.html).not.toContain(GIST);
  expect(sheets.at(-1)!.html).toContain("passent de l\u2019une \u00e0 l\u2019autre");
  expect(sheets.at(-1)!.pinned).toBe(true);
  expect(chip().getAttribute("aria-expanded")).toBe("true"); // still pinned: a second click closes it
});

it("back to « Aventure »: the sheet follows again", async () => {
  const before = sheets.length;
  document.querySelector<HTMLElement>('#room [data-source-mode="aventure"]')!.click();
  expect(pressed()).toBe("aventure");
  await vi.waitFor(() => expect(sheets.length).toBeGreaterThan(before));
  expect(sheets.at(-1)!.html).toContain(GIST);
});

// a card in its own window (F7): the panel sends it again on each drawing, in the mode of the place it was opened from
const cards = new Map<string, string>(); // window → the card's html as last sent
async function openCard(id: number): Promise<string> {
  const before = new Set(cards.keys());
  document.querySelector<HTMLElement>(`#room .mob[data-monster="${id}"] .mdetach`)!.click();
  return vi.waitFor(() => {
    const label = [...cards.keys()].find((l) => !before.has(l));
    expect(label).toBeTruthy();
    return label!;
  });
}

it("a card window of a dungeon monster follows the switch, and so does a sheet pinned from it", async () => {
  for (const event of ["card:render", "card:update"]) {
    desk.bus.listen(event, "test", (json) => {
      const r = JSON.parse(json!);
      cards.set(r.to, r.html);
    });
  }
  for (const n of [1, 2, 3]) desk.bus.emit("peek:ready", JSON.stringify({ label: `peek-${n}` })); // the windows' pages
  const label = await openCard(8379);
  const aventure = cards.get(label)!;
  desk.bus.emit("card:peek", JSON.stringify({ label, top: 0, pin: true, mechanic: SHEET }));
  await vi.waitFor(() => expect(sheets.at(-1)?.html).toContain(GIST));
  const before = sheets.length;
  document.querySelector<HTMLElement>('#room [data-source-mode="avance"]')!.click();
  await vi.waitFor(() => expect(cards.get(label)).not.toBe(aventure));
  await vi.waitFor(() => expect(sheets.length).toBeGreaterThan(before));
  expect(sheets.at(-1)!.html).not.toContain(GIST); // the sheet pinned from the card's window, in Avancé
  expect(sheets.at(-1)!.pinned).toBe(true);
  document.querySelector<HTMLElement>('#room [data-source-mode="aventure"]')!.click();
  await vi.waitFor(() => expect(cards.get(label)).toBe(aventure));
  await vi.waitFor(() => expect(sheets.at(-1)!.html).toContain(GIST));
});

it("a card window opened from a sub-area stays Aventure, its sheets too, whatever the switch says", async () => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); // the sheet pinned from the last card goes
  await searchAndPick("Écailles Pourpres", "Écailles Pourpres");
  await vi.waitFor(() => expect(document.querySelector('#room .mob[data-monster="8379"]')).not.toBeNull());
  expect(document.querySelector("#room [data-source-mode]")).toBeNull(); // no switch in a sub-area
  const label = await openCard(8379);
  const html = cards.get(label)!;
  await searchAndPick("Arène Vitrifiée", "Arène Vitrifiée");
  await vi.waitFor(() => expect(document.querySelector("#room [data-source-mode]")).not.toBeNull());
  document.querySelector<HTMLElement>('#room [data-source-mode="avance"]')!.click();
  expect(pressed()).toBe("avance");
  expect(cards.get(label)).toBe(html);
  desk.bus.emit("card:peek", JSON.stringify({ label, top: 0, pin: true, mechanic: SHEET }));
  await vi.waitFor(() => expect(sheets.at(-1)?.html).toContain(GIST));
});
