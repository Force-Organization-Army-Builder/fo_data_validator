# Proposal: effects that change the special rules of a unit's weapons

Status: **Option A implemented in validator 2.17.0** (see `CHANGELOG.md`, the authoring guide's effects section and the data schema spec §5.4), with the recommendations on open questions 1 and 2: an empty `templates` is an error and `weapons: {}` changes every weapon profile; equipment weapon profiles don't change. One change from the draft below: the "no weapon in reach" warning narrows the reach for unit-modifier actions only; an effect anywhere else is judged against every loaded weapon. The warning is skipped when a template is already an error. The app side is still to do. Written against validator 2.16.0 and the Force Org app as of 2026-12-07.

A data source has a slot option that gives every model in the unit a special rule, with a value, **on their melee weapons**. Every effect today (`stat`, `specialRule`, `trait`, `subType`, `unitType`, `model`) changes the unit's profiles, never its weapon profiles, so the rule can only be written as text. This proposal adds an optional `weapons` filter to the special-rule effect (Option A): with it, the effect's `remove`, `replace` and `rule` act on the matching weapon profiles of the unit's gear instead of on the unit's profiles. It sets out the semantics, an alternative effect kind, the checks and the app impact. The examples use `examples/full` vocabulary (the Field Army's `squad`, its rifles, knives, spears and the `armoured` rule). The motivating rule is described generically.

An audit of the motivating data found no other rule that permanently changes a weapon's rules. Similar rules are temporary during play, which the data doesn't model.

## Summary

| # | Question | Recommendation |
|---|---|---|
| 1 | Shape | `weapons` on the special-rule effect: `{ "kind": "specialRule", "weapons": { "templates": ["melee"] }, "rule": { "id": "armoured", "value": "1" } }` (Option A) |
| 2 | What it changes | every weapon profile of the unit's gear as played (default gear and picks, after swaps) whose template is one of `templates`: a profile's own `template`, else its weapon's. Left out, every weapon profile. The unit's profiles are untouched |
| 3 | Semantics | today's: `remove`, then `replace`, then `rule`, each as on a unit profile |
| 4 | Scope limits | not with `profiles`, not inside a `model` effect: the effect reaches the whole unit's weapons. Per-model weapon changes are left for later |
| 5 | Where | everywhere a special-rule effect is allowed today, except inside a `model` effect |
| 6 | Checks | unknown template ids, an empty `templates`, `weapons` with `profiles` or in a `model` effect, `profile` in `when` (errors); a template listed twice, no weapon in reach with a matching profile, a rule with `grants` or `slots` (warnings); the rule-id checks of today |

---

## The rule

**Rule shape.** A slot option gives every model in the unit special rule R (X) on its melee weapons. The unit's own rules don't change; a ranged weapon doesn't change; a weapon with a ranged and a melee profile changes only on the melee profile.

**Today.** The slot option's `text` says it, and nothing else does. The app's weapon tables, exports and summaries show the weapons as their records have them, so the rule is missing wherever a player reads the weapon. A `specialRule` effect without a filter would give R to the unit's profiles, which is a different thing: R would show on the models, count for selector `specialRules`, and say nothing about which weapons it is on.

### What exists today

- **Weapon profiles** (`WeaponProfileSchema`, spec §3.6) have `name`, `stats`, optional `traits`, optional `specialRules` and, from validator 1.11.0, an optional `template` that replaces the weapon's for that profile. `examples/full`'s `spear` has a ranged profile and a melee one.
- **Gear** (spec §5, §6) comes from `defaultGear` and from picks (`weaponRefs`, swap `to`), less what swaps and displaced defaults take away, filed per unit profile. The gear engine and the `unit.has(weapon:…)` / `count` expressions already compute what a unit holds.
- **Special-rule effects** (spec §5.4) change the rules of the unit profiles their `profiles` filter picks, and the unit's own: `remove`, then `replace`, then `rule`, with `rule` skipped where the same id and value is already held. They are allowed in option `effects`, slot-option `effects`, unit-modifier `actions`, group and slot `effects`, list choice values' `effects` and `listEffects`, and (without `profiles`) inside a `model` effect.
- **Weapon rules are read by nothing but the display.** Selector `specialRules`, a rule's `grants` (§3.8) and `slots` (§7.1) follow the rules the unit and its profiles hold; the rules on a weapon profile don't count for any of them.
- **In the app**, `applySpecialRuleEffect(rules, effect)` (`force_org` `src/api/list/profiles.ts`) takes a list of rule selections and an effect's `remove` / `replace` / `rule` and returns the new list. It knows nothing about unit profiles, so it can run on a weapon profile's `specialRules` as it is. `applyProfileEffects` calls it for each unit profile the filter picks. The viewers read weapon profiles straight from the faction's `weapons` records.

## Option A: a `weapons` filter on the special-rule effect (recommended)

```json
"sharpened-blades": {
    "id": "sharpened-blades",
    "name": "Sharpened Blades",
    "text": "All models in this unit gain Armoured (1) on their melee weapons.",
    "slotTag": "prime",
    "units": { "traits": ["Field Army"] },
    "effects": [
        { "kind": "specialRule",
          "weapons": { "templates": ["melee"] },
          "rule": { "id": "armoured", "value": "1" } }
    ]
}
```

A `squad` holding rifles and, through `sidearms`, a knife, with this option, shows the knife with Armoured (1) and the rifle as it was. A unit holding a spear shows Armoured (1) on "Spear (Melee)" and not on "Spear (Thrown)".

The filter is a new `WeaponFilter`:

| Field | Meaning |
|---|---|
| `templates` | weapon stat template ids of the game (`stats.weapon`). A weapon profile matches when its template is one of them: its own `template`, else its weapon's. Left out, every weapon profile matches |

**Semantics with `weapons`.** At the effect's step in the order (§5.2, Order), when its `when` holds:

- **Which profiles.** Every profile of every weapon the unit holds as played, on any of its unit profiles, that the filter matches. "Holds" is what the gear engine says: default gear (per model where set) plus picks, less swaps and displaced defaults. A weapon the unit could take but hasn't isn't changed until it is taken.
- **What changes.** Each matching weapon profile's `specialRules`, with today's semantics: `remove` takes every selection of those ids, `replace` takes any of `from` and gives `to` only where one was taken, and `rule` is given unless the same id and value is already held. A `replace` with the same id in `from` and `to` re-values a rule a weapon already has.
- **What doesn't.** The unit's profiles and its own `specialRules`; the weapon records, so the same weapon on another unit is unchanged; stats and weapon traits.
- **The whole unit.** The change reaches every model's weapons. Two unit profiles holding the same weapon both show the changed profile.
- **`when`** is checked once, for the unit, in the scopes the effect's place allows less `profile`, as for a trait effect without `profiles`. The effect doesn't act on one unit profile, so there is no profile to look at.
- **Order.** Weapon effects keep their place in the order, so two of them on the same weapons apply in that order (a `remove` at a later step takes a rule an earlier step gave). Nothing else in the order reads weapon rules, so they don't change what any other step sees.
- **Option effects.** An upgrade option's effect with `weapons` changes every matching weapon of the unit, not only the weapon that option gives. A rule that belongs to one weapon goes on its record.

**Without `weapons`** nothing changes: the effect acts on the unit's profiles as today. `weapons: {}` is a weapon effect on every weapon profile, not a unit effect.

**What reads the result.** The display only: weapon tables, exports and summaries. Rules given to weapons don't count for selector `specialRules`, `grants` or `slots`, as weapon-record rules don't today.

**Saved lists** store nothing new: the change follows from the pick that gives the effect.

**Pros.**

- One field on an effect authors already know, with the add, replace and remove semantics they already know, and the checks on rule ids it already has.
- The app's `applySpecialRuleEffect` runs on weapon profiles unchanged; only the choice of what to apply it to is new.
- Room to grow: weapon trait, held-rule and weapon-id filters fit in the same `WeaponFilter` later.

**Cons.**

- One effect kind now has two targets, chosen by whether `weapons` is present. The schema `describe` text and the effect editor have to make that plain.
- An app that doesn't know `weapons` and applies the effect anyway would give the rule to the unit's profiles. The data repo has to wait for the app release before it uses the field (see Rollout).

### Option B: a new effect kind, `weaponRule`

```json
{ "kind": "weaponRule", "templates": ["melee"], "rule": { "id": "armoured", "value": "1" } }
```

A separate kind with its own `templates`, `rule`, `remove`, `replace` and `when`.

- **Pros:** the effect kind alone says what it acts on. An app that doesn't know it rejects or skips it rather than applying it to the wrong profiles. `switch` statements over effect kinds get a distinct case.
- **Cons:** it duplicates the special-rule effect field for field, so every change to one (a value-improving operation, say) has to be made to both. Every place that allows effects needs it added to its union, and the checker needs a second copy of the rule-id checks. It is the same split the special-rule exchange proposal and the trait proposal turned down: one concept, one kind, aimed by a filter.

### Option C: leave it as text

Keep the rule in the slot option's `text`. The weapon tables and exports stay wrong for every unit with the option. Rejected: it is the one rule in the motivating data that can't be modelled, and the gap shows where players read weapons.

**Recommendation: Option A**, as 2.17.0. The filter reuses the semantics and the checks, and the app's existing function does the work.

## Scope limits

- **Not with `profiles`.** `weapons` and `profiles` together are an error: "a special-rule effect with `weapons` changes the weapons of the whole unit; `profiles` can't limit it yet". Limiting it to the weapons some models hold needs the gear engine's per-profile buckets in the display, and no rule needs it yet (open question 3).
- **Not inside a `model` effect.** A split-off model keeps its gear under its source profile (§5.6), so there is no weapon of its own to change. A nested special-rule effect with `weapons` is a shape error, as a nested one with `profiles` is today.
- **No other filters yet.** No weapon trait filter ("weapons with trait T"), held-rule filter ("weapons with rule R") or weapon-id filter. They would be further fields of `WeaponFilter` (open question 4).
- **No value arithmetic.** "Improve R's value by 1" on a weapon that already has R is a separate change, which would apply to unit profiles as much as to weapons (open question 5).

## Where it is allowed

Everywhere a special-rule effect is today: option `effects`, slot-option `effects`, unit-modifier `actions`, group and slot `effects`, list choice values' `effects` and groups' `listEffects`. Not inside a `model` effect's `effects`.

## Validation

| Check | Level |
|---|---|
| a `templates` id that isn't a weapon template of the game (a hint when it is a unit template) | error |
| an empty `templates` (leave it out for every weapon profile) | error |
| `weapons` together with `profiles` | error |
| `weapons` on a special-rule effect inside a `model` effect | error (shape) |
| `profile` in the `when` of an effect with `weapons` | error: "a special-rule effect with `weapons` is checked for the whole unit" |
| a `rule`, `to`, `remove` or `from` id that doesn't resolve | error, as today (§5.4): `rule` and `to` in the faction scope (the faction with its sub-faction, then the game) |
| a template listed twice | warning |
| no weapon in reach has a profile the filter matches | warning |
| a `rule` or `to` whose rule has `grants` or `slots` | warning: "rules on weapons don't grant resources or slots" |
| the other warnings of §5.4 (a value on a rule that isn't `configurable`, an id listed twice, a `rule` that `remove` also names, …) | warning, as today |

**"In reach."** The weapons the effect could ever touch, judged loosely so the warning is never wrong:

- an upgrade option's effect: the weapons of the units with that upgrade or a reference to it;
- a unit-modifier action: the units its selector may match, by `unitIds` and `roles` only (named selectors resolved), as for gear locks;
- a group's, slot's, slot option's, list choice value's or `listEffects` effect: the units its `units` selectors may match by `unitIds` and `roles`, else every unit in scope (the faction and its sub-factions, or every loaded faction for a game-level record).

A unit's weapons are its `defaultGear` weapons and every weapon its upgrades' options give (`weaponRefs`, swap `to`), references and `addUpgrade` copies included. The warning is raised only when none of them has a matching profile, so a filter for a template the units never carry is caught, and one that matches only in some states isn't.

## App impact (`force_org`, a separate repo)

- **Keep weapon effects off the unit.** `applyProfileEffects` and the other places that apply special-rule effects to unit profiles skip effects with `weapons`. This has to land before or with everything below.
- **Collect them.** Where effects are played (`playEffects` and the resolved unit's unit-modifier actions), collect special-rule effects with `weapons` in order, evaluating each `when` once for the unit.
- **Build the weapons.** A function that returns the unit's weapons as played: the weapon records the unit holds, each profile's `specialRules` passed through `applySpecialRuleEffect` for every collected effect whose filter matches the profile's template (its own, else the weapon's). Weapon records stay untouched; the result is per unit.
- **Show them.** Weapon tables in the unit viewers and the profile viewer, and the exports, read the unit's weapons from that function instead of from `faction.weapons`.
- **Summaries.** The slot option summary (and the upgrade option and group summaries that list effects) says "melee weapons gain Armoured (1)", naming the templates, or "weapons gain …" when `templates` is left out.
- **Data Editor.** The special-rule effect editor gets a "Weapons" target: a toggle between the unit's profiles and its weapons, and for weapons a multi-pick of the game's weapon templates in place of the profile filter. The toggle isn't offered inside a `model` effect.
- **Types.** `WeaponFilter` is new; `SpecialRuleEffect` gains `weapons?`.

## Rollout

1. **Validator 2.17.0:** the schema field, the checks, spec §5.4 and the authoring guide, a `sharpened-blades` slot option in `examples/full`, the changelog.
2. **App:** skip weapon effects on unit profiles, then apply and show them as above.
3. **Data repo:** bump to 2.17.0 and model the rule, after the app release, so no app applies the rule to the unit's profiles.

## Open questions

1. **An empty `templates`.** Recommended above as an error, like an empty `remove` or `from`, with `templates` left out meaning every weapon profile. The alternative is a warning, as for an empty `anyOf` on a profile filter. Is the error right, and should `weapons: {}` (every weapon) be allowed at all, or should `templates` be required?
2. **Equipment weapon profiles.** Equipment with a `weapon` (§4.2, a grenade's thrown attack) isn't a weapon of the unit, so this proposal leaves its profiles alone. A rule about "melee weapons" could be read to include them. Include them, or add an opt-in later?
3. **`profiles` with `weapons`.** "Sergeants' melee weapons gain R": change only the weapons the picked unit profiles hold. Needs the display to show weapons per profile. Later, when a rule needs it.
4. **More filters.** Weapon traits (`traits`), rules the weapon already holds (`specialRules`), weapon ids (`ids`). Later, when a rule needs one.
5. **Improving a value.** "R's value improves by 1" (on a weapon or a unit profile). A separate proposal: it needs a numeric value and an operation the rule selection doesn't have.
