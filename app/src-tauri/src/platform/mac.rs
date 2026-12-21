//! macOS: Dofight is a menu-bar app (no Dock icon); its panel floats over every Space, full-screen Dofus included,
//! without taking the focus from the game. The Dofus window is found with CoreGraphics' window list, captured with
//! ScreenCaptureKit and read with Vision. Nothing is ever sent to the game.

use super::{
    CaptureError, Display, DofusWindow, Frame, Rect, WindowEntry, WindowId, display_of, display_scale, dofus_entries,
    full_screen, hidden_title_bar, migrated, restored_position, shows_on_a_display, slid_title_bar, source_tops, window_scale,
};
use core_foundation::base::{CFType, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::CFDictionary;
use core_foundation::number::CFNumber;
use core_foundation::string::CFString;
use core_graphics::event::CGEvent;
use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
use core_graphics::geometry::CGRect;
use core_graphics::window::{
    copy_window_info, kCGNullWindowID, kCGWindowAlpha, kCGWindowBounds, kCGWindowIsOnscreen, kCGWindowLayer,
    kCGWindowListExcludeDesktopElements, kCGWindowListOptionOnScreenOnly, kCGWindowName, kCGWindowNumber,
    kCGWindowOwnerName, kCGWindowOwnerPID,
};
use crate::ocr::OcrLine;
use objc2_app_kit::{
    NSApplicationActivationOptions, NSRunningApplication, NSWindow,
    NSWindowCollectionBehavior, NSWindowLevel, NSWindowStyleMask, NSWorkspace,
};
use tauri::Manager;

/// A windowed game's title bar (points): part of the window's frame, not of what Windows calls the client area. Left
/// out so the header corner and the icon bar sit where they do on Windows. To tune on a real Mac.
const TITLE_BAR: f64 = 28.0;

/// A listed window and its frame (x, y, width, height in points, origin at the top left of the main screen).
fn window_list() -> Vec<(WindowEntry, (f64, f64, f64, f64))> {
    let Some(list) = copy_window_info(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in list.iter() {
        // SAFETY: each item of the window list is a CFDictionary of CFString keys
        let dict: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(*item as _) };
        let get = |key| dict.find(unsafe { CFString::wrap_under_get_rule(key) });
        let text = |key| get(key).and_then(|v| v.downcast::<CFString>()).map(|s| s.to_string()).unwrap_or_default();
        let int = |key| get(key).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_i64()).unwrap_or(0);
        let alpha = get(unsafe { kCGWindowAlpha }).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_f64()).unwrap_or(1.0);
        let on_screen = get(unsafe { kCGWindowIsOnscreen }).and_then(|v| v.downcast::<CFBoolean>()).map(bool::from).unwrap_or(false);
        let bounds = get(unsafe { kCGWindowBounds })
            .and_then(|v| v.downcast::<CFDictionary>())
            .and_then(|d| CGRect::from_dict_representation(&d))
            .map(|r| (r.origin.x, r.origin.y, r.size.width, r.size.height))
            .unwrap_or_default();
        out.push((
            WindowEntry {
                id: int(unsafe { kCGWindowNumber }) as u32,
                pid: int(unsafe { kCGWindowOwnerPID }) as i32,
                owner: text(unsafe { kCGWindowOwnerName }),
                title: text(unsafe { kCGWindowName }),
                layer: int(unsafe { kCGWindowLayer }) as i32,
                on_screen,
                alpha,
            },
            bounds,
        ));
    }
    out
}

fn entry(id: WindowId) -> Option<(WindowEntry, (f64, f64, f64, f64))> {
    window_list().into_iter().find(|(e, _)| e.id as WindowId == id)
}

/// The listed windows that can be the game: on a display, and not a full-screen game's title bar slid over it.
fn game_candidates(screens: &[Display]) -> Vec<(WindowEntry, Rect)> {
    let list = window_list();
    list.iter()
        .filter(|(e, frame)| shows_on_a_display(*frame, screens) && !slid_title_bar(e, *frame, &list, screens))
        .cloned()
        .collect()
}

/// Visible Dofus windows, front first.
pub fn dofus_windows() -> Vec<DofusWindow> {
    let entries: Vec<WindowEntry> = game_candidates(&displays()).into_iter().map(|(e, _)| e).collect();
    dofus_entries(&entries)
}

fn frontmost_pid() -> Option<i32> {
    let app = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    Some(app.processIdentifier())
}

/// The front application's front window (its first visible one in the list: a full-screen Dofus lists a transparent
/// one above its screen before the game, or that same title bar slid over it, see `dofus_entries` and
/// `game_candidates`).
pub fn front_window() -> Option<WindowId> {
    let pid = frontmost_pid()?;
    game_candidates(&displays())
        .into_iter()
        .find(|(e, _)| e.pid == pid && e.layer == 0 && e.alpha > 0.0)
        .map(|(e, _)| e.id as WindowId)
}

/// Dofight itself is the front application (the player is using the panel).
pub fn front_is_ours() -> bool {
    frontmost_pid() == Some(std::process::id() as i32)
}

/// Brings the window's application in front: an activation only, nothing is sent to the game.
pub fn focus(id: WindowId) -> bool {
    let Some((e, _)) = entry(id) else { return false };
    match NSRunningApplication::runningApplicationWithProcessIdentifier(e.pid) {
        #[allow(deprecated)]
        Some(app) => app.activateWithOptions(NSApplicationActivationOptions::ActivateAllWindows),
        None => false,
    }
}

/// The window's content area, in points: its frame without the title bar when windowed.
fn content(frame: Rect, screens: &[Display]) -> Rect {
    let (x, y, w, h) = frame;
    // full screen: the window is its screen, no title bar
    if full_screen(frame, screens) { (x, y, w, h) } else { (x, y + TITLE_BAR, w, (h - TITLE_BAR).max(0.0)) }
}

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

/// macOS asks the player once per run at most (the system shows its own dialog the first time).
static ASKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// How long a capture may take before it counts as failed.
const CAPTURE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(2);

