# Proposal: sub-factions that lock gear to some upgrades

Status: **Option A implemented in validator 2.16.0** (see `CHANGELOG.md`, the authoring guide §6 and the data schema spec §4.5). The app side is still to do. Written against validator 2.15.1 and the Force Org app as of 2026-12-01.

A data source has sub-faction rules that say **some gear may only be exchanged through the sub-faction's own lists**: "models with trait F must exchange their rifles for a weapon from list L, and those rifles may not be exchanged for weapons from any other list". The sub-faction can already add list L to the units (unit-modifier `addUpgrade`) and flag rifles left over (a list rule). What it can't do is stop the **parent's** upgrades from taking the rifles away. This proposal adds a unit-modifier action for it, `lockGear` (Option A), and sets out which picks it locks, the checks and the app impact. The examples use `examples/full` vocabulary (the Field Army's `squad`, its rifles, knives and `sidearms` list). The motivating rule is described generically.

## Summary

| # | Question | Recommendation |
|---|---|---|
| 1 | Shape | a unit-modifier action: `{ "kind": "lockGear", "gear": [{ "kind": "weapon", "id": "rifle" }], "except": ["sidearms"], "message"? }` (Option A) |
| 2 | What it locks | every non-default option whose pick takes locked gear off the unit: by displacing a default option that gives it (its own upgrade's, or a sibling's it `replaces`), by the upgrade's `swapFrom`, or by its own `swaps`. Not one that gives the gear back |
| 3 | Exempt | picks in an upgrade named in `except`: a unit upgrade with that id, an `addUpgrade` copy of that faction upgrade, or an option reached through a reference to it. A mirror is exempt when its source is |
| 4 | Effect | a locked option isn't offered; a pick of one already made is a list issue. Static: it doesn't depend on what the unit holds at the moment |
| 5 | Checks | gear ids (error), `except` ids that are no upgrade (error), empty `gear` (error), duplicates and an empty `except` (warnings), an `except` id no matched unit offers and a lock that locks nothing (warnings) |

---

## The rule

**Rule shape.** A sub-faction reads: "All models with trait F in a contingent with this sub-faction must exchange all rifles and knives for a weapon from list L (and such rifles and knives may not be exchanged for weapons from any other list). All such exchanges are free."

**Today.** The sub-faction adds list L to every unit with a unit-modifier `addUpgrade`; L's options `swap` a rifle or a knife for a weapon of L. A group list rule flags any rifle or knife still held. But the parent's own upgrades still offer to take them away, in three ways, and the motivating source has all three in quantity:

1. **A default option that gives the gear.** A sergeant's "Sergeant weapon" upgrade has the default option `rifle` and options pulled from shared melee and special-weapon lists. Picking any of those replaces the default, so the rifle goes (about 90 upgrades in 60 units of the motivating faction). Some upgrades instead `replaces` a sibling whose default gives the gear: picking them takes the sibling, and its rifle, out of play (about 20).
2. **`swapFrom`.** "Any trooper may exchange their rifle for an item from the sidearms list": every non-default pick takes a rifle off (about 20).
3. **An option's `swaps`.** "Twin blades: exchange the rifle for twin blades" (about 40).

The sub-faction can't reach any of these. Unit modifiers can only add upgrades, apply effects or ban a unit. An UpgradeReference has no `when`, so a condition per option in the parent can't cover the shared lists without a marker-gear workaround in every unit. Writing ~150 `when`s and markers in the parent to serve one sub-faction is the wrong way round.

### What exists today

- **Gear is filed per profile** (spec §5, §6). `defaultGear` gives gear outright; an upgrade's `default` option gives gear until another option of that upgrade is picked. `profileId` says which profile an upgrade's picks give to and take from.
- **Removing gear** happens only through picks: a non-default pick displaces its upgrade's default option; a non-default pick of an upgrade with `replaces` takes the replaced siblings (and their defaults) out of play; `swapFrom` makes each non-default pick without its own `swaps` take the gear; an option's `swaps` take their `from`. Restrictions and `limitBy` never remove gear.
- **Unit modifiers** are part of the resolved faction unit (spec §4, §5.2 Order). `addUpgrade` copies a faction upgrade onto each matched unit (with `grantedBy`).

