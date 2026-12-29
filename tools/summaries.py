"""Dofight summaries: validate the per-dungeon files, build the app index.

python -m tools.summaries validate            # every data/summaries/dungeons/*.json and zones/*.json
python -m tools.summaries index               # data/summaries/index.json, zones.json and monsters.json for the app
python -m tools.summaries prune-english       # after index: drop en.json « text » entries no summary shows any more

A zone file (guild expeditions: « Expédition - Cour du Bouftou Royal ») has the same form as a dungeon file plus a
"zone" key; its monsters are the creatures living in that sub-area.

wanted.json holds the wanted-poster monsters (« On recherche » guides): {"status", "monsters": {id: entry}},
each entry like a dungeon file's, plus its "guide" link; it replaces the badges derived from the monster's spells.
monsters-written.json holds entries written by hand for monsters met outside any dungeon or zone summary (same form
as wanted.json, "guide" optional); it also replaces the badges derived from their spells.
python -m tools.summaries check               # written badges vs spells: .cache/consistency.md (tools/consistency.py)
python -m tools.summaries accept <monsterId> <tag> <reason>   # a reviewed difference, into checked.json
python -m tools.summaries changes [gitRef]    # monsters added, removed or changed since gitRef (default HEAD)
"""

import json
import re
import sys
from pathlib import Path

from tools.danger import longest_pull, marked

ROOT = Path(__file__).resolve().parent.parent
SUMMARIES = ROOT / "data" / "summaries"
STATUSES = ("draft", "reviewed")
PARAM_FREE = ("none", "optional")
# a badge speaks of the monster in the indefinite form, whatever its gender (owner, 2026-11-26): « si frappé », « autour
# de soi », never « si frappée » or « autour d'elle ». « elle », and a feminine participle after si / pas / ni, give it
# away, as does « la » as an object (« la garder », « qui la frappe »); a feminine noun after « si » (« si poussée »,
# « elles » is left alone: a badge says it of other monsters (« tant qu'elles vivent »)
# « si portée réduite ») is not one, and a capitalised word is a name (« si Chocolathée »)
# a name the developers gave themselves is never shown (docs/reading-grid.md, owner 2026-12-16): « Etat 0 stack »,
# « Etat Y », a spell « SO Gr Kill », or the sheets' « marqueur interne » copied; the players' French writes « État »
# with its accent
DEV_NAME = re.compile(r"\bEtat\b|\bstack\b|\bSO\s+[A-Z][a-z]*\s+[A-Z]|\bmarqueur interne\b")
AGREES = re.compile(r"\b[Ee]lle\b|\b(?:[Ss]i|pas|ni)\s+(?!(?:poussées?|portées?|mêlées?|durées?|entrées?|fumées?|armées?|journées?)\b)[a-zàâçéèêëîïôûù]+ées?\b|\b(?:qui|on)\s+la\b|\bla\s+[a-zàâçéèêëîïôûù]+(?:er|ir)\b")
# « soi » when the monster acts on or around itself, « lui » when the player is measured from it (docs/reading-grid.md)
SELF_LUI = re.compile(r"\bautour de lui\b|\blui-même\b", re.IGNORECASE)


# a capitalised word inside a sentence: after a lower-case word, a comma or « l' / d' » (owner, 2026-12-20, Vortex's
# « l'Action »: a word from the game's description, never seen by players, made a proper noun)
PROPER_NOUN = re.compile(r"(?:(?<=[a-zàâçéèêëîïôûù,;:»)] )|(?<=\b[lLdD]['’]))([A-ZÀÂÇÉÈÊËÎÏÔÛÙ][\w'’-]*)")
WORDS = re.compile(r"[\wÀ-ÿ]+")


# the game's own short words and elements, written on every card (not in a snapshot name list)
GAME_TERMS = ["PV", "PA", "PM", "PO", "CaC", "Neutre", "Terre", "Feu", "Eau", "Air", "Critique", "Critiques",
              "Dommages", "Résistance", "Résistances", "Soins", "Érosion", "Songes", "Glyphe", "Sorts"]


class Lexicon(set):
    """The words of the game's names (a set, for « in »), and how to tell a capitalised word of a card is one: a name
    of one word, the allowlist, or a word of a longer name only when that whole name is in the same text (« Action »
    is a word of the spell « Action décisive », not a name on its own)."""

    def __init__(self, names, allowed, words=()):
        super().__init__()
        self.single, self.multi, self.allowed = set(), {}, {w.casefold() for w in allowed}
        # words known on their own: those of monster, dungeon, room and place names (a family « Krokilles »)
        for n in words:
            ws = [w.casefold() for w in WORDS.findall(n or "")]
            self.update(ws)
            self.single.update(ws)
        for n in names:
            ws = [w.casefold() for w in WORDS.findall(n or "")]
            self.update(ws)
            if len(ws) == 1:
                self.single.add(ws[0])
            for w in ws if len(ws) > 1 else []:
                self.multi.setdefault(w, set()).add(" ".join(ws))
        self.update(self.allowed)

    def knows(self, word: str, text: str) -> bool:
        f = word.casefold()
        forms = {f, f[:-1] if f.endswith(("s", "x")) else f, f[:-2] if f.endswith("es") else f}
        if forms & (self.single | self.allowed):
            return True
        flat = " ".join(w.casefold() for w in WORDS.findall(text or ""))
        return any(n in flat for x in forms for n in self.multi.get(x, ()))


