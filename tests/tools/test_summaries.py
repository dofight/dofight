import json
from pathlib import Path

import pytest

from tools.summaries import (build_index, gendered_english, prune_english, shown_texts, untranslated,
                             untranslated_mechanics, validate, validate_mechanics)

ROOT = Path(__file__).resolve().parents[2]
VOCAB = json.loads((ROOT / "data" / "summaries" / "vocabulary.json").read_text(encoding="utf-8"))
SNAPSHOT = {
    "dungeons": [{"id": 1, "name": "Cour du Bouftou Royal", "level": 30, "monsterIds": [147, 101], "maps": []}],
    "monsters": [{"id": 147, "name": "Bouftou Royal"}, {"id": 101, "name": "Bouftou"}],
}


def summary(**over):
    base = {
        "dungeonId": 1,
        "dungeon": "Cour du Bouftou Royal",
        "status": "draft",
        "strategy": "Tuer les Bouftous puis le Bouftou Royal.",
        "monsters": {"147": {"tags": [{"id": "big_damage", "param": "CaC"}]}, "101": {"tags": []}},
    }
    base.update(over)
    return base


def test_valid_file_has_no_error():
    assert validate(summary(), VOCAB, SNAPSHOT) == []


def test_waves_are_not_phases():
    # the dimension dungeons said « Change de phase · nouvelle vague tous les 5 tours » (owner, 2026-12-18): waves of
    # monsters are not a phase, they have their own badge
    errors = validate(summary(roomTags=[{"id": "phase", "param": "nouvelle vague tous les 5 tours"}]), VOCAB, SNAPSHOT)
    assert any("waves" in e for e in errors)
    assert validate(summary(roomTags=[{"id": "waves", "param": "tous les 5 tours"}]), VOCAB, SNAPSHOT) == []
    assert validate(summary(roomTags=[{"id": "phase", "param": "plus forts au tour 4"}]), VOCAB, SNAPSHOT) == []