/// How long the list of shareable windows is kept before it is asked for again. Long on purpose: a list too old
/// costs nothing, the game's window is simply not in it and a fresh one is asked for (another account's window, the
/// game restarted).
const CONTENT_TTL: std::time::Duration = std::time::Duration::from_secs(10);

/// The windows ScreenCaptureKit is willing to share, kept for a moment. Asking macOS for them lists every window on
/// the system and costs about 100 ms, measured, while the reader asks for a capture three times a second: it was
/// 40 % of a capture. The list only has to hold the game's window, which does not come and go between two frames;
/// anything else (it closed, another window) falls back to asking again (owner, 2026-11-20).
struct Shareable(objc2::rc::Retained<objc2_screen_capture_kit::SCShareableContent>);
/// SAFETY: a snapshot handed by ScreenCaptureKit and never mutated here; Objective-C objects are retained and read
/// from whichever thread the reader runs on, which is what ARC guarantees.
unsafe impl Send for Shareable {}
static CONTENT: std::sync::Mutex<Option<(std::time::Instant, Shareable)>> = std::sync::Mutex::new(None);

/// The list kept, and when it was asked for.
fn cached_content() -> Option<(std::time::Instant, objc2::rc::Retained<objc2_screen_capture_kit::SCShareableContent>)> {
    let guard = CONTENT.lock().ok()?;
    let (at, content) = guard.as_ref()?;
    (at.elapsed() < CONTENT_TTL).then(|| (*at, content.0.clone()))
}

fn remember_content(content: &objc2_screen_capture_kit::SCShareableContent) {
    use objc2::Message as _;
    if let Ok(mut guard) = CONTENT.lock() {
        *guard = Some((std::time::Instant::now(), Shareable(content.retain())));
    }
}

fn forget_content() {
    if let Ok(mut guard) = CONTENT.lock() {
        *guard = None;
    }
}

/// How many captured pixels go to one point of the window: 2 on a Retina screen, 1 elsewhere. The main display's at
/// setup, then the game's own display's, read again before each capture.
static CAPTURE_SCALE: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);

/// Captured pixels per point of the window, on the display the game was last captured on.
///
/// The window used to be asked for at its size in points, which on a Retina screen is half of what the screen
/// draws: the game's text came back at eleven pixels a line when twenty-two were there, and the icon bar's eye
/// scored 0.89 against the 0.94 the same eye scores on a screenshot of the same window (owner, 2026-11-21).
///
/// It was the main display's scale for every capture: a MacBook set as the main display with the game on an
/// external monitor beside it captured that game at twice its own pixels, and no zone was ever read there (a
/// player's report, Discord, 2026-11-26). See `window_scale`.
pub fn capture_scale() -> u32 {
    CAPTURE_SCALE.load(std::sync::atomic::Ordering::Relaxed)
}

/// The window's content (without its title bar when windowed), `capture_scale` pixels per point, in BGRA:
/// ScreenCaptureKit's one-shot capture of that window only (macOS 14), whatever covers it.
pub fn capture(id: WindowId) -> Result<Frame, CaptureError> {
    capture_rect(id, None)
}

/// The window's content, or only its top-left `size` (points).
fn capture_rect(id: WindowId, size: Option<(f64, f64)>) -> Result<Frame, CaptureError> {
    if !unsafe { CGPreflightScreenCaptureAccess() } {
        if !ASKED.swap(true, std::sync::atomic::Ordering::Relaxed) {
            unsafe { CGRequestScreenCaptureAccess() };
        }
        return Err(CaptureError::Permission);
    }
    let list = window_list();
    let Some((game, frame)) = list.iter().find(|(e, _)| e.id as WindowId == id).cloned() else { return Err(CaptureError::Gone) };
    let screens = displays();
    let (cx, cy, w, h) = content(frame, &screens);
    let (w, h) = size.map_or((w, h), |(sw, sh)| (sw.min(w), sh.min(h)));
    if w < 1.0 || h < 1.0 {
        return Err(CaptureError::Minimized);
    }
    // the content inside the window: below the title bar when windowed, below the hidden one in full screen
    let strip = hidden_title_bar(&game, frame, &list);
    let (inner_x, inner_y) = (cx - frame.0, cy - frame.1);
    // the scale of the display the game is on now (it may have been dragged to another one): the reading reads it
    // back through `capture_scale` for this frame
    let scale = window_scale(frame, &screens, capture_scale());
    CAPTURE_SCALE.store(scale, std::sync::atomic::Ordering::Relaxed);
    // the window and every display as macOS gives them (points, origin at the main display's top left): a game on a
    // non-Retina second screen was never read, and nothing in the log said where it was (Discord, 2026-11-28). Said
    // at the first capture too: it used to be said on a change of scale only, never on a Mac whose screens share one
    let list: Vec<String> = screens.iter().map(describe_display).collect();
    said_once(
        &DISPLAYS_SAID,
        "screen",
        format!("captures at {scale} pixels per point (the game's display); window {}, displays {}", describe_rect(frame), list.join(", ")),
    );
    // a window whose strip was found not to be in its picture is taken from its top straight away, while it stays
    // where it is: trying below the strip first would fail every capture once more
    let window_id = id as u32;
    let skipped = NO_STRIP.lock().ok().is_some_and(|k| *k == Some((window_id, frame)));
    let tops = if skipped { vec![inner_y] } else { source_tops(inner_y, strip) };
    let corner = size.is_some();
    let mut result = Err(CaptureError::Failed);
    for (i, &top) in tops.iter().enumerate() {
        let shot = Shot {
            window_id,
            pid: game.pid,
            inner_x,
            inner_y: top,
            w,
            h,
            scale,
            frame,
            strip,
            tops: tops.clone(),
            display: display_of(frame, &screens),
            said: if corner { &CORNER_SAID } else { &WHOLE_SAID },
            image_said: if corner { &CORNER_IMAGE_SAID } else { &WHOLE_IMAGE_SAID },
        };
        result = grab(shot);
        if !matches!(result, Err(CaptureError::Failed)) {
            if i > 0 && result.is_ok() {
                crate::diag::log("screen", &format!("captured from the window's top: below its hidden title bar ({strip} points) failed"));
                if let Ok(mut k) = NO_STRIP.lock() {
                    *k = Some((window_id, frame));
                }
            }
            break;
        }
        if i > 0 {
            said_error(format!("from the window's top as well as below its hidden title bar ({strip} points)"));
        }
    }
    result
}

