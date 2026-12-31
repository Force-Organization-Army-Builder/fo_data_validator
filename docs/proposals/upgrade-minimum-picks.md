# Proposal: enforce upgrade `min`, retire upgrade and option `max`

Status: **draft, nothing implemented**. Written against validator 2.18.1, the Force Org app at 1.16.1 and the hh3 community data as of 2026-12-18.

An upgrade may set `min` and `max`, and an option may set `max`. The checker accepts all three and the app reads none of them, so a rule written with them does nothing. This proposal gives `min` a meaning: a unit with too few picks makes the list invalid. It retires the two `max` fields, which other fields cover: a checker warning in 2.19.0, removal in 3.0.0.

## Summary

| # | Question | Decision or recommendation |
|---|---|---|
| 1 | Upgrade `min` | Keep. The app enforces it as a list issue that makes the list invalid; it never picks for the player (decided) |
| 2 | Upgrade `max` | Deprecated in 2.19.0, removed in 3.0.0 (decided) |
| 3 | Option `max` | Deprecated in 2.19.0, removed in 3.0.0 (decided) |
| 4 | A cap from an expression | Not now: no rule needs one. If one does, `perModel.max` takes an expression (decided) |
| 5 | What `min` counts | Non-default picks, so a pick of the `default` doesn't count (recommended, see [Does the default count?](#does-the-default-count)) |
| 6 | When `min` doesn't apply | The upgrade's `when` is false, another pick replaces it, or no model can take it (recommended) |

---

## Why keep `min`

"This model must have one of the following" can't be written today when the rules name no starting item:

- **`default`** picks for the player. It is right when the rules name a starting item, and wrong when they don't: the player gets a weapon they never chose and isn't told.
- **`restrictions.required`** only blocks an upgrade until the unit holds some other gear. It can't make the player pick anything, although the authoring guide suggests it for this.
- **`when`** on an upgrade or option is only reported for something already picked, so it can't report a missing pick. On the unit, `unit.picks(…) >= 1` would stop the unit being added, because a unit in the picker has no picks yet.
- **A list rule** works, but every option needs a trait effect that marks the unit, the rule must count marked units against unmarked ones, and the issue names the group rather than the unit.

**In the hh3 data:**

- Six units have a compulsory choice with no default, and nothing reports it when it is missing: Armistos, Heavy Support Squad, Tactical Support Squad, Veteran Heavy Support Squad, Mastodon and Thanatar Siege Maniple.
- Three sub-faction list rules use the marker-trait workaround: Phoenix Warden, Paladin of the Hekatonystika and Castellan.

## What `min` means

```json
"option-1": {
    "id": "option-1",
    "name": "Main weapon",
    "min": 1,
    "perModel": { "type": "single" },
    "options": { "heavy-weapons": { "id": "heavy-weapons", "target": "heavy-weapons" } }
}
```

**The least number of non-default picks the upgrade must hold.** With fewer, the unit gets a list issue and the list is invalid. Nothing is picked automatically, so a newly added unit shows the issue until the player chooses.

`min` is a whole number of 0 or more, or an expression in the upgrade's scopes, rounded down. Left out, it is 0.

### Does the default count?

No. `limitBy`, `replaces` and `unit.picks(…)` already ignore the default, because it is the gear the unit starts with. `min` follows them.

**Example.** "This model must exchange its bolter for a greatsword or a heavy bolter", written with the bolter as the default:

```json
"main-weapon": {
    "id": "main-weapon",
    "name": "Main weapon",
    "default": "bolter",
    "min": 1,
    "perModel": { "type": "single" },
    "options": {
        "bolter":       { "id": "bolter",       "name": "Bolter",       "cost": { "points": 0 }, "weaponRefs": ["bolter"] },
        "greatsword":   { "id": "greatsword",   "name": "Greatsword",   "cost": { "points": 0 }, "weaponRefs": ["greatsword"] },
        "heavy-bolter": { "id": "heavy-bolter", "name": "Heavy bolter", "cost": { "points": 0 }, "weaponRefs": ["heavy-bolter"] }
    }
}
```

| The model has | Default doesn't count (proposed) | Default counts |
|---|---|---|
| Bolter (just added) | Invalid: it hasn't exchanged its bolter | Valid, although the rule is broken |
| Greatsword | Valid | Valid |
| Heavy bolter | Valid | Valid |

If the default counted, `min: 1` here could never report anything, because a `single` upgrade with a default always holds something.

**So an author chooses by what the rule says:**

