# Proposal: expressions that count an upgrade's picks

Status: **Option A implemented in validator 2.18.0** (see `CHANGELOG.md`, the authoring guide §7 and the expression spec §9.4, §10.1). The app side is still to do. Written against validator 2.17.0 and the Force Org app as of 2026-12-16.

A data source has rules of the shape "any model in this unit **whose rifle has been exchanged for an item from list L** may exchange its pistol for a shield". An expression can only see the gear a unit holds now (`profile.count(weapon:x)`), not what the player picked, so the condition can't be written exactly. This proposal extends the existing verb `picks` (Option A): `unit.picks(upgrade:<id>)` and `profile.picks(upgrade:<id>)` count the non-default picks made in an upgrade or from a shared list. It sets out what an `upgrade:` reference means, what is counted, the checks and the app impact. The examples use `examples/full` vocabulary (the Field Army's `squad`, its rifles and its `sidearms` list). The motivating rule is described generically.

## Summary

| # | Question | Recommendation |
|---|---|---|
| 1 | Shape | `unit.picks(upgrade:<id>[, upgrade:<id>])` and `profile.picks(…)`, a number (Option A). `option.picks()` stays as it is, without arguments |
| 2 | What `upgrade:` names | what `lockGear`'s `except` names: an upgrade of the unit with that id, an `addUpgrade` copy of the faction upgrade with that id, or the options reached through a reference whose `target` is that id, `addOptions` additions included |
| 3 | What is counted | the amounts of non-default picks. `unit`: every upgrade of the unit; `profile`: those whose `profileId` is that profile |
| 4 | Two references | a pick counts when it matches both, in either order: "from this list, in this slot" |
| 5 | Picks, not gear | a later swap of the picked item, or a sub-faction upgrade that replaces it, changes nothing |
| 6 | Checks | an unknown upgrade id, `upgrade:` on any other verb, missing or extra arguments (errors); the same upgrade twice, a comparison that is always true or false (warnings) |
| 7 | Keeping the app in step | the package exports `countPicks(upgrades, factionUpgrades, selections, refs, { profileId, copiedFrom })`, which the app's scope views call |

---

## The rule

**Rule shape.** "Any model in this unit whose rifle has been exchanged for an item from list L may exchange its pistol for a shield." The number of shields depends on how many models made one kind of exchange.

**Today.** The closest condition lists what the exchange gives: `profile.count(weapon:axe) + profile.count(weapon:knife) >= 1`. It is wrong in two ways:

1. **Held now is not picked.** A sub-faction upgrade may later swap the picked axe for another weapon. The model still made the exchange, but `count(weapon:axe)` drops to 0 and the shield is refused. The other way round, an axe from another source counts as an exchange that was never made.
2. **The parent can't name every item.** A sub-faction may add its own weapons to the list with `addOptions`. The parent's expression can't list them: the checker rejects ids the faction doesn't define.

### What exists today

- `option.picks()` counts how often the option being checked has been taken. It is the only verb that reads picks; `count` and `has` read gear (default gear, plus picks, minus swaps).
- Typed rules read gear too: `restrictions` and `limitBy` see what is held.
- `lockGear` (validator 2.16.0) already has a way to name "picks from this list": its `except` ids.

## Option A: `picks` on `unit` and `profile` (recommended)

```json
"trooper-shield": {
    "id": "trooper-shield",
    "name": "Trooper shield",
    "profileId": "trooper",
    "perModel": { "type": "one-in-x", "everyX": 5, "count": 2 },
    "options": {
        "shield": {
            "id": "shield",
            "name": "Shield",
            "cost": { "points": 2 },
            "equipmentRefs": ["shield"],
            "when": {
                "if": "max(1, option.picks()) <= profile.picks(upgrade:sidearms)",
                "message": "One for each trooper who exchanged their rifle for a sidearm"
            }
        }
    }
}
```

The `max(1, …)` makes the first shield need one exchange: without it, an option not yet taken (0 picks) would always be allowed.

**What `upgrade:` names.** One rule, already learned from `lockGear`'s `except`. A pick matches `upgrade:<id>` when:

1. it is made in the unit's upgrade with that id;
2. it is made in a sub-faction's `addUpgrade` copy of the faction upgrade with that id; or
3. its option is reached through an UpgradeReference whose `target` is that id: a shared list, with the options a sub-faction adds to it (`addOptions`).

An option the referencing upgrade has itself hides a shared one of the same id, so picking it is a pick of the upgrade, not of the list. When two shared lists offer the same id, the one referenced first supplies it, as everywhere else.

**What is counted.**