/// The window, and its frame, whose hidden title bar is not in ScreenCaptureKit's picture (`source_tops`).
static NO_STRIP: std::sync::Mutex<Option<(u32, Rect)>> = std::sync::Mutex::new(None);

/// What was last said about the displays, the capture's geometry and the image it gave (the header corner's, the
/// whole window's), ScreenCaptureKit's displays, and a window it does not list: a capture runs three times a second,
/// the log says only what changed.
static DISPLAYS_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static CORNER_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static WHOLE_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static CORNER_IMAGE_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static WHOLE_IMAGE_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static SCK_DISPLAYS_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
static MISSING_SAID: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

/// Every failure said since the last capture that worked: each is said once, however they alternate (below the strip,
/// then from the top), and « captures again » when one works.
static ERRORS_SAID: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// Logs `message` unless it is the last one said in `slot`.
fn said_once(slot: &std::sync::Mutex<String>, area: &str, message: String) {
    let Ok(mut said) = slot.lock() else { return };
    if *said != message {
        crate::diag::log(area, &message);
        *said = message;
    }
}

/// A capture that failed, said once until one works again.
fn said_error(message: String) {
    let Ok(mut said) = ERRORS_SAID.lock() else { return };
    if !said.contains(&message) {
        crate::diag::log("screen", &format!("capture failed: {message}"));
        said.push(message);
    }
}

/// A capture that worked: « captures again » when failures were said.
fn said_success() {
    let Ok(mut said) = ERRORS_SAID.lock() else { return };
    if !said.is_empty() {
        crate::diag::log("screen", "captures again");
        said.clear();
    }
}

fn describe_rect((x, y, w, h): Rect) -> String {
    format!("{w}×{h} at ({x}, {y})")
}

fn describe_display(&(bounds, scale): &Display) -> String {
    format!("{} {scale}×", describe_rect(bounds))
}

/// ScreenCaptureKit's reason, when it gives one. It used to be dropped: a player's every capture failed in 31 ms on
/// his second display and the log said only « Failed » (Discord, 2026-12-02). Its description is often generic, so
/// the code is named too (SCStreamErrorCode).
fn error_text(error: *mut objc2_foundation::NSError) -> String {
    // SAFETY: ScreenCaptureKit hands a valid error or null for the duration of the completion handler
    let Some(e) = (unsafe { error.as_ref() }) else { return "no reason given".into() };
    let code = e.code();
    let name = match code {
        -3801 => " (user declined)",
        -3802 => " (failed to start)",
        -3803 => " (missing entitlements)",
        -3804 => " (application connection invalid)",
        -3811 => " (internal error)",
        -3812 => " (invalid parameter)",
        -3813 => " (no window list)",
        -3814 => " (no display list)",
        -3815 => " (no capture source)",
        -3821 => " (system stopped the stream)",
        _ => "",
    };
    format!("{} {code}{name}: {}", e.domain(), e.localizedDescription())
}

/// How old the list of shareable windows a shot was taken from is: one taken before the game changed Space or size
/// may hold a window ScreenCaptureKit no longer draws there.
fn list_age(at: Option<std::time::Instant>) -> String {
    at.map_or("a fresh list".into(), |t| format!("a list {:.1} s old", t.elapsed().as_secs_f64()))
}

/// One shot, from the list of shareable windows kept or a fresh one, waited for.
fn grab(shot: Shot) -> Result<Frame, CaptureError> {
    use block2::RcBlock;
    use objc2_foundation::NSError;
    use objc2_screen_capture_kit::SCShareableContent;
    use std::sync::mpsc;

    let (tx, rx) = mpsc::channel::<Result<Frame, CaptureError>>();
    // the list of shareable windows from the last few seconds, when it still has the game's window: asking macOS
    // for a fresh one costs about 100 ms every time (owner, 2026-11-20)
    let mut cached = None;
    if let Some((at, content)) = cached_content() {
        if shoot(&content, &shot, Some(at), tx.clone()) {
            cached = Some(at);
        } else {
            forget_content(); // the window is not in it any more: ask again below
        }
    }
    if cached.is_none() {
        let shot = shot.clone();
        let handler = RcBlock::new(move |content: *mut SCShareableContent, error: *mut NSError| {
            // SAFETY: ScreenCaptureKit hands a valid content (or null on error) for the duration of the call
            let Some(content) = (unsafe { content.as_ref() }) else {
                if tx.send(Err(CaptureError::Failed)).is_ok() {
                    said_error(format!("no list of shareable windows: {}", error_text(error)));
                }
                return;
            };
            remember_content(content);
            say_sck_displays(content);
            if !shoot(content, &shot, None, tx.clone()) {
                say_missing(content, &shot);
                let _ = tx.send(Err(CaptureError::Gone));
            }
        });
        unsafe { SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(true, true, &handler) };
    }
    let result = match rx.recv_timeout(CAPTURE_TIMEOUT) {
        Ok(result) => result,
        Err(_) => {
            said_error(format!("no answer from ScreenCaptureKit in {} s, {}", CAPTURE_TIMEOUT.as_secs(), shot.asked()));
            Err(CaptureError::Failed)
        }
    };
    // a list kept from before may hold a window drawn elsewhere by now: the next try asks for a fresh one
    if cached.is_some() && matches!(result, Err(CaptureError::Failed)) {
        forget_content();
    }
    result
}

