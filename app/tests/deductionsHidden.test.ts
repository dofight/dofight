import { describe, expect, it } from "vitest";
import { hideDeductions, withEdits } from "../src/deductions";
import type { Snapshot } from "../src/types";

// owner, 2026-12-07: « Hide all deductions for now » (the Founoroshi's « resté au CaC entre ses tours » read as a fact)
function snap(): Snapshot {
  return {
    dungeons: new Map(),
    monsters: new Map(),
    spells: new Map(),
    vocabulary: { tags: {} },
    icons: new Set(),
    summaries: new Map([[124, {
      dungeonId: 124, dungeon: "Donjon", status: "draft",
      strategy: "Éteindre les Feux. Garder un personnage loin des monstres.",
      mechanics: ["room"],
      monsters: {
        "6249": {
          tags: [{ id: "one_shot", param: "resté au CaC entre ses tours" }, { id: "invulnerable", param: "jusqu'aux Feux" }],
          detail: "Il est invulnérable. Garder un personnage loin des monstres. Il tue l'équipe.",
          deductions: [{ text: "resté au CaC entre ses tours", status: "à vérifier" }, { text: "Garder un personnage loin des monstres.", status: "validé" }],
        },
      },
    }]]),
    mechanics: new Map([["room", { title: "Feux", gist: "g", points: ["Un point vrai.", "Garder un personnage loin des monstres."] }]]),
  };
}

describe("hidden deductions", () => {
  it("leaves out every badge, sentence and point that writes one, confirmed or not", () => {
    const { snap: s, edits } = hideDeductions(snap());
    const m = s.summaries.get(124)!.monsters["6249"];
    expect(m.tags.map((t) => t.param)).toEqual(["jusqu'aux Feux"]);
    expect(m.detail).toBe("Il est invulnérable. Il tue l'équipe.");
    expect(s.summaries.get(124)!.strategy).toBe("Éteindre les Feux.");
    expect(s.mechanics!.get("room")!.points).toEqual(["Un point vrai."]);
    expect(edits.length).toBe(2);
  });

  it("gives a shortened text the English of its original, the same sentences left out", () => {
    const { edits } = hideDeductions(snap());
    const t = withEdits({ text: { "Il est invulnérable. Garder un personnage loin des monstres. Il tue l'équipe.": "It is invulnerable. Keep a character away. It kills the team." }, token: {} }, edits);
    expect(t.text["Il est invulnérable. Il tue l'équipe."]).toBe("It is invulnerable. It kills the team.");
  });
});

// F21: a La Source card's Aventure text writes deductions as its base does; they are left out the same way
describe("hidden deductions in La Source's Aventure blocks", () => {
  it("leaves out the Aventure badges, detail, strategy and sheet points that write one", () => {
    const base = snap();
    const room = base.summaries.get(124)!;
    room.adventure = { strategy: "Courir. Garder un personnage loin des monstres." };
    room.monsters["6249"].adventure = {
      tags: [{ id: "one_shot", param: "resté au CaC entre ses tours" }, { id: "summons", param: "Feux" }],
      detail: "En Aventure il frappe fort. Garder un personnage loin des monstres.",
    };
    base.mechanics!.get("room")!.adventure = { points: ["Un point d'Aventure.", "Garder un personnage loin des monstres."] };
    const { snap: s } = hideDeductions(base);
    const m = s.summaries.get(124)!.monsters["6249"];
    expect(m.adventure!.tags!.map((t) => t.param)).toEqual(["Feux"]);
    expect(m.adventure!.detail).toBe("En Aventure il frappe fort.");
    expect(s.summaries.get(124)!.adventure!.strategy).toBe("Courir.");
    expect(s.mechanics!.get("room")!.adventure!.points).toEqual(["Un point d'Aventure."]);
  });

  it("leaves out an Aventure-only deduction", () => {
    const base = snap();
    const m = base.summaries.get(124)!.monsters["6249"];
    m.adventure = { detail: "Il court. Il soigne ses alliés.", deductions: [{ text: "Il soigne ses alliés.", status: "à vérifier" }] };
    expect(hideDeductions(base).snap.summaries.get(124)!.monsters["6249"].adventure!.detail).toBe("Il court.");
  });

  it("keeps a base sentence that only an Aventure deduction writes, and the base's still go from both", () => {
    const base = snap();
    const m = base.summaries.get(124)!.monsters["6249"];
    m.detail = "Il court. Il soigne ses alliés.";
    m.adventure = { detail: "Il court. Il soigne ses alliés. Garder un personnage loin des monstres.", deductions: [{ text: "Il soigne ses alliés.", status: "à vérifier" }] };
    const out = hideDeductions(base).snap.summaries.get(124)!.monsters["6249"];
    expect(out.detail).toBe("Il court. Il soigne ses alliés.");
    expect(out.adventure!.detail).toBe("Il court.");
  });

  it("strips a room's strategy and a sheet's points with the base's deductions only", () => {
    const base = snap();
    base.summaries.get(124)!.monsters["6249"].adventure = { deductions: [{ text: "Un point d'Aventure.", status: "à vérifier" }] };
    base.mechanics!.get("room")!.points = ["Un point vrai.", "Un point d'Aventure."];
    base.mechanics!.get("room")!.adventure = { points: ["Un point d'Aventure.", "Autre."] };
    const { snap: s } = hideDeductions(base);
    expect(s.mechanics!.get("room")!.points).toEqual(["Un point vrai.", "Un point d'Aventure."]);
    expect(s.mechanics!.get("room")!.adventure!.points).toEqual(["Autre."]);
  });
});