# the names a spell effect gives (« État Pesanteur (1 tour) », « Invoque : Bombombre à Eau (…) », « … l'état Zombi »).
# Only states and summons: a sub-spell's name (« Action ! (exécuté par …) », Vortex's hidden passive) is no name a
# player sees, which is the very thing the check is for.
EFFECT_NAMES = [re.compile(p) for p in (
    r"^[ÉE]tats? ([^(;,:]+)", r"Invoque(?: [^:]*)? : ([^(;,]+)", r"(?:l'état|les états|État) ([A-ZÀ-ÝŒ][^(;,:]*)")]


def lexicon(snapshot: dict, vocab: dict, allowed: dict | None = None) -> Lexicon:
    """The game's names a card may capitalise: monsters, spells, dungeons and their rooms, sub-areas, the states and
    summons named in spell effects, the badge labels, and the allowlist (`data/summaries/words.json`)."""
    places = [m.get("name") or "" for m in snapshot.get("monsters") or []]
    places += [a for m in snapshot.get("monsters") or [] for a in m.get("subareas") or []]
    for d in snapshot.get("dungeons") or []:
        places += [d.get("name") or ""] + [m.get("name") or "" for m in d.get("maps") or []]
    # spells and what their effects name: a word of a longer name only with that whole name. data/snapshot/names.json
    # (private/tools/client_snapshot.py names_table): the states players see and every spell of the monsters, their
    # sub-spells and passives included (owner, 2026-12-20: they show in the fight's effects; a card explains a
    # passive's name the first time it uses it)
    names = [s.get("name") or "" for s in snapshot.get("spells") or []]
    names += list((snapshot.get("names") or {}).get("states") or []) + list((snapshot.get("names") or {}).get("spells") or [])

    def effects(items):
        for e in items or []:
            yield e.get("text") or ""
            yield from effects(e.get("then"))
    for s in snapshot.get("spells") or []:
        for text in list(effects(s.get("effects"))) + list(effects(s.get("critEffects"))):
            names += [m.group(1).strip() for r in EFFECT_NAMES for m in r.finditer(text)]
    for t in (vocab.get("tags") or vocab).values() if isinstance(vocab, dict) else []:
        if isinstance(t, dict):
            places += [t.get("label") or "", t.get("labelEn") or ""]
    # the characteristics' names and the words every card uses for them
    chars = snapshot.get("characteristics") or {}
    rows = [chars.get("hp") or {}] + [r for g in chars.get("groups") or [] for r in g.get("rows") or []]
    places += [(r.get("name") or {}).get("fr") or "" for r in rows]
    places += GAME_TERMS
    return Lexicon(names, allowed or {}, places)


def _known(word: str, text: str, words) -> bool:
    if isinstance(words, Lexicon):
        return words.knows(word, text)
    f = word.casefold()
    return bool({f, f[:-1] if f.endswith(("s", "x")) else f, f[:-2] if f.endswith("es") else f} & words)


def unknown_proper_nouns(text: str, words) -> list:
    """The capitalised words of a card text that are no game name, no badge label and not on the allowlist (a plural
    « Krokilles » counts as its singular)."""
    return [x for w in PROPER_NOUN.findall(text or "") for x in WORDS.findall(w)
            if x[:1].isupper() and not _known(x, text, words)]


def unknown_in_param(param: str, words) -> list:
    """`unknown_proper_nouns` for a badge parameter, whose first word is checked too (« Zoeuf de Quadrabz »)."""
    first = re.match(r"([A-ZÀ-ÝŒ][\w'’-]*)", param or "")
    out = [x for x in WORDS.findall(first.group(1)) if x[:1].isupper() and not _known(x, param, words)] if first else []
    return out + unknown_proper_nouns(param, words)


def sheet_texts(sheet: dict) -> list:
    """The texts of a mechanic sheet, the Aventure ones too (title, gist, points)."""
    adv = sheet.get("adventure") or {}
    texts = [sheet.get("title"), sheet.get("gist"), *(sheet.get("points") or []), adv.get("gist"), *(adv.get("points") or [])]
    return [t for t in texts if t]


def unknown_word_errors(files: list, mechanics: dict, words: set) -> list:
    """The cards' capitalised words that are no game name, no badge label and not on the allowlist."""
    errors = []
    for file in files:
        for view in both_modes(load_json(file)):
            params = [t.get("param") for t in view.get("roomTags") or [] if t.get("source") != "spells"]
            params += [t.get("param") for e in (view.get("monsters") or {}).values() for t in e.get("tags") or []
                       if t.get("source") != "spells"]
            for p in params:
                errors += [f"{file.name}: « {w} » in « {p} » is no name players see" for w in unknown_in_param(p, words)]
            texts = [view.get("strategy")] + [e.get("detail") for e in (view.get("monsters") or {}).values()]
            for t in filter(None, texts):
                errors += [f"{file.name}: « {w} » in « {t[:60]}… » is no name players see"
                           for w in unknown_proper_nouns(t, words)]
    for key, sheet in mechanics.items():
        for t in sheet_texts(sheet):
            errors += [f"mechanic {key}: « {w} » in « {t[:60]}… » is no name players see"
                       for w in unknown_proper_nouns(t, words)]
    return errors


