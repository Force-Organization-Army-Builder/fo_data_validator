# Proposal: effects that change a unit type

Status: **Option A implemented in validator 2.14.0** (see `CHANGELOG.md`, the authoring guide's Effects and the data schema spec §5.7). The app side is still to do. Written against validator 2.13.0 and the Force Org app as of 2026-11-30.

A data source has rules that change the **unit type** of some models: "models of type A become type B". No effect can do that today. Stat, special-rule, trait, sub-type and `model` effects all leave a profile's type alone, and a unit type is not a tag, so a `subType` effect can't stand in for it. This proposal adds an effect for it, with the design options, a recommendation, what later steps see, the checks and the app impact. The examples use `examples/full` vocabulary: the Field Army's Infantry units with the Field Army trait, and a new `construct` unit type. The motivating rule is described generically.

## Summary

| # | Question | Recommendation |
|---|---|---|
| 1 | Shape | a `unitType` effect with `replace: { "from": [...], "to": "..." }` and an optional `profiles` filter (Option A) |
| 2 | Where | everywhere a `subType` effect goes: unit-modifier `actions`, option `effects`, group and slot `effects`, list choice values, `listEffects`, slot options, and inside a `model` effect |
| 3 | What sees it | later effects' profile filters, selector `profiles`, `type:` references and the display; the gear engine only from unit modifiers, as for sub-types |
| 4 | Checks | game `unitTypes` ids (error), empty `from` (error), `profile` in `when` only with `profiles`, a `to` also in `from` and duplicates (warnings) |

---

## The rule

**Rule shape.** A sub-faction reads: "All models with trait F and type A in a contingent with this sub-faction must replace type A with type B. They also exchange special rule R for special rule S."

**Today.** The special-rule half is a unit modifier with a `specialRule` `replace` on `profiles: { "anyOf": ["a"] }`. The type half isn't modelled, so the app shows the models as type A, `type:b` references and list rules miss them, and type B's `description` isn't shown.

### What exists today

- **A unit has a `type`** (a game `unitTypes` id) and each profile may have its own `type`, which replaces the unit's for that profile (`profile.type ?? unit.type`). So a type is already per model.
- **Readers** (in the app): profile filters and selector `profiles` match a profile's type and tags; `profile.is(type:…)` reads the profile's type; `unit.is(type:…)` and container `count(type:…)` match a unit whose own type or any profile's type is the id; the type line shows each profile's type and the unit's when every profile shares one; the gear engine matches `excludeProfiles` against the profile's type and tags.
- **Sub-type effects** (2.10.0) already set the pattern for changing what profile filters match: the unit's own, or with `profiles` some profiles', with the gear engine reading only the record and unit modifiers.

## Option A: a `unitType` effect with `replace` (recommended)

```json
{ "kind": "unitType", "replace": { "from": ["infantry"], "to": "construct" } }
{ "kind": "unitType", "profiles": { "anyOf": ["infantry"] },
  "replace": { "from": ["infantry"], "to": "construct" },
  "when": { "if": "profile.is(trait:field-army)", "message": "Only Field Army models" } }
```

The motivating rule is a unit modifier:

```json
"iron-drill": {
    "id": "iron-drill",
    "name": "Iron Drill",
    "selector": { "traits": ["Field Army"], "profiles": { "anyOf": ["infantry"] } },
    "actions": [
        { "kind": "specialRule", "profiles": { "anyOf": ["infantry"] },
          "replace": { "from": ["r"], "to": { "id": "s" } } },
        { "kind": "unitType", "profiles": { "anyOf": ["infantry"] },
          "replace": { "from": ["infantry"], "to": "construct" } }
    ]
}
```

The `specialRule` action comes first: once the type has changed, a filter on `infantry` no longer picks those models.

**Semantics.** A model has one type, so `replace` is the whole effect: every model whose type is one of `from` gets `to`, and other models keep theirs.

- **Without `profiles`:** the unit's own `type` becomes `to` if it is one of `from`, and so does each profile's own `type` that is one of `from`. Profiles without their own type follow the unit's. The effect acts on the whole unit, so its `when` has no `profile` scope.
- **With `profiles`:** for each profile the filter picks (matched on its type and tags as they stand at this step), and where `when` holds on it, a profile whose type (its own or the unit's) is one of `from` gets its own `type` set to `to`. The `when` may use `profile`, checked per profile, so a condition on the model's traits goes there.
- **The unit's type follows its profiles.** When the effect changed some profile and every profile of the unit then has type `to`, the unit's own `type` becomes `to` too and the profiles' own `type` equal to it is dropped. So a unit whose models all changed reads as a unit of type `to` in `unit.is(type:…)` and `count(type:…)`, not as both types. A unit whose models only partly changed holds both types, as a unit with mixed profile types does today.
- **A unit without profiles:** the filter matches the unit's own type and tags, and the effect acts on its `type`.
- **Inside a `model` effect:** no `profiles` (as every nested effect); the split-off model's own `type` becomes `to` if its type is one of `from`.

**Pros.**
- It reuses the `replace: { from, to }` shape of trait and special-rule effects, and the `profiles` / per-profile `when` of sub-type effects, so authors and the app already know both halves.
- `from` makes "models of type A" explicit. A rule naming one type can't accidentally convert a model of another (a character of a different type in the same unit, say).
- It needs no new storage: profile `type` already exists.

**Cons.**
- "The unit's type follows its profiles" is a small new rule to implement and explain. Without it, a wholly converted unit would still match `unit.is(type:a)` through its own `type`.

### Option B: `set` (no `from`)

`{ "kind": "unitType", "set": "construct" }`: every picked model becomes type B, whatever it was. Shorter for "this unit is type B", but every rule seen so far names the type being replaced, and `set` with no filter would silently convert a model of an unrelated type. Not now; it can be added later as an alternative to `replace` (open question 1).

### Option C: let `subType` reach the type

A `subType` effect with a unit type id in `add` / `remove`. It mixes two concepts: a model has many sub-types but one type, so `add` without `remove` would have no clear meaning. Rejected.

**Recommendation: Option A**, as 2.14.0.

## Where it is allowed

Everywhere a `subType` effect is, for the same reasons:

| Place | Allowed | Notes |
|---|---|---|
| sub-faction unit-modifier `actions` | yes | the motivating case. Part of the resolved faction unit, so the gear engine sees it |
| upgrade option `effects` | yes | "a model with this option becomes type B" |
| group and slot `effects`, list choice values, `listEffects` | yes | |
| slot option `effects` | yes | the last step: later effects of the option, list rules and the display see it, earlier steps don't |
| inside a `model` effect | yes | "one model gains type B" |

## What later steps see

At its step in the order (data schema spec §5.2, Order), the effect changes the unit as it stands, and:

- **Later effects' profile filters** (stat, special-rule, trait, sub-type, `model` and other unit-type effects) match the new type. So does **selector `profiles`** at its point in the order (a group's `units` selector sees the unit before the group's effects).
- **`type:` references** see the type at the step they're read: `profile.is(type:…)` the profile's, `unit.is(type:…)` and container `count(type:…)` the unit's or any profile's. List rules and expressions that read the final unit see the final type.
- **`model` effects** copy the source profile as it stands, so the split-off model has the new type; a `model` effect's `profiles` filter matches it.
- **The gear engine** (default gear, per-model upgrades, `excludeProfiles`, `limitBy`) reads the unit record and sub-faction unit modifiers, as for sub-types. A unit-modifier `unitType` effect is part of the resolved faction unit, so `excludeProfiles: { "anyOf": ["construct"] }` sees it; an effect at any later step never changes which models hold gear or which options are offered.
- **Not changed:** the unit's `role` (and so which slots it fills), its profiles' `template` and stats, its sub-types and traits. A rule that also changes those needs its own effects.
- **Display:** the profile's type line shows the new type, and the unit's type line the shared type. Type B's `description` replaces type A's.

## Validation

| Check | Level |
|---|---|
| a `from` or `to` id that isn't one of the game's `unitTypes` (with a "did you mean") | error |
| an empty `from` | error |
| `profile` in `when` without `profiles` (outside a `model` effect) | error, as for trait and sub-type effects |
| `to` also listed in `from` (a no-op for those models) | warning |
| an id listed twice in `from` | warning |
| `profiles` on an effect inside a `model` effect | shape error, as for every nested effect |
| empty `anyOf` / `noneOf`, or a value matching no unit type or sub-type, on `profiles` | warning (the existing check on every profile filter) |

No vocabulary change: `type:` references already check against the game's `unitTypes`, and `to` must be one.

## App impact

- **Applying it:** a `unitTypeEffect` step alongside `applySubTypeEffectTo` (`sub_type_effects.ts`): without `profiles`, change `unit.type` and the profiles' own `type`; with them, the picked profiles' own `type` (with `when` per profile through the same path as stat, special-rule and sub-type effects); then let the unit's type follow its profiles (above). Never mutate the unit.
- **Where:** every place `subType` effects are played: `resolve.ts` for unit modifiers (so the resolved faction unit, and the gear engine, carry it), `effects.ts` for options, groups, slots, list choice values, `listEffects` and slot options, and `model` effects' nested effects on the derived profile.
- **Reading:** no change. `profileTypes`, the `unitType` reference in `context.ts`, `unitTypeLine` / `profileTypeLine` and `matchesProfileFilter` already read `profile.type ?? unit.type`.
- **Types:** `UnitTypeEffect` is new and is part of `UnitModifierAction`, `HeldUnitEffect`, `SlotUnitEffect`, `GroupEffect`, `ListChoiceValueEffect`, `SlotOptionEffect` and `SplitModelEffect`, so a `switch` over an effect's `kind` needs a `unitType` case.
- **Data editor:** a unit-type effect editor: the profile filter, a multi-pick of game unit types for `from`, a pick for `to`, and `when`.

## Open questions

1. **`set`.** Add a form without `from` once a rule needs "becomes type B, whatever it was".
2. **Role and slot.** Some games tie a slot's eligibility to type rather than role. That is a selector question (a selector has no `types` field today), out of scope here.
