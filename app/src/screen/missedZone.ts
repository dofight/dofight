import type { BarState } from "./fight";
import type { Header } from "./header";

export interface MissedZone {
  header: Pick<Header, "x" | "cut"> | null;
  /** The header matched a zone. */
  found: boolean;
  /** The game's icon bar; null when the game was not read (Dofight itself in front). */
  bar: BarState | null;
  /** « Suivre ta sous-zone automatiquement » is on. */
  follows: boolean;
  /** Songes mode is on, or the player is in the Songes: no zone to look for. */
  songe: boolean;
  /** Coordinates were read since Dofight started: the game's option is on. */
  coordsSeen: boolean;
}

/** What to tell the player about a zone that was not found, out of a fight: « noHeader » (the game's coordinates option
 * is probably off), « unplaced » (a place Dofight does not know: the list stays the last zone's), or null. Only with
 * the icon bar seen, so never over the login screen. */
export function missedZone(o: MissedZone): "noHeader" | "unplaced" | null {
  if (o.found || o.songe || !o.follows || o.bar !== "calm") return null;
  if (!o.header || o.header.x === null) return o.coordsSeen ? null : "noHeader";
  return o.header.cut ? null : "unplaced";
}
