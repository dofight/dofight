"""Which badges are dangers (red, and in a sub-area's « Dangers » list) beyond the vocabulary's danger badges.

One rule for the card and the list (owner, 2026-12-29): a lost turn, a loss of 5 AP or MP and more (or all of them),
Pacifiste, Insoignable, damage taken at +50 % and more, and a pull of 3 cells and more. The same badge below that stays
yellow (« Retire · 2 PM »), so the badge's id cannot say it: `index` marks the badge itself with `"danger": true`.
The French parameter is what is read: a badge that gives no size (« PM ») is no danger until its card says one.
"""

import re

BIG_LOSS = 5       # AP or MP
BIG_WOUND = 50     # % more damage taken
LONG_PULL = 3      # cells

# the badges that can carry each effect: a glyph can put MP to 0, a state can put a character at 0 AP
_LOSS = {"removes", "steals", "inflicts", "glyphs", "dispels_you", "moves"}
_STATE = {"inflicts", "glyphs", "dispels_you"}


def _takes_ap_mp(param: str) -> bool:
    text = re.sub(r"\([^)]*coup critique[^)]*\)", "", param)  # a critical hit alone does not count
    if re.search(r"\b0 P[AM]\b|\bP[AM] à 0\b|\bP[AM] et P[AM] à 0\b|\btou(?:s|t) (?:les|tes) P[AM]\b|\bP[AM], tous\b", text):
        return True
    sizes = [int(n) for n in re.findall(r"(\d+) P[AM]\b", text)]
    sizes += [int(n) for n in re.findall(r"\bP[AM], jusqu'à (\d+)$", text)]
    # « 4 PA autour de soi, 7 à Nimbos 3 »: the second number is AP too
    sizes += [int(n) for n in re.findall(r"\d+ P[AM]\b[^,;]*, (\d+) (?:à|en|si|sous) [A-ZÉ]", text)]
    return any(n >= BIG_LOSS for n in sizes)


def is_danger(tag: dict, pull: int = 0) -> bool:
    """`pull`: the longest pull of the monster's spells on a character, for a badge that says no distance."""
    tid, param = tag.get("id"), tag.get("param") or ""
    if tid in _STATE and re.search(r"\b[Tt]our (?:annulé|perdu)\b", param):
        return True
    if tid in _STATE and re.search(r"\bPacifiste\b|\bInsoignable\b(?! (?:au monstre|à ses alliés|en (?:coup )?critique))", param):
        return True
    if tid in ("inflicts", "glyphs"):
        wounds = [int(n) - 100 for n in re.findall(r"\bx ?(\d+) %", param)]
        wounds += [int(n) for n in re.findall(r"\+ ?(\d+) % (?:de )?dommages subis|dommages subis \+ ?(\d+) %", param)
                   for n in n if n]
        if any(n >= BIG_WOUND for n in wounds):
            return True
    if tid in _LOSS and _takes_ap_mp(param):
        return True
    if tid == "moves" and re.search(r"\battire\b(?! (?:ses alliés|un monstre|un allié|les monstres))", param):
        said = [int(n) for n in re.findall(r"\battire (?:\D*? )?de (\d+)|\battire (\d+) cases|, (\d+) si ", param) for n in n if n]
        return max(said) >= LONG_PULL if said else pull >= LONG_PULL
    return False


def longest_pull(spells: list) -> int:
    """The longest « Attire de N cases » these spells do to a character, a critical hit's own effects left out."""
    best = 0

    def walk(node, by_target: bool = False) -> None:
        nonlocal best
        if isinstance(node, list):
            for x in node:
                walk(x, by_target)
        elif isinstance(node, dict):
            text, target = node.get("text") or "", node.get("target")
            # in a relay the character hit casts (« exécuté par la cible »), the sides are his: his allies are
            # characters, his enemies the monsters (the Trukikol pulls whoever hits the character)
            m = re.match(r"Attire de (\d+) case", text)
            if m and target in (("allies", "all") if by_target else ("enemies", "all")):
                best = max(best, int(m.group(1)))
            inner = by_target or ("exécuté par la cible" in text and target == "enemies")
            for key, x in node.items():
                if key not in ("crit", "critEffects"):
                    walk(x, inner)

    walk(spells)
    return best


def marked(entry: dict, pull: int = 0) -> dict:
    """The card with its dangers marked, its Aventure block's too; the same object when nothing changes."""
    def tags(block: dict) -> dict:
        found = [is_danger(t, pull) for t in block.get("tags") or []]
        return {**block, "tags": [{**t, "danger": True} if d else t for t, d in zip(block["tags"], found)]} if any(found) else block

    out = tags(entry)
    adv = out.get("adventure")
    if isinstance(adv, dict) and tags(adv) is not adv:
        out = {**out, "adventure": tags(adv)}
    return out