/// ScreenCaptureKit's own displays, beside CoreGraphics' (`DISPLAYS_SAID`): each its id, frame in points and size.
fn say_sck_displays(content: &objc2_screen_capture_kit::SCShareableContent) {
    let list: Vec<String> = unsafe { content.displays() }
        .iter()
        .map(|d| unsafe {
            let f = d.frame();
            format!("{} {}×{} points at ({}, {}), {}×{}", d.displayID(), f.size.width, f.size.height, f.origin.x, f.origin.y, d.width(), d.height())
        })
        .collect();
    said_once(&SCK_DISPLAYS_SAID, "screen", format!("ScreenCaptureKit's displays: {}", list.join(", ")));
}

/// The game's window is in CoreGraphics' list but not in ScreenCaptureKit's: what it lists of the game's (never their
/// titles, which hold the character's name).
fn say_missing(content: &objc2_screen_capture_kit::SCShareableContent, shot: &Shot) {
    let list: Vec<String> = unsafe { content.windows() }
        .iter()
        .filter(|win| unsafe { win.owningApplication() }.is_some_and(|app| unsafe { app.processID() } == shot.pid))
        .map(|win| unsafe {
            let f = win.frame();
            format!(
                "{} layer {} on screen {} active {} at ({}, {}) {}×{}",
                win.windowID(), win.windowLayer(), win.isOnScreen(), win.isActive(), f.origin.x, f.origin.y, f.size.width, f.size.height
            )
        })
        .collect();
    said_once(
        &MISSING_SAID,
        "screen",
        format!("window {} is not among ScreenCaptureKit's shareable windows; the game's there: [{}]", shot.window_id, list.join("; ")),
    );
}

/// The active displays, their bounds in the window list's points and their pixels per point (CoreGraphics only:
/// NSScreen would need the main thread, and the reader has its own).
fn displays() -> Vec<Display> {
    use core_graphics::display::CGDisplay;
    CGDisplay::active_displays()
        .unwrap_or_default()
        .into_iter()
        .map(|id| {
            let display = CGDisplay::new(id);
            let b = display.bounds();
            let scale = display.display_mode().map_or(1, |m| display_scale(m.pixel_width(), m.width()));
            ((b.origin.x, b.origin.y, b.size.width, b.size.height), scale)
        })
        .collect()
}

/// What one capture asks for: the window and the part of it to take; and, for the log, where CoreGraphics sees it.
#[derive(Clone)]
struct Shot {
    window_id: u32,
    pid: i32,
    inner_x: f64,
    inner_y: f64,
    w: f64,
    h: f64,
    scale: u32,
    frame: Rect,
    strip: f64,
    /// every top this capture tries (`source_tops`): said in one line, not one per try
    tops: Vec<f64>,
    display: Option<Display>,
    said: &'static std::sync::Mutex<String>,
    image_said: &'static std::sync::Mutex<String>,
}

impl Shot {
    fn pixels(&self) -> (usize, usize) {
        (self.w as usize * self.scale as usize, self.h as usize * self.scale as usize)
    }

    /// The rectangle asked for and its size in pixels.
    fn asked(&self) -> String {
        let (pw, ph) = self.pixels();
        format!("asked ({}, {}) {}×{} points, {pw}×{ph} pixels", self.inner_x, self.inner_y, self.w, self.h)
    }
}

/// Takes the shot from a list of shareable windows (`listed_at` when it was kept from before), answering on `tx`.
/// False when that list has no such window, and nothing was sent.
fn shoot(
    content: &objc2_screen_capture_kit::SCShareableContent,
    shot: &Shot,
    listed_at: Option<std::time::Instant>,
    tx: std::sync::mpsc::Sender<Result<Frame, CaptureError>>,
) -> bool {
    use block2::RcBlock;
    use objc2::AnyThread;
    use objc2_core_foundation::{CGPoint, CGRect as SCRect, CGSize};
    use objc2_core_graphics::CGImage;
    use objc2_foundation::NSError;
    use objc2_screen_capture_kit::{SCContentFilter, SCScreenshotManager, SCStreamConfiguration};

    let windows = unsafe { content.windows() };
    let Some(window) = windows.iter().find(|win| unsafe { win.windowID() } == shot.window_id) else {
        return false;
    };
    let filter = unsafe { SCContentFilter::initWithDesktopIndependentWindow(SCContentFilter::alloc(), &window) };
    // what ScreenCaptureKit will crop the rectangle from, and at what scale it draws the window: a picture 44 points
    // taller than the window holds its hidden title bar, one as tall does not and (0, 44) overflows it
    let (sck, picture, picture_scale) = unsafe { (window.frame(), filter.contentRect(), filter.pointPixelScale()) };
    let tops: Vec<String> = shot.tops.iter().map(|t| t.to_string()).collect();
    let (pw, ph) = shot.pixels();
    said_once(
        shot.said,
        "screen",
        format!(
            "asks ({}, {}) {}×{} points of the window, {pw}×{ph} pixels; ScreenCaptureKit's window {}×{} at ({}, {}) layer {} on screen {} active {}, its picture {}×{} at ({}, {}) at {} pixels per point; CoreGraphics' window {}, hidden title bar {}, display {}",
            shot.inner_x, tops.join(" then "), shot.w, shot.h,
            sck.size.width, sck.size.height, sck.origin.x, sck.origin.y,
            unsafe { window.windowLayer() }, unsafe { window.isOnScreen() }, unsafe { window.isActive() },
            picture.size.width, picture.size.height, picture.origin.x, picture.origin.y, picture_scale,
            describe_rect(shot.frame), shot.strip, shot.display.as_ref().map_or("none".into(), describe_display),
        ),
    );
    let config = unsafe { SCStreamConfiguration::new() };
    unsafe {
        config.setSourceRect(SCRect { origin: CGPoint { x: shot.inner_x, y: shot.inner_y }, size: CGSize { width: shot.w, height: shot.h } });
        // the rectangle asked for is in points, the image asked for is in pixels: that is where the screen's own
        // detail comes from on a Retina display
        config.setWidth(pw);
        config.setHeight(ph);
        config.setShowsCursor(false);
        config.setPixelFormat(0x4247_5241); // 'BGRA'
        // sRGB, not the screen's own space: the pixels are compared to numbers measured on Windows (the tooltip
        // colours Songe looks for), and a wide-gamut screen gives the same colour other numbers (owner, 2026-11-20)
        config.setColorSpaceName(objc2_core_graphics::kCGColorSpaceSRGB);
    }
    let shot = shot.clone();
    let done = RcBlock::new(move |image: *mut CGImage, error: *mut NSError| {
        // SAFETY: ScreenCaptureKit hands a valid image (or null on error) for the duration of the call
        let image = unsafe { image.as_ref() };
        let result = image.map_or(Err(CaptureError::Failed), bgra_of);
        let (worked, described) = (result.is_ok(), image.map(describe_image));
        // nothing said once the reader stopped waiting (2 s): its own timeout was said, and a late answer would say
        // « captures again » between two timeouts
        if tx.send(result).is_err() {
            return;
        }
        match (described, worked) {
            (None, _) => said_error(format!("refused: {}; {}, from {}", error_text(error), shot.asked(), list_age(listed_at))),
            (Some(image), false) => said_error(format!("an image Dofight cannot read: {image}; {}", shot.asked())),
            (Some(image), true) => {
                said_once(shot.image_said, "screen", format!("ScreenCaptureKit gives {image}; {}", shot.asked()));
                said_success();
            }
        }
    });
    unsafe { SCScreenshotManager::captureImageWithFilter_configuration_completionHandler(&filter, &config, Some(&done)) };
    true
}

