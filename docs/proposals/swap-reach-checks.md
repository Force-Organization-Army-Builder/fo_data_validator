# Note: swap checks that don't look everywhere

Status: **on hold, nothing to build yet** (decided 2026-12-17). This records two known gaps in the checker, so they needn't be found again. Written against validator 2.18.0 plus the unreleased `swapFrom` warning (see `CHANGELOG.md`).

Gear is filed per profile or under the unit at large, and an upgrade only takes gear from where it is filed itself (data schema spec §6, "Where gear is filed"). The checker warns when an upgrade's `swapFrom` can't reach its gear. Two cases are left.

## 1. Option `swaps` out of reach aren't reported

An option's `swaps` take gear the same way as `swapFrom`, so they fail the same way: the option can never be picked. The checker says nothing.

**Example.** In `examples/full`, the squad's `sergeant-blades` is on the `sergeant` profile and swaps a rifle for twin blades. Take the `profileId` off the sergeant's rifle in `defaultGear` and the rifle is the unit's at large: the twin blades can't be picked, and the source still checks clean.

**Why it is on hold.** No data source we checked has the mistake: every gear its option swaps take (about 400) could be reached. The authoring guide (§8) lists it and says the checker doesn't catch it.

**Why it isn't a copy of the `swapFrom` check.** Option swaps often take gear an earlier pick gave, so "not held by default" is normal and must not warn. The spec leaves swaps unchecked against default gear for that reason. A safe check warns only when, for one `from` gear:

1. the unit has the gear somewhere: in `defaultGear`, or given by an option of one of its upgrades; and
2. nothing can put it where the swap takes it from: no `defaultGear` entry and no option of another upgrade filed there gives it.

It would need to:

- read every option, not only defaults: `weaponRefs`, `equipmentRefs` and swap `to`s, with references to shared lists expanded;
- check each gear of a `from` list, since a pick needs all of them;
- leave out the upgrade's own picks, which the app doesn't count towards its swaps;
- treat a unit's only profile as holding what names no profile, as the `swapFrom` check does;
- allow for what sub-factions add (`addOptions`, `addUpgrade`), or stay a warning that says so;
- skip gear named in the upgrade's `restrictions.required`, if it is to match `swapFrom`.

**Where:** `swapFrom` and `defaultHolders` in `src/game_data/validate.ts` hold the filing rules to share. The check needs the unit, which the private method `swap` isn't given today.

**Take it up when** a data source ships an option that can't be picked for this reason, or an author reports one.

## 2. A default option from a shared list isn't seen as holding gear

The `swapFrom` check counts gear an upgrade's `default` option gives, but only when that option is the upgrade's own. When `default` names an option pulled in from a shared list by an UpgradeReference, the gear isn't found, and the checker warns that the unit doesn't hold it although it does. This is older than the warnings above.

**Example.** A squad whose rifles come from a `main-weapon` upgrade with `default: "rifle"`, where `rifle` is in a shared list, and a `swapFrom` that takes a rifle: "the unit doesn't hold weapon 'rifle' by default on 'trooper'".

**Workaround:** write the default option on the upgrade itself (it hides the shared one of the same id), or name the gear in `restrictions.required`.

**Fix, when needed:** have `defaultHolders` look the default up among the upgrade's options with references expanded (`expandOptions` in `src/game_data/upgrade_options.ts`).
