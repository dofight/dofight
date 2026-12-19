//! Tesseract through its C API. The system's libtesseract is loaded at run time rather than linked, so Dofight starts
//! without it and finds it once installed (screen.rs OCR_RETRY). An engine is kept for many readings: loading a
//! language is slow.

use crate::ocr::OcrLine;
use libloading::Library;
use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::ptr;
use std::sync::Mutex;

/// The library's names, newest first.
const LIBRARIES: [&str; 3] = ["libtesseract.so.5", "libtesseract.so.4", "libtesseract.so"];

/// The languages tried, in this order: French first, as on Windows (`crate::ocr::pick_ocr_language`).
const LANGUAGES: [&str; 2] = ["fra", "eng"];

/// TessPageSegMode: PSM_AUTO, the layout found by Tesseract, as Windows OCR and Vision do.
const PSM_AUTO: c_int = 3;
/// TessPageIteratorLevel: RIL_TEXTLINE, one result per line.
const RIL_TEXTLINE: c_int = 2;
/// The resolution the images are declared at, matching the size of the game's text in them (Tesseract assumes 70
/// otherwise, and warns).
const SOURCE_PPI: c_int = 144;

/// The white margin added around each image: Tesseract misreads text close to the image's edge.
const MARGIN: usize = 16;
/// Below this grey a pixel is ink, for `clear_edges`. It must stay under the tooltips' background, which the reading
/// turns light grey.
const INK: u8 = 210;
/// The blur's sigma, in pixels: the header's letters are enlarged pixel by pixel (screen.rs), and Tesseract misreads
/// their stepped strokes. The margin, the ink threshold and the blur are tuned on the screen fixtures.
const BLUR: [f32; 5] = blur_kernel(0.6);

/// Lines Tesseract is less sure of than this (0 to 100) are dropped: it reads shapes that are not text (the icon bar
/// above the map's name) as a line of marks, at 0 to 15, while text, even misread, is at 45 or more.
const MIN_CONFIDENCE: f32 = 30.0;

type Api = *mut c_void;
type Iterator = *mut c_void;

/// The C API's functions used here (tesseract/capi.h), looked up once in the library.
struct Functions {
    version: unsafe extern "C" fn() -> *const c_char,
    create: unsafe extern "C" fn() -> Api,
    delete: unsafe extern "C" fn(Api),
    end: unsafe extern "C" fn(Api),
    set_variable: unsafe extern "C" fn(Api, *const c_char, *const c_char) -> c_int,
    init3: unsafe extern "C" fn(Api, *const c_char, *const c_char) -> c_int,
    set_page_seg_mode: unsafe extern "C" fn(Api, c_int),
    set_image: unsafe extern "C" fn(Api, *const u8, c_int, c_int, c_int, c_int),
    set_source_resolution: unsafe extern "C" fn(Api, c_int),
    recognize: unsafe extern "C" fn(Api, *mut c_void) -> c_int,
    clear: unsafe extern "C" fn(Api),
    get_iterator: unsafe extern "C" fn(Api) -> Iterator,
    iterator_delete: unsafe extern "C" fn(Iterator),
    iterator_next: unsafe extern "C" fn(Iterator, c_int) -> c_int,
    iterator_text: unsafe extern "C" fn(Iterator, c_int) -> *mut c_char,
    iterator_confidence: unsafe extern "C" fn(Iterator, c_int) -> f32,
    iterator_page: unsafe extern "C" fn(Iterator) -> *mut c_void,
    bounding_box: unsafe extern "C" fn(*mut c_void, c_int, *mut c_int, *mut c_int, *mut c_int, *mut c_int) -> c_int,
    delete_text: unsafe extern "C" fn(*mut c_char),
}