def test_unknown_tag():
    errors = validate(summary(monsters={"147": {"tags": [{"id": "laser"}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("147" in e and "laser" in e for e in errors)


def test_required_param_missing():
    errors = validate(summary(monsters={"147": {"tags": [{"id": "one_shot", "param": ""}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("one_shot" in e and "param" in e for e in errors)


def test_param_too_long():
    long = "x" * 33
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": long}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("32" in e for e in errors)


@pytest.mark.parametrize("param", ["si frappée", "Iopprimé si pas tapée", "3 tours ni bougée ni -PM", "PM autour d'elle",
                                   "elle-même et ses alliés", "tant qu'elle vit", "Elle fuit",
                                   "la garder à distance", "qui la tue", "si on la pousse", "Si frappée"])
def test_param_agreeing_with_a_female_monster(param):
    # a badge is written in the indefinite form, whatever the monster's gender (owner, 2026-11-26)
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": param}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("indefinite" in e for e in errors), param


@pytest.mark.parametrize("param", ["si frappé", "PA si sa cible est déplacée", "Rip au CaC si poussée bloquée",
                                   "attire (4 cases si Chocolathée)", "Résistances Poussée", "Gelée Fraise",
                                   "sauf tortue collée (-200 %)", "la Poupée, sur le perso Maudit",
                                   "tant que la Marionnette vit", "si portée réduite", "si poussées", "si mêlée",
                                   "tant qu'elles vivent"])
def test_param_in_the_indefinite_form(param):
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": param}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert errors == [], param


@pytest.mark.parametrize("param", ["repousse autour de lui", "Pesanteur, -2 PM autour de lui", "lui-même et ses alliés"])
def test_param_with_lui_where_the_monster_acts_on_itself(param):
    # « soi » when the monster acts on or around itself (docs/reading-grid.md; the Esprit du Feu Altruiste's badge
    # passed with « lui »); « lui » stays when the player is measured from it: « à 2 PO de lui », « attire vers lui »
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": param}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("« soi »" in e for e in errors), param


@pytest.mark.parametrize("param", ["à 2 PO de lui", "attire vers lui", "rester loin de lui", "repousse autour de soi"])
def test_param_with_lui_where_the_player_is_the_subject(param):
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": param}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert errors == [], param


def test_no_limit_on_tags():
    # a card holds as many badges as it needs (owner, 2026-11-24)
    tags = [{"id": t} for t in ("flees", "buffs_allies", "lock", "spread_out", "no_melee_end", "out_of_sight", "moves",
                                "moves_self", "heals")]
    errors = validate(summary(monsters={"147": {"tags": tags}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert not any("tags" in e and "more than" in e for e in errors)


def test_monster_not_in_dungeon_and_missing_monster():
    errors = validate(summary(monsters={"147": {"tags": []}, "999": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("999" in e for e in errors)
    assert any("101" in e for e in errors)


def test_boss_summons_have_their_own_entry():
    snap = {**SNAPSHOT, "monsters": SNAPSHOT["monsters"] + [{"id": 900, "name": "Disciple"}]}
    ok = summary(bossSummons={"147": [900]}, monsters={**summary()["monsters"], "900": {"tags": []}})
    assert validate(ok, VOCAB, snap) == []
    errors = validate(summary(bossSummons={"147": [900]}), VOCAB, snap)
    assert any("900" in e and "missing" in e for e in errors)
    errors = validate(summary(bossSummons={"5": [901]}), VOCAB, snap)
    assert any("bossSummons: 5" in e for e in errors) and any("summon 901" in e for e in errors)


def test_strategy_too_long():
    assert any("220" in e for e in validate(summary(strategy="x" * 221), VOCAB, SNAPSHOT))


def test_bad_status():
    assert any("status" in e for e in validate(summary(status="done"), VOCAB, SNAPSHOT))


def test_index_keyed_by_dungeon_id(tmp_path):
    folder = tmp_path / "dungeons"
    folder.mkdir()
    (folder / "1.json").write_text(json.dumps(summary(), ensure_ascii=False), encoding="utf-8")
    out = tmp_path / "index.json"
    assert build_index(folder, out) == 1
    assert json.loads(out.read_text(encoding="utf-8"))["1"]["dungeon"] == "Cour du Bouftou Royal"


def test_room_tags_use_the_vocabulary():
    assert validate(summary(roomTags=[{"id": "glyphs", "param": "vagues aux tours 1, 6, 11"}]), VOCAB, SNAPSHOT) == []
    errors = validate(summary(roomTags=[{"id": "laser"}]), VOCAB, SNAPSHOT)
    assert any("room" in e and "laser" in e for e in errors)


def test_order_tags_are_gone():
    errors = validate(summary(monsters={"147": {"tags": [{"id": "kill_first"}]}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("kill_first" in e for e in errors)


def test_build_monsters_uses_dungeon_entries_then_spells(tmp_path):
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    (folder / "1.json").write_text(json.dumps({"dungeonId": 1, "monsters": {"10": {"tags": [{"id": "flees"}]}}}), encoding="utf-8")
    snap = {
        "monsters": [{"id": 10, "spellIds": []}, {"id": 11, "spellIds": [5]}, {"id": 12, "spellIds": [6]}],
        "spells": [
            {"id": 5, "name": "Gel", "rangeMin": 1, "rangeMax": 5, "categories": ["hinder"], "effects": [{"text": "-2 PM (1 tour)", "target": "enemies"}]},
            {"id": 6, "name": "Crachat", "rangeMin": 1, "rangeMax": 6, "categories": ["dmg_w"], "effects": [{"text": "10 dommages Eau", "target": "enemies"}]},
        ],
    }
    out = tmp_path / "monsters.json"
    assert build_monsters(folder, snap, out) == 3
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["10"] == {"tags": [{"id": "flees"}]}
    assert data["11"]["tags"][0]["id"] == "removes"
    assert data["12"] == {"tags": []}  # a ranged hit alone: no badge, not harmless, but still an entry


def test_build_monsters_reads_the_starting_passive(tmp_path):
    # a monster with no spell but a passive that hurts (the Poissons Lanternes): not harmless (guide check, 2026-12-16)
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    hit = {"text": "Poisson (exécuté par la cible)", "target": "self", "then": [{"text": "Dommages Neutre : 20% PV de la cible", "target": "enemies", "zone": "cercle 3"}]}
    snap = {"monsters": [{"id": 30, "spellIds": []}, {"id": 31, "spellIds": [], "startSpellId": 7}],
            "spells": [{"id": 7, "name": "Poisson", "rangeMin": 0, "rangeMax": 0, "categories": [], "effects": [hit]}]}
    build_monsters(folder, snap, tmp_path / "monsters.json")
    data = json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))
    assert data["30"] == {"tags": [], "harmless": True} and data["31"] == {"tags": []}


def test_build_monsters_writes_an_entry_for_every_monster(tmp_path):
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    snap = {"monsters": [{"id": 20, "spellIds": []}, {"id": 21, "spellIds": [99]}], "spells": []}
    assert build_monsters(folder, snap, tmp_path / "monsters.json") == 2
    data = json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))
    assert set(data) == {"20", "21"}
    assert all("tags" in entry for entry in data.values())


def test_build_monsters_gives_the_native_reflect_its_value(tmp_path):
    """The Chevalier de Glace (reflect 100) had a « Renvoie » badge with no value from his wanted poster, and Dremoan
    (reflect 50) none at all because his card had seven badges: the card shows them all, so no cap."""
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    many = [{"id": i} for i in ("one_shot", "invulnerable", "team_damage", "removes", "revives", "summons", "heals")]
    monsters = {"30": {"tags": [{"id": "one_shot", "param": "dommages de poussée"}, {"id": "reflect"}]},
                "31": {"tags": many},
                "32": {"tags": [{"id": "reflect", "param": "50 % des dommages"}]}}
    (folder / "1.json").write_text(json.dumps({"dungeonId": 1, "monsters": monsters}), encoding="utf-8")
    snap = {"monsters": [{"id": 30, "spellIds": [], "reflect": 100}, {"id": 31, "spellIds": [], "reflect": 50},
                         {"id": 32, "spellIds": [], "reflect": 30}], "spells": []}
    build_monsters(folder, snap, tmp_path / "monsters.json")
    data = json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))
    assert data["30"]["tags"][1] == {"id": "reflect", "param": "100 dommages", "source": "stat"}
    assert data["31"]["tags"][-1] == {"id": "reflect", "param": "50 dommages", "source": "stat"}
    assert data["32"]["tags"] == monsters["32"]["tags"]  # a written value stays
    assert monsters["30"]["tags"][1] == {"id": "reflect"}  # the source entry is not changed in place


def test_build_index_gives_a_bare_reflect_the_stat_value(tmp_path):
    """Inside his dungeon the Gros Med (reflect 50) still read « Renvoie » alone: the room summary is drawn from
    index.json, which kept the bare badge; under the threshold (Tofutoflamme, 14) it stays as written."""
    from tools.summaries import build_index
    folder = tmp_path / "dungeons"
    folder.mkdir()
    monsters = {"2938": {"tags": [{"id": "reflect"}]}, "3300": {"tags": [{"id": "reflect"}]}}
    (folder / "57.json").write_text(json.dumps({"dungeonId": 57, "monsters": monsters}), encoding="utf-8")
    build_index(folder, tmp_path / "index.json", {2938: 50, 3300: 14})
    data = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))["57"]["monsters"]
    assert data["2938"]["tags"] == [{"id": "reflect", "param": "50 dommages", "source": "stat"}]
    assert data["3300"]["tags"] == [{"id": "reflect"}]


def test_build_monsters_takes_written_entries_over_spells_but_after_dungeons(tmp_path):
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    (folder / "1.json").write_text(json.dumps({"dungeonId": 1, "monsters": {"10": {"tags": [{"id": "flees"}]}}}), encoding="utf-8")
    written = {"10": {"tags": []}, "11": {"tags": [{"id": "summons", "param": "Pelle Murale"}]}}
    (tmp_path / "monsters-written.json").write_text(json.dumps({"status": "draft", "monsters": written}), encoding="utf-8")
    snap = {"monsters": [{"id": 10, "spellIds": []}, {"id": 11, "spellIds": [5]}],
            "spells": [{"id": 5, "name": "Gel", "rangeMin": 1, "rangeMax": 5, "categories": ["hinder"], "effects": [{"text": "-2 PM (1 tour)", "target": "enemies"}]}]}
    build_monsters(folder, snap, tmp_path / "monsters.json")
    data = json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))
    assert data["10"] == {"tags": [{"id": "flees"}]}
    assert data["11"] == written["11"]


def test_written_entries_are_snapshot_monsters_with_valid_badges():
    from tools.summaries import validate_written
    ok = {"status": "draft", "monsters": {"147": {"tags": [{"id": "summons", "param": "7 monstres de la zone"}],
                                                  "guide": "https://www.dofuspourlesnoobs.com/ecaflipus.html"}}}
    assert validate_written(ok, VOCAB, SNAPSHOT) == []
    errors = validate_written({"status": "draft", "monsters": {"999": {"tags": []}, "101": {"tags": [{"id": "nope"}], "guide": "https://x.fr"}}},
                              VOCAB, SNAPSHOT)
    assert any("999 is not in the snapshot" in e for e in errors)
    assert any("unknown tag" in e for e in errors)
    assert any("guide must be a dofuspourlesnoobs.com link" in e for e in errors)


def test_untranslated_lists_written_texts_without_english():
    s = summary(monsters={"147": {"tags": [{"id": "big_damage", "param": "CaC"}, {"id": "moves", "param": "pousse", "source": "spells"}],
                                  "detail": "Le garder loin."}, "101": {"tags": []}})
    english = {"Tuer les Bouftous puis le Bouftou Royal.": "x", "CaC": "melee"}
    assert untranslated(s, english) == ["Le garder loin."]


def test_wanted_entries_are_wanted_monsters_with_valid_badges():
    from tools.summaries import validate_wanted
    snap = {**SNAPSHOT, "monsters": SNAPSHOT["monsters"] + [{"id": 4272, "name": "Bouss Baybe", "kind": "wanted"}]}
    ok = {"status": "draft", "monsters": {"4272": {"guide": "https://www.dofuspourlesnoobs.com/on-recherche-bouss-baybe.html",
                                                   "tags": [{"id": "no_summon", "param": "il les change en ennemis"}]}}}
    assert validate_wanted(ok, VOCAB, snap) == []
    errors = validate_wanted({"status": "draft", "monsters": {"147": {"tags": [{"id": "nope"}], "guide": "https://x.fr"}}}, VOCAB, snap)
    assert any("not a wanted-poster monster" in e for e in errors)
    assert any("unknown tag" in e for e in errors)
    assert any("guide must be a dofuspourlesnoobs.com link" in e for e in errors)


def test_build_monsters_takes_wanted_entries_over_spells(tmp_path):
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    entry = {"tags": [{"id": "inflicts", "param": "Pacifiste"}]}
    (tmp_path / "wanted.json").write_text(json.dumps({"status": "draft", "monsters": {"11": entry}}), encoding="utf-8")
    snap = {"monsters": [{"id": 11, "spellIds": [5]}],
            "spells": [{"id": 5, "name": "Gel", "rangeMin": 1, "rangeMax": 5, "categories": ["hinder"], "effects": [{"text": "-2 PM (1 tour)", "target": "enemies"}]}]}
    build_monsters(folder, snap, tmp_path / "monsters.json")
    assert json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))["11"] == {"tags": [{**entry["tags"][0], "danger": True}]}


SHEET = {"title": "Cycle lunaire", "gist": "Une phase par tour.", "points": ["Pleine lune : renvoie 200 dommages."],
         "guide": "https://www.dofuspourlesnoobs.com/sanctuaire-de-torkelonia.html", "status": "draft"}


def test_mechanics_need_title_points_and_https_guide():
    assert validate_mechanics({"lunar-cycle": SHEET}) == []
    errors = validate_mechanics({"bad": {**SHEET, "points": [], "guide": "javascript:alert(1)"}})
    assert len(errors) == 2 and all("bad" in e for e in errors)


def test_a_sheet_of_steps_may_have_15_points_and_others_12():
    thirteen = [f"Étape {i} : +{i} PM" for i in range(13)]
    assert any("needs 1 to 12 points" in e for e in validate_mechanics({"x": {**SHEET, "points": thirteen}}))
    assert validate_mechanics({"x": {**SHEET, "points": thirteen, "steps": True}}) == []
    assert validate_mechanics({"x": {**SHEET, "points": thirteen + ["Fin : +1 PA", "Après : +2 PA"], "steps": True}}) == []
    assert any("needs 1 to 15 points" in e for e in validate_mechanics({"x": {**SHEET, "points": thirteen * 2, "steps": True}}))
    long = "Chasse : " + "x" * 180
    assert any("longer than 160" in e for e in validate_mechanics({"x": {**SHEET, "points": [long]}}))
    assert validate_mechanics({"x": {**SHEET, "points": [long], "steps": True}}) == []
    assert any("longer than 200" in e for e in validate_mechanics({"x": {**SHEET, "points": [long + "y" * 20], "steps": True}}))
    assert any("steps is true or absent" in e for e in validate_mechanics({"x": {**SHEET, "steps": "yes"}}))


def test_room_names_unknown_mechanic():
    errors = validate(summary(mechanics=["nope"]), VOCAB, SNAPSHOT, mechanics={"lunar-cycle": SHEET})
    assert any("unknown mechanic 'nope'" in e for e in errors)
    assert validate(summary(mechanics=["lunar-cycle"]), VOCAB, SNAPSHOT, mechanics={"lunar-cycle": SHEET}) == []


def test_monster_names_unknown_mechanic():
    monsters = {"147": {"tags": [], "mechanics": ["nope"]}, "101": {"tags": []}}
    errors = validate(summary(monsters=monsters), VOCAB, SNAPSHOT, mechanics={"lunar-cycle": SHEET})
    assert any("monster 147: unknown mechanic 'nope'" in e for e in errors)


def test_mechanic_texts_need_english():
    english = {"Cycle lunaire": "Lunar cycle", "Une phase par tour.": "One phase per turn."}
    assert untranslated_mechanics({"lunar-cycle": SHEET}, english) == ["Pleine lune : renvoie 200 dommages."]


def test_english_badges_say_it_not_he_or_she():
    english = {"soi-même": "itself", "lui-même": "himself", "autour de soi": "around her", "le garder à distance": "keep it at range",
               "Il frappe fort.": "He hits hard."}
    s = summary(monsters={"147": {"tags": [{"id": "heals", "param": "soi-même"}, {"id": "heals", "param": "lui-même"},
                                            {"id": "removes", "param": "autour de soi"}], "detail": "Il frappe fort."},
                          "101": {"tags": [{"id": "lock", "param": "le garder à distance"}]}})
    found = gendered_english(s, english)
    assert len(found) == 2 and any("himself" in f for f in found) and any("around her" in f for f in found)


def test_a_state_badge_the_states_line_already_shows_is_refused():
    # the card shows the states a monster keeps the whole fight, from the game data (owner, 2026-11-27): a badge
    # saying the same is a double (Kharnozor's « Indéplaçable »); one saying more (« si déplacé ») is not
    snap = {**SNAPSHOT, "monsters": [{"id": 147, "name": "Bouftou Royal", "states": [{"name": "Indéplaçable", "text": "", "icon": "stateUnshift"}]},
                                     {"id": 101, "name": "Bouftou"}]}
    double = summary(monsters={"147": {"tags": [{"id": "state", "param": "Indéplaçable"}]}, "101": {"tags": []}})
    assert any("states line" in e for e in validate(double, VOCAB, snap))
    more = summary(monsters={"147": {"tags": [{"id": "state", "param": "Indéplaçable si déplacé"}]}, "101": {"tags": []}})
    assert validate(more, VOCAB, snap) == []


def test_a_deduction_must_be_written_in_its_card():
    # the app puts a « ? » on the sentence that writes a deduction (owner, 2026-11-30): a text the card does not hold
    # would never show it
    ok = summary(monsters={"147": {"tags": [], "detail": "Il renvoie les sorts. Le taper au CaC.",
                                   "deductions": [{"text": "Le taper au CaC", "status": "à vérifier"}]}, "101": {"tags": []}})
    assert validate(ok, VOCAB, SNAPSHOT) == []
    lost = summary(monsters={"147": {"tags": [], "detail": "Il renvoie les sorts.",
                                     "deductions": [{"text": "Le taper au CaC", "status": "sûr"}]}, "101": {"tags": []}})
    errors = validate(lost, VOCAB, SNAPSHOT)
    assert any("not written in the card" in e for e in errors) and any("status" in e for e in errors)


def test_a_deduction_may_be_written_in_the_monsters_mechanic_sheet():
    entry = {"tags": [], "mechanics": ["m"], "deductions": [{"text": "Ses poussées font plus mal", "status": "à vérifier"}]}
    sheet = {"m": {"title": "T", "gist": "G", "points": ["Chaque mort : ses poussées font plus mal."], "status": "draft"}}
    assert validate(summary(monsters={"147": entry, "101": {"tags": []}}), VOCAB, SNAPSHOT, sheet) == []


def test_a_zone_or_wanted_cards_deduction_may_be_written_in_its_mechanic_sheet():
    # monsters-written.json and wanted.json were checked without the sheets, so advice written as a zone card's
    # mechanic point could not be listed in its deductions (Tritulipes, Minotoboule, Willorque; 2026-12-15 check)
    from tools.summaries import validate_wanted, validate_written
    entry = {"tags": [], "mechanics": ["m"], "deductions": [{"text": "Ses poussées font plus mal", "status": "à vérifier"}]}
    sheet = {"m": {"title": "T", "gist": "G", "points": ["Chaque mort : ses poussées font plus mal."], "status": "draft"}}
    assert validate_written({"status": "draft", "monsters": {"147": entry}}, VOCAB, SNAPSHOT, sheet) == []
    snap = {**SNAPSHOT, "monsters": SNAPSHOT["monsters"] + [{"id": 4272, "name": "Bouss Baybe", "kind": "wanted"}]}
    assert validate_wanted({"status": "draft", "monsters": {"4272": entry}}, VOCAB, snap, sheet) == []
    unknown = validate_written({"status": "draft", "monsters": {"147": {**entry, "mechanics": ["nope"]}}}, VOCAB, SNAPSHOT, sheet)
    assert any("unknown mechanic 'nope'" in e for e in unknown)


def test_build_monsters_derives_a_la_source_monster_from_its_adventure_spells(tmp_path):
    # La Source (3.8): a monster without a written entry is met in the open sub-areas, always in Aventure (its own
    # copies of the spells, snapshot `adventure`): its badges come from those
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    snap = {"monsters": [{"id": 8379, "spellIds": [6], "adventure": {"spellIds": [5]}}],
            "spells": [
                {"id": 5, "name": "Gel", "rangeMin": 1, "rangeMax": 5, "categories": ["hinder"], "effects": [{"text": "-2 PM (1 tour)", "target": "enemies"}]},
                {"id": 6, "name": "Crachat", "rangeMin": 1, "rangeMax": 6, "categories": ["dmg_w"], "effects": [{"text": "10 dommages Eau", "target": "enemies"}]},
            ]}
    build_monsters(folder, snap, tmp_path / "monsters.json")
    data = json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))
    assert data["8379"]["tags"][0]["id"] == "removes"


def test_no_zone_card_derived_from_spells_hides_a_written_one():
    """A zone file's card wins over wanted.json and monsters-written.json (build_monsters). A copy made of badges
    derived from the spells hid the Œuf de Pwâk doré's written card, and nine others (Fable's review, 2026-12-15)."""
    root = Path(__file__).resolve().parents[2] / "data" / "summaries"
    written = {}
    for name in ("wanted.json", "monsters-written.json"):
        for mid, entry in json.loads((root / name).read_text(encoding="utf-8"))["monsters"].items():
            written.setdefault(mid, entry)

    def derived(entry):
        return not entry.get("detail") and not entry.get("mechanics") \
            and all(t.get("source") == "spells" for t in entry.get("tags") or [])

    hidden = [(f.name, mid) for f in sorted((root / "zones").glob("*.json"))
              for mid, entry in json.loads(f.read_text(encoding="utf-8"))["monsters"].items()
              if derived(entry) and mid in written and not derived(written[mid])]
    assert hidden == []


def test_no_zone_card_hides_a_different_written_one():
    """Any zone entry of a monster that has a written card is a copy of it (its guide link aside): the Chazinos' zone
    files kept an older hand card that hid the new one (Fable's review, 2026-12-16)."""
    root = Path(__file__).resolve().parents[2] / "data" / "summaries"
    written = json.loads((root / "monsters-written.json").read_text(encoding="utf-8"))["monsters"]
    strip = lambda e: {k: v for k, v in e.items() if k != "guide"}
    hidden = [(f.name, mid) for f in sorted((root / "zones").glob("*.json"))
              for mid, entry in json.loads(f.read_text(encoding="utf-8"))["monsters"].items()
              if mid in written and strip(entry) != strip(written[mid])]
    assert hidden == []


@pytest.mark.parametrize("text", ["donne l'état Etat 0 stack", "état Etat Y en fin de tour", "SO Gr Kill le tue",
                                  "s'il a le marqueur interne A"])
def test_a_developers_name_is_refused(text):
    # Grougalorasalar's card said « l'état Etat 0 stack » and « SO Gr Kill » (owner, 2026-12-16)
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": "x"}], "detail": text},
                                        "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("developers'" in e for e in errors), text
    from tools.summaries import validate_mechanics
    sheet = {"m": {"title": "T", "gist": "g", "points": [text], "status": "draft"}}
    assert any("developers'" in e for e in validate_mechanics(sheet))


@pytest.mark.parametrize("text", ["État Invulnérable retiré", "il se cumule", "SO le dit"])
def test_ordinary_words_are_not_developers_names(text):
    errors = validate(summary(monsters={"147": {"tags": [{"id": "big_damage", "param": "x"}], "detail": text},
                                        "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert not any("developers'" in e for e in errors), text


def test_prune_english_drops_texts_no_summary_shows_and_keeps_the_rest(tmp_path):
    """en.json « text » keeps the English of every text the app can look up (english.ts translateText and
    translateParam) and drops an older wording no summary writes any more; « token » is left alone."""
    (tmp_path / "dungeons").mkdir()
    (tmp_path / "zones").mkdir()
    room = {"dungeonId": 1, "status": "draft", "strategy": "Tuer le Bouftou Royal.",
            "roomTags": [{"id": "state", "param": "Pesanteur"}],
            "monsters": {"147": {"tags": [{"id": "big_damage", "param": "au CaC"}], "detail": "Frappe fort.",
                                 "deductions": [{"text": "Frappe fort", "status": "validé"}]}}}
    (tmp_path / "dungeons" / "1.json").write_text(json.dumps(room), encoding="utf-8")
    (tmp_path / "zones" / "z.json").write_text(json.dumps({"zone": "Z", "monsters": {"9": {"detail": "De zone."}}}),
                                               encoding="utf-8")
    # monsters.json (built by index): a parameter derived from spells, which translateParam looks up whole first
    (tmp_path / "monsters.json").write_text(json.dumps({"101": {"tags": [{"id": "heals", "param": "ses alliés"}]}}),
                                            encoding="utf-8")
    (tmp_path / "wanted.json").write_text(json.dumps({"monsters": {"5": {"detail": "Recherché."}}}), encoding="utf-8")
    (tmp_path / "monsters-written.json").write_text(json.dumps({"monsters": {"6": {"tags": [{"id": "x", "param": "Écrit"}]}}}),
                                                    encoding="utf-8")
    (tmp_path / "mechanics.json").write_text(json.dumps({"m": {"title": "Cycle", "gist": "Un tour.", "points": ["Point."]}}),
                                             encoding="utf-8")
    used = ["Tuer le Bouftou Royal.", "Pesanteur", "au CaC", "Frappe fort.", "Frappe fort", "De zone.", "ses alliés",
            "Recherché.", "Écrit", "Cycle", "Un tour.", "Point."]
    english = {"text": {**{fr: "en" for fr in used}, "Tuer le Bouftou Royal en premier.": "old"},
               "token": {"Pesanteur": "Gravity", "inutilisé": "unused"}}
    gone = prune_english(english, shown_texts(tmp_path))
    assert gone == ["Tuer le Bouftou Royal en premier."]
    assert sorted(english["text"]) == sorted(used)
    assert english["token"] == {"Pesanteur": "Gravity", "inutilisé": "unused"}


def test_a_word_of_the_games_description_made_a_proper_noun_is_found():
    # Vortex's « jusqu'à l'Action » (owner, 2026-12-20): a hidden passive's name, not a state or spell players see
    from tools.summaries import lexicon, unknown_proper_nouns
    snapshot = {"monsters": [{"name": "Vortex", "subareas": []}, {"name": "Krokille", "subareas": []}],
                "spells": [{"name": "Heurage", "effects": [{"text": "État Zombi (1 tour)", "then": [{"text": "État Pesanteur"}]}]}],
                "dungeons": []}
    words = lexicon(snapshot, {}, {"Repos": "saison du jeu"})
    assert unknown_proper_nouns("Jusqu'à l'Action, Vortex a les états Invulnérable", words) == ["Action", "Invulnérable"]
    assert unknown_proper_nouns("les Krokilles en état Zombi, puis Pesanteur, en Repos", words) == []
    assert unknown_proper_nouns("Heurage le téléporte. Vortex frappe.", words) == []


def test_a_badge_starting_with_a_misspelt_name_is_found():
    # « Zoeuf de Quadrabz » for the game's « Zœuf » (2026-12-20): a badge's first word is checked too
    from tools.summaries import lexicon, unknown_in_param
    words = lexicon({"monsters": [{"name": "Zœuf", "subareas": []}, {"name": "Quadrabz", "subareas": []}], "spells": [], "dungeons": []}, {})
    assert unknown_in_param("Zoeuf de Quadrabz", words) == ["Zoeuf"]
    assert unknown_in_param("Zœuf de Quadrabz", words) == []


def test_the_names_the_fight_shows_come_from_the_client():
    # data/snapshot/names.json (owner, 2026-12-20): states players see and the monsters' spells, passives included;
    # a word of a longer name counts only with the whole name (« Lotus » alone is the silent state, not « Lotus du Wukang »)
    from tools.summaries import lexicon, unknown_proper_nouns
    snapshot = {"monsters": [], "spells": [], "dungeons": [],
                "names": {"states": ["Zombi"], "spells": ["Action !", "Lotus du Wukang"]}}
    words = lexicon(snapshot, {})
    assert unknown_proper_nouns("Action ! (son passif) : il devient vulnérable, en état Zombi", words) == []
    assert unknown_proper_nouns("puis il lance Lotus du Wukang", words) == []
    assert unknown_proper_nouns("quand il prend l'état Lotus", words) == ["Lotus"]


def test_adventure_block_validated_like_the_base():
    # La Source (F21): an `adventure` block is checked as the base is, and holds only the keys a mode can change
    bad_tag = summary(adventure={"roomTags": [{"id": "laser"}]},
                      monsters={"147": {"tags": [], "adventure": {"tags": [{"id": "one_shot", "param": ""},
                                                                           {"id": "big_damage", "param": "si frappée"}]}},
                                "101": {"tags": []}})
    errors = validate(bad_tag, VOCAB, SNAPSHOT)
    assert any("laser" in e for e in errors)
    assert any("one_shot" in e and "param" in e for e in errors)
    assert any("indefinite" in e for e in errors)
    typo = summary(adventure={"stratgy": "x"}, monsters={"147": {"tags": [], "adventure": {"detial": "x"}}, "101": {"tags": []}})
    errors = validate(typo, VOCAB, SNAPSHOT)
    assert any("'stratgy'" in e for e in errors) and any("'detial'" in e for e in errors)
    ok = summary(adventure={"strategy": "Tuer vite.", "roomTags": [{"id": "phase", "param": "plus forts au tour 4"}]},
                 monsters={"147": {"tags": [], "detail": "Il frappe.", "adventure": {"detail": "Il frappe fort. Le fuir.",
                           "deductions": [{"text": "Le fuir", "status": "à vérifier"}]}}, "101": {"tags": []}})
    assert validate(ok, VOCAB, SNAPSHOT) == []
    # the deduction is read against the Aventure detail, not the base one
    lost = summary(monsters={"147": {"tags": [], "detail": "Le fuir.", "adventure": {"detail": "Il frappe.",
                             "deductions": [{"text": "Le fuir", "status": "à vérifier"}]}}, "101": {"tags": []}})
    assert any("(Aventure)" in e and "not written" in e for e in validate(lost, VOCAB, SNAPSHOT))
    # with no Aventure detail, the base one holds it
    shared = summary(monsters={"147": {"tags": [], "detail": "Le fuir.", "adventure": {
        "deductions": [{"text": "Le fuir", "status": "à vérifier"}]}}, "101": {"tags": []}})
    assert validate(shared, VOCAB, SNAPSHOT) == []


def test_adventure_texts_go_through_the_text_checks():
    from tools.summaries import unknown_word_errors, written_texts
    s = summary(adventure={"strategy": "Zorglub d'abord."},
                monsters={"147": {"tags": [], "adventure": {"detail": "Il frappe.", "tags": [{"id": "heals", "param": "soi-même"}]}},
                          "101": {"tags": []}})
    assert {"Zorglub d'abord.", "Il frappe.", "soi-même"} <= set(written_texts(s))
    assert untranslated(s, {"Tuer les Bouftous puis le Bouftou Royal.": "x"}) == ["Zorglub d'abord.", "Il frappe.", "soi-même"]
    assert gendered_english(s, {"soi-même": "herself"})
    errors = validate(summary(monsters={"147": {"tags": [], "adventure": {"detail": "L'Etat Pesanteur."}}, "101": {"tags": []}}), VOCAB, SNAPSHOT)
    assert any("developers" in e and "(Aventure)" in e for e in errors)
    assert unknown_word_errors([], {"m": {"title": "T", "gist": "G", "adventure": {"gist": "Le Zorglub."}}}, set())


def test_mechanic_adventure_block():
    adv = {"gist": "Une phase.", "points": ["Aventure : +1 PM."]}
    assert validate_mechanics({"x": {**SHEET, "adventure": adv}}) == []
    errors = validate_mechanics({"x": {**SHEET, "adventure": {"gist": "g" * 161, "points": ["p" * 161], "pointz": []}}})
    assert len(errors) == 3
    assert any("adventure needs 1 to 12" in e for e in validate_mechanics({"x": {**SHEET, "adventure": {"points": []}}}))
    assert any("names a developers" in e for e in validate_mechanics({"x": {**SHEET, "adventure": {"gist": "L'Etat X."}}}))


def test_mechanic_absent_in_aventure():
    # a sheet that exists only in Avancé says so (owner, 2026-12-22: 208's reinforcements): the app hides its chip in
    # Aventure; « absent » is true or not there, and leaves no Aventure text beside it
    assert validate_mechanics({"x": {**SHEET, "adventure": {"absent": True}}}) == []
    assert any("absent" in e for e in validate_mechanics({"x": {**SHEET, "adventure": {"absent": False}}}))
    assert any("absent" in e for e in validate_mechanics({"x": {**SHEET, "adventure": {"absent": True, "gist": "G"}}}))


def test_shown_texts_include_adventure(tmp_path):
    (tmp_path / "dungeons").mkdir()
    (tmp_path / "dungeons" / "1.json").write_text(json.dumps(summary(
        adventure={"strategy": "S aventure", "roomTags": [{"id": "phase", "param": "P room"}]},
        monsters={"147": {"tags": [], "adventure": {"detail": "D aventure", "tags": [{"id": "heals", "param": "P mon"}],
                                                    "deductions": [{"text": "Ded", "status": "à vérifier"}]}}})), encoding="utf-8")
    (tmp_path / "mechanics.json").write_text(json.dumps({"m": {**SHEET, "adventure": {"gist": "G av", "points": ["Pt av"]}}}),
                                             encoding="utf-8")
    assert {"S aventure", "P room", "D aventure", "P mon", "Ded", "G av", "Pt av"} <= shown_texts(tmp_path)
    assert untranslated_mechanics({"m": {**SHEET, "adventure": {"points": ["Pt av"]}}}, {}) \
        == ["Cycle lunaire", "Une phase par tour.", "Pleine lune : renvoie 200 dommages.", "Pt av"]


def test_build_monsters_keeps_adventure(tmp_path):
    from tools.summaries import build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    entry = {"tags": [], "adventure": {"detail": "En aventure."}}
    (folder / "208.json").write_text(json.dumps({"dungeonId": 208, "monsters": {"8379": entry}}), encoding="utf-8")
    build_monsters(folder, {"monsters": [{"id": 8379, "spellIds": []}], "spells": []}, tmp_path / "monsters.json")
    assert json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))["8379"]["adventure"]["detail"] == "En aventure."


def test_source_base_text_flags_en_mode_aventure(monkeypatch):
    import tools.summaries as summaries
    snap = {**SNAPSHOT, "dungeons": [{"id": 208, "name": "La Source", "level": 200, "monsterIds": [147], "maps": []}]}
    sheet = {"m": {**SHEET, "points": ["En mode Aventure : x."]}}
    s = {"dungeonId": 208, "status": "draft", "strategy": "En mode Aventure : x", "mechanics": ["m"],
         "monsters": {"147": {"tags": []}}}
    assert summaries.SOURCE_SPLIT  # on since every La Source text was rewritten (F21, 2026-12-22)
    errors = validate(s, VOCAB, snap, sheet)
    assert len([e for e in errors if "En mode Aventure" in e]) == 2
    monkeypatch.setattr(summaries, "SOURCE_SPLIT", False)
    assert validate(s, VOCAB, snap, sheet) == []
    monkeypatch.setattr(summaries, "SOURCE_SPLIT", True)
    assert len([e for e in validate(s, VOCAB, snap, sheet) if "En mode Aventure" in e]) == 2
    other = {**s, "dungeonId": 1}
    assert validate(summary(strategy="En mode Aventure : x"), VOCAB, SNAPSHOT) == []
    assert not any("La Source base" in e for e in validate(other, VOCAB, {**SNAPSHOT, "monsters": SNAPSHOT["monsters"]}))
    in_adventure = {**s, "strategy": "ok", "mechanics": [], "adventure": {"strategy": "En mode Aventure : x"}}
    assert validate(in_adventure, VOCAB, snap, sheet) == []


def test_source_base_text_flags_en_mode_aventure_in_any_case():
    # mid-sentence or in capitals, it is the same slip (F21 final review)
    snap = {**SNAPSHOT, "dungeons": [{"id": 208, "name": "La Source", "level": 200, "monsterIds": [147], "maps": []}]}
    s = {"dungeonId": 208, "status": "draft", "strategy": "Plus simple en mode aventure.",
         "monsters": {"147": {"tags": [], "detail": "EN MODE AVENTURE, il frappe moins."}}}
    assert len([e for e in validate(s, VOCAB, snap) if "En mode Aventure" in e]) == 2


def test_adventure_strategy_has_the_strategy_limit():
    long = "x" * (VOCAB["limits"]["strategyMaxChars"] + 1)
    errors = validate(summary(adventure={"strategy": long}), VOCAB, SNAPSHOT)
    assert any("strategy (Aventure) longer" in e for e in errors)


def test_source_split_applies_to_a_zone_summary_with_a_source_dungeon_id(monkeypatch):
    import tools.summaries as summaries
    monkeypatch.setattr(summaries, "SOURCE_SPLIT", True)
    snap = {**SNAPSHOT, "monsters": [{"id": 147, "name": "B", "subareas": ["Zone X"]}]}
    s = {"zone": "Zone X", "dungeonId": 212, "status": "draft", "strategy": "En mode Aventure : x",
         "monsters": {"147": {"tags": []}}}
    assert any("En mode Aventure" in e for e in validate(s, VOCAB, snap))


def test_a_source_sub_area_may_leave_its_monsters_to_the_dungeons_aventure_cards():
    # an open sub-area's card falls back to the dungeon's with its Aventure layer (app `cardIn`; Fable, 2026-12-21):
    # the sub-area file holds its strategy and sheets only
    snap = {**SNAPSHOT, "monsters": [{"id": 147, "name": "B", "subareas": ["Zone X"]}]}
    s = {"zone": "Zone X", "dungeonId": 216, "status": "draft", "strategy": "Pousser les monstres.", "monsters": {}}
    assert validate(s, VOCAB, snap) == []
    other = {**s, "dungeonId": 7}
    assert any("missing" in e for e in validate(other, VOCAB, snap))
    assert any("missing" in e for e in validate({**s, "zone": None, "dungeonId": 216},
                                                 VOCAB, {**snap, "dungeons": [{"id": 216, "name": "A", "monsterIds": [147]}]}))
