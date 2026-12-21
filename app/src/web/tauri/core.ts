/** @tauri-apps/api/core in a browser tab: every command the app invokes, answered by the page.
 *
 * Nothing is read and nothing is installed here: most commands are accepted and do nothing, the windows' ones go to
 * the desk (desk.ts). The ones whose buttons a browser tab never shows (the report, the OCR and portable installs,
 * the log folder, quitting) throw, and so does a command this table does not know: a new command in the app has to
 * be given its answer here, the contract test says which (tests/webShim.test.ts). */
import { deskOf } from "../frame";

type Args = Record<string, unknown> | undefined;
type Answer = (args: Args) => unknown;

const none: Answer = () => null;
const unavailable = (cmd: string): Answer => () => {
  throw new Error(`${cmd}: not available in the browser`);
};
const label = (args: Args) => String(args?.label ?? "");

export const COMMANDS: Record<string, Answer> = {
  // what this build is
  dev_build: () => false,
  update_kind: none,
  portable_check: none,
  diagnostic_text: () => "",
  log_event: (args) => void console.debug(`[${String(args?.area)}] ${String(args?.message)}`),
  // the game: never read, never in front
  list_dofus_windows: () => [],
  scan_now: () => false,
  focus_dofus: () => false,
  read_again: none,
  set_in_fight: none,
  set_reading: none,
  set_reference: none,
  set_songe: none,
  set_debug_areas: none,
  set_shortcut: none,
  save_geometry: none,
  // the windows: the desk's frames
  panel_show: none, // the panel is the page: always shown
  side_window: () => deskOf().makeSide(),
  side_show: (args) => deskOf().show(label(args), !!args?.resizable),
  side_fold: (args) => deskOf().fold(label(args), !!args?.folded, Number(args?.height)),
  side_detached: (args) => deskOf().detach(label(args)),
  side_keyboard: none, // a frame of the page takes the keyboard at a click anyway
  // never reached from a browser tab
  send_report: unavailable("send_report"),
  install_ocr: unavailable("install_ocr"),
  portable_install: unavailable("portable_install"),
  open_log_folder: unavailable("open_log_folder"),
  quit: unavailable("quit"),
};

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const answer = COMMANDS[cmd];
  if (!answer) throw new Error(`${cmd}: unknown command (web/tauri/core.ts)`);
  return answer(args) as T;
}

/** A progress channel (the updater's download): nothing is ever sent on it here. */
export class Channel<T = unknown> {
  id = 0;
  onmessage: (message: T) => void = () => {};
}