# La Source has two modes (F21): the base fields are Avancé, an `adventure` block lays the Aventure ones over them; a
# field absent from the block reads the same in both. The ids of the La Source dungeons, whose base texts must not
# speak of the Aventure mode once the texts are split (on since every La Source text was rewritten, 2026-12-22)
SOURCE_DUNGEONS = {208, 210, 212, 214, 216, 218, 220}
SOURCE_SPLIT = True
ADVENTURE_KEYS = {"room": {"strategy", "roomTags"}, "monster": {"tags", "detail", "deductions"},
                  "sheet": {"gist", "points", "absent"}}


def adventure_room(summary: dict) -> dict:
    """The Aventure layer of a summary as a summary of its own (strategy, roomTags, and for each monster that has a
    block its tags, detail and deductions), so every check made on a base text runs on it too."""
    return {"strategy": (summary.get("adventure") or {}).get("strategy"),
            "roomTags": (summary.get("adventure") or {}).get("roomTags"),
            "monsters": {mid: e["adventure"] for mid, e in (summary.get("monsters") or {}).items() if e.get("adventure")}}


def both_modes(summary: dict) -> list:
    """The summary and its Aventure layer: the views a text check goes through."""
    return [summary, adventure_room(summary)]


def written_texts(summary: dict) -> list:
    """The texts of a summary written by the generation (strategy, details, written badge parameters), in both modes."""
    texts = []
    for view in both_modes(summary):
        texts.append(view.get("strategy"))
        texts += [t.get("param") for t in view.get("roomTags") or [] if t.get("source") != "spells"]
        for entry in (view.get("monsters") or {}).values():
            texts.append(entry.get("detail"))
            texts += [t.get("param") for t in entry.get("tags") or [] if t.get("source") != "spells"]
    return [t for t in texts if t]


