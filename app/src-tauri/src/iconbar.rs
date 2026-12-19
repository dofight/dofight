//! In a fight or not, from Dofus's top-left icon bar: the eye and the « i » show only out of a fight (the Havre-Sac
//! bar has the « i » but no eye), the heart only in a fight (see iconbar_refs.rs). No text is read, so it works whatever the game's language, and it costs a few milliseconds.
//! Folded away, the bar shows a « + » alone in a fight and the « + » and the eye out of one; the unfolded bar has a
//! « − » there instead. So the « + » with no eye is a fight. When none of this is there (a window covers the bar),
//! the answer is « unknown » and the texts decide, as before.
//!
//! The icons are compared by normalised correlation of grey levels (a lit, a greyed or an orange icon of the same
//! shape match alike), anywhere in the top-left corner (the bar may sit a little elsewhere). On ~220 saved frames
//! the real icons score 0.95 or more and everything else under 0.8. They are drawn at the window's size unless the
//! game's interface size is set in its options: `bar_height` then finds the size they are drawn at.

use crate::iconbar_refs::{
    EYE, EYE_B, EYE_H, EYE_W, HEART, HEART_B, HEART_H, HEART_W, ICON_FRAME_H, INFO, INFO_H, INFO_W, PLUS, PLUS_H,
    PLUS_W,
};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Bar {
    Fight,
    Calm,
    Unknown,
}

/// Where the icons are looked for (frame pixels at ICON_FRAME_H high).
const AREA_W: u32 = 260;
const AREA_H: u32 = 44;
/// A correlation at least this high is the icon.
const MATCH: f32 = 0.9;
/// The « + » of a folded bar scores 0.90 to 1.00 from a 1009- down to an 800-pixel-high window (0.902 at 847), and
/// the « − » of an unfolded bar, the closest thing to it, 0.71 to 0.75 on Windows and 0.67 to 0.69 on the Mac;
/// covered bars 0.31 to 0.57. Halfway between, rather than the 0.90 of the other icons, which the « + » only just
/// reaches at 847 (owner's frames, 2026-11-26).
const PLUS_MATCH: f32 = 0.85;

/// The top-left corner in grey levels, scaled to the icons' frame height. `bgra` is `width` × `height` from the
/// window's top left (the whole window, or only its header corner); `window_h` is the window's height.
fn corner(bgra: &[u8], width: u32, height: u32, window_h: u32) -> Option<Vec<f32>> {
    let scale = window_h as f32 / ICON_FRAME_H as f32;
    // the window's own corner, far enough in to hold the area once it is scaled back up
    if (AREA_W as f32 * scale) as u32 >= width || (AREA_H as f32 * scale) as u32 >= height {
        return None;
    }
    let grey = |x: u32, y: u32| {
        let i = ((y.min(height - 1) * width + x.min(width - 1)) * 4) as usize;
        (bgra[i] as u32 * 114 + bgra[i + 1] as u32 * 587 + bgra[i + 2] as u32 * 299) as f32 / 1000.0
    };
    // how many captured pixels one pixel of the icons' frame covers, when the capture holds more of them
    let step = scale.round().max(1.0) as u32;
    let mut out = Vec::with_capacity((AREA_W * AREA_H) as usize);
    for y in 0..AREA_H {
        for x in 0..AREA_W {
            // never the nearest pixel: the icons are drawn at the window's own size, so anything but a
            // 1009-pixel-high game lands between pixels. Taking the nearest dropped the eye of a calm bar from 0.99
            // to 0.89 and its « i » from 1.00 to 0.91 at a 847-pixel-high window, a hair over the 0.90 a match
            // needs, and under it at 800 — where no fight was seen at all (owner, 2026-11-21).
            let (fx, fy) = (x as f32 * scale, y as f32 * scale);
            out.push(if step > 1 {
                // the capture holds more pixels than the frame the icons were measured in (a Retina screen): each
                // one is the whole square it stands for, averaged. Mixing the four nearest instead skips the rest
                // and the « i » of a calm bar fell from 0.94 to 0.90 (owner, 2026-11-21).
                let (x0, y0) = (fx.round() as u32, fy.round() as u32);
                let mut sum = 0.0;
                for dy in 0..step {
                    for dx in 0..step {
                        sum += grey(x0 + dx, y0 + dy);
                    }
                }
                sum / (step * step) as f32
            } else {
                let (x0, y0) = (fx.floor() as u32, fy.floor() as u32);
                let (tx, ty) = (fx - x0 as f32, fy - y0 as f32);
                let above = grey(x0, y0) * (1.0 - tx) + grey(x0 + 1, y0) * tx;
                let below = grey(x0, y0 + 1) * (1.0 - tx) + grey(x0 + 1, y0 + 1) * tx;
                above * (1.0 - ty) + below * ty
            });
        }
    }
    Some(out)
}

