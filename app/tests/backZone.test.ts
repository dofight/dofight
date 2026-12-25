import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, expect, it, vi } from "vitest";

// « Revenir à ta sous-zone » brings the zone's list back as the player left it, and is the way out of a Songes mode
// turned on outside the Songes (UX review, owner, 2026-12-25).
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}), emit: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null), Channel: class {} }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ readText: vi.fn(async () => ""), writeText: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/window", () => {
  const win = {
    show: vi.fn(), hide: vi.fn(), isVisible: vi.fn(async () => true), setSize: vi.fn(), setPosition: vi.fn(), scaleFactor: vi.fn(async () => 1),
    setResizable: vi.fn(async () => {}), onResized: vi.fn(async () => () => {}), onMoved: vi.fn(async () => () => {}), onCloseRequested: vi.fn(async () => () => {}), isMinimized: vi.fn(async () => false),
    innerPosition: vi.fn(async () => ({ x: 0, y: 0 })), innerSize: vi.fn(async () => ({ width: 320, height: 1000 })),
  };
  return {
    getCurrentWindow: () => win, currentMonitor: vi.fn(async () => null), primaryMonitor: vi.fn(async () => null), cursorPosition: vi.fn(async () => ({ x: -1, y: -1 })),
    LogicalSize: class {}, LogicalPosition: class {}, PhysicalSize: class {}, PhysicalPosition: class {}, Window: { getByLabel: vi.fn(async () => null) },
  };
});

const DATA = resolve(__dirname, "../../data");

beforeAll(async () => {
  localStorage.setItem("dofight.settings", JSON.stringify({ lang: "fr", reading: true, fromHeader: true, autoFight: false, autoSonge: false, hideWhenAway: false }));
  localStorage.setItem("dofight.placed", "1");
  localStorage.setItem("dofight.guide", "1");
  // the zone read before a reload: the Jardins à la Crème
  sessionStorage.setItem("dofight.zone", JSON.stringify({ title: "Jardins à la Crème", dungeonId: null, monsterIds: [5678, 5679, 5680, 5681] }));
  const html = readFileSync(resolve(__dirname, "../index.html"), "utf-8");
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  vi.stubGlobal("fetch", async (url: string) => {
    try {
      const text = readFileSync(resolve(DATA, url.replace(/^\//, "").replace(/\?.*$/, "")), "utf-8");
      return { ok: true, status: 200, json: async () => JSON.parse(text) };
    } catch {
      return { ok: false, status: 404, json: async () => null };
    }
  });
  await import("../src/main");
  await vi.waitFor(() => expect(document.querySelector("#room .roomhead")?.textContent).toContain("Jardins à la Crème"), { timeout: 5000 });
});

const back = () => document.getElementById("backzone")!;
const list = () => document.getElementById("main-body")!;
const open = () => [...document.querySelectorAll<HTMLElement>('#room .mob[data-open="true"]')].map((m) => m.dataset.monster);
async function pickResult(text: string): Promise<void> {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = text;
  q.dispatchEvent(new Event("input", { bubbles: true }));
  const item = await vi.waitFor(() => {
    const found = document.querySelector<HTMLElement>("#results .res-item");
    expect(found).toBeTruthy();
    return found!;
  });
  item.click();
  await vi.waitFor(() => expect(back().hidden).toBe(false));
}

it("puts back the cards left open and the scroll, after one search result then another", async () => {
  for (const id of ["5679", "5681"]) document.querySelector<HTMLElement>(`#room .mob[data-monster="${id}"] .mh`)!.click();
  const left = open();
  expect(left).toHaveLength(2);
  list().scrollTop = 600;
  await pickResult("Bouftou Royal");
  expect(list().scrollTop).toBe(0); // the result from its top
  await pickResult("Tofu");
  back().click();
  expect(document.querySelector("#room .roomhead")?.textContent).toContain("Jardins à la Crème");
  expect(open()).toEqual(left);
  expect(list().scrollTop).toBe(600);
  expect(back().hidden).toBe(true);
});

it("is offered in Songes mode turned on outside the Songes, and turns it off", () => {
  const songe = document.getElementById("songe")!;
  songe.click();
  expect(songe.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector("#room .mob")).toBeNull();
  expect(back().hidden).toBe(false);
  expect(document.getElementById("backzone-name")!.textContent).toBe("Jardins à la Crème");
  back().click();
  expect(songe.getAttribute("aria-pressed")).toBe("false");
  expect(document.querySelectorAll("#room .mob")).toHaveLength(4);
  expect(back().hidden).toBe(true);
});
