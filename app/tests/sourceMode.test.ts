import { describe, expect, it } from "vitest";
import { inMode, isSourceRoom, modeAt } from "../src/sourceMode";
import { monster } from "./fixtures";

describe("La Source modes", () => {
  it("a sub-area is Aventure whatever is chosen", () => {
    expect(modeAt(false, "avance")).toBe("aventure");
  });
  it("a dungeon follows the choice", () => {
    expect(modeAt(true, "avance")).toBe("avance");
    expect(modeAt(true, "aventure")).toBe("aventure");
  });
  it("lays adventure over the base in Aventure", () => {
    const x = { detail: "A", tags: [1], adventure: { detail: "B" } };
    expect(inMode(x, "aventure")).toEqual({ detail: "B", tags: [1] });
    expect(inMode(x, "avance")).toEqual({ detail: "A", tags: [1] });
    expect(x.adventure).toEqual({ detail: "B" });
  });
  it("tells a La Source room", () => {
    const adventure = { levelMin: 1, levelMax: 1, hpMin: 1, hpMax: 1, initMin: 0, initMax: 0, ap: 6, mp: 3, res: { n: 0, e: 0, f: 0, w: 0, a: 0 }, spellIds: [], grades: undefined };
    expect(isSourceRoom([monster({ id: 1, name: "A", adventure })])).toBe(true);
    expect(isSourceRoom([monster({ id: 2, name: "B" })])).toBe(false);
  });
});