/// An image's size and layout as ScreenCaptureKit gave it.
fn describe_image(image: &objc2_core_graphics::CGImage) -> String {
    use objc2_core_graphics::CGImage;
    let image = Some(image);
    format!(
        "{}×{} pixels, {} bytes a row, {} bits a pixel, bitmap info {:#x}",
        CGImage::width(image),
        CGImage::height(image),
        CGImage::bytes_per_row(image),
        CGImage::bits_per_pixel(image),
        CGImage::bitmap_info(image).0,
    )
}

/// The window's top-left piece only (`width` × `height` in its content's points): ScreenCaptureKit captures just that
/// rectangle (owner, 2026-11-20: Dofight never receives the rest of the game for the header).
pub fn capture_top_left(id: WindowId, width: u32, height: u32) -> Result<Frame, CaptureError> {
    capture_rect(id, Some((width as f64, height as f64)))
}

/// A captured image's pixels as tight BGRA rows.
fn bgra_of(image: &objc2_core_graphics::CGImage) -> Result<Frame, CaptureError> {
    use objc2_core_graphics::{CGDataProvider, CGImage};
    let (w, h) = (CGImage::width(Some(image)), CGImage::height(Some(image)));
    let row = CGImage::bytes_per_row(Some(image));
    let provider = CGImage::data_provider(Some(image)).ok_or(CaptureError::Failed)?;
    let data = CGDataProvider::data(Some(&provider)).ok_or(CaptureError::Failed)?;
    let bytes = unsafe { data.as_bytes_unchecked() };
    if w == 0 || h == 0 || row < w * 4 || bytes.len() < row * h {
        return Err(CaptureError::Failed);
    }
    let mut out = Vec::with_capacity(w * h * 4);
    for y in 0..h {
        out.extend_from_slice(&bytes[y * row..y * row + w * 4]);
    }
    Ok((out, w as u32, h as u32))
}

/// Where the content's top left is on screen (points, origin at the top left of the main screen).
pub fn client_origin(id: WindowId) -> Option<(i32, i32)> {
    let (_, frame) = entry(id)?;
    let (x, y, _, _) = content(frame, &displays());
    Some((x as i32, y as i32))
}

/// The window's content size, in points (a capture holds `capture_scale()` pixels per point).
pub fn client_size(id: WindowId) -> Option<(u32, u32)> {
    let (_, frame) = entry(id)?;
    let (_, _, w, h) = content(frame, &displays());
    Some((w as u32, h as u32))
}

/// The mouse in the window's content (points), when it is over it. Only its position is read.
pub fn cursor_in(id: WindowId, width: u32, height: u32) -> Option<(i32, i32)> {
    let (_, frame) = entry(id)?;
    let (x, y, _, _) = content(frame, &displays());
    let source = CGEventSource::new(CGEventSourceStateID::CombinedSessionState).ok()?;
    let at = CGEvent::new(source).ok()?.location(); // global, origin at the top left of the main screen
    let (px, py) = ((at.x - x).floor() as i32, (at.y - y).floor() as i32);
    (px >= 0 && py >= 0 && px < width as i32 && py < height as i32).then_some((px, py))
}

/// Vision's text recognition (accurate, French then English, no language correction: place names). Vision's objects
/// are made for each reading, so the engine holds no state.
pub struct OcrEngine;

pub fn ocr_engine() -> Result<OcrEngine, String> {
    Ok(OcrEngine)
}

/// What the engine reads with, for the log.
pub fn ocr_language(_engine: &OcrEngine) -> String {
    "Vision fr-FR, en-US".into()
}

/// Nothing to install on macOS: Vision reads French and English as it comes.
pub fn install_ocr(_capability: &str, _allowed: impl FnOnce()) -> Result<(), String> {
    Err("nothing to install on macOS".into())
}