impl Functions {
    /// SAFETY: `lib` is a libtesseract; each symbol is declared as capi.h declares it.
    unsafe fn load(lib: &Library) -> Result<Self, libloading::Error> {
        unsafe {
            Ok(Functions {
                version: *lib.get(b"TessVersion\0")?,
                create: *lib.get(b"TessBaseAPICreate\0")?,
                delete: *lib.get(b"TessBaseAPIDelete\0")?,
                end: *lib.get(b"TessBaseAPIEnd\0")?,
                set_variable: *lib.get(b"TessBaseAPISetVariable\0")?,
                init3: *lib.get(b"TessBaseAPIInit3\0")?,
                set_page_seg_mode: *lib.get(b"TessBaseAPISetPageSegMode\0")?,
                set_image: *lib.get(b"TessBaseAPISetImage\0")?,
                set_source_resolution: *lib.get(b"TessBaseAPISetSourceResolution\0")?,
                recognize: *lib.get(b"TessBaseAPIRecognize\0")?,
                clear: *lib.get(b"TessBaseAPIClear\0")?,
                get_iterator: *lib.get(b"TessBaseAPIGetIterator\0")?,
                iterator_delete: *lib.get(b"TessResultIteratorDelete\0")?,
                iterator_next: *lib.get(b"TessResultIteratorNext\0")?,
                iterator_text: *lib.get(b"TessResultIteratorGetUTF8Text\0")?,
                iterator_confidence: *lib.get(b"TessResultIteratorConfidence\0")?,
                iterator_page: *lib.get(b"TessResultIteratorGetPageIterator\0")?,
                bounding_box: *lib.get(b"TessPageIteratorBoundingBox\0")?,
                delete_text: *lib.get(b"TessDeleteText\0")?,
            })
        }
    }
}

/// The system's libtesseract, loaded once and never unloaded: unloading it would unload the OpenMP runtime it uses
/// while OpenMP's threads still run. A failed load is not kept, so it is tried again.
struct Loaded {
    functions: Functions,
    version: String,
    _library: Library,
}

static LOADED: Mutex<Option<&'static Loaded>> = Mutex::new(None);

/// One Tesseract engine, its language loaded.
pub struct Tesseract {
    api: Api,
    loaded: &'static Loaded,
    /// « Tesseract 5.5.1, fra », for the log.
    name: String,
    /// One reading at a time: an engine holds the image it reads.
    busy: Mutex<()>,
}

// SAFETY: the engine has no tie to the thread that made it, and `busy` lets one thread at a time use it.
unsafe impl Send for Tesseract {}
unsafe impl Sync for Tesseract {}

impl Drop for Tesseract {
    fn drop(&mut self) {
        // SAFETY: `api` was made by this library's TessBaseAPICreate and is let go of once
        unsafe {
            (self.loaded.functions.end)(self.api);
            (self.loaded.functions.delete)(self.api);
        }
    }
}

impl Tesseract {
    /// The system's Tesseract with its French data, else its English data; an error saying what is missing.
    pub fn new() -> Result<Self, String> {
        // held until the engine is made: some of Tesseract's settings (`debug_file`) are global
        let mut slot = LOADED.lock().unwrap_or_else(|p| p.into_inner());
        let loaded = match *slot {
            Some(loaded) => loaded,
            None => {
                // SAFETY: loading the system's libtesseract runs its initialisers, which only set up the library
                let mut refused = Vec::new();
                let library = LIBRARIES
                    .iter()
                    .find_map(|name| unsafe { Library::new(name) }.map_err(|e| refused.push(e.to_string())).ok())
                    .ok_or_else(|| format!("Tesseract cannot be loaded ({})", refused.join("; ")))?;
                // SAFETY: the library is a libtesseract, found by its name
                let functions = unsafe { Functions::load(&library) }.map_err(|e| format!("libtesseract without its C API: {e}"))?;
                // SAFETY: TessVersion returns a static, NUL-terminated string
                let version = unsafe { CStr::from_ptr((functions.version)()) }.to_string_lossy().into_owned();
                let loaded: &'static Loaded = Box::leak(Box::new(Loaded { functions, version, _library: library }));
                *slot = Some(loaded);
                loaded
            }
        };
        let functions = &loaded.functions;
        for lang in LANGUAGES {
            // SAFETY: an engine made, set up and let go of by the library's own functions
            unsafe {
                let api = (functions.create)();
                if api.is_null() {
                    break;
                }
                // Tesseract's own messages would go to stderr
                set_variable(functions, api, "debug_file", "/dev/null");
                let code = CString::new(lang).expect("no NUL in a language");
                if (functions.init3)(api, ptr::null(), code.as_ptr()) == 0 {
                    (functions.set_page_seg_mode)(api, PSM_AUTO);
                    // the images are dark text on white already (screen.rs)
                    set_variable(functions, api, "tessedit_do_invert", "0");
                    let name = format!("Tesseract {}, {lang}", loaded.version);
                    return Ok(Tesseract { api, loaded, name, busy: Mutex::new(()) });
                }
                (functions.delete)(api);
            }
        }
        Err(format!("Tesseract {} has neither its French nor its English data (fra, eng)", loaded.version))
    }

