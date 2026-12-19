//! Linux: Dofus is an X11 client (XWayland under Wayland). Its window is listed, brought to the front and captured
//! through the X server (EWMH, XComposite). Dofight's own windows are X11 windows too (`prepare`): Wayland lets no
//! application keep a window on top or position it. Text is read by Tesseract (tesseract.rs). Nothing is sent to the
//! game: bringing it to the front is a request to the window manager.

use super::tesseract::Tesseract;
use super::{CaptureError, DofusWindow, Frame, WindowId};
use crate::ocr::OcrLine;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Manager;
use x11rb::connection::{Connection, RequestConnection};
use x11rb::errors::{ReplyError, ReplyOrIdError};
use x11rb::protocol::ErrorKind;
use x11rb::protocol::composite::{self, ConnectionExt as _};
use x11rb::protocol::xproto::{
    AtomEnum, ClientMessageEvent, ConfigureWindowAux, ConnectionExt as _, EventMask, GetImageReply, ImageFormat,
    ImageOrder, InputFocus, MapState, StackMode, Window,
};
use x11rb::rust_connection::RustConnection;

x11rb::atom_manager! {
    Atoms: AtomsCookie {
        _NET_SUPPORTED,
        _NET_CLIENT_LIST,
        _NET_CLIENT_LIST_STACKING,
        _NET_ACTIVE_WINDOW,
        _NET_SUPPORTING_WM_CHECK,
        _NET_WM_NAME,
        _NET_WM_PID,
        _NET_WM_STATE,
        _NET_WM_STATE_HIDDEN,
        _NET_WM_WINDOW_TYPE,
        _NET_WM_WINDOW_TYPE_NORMAL,
        WM_STATE,
        UTF8_STRING,
    }
}

/// Whether a `WM_CLASS` value (instance and class, each NUL-terminated) is the game's: « Dofus » alone or followed
/// by a dot (« Dofus.x64 », « dofus.exe » under Wine). Not the Ankama Launcher, not Dofus Retro.
fn is_game_class(wm_class: &[u8]) -> bool {
    let text = String::from_utf8_lossy(wm_class).to_lowercase();
    let mut names = text.split('\0').filter(|n| !n.is_empty()).peekable();
    names.peek().is_some() && !text.contains("launcher") && names.any(|n| n == "dofus" || n.starts_with("dofus."))
}

/// A window's title: `_NET_WM_NAME` (UTF-8), else `WM_NAME` (Latin-1); « Dofus » when both are empty.
fn x11_title(net_wm_name: &[u8], wm_name: &[u8]) -> String {
    let title = if net_wm_name.is_empty() {
        wm_name.iter().map(|&b| b as char).collect()
    } else {
        String::from_utf8_lossy(net_wm_name).into_owned()
    };
    let title = title.trim_end_matches('\0').trim().to_string();
    if title.is_empty() { "Dofus".into() } else { title }
}

/// Where a window's content starts in the XComposite picture of its top-level window (its frame, or itself), which
/// includes that window's border. `inside`: the window's origin in its top-level window.
fn content_offset(own_border: u16, is_top: bool, inside: (i16, i16), top_border: u16) -> (i16, i16) {
    if is_top {
        (own_border as i16, own_border as i16)
    } else {
        (inside.0.saturating_add(top_border as i16), inside.1.saturating_add(top_border as i16))
    }
}

/// The connection to the X server, and what was learnt of it once.
struct X {
    conn: RustConnection,
    root: Window,
    atoms: Atoms,
    /// The window manager supports EWMH's active window; without it, the focus window is used (ICCCM).
    ewmh: bool,
    composite: bool,
    /// Pixels are 32-bit B, G, R, X at depths 24 and 32.
    bgrx: bool,
    /// Top-level windows this connection redirected itself, when no compositor does.
    redirected: Vec<Window>,
}

static X_SERVER: Mutex<Option<X>> = Mutex::new(None);

enum XFail {
    /// No X server, or the connection was lost (reconnected at the next call).
    Unreachable,
    /// An X error, usually a window that has closed.
    Refused(ErrorKind),
}