/// Lines read in a BGRA image (`width * height * 4` bytes), in image pixels.
pub fn recognize(_engine: &OcrEngine, bgra: &[u8], width: u32, height: u32) -> Result<Vec<OcrLine>, String> {
    use super::vision_box_to_frame;
    use core_graphics::base::{kCGBitmapByteOrder32Little, kCGImageAlphaPremultipliedFirst, kCGRenderingIntentDefault};
    use core_graphics::color_space::CGColorSpace;
    use core_graphics::data_provider::CGDataProvider;
    use core_graphics::image::CGImage as CgImage;
    use objc2::AnyThread;
    use objc2_foundation::{NSArray, NSDictionary, NSString};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};

    if width == 0 || height == 0 || bgra.len() < (width * height * 4) as usize {
        return Ok(Vec::new());
    }
    let image = CgImage::new(
        width as usize,
        height as usize,
        8,
        32,
        width as usize * 4,
        &CGColorSpace::create_device_rgb(),
        kCGBitmapByteOrder32Little | kCGImageAlphaPremultipliedFirst,
        &CGDataProvider::from_buffer(std::sync::Arc::new(bgra.to_vec())),
        false,
        kCGRenderingIntentDefault,
    );
    // SAFETY: the same CoreGraphics image, seen through objc2's binding
    let cg = unsafe { &*(foreign_types::ForeignType::as_ptr(&image) as *const objc2_core_graphics::CGImage) };
    let request = VNRecognizeTextRequest::new();
    request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
    request.setRecognitionLanguages(&NSArray::from_retained_slice(&[NSString::from_str("fr-FR"), NSString::from_str("en-US")]));
    request.setUsesLanguageCorrection(false);
    let handler = unsafe { VNImageRequestHandler::initWithCGImage_options(VNImageRequestHandler::alloc(), cg, &NSDictionary::new()) };
    let requests: [&VNRequest; 1] = [&request];
    handler.performRequests_error(&NSArray::from_slice(&requests)).map_err(|e| e.localizedDescription().to_string())?;
    let mut out = Vec::new();
    for observation in request.results().into_iter().flatten() {
        let Some(best) = observation.topCandidates(1).firstObject() else { continue };
        let b = unsafe { observation.boundingBox() };
        let (x, y, w, h) = vision_box_to_frame((b.origin.x, b.origin.y, b.size.width, b.size.height), width, height);
        out.push(OcrLine { text: best.string().to_string(), x, y, w, h });
    }
    Ok(out)
}

/// Each window's place and size, kept in points. tauri-plugin-window-state keeps pixels, each at the scale of the
/// screen the window was on, and gives them back at the scale of the screen macOS makes the window on (the one holding
/// the active window at launch): with a Retina screen beside a 1x one, the panel came back at half its size and below
/// its minimum width, its page cut (owner's Mac, 2026-11-28). Points are the Mac's one space for every screen.
#[derive(serde::Serialize, serde::Deserialize, Clone, Copy)]
struct Placed {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

const GEOMETRY_FILE: &str = ".window-geometry.json";
/// What the plugin wrote: read once, to keep the places players had.
const OLD_GEOMETRY_FILE: &str = ".window-state.json";
/// Never put back: the dev builds' overlay covers its screen, sized at each launch.
const NOT_KEPT: &[&str] = &["debug"];

static GEOMETRY: std::sync::Mutex<Option<std::collections::HashMap<String, Placed>>> = std::sync::Mutex::new(None);

fn load_geometry(app: &tauri::AppHandle) -> std::collections::HashMap<String, Placed> {
    let Ok(dir) = app.path().app_config_dir() else { return Default::default() };
    if let Some(kept) = std::fs::read_to_string(dir.join(GEOMETRY_FILE)).ok().and_then(|t| serde_json::from_str(&t).ok()) {
        return kept;
    }
    // the plugin's pixels, each back in points at the scale that puts it on a screen
    let Some(old) = std::fs::read_to_string(dir.join(OLD_GEOMETRY_FILE))
        .ok()
        .and_then(|t| serde_json::from_str::<std::collections::HashMap<String, serde_json::Value>>(&t).ok())
    else {
        return Default::default();
    };
    let screens = displays();
    let field = |v: &serde_json::Value, k: &str| v.get(k).and_then(serde_json::Value::as_f64);
    old.into_iter()
        .filter(|(label, _)| !NOT_KEPT.contains(&label.as_str()))
        .filter_map(|(label, v)| {
            let saved = (field(&v, "x")?, field(&v, "y")?, field(&v, "width")?, field(&v, "height")?);
            let (x, y, width, height) = migrated(saved, &screens)?;
            Some((label, Placed { x, y, width, height }))
        })
        .collect()
}

/// The window's outer top left and inner size, in points: each read at the window's own scale, so exact.
fn placed(window: &tauri::Window) -> Option<Placed> {
    if NOT_KEPT.contains(&window.label()) || window.is_minimized().unwrap_or(false) {
        return None;
    }
    let scale = window.scale_factor().ok()?;
    let at = window.outer_position().ok()?.to_logical::<f64>(scale);
    let size = window.inner_size().ok()?.to_logical::<f64>(scale);
    (size.width > 0.0 && size.height > 0.0).then_some(Placed { x: at.x, y: at.y, width: size.width, height: size.height })
}

fn remember(window: &tauri::Window) {
    let Some(p) = placed(window) else { return };
    if let Ok(mut kept) = GEOMETRY.lock() {
        kept.get_or_insert_default().insert(window.label().to_string(), p);
    }
}

/// Every window's place now, written to disk (the page asks after a move or a resize, a killed Dofight never exits).
pub fn save_geometry(app: &tauri::AppHandle) {
    for window in app.webview_windows().values() {
        remember(&window.as_ref().window());
    }
    let Some(kept) = GEOMETRY.lock().ok().and_then(|k| k.clone()) else { return };
    let Ok(dir) = app.path().app_config_dir() else { return };
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(json) = serde_json::to_vec_pretty(&kept) {
        let _ = std::fs::write(dir.join(GEOMETRY_FILE), json);
    }
}

/// Puts each window back where it was, in points, as it is made; keeps up with its moves and resizes, and writes them
/// at exit. Its place only while enough of it would show on a screen (`restored_position`).
pub fn geometry_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("geometry")
        .setup(|app, _| {
            let kept = load_geometry(app);
            if let Ok(mut g) = GEOMETRY.lock() {
                *g = Some(kept);
            }
            Ok(())
        })
        .on_window_ready(|window| {
            if NOT_KEPT.contains(&window.label()) {
                return;
            }
            let saved = GEOMETRY.lock().ok().and_then(|k| k.as_ref()?.get(window.label()).copied());
            if let Some(p) = saved {
                let _ = window.set_size(tauri::LogicalSize::new(p.width, p.height));
                let rect: Rect = (p.x, p.y, p.width, p.height);
                if let Some((x, y)) = restored_position(rect, &displays()) {
                    let _ = window.set_position(tauri::LogicalPosition::new(x, y));
                }
            }
            let w = window.clone();
            window.on_window_event(move |e| {
                if matches!(e, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::CloseRequested { .. }) {
                    remember(&w);
                }
            });
        })
        .on_event(|app, e| {
            if let tauri::RunEvent::Exit = e {
                save_geometry(app);
            }
        })
        .build()
}