    /// « Tesseract 5.5.1, fra »: the version and the language read with.
    pub fn name(&self) -> &str {
        &self.name
    }

    /// Lines read in a BGRA image (`width * height * 4` bytes), with their boxes in image pixels.
    pub fn lines(&self, bgra: &[u8], width: u32, height: u32) -> Result<Vec<OcrLine>, String> {
        let (w, h) = (width as usize, height as usize);
        if w == 0 || h == 0 || bgra.len() < w * h * 4 {
            return Ok(Vec::new());
        }
        let (grey, w, h) = prepared(bgra, w, h);
        let _one_at_a_time = self.busy.lock().map_err(|_| "the OCR engine was left in a bad state".to_string())?;
        let f = &self.loaded.functions;
        // SAFETY: the image outlives the reading (Tesseract copies it in SetImage anyway); every pointer handed back
        // by the library is checked for null and let go of by the library's own functions
        unsafe {
            (f.set_image)(self.api, grey.as_ptr(), w as c_int, h as c_int, 1, w as c_int);
            (f.set_source_resolution)(self.api, SOURCE_PPI);
            if (f.recognize)(self.api, ptr::null_mut()) != 0 {
                (f.clear)(self.api);
                return Err("Tesseract could not read the image".into());
            }
            let mut out = Vec::new();
            let it = (f.get_iterator)(self.api);
            if !it.is_null() {
                loop {
                    let raw = (f.iterator_text)(it, RIL_TEXTLINE);
                    if !raw.is_null() {
                        let text = restored_zeros(&trimmed(&CStr::from_ptr(raw).to_string_lossy()));
                        (f.delete_text)(raw);
                        let (mut left, mut top, mut right, mut bottom) = (0, 0, 0, 0);
                        let page = (f.iterator_page)(it);
                        if !text.is_empty()
                            && (f.iterator_confidence)(it, RIL_TEXTLINE) >= MIN_CONFIDENCE
                            && !page.is_null()
                            && (f.bounding_box)(page, RIL_TEXTLINE, &mut left, &mut top, &mut right, &mut bottom) != 0
                        {
                            // without the margin
                            let m = MARGIN as c_int;
                            out.push(OcrLine { text, x: (left - m).max(0), y: (top - m).max(0), w: right - left, h: bottom - top });
                        }
                    }
                    if (f.iterator_next)(it, RIL_TEXTLINE) == 0 {
                        break;
                    }
                }
                (f.iterator_delete)(it);
            }
            (f.clear)(self.api);
            Ok(out)
        }
    }
}

/// SAFETY: `api` is a live engine of the library `f` comes from.
unsafe fn set_variable(f: &Functions, api: Api, name: &str, value: &str) {
    let (name, value) = (CString::new(name).expect("no NUL"), CString::new(value).expect("no NUL"));
    unsafe { (f.set_variable)(api, name.as_ptr(), value.as_ptr()) };
}

/// The image as Tesseract reads it best: grey, one byte per pixel, the ink touching the edges cleared (`clear_edges`),
/// a white `MARGIN` around it, softened by `BLUR`. With its width and height.
fn prepared(bgra: &[u8], w: usize, h: usize) -> (Vec<u8>, usize, usize) {
    let mut grey: Vec<u8> =
        bgra.chunks_exact(4).take(w * h).map(|p| ((p[0] as u32 * 114 + p[1] as u32 * 587 + p[2] as u32 * 299) / 1000) as u8).collect();
    clear_edges(&mut grey, w, h);
    let (pw, ph) = (w + 2 * MARGIN, h + 2 * MARGIN);
    let mut page = vec![255u8; pw * ph];
    for y in 0..h {
        page[(y + MARGIN) * pw + MARGIN..][..w].copy_from_slice(&grey[y * w..][..w]);
    }
    (blurred(&page, pw, ph), pw, ph)
}

