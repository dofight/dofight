//! Every call that touches the operating system, behind one set of functions: `win.rs` on Windows (Win32 capture,
//! Windows OCR), `mac.rs` on macOS (CoreGraphics, ScreenCaptureKit, Vision, AppKit), `linux.rs` on Linux (the X
//! server, XWayland under Wayland, and Tesseract). The reading logic (screen.rs, iconbar.rs) only uses these, so it
//! is the same on all three. Nothing here ever sends anything to the game.

use serde::Serialize;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod mac;
mod shared;
#[cfg(target_os = "linux")]
mod tesseract;
#[cfg(windows)]
mod win;

#[cfg(target_os = "linux")]
pub use linux::*;
#[cfg(target_os = "macos")]
pub use mac::*;
#[cfg(windows)]
pub use win::*;
#[allow(unused_imports)] // used by the macOS half; tested on every system
pub use shared::*;

/// A game window: an `HWND` on Windows, a CGWindowID on macOS, an X11 window on Linux.
pub type WindowId = isize;

/// A captured window's content: BGRA pixels, width, height (`capture_scale()` pixels per point: two on a Retina Mac).
pub type Frame = (Vec<u8>, u32, u32);

/// A visible Dofus window (its title starts with the character's name).
#[derive(Debug, Clone, Serialize)]
pub struct DofusWindow {
    pub id: WindowId,
    pub title: String,
}

/// Why a window could not be captured.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaptureError {
    /// The window is no longer there.
    Gone,
    /// Minimised (nothing to read).
    Minimized,
    /// macOS: « Enregistrement de l'écran » not granted to Dofight (never on Windows or Linux).
    Permission,
    Failed,
}