/// The panel's AppKit window, on the main thread only.
fn with_ns_window(panel: &tauri::WebviewWindow, f: impl FnOnce(&NSWindow) + Send + 'static) {
    let window = panel.clone();
    let _ = panel.run_on_main_thread(move || {
        if let Ok(ptr) = window.ns_window() {
            // SAFETY: Tauri hands the panel's NSWindow, alive as long as the window, on the main thread here
            if let Some(ns) = unsafe { (ptr as *const NSWindow).as_ref() } {
                f(ns);
            }
        }
    });
}

/// NSStatusWindowLevel: over a full-screen game, under the system's own menus.
const OVERLAY_LEVEL: NSWindowLevel = 25;

/// In a module of its own: the macro brings AppKit's names in with it.
mod overlay {
    tauri_nspanel::tauri_panel! {
        panel!(OverlayPanel {
            config: {
                // the search field, a detached sheet (Escape closes it): `becomesKeyOnlyIfNeeded` says when
                can_become_key_window: true,
                can_become_main_window: false
            }
        })
    }
}
use overlay::OverlayPanel;

/// Turns one of Dofight's windows (the panel, the sheets, the example window) into a non-activating `NSPanel`: it
/// floats over every Space and over a full-screen app (Dofus in full screen), and answers the pointer without ever
/// activating Dofight.
///
/// macOS sends no mouse event at all to a plain `NSWindow` of an app that is not the active one, so nothing was
/// hovered until Dofight had been clicked, and that click took the focus from the game (owner, 2026-11-20). And only
/// such a panel is drawn over another app's full-screen Space: the sheets, left plain windows, never showed over a
/// full-screen Dofus (owner, 2026-11-28). They were left plain because tauri-nspanel's first `to_panel` crashed on a
/// window made at run time (`objc_release`) and on closing a converted window; its 2.1 retains the window it converts
/// and gives it back to Tauri before it closes (`restore_panel`).
fn to_overlay_panel(window: &tauri::WebviewWindow) {
    use tauri_nspanel::WebviewWindowExt;
    let window = window.clone();
    let _ = window.clone().run_on_main_thread(move || {
        // a plain window if it cannot be converted: it still shows, only the panel behaviour is missing
        let panel = match window.to_panel::<OverlayPanel>() {
            Ok(panel) => panel,
            Err(e) => {
                crate::diag::log("overlay", &format!("{} stays a plain window: {e:?}", window.label()));
                return;
            }
        };
        panel.set_level(OVERLAY_LEVEL as i64);
        panel.set_collection_behavior(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::FullScreenAuxiliary);
        // an NSPanel hides itself whenever its app stops being the active one, which is all the time here
        panel.set_hides_on_deactivate(false);
        if let Err(e) = panel.add_style_mask(NSWindowStyleMask::NonactivatingPanel) {
            crate::diag::log("overlay", &format!("{} activates Dofight when clicked: {e}", window.label()));
        }
        // the keyboard only when something really asks for it (the search field): with this off, a plain click on the
        // panel made it the key window and took Dofus out of focus (owner, 2026-11-20). Clicks still reach the page
        // without it, the windows having « acceptFirstMouse ».
        panel.set_becomes_key_only_if_needed(true);
        // mouse-moved events are not sent to a window that does not ask for them (hover)
        panel.set_accepts_mouse_moved_events(true);
        let closing = window.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if is_key(&closing) {
                    api.prevent_close();
                    close_key_panel(&closing);
                } else {
                    restore_panel(&closing.app_handle().clone(), closing.label());
                }
            }
        });
    });
}

/// How long a key window closed is left hidden before it goes: AppKit lets go of it on its next display cycle.
const KEY_LET_GO: std::time::Duration = std::time::Duration::from_millis(150);

fn is_key(window: &tauri::WebviewWindow) -> bool {
    let Ok(ptr) = window.ns_window() else { return false };
    // SAFETY: the window's own NSWindow, alive, on the main thread (window events are)
    unsafe { (ptr as *const NSWindow).as_ref() }.is_some_and(|ns| ns.isKeyWindow())
}

/// Closes the key window (a detached sheet or a card window, closed by its ✕ or Escape) in two steps. On a Mac with
/// a Touch Bar, AppKit observes the key window, and only lets go of it on the next display cycle: turned back into a
/// plain window before that (restore_panel swaps its class), the observation was lost, AppKit raised an exception
/// letting go of it and Dofight died (owner's MacBook Pro, 2026-12-16: « Cannot remove an observer
/// <_NSTouchBarFinderObservation> for the key path "nextResponder" »). Hidden first, it is no longer key; given back to
/// Tauri and destroyed once AppKit has let go.
fn close_key_panel(window: &tauri::WebviewWindow) {
    if let Ok(ptr) = window.ns_window() {
        // SAFETY: as in is_key
        if let Some(ns) = unsafe { (ptr as *const NSWindow).as_ref() } {
            ns.orderOut(None);
        }
    }
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(KEY_LET_GO);
        let closing = window.clone();
        let _ = window.run_on_main_thread(move || {
            restore_panel(closing.app_handle(), closing.label());
            let _ = closing.destroy();
        });
    });
}

/// Gives a converted window back to Tauri, as the window it made, before it is torn down: left a panel, closing a
/// detached sheet or quitting raised an Objective-C exception, which Rust cannot catch, and Dofight died with it
/// (owner, 2026-11-20). On the main thread (window events and the exit are).
fn restore_panel(app: &tauri::AppHandle, label: &str) {
    use tauri_nspanel::ManagerExt;
    let Ok(panel) = app.get_webview_panel(label) else { return };
    let _ = panel.set_style_mask(panel.as_panel().styleMask() & !NSWindowStyleMask::NonactivatingPanel);
    panel.to_window();
}