| Rule | Write |
|---|---|
| "Must have one of these", no starting item (Armistos) | `min: 1`, no `default` |
| "Must have one of these", and one is a legal starting choice (a Titan's crew, which starts as Minoris) | `default`, no `min` |
| "Must exchange its X" | `default: X` and `min: 1`; or no `default`, options that swap X, and `min: 1` |

The mistake to avoid is `min: 1` on the second kind: a Titan that keeps Minoris would be reported although Minoris is allowed.

### How picks are counted

| `perModel.type` | Counted | Example |
|---|---|---|
| `single` | each option held | `min: 1` = "must choose one" |
| `single` with `multiSelect` | each option ticked | `perModel.max: 2`, `min: 2` = "choose two different" |
| `multiple` | amounts | `perModel.max: 2`, `min: 2` = "choose exactly two, repeats allowed" |
| `every` | each option held, **not** its amount | `min: 1` = "every model must have one, all the same" |
| `some`, `one-in-x` | amounts | `min: 2` = "at least two models must take one" |

`every` is counted differently because its amount is the number of models: counting amounts, one choice for ten models would meet `min: 10`.

### When it doesn't apply

- **The upgrade's `when` is false.** "A Phoenix Warden must…" is an upgrade with `when: unit.is(trait:phoenix-warden)` and `min: 1`: other units aren't asked for a pick.
- **Another pick replaces the upgrade** (`replaces`).
- **No model can take it**, such as an optional model left out. More generally, `min` is lowered to the upgrade's own `perModel` cap at the unit's current size, so "at least two" on a `one-in-x` upgrade asks for one while the unit has room for one.

**It still applies when gear is in the way:** `restrictions`, `limitBy`, missing swap gear, an option's `when` or a gear lock. Example: a Paladin must exchange its bolter for a greatsword, but the player already exchanged the bolter for something else. The upgrade is now blocked, and the unit does break the rule, so it must be reported. An author who wants the rule dropped in such a case says so in `when`.

### Shared lists, copies and mirrors

- **References.** `min` belongs to the unit's upgrade. A shared list's own `min` isn't read through a reference, like its `perModel`.
- **`addUpgrade` copies** keep the faction upgrade's `min`, as they keep its `perModel` and `when`.
- **`addOptions`** changes what is offered, not `min`.
- **Mirrors.** A mirror's picks follow its source's, so `min` goes on the source. On the mirror it isn't read, and the checker warns.

### Evaluation errors

As the expression spec (§11) says: a `min` that can't be worked out counts as unmet and is shown as a data error.

## Retiring `max`

| Instead of | Write |
|---|---|
| Upgrade `max: 2` | `perModel: { "type": "multiple", "max": 2 }`, or `"type": "single", "max": 2` with `multiSelect` for two different options |
| Upgrade `max: "floor(unit.models() / 5)"` | `perModel: { "type": "one-in-x", "everyX": 5 }` |
| Upgrade `max` that follows gear | `limitBy` |
| Upgrade `max` that follows the list | `when` with `unit.picks(upgrade:<id>) <= …`: reported, not prevented |
| Option `max: 1`, each item once | `perModel: { "type": "single" }` with `multiSelect`: an option can only be ticked once |
| Option `max: 3`, one repeatable item | its own upgrade, `perModel: { "type": "multiple", "max": 3 }` |
| Option `max` on one item of a repeatable list | `when` with `max(1, option.picks()) <= N`: reported, not prevented |

**What is given up:** a cap that the builder prevents, rather than reports, when it depends on the list or covers one item of a repeatable list. The hh3 data doesn't use either field for this.

`perModel.max`, a composition block's `max`, unit `limit.max` and the `max` of groups, slots and list rules are **not** affected.

## Validation

**2.19.0** (warnings only, so data that passes still passes, and `fo-validate` still exits 0):

| Check | Level |
|---|---|
| Upgrade `max` set | warning: `the app never reads max on an upgrade, and validator 3.0.0 removes it; use perModel.max, a 'one-in-x' type or limitBy` |
| Option `max` set | warning: `the app never reads max on an option, and validator 3.0.0 removes it; give the option its own upgrade with perModel.max, or use a when` |
| `min` on a mirror | warning: put it on the source |
| A fixed `min` above a fixed cap: more than 1 on a plain `single`, more than `perModel.max` (default 1) on `multiple`, or more than `perModel.max` on a multi-select `single` | warning: it can never be met |
| A fixed `min` above the number of non-default options, where each counts once (`single`, `every`) | warning: it can never be met |
| `min: 0` | warning: 0 is the default; leave it out |

`max` on faction upgrades, sub-faction overrides and `addOptions` options gets the same warnings. A `min` above a fixed `max` stays an error until `max` goes.

**3.0.0:**

- Upgrade `max` and option `max` leave the schema. Objects are strict, so data that sets one is refused.
- The usual message, `unknown property 'max' (misspelt, or a field from a newer validator release)`, would mislead here. The shape check should say the field was removed in 3.0.0 and name the replacement.
- The "can never be met" and mirror warnings may become errors, since this is a major release.

## Changes in this repository

**2.19.0 (minor):**

- `src/game_data/schema.ts`: a `.describe()` on `min` (what it counts, that the default doesn't) and on both `max` fields (deprecated); regenerate `schema/`.
- `src/game_data/validate.ts`: the warnings above, with tests.
- An exported helper that counts an upgrade's picks towards `min`, so the app and any other reader agree, as `countPicks` does for `picks`.
- **Authoring guide:** replace the "app does not enforce them" bullet and the "pick two" pitfall; drop `restrictions.required` as a way to require a pick; correct the mirror section, which says `min` / `max` "apply as on any upgrade"; add the table of what to write for each rule.
- **Data schema spec §6 and expression spec §3, §8.2, §11:** `min` enforced as above, the `max` fields deprecated.
- **`examples/full`:** change the squad's `heavy-weapons`, and set `min` on one upgrade.
- README ("Data that uses an upgrade's `min` needs…") and CHANGELOG.

**The example's `heavy-weapons`** sets four limits that disagree: `max: "floor(unit.models() / 5)"`, `perModel.max: 2` (not read for `some`), `limitBy` of 0.2 per rifle, and `max: 1` on its only option. Only `limitBy` acts. Its `perModel` and `limitBy` become the following, and `min` and both `max` fields go:

```json
"perModel": { "type": "one-in-x", "everyX": 5 },
"limitBy": [{ "kind": "weapon", "id": "rifle", "count": 1, "profiles": { "noneOf": ["Sergeant"] } }]
```

That is one cannon for every five models, the Sergeant included in the count, and never more than the troopers' rifles.

**3.0.0 (major):** remove the fields and their checks, regenerate `schema/` (new `@3` URLs), and note the move to `@v3`, `#v3.0.0` and `@3` in the CHANGELOG.

## App impact

**With 2.19.0:**

- **A new issue** beside the other pick issues, as an error: `Tactical Support Squad, Main weapon: choose at least 1 (currently 0)`. It needs the list's expression context, as `when` does.
- **The unit card** shows the minimum on the upgrade before the player leaves the unit.
- **Hidden upgrades.** The app hides an added upgrade (`grantedBy`) that is blocked and has no picks. It must show one whose `min` is unmet, or the issue would point at something the player can't see.
- **Data Editor:** label the field "Min picks (not counting the default)", and remove both `max` fields.
- **Saved lists** may gain an error once their data sets `min`. Nothing in them is changed.

**With 3.0.0:** the app refuses a whole source with a shape error, and a saved copy that fails the check is fetched again. The app must therefore not move to 3.0.0 until the sources it offers are clean. Records and drafts kept by the Data Editor need checking for the two fields too.

## Data to change

**hh3:**

- `contemptor-dreadnought` / `havoc-launcher`: remove `min: 0` and `max: 1`. The upgrade has one option and is already capped at 1.
- Add `min: 1` to `option-1` of the six units above. On the three squads this goes on the source; their sergeants' upgrades are mirrors.
- The Mastodon also takes `min: 1`, not 2: each option is already a pair of weapons.
- Optional: replace the three marker-trait list rules with `min: 1` on their upgrades, which already have a `when` for the trait. Do this only once the app enforces `min`, and set `minValidatorVersion` to `2.19.0`.

**App example sources:**

- Gaslands' armour plating (`max: 3` in a list where each option can be ticked once) becomes its own `multiple` upgrade.
- Turnip28's `min: 1` on two `every` upgrades starts working as it is.

## Order of work

1. Validator 2.19.0.
2. An app release on 2.19.0 that enforces `min` and drops the `max` fields from the Data Editor.
3. hh3 and the app's example sources: remove `max`, add `min`.
4. Validator 3.0.0, once no known source sets the removed fields.
5. An app release on 3.0.0.

## What was checked

- **Run:** a copy of hh3 with `min: 1` added to the six units and the `havoc-launcher` fields removed passes the checker, both as it is today and with the two `max` fields taken out of the schema. The unchanged data fails without the fields. The app's list code raised no issue for the missing weapon on any of the six units.
- **Run:** the example's new `heavy-weapons` passes the checker, and in the app allows 2, 3 and 4 cannons at 10, 15 and 20 models, cut back to 2 when the squad shrinks to 10.
- **Not run:** the enforcement of `min`, which doesn't exist yet.

## Open questions

1. **Should 3.0.0 raise `SCHEMA_VERSION` to 2?** Recommended: no. Its rule says it goes up when a change breaks older data, which this does. But 2.0.0 also rejected older data and left it at 1, and a source without the two fields reads the same under both. Raising it would make every author change a manifest for nothing.
2. **Should anything else go into 3.0.0?** A major release costs every author an update of tags and URLs, so other planned removals are best made at the same time.

## Related, not part of this proposal

A fractional `limitBy` gives fractional picks in the app: with the example's 0.2 per rifle, three cannons became 1.8 when the squad shrank from 20 models to 10. The app should round the limit down. The hh3 data only uses whole counts.
