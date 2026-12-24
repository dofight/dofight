import { beforeAll, expect, it, vi } from "vitest";
import { bootWebPanel, dataIn } from "./webPage";

// A shared group of Songe mode (F20): its monsters, how many of each, each card at the level the link holds.
vi.stubEnv("VITE_WEB", "1");
vi.mock("@tauri-apps/api/core", () => import("../src/web/tauri/core"));
vi.mock("@tauri-apps/api/event", () => import("../src/web/tauri/event"));
vi.mock("@tauri-apps/api/app", () => import("../src/web/tauri/app"));
vi.mock("@tauri-apps/api/window", () => import("../src/web/tauri/window"));
vi.mock("@tauri-apps/plugin-updater", () => import("../src/web/tauri/updater"));
vi.mock("@tauri-apps/plugin-process", () => import("../src/web/tauri/process"));
vi.mock("@tauri-apps/plugin-opener", () => import("../src/web/tauri/opener"));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => import("../src/web/tauri/clipboard"));

beforeAll(async () => {
  await bootWebPanel({ search: "?g=d180_147x2l180" });
  await dataIn();
});

it("shows the group's monster, its count, at the Songe level of the link", () => {
  const card = document.querySelector<HTMLElement>('#room .mob[data-monster="147"]')!;
  expect(card).not.toBeNull();
  expect(card.textContent).toContain("×2");
  expect(card.querySelector(".lvlrow.in-songe")).not.toBeNull();
  expect(document.querySelector("#room .roomhead .dj b")!.textContent).toBe("Groupe partagé");
  expect(document.querySelector("#room .roomhead .dj small")!.textContent).toBe("Niv. 180");
});

it("« Partager » copies the group's link, at the level a card was set to", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copied.push(t), readText: async () => "" }, configurable: true });
  const field = document.querySelector<HTMLInputElement>('#room .mob[data-monster="147"] .lvlrow.in-songe input');
  expect(field).not.toBeNull();
  field!.value = "190";
  field!.dispatchEvent(new Event("change", { bubbles: true }));
  document.querySelector<HTMLElement>("#room [data-share]")!.click();
  await new Promise((r) => setTimeout(r, 0));
  expect(copied).toEqual(["https://dofight.github.io/app/?g=d180_147x2l190"]);
});