/// Clears the ink (darker than `INK`) connected to the image's top, left or right edge. A tooltip's box shows the map
/// through its rounded corners, which Tesseract reads as stray characters at the ends of lines; text never touches
/// those edges. The bottom edge is kept: a tooltip's box may cut through its last line.
fn clear_edges(grey: &mut [u8], w: usize, h: usize) {
    let mut todo: Vec<usize> = (0..w).chain((0..h).flat_map(|y| [y * w, y * w + w - 1])).filter(|&i| grey[i] < INK).collect();
    while let Some(i) = todo.pop() {
        if grey[i] >= INK {
            continue;
        }
        grey[i] = 255;
        let (x, y) = ((i % w) as isize, (i / w) as isize);
        for (dx, dy) in [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)] {
            let (nx, ny) = (x + dx, y + dy);
            if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h && grey[ny as usize * w + nx as usize] < INK {
                todo.push(ny as usize * w + nx as usize);
            }
        }
    }
}

/// A Gaussian's five weights around a pixel, summing to one.
const fn blur_kernel(sigma: f32) -> [f32; 5] {
    // e^(-d²/2σ²) for d = 1 and 2, by its series: no floating-point exp in a const fn
    const fn exp_neg(x: f32) -> f32 {
        let (mut sum, mut term, mut n) = (1.0f32, 1.0f32, 1);
        while n < 30 {
            term *= -x / n as f32;
            sum += term;
            n += 1;
        }
        sum
    }
    let s2 = 2.0 * sigma * sigma;
    let (one, two) = (exp_neg(1.0 / s2), exp_neg(4.0 / s2));
    let total = 1.0 + 2.0 * one + 2.0 * two;
    [two / total, one / total, 1.0 / total, one / total, two / total]
}

/// `page` blurred by `BLUR`, across then down (the edges repeat their last pixel).
fn blurred(page: &[u8], w: usize, h: usize) -> Vec<u8> {
    let pass = |from: &[f32], step: usize, len: usize, count: usize, stride: usize| -> Vec<f32> {
        let mut out = vec![0f32; from.len()];
        for line in 0..count {
            for at in 0..len {
                let v: f32 = BLUR
                    .iter()
                    .enumerate()
                    .map(|(k, wgt)| wgt * from[line * stride + (at as isize + k as isize - 2).clamp(0, len as isize - 1) as usize * step])
                    .sum();
                out[line * stride + at * step] = v;
            }
        }
        out
    };
    let page: Vec<f32> = page.iter().map(|&v| v as f32).collect();
    let across = pass(&page, 1, w, h, w);
    let down = pass(&across, w, h, w, 1);
    down.into_iter().map(|v| v.round().clamp(0.0, 255.0) as u8).collect()
}

/// A line's text as the other platforms give it: words one space apart, without the stray marks Tesseract reads at
/// a line's ends from a box's border (« | », « ! »: words without a letter or digit). A leading dash stays: it may be
/// a coordinate's minus sign.
fn trimmed(text: &str) -> String {
    let mut words: Vec<&str> = text.split_whitespace().collect();
    let mark = |w: &str| !w.chars().any(char::is_alphanumeric);
    while words.last().is_some_and(|w| mark(w)) {
        words.pop();
    }
    while words.first().is_some_and(|w| mark(w) && !w.chars().all(|c| matches!(c, '-' | '–' | '—'))) {
        words.remove(0);
    }
    words.join(" ")
}