/// The icon's grey levels minus their mean, and their norm.
fn centred(icon: &[u8]) -> (Vec<f32>, f32) {
    let mean = icon.iter().map(|&v| v as f32).sum::<f32>() / icon.len() as f32;
    let c: Vec<f32> = icon.iter().map(|&v| v as f32 - mean).collect();
    let norm = c.iter().map(|v| v * v).sum::<f32>().sqrt();
    (c, norm)
}

/// Best normalised correlation anywhere in the corner, over every known look of the icon.
///
/// One saved look is not enough: the eye taken from the saved Windows frames scores 0.89 on what the owner's Mac
/// captures, a hair under the 0.90 a match needs. The looks are walked together at each place rather than one after
/// the other, so the patch and its mean are worked out once however many there are (owner, 2026-11-21).
fn best(area: &[f32], looks: &[&[u8]], w: u32, h: u32) -> f32 {
    best_at(area, looks, w, h).0
}

/// `best`, and where in the corner it was found (the icon's top left).
fn best_at(area: &[f32], looks: &[&[u8]], w: u32, h: u32) -> (f32, u32, u32) {
    let centred: Vec<(Vec<f32>, f32)> = looks.iter().map(|icon| centred(icon)).collect();
    let n = (w * h) as f32;
    let mut top = (0f32, 0u32, 0u32);
    let mut patch = vec![0f32; (w * h) as usize];
    for y0 in 0..=AREA_H - h {
        for x0 in 0..=AREA_W - w {
            let mut sum = 0f32;
            for y in 0..h {
                let row = ((y0 + y) * AREA_W + x0) as usize;
                let line = &area[row..row + w as usize];
                sum += line.iter().sum::<f32>();
                patch[(y * w) as usize..((y + 1) * w) as usize].copy_from_slice(line);
            }
            let mean = sum / n;
            let mut var = 0f32;
            for p in patch.iter_mut() {
                *p -= mean;
                var += *p * *p;
            }
            if var <= 0.0 {
                continue;
            }
            let spread = var.sqrt();
            for (t, t_norm) in &centred {
                let num: f32 = patch.iter().zip(t).map(|(d, v)| d * v).sum();
                let score = num / (spread * t_norm);
                if score > top.0 {
                    top = (score, x0, y0);
                }
            }
        }
    }
    top
}

/// How much the eye, the « i » and the heart are seen (0..1).
pub fn scores(bgra: &[u8], width: u32, height: u32) -> (f32, f32, f32) {
    scores_in(bgra, width, height, height)
}

/// `scores` on the window's top-left piece only (the header corner captured alone), the window being `window_h` high.
pub fn scores_in(bgra: &[u8], width: u32, height: u32, window_h: u32) -> (f32, f32, f32) {
    match corner(bgra, width, height, window_h) {
        Some(area) => (
            best(&area, &[&EYE, &EYE_B], EYE_W, EYE_H),
            best(&area, &[&INFO], INFO_W, INFO_H),
            best(&area, &[&HEART, &HEART_B], HEART_W, HEART_H),
        ),
        None => (0.0, 0.0, 0.0),
    }
}

/// How much the « + » of a folded bar is seen (0..1), on the window's top-left piece, the window being `window_h` high.
pub fn plus_in(bgra: &[u8], width: u32, height: u32, window_h: u32) -> f32 {
    corner(bgra, width, height, window_h).map_or(0.0, |area| best(&area, &[&PLUS], PLUS_W, PLUS_H))
}