def load_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def validate(summary: dict, vocab: dict, snapshot: dict, mechanics: dict | None = None) -> list:
    """Errors in one dungeon summary (empty list when it is valid). With `mechanics` (mechanics.json), the sheets the
    room names must exist."""
    errors = []
    limits = vocab["limits"]
    tags = vocab["tags"]
    did = summary.get("dungeonId")
    zone = summary.get("zone")
    if zone:
        ids = [m["id"] for m in snapshot["monsters"] if zone in (m.get("subareas") or [])]
        if not ids:
            return [f"zone {zone!r}: no monster lives there"]
        dungeon = {"name": zone, "monsterIds": ids}
        where = f"zone {zone}"
    else:
        dungeon = next((d for d in snapshot["dungeons"] if d["id"] == did), None)
        if dungeon is None:
            return [f"dungeon {did}: not in the snapshot"]
        where = f"dungeon {did} ({dungeon['name']})"
    if summary.get("status") not in STATUSES:
        errors.append(f"{where}: status must be one of {STATUSES}")
    for mode, text in (("", summary.get("strategy")), (" (Aventure)", adventure_room(summary)["strategy"])):
        if len(text or "") > limits["strategyMaxChars"]:
            errors.append(f"{where}: strategy{mode} longer than {limits['strategyMaxChars']} characters")
    expected = {str(i) for i in dungeon["monsterIds"]}
    # « bossSummons »: {boss id: [summon ids]}, the summons that drive the boss fight, shown under the boss; each one
    # has its own entry in "monsters"
    known = {m["id"] for m in snapshot["monsters"]}
    for boss, summons in (summary.get("bossSummons") or {}).items():
        if boss not in expected:
            errors.append(f"{where}: bossSummons: {boss} is not a monster of this dungeon")
        for sid in summons:
            if sid not in known:
                errors.append(f"{where}: bossSummons: summon {sid} is not in the snapshot")
            expected.add(str(sid))
    given = set((summary.get("monsters") or {}).keys())
    for extra in sorted(given - expected):
        errors.append(f"{where}: monster {extra} is not in this dungeon")
    # a La Source sub-area may leave its monsters to the dungeon's cards: an open sub-area shows the dungeon's card with
    # its Aventure layer (app `cardIn`; Fable, 2026-12-21), so the zone file holds its strategy and sheets only
    if not (zone and did in SOURCE_DUNGEONS):
        for missing in sorted(expected - given):
            errors.append(f"{where}: monster {missing} is missing (use \"tags\": [])")
    errors += unknown_adventure_keys(summary, where)
    groups = [("room", summary.get("roomTags") or []), ("room (Aventure)", adventure_room(summary).get("roomTags") or [])]
    groups += [(f"monster {mid}", entry.get("tags") or []) for mid, entry in (summary.get("monsters") or {}).items()]
    groups += [(f"monster {mid} (Aventure)", entry.get("tags") or [])
               for mid, entry in adventure_room(summary)["monsters"].items()]
    for owner, mtags in groups:
        mid = owner
        for tag in mtags:
            tid = tag.get("id")
            spec = tags.get(tid)
            if spec is None:
                errors.append(f"{where}: {mid}: unknown tag {tid!r}")
                continue
            param = (tag.get("param") or "").strip()
            if spec["param"] not in PARAM_FREE and not param:
                errors.append(f"{where}: {mid}: tag {tid} needs a param ({spec['param']})")
            if spec["param"] == "none" and param:
                errors.append(f"{where}: {mid}: tag {tid} takes no param")
            if len(param) > limits["paramMaxChars"]:
                errors.append(f"{where}: {mid}: tag {tid} param longer than {limits['paramMaxChars']} characters")
            if AGREES.search(param):
                errors.append(f"{where}: {mid}: tag {tid} param « {param} » agrees with the monster: use the indefinite form")
            if SELF_LUI.search(param):
                errors.append(f"{where}: {mid}: tag {tid} param « {param} »: the monster acts on or around itself, say « soi »")
            # waves of monsters are not a phase (owner, 2026-12-18: « Change de phase · nouvelle vague tous les 5 tours »)
            if tid == "phase" and re.search(r"\bvagues?\b", param, re.IGNORECASE):
                errors.append(f"{where}: {mid}: tag phase « {param} » is about waves: use the waves tag")
    # the card shows the states a monster keeps the whole fight, from the game data (owner, 2026-11-27): a « state »
    # badge saying just one of them is a double (Kharnozor's « Indéplaçable »); « Indéplaçable si déplacé » says more
    lasting = {str(m["id"]): {s["name"].lower() for s in m.get("states") or []} for m in snapshot["monsters"]}
    for mid, entry in [*(summary.get("monsters") or {}).items(), *adventure_room(summary)["monsters"].items()]:
        for tag in entry.get("tags") or []:
            if tag.get("id") == "state" and (tag.get("param") or "").strip().lower() in lasting.get(mid, set()):
                errors.append(f"{where}: monster {mid}: tag state « {tag['param']} » is on the states line already: drop it")
    # a deduction is shown with a « ? » on the sentence that writes it (owner, 2026-11-30): its text must be in the card
    # an Aventure deduction is read against the Aventure card: its own detail, else the base one (a field the block
    # leaves out reads the same in both modes), and the sheet's Aventure points when it has some
    adv = adventure_room(summary)
    for mid, entry in (summary.get("monsters") or {}).items():
        sheets = [(mechanics or {}).get(k) or {} for k in entry.get("mechanics") or []]
        for mode, block in (("", entry), (" (Aventure)", adv["monsters"].get(mid) or {})):
            if mode and not block:
                continue
            tags = block.get("tags") if mode and "tags" in block else entry.get("tags")
            strategy = adv["strategy"] if mode and adv["strategy"] else summary.get("strategy")
            points = [p for sh in sheets for p in (((sh.get("adventure") or {}).get("points") if mode else None)
                                                    or sh.get("points") or [])]
            written = " ".join([(block.get("detail") if mode and "detail" in block else entry.get("detail")) or ""]
                               + [t.get("param") or "" for t in tags or []] + [strategy or ""] + points)
            for d in block.get("deductions") or []:
                if d.get("status") not in ("validé", "à vérifier"):
                    errors.append(f"{where}: monster {mid}{mode}: deduction status must be « validé » or « à vérifier »")
                if (d.get("text") or "").strip().rstrip(".").lower() not in written.lower():
                    errors.append(f"{where}: monster {mid}{mode}: deduction « {d.get('text')} » is not written in the card")
    texts = [(f"strategy{mode}", v.get("strategy") or "") for mode, v in (("", summary), (" (Aventure)", adv))]
    for mode, view in (("", summary), (" (Aventure)", adv)):
        for mid, entry in (view.get("monsters") or {}).items():
            texts += [(f"monster {mid}{mode}", entry.get("detail") or "")]
            texts += [(f"monster {mid}{mode}", t.get("param") or "") for t in entry.get("tags") or []]
    errors += [f"{where}: {who}: « {text} » names a developers' state or spell: say what it does" for who, text in texts
               if DEV_NAME.search(text)]
    for mode, view in (("", summary), (" (Aventure)", adv)):
        for mid, entry in (view.get("monsters") or {}).items():
            if len(entry.get("detail") or "") > limits["detailMaxChars"]:
                errors.append(f"{where}: monster {mid}{mode}: detail longer than {limits['detailMaxChars']} characters")
    if SOURCE_SPLIT and did in SOURCE_DUNGEONS:
        errors += source_base_errors(summary, where, mechanics)
    if mechanics is not None:
        errors += [f"{where}: unknown mechanic {mid!r}" for mid in summary.get("mechanics") or [] if mid not in mechanics]
        for mid, entry in (summary.get("monsters") or {}).items():
            errors += [f"{where}: monster {mid}: unknown mechanic {k!r}" for k in entry.get("mechanics") or []
                       if k not in mechanics]
    return errors


def unknown_adventure_keys(summary: dict, where: str) -> list:
    """An `adventure` block holds only what a mode can change: a typo (`stratgy`) would silently show nothing."""
    errors = []
    blocks = [(where, summary.get("adventure"), "room")]
    blocks += [(f"{where}: monster {mid}", e.get("adventure"), "monster") for mid, e in (summary.get("monsters") or {}).items()]
    for who, block, kind in blocks:
        errors += [f"{who}: unknown key {k!r} in adventure" for k in sorted(set(block or {}) - ADVENTURE_KEYS[kind])]
    return errors


def source_base_errors(summary: dict, where: str, mechanics: dict | None) -> list:
    """La Source's base (Avancé) texts say nothing of the Aventure mode: that goes in the `adventure` block."""
    base = [summary.get("strategy")]
    base += [t.get("param") for t in summary.get("roomTags") or []]
    for entry in (summary.get("monsters") or {}).values():
        base += [entry.get("detail")] + [t.get("param") for t in entry.get("tags") or []]
    keys = list(summary.get("mechanics") or []) + [k for e in (summary.get("monsters") or {}).values() for k in e.get("mechanics") or []]
    for k in keys:
        sheet = (mechanics or {}).get(k) or {}
        base += [sheet.get("title"), sheet.get("gist"), *(sheet.get("points") or [])]
    return [f"{where}: « En mode Aventure » in a La Source base text: « {t[:60]} » (use the adventure block)"
            for t in base if t and "en mode aventure" in t.casefold()]