/// The last messages logged about the X server and the captures: only changes are logged.
static SERVER_SAID: Mutex<String> = Mutex::new(String::new());
static CAPTURE_SAID: Mutex<String> = Mutex::new(String::new());

fn said_once(slot: &Mutex<String>, area: &str, message: String) {
    let mut said = slot.lock().unwrap_or_else(|p| p.into_inner());
    if *said != message {
        crate::diag::log(area, &message);
        *said = message;
    }
}

fn connect() -> Result<X, String> {
    let display = std::env::var("DISPLAY").unwrap_or_default();
    let (conn, screen) = x11rb::connect(None).map_err(|e| format!("{e} (DISPLAY « {display} »)"))?;
    let (root, bgrx) = {
        let setup = conn.setup();
        let root = setup.roots.get(screen).ok_or("no screen")?.root;
        let bgrx = setup.image_byte_order == ImageOrder::LSB_FIRST
            && setup.pixmap_formats.iter().filter(|f| f.depth == 24 || f.depth == 32).all(|f| f.bits_per_pixel == 32);
        (root, bgrx)
    };
    let atoms = Atoms::new(&conn).map_err(|e| e.to_string())?.reply().map_err(|e| e.to_string())?;
    // XComposite's version must be queried before its other requests
    let composite = conn.extension_information(composite::X11_EXTENSION_NAME).ok().flatten().is_some()
        && conn.composite_query_version(0, 4).ok().and_then(|c| c.reply().ok()).is_some();
    let mut x = X { conn, root, atoms, ewmh: false, composite, bgrx, redirected: Vec::new() };
    x.ewmh = prop32(&x, x.root, x.atoms._NET_SUPPORTED).is_ok_and(|s| s.contains(&x.atoms._NET_ACTIVE_WINDOW));
    said_once(&SERVER_SAID, "screen", describe(&x, &display));
    Ok(x)
}

/// The X server, its window manager and what Dofight relies on, for the log.
fn describe(x: &X, display: &str) -> String {
    let xwayland = x.conn.extension_information("XWAYLAND").ok().flatten().is_some();
    let manager = prop32(x, x.root, x.atoms._NET_SUPPORTING_WM_CHECK)
        .ok()
        .and_then(|w| w.first().copied())
        .and_then(|w| x.conn.get_property(false, w, x.atoms._NET_WM_NAME, x.atoms.UTF8_STRING, 0, 64).ok()?.reply().ok())
        .map(|r| String::from_utf8_lossy(&r.value).into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "unknown".into());
    let env = |name| std::env::var(name).unwrap_or_else(|_| "?".into());
    format!(
        "X server {display} ({}), window manager {manager}, session {} {}; EWMH {}, XComposite {}, pixels {}",
        if xwayland { "XWayland" } else { "X11" },
        env("XDG_SESSION_TYPE"),
        env("XDG_CURRENT_DESKTOP"),
        if x.ewmh { "yes" } else { "no (ICCCM)" },
        if x.composite { "yes" } else { "no: the game cannot be captured" },
        if x.bgrx { "BGRX" } else { "in an order Dofight does not read" },
    )
}

/// Runs `f` on the X connection, connecting at the first call and after the connection is lost.
fn with_x<T>(f: impl FnOnce(&mut X) -> Result<T, ReplyOrIdError>) -> Result<T, XFail> {
    let mut guard = X_SERVER.lock().unwrap_or_else(|p| p.into_inner());
    if guard.is_none() {
        match connect() {
            Ok(x) => *guard = Some(x),
            Err(e) => {
                said_once(&SERVER_SAID, "screen", format!("no X server: {e}"));
                return Err(XFail::Unreachable);
            }
        }
    }
    let x = guard.as_mut().expect("connected above");
    match f(x) {
        Ok(value) => Ok(value),
        Err(ReplyOrIdError::X11Error(e)) => Err(XFail::Refused(e.error_kind)),
        Err(e) => {
            said_once(&SERVER_SAID, "screen", format!("X server connection lost: {e}"));
            *guard = None;
            Err(XFail::Unreachable)
        }
    }
}