/// Whether the button after the « + » is there, its eye hidden or not.
///
/// A folded calm bar is the « + » and the eye's button next to it; in a fight the bar's panel stops right after the
/// « + », and what follows is the game. The eye alone cannot tell them apart: hiding only its last quarter drops it
/// from 0.99 to 0.62, as low as a fight's 0.51 to 0.59 (review, 2026-11-26). The button's body above and below the
/// eye can: a flat grey, 72 to 82, where a fight frame shows the map. Taken from the « + »'s own place (its template
/// starts 30 frame pixels before that button's body, 3 rows under its top), and only the first 6 columns, so a game
/// panel covering the eye from the right still leaves them.
fn eye_button(area: &[f32], plus_x: u32, plus_y: u32) -> bool {
    let at = |dx: u32, y: i64| -> Option<f32> {
        let (x, y) = (plus_x + dx, plus_y as i64 + y);
        (x < AREA_W && (0..AREA_H as i64).contains(&y)).then(|| area[(y as u32 * AREA_W + x) as usize])
    };
    let mut seen = Vec::new();
    for dx in 30..36 {
        for dy in (-3..2).chain(16..22) {
            match at(dx, dy) {
                Some(v) => seen.push(v),
                None => return false,
            }
        }
    }
    let (lo, hi) = seen.iter().fold((f32::MAX, f32::MIN), |(lo, hi), &v| (lo.min(v), hi.max(v)));
    let mean = seen.iter().sum::<f32>() / seen.len() as f32;
    (45.0..=120.0).contains(&mean) && hi - lo <= 25.0
}

/// A folded bar in a fight: the « + », and no button after it.
fn folded_fight(bgra: &[u8], width: u32, height: u32, window_h: u32) -> bool {
    let Some(area) = corner(bgra, width, height, window_h) else { return false };
    let (plus, x, y) = best_at(&area, &[&PLUS], PLUS_W, PLUS_H);
    plus >= PLUS_MATCH && !eye_button(&area, x, y)
}

/// The frame heights `bar_height` tries: from SEARCH_FROM of the window's height to SEARCH_TO, each SEARCH_STEP times
/// the one before, then around the best one in steps of REFINE_STEP of it, REFINE_STEPS each way.
const SEARCH_FROM: f32 = 0.3;
const SEARCH_TO: f32 = 1.3;
const SEARCH_STEP: f32 = 1.04;
const REFINE_STEP: f32 = 0.005;
const REFINE_STEPS: i32 = 8;

/// The frame height the icon bar is drawn for, to pass to `read_bar_in` when it is not the window's own. Dofus draws
/// its interface at the window's size by default, and at a fixed size, whatever the window, once its interface size is
/// set in its options.
///
/// A height is kept only when two of a calm bar's icons match at it (the eye and the « i », or a folded bar's « + »
/// and eye): one icon alone, among so many sizes, could be anything round. A fight's bar shows only the heart, so the
/// size is found out of a fight. About half a second: meant to be called once per window size, not every tick. None
/// when no height shows two icons (the bar covered, the Havre-Sac, a fight).
pub fn bar_height(bgra: &[u8], width: u32, height: u32, window_h: u32) -> Option<u32> {
    // how many of the three icons match, then how well those do (an icon the bar does not show must not count)
    let seen = |frame_h: u32| -> Option<(usize, f32)> {
        let area = corner(bgra, width, height, frame_h)?;
        let scores = [
            (best(&area, &[&EYE, &EYE_B], EYE_W, EYE_H), MATCH),
            (best(&area, &[&INFO], INFO_W, INFO_H), MATCH),
            (best(&area, &[&PLUS], PLUS_W, PLUS_H), PLUS_MATCH),
        ];
        let matched = scores.iter().filter(|(s, m)| s >= m);
        Some((matched.clone().count(), matched.map(|(s, _)| s).sum()))
    };
    let better = |a: &(usize, f32), b: &(usize, f32)| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1));
    let mut top: Option<(u32, (usize, f32))> = None;
    let keep = |frame_h: u32, top: &mut Option<(u32, (usize, f32))>| {
        if let Some(s) = seen(frame_h) {
            if top.is_none_or(|(_, t)| better(&s, &t).is_gt()) {
                *top = Some((frame_h, s));
            }
        }
    };
    let mut h = window_h as f32 * SEARCH_FROM;
    while h <= window_h as f32 * SEARCH_TO {
        keep(h.round() as u32, &mut top);
        h *= SEARCH_STEP;
    }
    let (coarse, _) = top?;
    for k in (-REFINE_STEPS..=REFINE_STEPS).filter(|&k| k != 0) {
        keep((coarse as f32 * (1.0 + k as f32 * REFINE_STEP)).round() as u32, &mut top);
    }
    top.filter(|(_, (matched, _))| *matched >= 2).map(|(frame_h, _)| frame_h)
}