- **Amounts of non-default picks.** Two troopers who each took an axe count 2. The upgrade's `default` option is the gear the unit starts with, so it never counts, whichever list it comes from.
- **`unit`** counts every upgrade of the unit. **`profile`** counts only upgrades whose `profileId` is that profile. Picks of an upgrade without a `profileId` belong to the unit at large and count on `unit` only, as their gear does.
- **Two references narrow.** `profile.picks(upgrade:rifle-slot, upgrade:sidearms)` counts picks made in the unit's `rifle-slot` upgrade of options from the shared `sidearms` list: one model may take from the same list in two slots. A pick must match both; the order doesn't matter.
- **Picks, never gear.** What a pick gives, and what later takes it away, changes nothing. `count` / `has` read what is **held now**, `picks` what was **chosen**.
- **Mirrors.** A `mirrorOf` upgrade holds what its source leaves it, and is counted with those picks: on its own profile, at its own amount. It is an upgrade of its own, so it matches its own id and the lists it references, not its source's id.
- **Zero** when the unit has no such upgrade or no pick in it, so a condition on a list only some units offer is just not met there.

**Pros.**

- It says what the rule says: "has exchanged its rifle for an item from list L".
- Options a sub-faction adds to the list count without the parent naming them.
- One verb gets two more scopes; nothing is duplicated in the data.

**Cons.**

- One more kind of reference, accepted by one verb only.
- It needs the app to answer a new question for `unit` and `profile`.

### Option B: marker gear

Give every option of the list a hidden piece of equipment and count that. It puts fake gear in front of players, every sub-faction's addition has to remember it, and a list shared by rules with different markers needs several. Rejected.

### Option C: a typed limit

Extend `limitBy` to count picks: `{ "upgrade": "sidearms", "count": 1 }`. It would fix picks by itself, but covers only "one per exchange" and not a condition on costs, effects or another upgrade. It can be added later and would share the matching below. Not now.

**Recommendation: Option A**, as 2.18.0.

## Changes from the first design

The design this was drafted from is kept, with four points settled against the code:

1. **Mirrors match their own id only.** `lockGear` exempts a mirror when its *source* is named, because a mirror is never picked by hand and can't be locked alone. A count is different: if `unit.picks(upgrade:heavy)` also counted the mirror of `heavy`, the source's own picks couldn't be counted alone. Both can be added up, or reached together through the list they share.
2. **Which unit's upgrades are known.** Inside a unit, an id is known when it is a faction upgrade or an upgrade of **that unit**. A shared list's option, a slot, an effect of a group or of a unit modifier sits in no one unit, so there an upgrade of **any** unit of the faction or its sub-factions is accepted, as for `lockGear`'s `except`.
3. **The exported helper counts.** A helper that only matched one pick would leave the default option, the profile, the amounts and the hidden options to the app. `countPicks` does all of it.
4. **The same upgrade twice** is a warning: the second reference changes nothing.

## Where it is allowed

Wherever the `unit` or `profile` scope is (expression spec §8.2). A shared list's option has no `profile` scope, since the list doesn't know who references it; it may use `unit.picks(…)`. In the game file an `upgrade:` reference is always unknown, as a `weapon:` one is: a game has no faction upgrades.

## Validation

| Check | Level |
|---|---|
| an id that is no faction upgrade of the parent or its sub-factions, and no upgrade of the unit the expression sits in (or of any unit, when it sits in none), with a hint | error |
| `upgrade:` on any other verb, saying which take it | error |
| `unit.picks()` / `profile.picks()` without an upgrade, or with more than two | error |
| `option.picks(…)` with arguments, pointing to `unit` and `profile` | error |
| any other kind of reference, or a selector, in `picks` | error |
| the same upgrade given twice | warning |
| a comparison that is always true or false (`unit.picks(…) >= 0`), as for the other counts | warning |

## App impact

- **Scope views.** `ScopeView.picks` becomes `picks?(...refs: ResolvedReference[]): number`. The option view's `picks: () => …` still fits. In `listContext` (`src/api/list/context.ts`) the `unit` and `profile` views gain `picks`, both through `countPicks` with the selections the gear is counted from (`withMirrors`), so mirrors and dropped picks agree.
- **`copiedFrom`** is the app's existing function from `gear_locks.ts`: its `addUpgrade` copies have ids of their own.
- **Vocabulary.** `buildVocabulary` fills the new `upgrades` and `unitUpgrades`. A parent's expression may name an upgrade of a sub-faction that isn't taken, so it must be given every sub-faction of the game. Two fallbacks (`conditions.ts`, `budgets.ts`) pass an empty list today.
- **Data Editor.** The expression docs page lists the new scopes and reference kind.

## Open questions

1. **A valid id the unit never offers.** `unit.picks(upgrade:banner)` in a unit that doesn't reference `banner` is always 0. `lockGear` warns about this; here it would need the checker to know what each unit offers, sub-faction additions included. Worth adding if it turns up in real data.
2. **One option of a list.** "Has exchanged its rifle for an axe from list L." There is no way to name an option. `count(weapon:axe)` is close; add a reference when a rule needs it.
3. **Other scopes.** `group.picks(…)` or `list.picks(…)` would count across units. No rule needs it yet.