## Option A: a `lockGear` unit-modifier action (recommended)

```json
"highland-marksmen": {
    "id": "highland-marksmen",
    "name": "Highland Marksmen",
    "selector": { "unitIds": ["squad"] },
    "actions": [
        { "kind": "lockGear",
          "gear": [{ "kind": "weapon", "id": "rifle" }],
          "except": ["sidearms"],
          "message": "Highland squads exchange their rifles only for sidearms" }
    ]
}
```

The motivating rule is the existing `addUpgrade` modifiers plus one lock:

```json
{ "kind": "lockGear",
  "gear": [{ "kind": "weapon", "id": "rifle" }, { "kind": "weapon", "id": "knife" }],
  "except": ["list-l-rifle", "list-l-knife", "list-l-one-in-three"] }
```

**Semantics.** While the unit modifier is in force on a unit (the contingent took the sub-faction and the selector matches), an option of one of the unit's upgrades is **locked** when picking it would take locked gear off the unit and the pick isn't exempt:

- **Which picks take the gear.** A non-default option `O` of upgrade `U` takes gear `G` when:
    1. `U`'s `default` option gives `G` (its `weaponRefs`, `equipmentRefs` or a swap's `to`): picking `O` displaces it, whatever `U`'s `perModel` type. A `some` upgrade's default holds the models nothing else took, so every other pick takes one model's `G`.
    2. `U` `replaces` a sibling upgrade whose `default` option gives `G`: picking `O` takes the sibling out of play.
    3. `O` has no `swaps` of its own and `U`'s `swapFrom` is `G`.
    4. One of `O`'s `swaps` has `G` in its `from` (or `from` list).

    Except when `O` itself gives `G` (refs or a swap `to`): a pick that gives back what it takes keeps it. The **default option is never locked**: it is the unit's base gear.
- **Static.** It doesn't matter whether the profile holds `G` at the moment, how many models picked what, or what other picks are made. So the same options are locked for every copy of a unit, the display doesn't flicker as picks change, and the checker can compute it.
- **Exempt picks.** A pick is exempt when it is made in an upgrade named in `except`: a unit upgrade with that id, a sub-faction's `addUpgrade` copy of the faction upgrade with that id, or an option reached through an UpgradeReference whose `target` is that id. `except` names the lists the rule allows; leave it out to lock the gear completely.
- **Shared lists.** Options reached through a reference are judged with the referencing upgrade's `default`, `replaces` and `swapFrom`, as the app plays them. One shared list can be locked in one unit and free in another. Options a sub-faction adds to a list (`addOptions`) are options of the list like any other.
- **`mirrorOf`.** A mirror copies its source's pick, so an option locked in a mirror is locked in its source too (the player picks the source). A mirror is exempt when its source is, or when it is named itself.
- **Profiles.** The lock covers the gear on every profile of the unit. An upgrade's `profileId` only says which profile a pick takes the gear from, so it doesn't change what is locked.
- **`defaultGear` and default options.** Gear from `defaultGear` can only be taken by `swapFrom` and `swaps` (3, 4); gear a default option gives can also be displaced (1, 2). Both are locked.
- **Several locks.** Every `lockGear` in force on a unit applies, each with its own `except`; an option is locked when any lock locks it.

**What it does in the app.**

- A locked option **isn't offered**. The app may show it disabled with the lock's `message` (or "Locked by <modifier>: <gear> may only be exchanged through <except upgrades>") so the player sees why.
- A pick of a locked option that is already made (the sub-faction was taken after the pick, or the data changed) is a **list issue** on the unit with that message. It isn't removed automatically, as with any `when` that turns false on a pick.
- Nothing else changes: costs, gear notes, `limitBy` and restrictions are read as before. "Must exchange" stays a list rule, since the lock only stops other exchanges.

**Pros.**

- One action in the sub-faction covers every unit of the parent, its shared lists and other sub-factions' additions, so the parent needs no edits for one sub-faction's rule.
- It is static, so the app computes it once per resolved unit and the checker can warn when a lock does nothing.
- `except` speaks the rule's own terms: "except for weapons from list L".

**Cons.**