/// A property of 32-bit values (windows, atoms, a PID), empty when the window has none.
fn prop32(x: &X, window: Window, property: u32) -> Result<Vec<u32>, ReplyOrIdError> {
    let reply = x.conn.get_property(false, window, property, AtomEnum::ANY, 0, 4096)?.reply()?;
    Ok(reply.value32().map(|v| v.collect()).unwrap_or_default())
}

/// Managed windows, front first: EWMH's stacking list reversed, else its client list; without EWMH, the top-level
/// windows (or their child) carrying WM_STATE.
fn clients(x: &X) -> Result<Vec<Window>, ReplyOrIdError> {
    let stacking = prop32(x, x.root, x.atoms._NET_CLIENT_LIST_STACKING)?;
    if !stacking.is_empty() {
        return Ok(stacking.into_iter().rev().collect());
    }
    let list = prop32(x, x.root, x.atoms._NET_CLIENT_LIST)?;
    if !list.is_empty() {
        return Ok(list);
    }
    let has_state = |w: Window| -> bool {
        x.conn.get_property(false, w, x.atoms.WM_STATE, AtomEnum::ANY, 0, 2).ok().and_then(|c| c.reply().ok()).is_some_and(|r| r.type_ != x11rb::NONE)
    };
    let mut out = Vec::new();
    for top in x.conn.query_tree(x.root)?.reply()?.children.into_iter().rev() {
        if has_state(top) {
            out.push(top);
        } else if let Some(tree) = x.conn.query_tree(top)?.reply().ok() {
            out.extend(tree.children.into_iter().find(|&c| has_state(c)));
        }
    }
    Ok(out)
}

/// The game's windows, front first, minimised ones included (`capture` reports them). All properties are requested
/// before any reply is read: one round trip instead of two per window, as this runs on every reader tick.
pub fn dofus_windows() -> Vec<DofusWindow> {
    with_x(|x| {
        let ids = clients(x)?;
        let mut asked = Vec::with_capacity(ids.len());
        for &w in &ids {
            let class = x.conn.get_property(false, w, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 64)?;
            let kind = x.conn.get_property(false, w, x.atoms._NET_WM_WINDOW_TYPE, AtomEnum::ATOM, 0, 16)?;
            asked.push((w, class, kind));
        }
        let normal = x.atoms._NET_WM_WINDOW_TYPE_NORMAL;
        let games: Vec<Window> = asked
            .into_iter()
            .filter_map(|(w, class, kind)| {
                // a window that closed meanwhile is left out
                let class = class.reply().ok()?;
                let kinds: Vec<u32> = kind.reply().ok().and_then(|r| r.value32().map(Iterator::collect)).unwrap_or_default();
                (is_game_class(&class.value) && (kinds.is_empty() || kinds.contains(&normal))).then_some(w)
            })
            .collect();
        let mut titled = Vec::with_capacity(games.len());
        for &w in &games {
            let net = x.conn.get_property(false, w, x.atoms._NET_WM_NAME, x.atoms.UTF8_STRING, 0, 256)?;
            let icccm = x.conn.get_property(false, w, AtomEnum::WM_NAME, AtomEnum::ANY, 0, 256)?;
            titled.push((w, net, icccm));
        }
        Ok(titled
            .into_iter()
            .filter_map(|(w, net, icccm)| {
                let net = net.reply().ok()?.value;
                let icccm = icccm.reply().map(|r| r.value).unwrap_or_default();
                Some(DofusWindow { id: w as WindowId, title: x11_title(&net, &icccm) })
            })
            .collect())
    })
    .unwrap_or_default()
}

/// The window in front: the window manager's active window, or the window holding the keyboard without EWMH.
fn active(x: &X) -> Result<Option<Window>, ReplyOrIdError> {
    if x.ewmh {
        return Ok(prop32(x, x.root, x.atoms._NET_ACTIVE_WINDOW)?.first().copied().filter(|&w| w != x11rb::NONE));
    }
    let focus = x.conn.get_input_focus()?.reply()?.focus;
    // 1 is PointerRoot: the keyboard follows the mouse, no window holds it
    Ok((focus > 1).then_some(focus))
}