pub fn read_bar(bgra: &[u8], width: u32, height: u32) -> Bar {
    read_bar_in(bgra, width, height, height)
}

/// `read_bar` on the window's top-left piece only, the window being `window_h` high.
pub fn read_bar_in(bgra: &[u8], width: u32, height: u32, window_h: u32) -> Bar {
    let (eye, info, heart) = scores_in(bgra, width, height, window_h);
    match (eye >= MATCH || info >= MATCH, heart >= MATCH) {
        (true, false) => Bar::Calm,
        (false, true) => Bar::Fight,
        // folded away: the « + » alone is a fight (with the eye, it was calm above; with the eye's button but the
        // eye hidden, it stays unknown and the texts decide, as before)
        (false, false) if folded_fight(bgra, width, height, window_h) => Bar::Fight,
        _ => Bar::Unknown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The saved corner crops (200×34, top left of 1920×1009 frames) are pasted into a frame of that size.
    fn frame(name: &str) -> (Vec<u8>, u32, u32) {
        let path = format!("{}/tests/fixtures/iconbar/{name}", env!("CARGO_MANIFEST_DIR"));
        let img = image::open(path).unwrap().to_rgba8();
        let (w, h) = (1920u32, 1009u32);
        let mut px = vec![0u8; (w * h * 4) as usize];
        for (x, y, p) in img.enumerate_pixels() {
            let i = ((y * w + x) * 4) as usize;
            px[i..i + 4].copy_from_slice(&[p[2], p[1], p[0], 255]);
        }
        (px, w, h)
    }

    #[test]
    fn tells_fights_from_calm_by_the_eye_the_info_and_the_heart() {
        let dir = format!("{}/tests/fixtures/iconbar", env!("CARGO_MANIFEST_DIR"));
        let mut checked = 0;
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            let expected = match name.split('_').next().unwrap() {
                "fight" => Bar::Fight,
                "calm" => Bar::Calm,
                _ => Bar::Unknown, // covered or hidden bar
            };
            let (px, w, h) = frame(&name);
            assert_eq!(read_bar(&px, w, h), expected, "{name}: eye, info, heart {:?}", scores(&px, w, h));
            // the « − » of an unfolded bar and the covered ones sit at 0.31 to 0.75: keep them clear of PLUS_MATCH
            if !name.contains("folded") {
                assert!(plus_in(&px, w, h, h) < 0.8, "{name}: + {:.2}", plus_in(&px, w, h, h));
            }
            checked += 1;
        }
        assert!(checked >= 10);
    }

    /// A frame rendered smaller, as the game draws its icons in a smaller window: the closest stand-in there is for
    /// a game played at anything but 1009 pixels high.
    fn smaller(px: &[u8], w: u32, h: u32, nh: u32) -> (Vec<u8>, u32, u32) {
        let nw = (w as f32 * nh as f32 / h as f32).round() as u32;
        let mut out = vec![0u8; (nw * nh * 4) as usize];
        let at = |x: i64, y: i64, c: usize| px[((y.clamp(0, h as i64 - 1) * w as i64 + x.clamp(0, w as i64 - 1)) * 4) as usize + c] as f32;
        for y in 0..nh {
            for x in 0..nw {
                let (fx, fy) = ((x as f32 + 0.5) * w as f32 / nw as f32 - 0.5, (y as f32 + 0.5) * h as f32 / nh as f32 - 0.5);
                let (x0, y0) = (fx.floor() as i64, fy.floor() as i64);
                let (tx, ty) = (fx - x0 as f32, fy - y0 as f32);
                for c in 0..3 {
                    let a = at(x0, y0, c) * (1.0 - tx) + at(x0 + 1, y0, c) * tx;
                    let b = at(x0, y0 + 1, c) * (1.0 - tx) + at(x0 + 1, y0 + 1, c) * tx;
                    out[((y * nw + x) * 4) as usize + c] = (a * (1.0 - ty) + b * ty).round() as u8;
                }
                out[((y * nw + x) * 4) as usize + 3] = 255;
            }
        }
        (out, nw, nh)
    }

    /// The top-left 640×140 of a 3738×2118 window, the game's interface size set to 100 % or 130 %.
    fn interface_sized(name: &str) -> (Vec<u8>, u32, u32) {
        let path = format!("{}/tests/fixtures/iconbar-interface-size/{name}", env!("CARGO_MANIFEST_DIR"));
        let img = image::open(path).unwrap().to_rgba8();
        let (w, h) = img.dimensions();
        let mut px = img.into_raw();
        px.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
        (px, w, h)
    }

    #[test]
    fn a_bar_drawn_at_the_interfaces_own_size_is_found_and_read() {
        // at the window's own height the icons are too big to match
        for (name, near) in [("calm_100pct_2118.png", 1100), ("calm_130pct_2118.png", 1600)] {
            let (px, w, h) = interface_sized(name);
            assert_eq!(read_bar_in(&px, w, h, 2118), Bar::Unknown, "{name} at the window's height");
            let found = bar_height(&px, w, h, 2118).unwrap_or_else(|| panic!("{name}: no height"));
            assert!(found.abs_diff(near) <= near / 10, "{name}: {found}");
            assert_eq!(read_bar_in(&px, w, h, found), Bar::Calm, "{name} at {found}: {:?}", scores_in(&px, w, h, found));
        }
    }

    #[test]
    fn a_calm_bar_at_the_windows_own_size_is_found_there() {
        let dir = format!("{}/tests/fixtures/iconbar", env!("CARGO_MANIFEST_DIR"));
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            // the Havre-Sac's bar has the « i » and no eye: one icon is not enough
            if !name.starts_with("calm") || name.contains("havresac") {
                continue;
            }
            let (px, w, h) = frame(&name);
            let found = bar_height(&px, w, h, h).unwrap_or_else(|| panic!("{name}: no height"));
            // a folded bar's eye and « + » match over a range of heights: any of them reads it right
            assert!(found.abs_diff(h) <= h / 10, "{name}: {found}");
            assert_eq!(read_bar_in(&px, w, h, found), Bar::Calm, "{name} at {found}");
        }
    }

    #[test]
    fn no_size_is_settled_on_a_covered_bar_or_in_a_fight() {
        // a size found on a menu over the bar, or on a fight's bar, would be kept until the window changes size
        let dir = format!("{}/tests/fixtures/iconbar", env!("CARGO_MANIFEST_DIR"));
        let mut checked = 0;
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            if name.starts_with("calm") {
                continue;
            }
            let (px, w, h) = frame(&name);
            assert_eq!(bar_height(&px, w, h, h), None, "{name}");
            checked += 1;
        }
        assert!(checked >= 4);
    }

    #[test]
    fn tells_fights_from_calm_in_a_smaller_window_too() {
        // the saved frames are 1009 pixels high, the height the icons were measured at, so nothing but this test
        // ever asks what happens between pixels. A Mac windowed game is 847 high and saw no fight at all: the eye of
        // a calm bar scored 0.89 and its « i » 0.91 against the 0.90 a match needs, and 0.88 and 0.89 at 800
        // (owner, 2026-11-21). The icons are read between pixels now, and the scores are back above 0.95.
        let dir = format!("{}/tests/fixtures/iconbar", env!("CARGO_MANIFEST_DIR"));
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            let expected = match name.split('_').next().unwrap() {
                "fight" => Bar::Fight,
                "calm" => Bar::Calm,
                _ => continue, // a covered bar: nothing to find at any size
            };
            let (px, w, h) = frame(&name);
            for nh in [950, 847, 800] {
                let (small, sw, sh) = smaller(&px, w, h, nh);
                assert_eq!(read_bar(&small, sw, sh), expected, "{name} at {nh} high: eye, info, heart {:?}", scores(&small, sw, sh));
            }
        }
    }

    /// A folded calm bar whose eye is partly hidden by the game itself (a tooltip, a menu, a Dofus window) still shows
    /// its « + »: that must not make it a fight, since a fight holds the header's zone until the bar is calm again
    /// (review, 2026-11-26). Other windows do not count: the capture is the game's own drawing (PrintWindow, the Mac's
    /// window capture), which they never cover — only the Windows fallback to the screen's pixels sees them.
    #[test]
    fn a_folded_calm_bar_with_its_eye_partly_hidden_is_not_a_fight() {
        let (px, w, h) = frame("calm_folded.png");
        let paint = |px: &mut Vec<u8>, xs: std::ops::Range<u32>, ys: std::ops::Range<u32>, grey: u8| {
            for y in ys {
                for x in xs.clone() {
                    let i = ((y * w + x) * 4) as usize;
                    px[i..i + 4].copy_from_slice(&[grey, grey, grey, 255]);
                }
            }
        };
        // a dark game panel over the eye from the right, down to the last quarter of it and over most of it
        for from in [48u32, 44, 45] {
            let mut hidden = px.clone();
            paint(&mut hidden, from..120, 0..34, 24);
            assert_ne!(read_bar(&hidden, w, h), Bar::Fight, "window from x {from}: {:?}", scores(&hidden, w, h));
        }
        // a game tooltip over the eye itself, the button's body showing above and below it
        let mut hidden = px.clone();
        paint(&mut hidden, 34..60, 9..23, 200);
        assert_ne!(read_bar(&hidden, w, h), Bar::Fight, "tooltip on the eye: {:?}", scores(&hidden, w, h));
        // and the real fight frames are still fights once the eye's place is checked
        for name in ["fight_folded_prep.png"] {
            let (px, w, h) = frame(name);
            assert_eq!(read_bar(&px, w, h), Bar::Fight, "{name}");
        }
    }

    #[test]
    fn tells_fights_from_calm_on_the_macs_own_capture() {
        // What the owner's Mac really captures: the eye of a calm bar scored 0.894 there against the 0.90 a match
        // needs — it answered, but by a hair, and no test held anything but the saved Windows frames. These two are
        // the icon bar alone, 240 × 40 of a 1440×847 game's corner: no name of any kind is in them.
        //
        // Not a theme: all eleven of the game's themes score the same (0.94, 0.98, 0.76). This is a Retina window
        // asked for at point size, which comes back softer than a frame saved on Windows (owner, 2026-11-21).
        //
        // Its « i » is deliberately not among the looks: a round disc with a small mark, close enough to other
        // round things that adding it read a menu covering the bar as a calm bar (0.915).
        //
        // The `_retina_1694` ones are the same 847-point game captured at the Retina screen's own size, as a run
        // reads it: a calm bar's eye 0.975 and « i » 0.924, the Havre-Sac's « i » 0.926 (no eye there), a fight's
        // heart 0.989; nothing else reaches 0.82. An « i » cut from them lifts these to 1.00 but the covered menu
        // to 0.920 as well, so it still stays out (owner, 2026-11-22).
        //
        // `calm_folded_1379` is a player's Mac, a 2560×1440 screen at 1x, the bar folded out of a fight (« + », eye
        // and an exit icon): eye 0.96, « + » 0.98, cut to the bar alone, colour profile dropped. No folded bar in a fight from a Mac yet; a
        // Windows one shown at twice its size, as a Retina screen would, reads « + » 0.98 (2026-11-26).
        let dir = format!("{}/tests/fixtures/iconbar-mac", env!("CARGO_MANIFEST_DIR"));
        let mut checked = 0;
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            let expected = if name.starts_with("fight") { Bar::Fight } else { Bar::Calm };
            let window_h: u32 = name.trim_end_matches(".png").rsplit('_').next().unwrap().parse().unwrap();
            let img = image::open(format!("{}/tests/fixtures/iconbar-mac/{name}", env!("CARGO_MANIFEST_DIR")))
                .unwrap()
                .to_rgba8();
            let (w, h) = img.dimensions();
            let mut px = vec![0u8; (w * h * 4) as usize];
            for (x, y, p) in img.enumerate_pixels() {
                let i = ((y * w + x) * 4) as usize;
                px[i..i + 4].copy_from_slice(&[p[2], p[1], p[0], 255]);
            }
            assert_eq!(
                read_bar_in(&px, w, h, window_h),
                expected,
                "{name}: eye, info, heart {:?}",
                scores_in(&px, w, h, window_h)
            );
            checked += 1;
        }
        assert_eq!(checked, 6);
    }

    #[test]
    fn reads_the_bar_on_the_header_corner_alone() {
        // only the header corner is captured (owner, 2026-11-20): every saved frame gets the same answer from it
        let dir = format!("{}/tests/fixtures/iconbar", env!("CARGO_MANIFEST_DIR"));
        for entry in std::fs::read_dir(dir).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            let (px, w, h) = frame(&name);
            let (cw, ch) = crate::screen::corner_size(w, h);
            let mut piece = Vec::new();
            for y in 0..ch {
                let start = (y * w * 4) as usize;
                piece.extend_from_slice(&px[start..start + (cw * 4) as usize]);
            }
            assert_eq!(read_bar_in(&piece, cw, ch, h), read_bar(&px, w, h), "{name}");
        }
    }
}