/// `text` with zeros in place of the letter O in map coordinates opening it (« O, -24 » for « 0, -24 »): the game
/// draws its zero as a plain circle, which Tesseract reads as a letter when it stands alone. Only the two numbers are
/// touched, and only when the line starts as coordinates do: a number of one to three figures, a comma or a dot,
/// another number.
fn restored_zeros(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let dash = |c: &char| matches!(c, '-' | '–' | '—');
    let figure = |c: &char| c.is_ascii_digit() || matches!(c, 'O' | 'o');
    // the figures of a number starting at `at`, after its sign
    let number = |at: usize| -> Option<std::ops::Range<usize>> {
        let start = at + usize::from(chars.get(at).is_some_and(dash));
        let len = chars.get(start..)?.iter().take_while(|c| figure(c)).count();
        (1..=3).contains(&len).then_some(start..start + len)
    };
    let spaces = |at: usize| at + chars[at..].iter().take_while(|c| c.is_whitespace()).count();
    let Some(first) = number(0) else { return text.to_string() };
    let comma = spaces(first.end);
    if !chars.get(comma).is_some_and(|c| matches!(c, ',' | '.')) {
        return text.to_string();
    }
    let Some(second) = number(spaces(comma + 1)) else { return text.to_string() };
    if chars.get(second.end).is_some_and(|c| !c.is_whitespace() && !dash(c)) {
        return text.to_string();
    }
    let zero = |i: usize, c: char| if (first.contains(&i) || second.contains(&i)) && matches!(c, 'O' | 'o') { '0' } else { c };
    chars.iter().enumerate().map(|(i, &c)| zero(i, c)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_zero_read_as_a_letter_is_put_back_in_coordinates() {
        assert_eq!(restored_zeros("O, -24 » Niveau 20"), "0, -24 » Niveau 20");
        assert_eq!(restored_zeros("-1O, O - Niveau 5"), "-10, 0 - Niveau 5");
        assert_eq!(restored_zeros("5.O"), "5.0");
        assert_eq!(restored_zeros("13, 35 - Niveau 10"), "13, 35 - Niveau 10");
    }

    #[test]
    fn a_line_that_does_not_open_with_coordinates_keeps_its_letters() {
        for text in ["Otomaï (Village des Zoths)", "O 24 - Niveau 20", "Oh, on y va", "Oooo, 12", "O, 12e", "Niveau 2O", ""] {
            assert_eq!(restored_zeros(text), text);
        }
    }

    #[test]
    fn a_line_has_its_words_one_space_apart() {
        assert_eq!(trimmed("Amakna  (Champ des Ingalsse)\n"), "Amakna (Champ des Ingalsse)");
        assert_eq!(trimmed(" \n"), "");
    }

    #[test]
    fn what_a_border_leaves_at_a_lines_ends_is_dropped() {
        assert_eq!(trimmed("! Niveau 248"), "Niveau 248");
        assert_eq!(trimmed("Niveau 132 |"), "Niveau 132");
        assert_eq!(trimmed("‘ Tofu (32) ]"), "Tofu (32)");
        // inside a line, and a dash opening it (a minus sign), it stays
        assert_eq!(trimmed("13, 35 - Niveau 10"), "13, 35 - Niveau 10");
        assert_eq!(trimmed("- 26, 35"), "- 26, 35");
        assert_eq!(trimmed("| |"), "");
    }

    /// A 6×4 picture, white but for `ink` (x, y).
    fn picture(ink: &[(usize, usize)]) -> Vec<u8> {
        let mut grey = vec![255u8; 6 * 4];
        for &(x, y) in ink {
            grey[y * 6 + x] = 0;
        }
        grey
    }

    #[test]
    fn ink_touching_the_top_or_the_sides_is_cleared_with_what_touches_it() {
        // a blob from the left edge, and one corner to corner from it
        let mut grey = picture(&[(0, 1), (1, 2), (3, 0)]);
        clear_edges(&mut grey, 6, 4);
        assert_eq!(grey, picture(&[]));
        let mut grey = picture(&[(5, 2)]);
        clear_edges(&mut grey, 6, 4);
        assert_eq!(grey, picture(&[]));
    }

    #[test]
    fn letters_inside_or_on_the_bottom_edge_stay() {
        let ink = [(2, 1), (3, 2), (2, 3)];
        let mut grey = picture(&ink);
        clear_edges(&mut grey, 6, 4);
        assert_eq!(grey, picture(&ink));
    }

    #[test]
    fn the_image_gets_a_white_margin_and_keeps_its_ink_in_place() {
        // a 7×7 picture, a 3×3 stroke of ink at (2..5, 1..4)
        let (w, h) = (7, 7);
        let mut bgra = vec![255u8; w * h * 4];
        for y in 1..4 {
            for x in 2..5 {
                bgra[(y * w + x) * 4..][..3].copy_from_slice(&[0, 0, 0]);
            }
        }
        let (page, pw, ph) = prepared(&bgra, w, h);
        assert_eq!((pw, ph), (w + 2 * MARGIN, h + 2 * MARGIN));
        let at = |x: usize, y: usize| page[(y + MARGIN) * pw + x + MARGIN];
        assert!(at(3, 2) < 40, "the stroke stays dark once softened: {}", at(3, 2));
        assert!(at(0, 6) > 250 && page[0] == 255, "the paper and the margin stay white");
    }

    #[test]
    fn the_blur_weights_are_a_gaussians() {
        let k = blur_kernel(0.6);
        assert!((k.iter().sum::<f32>() - 1.0).abs() < 1e-5);
        // e^(-1/0.72) and e^(-4/0.72), against the centre
        assert!((k[1] / k[2] - 0.2494).abs() < 1e-3, "{k:?}");
        assert!((k[0] / k[2] - 0.0039).abs() < 1e-3, "{k:?}");
    }
}