MECHANIC_POINTS_MAX = 12
# a sheet of steps (`"steps": true`: a cycle, phases, tiers, one point per step) may have 15 (owner, 2026-12-20, F19:
# 14, then 15 for the Auroraire's twelve hours)
MECHANIC_STEP_POINTS_MAX = 15
MECHANIC_TEXT_MAX = 160
# a point of a sheet of steps may be 200 characters: one step says everything it does (owner, 2026-12-20, F19)
MECHANIC_STEP_TEXT_MAX = 200


def validate_mechanics(mechanics: dict) -> list:
    """Errors in mechanics.json: each sheet has a title, a gist, 1 to 12 points (15 for a sheet of steps, marked
    `"steps": true`, whose points may be 200 characters; otherwise 160 at most, like the gist), an https guide link when it has one, and a status."""
    errors = []
    for mid, sheet in mechanics.items():
        where = f"mechanic {mid}"
        if not (sheet.get("title") or "").strip():
            errors.append(f"{where}: no title")
        gist = sheet.get("gist") or ""
        errors += [f"{where}: « {x} » names a developers' state or spell: say what it does"
                   for x in [sheet.get("title") or "", *sheet_texts({**sheet, "title": None})] if DEV_NAME.search(x)]
        if not gist.strip() or len(gist) > MECHANIC_TEXT_MAX:
            errors.append(f"{where}: gist missing or longer than {MECHANIC_TEXT_MAX} characters")
        if sheet.get("steps") not in (None, True):
            errors.append(f"{where}: steps is true or absent")
        most = MECHANIC_STEP_POINTS_MAX if sheet.get("steps") is True else MECHANIC_POINTS_MAX
        longest = MECHANIC_STEP_TEXT_MAX if sheet.get("steps") is True else MECHANIC_TEXT_MAX
        # the Aventure block's gist and points obey the same limits as the base ones, and only what it holds
        adv = sheet.get("adventure")
        errors += [f"{where}: unknown key {k!r} in adventure" for k in sorted(set(adv or {}) - ADVENTURE_KEYS["sheet"])]
        # a sheet that exists only in Avancé (owner, 2026-12-22): the app hides its chip in Aventure; nothing to lay over
        if adv and "absent" in adv and (adv["absent"] is not True or set(adv) != {"absent"}):
            errors.append(f"{where}: adventure absent is true and alone in its block")
        if adv and "gist" in adv and (not (adv["gist"] or "").strip() or len(adv["gist"]) > MECHANIC_TEXT_MAX):
            errors.append(f"{where}: adventure gist missing or longer than {MECHANIC_TEXT_MAX} characters")
        for label, points in (("", sheet.get("points") or []), (" adventure", (adv or {}).get("points"))):
            if points is None:
                continue
            if not 1 <= len(points) <= most:
                errors.append(f"{where}:{label} needs 1 to {most} points")
            errors += [f"{where}:{label} point longer than {longest} characters: {p[:40]}…" for p in points if len(p) > longest]
        guide = sheet.get("guide")
        if guide is not None and not str(guide).startswith("https://"):
            errors.append(f"{where}: guide must be an https link")
        if sheet.get("status") not in STATUSES:
            errors.append(f"{where}: status must be one of {STATUSES}")
    return errors


def untranslated_mechanics(mechanics: dict, english: dict) -> list:
    """The sheets' texts (title, gist, points) with no English in data/summaries/en.json."""
    texts = []
    for sheet in mechanics.values():
        texts += sheet_texts(sheet)
    return [t for t in texts if t not in english]


def validate_wanted(wanted: dict, vocab: dict, snapshot: dict, mechanics: dict | None = None) -> list:
    """Errors in wanted.json: each key a wanted-poster monster of the snapshot, each entry valid as in a dungeon (with
    `mechanics`, its sheets' points count as written text for the deductions, and the sheets it names must exist)."""
    kinds = {str(m["id"]): m.get("kind") for m in snapshot["monsters"]}
    errors = [f"wanted: monster {mid} is not a wanted-poster monster" for mid in wanted.get("monsters") or {}
              if kinds.get(mid) != "wanted"]
    for mid, entry in (wanted.get("monsters") or {}).items():
        guide = entry.get("guide") or ""
        if guide and not guide.startswith("https://www.dofuspourlesnoobs.com/"):
            errors.append(f"wanted: monster {mid}: guide must be a dofuspourlesnoobs.com link")
    # the same checks as a dungeon holding exactly these monsters
    dungeon = {"id": 0, "name": "wanted", "monsterIds": [int(m) for m in wanted.get("monsters") or {} if m.lstrip("-").isdigit()]}
    as_dungeon = {"dungeonId": 0, "status": wanted.get("status"), "monsters": wanted.get("monsters") or {}}
    return errors + validate(as_dungeon, vocab, {**snapshot, "dungeons": [dungeon]}, mechanics)