- A pick that would take the gear only in some states (a `swapFrom` on a profile that holds no rifle yet) is locked anyway. Every case seen so far is one where the rule means it.
- A new action kind beside `addUpgrade` and `unavailable`, so a `switch` over unit-modifier actions needs a case.

### Option B: `when` on UpgradeReferences and marker gear

Give UpgradeReferences a `when`, and have the sub-faction give a marker so the parent's options read `not unit.has(equipment:locked-marker)`. It needs edits in every parent unit (about 150 in the motivating faction), a fake piece of equipment, and every future unit to remember it. Rejected.

### Option C: a list rule only

Leave the exchange offered and flag "a rifle was exchanged for something outside list L" with an expression rule. The expression language can't see which upgrade removed the gear, and the player is offered picks that are always wrong. Rejected; the motivating source's current text-only note stays until this lands.

### Option D: lock options, not gear

`{ "kind": "lockOptions", "upgrades": [...] }` naming the parent's upgrades to lock. The rule names gear, not upgrades; the sub-faction would have to list about 150 upgrade ids and keep them in step with the parent. Rejected.

**Recommendation: Option A**, as 2.16.0.

## Where it is allowed

Only in sub-faction unit-modifier `actions`. It describes which picks a unit may make, which is fixed for the resolved faction unit; a group, slot, slot option or list choice doesn't decide it. Its `when` is left out (open question 2).

## Validation

| Check | Level |
|---|---|
| a `gear` ref that isn't a weapon or equipment of the faction (sub-faction merged in) | error |
| an empty `gear` | error |
| an `except` id that is no upgrade: no faction upgrade of the parent or its sub-factions, and no upgrade of any of their units (with a hint) | error |
| a blank `message` | error |
| a gear ref or an `except` id listed twice | warning |
| an empty `except` (leave it out) | warning |
| an `except` id that no unit the selector may match offers: none has an upgrade with that id or a reference to it, and no `addUpgrade` of the parent's sub-factions adds it | warning |
| a lock that locks nothing: no unit the selector may match has an option the lock would lock | warning |

"May match" is judged on the selector's `unitIds` and `roles` only (named selectors resolved), since traits, profiles and special rules can come from other effects; so a warning is never wrong, but a mistake in a trait selector isn't caught. Units of the parent and of every sub-faction of the parent are considered; `addUpgrade` copies from the unit modifiers of any sub-faction of the parent that may match are counted as the unit's upgrades, since sub-factions may be taken together.

## App impact

- **Resolve.** In `applyUnitModifier`, collect each `lockGear` action on the unit (alongside `unavailable`), so the resolved unit carries its locks.
- **Which options.** The package exports `lockedGearOptions(upgrades, factionUpgrades, locks, { copiedFrom })`: for a unit's upgrades as played (`addUpgrade` copies included) and the resolved faction upgrades, the locked options of each upgrade and the locked gear each would take. `copiedFrom(upgrade)` returns the faction upgrade an `addUpgrade` copy was made from (the app's copies have ids of their own); by default an upgrade is its own source. The checker uses the same function.
- **Offering.** Where options are listed for picking, leave locked ones out (or show them disabled with the message). `setPick` refuses a locked option.
- **List issue.** A pick of a locked option, on the unit, naming the option, the gear and the lock's message.
- **Mirrors.** Mirrors aren't picked, so the function reports their locks on the source; the source's offered options are what the player sees.
- **Data Editor.** A lock-gear action editor under unit-modifier actions: a list of gear refs (weapon or equipment pick), a multi-pick of upgrades for `except` (faction upgrades, and unit upgrade ids of matched units), and the message.
- **Types.** `LockGearAction` is new and part of `UnitModifierAction`.

## Open questions

1. **`profiles`.** "Only the sergeant's rifle is locked." A `ProfileFilter` limiting the lock to gear on some profiles (an upgrade locked only when its `profileId` profile, or the unit at large, matches). No rule needs it yet.
2. **`when`.** A lock in force only under a condition. Unit-modifier `addUpgrade` and `unavailable` have none either; add one when a rule needs it.
3. **Locking by state.** Lock a `swapFrom` pick only while the profile holds the gear. It would make the offered options depend on other picks; not worth it until a rule needs it.
