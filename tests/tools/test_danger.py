from tools.danger import is_danger, longest_pull, marked


def danger(tid, param, pull=0):
    return is_danger({"id": tid, "param": param}, pull)


def test_a_loss_of_five_ap_or_mp_and_more_is_a_danger():
    for param in ("5 PA en zone", "4 à 6 PM à distance", "1 à 6 PM à distance", "tous les PA et PM (2 tours)", "tous tes PA et PM au CaC",
                  "PA et PM à 0 (Dakhma)", "PA, tous au CaC", "PA au CaC, 14 PM", "PM, jusqu'à 10", "4 PA autour de soi, 7 à Nimbos 3",
                  "-2, -4, -6 PA selon sa Mutation", "PA, 6 PA en état Chassé"):
        assert danger("removes", param), param
    assert danger("steals", "6 PM au CaC")
    assert danger("inflicts", "Cocon : 0 PA et 0 PM") and danger("glyphs", "PM à 0 en ligne et diagonale")
    assert danger("dispels_you", "sa cible, -6 PM si soins reçus")


def test_a_small_loss_or_one_with_no_size_is_not():
    for param in ("PM", "2 PA", "4 PA au CaC (8 en coup critique)", "PA et PM pendant 5 tours", "PA en ligne de 11 cases",
                  "PA et PM en cercle de 5 cases", "10 Esquive PM si Emberlificoté", "3 PM en cercle de 3 cases", "2 à 4 PA, à distance",
                  "PM (de 5 à 12 PO)", "1 PM par coup, se cumule"):
        assert not danger("removes", param), param
    assert not danger("buffs_allies", "10 PM") and not danger("glyphs", "-63 PO et état Chassé")


def test_states_and_lost_turns():
    for param in ("Tour annulé, au CaC", "tour perdu : dommages de poussée", "Pacifiste au CaC", "Enraciné, Insoignable",
                  "Pesanteur/Insoignable/Intacleur"):
        assert danger("inflicts", param), param
    assert danger("glyphs", "Dans les vapes : tour annulé")
    for param in ("Pesanteur", "Affaibli", "Enraciné", "Insoignable au monstre soigné", "Insoignable en coup critique", "Folie si fin de tour dans sa vue"):
        assert not danger("inflicts", param), param
    assert not danger("state", "Insoignable")  # the monster's own state


def test_damage_taken_from_fifty_per_cent():
    for param in ("dommages subis x150 % (1 tour)", "dommages subis x200 % (1 tour)", "Goule : +50 % dommages subis", "qui le frappe subit x200 %",
                  "x175 % de dommages à son tueur"):
        assert danger("inflicts", param), param
    assert danger("glyphs", "x150 % de dommages dès 8 cases")
    for param in ("dommages subis x130 %, 2 tours", "dommages subis +15 %, cumulable", "dommages subis +10 %"):
        assert not danger("inflicts", param), param


def test_a_pull_of_three_cells_and_more():
    assert danger("moves", "attire de 3 cases") and danger("moves", "repousse de 6, attire de 4") and danger("moves", "attire 2 cases, 4 si Chocolathée")
    assert not danger("moves", "attire de 2 cases", 6)  # the badge's own distance
    assert danger("moves", "attire, repousse", 5) and not danger("moves", "attire, repousse", 2)
    assert not danger("moves", "repousse, attire ses alliés", 6) and not danger("moves", "repousse de 6 cases", 6)


def test_the_longest_pull_leaves_out_critical_hits_and_allies():
    spells = [{"effects": [{"text": "Attire de 2 cases", "target": "enemies", "crit": {"text": "Attire de 9 cases", "target": "enemies"}},
                           {"text": "x", "then": [{"text": "Attire de 4 cases (forcé)", "target": "all"}]},
                           {"text": "Attire de 7 cases", "target": "allies"}],
               "critEffects": [{"text": "Attire de 8 cases", "target": "enemies"}]}]
    assert longest_pull(spells) == 4 and longest_pull([]) == 0


def test_a_pull_cast_by_the_character_hit_is_read_from_his_side():
    # the Trukikol's: whoever hits the marked character, a monster, is pulled; the Brabuzar's pulls his team mates
    def relay(target):
        return [{"effects": [{"text": "Mise en situation (exécuté par la cible)", "target": "enemies",
                              "then": [{"text": "Attire de 3 cases", "target": target}]}]}]
    assert longest_pull(relay("enemies")) == 0 and longest_pull(relay("allies")) == 3


def test_marked_leaves_the_written_card_alone():
    card = {"tags": [{"id": "removes", "param": "2 PM"}, {"id": "removes", "param": "6 PM"}],
            "adventure": {"tags": [{"id": "inflicts", "param": "Pacifiste"}]}}
    out = marked(card)
    assert [t.get("danger") for t in out["tags"]] == [None, True] and out["adventure"]["tags"][0]["danger"]
    assert "danger" not in card["tags"][1] and "danger" not in card["adventure"]["tags"][0]
    plain = {"tags": [{"id": "removes", "param": "PM"}]}
    assert marked(plain) is plain


def test_the_built_files_carry_the_marks_and_the_written_one_none(tmp_path):
    import json

    from tools.summaries import build_index, build_monsters
    folder = tmp_path / "dungeons"
    folder.mkdir()
    written = {"dungeonId": 1, "monsters": {"5": {"tags": [{"id": "moves", "param": "attire"}, {"id": "removes", "param": "2 PM"}]}}}
    (folder / "1.json").write_text(json.dumps(written), encoding="utf-8")
    snap = {"spells": [{"id": 9, "effects": [{"text": "Attire de 4 cases", "target": "enemies"}]}],
            "monsters": [{"id": 5, "spellIds": [9]}]}
    build_index(folder, tmp_path / "index.json", {}, {5: 4})
    build_monsters(folder, snap, tmp_path / "monsters.json")
    for tags in (json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))["1"]["monsters"]["5"]["tags"],
                 json.loads((tmp_path / "monsters.json").read_text(encoding="utf-8"))["5"]["tags"]):
        assert [t.get("danger") for t in tags] == [True, None]
    assert json.loads((folder / "1.json").read_text(encoding="utf-8")) == written
