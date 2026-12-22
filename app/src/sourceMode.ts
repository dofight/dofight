import type { Mechanic, Monster } from "./types";

/** La Source has two modes: Avancé (the dungeon at level 200, the snapshot's base fields) and Aventure (the story). */
export type SourceMode = "aventure" | "avance";

/** The mode a place is read in: a sub-area is always Aventure; a dungeon follows the player's choice. */
export const modeAt = (inDungeon: boolean, chosen: SourceMode): SourceMode => (inDungeon ? chosen : "aventure");

/** What a monster, room summary or mechanic shows in `mode`: Aventure lays its `adventure` block over the base, Avancé is the base. Never mutates `x`; the `adventure` key is never in the result. */
export function inMode<T extends { adventure?: object }>(x: T, mode: SourceMode): Omit<T, "adventure"> {
  const { adventure, ...base } = x;
  return (mode === "aventure" ? { ...base, ...adventure } : base) as Omit<T, "adventure">;
}

/** A mechanic sheet as the place its chip belongs to reads it: the panel's room, a card window's place, the settings'
 * example (a dungeon). In a sub-area it is Aventure whatever the switch says. */
export const mechanicAt = (sheet: Mechanic, inDungeon: boolean, chosen: SourceMode): Mechanic => inMode(sheet, modeAt(inDungeon, chosen));

/** A room of La Source: some monster has an Aventure version. */
export const isSourceRoom = (monsters: readonly Monster[]): boolean => monsters.some((m) => m.adventure !== undefined);
