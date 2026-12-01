# Proposal: sub-factions that change the role of a contingent's slots

Status: **Option A implemented in validator 2.15.0** (see `CHANGELOG.md`, the authoring guide §6 and the data schema spec §4.4). The app side is still to do. Written against validator 2.14.0 and the Force Org app as of 2026-11-30.

A data source has sub-faction rules that **turn the slots of one role into slots of another**, in the contingent that took the sub-faction: "in this contingent's root group, every Troop slot is a Support slot instead". Nothing in the schema can say that. This proposal compares the ways it could, recommends a sub-faction field, `slotRoleChanges` (Option A), and sets out what sees the changed role, the checks and the app impact. The examples use `examples/full` vocabulary (the Field Army, its `core` and `allied` root group types and the linked `reserve` and `elite` types). The motivating rules are described generically.

## Summary

| # | Question | Recommendation |
|---|---|---|
| 1 | Shape | a sub-faction field: `slotRoleChanges: [{ "groupTypes": [...], "replace": { "from": [...], "to": "..." } }]` (Option A) |
| 2 | Reach | the groups of the contingent that took the sub-faction whose type is in `groupTypes` (every group of it when left out) |
| 3 | Which slots | every slot of a reached group: its own slots (repeat copies included) and slots that slot options and special rules add |
| 4 | What sees it | everything that reads a slot's roles: which units may fill it, its `grants`, slot options' `slotRoles`, `slot.is(role:…)`, the display. Not a unit's role, so not `role:` counts, selectors or list rules |
| 5 | Checks | game roles and group types (errors), empty `from` or `groupTypes` (errors), conflicting entries in one sub-faction (error), a change that reaches no slot of that role (warning) |

---

## The rules

**Rule shapes.** Two sub-factions of one faction, in a sub-faction group whose `max` is 2, so a contingent may take both:

1. "A root group with this sub-faction replaces all of its Troop slots with Support slots. A contingent with it may not include any Troop units, in any of its groups."
2. "All Troop slots in a root group with this sub-faction, or in any Reserve group linked to it, are replaced with Officer slots. The only units that may fill Officer slots there are units of kind K."

**Today.** The data flags Troop units with a `count` list rule (`roles: ["troop"]`, `scope: "contingent"`, `max: 0`) and leaves the slots as they are. So a root group shows Troop slots the player can't usefully fill, and no Support (or Officer) slot to put the unit the rule meant in. Overriding the groups from the sub-faction doesn't work:

- An override replaces the group record for **every** group of that id, not only the contingent's root group, and a game group (shared by every faction) isn't the parent's to override.
- The two sub-factions can be taken together, so they must not override one record differently (data schema spec §4.1). Each would turn the Troop slots into a different role.

### What exists today

- **A slot's roles** (`slot.roles`, spec §7): the roles of units that may fill it. A unit fills a slot whose roles include the unit's `role`. A slot option's `allowedRoles` effect lets more roles in; a slot option's `slot` effect and a special rule's `slots` add slots whose role comes from `roleChoices` (narrowed by the group's `addedSlotRoles`, 2.6.0).
- **Readers of a slot's roles** (in the app): the role check when placing a unit (`slotAccepts`), the candidates offered, contingent `grants` (the slot's first role that grants anything, `budgets.ts`), slot options' `slotRoles` (`optionsForSlot`), `slot.is(role:…)` in expressions, and the slot's label and the group menu summary.
- **A unit's role** (`unit.role`) is a different thing: `unit.is(role:…)`, container `count(role:…)`, selector `roles`, `count` list rules, group `requires` and unit `limit` read it. Changing a slot's role doesn't change the role of the unit in it.
- **A sub-faction applies to its contingent**: the root group that took it and the linked groups attached to that root (spec §3.3, §4.1). Its unit modifiers, list rules and effects already work that way.

## Option A: `slotRoleChanges` on the sub-faction (recommended)

```json
// sub-factions/assault-doctrine.json
"slotRoleChanges": [
    { "groupTypes": ["core", "allied"], "replace": { "from": ["troop"], "to": "support" } }
]
```

The two motivating rules:

```json
// rule 1
"slotRoleChanges": [
    { "groupTypes": ["core", "allied"], "replace": { "from": ["troop"], "to": "support" } }
]
// rule 2
"slotRoleChanges": [
    { "groupTypes": ["core", "allied", "reserve"], "replace": { "from": ["troop"], "to": "officer" } }
]
```

The rest of each rule needs no new field: "may not include any Troop units" stays the `count` list rule, and "the only units that may fill Officer slots there are of kind K" is a `count` list rule too (`units: { "roles": ["officer"], "exclude": [{ "unitIds": [...] }] }`, `scope: "contingent"`, `max: 0`).

**Semantics.**

- **Reach.** The groups of the contingent that took the sub-faction whose group type is in `groupTypes`. Left out, every group of the contingent. A contingent has one root group, so listing the root types (`core` and `allied`) means "the root group, whichever kind it is".
- **Slots.** Every slot of a reached group: the group's own `slots`, each copy of a `repeat` slot, and slots a slot option's `slot` effect or a special rule's `slots` adds there. Each role of a slot that is in `from` is replaced by `to`, in place; a role listed twice after that is kept once, at its first place. The slot keeps everything else: its `tags`, `tagOptions`, `units`, `unitWhen`, `required`, `repeat`, `source`, `when` and `effects`.
- **Added slots.** The player picks the role from `roleChoices` (narrowed by `addedSlotRoles`) as today, and the list saves the role picked. The change then applies to the slot as to any other. So `addedSlotRoles` limits what an option **adds**, judged before the change, and a pick saved under the old role stays valid when the sub-faction is removed. An app may show each choice under its changed role.
- **All at once, no chains.** Each role is changed from what the slot's record (or pick) says, by every change in force at once. `troop → support` and `support → heavy` together turn Troop slots into Support slots and Support slots into Heavy slots; a Troop slot doesn't go on to be Heavy.
- **Several sub-factions.** The changes of every sub-faction the contingent took apply together. If two of them change one role of a group to different roles, the contingent gets a list issue naming both, and the app uses the first in the sub-faction merge order (§4.1) until it's resolved.
- **Roles that are let in, not slots.** A slot option's `allowedRoles` effect lets units of more roles into the slot; those roles aren't changed. The rule says what the slot *is*; an option that later lets another role in is a separate permission, and a rule that also bans those units says so with its list rule.

**Pros.**

- It names the reach by group type, which is how such rules are worded ("a root group, or any Reserve group attached to it"), and is per contingent, as the rule is.
- It needs no record override, so it combines with the group's own data, the game's groups, and other sub-factions.
- It reuses `replace: { from, to }` from trait, special-rule and unit-type effects.
- The list saves nothing new: the change follows from the sub-faction pick.

**Cons.**

- It is a new sub-faction field with its own semantics, beside `unitModifiers` and `addOptions`.
- Two co-taken sub-factions changing one role differently can only be reported on the list, not by the checker (below).

### Option B: a slot-role effect in unit modifiers

`{ "kind": "slotRole", "replace": { "from": ["troop"], "to": "support" } }` in a unit modifier's `actions`, changing the slot that holds each matched unit, as a slot-tag effect tags it (§5.3).

It's circular: a slot-tag effect needs the unit already in the slot, but the slot's role decides which units may be placed there. A Support unit could never enter a Troop slot to turn it into a Support slot. It also has no way to name group types, and would change slots one unit at a time. Rejected.

### Option C: group or slot effects

A group's `effects` or `listEffects`, or a slot's `effects`, with a role change. These are unit effects (they act on the unit in the slot), so they have Option B's problem; and they sit on the group record, so they'd apply in every contingent that takes the group, not only the one with the sub-faction. Rejected.

### Option D: override the groups

Today's only workaround: the sub-faction overrides each group record with its Troop slots rewritten. It changes the group for every contingent, can't reach the game's groups, multiplies copies of every group, and fails for co-takeable sub-factions (spec §4.1). Rejected.

### Option E: `slotRoleChanges` on a group record

The same field on a group: "while this group is in the list, Troop slots in its contingent's other groups are Support slots". No rule needs it yet; Option A's shape would carry over unchanged if one does (open question 2).

**Recommendation: Option A**, as 2.15.0.

## What sees the changed role

A changed slot is a slot of its new role in every respect. So:

| Reader | Sees | Notes |
|---|---|---|
| which units may fill the slot | the changed roles | a Troop unit can't fill a slot changed to Support; a Support unit can. `units`, `unitWhen` and `source` still apply |
| candidates offered for an empty slot | the changed roles | |
| contingent `grants` (§3.8) | the changed roles | a filled slot grants what its first granting role grants, after the change. Turning Troop slots into Officer slots gives each filled one Officer's grants |
| slot tags (Prime slots) | unchanged | a Prime Troop slot becomes a Prime Support slot, and still offers Prime options |
| slot options' `slotRoles` | the changed roles | options for Troop slots stop being offered there and options for Support slots start; a pick no longer offered is the existing stranded-option issue |
| slot options' `allowedRoles` | unchanged | roles let in aren't changed (above) |
| group `addedSlotRoles` | the roles before the change | it limits what options add; the added slot is then changed |
| `slot.is(role:…)` | the changed roles | expression spec §9.2 |
| `unitWhen`, slot option `units` and `when` | the unit's own role | `unit.is(role:…)` reads the unit |
| `unit.is(role:…)`, `count(role:…)`, selector `roles`, `count` list rules, group `requires`, unit `limit` | the unit's own role | unchanged: a Support unit in a changed slot counts as Support, as it would in any Support slot |
| the display | the changed roles | the slot's label and the group menu summary show the new role; the app may note the old one and the sub-faction |

## Validation

| Check | Level |
|---|---|
| a `from` or `to` id that isn't one of the game's `roles` (with a hint) | error |
| a `groupTypes` id that isn't one of the game's `groupTypes` (with a hint) | error |
| an empty `from` | error |
| an empty `groupTypes` (reaches no group; leave it out to reach every group) | error |
| two entries of one sub-faction changing one role to different roles in a group type both reach | error |
| `to` also listed in `from` | warning |
| an id listed twice in `from` or `groupTypes` | warning |
| two entries of one sub-faction making the same change in a group type both reach | warning |
| a `from` role that no slot of a reached group type has: no group of those types in the game, the parent or its sub-factions has a slot with the role, and no slot option's `slot` effect or special rule's `slots` can add one | warning ("changes nothing") |

**Co-takeable sub-factions** that change one role differently aren't reported by the checker. Co-takeability looks at groups only, not at `when` (2.12.0 proposal, companion F), so the warning would stay on data whose picks never meet in practice, and a game may allow the pair. The app reports the clash on the list where it happens.

No expression or vocabulary change: there is no new expression field, and `slot.is(role:…)` already exists.

## App impact

- **Where the roles come from.** A list slot stores the record's `roles` (or the picked role) when it's made. Keep that, and compute a slot's **effective roles** where they are read, from the contingent's sub-factions and the slot's group type. The package exports `changedSlotRoles(roles, groupType, subFactions)`, which returns the changed roles and the roles two changes disagree on, so the app and the checker read the field the same way.
- **Readers to switch to the effective roles:** `slotAccepts` and the candidate list, `allowedUnitRoles`, `optionsForSlot` / `optionFitsUnit` (`slotRoles`), the `grants` loop in `budgets.ts`, the `slot` scope's `is(role:…)` in `context.ts`, and the slot label and group menu summary.
- **Not switched:** `groupSlotEffect` (`addedSlotRoles` narrows `roleChoices` before the change) and everything that reads `unit.role`.
- **List issue:** two sub-factions of a contingent changing one role of a group differently, naming both.
- **Saved lists** store nothing new. A unit whose role no longer fits its changed slot gets the existing role issue; a slot option pick no longer offered gets the stranded-option issue.
- **Data Editor:** a sub-faction section "Slot role changes": a list of entries, each with a multi-pick of game group types, a multi-pick of roles for `from` and a pick for `to`.
- **Types:** `SlotRoleChange` is new, and `SubFaction` gains `slotRoleChanges`.

## Open questions

1. **Grants.** A changed slot grants as its new role. A game whose rule means "these slots count as role B for what may fill them, but don't give B's grants" would need a flag (`grants: false`). No rule seen so far says so.
2. **Other places.** The same field on a group record (Option E) or a faction (every contingent of the faction). Add when a rule needs it.
3. **A `when` per entry.** "At 3000 points or more, Troop slots are Support slots." A condition would have to avoid reading the slots it changes. Not needed yet.