def validate_written(written: dict, vocab: dict, snapshot: dict, mechanics: dict | None = None) -> list:
    """Errors in monsters-written.json: each key a monster of the snapshot, each entry valid as in a dungeon (with
    `mechanics`, as in validate_wanted)."""
    known = {str(m["id"]) for m in snapshot["monsters"]}
    errors = [f"monsters-written: monster {mid} is not in the snapshot" for mid in written.get("monsters") or {}
              if mid not in known]
    for mid, entry in (written.get("monsters") or {}).items():
        guide = entry.get("guide") or ""
        if guide and not guide.startswith("https://www.dofuspourlesnoobs.com/"):
            errors.append(f"monsters-written: monster {mid}: guide must be a dofuspourlesnoobs.com link")
    dungeon = {"id": 0, "name": "monsters-written", "monsterIds": [int(m) for m in written.get("monsters") or {} if m in known]}
    as_dungeon = {"dungeonId": 0, "status": written.get("status"), "monsters": {k: v for k, v in (written.get("monsters") or {}).items() if k in known}}
    return errors + validate(as_dungeon, vocab, {**snapshot, "dungeons": [dungeon]}, mechanics)


def untranslated(summary: dict, english: dict) -> list:
    """The written texts of a summary with no English in data/summaries/en.json (strategy, details, badge parameters
    written by hand; parameters derived from spells are translated piece by piece and not checked here)."""
    return [t for t in written_texts(summary) if t not in english]


# the English of a badge speaks of the monster as « it », like the French's indefinite form (owner, 2026-11-26)
GENDERED = re.compile(r"\b(he|him|his|she|her|hers|himself|herself)\b", re.IGNORECASE)


def gendered_english(summary: dict, english: dict) -> list:
    """The badge parameters of a summary whose English says he / she rather than it."""
    params = []
    for view in both_modes(summary):
        params += [t.get("param") for t in view.get("roomTags") or []]
        for entry in (view.get("monsters") or {}).values():
            params += [t.get("param") for t in entry.get("tags") or []]
    return [f"« {p} » → « {english[p]} »" for p in params if p in english and GENDERED.search(english[p])]


def with_reflect(tags: list, reflect: int) -> list | None:
    """The tags with the native reflect's value (a stat of the monster, not a spell: Gros Med 50), when it hurts: a
    « reflect » badge written with no value takes the stat's, and a monster with none gets one. None: nothing to do."""
    if reflect < REFLECT_BADGE:
        return None
    stat = {"id": "reflect", "param": f"{reflect} dommages", "source": "stat"}
    bare = [i for i, t in enumerate(tags) if t["id"] == "reflect" and not (t.get("param") or "").strip()]
    if not bare and any(t["id"] == "reflect" for t in tags):
        return None
    return [stat if i in bare else t for i, t in enumerate(tags)] + ([] if bare else [stat])


def pulls_of(snapshot: dict) -> dict:
    """Monster id → the longest pull of its spells on a character (tools/danger.py), its Aventure spells' too."""
    spells = {s["id"]: s for s in snapshot["spells"]}
    return {m["id"]: longest_pull([spells[i] for b in (m, m.get("adventure") or {})
                                   for i in [*(b.get("spellIds") or []), b.get("startSpellId")] if i in spells])
            for m in snapshot["monsters"]}


def mark_dangers(summary: dict, pulls: dict | None) -> dict:
    """The dungeon's or zone's cards with their dangers marked (tools/danger.py); the written file keeps none."""
    for block in (summary, summary.get("adventure") or {}):
        for mid, entry in (block.get("monsters") or {}).items():
            block["monsters"][mid] = marked(entry, (pulls or {}).get(int(mid), 0))
    return summary


def build_index(folder: Path, out: Path, reflects: dict | None = None, pulls: dict | None = None) -> int:
    """Merges dungeons/*.json into one file keyed by dungeon id; returns how many dungeons. `reflects` (monster id →
    its reflect stat) fills a bare « reflect » badge, as on the monster's own card (build_monsters)."""
    index = {}
    for file in sorted(Path(folder).glob("*.json")):
        data = load_json(file)
        for mid, entry in (data.get("monsters") or {}).items():
            tags = with_reflect(entry.get("tags") or [], (reflects or {}).get(int(mid), 0))
            if tags is not None and any(t["id"] == "reflect" for t in entry.get("tags") or []):
                entry["tags"] = tags  # only a bare one is filled here: the room card adds no badge of its own
        index[str(data["dungeonId"])] = mark_dangers(data, pulls)
    Path(out).write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(index)


def build_zones(folder: Path, out: Path, pulls: dict | None = None) -> int:
    """Merges zones/*.json into one file keyed by zone name (the sub-area as the game writes it)."""
    index = {}
    for file in sorted(Path(folder).glob("*.json")):
        data = load_json(file)
        index[data["zone"]] = mark_dangers(data, pulls)
    Path(out).write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(index)


REFLECT_BADGE = 20  # damage sent back from which a monster gets the « Renvoie » badge (the Krokilles' 5 or 10 do not)