/// The same for every window left, as Dofight exits.
pub fn restore_panels(app: &tauri::AppHandle) {
    for label in app.webview_windows().into_keys() {
        restore_panel(app, &label);
    }
}

/// The panel, made once at launch.
pub fn float_panel(panel: &tauri::WebviewWindow) {
    to_overlay_panel(panel);
}

/// A side window: the sheets (`peek`, and a `peek-N` made at run time for the next sheets once one was detached), the
/// settings' example window, the dev builds' overlay. Each is a panel as the panel is (`to_overlay_panel`).
pub fn float_side(side: &tauri::WebviewWindow) {
    to_overlay_panel(side);
}

/// « open »: shown without activating Dofight (the game keeps the focus); « min » and « hidden »: hidden (the menu-bar
/// icon brings it back).
pub fn show_panel(panel: &tauri::WebviewWindow, mode: &str) -> Result<(), String> {
    let open = mode == "open";
    with_ns_window(panel, move |ns| {
        if open {
            ns.orderFrontRegardless();
        } else {
            ns.orderOut(None);
        }
    });
    Ok(())
}

/// A sheet the player dragged away is their own window from then on: a click on it may make it the key window, so
/// Escape closes it. The others never take the keyboard, so the game keeps it (owner, 2026-11-20).
pub fn detached_side(side: &tauri::WebviewWindow) {
    keyboard_side(side, true);
}

/// A sheet's search asked for the keyboard (side_keyboard, `on`), or gave it back: made the key window at once, then
/// back to a panel that never takes the keyboard on its own (to_overlay_panel).
pub fn keyboard_side(side: &tauri::WebviewWindow, on: bool) {
    use tauri_nspanel::ManagerExt;
    let window = side.clone();
    let _ = side.run_on_main_thread(move || {
        match window.app_handle().get_webview_panel(window.label()) {
            Ok(panel) if !on => {
                panel.set_becomes_key_only_if_needed(true);
            }
            Err(_) if !on => {}
            Ok(panel) => {
                panel.set_becomes_key_only_if_needed(false);
                panel.make_key_window();
            }
            // not converted (to_overlay_panel failed): a plain window takes the keyboard anyway
            Err(_) => {
                if let Ok(ptr) = window.ns_window() {
                    // SAFETY: the window's own NSWindow, alive, on the main thread
                    if let Some(ns) = unsafe { (ptr as *const NSWindow).as_ref() } {
                        ns.makeKeyWindow();
                    }
                }
            }
        }
    });
}

/// Shows a side window (a sheet, a preview) without making it the key window. Tauri's own `show()` does
/// `makeKeyAndOrderFront`, and macOS then sends what the pointer does to that sheet instead of the panel: hovering
/// another row did nothing at all until the pointer had left Dofight (owner, 2026-11-20).
pub fn show_side(side: &tauri::WebviewWindow) {
    with_ns_window(side, |ns| ns.orderFrontRegardless());
}

pub fn panel_shown(panel: &tauri::WebviewWindow) -> bool {
    panel.is_visible().unwrap_or(false)
}

/// At launch: no Dock icon (a menu-bar app), the panel floating, and the menu-bar icon that shows or hides it.
pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::image::Image;
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    // read here, on the main thread, for the reader's own thread to use (NSScreen is main-thread only)
    if let Some(monitor) = app.primary_monitor()? {
        CAPTURE_SCALE.store(monitor.scale_factor().round().max(1.0) as u32, std::sync::atomic::Ordering::Relaxed);
    }
    crate::diag::log("screen", &format!("captures at {} pixels per point", capture_scale()));
    // what differs from one Mac to the next and changes how a game on a second display is drawn and captured (a
    // player's M2, not reproduced on the owner's Intel Mac, 2026-12-04): « Displays have separate Spaces » is the one
    // setting that moves a full-screen window's title bar
    let separate_spaces = objc2::MainThreadMarker::new().map(objc2_app_kit::NSScreen::screensHaveSeparateSpaces);
    crate::diag::log(
        "screen",
        &format!(
            "macOS {}, {}, separate Spaces per display {}, screen recording allowed {}",
            objc2_foundation::NSProcessInfo::processInfo().operatingSystemVersionString(),
            std::env::consts::ARCH,
            separate_spaces.map_or("unknown".into(), |b| b.to_string()),
            unsafe { CGPreflightScreenCaptureAccess() },
        ),
    );
    if let Some(panel) = app.get_webview_window("panel") {
        float_panel(&panel);
    }
    // the sheets and the settings' example window too, so they show over a full-screen Dofus (float_side)
    for label in ["peek", "preview"] {
        if let Some(side) = app.get_webview_window(label) {
            float_side(&side);
        }
    }
    TrayIconBuilder::with_id("dofight")
        .icon(Image::from_bytes(include_bytes!("../../icons/menubar.png"))?)
        .icon_as_template(true)
        .tooltip("Dofight")
        .on_tray_icon_event(|tray, event| {
            // the page shows or hides the panel, as for the shortcut: hiding it there also hides the sheet or hover
            // card beside it. Hidden from here, a monster's card stayed on the desktop after Dofus was closed (a
            // player's Mac, 2026-12-16).
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                use tauri::Emitter;
                let _ = tray.app_handle().emit("panel:toggle", ());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_of_an_unknown_window_never_panics() {
        // no window 0: gone, or refused on a machine where Dofight may not record the screen
        assert!(matches!(capture(0), Err(CaptureError::Gone | CaptureError::Permission | CaptureError::Failed)));
    }

    #[test]
    fn a_blank_image_reads_nothing() {
        let white = vec![255u8; 200 * 50 * 4];
        assert_eq!(recognize(&OcrEngine, &white, 200, 50).unwrap(), vec![]);
    }
}