/// The window in front. Under Wayland, None while a Wayland window is active.
pub fn front_window() -> Option<WindowId> {
    with_x(|x| active(x)).ok().flatten().map(|w| w as WindowId)
}

/// Dofight's own window is in front (the player is using the panel).
pub fn front_is_ours() -> bool {
    with_x(|x| {
        let Some(w) = active(x)? else { return Ok(false) };
        Ok(prop32(x, w, x.atoms._NET_WM_PID)?.first() == Some(&std::process::id()))
    })
    .unwrap_or(false)
}

/// How long the window manager is given to bring the game in front.
const FOCUS_WAIT: Duration = Duration::from_millis(300);

/// Asks the window manager to activate the window (EWMH, as a taskbar does) and waits until it is active. Without
/// EWMH, the window is raised and given the focus.
pub fn focus(id: WindowId) -> bool {
    let window = id as Window;
    let sent = with_x(|x| {
        if x.ewmh {
            // source indication 2 (pager): not subject to focus-stealing prevention
            let event = ClientMessageEvent::new(32, window, x.atoms._NET_ACTIVE_WINDOW, [2, x11rb::CURRENT_TIME, 0, 0, 0]);
            let mask = EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY;
            x.conn.send_event(false, x.root, mask, event)?.check()?;
        } else {
            x.conn.map_window(window)?.check()?;
            x.conn.configure_window(window, &ConfigureWindowAux::new().stack_mode(StackMode::ABOVE))?.check()?;
            x.conn.set_input_focus(InputFocus::PARENT, window, x11rb::CURRENT_TIME)?.check()?;
        }
        Ok(())
    });
    if sent.is_err() {
        return false;
    }
    let asked = Instant::now();
    loop {
        if front_window() == Some(id) {
            return true;
        }
        if asked.elapsed() >= FOCUS_WAIT {
            return false;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// The top-level window holding `window`: its frame, or itself. XComposite only keeps pictures of top-level windows.
fn top_level(x: &X, window: Window) -> Result<Window, ReplyOrIdError> {
    let mut current = window;
    for _ in 0..32 {
        let parent = x.conn.query_tree(current)?.reply()?.parent;
        if parent == x.root || parent == x11rb::NONE {
            break;
        }
        current = parent;
    }
    Ok(current)
}

/// The window's content, from XComposite's picture of it: windows covering it do not matter.
pub fn capture(id: WindowId) -> Result<Frame, CaptureError> {
    grab(id, None)
}

/// The window's top-left `width` × `height` pixels only.
pub fn capture_top_left(id: WindowId, width: u32, height: u32) -> Result<Frame, CaptureError> {
    grab(id, Some((width, height)))
}

fn grab(id: WindowId, size: Option<(u32, u32)>) -> Result<Frame, CaptureError> {
    match with_x(|x| grab_in(x, id as Window, size)) {
        Ok(Ok(frame)) => {
            said_once(&CAPTURE_SAID, "screen", "captures".into());
            Ok(frame)
        }
        Ok(Err(e)) => Err(e),
        Err(XFail::Refused(ErrorKind::Window | ErrorKind::Drawable)) => Err(CaptureError::Gone),
        Err(XFail::Refused(kind)) => {
            said_once(&CAPTURE_SAID, "screen", format!("capture failed: the X server refused it ({kind:?})"));
            Err(CaptureError::Failed)
        }
        Err(XFail::Unreachable) => Err(CaptureError::Failed),
    }
}

fn grab_in(x: &mut X, window: Window, size: Option<(u32, u32)>) -> Result<Result<Frame, CaptureError>, ReplyOrIdError> {
    if !x.composite || !x.bgrx {
        return Ok(Err(CaptureError::Failed));
    }
    let attributes = x.conn.get_window_attributes(window)?.reply()?;
    if attributes.map_state != MapState::VIEWABLE || prop32(x, window, x.atoms._NET_WM_STATE)?.contains(&x.atoms._NET_WM_STATE_HIDDEN) {
        return Ok(Err(CaptureError::Minimized));
    }
    let geometry = x.conn.get_geometry(window)?.reply()?;
    let fit = |want: u32, have: u16| want.min(have as u32) as u16;
    let (w, h) = size.map_or((geometry.width, geometry.height), |(sw, sh)| (fit(sw, geometry.width), fit(sh, geometry.height)));
    if w == 0 || h == 0 {
        return Ok(Err(CaptureError::Failed));
    }
    let top = top_level(x, window)?;
    let (ox, oy) = if top == window {
        content_offset(geometry.border_width, true, (0, 0), 0)
    } else {
        let inside = x.conn.translate_coordinates(window, top, 0, 0)?.reply()?;
        let top_border = x.conn.get_geometry(top)?.reply()?.border_width;
        content_offset(geometry.border_width, false, (inside.dst_x, inside.dst_y), top_border)
    };
    for attempt in 0..2 {
        let pixmap = x.conn.generate_id()?;
        match x.conn.composite_name_window_pixmap(top, pixmap)?.check() {
            Ok(()) => {
                let image = x.conn.get_image(ImageFormat::Z_PIXMAP, pixmap, ox, oy, w, h, !0)?.reply();
                x.conn.free_pixmap(pixmap)?.ignore_error();
                match image {
                    Ok(image) => return Ok(bgra(image, w, h)),
                    // resized since its geometry was read
                    Err(ReplyError::X11Error(e)) if e.error_kind == ErrorKind::Match => return Ok(Err(CaptureError::Failed)),
                    Err(e) => return Err(e.into()),
                }
            }
            // not redirected: no compositor is running
            Err(ReplyError::X11Error(e)) if e.error_kind == ErrorKind::Match => {}
            Err(e) => return Err(e.into()),
        }
        if attempt == 0 && !x.redirected.contains(&top) {
            x.redirected.push(top);
            let asked = x.conn.composite_redirect_window(top, composite::Redirect::AUTOMATIC)?.check();
            said_once(&CAPTURE_SAID, "screen", format!("no compositor keeps the game's picture: asked the X server to ({asked:?})"));
            continue;
        }
        break;
    }
    Ok(Err(CaptureError::Failed))
}

/// The image's pixels as BGRA rows (the server's format was checked: `bgrx`).
fn bgra(image: GetImageReply, w: u16, h: u16) -> Result<Frame, CaptureError> {
    let size = w as usize * h as usize * 4;
    if !matches!(image.depth, 24 | 32) || image.data.len() < size {
        said_once(&CAPTURE_SAID, "screen", format!("capture failed: depth {}, {} bytes for {w}×{h}", image.depth, image.data.len()));
        return Err(CaptureError::Failed);
    }
    let mut pixels = image.data;
    pixels.truncate(size);
    Ok((pixels, w as u32, h as u32))
}

/// Where the window's content is on screen (X pixels): the debug window draws there.
pub fn client_origin(id: WindowId) -> Option<(i32, i32)> {
    with_x(|x| {
        let at = x.conn.translate_coordinates(id as Window, x.root, 0, 0)?.reply()?;
        Ok((at.dst_x as i32, at.dst_y as i32))
    })
    .ok()
}

/// The window's content size, in frame pixels.
pub fn client_size(id: WindowId) -> Option<(u32, u32)> {
    with_x(|x| {
        let geometry = x.conn.get_geometry(id as Window)?.reply()?;
        Ok((geometry.width as u32, geometry.height as u32))
    })
    .ok()
}

/// The mouse in the window's content (frame pixels), when it is over it. Under Wayland, XWayland only knows the
/// mouse over X11 windows, which the game's is.
pub fn cursor_in(id: WindowId, width: u32, height: u32) -> Option<(i32, i32)> {
    let pointer = with_x(|x| Ok(x.conn.query_pointer(id as Window)?.reply()?)).ok()?;
    let (px, py) = (pointer.win_x as i32, pointer.win_y as i32);
    (pointer.same_screen && px >= 0 && py >= 0 && px < width as i32 && py < height as i32).then_some((px, py))
}

/// Captured pixels per point: always one.
pub fn capture_scale() -> u32 {
    1
}

/// Tesseract, made once by the reader.
pub struct OcrEngine(Tesseract);

/// The system's Tesseract, or why there is none Dofight can use (not installed, no French or English data).
pub fn ocr_engine() -> Result<OcrEngine, String> {
    Tesseract::new().map(OcrEngine)
}

/// What the engine reads with, for the log.
pub fn ocr_language(engine: &OcrEngine) -> String {
    engine.0.name().to_string()
}

/// Windows only: on Linux, Tesseract comes from the distribution's packages.
pub fn install_ocr(_capability: &str, _allowed: impl FnOnce()) -> Result<(), String> {
    Err("Tesseract is installed with the system's packages".into())
}

/// Lines read in a BGRA image (`width * height * 4` bytes), in image pixels.
pub fn recognize(engine: &OcrEngine, bgra: &[u8], width: u32, height: u32) -> Result<Vec<OcrLine>, String> {
    engine.0.lines(bgra, width, height)
}

/// Called first in `run`, before GTK starts and before any thread. Dofight's windows use GTK's X11 backend (XWayland
/// under Wayland), where they can stay on top and be positioned; another backend only when no X server answers. Only
/// GTK is told, not GDK_BACKEND, which programs opened from Dofight would inherit; a GDK_BACKEND already set is
/// respected. Tesseract's OpenMP gets one thread: more only spin on images this small.
pub fn prepare() {
    if std::env::var_os("GDK_BACKEND").is_none() {
        gdk::set_allowed_backends("x11,*");
    }
    if std::env::var_os("OMP_THREAD_LIMIT").is_none() {
        // SAFETY: called first thing in `run`, before any thread is started
        unsafe { std::env::set_var("OMP_THREAD_LIMIT", "1") };
    }
}

/// Keeps the window from taking the focus when it is shown (GTK sets its user time to 0), so the game keeps the
/// keyboard. Main thread only.
fn shows_without_focus(window: &tauri::WebviewWindow) {
    use gtk::prelude::GtkWindowExt;
    if let Ok(gtk) = window.gtk_window() {
        gtk.set_focus_on_map(false);
    }
}

/// Sets the text DPI GTK gives WebKit to 96. WebKitGTK scales pages by Xft.dpi / 96 while Tauri's scale factor is
/// GTK's integer one, so with a scaled desktop the page's CSS pixels would not match the window's pixels, and the
/// sizes the page gives Tauri would be wrong. At 96, one CSS pixel is one window pixel. Dofight's process only.
fn standard_text_dpi() {
    use gtk::prelude::ObjectExt;
    if let Some(settings) = gtk::Settings::default() {
        let dpi: i32 = settings.property("gtk-xft-dpi");
        if dpi != 96 * 1024 {
            settings.set_property("gtk-xft-dpi", 96 * 1024);
            crate::diag::log("screen", &format!("pages drawn at 96 DPI, not the screen's {} (Xft.dpi)", dpi / 1024));
        }
    }
}

/// Creates a hidden window's X window now (GTK does it at the first show): tao's click-through needs it. Main thread
/// only.
pub fn realize(window: &tauri::WebviewWindow) {
    use gtk::prelude::WidgetExt;
    if let Ok(gtk) = window.gtk_window() {
        gtk.realize();
    }
}

/// At launch: pages at 96 DPI, the config's windows shown without the focus, the X server logged.
pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    standard_text_dpi();
    for label in ["panel", "preview", "peek"] {
        if let Some(window) = app.get_webview_window(label) {
            shows_without_focus(&window);
        }
    }
    let _ = with_x(|_| Ok(()));
    Ok(())
}

/// The overlay panel, never activated (the game keeps the focus): "open" shows it (and brings it back from the
/// taskbar), "min" leaves only its taskbar button, "hidden" removes it from the taskbar too.
pub fn show_panel(panel: &tauri::WebviewWindow, mode: &str) -> Result<(), String> {
    let done = match mode {
        "open" => panel.show().and_then(|()| if panel.is_minimized().unwrap_or(false) { panel.unminimize() } else { Ok(()) }),
        "min" => panel.minimize(),
        _ => panel.hide(),
    };
    done.map_err(|e| e.to_string())
}

/// Whether the panel is visible and not minimised.
pub fn panel_shown(panel: &tauri::WebviewWindow) -> bool {
    panel.is_visible().unwrap_or(false) && !panel.is_minimized().unwrap_or(false)
}

/// A side window made at run time: shown without taking the focus, like the config's.
pub fn float_side(side: &tauri::WebviewWindow) {
    let window = side.clone();
    let _ = side.run_on_main_thread(move || shows_without_focus(&window));
}

/// macOS only (the panels' classes): nothing to put back here.
pub fn restore_panels(_app: &tauri::AppHandle) {}

/// macOS only: a focusable window takes the keyboard here.
pub fn detached_side(_side: &tauri::WebviewWindow) {}

/// Shows a side window, without taking the focus (`shows_without_focus`).
pub fn show_side(side: &tauri::WebviewWindow) {
    let _ = side.show();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_games_x11_class_is_dofus_for_linux_or_under_wine() {
        assert!(is_game_class(b"Dofus.x64\0Dofus.x64\0"));
        assert!(is_game_class(b"dofus.x86_64\0Dofus.x86_64\0"));
        assert!(is_game_class(b"dofus.exe\0dofus.exe\0"));
        assert!(is_game_class(b"Dofus\0Dofus\0"));
    }

    #[test]
    fn other_windows_are_not_the_game() {
        assert!(!is_game_class(b"Ankama Launcher\0Ankama Launcher\0"));
        assert!(!is_game_class(b"dofus.launcher\0Dofus.Launcher\0"));
        assert!(!is_game_class(b"dofus retro\0Dofus Retro\0"));
        assert!(!is_game_class(b"dofight\0Dofight\0"));
        assert!(!is_game_class(b"firefox\0firefox\0"));
        assert!(!is_game_class(b""));
        assert!(!is_game_class(b"\0\0"));
    }

    #[test]
    fn an_x11_title_prefers_the_utf8_name() {
        assert_eq!(x11_title("Perso - Crâ - 3.4 - Release".as_bytes(), b"ignored"), "Perso - Crâ - 3.4 - Release");
        // only WM_NAME, in Latin-1: « Crâ »
        assert_eq!(x11_title(b"", b"Perso - Cr\xe2"), "Perso - Crâ");
        // no title yet
        assert_eq!(x11_title(b"", b""), "Dofus");
        assert_eq!(x11_title(b"Dofus\0", b""), "Dofus");
    }

    #[test]
    fn the_content_is_found_inside_its_frame() {
        // no frame: the window is its own top-level window
        assert_eq!(content_offset(0, true, (0, 0), 0), (0, 0));
        // in a frame, 4 pixels in and 28 down
        assert_eq!(content_offset(0, false, (4, 28), 0), (4, 28));
        // a frame with a border, which XComposite's picture includes
        assert_eq!(content_offset(0, false, (4, 28), 1), (5, 29));
        assert_eq!(content_offset(2, true, (0, 0), 0), (2, 2));
    }

    /// Live check with Dofus open (`cargo test --lib live_ -- --ignored --nocapture`): the game's window is found and
    /// its top-left piece has the same pixels as that piece of the whole window.
    #[test]
    #[ignore]
    fn live_the_top_left_piece_matches_the_whole_window() {
        let window = dofus_windows().into_iter().next().expect("Dofus open");
        println!("window {:#x} « {} », front {:?}", window.id, window.title, front_window());
        let started = Instant::now();
        let (full, fw, fh) = capture(window.id).expect("whole window");
        println!("whole window {fw}×{fh} in {} ms", started.elapsed().as_millis());
        let (cw, ch) = crate::screen::corner_size(fw, fh);
        let started = Instant::now();
        let (px, w, h) = capture_top_left(window.id, cw, ch).expect("piece");
        println!("top left {w}×{h} in {} ms", started.elapsed().as_millis());
        let same = (0..h as usize)
            .flat_map(|y| (0..w as usize).map(move |x| (x, y)))
            .filter(|&(x, y)| px[(y * w as usize + x) * 4..][..3] == full[(y * fw as usize + x) * 4..][..3])
            .count();
        assert!(same * 100 >= (w * h) as usize * 95, "{same} of {} pixels alike", w * h);
        assert!(!crate::screen::is_blank(&full), "a black capture");
    }
}