def build_monsters(folder: Path, snapshot: dict, out: Path) -> int:
    """Badges for every monster, wherever it is met (a zone, a wanted poster…): its entry in a dungeon summary, in
    wanted.json or in monsters-written.json when it has one, else the badges derived from its spells
    (`tools/derive.py`). Every monster gets an entry (`{"tags": []}` when nothing applies: the card then says there is
    nothing dangerous). Returns how many monsters have an entry."""
    from tools.derive import derive

    spells = {s["id"]: s for s in snapshot["spells"]}
    from_dungeons = {}
    for file in sorted(Path(folder).glob("*.json")) + sorted((Path(folder).parent / "zones").glob("*.json")):
        for mid, entry in (load_json(file).get("monsters") or {}).items():
            from_dungeons.setdefault(mid, entry)
    for name in ("wanted.json", "monsters-written.json"):
        path = Path(folder).parent / name
        if path.exists():
            for mid, entry in (load_json(path).get("monsters") or {}).items():
                from_dungeons.setdefault(mid, entry)
    result, pulls = {}, pulls_of(snapshot)
    for m in snapshot["monsters"]:
        key = str(m["id"])
        if key in from_dungeons:
            result[key] = from_dungeons[key]
        else:
            # La Source: met in the open sub-areas in Aventure only (snapshot `adventure`), its spells there
            own = (m.get("adventure") or m)["spellIds"]
            # its starting passive too: a monster with none but a passive that hurts is not harmless
            derived = derive([spells[i] for i in own if i in spells], spells.get((m.get("adventure") or m).get("startSpellId")))
            result[key] = {"tags": derived["tags"], **({"harmless": True} if derived["harmless"] else {})}
        # the damage it sends back (a stat of the monster, not a spell: Gros Med 50), when it hurts. No cap on the
        # badges: the card shows them all. A « reflect » badge written with no value takes the stat's (the Chevalier
        # de Glace's wanted poster said « Renvoie » alone).
        tags = with_reflect(result[key].get("tags") or [], m.get("reflect", 0))
        if tags is not None:
            entry = dict(result[key])
            entry["tags"] = tags
            entry.pop("harmless", None)
            result[key] = entry
        result[key] = marked(result[key], pulls[m["id"]])
    Path(out).write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(result)


def shown_texts(folder: Path) -> set:
    """Every French text the app can look up in en.json « text » (app/src/english.ts: translateText, translateParam):
    the strategies, details and badge parameters (written or derived from spells) of the dungeon and zone summaries,
    wanted.json, monsters-written.json and the built monsters.json, the mechanic sheets' title, gist and points; and
    the deductions' texts (sentences of a detail, kept to be safe)."""
    folder = Path(folder)
    texts = set()

    def of_room(room: dict) -> None:
        for view in both_modes(room):
            texts.add(view.get("strategy"))
            texts.update(t.get("param") for t in view.get("roomTags") or [])
            for entry in (view.get("monsters") or {}).values():
                of_monster(entry)

    def of_monster(entry: dict) -> None:
        for block in (entry, entry.get("adventure") or {}):
            texts.add(block.get("detail"))
            texts.update(t.get("param") for t in block.get("tags") or [])
            texts.update(d.get("text") for d in block.get("deductions") or [])

    for file in sorted((folder / "dungeons").glob("*.json")) + sorted((folder / "zones").glob("*.json")):
        of_room(load_json(file))
    for name in ("wanted.json", "monsters-written.json"):
        if (folder / name).exists():
            of_room(load_json(folder / name))
    if (folder / "monsters.json").exists():
        for entry in load_json(folder / "monsters.json").values():
            of_monster(entry)
    if (folder / "mechanics.json").exists():
        for sheet in load_json(folder / "mechanics.json").values():
            texts.update(sheet_texts(sheet))
    texts.discard(None)
    texts.discard("")
    return texts


def prune_english(english: dict, shown: set) -> list:
    """Removes from en.json's « text » the entries whose French no summary shows any more (older wordings replaced
    since); « token » is left alone. Returns the French keys removed."""
    gone = [fr for fr in english.get("text") or {} if fr not in shown]
    for fr in gone:
        del english["text"][fr]
    return gone


