# Reading grid: how Dofight summaries are written

Summaries are what makes Dofight worth opening. They are short, identical in form for identical behaviour, and only
say what changes how a fight is played. This grid is applied to every dungeon; the user's review corrections are
added here as rules (section "Rulings from reviews"), never only fixed in one dungeon.

Source: the game data, each monster's spells read as they are. The guide of the
dungeon only validates what is written (owner, 2026-11-30): a deduction it confirms is « validé », the others stay
« à vérifier »; what the guide says and a summary lacks is fixed in how the data is read, never copied into the card.
What the game data cannot hold (a monster's AI: it flees, whom it aims at) is the one thing taken from outside:
a fleeing AI the guide states for a monster is written (`flees`), with no mention of where it comes from (it may as
well come from the owner in game or a player's report); a monster the guide says nothing about gets nothing. Never invent: what the data does not show is not written.

## Output (per dungeon, `data/summaries/dungeons/<dungeonId>.json`)

```json
{
  "dungeonId": 1,
  "dungeon": "Cour du Bouftou Royal",
  "guide": "https://www.dofuspourlesnoobs.com/cour-du-bouftou-royal.html",
  "guideUpdated": "21/06/2026",
  "status": "draft",
  "strategy": "Une ou deux phrases : les mécaniques du donjon et de ses monstres (pas du boss).",
  "monsters": {
    "147": { "tags": [{ "id": "one_shot", "param": "au CaC sous 50 % PV" }], "detail": "Optionnel, 1-2 phrases." }
  }
}
```

- Keys of `monsters` are game monster ids of that dungeon. Every monster of the dungeon appears, even with
  `"tags": []`.
- `status`: `draft` (generated) → `reviewed` (the user read it and agreed). Only the user moves a dungeon to `reviewed`.
- Tag ids, categories, labels and parameter kinds: `data/summaries/vocabulary.json`. A tag not in the vocabulary is
  not allowed; propose a new one in the review questions instead.

## What earns a tag

1. **Danger** (red, shown first): only what can kill a character or lose the fight (owner, 2026-11-30: the dangers
   are mostly what moves a character, reflects and one-shots; 3,406 monsters of 5,135 carried a red badge).
   - `one_shot`: the data shows a hit or a turn that can kill a character from full life: « Tue la cible », or a
     huge resistance loss followed by a hit (the Tynrils' Hiffe, then Helse in melee); the parameter says when.
   - `invulnerable`: the monster cannot be damaged until something happens; the parameter says what lifts it.
   - `moves_you` « Te déplace »: a character is moved INTO something that hurts it (a glyph, a melee one-shot, its
     start cell), by a push, a pull, a teleport or a swap; the parameter says into what. A teleport or a swap with
     nothing dangerous where the character lands stays the yellow `moves` (owner, 2026-11-30), as does an ordinary push or a pull under 3 cells, and the
     badges derived from spells never write `moves_you`.
   - `reflect`, `team_damage`, `poison_ap`, `poison_mp`, `swaps_on_hit`.
   - **A yellow badge that says a big effect is red too** (owner, 2026-12-29), on the card and in a sub-area's
     « Dangers » list: a lost turn, a loss of 5 AP or MP and more (or all), Pacifiste, Insoignable, damage taken at
     +50 % and more, a pull of 3 cells and more. Never written by hand: `index` reads the parameter (`tools/danger.py`),
     so the parameter must say it (a pull with no distance in its badge takes the longest pull of the monster's spells
     on a character; write the distance when the spells do not give it):
     - a removal or theft of 5 AP or MP and more gives its number, the whole range when it is one (« 4 à 6 PM à
       distance »; its top counts; a critical hit or a random draw does not, for a state either: « Insoignable en coup critique »), or « tous les PM » for 100;
     - damage taken at x150 % and more is `inflicts` « dommages subis x150 % », with its condition;
     - Pacifiste, Insoignable and a lost turn always get an `inflicts` badge, with their condition, unless they are the
       place's shared mechanic, said in its room sheet. A turn ended early is not a lost turn;
     - said once: « Cocon : 0 PA et 0 PM » or a glyph « PM à 0 » needs no second badge;
     - on the monster itself or its allies, it is none of these.
   - `big_damage` and `area_damage` are not used: a spell's range and area are already on the card (owner,
     2026-11-30); a real placement mechanic (stay within 6 cells of the Globilum) goes in the detail or the strategy.
   - `heals`, `removes`, `steals`, `revives`, `erodes`, `dispels_you`, `inflicts` and the resistance badges are
     **Mécanique** (red when the effect is big, above), written only when they change the fight: PM to 0, an effect that stacks, the whole team, a full
     heal.
2. **Mécanique** (yellow): how the monster works when it matters to plan the fight: `phase`, `waves` (room only), `summons`,
   `buffs_allies`, `moves`, `glyphs`, `flees`, `state`, and four facts that go against a player's habit, said as
   facts: `hit_to_heal` « Soigne qui le frappe », `no_ap_mp_removal` « Retrait PA/PM » (what a removal does to it),
   `no_summon` « Invocations » (what it does to summons), `kill_condition` « Pour le tuer » (the Krobes: « 3 tours
   sans aucun soin »).

No tip badges (owner, 2026-11-30, on Fable's count: 17 of 30 tips only restated a spell the card already shows).
Advice is written in the `detail`, the `strategy` or a mechanic sheet, as a sentence with its reason (« Le tacler :
taclé, il ne joue pas »); a deduced one is listed in the card's `deductions` and shows a « ? » until confirmed. No
kill order: it is subjective (user, 2026-11-07). **Danger** is kept for what can kill a character or lose the fight;
the rest describes the monster.

## What does not earn a tag

- Things every monster does (it hits, it moves, it has an area spell nobody worries about).
- Exact damage numbers: guides and the game data's base values differ. Say « gros dégâts », not « 240 ».
- Achievements (Hardi, Blitzkrieg, Duo...): out of scope.
- Loot, keys, quests, access to the dungeon.

## Form

- No limit on tags per monster: give the ones that matter, most important first; danger before mechanic before tip.
- Parameters in French, at most 32 characters, no final full stop, no exact numbers unless they are the mechanic
  (« à 50 % PV » is fine).
- A badge whose full form is over 32 characters may shorten « en coup critique » to « (crit.) », on the last item
  only, the one that happens on a critical: « Pacifiste, Insoignable (crit.) »; « (critical) » in English.
- Likewise, a badge listing characteristics may shorten them (« Force, Agi, Int, Cha au CaC », « Rés. ») when the
  long form is over 32 characters (owner, 2026-12-20).
- `detail`: only for what no tag can say (a seasonal unlock, a sequence of steps). At most 240 characters.
- `strategy`: one or two sentences, at most 220 characters: the dungeon's and its monsters' mechanics, what to
  avoid (never the boss: see the 2026-11-08 ruling below).
- A harmless monster gets `"tags": []`; the app shows « Rien de dangereux à signaler ».
- Monster names in parameters as written in the game (accents kept).
- Parameters in the indefinite form, whatever the monster's gender (owner, 2026-11-26): a badge is a label, so the
  same state reads the same on every monster. « Indéplaçable si déplacé », « si frappé », « le garder à distance »,
  never « déplacée », « elle » or « la garder »; in English « it », « itself ». When the monster acts on itself or
  around itself, « soi »: « Soigne · soi-même », « Retire · PA autour de soi », « soi et ses alliés ». When the player
  is the subject, or the monster is where the player stands from, « lui »: « rester loin de lui », « pas en ligne
  avec lui », « à 2 PO de lui ». The `detail` is a sentence about one monster and keeps its gender. `validate`
  refuses « elle », « la » as an object and a feminine participle after « si », « pas » or « ni ».

## Mechanic sheets (`data/summaries/mechanics.json`)

A mechanic too big for a badge or the strategy (a cycle of phases, a colour → element list, steps to make a boss
vulnerable, a per-season table) gets a sheet, keyed by an English id, and the rooms that have it list that id in
`"mechanics"`. The room header shows a chip (« ⓘ Cycle lunaire »); hovering it shows the sheet beside the panel.

- Form: `title`, `gist` (one sentence: what the mechanic is), `points` (1 to 12, one row each, at most 160
  characters, in the order the fight follows; a sheet of steps, marked `"steps": true`, may have 15, of up to 200 characters, owner,
  2026-12-20), `guide` (the guide's section, with its anchor), `status` (`draft` until
  the owner reviews it).
- A sheet of steps (a cycle, phases, thresholds, tiers, seasons) reads in one glance: one point per step, in its
  order, « Name : everything this step does » (what it gives on entering, what it passes on at death, its own
  trigger), with numbers and effects, no sentence around them (« Premier croissant : dommages subis x80 % »). The
  general rule (how one step leads to the next, what a death passes on) is said once, in the gist or one point
  before the steps. No point that only lists the steps' names, and a step's effects are never split across several
  points (owner, 2026-12-16, the Cycle lunaire against the guide's phase list).
- One sheet for one mechanic, shared by every room that has it (Torkélonia and Crocuzko share `gen-114-room`).
- A mechanic of one monster (most often the boss) goes on that monster, not the room: its entry lists the id in
  `"mechanics"` and the chip shows on its card. The room header keeps the sheets that concern every monster of the
  room (lunar cycle, seasonal reaction, dice). Hovering a chip previews its sheet (no link); a click or Enter
  pins it, with a link to its guide section, until a second click, a click elsewhere or Escape (owner,
  2026-11-18). The room header keeps its guide link.
- The room strategy never describes the boss fight (owner, 2026-11-17): a boss mechanic goes on the boss's card,
  and when it does not fit there (detail, badges), into a sheet on the boss.
- A monster detail that only repeats the sheet is shortened or dropped; its badges stay.
- A zone file can carry only `mechanics` (no `strategy`): the panel keeps its generated « Dangers » list. Its
  `monsters` copy the dungeon's entries so the monsters keep their badges.
- English for the title, gist and points goes into `en.json` in the same change (`validate` checks it).

## Rulings from reviews

- 2026-11-07 (batch 1 review):
  - No kill-order tags (« Tuer en premier / en dernier / ignorer »): subjective. The room summary may still say what
    the guide recommends.
  - New tags: `invisible`, `erodes`, `reduce_range`, `redirects`, `swaps_on_hit`. Up to 5 tags per monster.
  - Room-level tags (`roomTags`) for what applies to the whole room (waves, « Détection des Protecteurs »).
  - Summons are described on the monster that summons them (replaced on 2026-11-29: they now have their own card,
    see below). The Kralamoure's 900 % resistances count as `invulnerable`.
  - Guild expeditions are added (as their own entries), not ignored.
  - A monster whose spells all hit at melee range, without moving, summoning, healing, hindering or glyphs, is
    harmless (`"harmless": true`, no question to the user).
  - Read who an effect hits and where (`target`, `zone` on each effect): range 0 + an area = « autour de lui »; a
    heal on the caster only is « lui-même », on his allies « lui et ses alliés »; a bonus given to allies is
    `buffs_allies`; any characteristic removed from enemies (Force, Puissance…) is `removes`; « Dommages Renvoyés »
    is `reflect`; shortening enemies' effects or removing their buffs is `dispels_you` (« Désenvoûte »).
    (User, Château Ensablé: Mob l'Éponge, Pichon Kloune, Pichon Vert.)
  - Every monster's spells are checked, including those the user or the guide called harmless: when the spells show
    a removal, a heal, a move, a summon, a glyph or a ranged hit, badges are proposed and the user confirms.
  - A monster the guide does not discuss gets badges proposed from its spells (`tools/derive.py`, each
    tag `"source": "spells"`); the user validates them.

- The boss is the monster the game data marks as boss, even when the guide calls another monster « le vrai boss »
  (Donjon des Squelettes: the boss is the Chafer Rōnin; the Chafer Draugr is « la menace n°1 », user 2026-11-07).
  Never write « boss » in a parameter for a monster that is not the boss.

- 2026-11-07 (batch 1 validated as a whole by the user):
  - `strategy` gives no order of targets either (« d'abord », « puis », « en dernier », « ignorer »): it says what
    to avoid, how the mechanics work and how the fight is won. A step that triggers a mechanic is fine (« Belladone
    descend quand tous les monstres sont morts »), and so is a timing rule (« pas jusqu'à 6 tant que des monstres
    vivent », Hell Mina).
  - No `lock` tag to stop a monster summoning (« le bloquer pour qu'il n'invoque plus »): rarely used as a strategy.
  - Guild expeditions are the 20 zones « Expédition - <donjon> » (not the negative dungeon ids, which are the Cratère
    Minus versions, Cire Momore and Gargandyas). Their monsters are separate entries with their own spells.
    They are written in `data/summaries/zones/<slug>.json` (same form plus "zone") from the guide's « Expédition de
    guilde » section only; guides without that section give spell badges only.
- 2026-11-07 (batch 2 questions): when the guide and the game data disagree on what a spell does (range, area,
  push or pull, a spell the guide lists but the game data does not have), trust the game data: it is the game data. A
  « Tue la cible » effect is `one_shot`. Effects that hit « les alliés » of a monster mean the monster's allies.
- 2026-11-07 (expedition review): for bosses, follow the guide's description of their spells even when the game data
  lacks an effect (Maître Corbac's Carapace d'Ailes: he stops playing for 2 turns and reflects damage). Exceptions the
  user confirmed: the Bworkette does not teleport. For other monsters, the game data still wins.
- 2026-12-18 (owner): waves of monsters are not a phase. A wave room says its rhythm with `waves` « Vagues · tous les 5
  tours », never `phase` « Change de phase · nouvelle vague… »; `tools.summaries validate` refuses a `phase` that
  speaks of a wave.
- 2026-11-08: no badge for what every wave room does (« invulnérable au 1er tour d'une nouvelle vague »): it is
  implicit. States that hinder a player (Pesanteur, Insoignable, Affaibli, Pacifiste…) get `inflicts`.

- 2026-11-08 (summary pass): every summary was checked against its guide's « Stratégie globale » (the actual plan)
  and « Principe du combat »; expeditions against their « Expédition de guilde » section. Write the strategy from
  « Stratégie globale » first.

- 2026-11-08 (owner): the room `strategy` describes only the dungeon's and its monsters' mechanics (a zone effect,
  summons, waves, what the monsters do and how to handle them). Never the boss: the boss has his own card, so his
  mechanics (how to remove his invulnerability, his phases, when to finish him) go in his badges and `detail`.
  Example: Tertre du long sommeil, the strategy explains the Malterego of the monsters; Hell Mina's Rage and « pas à 6
  avant la mort des monstres » are in her detail. A dungeon whose only mechanic is its boss may have a short or
  empty strategy.
- 2026-11-08 (owner, follow-up): the `strategy` is the dungeon's summary, not one room's: mechanics of the dungeon or
  its monsters that hold in any room. The boss card holds the boss fight (the last room): the boss's mechanics, the
  summons that drive it (Coquilles, Totems, Grokillages), and with several bosses each card explains its own
  mechanic, even when they share it. Empty strategies are fine (the guide link is still shown). No player spell names (« se désenvoûter », not « Jouvence, Lait de Bambou »); the monsters' spell names are fine.
- 2026-11-08 (owner): Huzounet (huzounet.fr/monsters/<id>, « Stratégie ») is a second source for boss mechanics the guide
  lacks; the owner confirms each addition. When it contradicts the game data, the game data wins (Damadrya, Shin Larve).
- 2026-11-08 (owner): no « Taper (élément) » badge and no « faible / résiste en … » advice: the resistances row
  already shows it. Mechanics tied to an element (a glyph, a state, a totem) stay.
- 2026-11-09 (owner, Bouss Baybe): a spell that kills a player's summon and puts an enemy in its place gets the tip
  `no_summon` (« Ne pas invoquer · il les change en ennemis »). Derived from a confirmed list of spells
  (`TURNS_SUMMONS` in `tools/derive.py`): the same game effect also covers a monster turning its own allies or killing
  anyone in melee, which the data does not tell apart.
- 2026-11-09 (owner): wanted-poster monsters get written badges from their « On recherche » guide, in
  `data/summaries/wanted.json` (an entry per monster, with its `guide` link shown on its card); a written entry
  replaces the badges derived from its spells. Example: Naganita puts Pacifiste on characters more than 2 cells away
  at the start of her turn (`inflicts` « Pacifiste à plus de 2 PO »).
- 2026-11-09 (owner, wanted-poster review): new badges `ranged_resist` « Résiste à distance » with the real
  percentage (« 75 % »; a near-total reduction stays `invulnerable` « à distance »), `dodges_melee` « Esquive au
  CaC », `weapon_immune` « Immunisé aux armes » and the tip `no_ap_mp_removal` « Ne pas lui retirer PA/PM ».
  `invulnerable` still covers a near-total damage reduction (Culbutœuf at melee). A kill order is written when it IS
  the mechanic, and then explained (Nenufor: the first Nufor spreads into twelve and repeats his spell).
- 2026-11-09 (owner): « Soin sur l'attaquant » aimed at the players is a debuff on a character: whoever hits
  that character heals (the guides: Harpirate, Toxoliath, Kabahal, Buboxor, Culbutœuf). Badge `heals` « ceux qui frappent
  sa cible », derived from the spells too. Capitaine Ekarlatte's Tourbilaule is the other way round in game (hitting
  him heals you: tip `hit_to_heal`); the data does not tell them apart, so an exception is written by hand.
- 2026-11-09 (owner): written badges are checked against the spells (`python -m tools.summaries check`); each
  difference is fixed or reviewed with its reason (`accept`, into `checked.json`). After a game update, run
  `changes` and `check` again.
- 2026-11-17 (owner, after a review of every summary for sense):
  - A text says what happens and why: an instruction carries its reason (« … : sinon il te one-shot »), and a
    pronoun (« il », « lui », « son ») always has one clear owner, or the name is written again.
  - A badge reads as one sentence with its label. `invulnerable` says how to lift it (« Invulnérable · sauf s'il
    n'utilise aucun PM », « tant que … »), never a phrase that reads as the cause. `revives`: « avec 25 % de leurs
    PV », never « de ses PV ». An effect on the player says so (« te téléporte », « sa cible subit … »).
  - The same state twice (`inflicts` « Met en état · X » and `state` « État · X »): keep `inflicts`, its param
    carries the precision.
  - As many badges per monster as it needs.
  - A mechanic sheet can open by click too (for players with the hover preview off).
  - The player is « tu », as in the interface (owner, 2026-11-18): « tu perds », « tes personnages »; instructions
    stay in the infinitive (« rester à distance »).
  - No kill order anywhere, sheets included: it depends on the player's strategy and challenge.
  - States players know (Lourd, Pesanteur...) are named, not explained.
  - A game state is called « état » with its exact name in the game (owner, 2026-11-29): « l'état Rage Feu », « un état
    Rage d'un élément au hasard », never « une Rage » (it reads as a charge or a level, and Hell Mina also has her own
    « Rage d'Hell Mina I, II… ») nor « un effet Rage » (an effect is any line of a spell).
  - Never a class or a class spell (owner, 2026-11-25): no effect belongs to one class, and any team must be able to
    follow the text. Say the effect instead: « un sort qui pousse », « qui attire », « qui téléporte », « qui porte »,
    « met en Pesanteur », « rend insoignable »… (examples, not a closed list).
- 2026-11-08 (owner): every summary text has its English in `data/summaries/en.json` (`text`: the whole French
  text → English; `token`: the pieces of the badge parameters derived from spells). `validate` fails on a text with
  no English: a new or changed summary gets its English in the same change. Game names (monsters, dungeons, zones,
  spells, states, characteristics) are the **official Ankama English** from the game client (`data/snapshot/en`, the game's own
  English texts), never guessed: with no official English, keep the French name.

- 2026-11-29 (owner, summaries written from the game data alone, without a guide):
  - The `detail` describes what the data shows; it gives no instruction. « Se déplacer » on the Korriandre was the
    writer's own deduction, repeated what the badges said, and the sheet did not even tell whose turn the glyph
    fires on.
  - A **Conseil** badge only when the data leaves no doubt about the action (a spell that only works in melee for
    `no_melee_end`). Without a guide, « when the guide recommends it » cannot be met: a tip would be a guess.
  - Advice the writer deduces goes to the owner as a question, never into the summary.
  - A summon is named on its summoner (`summons · Larves`), not described there: it is described on its own card.
    When it is part of the mechanic, the summoner's card mentions it (the Korriandre's Sporakne: he stays
    invulnerable until it dies on a glyph; the Wa Wabbit's Cawotte Woyale and its glyph). The summoner (the boss)
    always carries the room's mechanic, in its badges and `detail` (owner, 2026-11-29), as the 2026-11-08 ruling
    says. This replaces « summons are described on the monster that summons them »
    (2026-11-07), written when summons had no card of their own.

- 2026-11-30 (owner, review of 18 summaries written from the game data alone):
  - The game's words: « retire l'état Invulnérable », never « lève »; a summon that never moves nor acts (0 PA,
    0 PM) is « statique », not « fixe ».
  - A summon is said without the spell that makes it: « il invoque un Sporakne », not « Paixe invoque un Sporakne ».
  - No double negative. A state whose name says what it prevents (the Founoroshi's « épargne ennemis ») is said by
    what happens without it: « si tous les Feux de Bengale sont allumés à la fin de son tour, il tue toute l'équipe ».
  - Pesanteur stops nearly every teleport: never write it. Say it only when a teleport works under Pesanteur.
  - A spell cast only with a state, or only without it, says so first: « invulnérable, il peut lancer Jaquemart »,
    « il n'invoque le Sporakne que tant qu'il est invulnérable ». « Il lance » is never written for a spell he only
    may cast.
  - A turn trigger says whose turn: an effect put on the players fires at the start or end of each player's turn
    (the Korriandre's glyphs appear under each player as his turn starts; the Dragon Cochon's poison hits at the end
    of the player's turn).
  - The condition goes in the trigger: « quand le Yokaï Givrefoux est déplacé dans la diagonale du Tengu, celui-ci
    prend l'état Floutage », not « … s'il est sur une de ses diagonales ».
  - A téléfrag is two entities swapping places when one is teleported onto the other's cell. Say between whom it
    counts (the Comte Harebourg: only a téléfrag between him and another entity).
  - Confusions add up: a Confusion gained on a hit turns the one the player already has (90° + 90° undoes a 180°).
  - What holds for every monster of a dungeon or a zone (the Dojo du Vent's Souffle du Wukin and Souffle du Wukang,
    the Atelier du Tanukouï San's Jardin Zen, also met in Aerdala and Terrdala) is the dungeon's or the zone's
    mechanic: its `strategy` or a room sheet, never the boss's card. The boss carries his own fight (the 2026-11-29
    ruling), not what every monster of the place does (owner, 2026-11-30).
  - « Dans 1 tour » means from the next turn; « (1 tour) » means now, for one turn.
  - Short sentences: the owner found the Founoroshi's « far too wordy ». One fact per sentence, no restating.
  - Say what a state means when its name does not: « s'il n'y a pas de Coquille en vie », not « sans l'état Coquille
    en vie »; a state given by another monster is « donné par », not « venu de ».
  - A name the developers gave themselves is never written, neither a state (« Etat 0 stack », « Etat Y », any
    « stack ») nor a spell (« SO Gr Kill »): a marker does nothing by itself, it links a cause to a consequence, so
    say who does what, when, and what follows (« si un Crocoburio est au corps à corps du Dofus Ébène, le
    Grougalorasalar meurt »). When the sheet does not show the cause, the claim stays off the card.
  - A `state` badge names a state only when a player can know what it does: a state players know (Lourd, Pesanteur),
    or one whose rule is on the sheet or in the card's own detail or mechanic sheet. A bare name with no rule
    (« Immunité » on a monster its own passive damages) is not shown.
  - « Déplacé » is always a forced movement: pushed, pulled, carried, teleported, swapped. Walking is never « déplacé »:
    a « si déplacé » trigger does not fire when the player walks.
  - Losing a state is said from the state: « l'état Invulnérable est retiré », not « il retire l'état
    Invulnérable » (read as the monster acting).
  - Something done on the monster's first turn is « au début du combat » (Draegnerys's first Dragoeufs).
  - States that alternate from the first turn are said by turn parity: the Comte Harebourg's Alternance on odd turns,
    Mi-temps on even turns (he starts the fight in Alternance).
  - A counter goes up one step: « la Rage d'Hell Mina gagne un cumul (I, II… V) », said as a count, not « elle monte
    d'un état ». The word is « cumul », never « cran » (owner, 2026-11-30, for every card); « stack » in English.
  - A summon with 0 PM is not « immobile » when a spell gives it PM: the Kimbo's Disciple moves once the Kimbo has
    been hit (it gains 1 PM). Read what its spells give before saying it never moves.
  - A change of behaviour (its AI, the game's word « fuyard ») is said when the owner or a guide gives it: the data
    does not hold it (the Disciple du Kimbo flees once the glyph is laid).
  - « Partage les dommages » between several monsters is a pool: damage to any of them is shared with the others,
    both ways (the Shihan and the Hanshi).
  - No strength words on damage, heals or boosts (« fort », « faible », « un peu », « gros ») until there is a
    reference to measure them against, in parameters and details (owner, 2026-11-30: a to-do). The `big_damage`
    badge is not used for now (owner, 2026-11-30: « on retire pour le moment »).
  - When the owner is unsure of a fact, the game data compared with the guide decides, and the guide wins over his
    memory (owner, 2026-11-30, the Tanukouï San's heal before each threshold).
  - A mechanic the data does not settle is written as read and marked to be checked again (private to-do,
    « À revérifier »): the Pichon Kloune's Klounerie, a reflect in an area around it (2 PO), where a reflect usually
    goes back to the attacker only.
  - A Songes-only mechanic opens with « Uniquement en Songes : » (the zone gives it, the player is told so).
- 2026-11-30 (owner, review of 30 bosses written from the game data alone, evening):
  - « Joueur » only when summons are left out. A line that takes summons too says « un personnage ou
    une invocation » (« un allié » there was dropped on 2026-12-01, below): an invocation killed by the Meulou's Étripage becomes a Mulou too.
  - « Tous ses alliés » takes the monster in: the Meulou's Fureur gives him the Puissance when he is hit.
  - A Songes-only state stays in the summary, said « Uniquement en Songes : … », so the player knows (the Roi Nidas).
  - No bare numbers a player cannot use (« Kitos coûte 15 PA, plus que ses 10 PA »). A deduction that explains a
    threat is kept and said as one: the Craqueleur Légendaire starts at 8 PA, gains 1 PA a turn and casts Pierre
    Étourdissante at 12.
  - A reduction of the damage the monster or its allies take is said (the Craqueleur's Peau de Granite and Peau de
    Topaze).
  - A state the app already shows with its own state badge (Lourd) gets no badge of its own (the Kolosso).
  - Advice deduced from the game data (when to hit it, what to kill first, where to stand) may be written, each one
    listed apart as a deduction. Compared with the guide, a deduction it confirms is « validé »; one it does not
    confirm stays « à vérifier », shown to the player as not sure (owner, 2026-11-30, replacing the 2026-11-29 rule
    that kept deduced advice out of the summary).
- 2026-11-30 (owner, night): summaries do not depend on the guide. The rulings above that say « when the guide says »,
  « write the strategy from « Stratégie globale » first » or « follow the guide's description » date from summaries
  written from the guide; for a summary written from the game data, the data decides and the guide only validates.
  The game data holds no AI: a fleeing AI is taken from the guide when it states it for that monster, or from the
  owner or a player who saw it, and written without its source; when nobody says it, nothing is written. The app already shows each spell's range, area and cost: a card does not repeat them, it says what they mean
  for the fight when that matters.
- 2026-11-30 (owner, review of the second 10-dungeon run):
  - The game's own description of a spell is game data: it wins over the guide (« la description du jeu fait toujours
    foi par rapport au guide »); the guide wins over memory.
  - A reflect goes back to whoever hits, unless the data draws its area around the monster.
  - Values that change by step are all given, one per step: « Dans les états Corruption 1 à 4 : soins reçus x85, x70,
    x55, x40 % », not « x85 à x40 % ».
  - When the data and the guide disagree and nobody can tell, the card keeps the data and marks it as not sure (« ? »).
- 2026-12-01 (owner, review of the 20 generated dungeons): a card names the sides, it never leaves « allié » or
  « ennemi » for the player to place. A player reads « un allié » as one of his own: the Blops' « Désenvoûter l'allié
  sous Blotection » (the Blop's ally, a monster) read as a teammate, the Bwork Archer's « à sa cible, alliée ou
  ennemie » as boosting a player, Nelween's interception as the monsters shielding each other.
  - The monsters' side: « un autre monstre », « un monstre », « lui et les autres monstres ». The players' side: « tes
    personnages », « un personnage », « un personnage ou une invocation » when summons count too.
  - « ses alliés » / « ses ennemis » / « soi et ses alliés », with the monster as the owner, stay (the badge forms
    above). Never « un allié », « l'allié », « les alliés », « aux alliés », « allié(e) ou ennemi(e) ».
  - A boost the monster casts on one target of either side (the data's « a,A ») goes to a monster: « lui ou un autre
    monstre ». An interception the player hit lays on the monsters around him makes him take their damage: a debuff.
  - The gate refuses a card with a bare « allié » or « ennemi » (`private.tools.gen_assemble`).
  - What a sheet line states is a fact, not a deduction to check: « désenvoûtable » (the game's own flag: a boost
    so marked goes with a dispel, and dispelling it is the answer), « se cumule sans limite » (several casts, from one
    monster or several, add up). The Corailleur Magistral's dispel and the Palmifleurs' Décapsulation came back
    « à vérifier » for the guide's silence; the owner confirmed both from the data.
  - No word for how hurt a monster is that the game does not give: « une fois très entamé » is out; say the threshold
    the data gives (« sous 50 % de ses PV ») or nothing (the Coffre des Forgerons' Tchaiste, already settled: it hits
    very hard, not a one-shot).
  - A zone is given with its size: « en croix de 1 case autour de lui », not « en croix » (the Buffalourd's Plaquage).
- 2026-12-01 (owner, after the third batch): when the sources disagree, the spell's own description wins, then the
  guide, then our reading of the data (« description du sort > guide > data »). The data's values are right; what goes
  wrong is how a line is read (who is hit, which side, under what condition). One exception: on who gets what, a line
  whose target is unambiguous (a monster named, the monster itself) wins over a description nothing else supports, as
  Klime's glyph showed. A description of a few words, or one that only names a monster, says nothing. These
  disagreements are settled without the owner; only what no source settles goes to the owner.
- 2026-12-09 (owner, the Kwaks of the Montagne des Craqueleurs): a monster's card is also shown outside its dungeon
  (an open zone, a Songe), where the app leaves out every badge and sentence that names a monster of the dungeon not
  in the room (`app/src/outsideDungeon.ts`), and only the clause when it is named in passing (« , X compris »,
  « , sauf (à) X »). For that to work, a card writes it so:
  - Another monster is named by its full game name: « la Gelée Royale Bleuet », « la Larve de Koutoulou », « le Tengu
    Givrefoux », never « une Gelée Royale », « la Larve », « le Tengu ».
  - What the monster does and what another monster does with it go in two sentences: « Enlacement met en état
    Pacifiste. La Poussette Mortelle du Diondin ne tue qu'en état Pacifiste. », not one joined by « ce qu'exige »
    (the whole sentence would go, the monster's own spell with it).
  - A card written for a zone (`monsters-written.json`) says nothing of a monster that does not live there: the
    Abraknyde Chétif's poison under Motivation Sylvestre, which only an Abrakne gives, is not written in the Forêt
    d'Amakna.
- 2026-12-20 (owner, Vortex): an effect whose value depends on a state, an hour, a phase or a counter says at which
  moment it is read, when that moment and the effect are apart: « avec le bonus de l'Heure de sa mort », never « de
  l'Heure en cours » in a sentence about the revival a turn later. Who gets it and when goes with it (Vortex gets the
  bonus at the death, the monster when it comes back), and whether repeats add up (« ses bonus se cumulent d'Heure
  en Heure »). When the sheet's lines give two moments for one effect, the game's state descriptions decide.
- 2026-12-20 (owner, Vortex's « l'Action »): a card may name a state, a spell, a sub-spell or a passive the fight
  shows (« Brûlis », « Action ! »), never a silent state, a developers' word or a word of the game's description made
  a name. A name that is not a state or spell of the monster's own list is explained the first time a card uses it
  (« Action ! (son passif, dès son 26e tour) : … »), never left as a bare phase (« jusqu'à l'Action »). Names are
  written as the game writes them (Zœuf, Tyrannisé, Lourd). `python -m tools.summaries words` checks every card
  against the game's names (`data/snapshot/names.json`, from the client) and `data/summaries/words.json` (the other
  allowed words, each with why).
- 2026-12-22 (owner, Clef en glaise): « ajoute des dommages » only when the hit they are added to is named in the
  same sentence (« chaque coup que subit sa cible lui ajoute… »); otherwise the spell « inflige » them (« Clef en
  glaise inflige des dommages Eau égaux à 40 % des PV qui manquent au monstre »). Damage computed from life says
  whose life it is, the caster's or the target's, never a bare « ses PV » when either could be meant; when it is the
  monster's own, say what it means for the player (« plus il est blessé, plus il frappe fort »).
- 2026-12-22 (owner, the Klime): a state taken away for a duration comes back by itself: « l'état Invulnérable lui
  est retiré 1 tour », never « …1 tour, puis revient ». « puis revient » only when the return is not given by a
  duration (a monster that leaves and comes back, « puis revient tous les 4 tours »).
  The same holds for any thing turned off for a duration (a glyph « éteint pour 8 tours »), and for a separate
  sentence that only says it returns at the end of that duration (« Au bout des 3 tours, l'état Invulnérable
  revient. », « Le glyphe revient au bout de 8 tours. »): it goes.
- 2026-12-22 (owner, the Virustine: « dommage de poussée est plus juste que pousser contre. Un obstacle ici ? Les
  mots sont importants »): what a push-damage effect needs is said in the game's words, « dommages de poussée »
  (« Quand il subit des dommages de poussée, il perd 1 PM »), never « le pousser contre un obstacle ». An entity is an
  obstacle too, so the phrase reads as a wall and keeps one of the two ways a plain « Si dommages de poussée subis »
  fires (pushed into something, or something pushed into him; owner, C9). Only a trigger the game narrows says which
  (the Klime: « pousser une autre entité contre lui »).