def load_snapshot() -> dict:
    snap = ROOT / "data" / "snapshot"
    return {
        "dungeons": load_json(snap / "dungeons.json"),
        "monsters": load_json(snap / "monsters.json"),
        "spells": load_json(snap / "spells.json"),
        "characteristics": load_json(snap / "characteristics.json") if (snap / "characteristics.json").exists() else {},
        "names": load_json(snap / "names.json") if (snap / "names.json").exists() else {},
    }


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    command = argv[0] if argv else "validate"
    if command == "validate":
        vocab, snapshot = load_json(SUMMARIES / "vocabulary.json"), load_snapshot()
        errors = []
        files = sorted((SUMMARIES / "dungeons").glob("*.json")) + sorted((SUMMARIES / "zones").glob("*.json"))
        english = (load_json(SUMMARIES / "en.json") if (SUMMARIES / "en.json").exists() else {}).get("text", {})
        mechanics = load_json(SUMMARIES / "mechanics.json") if (SUMMARIES / "mechanics.json").exists() else {}
        errors += validate_mechanics(mechanics)
        errors += [f"mechanics.json: no English in en.json for « {t} »" for t in untranslated_mechanics(mechanics, english)]
        # a capitalised word no player sees as a game name (owner, 2026-12-20, docs/reading-grid.md): name what the
        # fight shows, or add the word to data/summaries/words.json with why players know it
        words = lexicon(snapshot, vocab, load_json(SUMMARIES / "words.json")["words"]
                        if (SUMMARIES / "words.json").exists() else {})
        errors += unknown_word_errors(files + [SUMMARIES / n for n in ("wanted.json", "monsters-written.json")
                                               if (SUMMARIES / n).exists()], mechanics, words)
        for file in files:
            summary = load_json(file)
            errors += validate(summary, vocab, snapshot, mechanics)
            # every written text has its English (official Ankama names only, see docs/reading-grid.md)
            errors += [f"{file.name}: no English in en.json for « {t} »" for t in untranslated(summary, english)]
            errors += [f"{file.name}: English badge with a gender, use it/its: {t}" for t in gendered_english(summary, english)]
        if (SUMMARIES / "wanted.json").exists():
            files.append(SUMMARIES / "wanted.json")
            wanted = load_json(SUMMARIES / "wanted.json")
            errors += validate_wanted(wanted, vocab, snapshot, mechanics)
            errors += [f"wanted.json: no English in en.json for « {t} »" for t in untranslated(wanted, english)]
            errors += [f"wanted.json: English badge with a gender, use it/its: {t}" for t in gendered_english(wanted, english)]
        if (SUMMARIES / "monsters-written.json").exists():
            files.append(SUMMARIES / "monsters-written.json")
            written = load_json(SUMMARIES / "monsters-written.json")
            errors += validate_written(written, vocab, snapshot, mechanics)
            # badges marked "source": "spells" are skipped by untranslated(), but these are written by hand
            texts = [t.get("param") for e in (written.get("monsters") or {}).values() for t in e.get("tags") or []]
            texts += [e.get("detail") for e in (written.get("monsters") or {}).values()]
            errors += [f"monsters-written.json: no English in en.json for « {t} »" for t in texts if t and t not in english]
            errors += [f"monsters-written.json: English badge with a gender, use it/its: {t}"
                       for t in gendered_english(written, english)]
        print("\n".join(errors) if errors else f"{len(files)} files valid")
        return 1 if errors else 0
    if command == "index":
        snapshot = load_snapshot()
        reflects = {m["id"]: m.get("reflect", 0) for m in snapshot["monsters"]}
        pulls = pulls_of(snapshot)
        print(f"{build_index(SUMMARIES / 'dungeons', SUMMARIES / 'index.json', reflects, pulls)} dungeons indexed")
        print(f"{build_zones(SUMMARIES / 'zones', SUMMARIES / 'zones.json', pulls)} zones indexed")
        n = build_monsters(SUMMARIES / "dungeons", snapshot, SUMMARIES / "monsters.json")
        print(f"{n} monsters (dungeon summaries, wanted.json, monsters-written.json, else derived from spells)")
        return 0
    if command == "words":
        # capitalised words no player sees as a game name (Vortex's « l'Action », owner, 2026-12-20); `validate`
        # holds the same check
        snapshot, vocab = load_snapshot(), load_json(SUMMARIES / "vocabulary.json")
        mechanics = load_json(SUMMARIES / "mechanics.json")
        words = lexicon(snapshot, vocab, load_json(SUMMARIES / "words.json")["words"]
                        if (SUMMARIES / "words.json").exists() else {})
        files = sorted((SUMMARIES / "dungeons").glob("*.json")) + sorted((SUMMARIES / "zones").glob("*.json"))
        files += [SUMMARIES / n for n in ("wanted.json", "monsters-written.json") if (SUMMARIES / n).exists()]
        errors = unknown_word_errors(files, mechanics, words)
        print("\n".join(errors) if errors else "no unknown word")
        return 1 if errors else 0
    if command == "prune-english":
        # after `index`: monsters.json holds the badges derived from spells, whose parameters en.json may translate whole
        path = SUMMARIES / "en.json"
        english = load_json(path)
        gone = prune_english(english, shown_texts(SUMMARIES))
        path.write_bytes((json.dumps(english, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
        print(f"{len(gone)} English texts removed (no summary shows their French), {len(english['text'])} kept")
        return 0
    if command in ("check", "accept", "changes"):
        from tools import consistency

        checked_path = SUMMARIES / "checked.json"
        checked = load_json(checked_path) if checked_path.exists() else {}
        snapshot = load_snapshot()
        if command == "check":
            result = consistency.differences(SUMMARIES, snapshot, checked)
            out = ROOT / ".cache" / "consistency.md"
            out.parent.mkdir(exist_ok=True)
            out.write_text(consistency.report(result), encoding="utf-8")
            print(f"{len(result['open'])} open differences ({result['stale']} asked again, spells changed), "
                  f"{result['accepted']} reviewed: {out}")
            return 1 if result["open"] else 0
        if command == "accept":
            mid, tag, reason = argv[1], argv[2], " ".join(argv[3:])
            if not reason:
                print("accept <monsterId> <tag> <reason>: the reason is required")
                return 2
            consistency.accept(checked, snapshot, mid, tag, reason)
            text = json.dumps(dict(sorted(checked.items(), key=lambda kv: int(kv[0]))), ensure_ascii=False, indent=1)
            checked_path.write_bytes((text + "\n").encode("utf-8"))
            print(f"{mid} {tag}: reviewed")
            return 0
        import subprocess

        ref = argv[1] if len(argv) > 1 else "HEAD"
        old = {k: json.loads(subprocess.run(["git", "show", f"{ref}:data/snapshot/{k}.json"], cwd=ROOT, check=True,
                                            capture_output=True).stdout.decode("utf-8"))
               for k in ("monsters", "spells")}
        diff = consistency.changes(old, snapshot)
        for kind in ("added", "removed", "changed"):
            print(f"{kind}: {len(diff[kind])}")
            for name, mid in diff[kind]:
                print(f"  {name} ({mid})")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
