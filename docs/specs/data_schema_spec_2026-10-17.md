# Data schema specification

Draft 1, 2026-10-17. Status: implemented (`src/game_data/schema.ts`, `readSource`, `validateGameData`). The army list model and remote source loading belong to the Force Org app and are specified in its repository.

- **Types:** the zod schemas in `src/game_data/schema.ts` are the source of truth. `src/types.ts` infers the TypeScript types from them, `checkShapes` (`src/game_data/shape.ts`) validates files against them in the browser and the CLI, and `npm run generate-schema` writes the JSON Schema for data authors' editors to `schema/`.
- **Examples:** `examples/`, three generic, game-neutral sources used as test fixtures (the snippets below are drawn from them):
    - `starter/`: the smallest valid source, one game and one faction;
    - `full/`: a game, faction and sub-faction that use every part of the schema;
    - `extension/`: an extension source adding a sub-faction to `full`'s game.
- **Expressions:** `expression_language_spec_2026-10-17.md`.
- **Reasoning and history:** `docs/multi_game_and_external_data_plan_2026-10-17.md` in the Force Org app repo, which also holds the army list model, the migration from the old types and the log of design decisions.

Every example source passes the shape check and the data checker (`npm run validate-data`).

## 1. Principles

1. **The validator ships no game data.** Everything below lives in public data sources (§2).
2. **Readable, permanent ids.** Record ids are slugs (`infantry-squad`), created from the name on first save and never changed after; every record's `id` equals its key. Ids are unique per kind within a faction (or game). A slug is lowercase kebab-case, `^[a-z0-9]+(?:-[a-z0-9]+)*$`: letters a-z and digits, with single hyphens between words. That is the id rule of the expression language (expression spec §4), so every id can be referenced from an expression. The shape check enforces it on every id, every reference to one, every record key and every `@selector` reference (since validator 1.14.0).
3. **The game defines its vocabulary.** Roles, unit types, group types, slot tags, resources, stat templates, list choices and the words players see all come from the game definition. Nothing game-specific is built in: tagged slots, root formations and contingent points are all configured data.
4. **Typed first, expressions as the escape hatch.** Recurring rule shapes have typed forms; expressions fill gaps (`when`, `min`, `max`, cost values).
5. **Every rule carries a player-facing message.** Expression conditions are `{ "if": …, "message": … }`; typed rules have a `message` or a generated one.

## 2. Data sources

A source is any public repo or static URL with a `forceorg.json` manifest at its root (`SourceManifest`). The app loads it through jsDelivr or raw.githubusercontent, by default at the latest release tag.

```json
{
    "schemaVersion": 1,
    "expressionVersion": 1,
    "minValidatorVersion": "1.14.0",
    "name": "Sample Skirmish",
    "disclaimer": "Sample data, not a real game.",
    "provides": [
        {
            "game": "game.json",
            "factions": ["factions/field-army.json"],
            "subFactions": ["sub-factions/veterans.json"]
        }
    ],
    "examples": ["lists/sample-list.json"]
}
```

- **`provides`** lists complete games: a `GameSystem` file plus its faction and sub-faction files.
- **`extends`** adds to a game defined elsewhere, by game id and version range (`examples/extension/forceorg.json`). The extension binds to a loaded source that provides that game; the user picks if several do.
- **Versions and ranges** (read from validator 2.0.0). A file's `version` is `major.minor.patch`. A range (`game.versions` on a faction, `parent.versions` on a sub-faction, `versions` on an `extends` entry) is comparators separated by spaces, all of which must hold (`>=1.2.0 <2.0.0`), with `||` between alternatives; a comparator is a full version with `>=`, `<=`, `>`, `<`, `=`, `^` or `~` in front (none means `=`), or `*`. A range that can't be read, a `version` that isn't one, and a range that leaves out the version it is about (the game's, the parent faction's, or the game an extension binds to) are warnings.
- **`examples`** lists example lists the checker runs (§10).
- **`schemaVersion`** is this schema's version and **`expressionVersion`** the expression language's; consumers refuse sources newer than they understand (expression spec §14).
- **`minValidatorVersion`** (optional) is the oldest validator release that understands the source, exactly `major.minor.patch`. Additive fields arrive in minor releases while `schemaVersion` stays put, so this is how a source says it uses one: an older validator refuses the source with "this source needs validator X or newer, but this is Y; update" instead of reporting the newer fields as unknown. Set it to the release that added the newest feature the source uses. Validators before 1.14.0 don't know the field and reject it as an unknown property, so it only helps from 1.14.0 on, and a value below `1.14.0` is never useful. Left out, nothing is checked and nothing is reported.
- **Check order.** Consumers check the declared versions on the raw manifest first, before any shape check: a source for a newer validator is expected to have keys this one doesn't know, in the manifest too. A version error stops there and is the only thing reported; otherwise the shape check runs, then the data checker, with version warnings reported alongside.

**Ids across sources.** Internally every record is keyed by source (`<source>::<id>`), so two sources may provide a faction with the same id. A faction resolves references within itself, then its game. The only cross-source references are a faction's game, a sub-faction's `parent`, which may be a faction from another source in the same game, and a slot's `source` (§7.1), which names one or more factions of the same game. Expressions never need source prefixes.

## 3. Game definition (`GameSystem`)

See `examples/full/game.json`.

### 3.1 Terms

The game's own words for built-in concepts, used in the UI and, via `word`, in expressions:

```json
"terms": {
    "group": { "word": "formation", "singular": "Formation", "plural": "Formations" },
    "root": { "word": "core", "singular": "Core Formation", "plural": "Core Formations" },
    "subFaction": { "singular": "Order", "plural": "Orders" }
}
```

A game could equally map `unit` to "squad" or `list` and `group` to "team". A `word` follows the expression language's name rule: lowercase kebab-case that starts with a letter (`formation`, `battle-group`). Keys are the built-in scopes plus `faction`, `subFaction`, `upgrade`, `gear`, `weapon`, `equipment`, `specialRule` and `selector`.

### 3.2 Roles and unit types

Records: `{ "troop": { "id": "troop", "name": "Troops" } }`. A unit type's `description` holds the rules every unit of the type follows.

From validator 1.12.0 a game may also define `subTypes`, records of the same shape (`{ "sergeant": { "id": "sergeant", "name": "Sergeant", "description": "…" } }`), whose `description` holds the rules every model with the sub-type follows. Units and profiles carry sub-types as `tags`, matched by name case-insensitively or by id (`Gun-crew` → `gun-crew`). Tags stay free text; when `subTypes` is set, a unit or profile tag, a `tag:` reference or a ProfileFilter value (that isn't a unit type id) matching no sub-type is a warning, never an error. Without `subTypes`, nothing changes.

From validator 2.0.0 a game may define `traits` the same way (`{ "field-army": { "id": "field-army", "name": "Field Army", "description": "…" } }`), with `description` holding what the trait means. Traits stay free text, matched by name case-insensitively or by id; when `traits` is set, a unit or profile trait, a trait an effect gives or takes, a selector's `traits` entry or a `trait:` reference matching none is a warning, never an error. Without `traits`, a selector or `trait:` reference is checked against the traits in use, as before. Weapon profile `traits` are a different thing and are not checked.

### 3.3 Group types and contingents

Each says how groups of that type form contingents:

```json
"core":    { "id": "core", "name": "Core", "contingent": "root", "source": "main", "min": 1, "max": 1 },
"allied":  { "id": "allied", "name": "Allied", "contingent": "root", "source": "ally" },
"reserve": { "id": "reserve", "name": "Reserve", "contingent": { "linksTo": ["core", "allied"] } }
```

- **Root** groups start a contingent; `source: "main"` uses the list's main faction and sub-faction, `"ally"` a different one the player picks, and `"any"` (validator 2.1.0) any faction of the game the player picks, the main faction included (e.g. a detachment that may be of any faction: `"detachment": { "id": "detachment", "name": "Detachment", "contingent": "root", "source": "any", "max": 1 }`). Left out, `source` is `"main"`. The list's main contingent is always the one from a `main` root: a contingent from an `any` root is not, even when it takes the main faction, and a faction's `defaultGroup` must be of a `main` root type. `source` on a linked group type is a warning, since it is never read.
- **Linked** groups attach to a root of one of the `linksTo` types and share its faction source.
- `min` / `max` limit how many a list may hold.
- A game may have a single root type and no linked types at all.

### 3.4 Slot tags

Game-declared tags for slots: `"slotTags": { "prime": { "id": "prime", "name": "Prime", "optionLabel": "Prime Option", "color": "amber", "icon": "star" } }`. A tag offers the slot options written for it (§3.8). A slot has the tags in its `tags`, plus any a slot-tag effect gives it (§5.3, validator 2.2.0). From validator 1.5.0 a tag may name a `color` and an `icon` from the app's fixed palette and icon set, which mark its slots; the checker does not validate the names, since the app owns the lists and falls back to a look derived from the id.

### 3.5 Resources

Costs are maps of resource to amount:

```json
"credits": { "id": "credits", "name": "Credits", "scope": "list", "defaultLimit": 50, "suffix": "cr" },
"slots":   { "id": "slots", "name": "Slots", "scope": "unit", "capacityStat": "capacity" }
```

- `list` resources are spent across the list against the player's limit (points, credits).
- `unit` resources are spent within one unit against a capacity read from its profile stat. Equipment slots need no special mechanic.
- `contingent` resources are granted and spent within each contingent and never set by the player: reserve and elite points (§3.8).
- Costs everywhere are maps: `"cost": { "credits": 2, "slots": 1 }`.

### 3.6 Stat templates

The game declares unit and weapon templates; each profile names its template and its `stats` must have exactly the template's keys. A weapon names one `template` for its profiles; a weapon profile may name its own (validator 1.11.0), which replaces the weapon's for that profile, so one weapon can have a ranged and a melee profile (an unknown profile template is an error, one equal to the weapon's a warning):

```json
"vehicle": {
    "id": "vehicle",
    "name": "Vehicle",
    "stats": [
        { "id": "hull", "label": "Hull", "numeric": true },
        { "id": "armour", "label": "Armour", "numeric": true }
    ]
}
```

`numeric` stats can be shifted by stat effects ('3+' -1 → '2+'). An `add` on a stat no template marks `numeric` is a warning.

A template may mark stats that belong together with `groups` (validator 2.13.0), so the app shows them side by side under a label:

```json
"groups": [{ "label": "Defence", "stats": ["hull", "armour"] }]
```

The columns keep the order of `stats`; stats in no group show without a label. Each group needs at least one stat. A stat the template lacks, a stat in two groups (or listed twice) and a group whose stats aren't next to each other in `stats` are errors; two groups with the same label (ignoring case) is a warning.

### 3.7 List choices and list rules

```json
"choices": {
    "stance": {
        "id": "stance",
        "name": "Stance",
        "values": { "offensive": { "id": "offensive", "name": "Offensive" }, "defensive": { "id": "defensive", "name": "Defensive" } },
        "default": "offensive"
    }
},
"listRules": {
    "allies-cap": {
        "kind": "resourceCap",
        "id": "allies-cap",
        "resource": "points",
        "contingentTypes": ["allied"],
        "max": { "percentOfLimit": 50, "round": "up" },
        "message": "No more than 50% of the points limit may be spent on allied units"
    }
}
```

- **Choices** are list-wide options (stance, battle size, game mode), read in expressions with `choice(stance) == defensive`.
- **Choice value effects** (validator 1.13.0). A value may carry `effects` (stat, special-rule and trait effects, the same as a group's, §5.2) and a `units` selector (§8). While the value is picked, its effects apply to every unit in the list that matches `units`, in every contingent, allies included; left out, `units` matches every unit. `units` sees each unit with its own traits and its sub-faction's unit modifiers. This is how a choice gives a trait to the whole list: `"defensive": { "id": "defensive", "name": "Defensive", "effects": [{ "kind": "trait", "add": ["Dug In"] }] }`. The pick is itself the condition, so an effect's `when` needs no `choice()`; a `when` is still allowed, for further conditions (scopes as for any effect: `profile` (not on trait effects), `unit`, `slot`, `group`, `contingent`, `root`, `main`, `list`). Checks: the same as for group effects (stat ids against the unit templates, special-rule ids, trait effects, `when` expressions, profile filters) and the selector's references; `units` without `effects` is a warning. Choices are game records, so the effects and selector are checked against the game's own records (its `specialRules`, `selectors`) like the game's `groups`.
- **List rules** (validator 1.4.0: factions and sub-factions may hold them too, applying to contingents using that faction or a sub-faction the contingent took; a sub-faction replaces a parent's by listing it in `overrides` with `"kind": "listRules"`) are typed:
    - `resourceCap`: percentage or absolute caps, e.g. heavy units 25%, allies 50%;
    - `count`: min/max matching units or groups per group, contingent or list; `max` may be an expression;
    - `expression`: escape hatch, a condition with a message. With `scope: "group"` (and optional `groupTypes`) it is checked once for each group with `group`, `contingent`, `root`, `main` and `list` available, and the message is reported for each group that fails. Rules only flag the list; they never prevent anything.

### 3.8 Slot options and contingent resources

Behaviour that once needed a TypeScript "mechanic" is plain data built from two general pieces, so the engine holds no game's rules and the Data Editor edits them like any record.

**Slot options** (`slotOptions` records in the game, factions and sub-factions) are choices a slot with a tag offers, one per tag, e.g. special benefits or enhancements. Each names its `slotTag`, may limit itself to slots of some roles (`slotRoles`) and, from validator 1.4.0, to units matching a selector (`units`, matched as the unit stands before slot-option effects, so a trait from an option or the group counts), may cost something (`cost`, added to the unit in the slot) and has `effects`: stat changes and special rules on the unit's profiles, an extra slot in the group (`slot`, with role choices and optionally `units`, a `source` and `effects`, §7.1), or other roles allowed into the slot (`allowedRoles`). From validator 2.10.0 they may also have `model` effects (§5.6), and from 2.11.0 sub-type effects (§5.5) on the whole unit or, with `profiles`, some profiles. The tag's `optionLabel` names them in the UI ("Prime Option"). From validator 2.6.0 a slot option may have a `when` (scopes `unit`, `slot`, `group`, `contingent`, `root`, `main`, `list`, seeing the unit as `units` does): it is offered only while the condition holds, and a pick whose `when` turns false is an issue, e.g. `{ "if": "group.is(group:gun-line)", "message": "Only in a Gun Line" }`. A group's `addedSlotRoles` (§7) limits options that add slots. A list slot records the picks as `slotOptions: { [tag]: { option, role? } }`. A slot option's `effects` can't include a slot-tag effect (§5.3): slot options are applied last, so a tag one added could never offer anything, and the shape check rejects it with that reason.

**Categories and per-tag restrictions** (validator 2.2.0). A slot option may name a `category` (an id), what kind of option it is among its tag's, e.g. `"honour"`: options of one kind among a tag's options are a category of that tag, not a tag of their own. Two things restrict a tag on a slot to some categories:

- the slot's **`tagOptions`**: tag id → `{ "categories": [...] }`, e.g. `"tagOptions": { "prime": { "categories": ["honour"] } }` for a rule such as "units in this group's Prime slots may only take Honour options, and no other Prime options". Each key must be one of the slot's own `tags`;
- a slot-tag effect's **`categories`** (§5.3), for each tag it adds.

**Combining.** The options a slot offers for a tag are that tag's options (with the usual `slotRoles` and `units` limits) whose `category` every restricting source on that tag and slot allows: the slot's `tagOptions` entry for the tag, if any, and the `categories` of every slot-tag effect in force on the slot that adds the tag and has `categories`. The allowed categories are the intersection of the sources' lists. A source with no categories (the tag in `tags` without a `tagOptions` entry, a slot-tag effect without `categories`) restricts nothing and never widens a restricted source. With no restricting source every option of the tag is offered. An option without a `category` is offered only where its tag is unrestricted. If the intersection is empty, the slot offers nothing for that tag.

Checks: a `tagOptions` key that isn't a game slot tag, or isn't among the slot's `tags`, is an error; an empty `categories` list is an error and a category listed twice a warning; a category that no slot option of the tag has, in the game or any loaded faction or sub-faction, is a warning ("offers nothing"). `category` is an id.

**Contingent resources** (`scope: "contingent"`, §3.5) are granted and spent within each contingent:

```json
"roles":      { "commander": { "id": "commander", "name": "Commander", "grants": { "reserve": 1, "elite": 1 } } },
"groupTypes": { "elite": { "id": "elite", "name": "Elite", "contingent": { "linksTo": ["core", "allied"] }, "cost": { "reserve": 1, "elite": 1 } } },
"resources":  { "reserve": { "id": "reserve", "name": "Reserve Points", "scope": "contingent", "message": "Too many Reserve and Elite Formations" } }
```

- A filled slot grants what its first granting role `grants` (after any sub-faction `slotRoleChanges`, §4.4).
- A unit grants what its special rules `grant` (once per rule, rules a slot option gives it included). Amounts may be expressions with the `rule` scope: Quartermaster (X) is `{ "reserve": "rule.value() - 1" }` with `defaultValue: "2"`.
- Each group spends its `cost` (the group's own, or its group type's). A group's cost in list resources (points) counts in the list's totals too.
- A contingent below zero in a resource gets the resource's `message`.

### 3.9 Shared records

The game may also hold `groups` every faction can take (formations shared by every faction), universal `specialRules`, `selectors`, `slotOptions` and `subChoices`. Factions see their own records first, then the game's.

## 4. Factions and sub-factions

```json
{
    "id": "field-army",
    "version": "1.0.0",
    "name": "Field Army",
    "game": { "id": "sample-skirmish", "versions": ">=1.0.0 <2.0.0" },
    "units": { … }, "weapons": { … }, "equipment": { … }, "upgrades": { … },
    "specialRules": { … }, "groups": { … }, "selectors": { … }
}
```

A faction may name a **`defaultGroup`**: the group (its own or the game's, of a root group type taken from the main faction) a new list starts with when the faction is picked, e.g. a standard core formation. The player can still pick another.

A **sub-faction** (`SubFaction`) is a modifier of its parent:

- `parent: { faction, versions? }` may name a faction from another source in the same game (`examples/extension/sub-factions/irregulars.json`).
- **`overrides`** lists records that intentionally replace the parent's (same kind and id). Any other id collision with the parent is an error, so accidental overrides can't happen.
- **Unit modifiers** pick units with a selector and apply actions (`addUpgrade`, stat, special-rule and trait effects (§5.2), slot-tag effects (§5.3, validator 2.2.0), sub-type effects (§5.5), unit-type effects (§5.7, validator 2.14.0), `lockGear` (§4.5, validator 2.16.0), or **`unavailable`**: matched units can't be taken, with a message). This is how a sub-faction bans units:

    ```json
    "no-walkers": {
        "id": "no-walkers",
        "name": "No Walkers",
        "selector": { "unitIds": ["walker"] },
        "actions": [{ "kind": "unavailable", "message": "Veterans may never take Walkers" }]
    }
    ```

- Stat and special-rule effects may carry a `when` condition (`examples/full/sub-factions/veterans.json`).
- **`addOptions`** (validator 2.12.0) adds options to the parent's shared lists without replacing them (§4.3).
- **`slotRoleChanges`** (validator 2.15.0) turn slots of one role into slots of another in the contingent that took the sub-faction (§4.4).
- **`lockGear`** unit-modifier actions (validator 2.16.0) let the matched units' picks take some gear off only through named upgrades (§4.5).

### 4.1 Sub-faction groups

A contingent may take **several sub-factions of its faction**: one pick per independent choice the rules offer (a doctrine *and* a heritage). The faction declares those choices as **`subFactionGroups`**, and each sub-faction names its group in **`group`**:

```json
"subFactionGroups": {
    "doctrine": { "id": "doctrine", "name": "Doctrine", "max": 1 },
    "heritage": { "id": "heritage", "name": "Heritage", "max": "1 + (list.has(unit:walker) ? 1 : 0)" }
}
```

- A group's **`min`** (default 0) and **`max`** (default 1) are how many of its sub-factions a contingent must / may take. They're numbers or expressions in the `contingent`, `root`, `main` and `list` scopes, evaluated for the contingent taking them.
- **The `default` group.** A sub-faction without `group` is in the group `default`, which has `max: 1` unless declared: one sub-faction per faction, as before groups existed. A faction may declare `default` in `subFactionGroups` to name it or change its limits (`"min": 1` to require a pick); `"group": "default"` means the same as leaving `group` out. Any other `group` must be declared by the parent; an unknown one is an error.
- A sub-faction's **`when`** (a condition) says when it may be taken: `choice(stance) == defensive`, or `list.has(subfaction:…)` for one that needs another pick. Its expression sees `contingent`, `root`, `main` and `list` for the contingent it is taken for. The app re-checks it whenever the list changes; a sub-faction whose `when` stops holding is a list issue, not removed.
- **Following the main contingent** (validator 1.2.0). `main` is the list's main contingent, the one whose root group's type has `source: main`. An allied contingent's pick can depend on it: `not main.is(faction:field-army) or main.is(subfaction:veterans)` (a sub-faction that may only serve alongside a Veterans army). For the main contingent's own picks, `main` is that contingent. The main contingent's picks are usually made first, but nothing depends on the order: every `when` is re-checked live, so changing the main pick turns an ally's pick that no longer fits into a list issue.
- **`subfaction:` references** (`contingent.is(subfaction:x)`, `list.is(subfaction:x)`) are true when `x` is any of the sub-factions taken.
- **Combining sub-factions.** Sub-factions that can be taken together are merged into the parent in one go: two in different groups, or two in one group whose `max` is an expression or more than 1. Such sub-factions must not define a record (same kind and id) or a unit modifier (same id) **differently**; identical copies are fine and are merged as one. Two of them overriding the same parent record is the same error unless their replacements are identical: there is no "last group wins". Sub-factions that can't be taken together (two in a group of at most one) may reuse ids freely. Each sub-faction is still checked against its parent alone, and collisions with the parent's records stay governed by `overrides`.
- **Saved lists** (the Force Org app, a separate repository). A contingent holds its picks as a list of sub-faction ids (`subFactions: string[]`, in the order picked) rather than one `subFaction`; the app checks each group's `min` / `max` and each pick's `when`, and merges the picks into the parent in group order (the order of `subFactionGroups`, `default` first). Data using `group` or `subFactionGroups` needs validator 1.1.0 or later and an app version that supports several sub-factions.

### 4.2 Equipment with a weapon profile

An equipment record is `{ id, name, description?, text, weapon? }`. **`weapon`** (validator 2.3.0) is `{ template, profiles }`, with the same meaning and checks as on a weapon record (§3.6): a weapon template of the game, and profiles `{ name, template?, stats, traits?, specialRules? }`. It is for gear whose rules let its holder make an attack only in some situation (a grenade thrown instead of shooting, a demolition charge): the record stays equipment, `text` says when the attack may be made, and the profile is structured data the app shows with the equipment.

```json
"grenades": {
    "id": "grenades",
    "name": "Grenades",
    "text": "Once per game, instead of shooting, one model with grenades may throw one using this profile.",
    "weapon": {
        "template": "ranged",
        "profiles": [{ "name": "Grenade (thrown)", "stats": { "range": "6\"", "attacks": "1", "damage": "1" } }]
    }
}
```

- **Holding.** Only the equipment is held. `defaultGear`, `equipmentRefs`, swaps, restrictions, `limitBy` and `equipment:` / `count` / `has` treat it like any equipment. The profile is not a weapon of the unit: it has no weapon id, and no `weapon:` reference, weapon restriction, `limitBy` or swap can match it.
- **Checks.** As for a weapon's profiles: an unknown template is an error, a profile's own `template` equal to the `weapon`'s a warning, missing or extra stats and unknown special rules errors. Warnings: `profiles` empty; a weapon with the same id as the equipment in the same scope (the faction, with its parent merged in for a sub-faction), usually one left behind when its profile was moved onto the equipment, which a unit holding both would show twice.

### 4.3 Options added to shared lists

A sub-faction's **`addOptions`** (validator 2.12.0) maps ids of the parent's faction upgrades to options (keyed by id, the same shape as a faction upgrade's `options`) that it adds to them:

```json
"addOptions": {
    "sidearms": {
        "cutlass": { "id": "cutlass", "name": "Cutlass", "cost": { "points": 3 }, "weaponRefs": ["cutlass"] }
    }
}
```

- **Merge.** After the records of every sub-faction a contingent took are merged over the parent's (`overrides` included), each sub-faction's additions are appended to the merged upgrade, in the sub-faction merge order (§4.1). They are applied before unit modifiers, so `addUpgrade` copies include them. An addition never replaces an option: an id the upgrade already has keeps its option. The checker makes sure such an id is either an error or an identical copy, so the result doesn't depend on the order. Additions to an upgrade that isn't there are left out. The package exports `withAddedOptions(upgrades, subFactions)`, which does exactly this.
- **Once merged** an added option is an option of the list: UpgradeReferences pull it in, and the referencing upgrade's `perModel`, `profileId`, `swapFrom`, `restrictions`, `limitBy` and `gearNote` apply to it. A unit's own option with the same id hides it, as with any shared option (§6).
- **Checks (errors):** a key that isn't one of the parent's faction upgrades (with a hint); a key the sub-faction also defines in `upgrades` (an override: put the options there; its own record: write them there); an option key the parent's upgrade already has; an option key unlike its `id`; and the checks every option gets (costs, `weaponRefs` / `equipmentRefs`, `swaps`, `subChoices`, `effects`, `when`), in the scope of the parent and the sub-faction. Sub-factions that can be taken together (§4.1) must not add one id to one upgrade differently, nor add an id that the other's override of that upgrade has differently; identical copies merge as one.
- **Checks (warnings):** an empty addition; an upgrade that no unit of the parent or its sub-factions references and no sub-faction's `addUpgrade` adds, so the additions are never offered.
- **Scope of the other checks.** The sub-faction's own units are checked against the lists with its additions (a `default` may name an added option). The parent's units are checked against the parent's lists only, as with overrides, so a shared-option clash or a `mirrorOf` option-set mismatch that only an addition causes isn't reported.
- **Saved lists** store picks by option id, so additions change nothing for existing picks. Moving options from an override into `addOptions` with the same ids keeps saved lists valid.

### 4.4 Slot role changes

A sub-faction's **`slotRoleChanges`** (validator 2.15.0) turn the slots of some roles into slots of another role, in the contingent that took the sub-faction: "a root group with this sub-faction replaces all of its Troop slots with Support slots".

```json
"slotRoleChanges": [
    { "groupTypes": ["core", "allied"], "replace": { "from": ["troop"], "to": "support" } }
]
```

- **Reach.** The groups of the contingent that took the sub-faction (its root group and the groups linked to it, §3.3) whose group type is in `groupTypes`. Left out, every group of the contingent. A contingent has one root group, so listing the root types means its root group.
- **Slots.** Every slot of a reached group: its own `slots`, each copy of a `repeat` slot, and slots that a slot option's `slot` effect or a special rule's `slots` (§7.1) adds there. Each of the slot's roles that is in `replace.from` is replaced by `replace.to` in place; a role then listed twice is kept at its first place. Everything else about the slot stays: `tags`, `tagOptions`, `units`, `unitWhen`, `required`, `repeat`, `source`, `when`, `effects`.
- **Added slots.** The role of a slot an option adds is picked from `roleChoices`, narrowed by the group's `addedSlotRoles` (§7), and saved as picked; the change then applies to it like any slot. So `addedSlotRoles` judges the roles before the change.
- **All at once.** Every change in force applies to the roles the records (or the pick) give, so changes never chain: `troop → support` with `support → heavy` turns Troop slots into Support slots and Support slots into Heavy slots.
- **Several sub-factions.** The changes of every sub-faction a contingent took apply together. Two that turn one role of a slot into different roles are a list issue on the contingent, and until it's resolved the first in the sub-faction merge order (§4.1) applies. The checker doesn't report such pairs: co-takeability ignores `when`, and the game may allow them.
- **What sees the changed roles:** everything that reads a slot's roles. Which units may fill the slot and which are offered for it (a unit fills a slot whose roles include the unit's `role`), what the filled slot grants (§3.8), which slot options it offers by their `slotRoles` (§3.8), `slot.is(role:…)` (expression spec §9.2) and the display. A slot option pick no longer offered is the usual stranded-option issue.
- **What doesn't:** a unit's own `role`, so `unit.is(role:…)`, container `count(role:…)`, selector `roles`, `count` list rules, group `requires` and unit `limit` count units as before; and roles a slot option's `allowedRoles` effect lets in.
- **Saved lists** store nothing new: the change follows from the sub-faction pick, and a unit whose role no longer fits its slot gets the usual role issue.
- The package exports **`changedSlotRoles(roles, groupType, subFactions)`**: a slot's roles after the changes of `subFactions` (in merge order) that reach `groupType`, plus the roles two changes disagree on.

Checks:

- **Errors:** a `replace.from` or `replace.to` id that isn't one of the game's `roles`, or a `groupTypes` id that isn't one of its `groupTypes` (with a hint); an empty `from` or `groupTypes`; two entries of the sub-faction turning one role into different roles in a group type both reach.
- **Warnings:** `to` also in `from`; an id listed twice in `from` or `groupTypes`; two entries making the same change in a group type both reach; a `from` role that no slot of a reached group type has (in the game's groups, the parent's or its sub-factions') and that no slot option's `slot` effect or special rule's `slots` can add, so the change does nothing.

`examples/full`'s `assault-doctrine` turns the Troop slots of an allied formation into Support slots. Units keep their role, so a list rule or group `max` that counts units of the old role still counts them, and a change that leaves a contingent no slot of that role can make such a rule impossible to meet there; the example leaves the core formation alone for that reason. `docs/proposals/slot-role-changes.md` gives the reasoning.

### 4.5 Gear locks

A unit modifier's **`lockGear`** action (validator 2.16.0) is for "models with trait F must exchange their rifles for a weapon from list L, and those rifles may not be exchanged for weapons from any other list". The sub-faction adds list L with `addUpgrade` and locks the gear, so the parent's own upgrades can't take it:

```json
{ "kind": "lockGear",
  "gear": [{ "kind": "weapon", "id": "rifle" }],
  "except": ["sidearms"],
  "message": "Highland squads exchange their rifles only for sidearms" }
```

| Field | Meaning |
|---|---|
| `gear` | gear refs (§6): weapons or equipment of the faction, sub-faction merged in |
| `except` | ids of upgrades whose picks may still take the gear. Left out, none may |
| `message` | shown on a locked option and on a pick of one. Left out, the app writes one from the gear and `except` |

**What it locks.** While the modifier is in force on a unit (the contingent took the sub-faction and the selector matches), a non-default option `O` of the unit's upgrade `U` is **locked** when its pick would take locked gear `G` off the unit and isn't exempt. A pick takes `G` when:

1. `U`'s `default` option gives `G` (its `weaponRefs`, `equipmentRefs` or a swap's `to`), since picking another option displaces it, whatever `U`'s `perModel` type;
2. `U` `replaces` a sibling upgrade whose `default` option gives `G`, since picking `O` takes the sibling out of play;
3. `O` has no `swaps` of its own and `U`'s `swapFrom` is `G`; or
4. one of `O`'s `swaps` names `G` in its `from`.

A pick that gives `G` itself (refs or a swap's `to`) doesn't take it. The default option is never locked. Options reached through an UpgradeReference are judged with the referencing upgrade's `default`, `replaces` and `swapFrom`, and options a sub-faction adds to a list (§4.3) like any other. The lock covers every profile: an upgrade's `profileId` only says which profile a pick takes the gear from.

**Static.** What is locked doesn't depend on what the unit holds or which other picks are made. A `swapFrom` pick is locked even on a profile that holds no `G` at the moment.

**Exempt picks.** A pick is exempt when it is made in an upgrade named in `except`: a unit upgrade with that id, a sub-faction `addUpgrade` copy of the faction upgrade with that id, or an option reached through a reference whose `target` is that id. A **`mirrorOf`** upgrade (§6) copies its source's pick, so an option its mirror would lock is locked on the source; a mirror is exempt when it or its source is named.

**Several locks** in force on a unit all apply, each with its own `except`.

**In the app:** a locked option isn't offered (it may be shown disabled with the message), and a pick of one already made is a list issue on the unit, kept until the player changes it. Costs, notes, restrictions and `limitBy` are unchanged. "Must exchange" is not part of the lock; a list rule says it.

**Where:** only sub-faction unit-modifier `actions`.

The package exports **`lockedGearOptions(upgrades, factionUpgrades, locks, { copiedFrom })`**: for a unit's upgrades as played (`addUpgrade` copies included) and the resolved faction upgrades, each locked option of each upgrade and the locked gear its pick would take. `copiedFrom(upgrade)` names the faction upgrade an `addUpgrade` copy was made from (by default the upgrade's own id). Mirrors have no entry: their locks are on their source.

Checks:

- **Errors:** a `gear` ref that isn't a weapon or equipment of the faction (sub-faction merged in); an empty `gear`; an `except` id that is no faction upgrade of the parent or its sub-factions and no upgrade of any of their units (with a hint); a blank `message`. Shape: a missing `gear`, a gear ref without `kind` and `id`, `lockGear` anywhere but a unit modifier's `actions`.
- **Warnings:** gear or an `except` id listed twice; an empty `except`; an `except` id that no unit the selector may match offers (as one of its upgrades, a reference's target, or an `addUpgrade` of a sub-faction of the parent); a lock that locks nothing on any unit the selector may match. "May match" reads the selector's `unitIds` and `roles` only, since traits, profiles and rules can come from effects, so these warnings are never wrong.

`examples/full`'s `highland-marksmen` (highland-heritage) locks the squad's rifles to the `sidearms` list, so its sergeant can't take twin blades. `docs/proposals/gear-locks.md` gives the reasoning.

## 5. Units and profiles

```json
"squad": {
    "id": "squad",
    "name": "Infantry Squad",
    "role": "troop",
    "type": "infantry",
    "cost": { "points": 100 },
    "modelCount": 10,
    "additionalModels": { "max": 10, "cost": { "points": 10 } },
    "profiles": [
        { "id": "trooper", "name": "Trooper", "template": "infantry", "stats": { "move": "6", … } },
        { "id": "sergeant", "name": "Sergeant", "template": "infantry", "tags": ["Sergeant"], "stats": { … } }
    ],
    "defaultGear": [
        { "kind": "weapon", "id": "rifle", "perModel": true, "excludeProfiles": { "anyOf": ["Sergeant"] } },
        { "kind": "weapon", "id": "rifle", "profileId": "sergeant" }
    ]
}
```

- `role` and `type` are game ids; `tags` (on units and profiles) are matched by `tag:` references and profile filters, and checked against the game's `subTypes` when it has them (§3.2).
- Profiles always have an `id` and a `template`.
- `excludeProfiles` (a `ProfileFilter`) leaves profiles out of default gear and per-model config. On any `ProfileFilter` (validator 2.9.0), an empty `anyOf` (matches no profile) or `noneOf` (leaves none out) is a warning. `perModel` with a `profileId` gives one to each model of that profile.
- A `defaultGear` entry's **`note`** (validator 1.11.0) is a short text shown next to that gear, e.g. its mount (§6, gear notes).
- **`traits`** are free text, matched case-insensitively by `trait:` references (expression spec §9) and selector `traits` (§8). Effects can change them (§5.2).
- **Profile `traits`** (validator 1.11.0) are traits only that profile's models have. A profile holds its unit's traits plus its own (`profile.is(trait:…)`); the unit holds a trait when it or any of its profiles does (selector `traits`, `unit.is(trait:…)`, container `count`/`has`/`sum` with `trait:`), as profile `tags` count for the unit. They are known to the checker like unit traits.
- **`when`** limits when the unit may be taken. **`limit`** caps how many a group, contingent or list may hold, with an optional expression (`militia` in `examples/extension`: "one, plus one per two Infantry Squads").

### 5.1 Composition blocks

`modelCount` and `additionalModels` give a unit's size, not which profile each model uses. A unit may instead list **composition blocks** (validator 1.2.0): sets of models bought together, each held between `min` and `max` times.

```json
"gun-team": {
    "cost": { "points": 40 },
    "modelCount": 2,
    "composition": [
        { "id": "gun-crew", "name": "Gun Crew", "profiles": { "gunner": 1, "loader": 1 },
          "min": 1, "max": 3, "cost": { "points": 35 } }
    ],
    "profiles": [ { "id": "gunner", … }, { "id": "loader", … } ],
    "defaultGear": [
        { "kind": "weapon", "id": "cannon", "perModel": true, "profileId": "gunner" },
        { "kind": "weapon", "id": "rifle", "perModel": true, "profileId": "loader" }
    ]
}
```

A block is `{ id, name?, description?, profiles, min?, max?, cost? }`:

- `profiles`: profile id → models of it in **one copy** of the block (a whole number, at least 1).
- `min` (default 1): the copies the unit's `cost` buys. `max` (default `min`): the most copies allowed, a number or (validator 1.10.0) an expression; see **Live maxima** below. `min: 0` makes a block optional.
- `cost`: what each copy above `min` costs, counted like additional-model costs (resource `usedFor: additionalModels`). Required when `max` > `min` or `max` is an expression.

Checks: block ids are unique; profile ids exist; a profile is in at most one block (a profile in none has no models, which is a warning); `min` ≤ `max`, both whole (for a fixed `max`); `modelCount` (still required, so older readers see the base unit) equals Σ `min` × models per copy, and isn't 0; `additionalModels` isn't used alongside `composition`.

What the app derives from them:

- the live count of each profile: copies of its block × its number in the block;
- `unit.models()`: the sum of the live counts;
- the extra cost: Σ (copies − `min`) × the block's `cost`;
- `perModel` default gear: one per model of each profile not excluded (only of `profileId`'s profile when given);
- per-model upgrades (`every`, `some`, `one-in-x`, `max`): counted from the live counts, of the upgrade's `profileId` profile when it has one.

**Replacing models** (validator 1.4.0). A block may carry `replaces: { block, profile }`: each copy takes the place of models of `profile` in `block` instead of adding models, e.g. "one Sapper may be upgraded to a Foreman for +10 points" (`examples/full`'s `sapper-team`). A copy replaces as many models of `profile` as it holds itself.

- The live count of `profile` falls by that many per copy and the replacer's profiles rise by the same, so `unit.models()` and the target's cost are unchanged; the replacer's `cost` is charged per copy above its `min` as for any block.
- Checks: `block` is another block of the unit and holds `profile`; a block that replaces others isn't itself replaced; the models replaced never exceed what the target holds at its `min` (at the replacers' `min`, and at their `max`); `modelCount` is Σ `min` × models per copy, less Σ replacer `min` × models replaced.

**Live maxima** (validator 1.10.0). A block's `max` may be an expression, for caps that follow the unit: "for every 5 models in the unit, 1 Pioneer may be replaced with 1 Pioneer Chief" is a `pioneer-chief` block with `"max": "floor(unit.models() / 5)"` and `replaces: { block: "pioneer", profile: "pioneer" }` (`examples/full`'s `pioneer-squad`).

- **Evaluated** live for the unit as it stands, with every block's current copies (the block's own included), in the scopes of the unit's `when` (`unit`, `slot`, `group`, `contingent`, `root`, `main`, `list`). A result that isn't whole is rounded down, as for every `min` / `max` (expression spec §11); a negative result counts as 0. An evaluation error counts as 0, shown as a data error (expression spec §11).
- **In the app:** the cap limits the block's copies. Adding a copy is offered only while the unit with that copy added stays within every block's cap (a candidate is evaluated as if placed). When the cap falls below the copies already taken (the unit shrinks, or something the expression reads changes), the unit gets a list issue naming the block and its cap; copies are never removed automatically, as with any `when` that turns false on something already picked. A saved list's copies above a live cap are kept as saved (they aren't clamped to the cap the way copies outside a fixed range are). Where the app needs the unit's largest size up front (its size range), a replacing block doesn't affect it, and a block that adds models with an expression `max` has no fixed largest size.
- **Replaced models never exceed the target's.** With an expression `max`, the app also stops a replacing block from taking more models than its target holds at the time, and flags the unit if the target shrinks below what its replacers took.
- **Circularity:** only a block with `replaces` may call `unit.models()` in its `max` (an error otherwise). A replacing block's copies leave `unit.models()` unchanged, so its cap doesn't move with its own copies. A block that adds models would raise its own cap with each copy. Other reads of the unit's contents (`unit.count`, `unit.sum`, `list.sum`) stay well defined, because the cap is evaluated for the unit as it stands, and aren't flagged.
- **Checks:** the expression checks in the scopes above; the block has a `cost`. When the `max` reads nothing but `unit.models()`, the checker evaluates it at every size the unit can have (from its size as bought to its largest, which is known when every block that adds models has a fixed `max`, and otherwise only the size as bought). It is an error if the result at the size as bought is below `min`, and a warning if it is never above `min`. For a replacing block, the models its block and its siblings can take must not exceed the fewest the target may hold at each size: the target's `min`, plus whatever growth the size needs once the other blocks that add models have grown to their `max`. The fixed-`max` checks (whole, `min` ≤ `max`, replacers within the target's `min`) don't apply to an expression; a `max` that reads anything else is only enforced live by the app.

A saved list's unit records `composition: { [blockId]: copies }` instead of `additionalModels`. Units without `composition` behave as before; their profile counts stay unknown.

### 5.2 Trait effects

```json
{ "kind": "trait", "add": ["Gun Line"] }
{ "kind": "trait", "replace": { "from": ["Disciplined", "Drilled"], "to": "Veteran Corps" }, "when": { … } }
```

A trait effect (validator 1.2.0) changes a unit's `traits`: `add` gives traits, `remove` takes them away if present, and `replace` takes away any of `from` and gives `to` only if one was there. Without `profiles` its `when` has no `profile` scope: `add` gives the trait to the unit, and `remove` and `replace` (validator 1.11.0) also act on each profile's own `traits`, so a profile that held one of `from` gets `to` on that profile (a faction trait swap reaches every model, and a profile-only trait stays on its profile). It may appear wherever stat and special-rule effects do: option `effects`, slot-option `effects`, unit-modifier `actions`, group `effects` (§7) and list choice values' `effects` (§3.7). At least one of `add`, `remove` and `replace` is required; a trait both given and taken away is a warning.

**`profiles`** (validator 2.9.0), a `ProfileFilter` as on stat and special-rule effects, aims the effect at some profiles: "models with the Sergeant sub-type gain the Promoted trait". For each profile the filter picks (and, with a `when`, where the condition holds on that profile):

- `add` gives the traits to the profile as its own `traits`; the unit's `traits` don't change. A trait the profile already holds, its own or its unit's, isn't added twice.
- `remove` takes the traits from the profile. A trait the profile holds as its own is dropped; a trait of the whole unit moves down: the unit loses it and every profile the filter didn't pick gains it as its own, so only the picked models lose it.
- `replace` does the same for `from`, and each picked profile that held one of `from` (its own or the unit's) gains `to` as its own.
- A unit without profiles is matched by its own type and tags, and the effect acts on its `traits`.
- Its `when` has the `profile` scope, checked per profile as for stat effects (expression spec §8.2), so `{ "if": "profile.is(trait:shield)" }` limits it to the models holding a trait, which a profile filter can't match.

A filter that picks every profile still writes the trait to each profile; leave `profiles` out for the whole unit. What a profile holds counts for its unit as profile traits always do (§5.1): `unit.is(trait:…)`, selector `traits` and container `count` / `has` / `sum` with `trait:` see it, and `profile.is(trait:…)` only on the picked profiles. The order of steps (below) is unchanged. `examples/full`'s `sergeants-fine` (veterans) gives Promoted to a squad's shield-bearing sergeant only.

**Order.** The app resolves a played unit's traits and effects (sub-types and unit types too) in steps: the unit's own `traits`, then sub-faction unit modifiers (together, the resolved faction unit), list choice value effects (§3.7, validator 1.13.0), groups' `listEffects` (§7, validator 2.7.0), option effects, the group's effects, the slot's `effects` (§7.1), and slot-option effects. A `model` effect (§5.6) splits its models off at its own step, and later steps see the derived profile. Each step's conditions see the traits from the steps before it, and a choice value's `units` selector sees the resolved faction unit. **Within the unit-modifier step**, a sub-faction's `unitModifiers` apply in the order the file lists them, and each modifier's `actions` in their own order, so an effect's `when` sees what the modifiers and actions before it gave and nothing after it. For example, `examples/full`'s veterans list `sergeants-fine`, whose `when` reads the sergeant's Shield, before `tower-shields`, which replaces Shield with Tower Shield, so the sergeant is Promoted. Across several sub-factions taken together the order isn't specified, so data shouldn't depend on it. A group's and its slots' `units` selectors see the unit's traits before the group's and slot options' effects (a group can't admit units by the trait it gives them, but can by one a list choice gives); a slot with a `source` sees only the unit's own `traits`. Everything else (`trait:` references in other expressions, list rules) sees the final traits. Slot-tag effects (§5.3) come from the steps before slot options, so every tag they add is in place before the slot's options are offered. Special rules follow the same steps (§5.4).

### 5.3 Slot-tag effects

```json
{ "kind": "slotTag", "add": ["prime"] }
{ "kind": "slotTag", "add": ["prime"], "categories": ["honour"],
  "when": { "if": "group.is(type:elite)", "message": "Only in an Elite formation" } }
```

A slot-tag effect (validator 2.2.0) makes the slot that holds the unit count as having the game slot tags in `add`: the slot offers those tags' slot options (§3.8) and `slot.is(tag:…)` reads true (expression spec §9.2). It tags the slot, not the unit, so it has no profile filter and its `when` has no `profile` scope (it has `unit`, `slot`, `group`, `contingent`, `root`, `main`, `list`, e.g. `group.is(type:elite)`). `categories` restricts which of the added tags' options are offered (§3.8, Combining). A tag the slot already has stays one tag: adding it again only adds the restriction, if the effect has `categories`.

It may appear in unit-modifier `actions` (§4), option `effects` (§6), group `effects` (§7), slot `effects` (§7, §7.1, slots a special rule or slot option adds included) and list choice values' `effects` (§3.7), and applies while the unit is in the slot and the effect is in force (its `when` true, its option picked, its choice value picked). It may **not** appear in a slot option's `effects` (§3.8). Its `when` should not read `slot.is(tag:…)` of a tag it adds itself.

It is for rules such as "while this sub-faction is taken, units in an Elite formation may each take one Honour option, as if they filled a Prime slot", written as the second effect above on a unit modifier of the sub-faction (`examples/full`'s `veterans`, `honoured-heavies`).

Checks: each tag in `add` must be declared in the game's `slotTags` (an error otherwise); `add` needs at least one tag, and one listed twice is a warning; `categories` as for `tagOptions` (§3.8).

### 5.4 Special-rule effects

```json
{ "kind": "specialRule", "profiles": { "anyOf": ["infantry"] }, "rule": { "id": "fearless" } }
{ "kind": "specialRule", "remove": ["skirmisher"] }
{ "kind": "specialRule", "replace": { "from": ["skirmisher"], "to": { "id": "armoured", "value": "1" } } }
```

A special-rule effect changes the special rules of the profiles its `profiles` filter picks (every profile when left out), and of the unit's own `specialRules`. `rule` gives a rule selection, skipped where the same id and value is already held. From validator 2.5.0 it can also take rules away:

- `remove` takes every selection of those ids, whatever their value.
- `replace` takes every selection of a `from` id and gives `to` only where one was taken, so "models with X exchange it for Y" reaches exactly the models with X. The same id in `from` and `to` re-values the rule.

`rule` is optional from 2.5.0; at least one of `rule`, `remove` and `replace` is required. Within one effect they apply in the order `remove`, `replace`, `rule`. Like every effect, it acts on the rules as they stand at its step (§5.2, Order). A rule a later step gives isn't taken away, and a slot option, the last step, sees them all. Rule-driven mechanics (a rule's `grants`, §3.8, and `slots`, §7.1) follow the rules the unit holds after every step.

It may appear wherever stat effects do: option `effects`, slot-option `effects`, unit-modifier `actions`, group and slot `effects` (§7) and list choice values' `effects` (§3.7). Offered as a slot option on a tag a group gives its slots (§3.8, §5.3), it is a choice each unit of the group may make.

Checks:

- **Errors:** a `rule` or `to` id unknown where the effect is defined (the faction with its sub-faction, then the game); a `remove` or `from` id that no loaded game, faction or sub-faction defines (these only take away what a unit holds, so a game-level effect may name a faction's rule); an empty `remove` or `from`; an effect with none of the three.
- **Warnings:** a value given to a rule that isn't `configurable`; a configurable `to` with no value and no `defaultValue`; an id listed twice; a `rule` that `remove` or `from` also names.

**On the unit's weapons** (validator 2.17.0). With a `weapons` filter (a `WeaponFilter`, `{ templates? }`), the effect changes the special rules of the weapons the unit holds instead of its profiles':

```json
{ "kind": "specialRule", "weapons": { "templates": ["melee"] }, "rule": { "id": "armoured", "value": "1" } }
```

- **Which profiles.** Every profile of every weapon the unit holds as played, on any of its profiles: default gear (per model where set) and picks, less what swaps and displaced defaults take, as the gear engine counts it (§5, §6). A profile matches when its template (its own `template`, else its weapon's, §3.6) is one of `templates`; with `templates` left out every weapon profile matches. So a spear with a ranged profile and a melee one changes only on the melee profile. `matchesWeaponFilter(filter, weapon, profile)` is exported so the app matches as the checker does.
- **What changes.** Each matching weapon profile's `specialRules`, by `remove`, `replace` and `rule` as above. The change belongs to the unit: the weapon records don't change, so the same weapon on another unit is untouched, and every model of the unit that holds the weapon shows the changed profile. The unit's profiles and its own `specialRules` don't change. Equipment weapon profiles (§4.2) aren't weapons of the unit and don't change.
- **`when`** is checked once for the unit, in the scopes of the effect's place without `profile`.
- **Order.** The effect keeps its step (§5.2, Order); weapon effects on the same weapons apply in that order. Nothing else in the order reads weapon rules.
- **What reads it.** Only the display: weapon tables, exports and summaries. Rules on weapons don't count for selector `specialRules`, `grants` or `slots`, as rules on weapon records don't.
- **Where.** Wherever a special-rule effect goes, but not inside a `model` effect (§5.6). In an option's `effects` it changes every matching weapon of the unit, not only the option's own.
- **Saved lists** store nothing new.

Checks with `weapons`:

- **Errors:** `profiles` too (the effect reaches the whole unit's weapons); an empty `templates`; a `templates` id that isn't a weapon template of the game (with a hint for a unit template); `profile` in `when`. Shape: `weapons` on a special-rule effect inside a `model` effect.
- **Warnings:** a template listed twice; a `rule` or `to` whose rule has `grants` or `slots`; no weapon in reach with a profile the filter matches. In reach, loosely so the warning is never wrong: for a unit-modifier action, the weapons the units its selector may match (by `unitIds` and `roles`, named selectors resolved, among the parent's and its sub-factions' units) could hold: their `defaultGear` and every weapon an option of their upgrades gives by `weaponRefs` or a swap's `to`, references and `addUpgrade` copies included; elsewhere, every weapon of every loaded faction and sub-faction.

### 5.5 Sub-type effects

```json
{ "kind": "subType", "add": ["line"] }
{ "kind": "subType", "profiles": { "anyOf": ["sergeant"] }, "add": ["character"], "remove": ["line"] }
```

A sub-type effect (validator 2.10.0) gives or takes away sub-types, which units and profiles carry as `tags` (§3.2). `add` and `remove` are ids of the game's `subTypes`; within one effect `remove` applies first, then `add`. Without `profiles` they change the unit's `tags`; with it, the `tags` of each profile the filter picks, and its `when` may then use `profile`, checked per profile, as for a trait effect (§5.2).

- **What sees them:** later effects' `profiles` filters, selector `profiles` at their point in the order (§5.2, Order), `tag:` references and `profile.is(tag:…)`. A profile's tags count for its unit, as always (§5.1).
- **What doesn't: the gear engine.** Default gear, per-model upgrades, `excludeProfiles` and `limitBy` keep reading the tags the unit record and sub-faction unit modifiers give, so an option or group never changes which models hold gear or which options are offered.
- **Where:** unit-modifier `actions` (§4), option `effects` (§6), group and slot `effects` (§7), list choice values' `effects` (§3.7), groups' `listEffects` (§7), and from validator 2.11.0 slot options' `effects` (§3.8), with or without `profiles`. To give one model a sub-type, put the effect inside a `model` effect (§5.6).
- **In a slot option.** Slot options are the last step (§5.2, Order), so a sub-type one gives is seen by that option's later effects, by what reads the unit as it ends up (list rules, `tag:` references in other expressions, the display) and by nothing earlier: not the group's or the slot's effects, not the option's own `units` and `when` or the options the slot offers, and not the gear engine. "All models in the unit selected for this slot gain sub-type S" is `{ "kind": "subType", "add": ["s"] }` in the option's `effects`.
- **Checks:** with game `subTypes`, an unknown id is an error. Without them, tags are free text, so an id no unit or profile has as a tag is a warning, and the ids `add` gives are known to `tag:` references (expression spec §9.2). An effect with neither `add` nor `remove` is an error; an id listed twice, or both given and taken away, is a warning.

`examples/full`'s `seasoned-sergeants` (veterans) gives the Elite sub-type to a squad's sergeants only, and the game's `proven-veterans` slot option gives it to every model of a troop unit in a Prime slot.

### 5.6 Benefits for one model: `model` effects

```json
{
    "kind": "model",
    "effects": [
        { "kind": "stat", "changes": [{ "stat": "armour", "op": "add", "value": 1 }] },
        { "kind": "subType", "add": ["sergeant"] }
    ]
}
```

A `model` effect (validator 2.10.0) is for "one model in the unit, chosen by the player, gains…". It splits `count` models (default 1) off a profile into a copy of that profile, and its own `effects` change only the copy:

| Field | Meaning |
|---|---|
| `profiles` | a `ProfileFilter`: the profiles the models may come from. Left out, every profile |
| `count` | models split off, a positive whole number (default 1) |
| `name` | shown for the split-off models. Left out, the source profile's name followed by the name of what gives the effect in brackets: "Battle Construct (Lead Construct)" |
| `effects` | stat, special-rule, trait and sub-type effects (§5.2–§5.5), and from validator 2.14.0 unit-type effects (§5.7), without `profiles` (or a special-rule effect's `weapons`), applied in order to the split-off models only. Their `when` may use `profile`, meaning those models |
| `when` | whether the split happens at all, in the scopes of a stat effect's `when` without `profile` |

At its step in the order (§5.2, Order):

1. **The source** is the first profile, in record order, that the filter picks and that has a model: its live count from `composition` (§5.1), or, for a unit with one profile and no `composition`, its `modelCount` plus additional models. Only the unit record's profiles are sources, so two `model` effects on one unit always make two separate split-off profiles. If no picked profile has a model, the effect does nothing, and the app shows an issue on what gave it.
2. **A derived profile** is made: a copy of the source as it stands at that step (stats, special rules, tags and traits after every earlier effect), with the `name` above. Its id is the app's and is never saved.
3. **Its models** come from the source, whose count falls by `count` (by what it has, if fewer). This is the counting a replacing block does (§5.1): `unit.models()` and the unit's cost don't change. A source left with no models isn't shown. With several profiles and no `composition`, per-profile counts are unknown, so the derived profile shows `count` models and the source's count stays unknown.
4. **The nested `effects`** apply to the derived profile, in order.

**What sees the split-off models:** the display (the unit lists "4× Battle Construct" and "1× Battle Construct (Lead Construct)"), later effects' `profiles` filters and `profile.is(…)` (the derived profile keeps its source's type and tags, plus what its effects give), and everything that reads the unit, since what a profile holds counts for its unit (§5.1): selector `traits`, `unit.is(…)`, `count(tag:…)` and list rules.

**What doesn't: the gear engine.** Default gear, per-model upgrade counts, `excludeProfiles`, `profileId` upgrades and `limitBy` keep counting the models under their source profile, from the unit record's composition. So a split-off model keeps its gear and its share of every per-model pick, the options offered don't change, and saved gear picks stay valid. Where the app shows gear per profile, the derived profile shows its source's per-model gear.

**Saved lists** store nothing new: the split follows from the pick that gives the effect (a slot option, a group, a slot). Removing the pick removes the split.

**Where:** slot options' `effects` (§3.8), groups' `effects` and slots' `effects` (§7, slots a special rule or slot option adds included). **Not** unit-modifier `actions`, option `effects`, list choice values or `listEffects`: a split every unit of a kind always has belongs on the unit record as a profile and a composition block.

**Checks:**

- **Errors (shape):** a nested effect with `profiles`; a nested special-rule effect with `weapons` (validator 2.17.0; the split-off model keeps its gear under its source profile); a nested `model`, `slotTag`, `slot` or `allowedRoles` effect; a `count` that isn't a positive whole number; a `model` effect anywhere but the three places above.
- **Errors:** no nested effects; a blank `name`; `profile` in the `model` effect's own `when`; what the nested effects get wrong, checked as those effects are anywhere.
- **Warnings:** `profiles` values matching no unit type or sub-type (as on every profile filter).

Traits and sub-types the nested effects give are known to `trait:` and `tag:` references, as other effects' are.

"Only for a unit made entirely of vehicle models with trait F" is the selector idiom in §8, so `examples/full`'s `lead-construct` (game slot options) pairs one with a `model` effect. It is offered on `standard-core`'s heavy Prime slot, e.g. to a Clockwork Guild `construct-pack`.

### 5.7 Unit-type effects

```json
{ "kind": "unitType", "replace": { "from": ["infantry"], "to": "construct" } }
{ "kind": "unitType", "profiles": { "anyOf": ["infantry"] },
  "replace": { "from": ["infantry"], "to": "construct" },
  "when": { "if": "profile.is(trait:field-army)", "message": "Only Field Army models" } }
```

A unit-type effect (validator 2.14.0) is for "models of type A replace type A with type B". A unit has a `type` and each profile may have its own, which replaces the unit's for that profile (§5); the effect changes them. `replace.from` lists ids of the game's `unitTypes`, and `replace.to` is one: every model whose type is one of `from` gets `to`, and other models keep theirs.

- **Without `profiles`:** the unit's own `type` becomes `to` if it is one of `from`, and so does each profile's own `type` that is one of `from`; profiles without their own `type` follow the unit's. It acts on the whole unit, so its `when` has no `profile` scope.
- **With `profiles`:** each profile the filter picks (matched on its type and tags as they stand at this step) and, with a `when`, where the condition holds on that profile, whose type (its own or the unit's) is one of `from`, gets its own `type` set to `to`. Its `when` may use `profile`, checked per profile as for a trait effect (§5.2), so a condition on the model's traits goes there.
- **The unit's type follows its profiles:** when the effect changed some profile and every profile then has type `to`, the unit's own `type` becomes `to` and the profiles' own `type` equal to it is dropped, so a unit whose models all changed is a unit of type `to`, not of both types. A unit whose models partly changed holds both, as a unit with mixed profile types does.
- **A unit without profiles** is matched by its own type and tags, and the effect acts on its `type`.
- **Inside a `model` effect** (§5.6), without `profiles`: the split-off model's type becomes `to` if it is one of `from`.

**What sees it:** later effects' `profiles` filters and selector `profiles` at their point in the order (§5.2, Order), so put an effect that picks the models by their old type before it; `type:` references (`profile.is(type:…)`, `unit.is(type:…)` and container `count(type:…)`, which match a unit when its own type or any profile's is the id); `model` effects, whose split-off model copies its source's type; and the display, which shows the new type and its `description`. **The gear engine** (default gear, per-model upgrades, `excludeProfiles`, `limitBy`) reads the unit record and sub-faction unit modifiers, as for sub-types (§5.5): a unit-type effect in a unit modifier is part of the resolved faction unit and the gear engine sees it, while one at a later step never changes which models hold gear or which options are offered. **Not changed:** the unit's `role` (and so the slots it may fill), its profiles' `template` and stats, its sub-types and traits.

**Where:** wherever a sub-type effect goes (§5.5): unit-modifier `actions` (§4), option `effects` (§6), group and slot `effects` (§7), list choice values' `effects` (§3.7), groups' `listEffects` (§7), slot options' `effects` (§3.8, the last step, so earlier steps don't see it) and inside a `model` effect (§5.6).

**Checks:**

- **Errors:** a `from` or `to` id that isn't one of the game's `unitTypes` (with a hint); an empty `from`; `profile` in `when` without `profiles`, outside a `model` effect. Shape: a missing `replace`, `from` or `to`, and `profiles` inside a `model` effect.
- **Warnings:** `to` also in `from` (those models keep their type); an id listed twice in `from`; and the checks on every profile filter (§5).

`examples/full`'s `iron-drill` (siege-doctrine) turns every Infantry model of a unit with the Field Army trait into a Construct. `docs/proposals/unit-type-effects.md` gives the reasoning.

## 6. Upgrades and options

A unit's upgrades hold options or references to faction upgrades, and may use `restrictions`, `replaces`, `limitBy`, `swaps` and `profileId`:

- `perModel` has a type and may use `max`, `everyX`, `count` and `excludeProfiles`. The type sets the upgrade's pick **cap** (picks counted by amount, shared by all its options):
    - `single`: `perModel.max` if given, else the unit's model count. A plain `single` upgrade is one choice.
    - `multiple`: `perModel.max` (default 1); the same option may be picked repeatedly.
    - `every`: one per counted model, applied to all of them when picked.
    - `some`: up to one per counted model; `perModel.max` is ignored.
    - `one-in-x`: `count × floor(counted models / everyX)`; `everyX` is required, `count` defaults to 1. `count` (validator 1.9.0) is for "for every five Models, up to two Models may each …": `{ "type": "one-in-x", "everyX": 5, "count": 2 }`. Checks: `count` on any other type is an error, as is a `count` that isn't a whole number of at least 1; `count: 1` is a warning (the default).

  Counted models respect `profileId` and `excludeProfiles`.
- `multiSelect` (boolean, default false) lets an upgrade's options be held together (checkboxes). Without it `single` / `every` upgrades are a single choice; `multiple` / `some` upgrades hold several picks regardless. A multi-select upgrade at its cap drops its earliest pick for a new one; at a cap of 1 the options take turns.
- **Upgrade `min`** (validator 2.19.0): the fewest picks the upgrade must hold, a number or an expression in the upgrade's scopes, rounded down. With fewer, the unit has a list issue and the list is invalid; nothing is picked automatically.
    - **Counted:** non-default picks by amount, except that a pick of a `single` or `every` upgrade counts once (`picksTowardsMin`).
    - **Not applied** while the upgrade's `when` is false, while another pick `replaces` it, or while no model can take it. It is lowered to the upgrade's own `perModel` cap at the unit's size.
    - **Still applied** when `restrictions`, `limitBy`, missing swap gear, an option's `when` or a gear lock stands in the way of a pick.
    - It belongs to the unit's upgrade: a shared upgrade's `min` isn't read through a reference, while an `addUpgrade` copy keeps it. On a mirror it isn't read.
    - One that can't be worked out counts as unmet (expression spec §11).
    - Checks (warnings): on a mirror; `min: 0`; a fixed `min` above what the upgrade can hold (1 for `every` and a plain `single`, `perModel.max` for `multiple` and a multi-select `single`) or, on an upgrade without references, above the number of options besides the default for a `single` one, or with no option besides the default for any type.
- **Upgrade `max` and option `max` are deprecated** (validator 2.19.0): no app reads them, setting one is a warning, and validator 3.0.0 removes them. Cap picks with `perModel` and `limitBy`. "Up to two, repeats allowed" is `perModel: { "type": "multiple", "max": 2 }` with `multiSelect: true`; a capped exchange adds `limitBy` on the gear being swapped and `swaps` on the options.
- **Shared option lists and clashes:** an upgrade can pull in a shared faction upgrade's options by reference (e.g. a universal "Officer Gear" list). When an id appears more than once, the **upgrade's own option wins** over a shared one (a General's free Rifle, not the officer list's 5pt Rifle, which no player would take), and **between shared upgrades the one referenced first wins**, which the checker warns about since it's probably a mistake. The hidden options aren't offered; the Data Editor shows under each reference what it hides and why. Ids therefore stay plain (`rifle`), and editing a shared list can never break another unit's upgrade. A sub-faction can add options to a shared list with `addOptions` (§4.3) instead of replacing it.
- Option and unit **costs are resource maps**.
- Upgrades may have `when` and `min`; options `when`.
- **Options may have `effects`**, stat or special-rule effects applied to the unit while picked (armour plating: +1 armour).
- **Upgrade `swapFrom`** (`{ kind, id, count? }`, `count` defaults to 1, must be positive): each pick of any option of the upgrade removes `count` of that gear from the profile that holds it (`profileId`, or the unit at large), up to what is held, in addition to giving the option's own `weaponRefs` / `equipmentRefs`. The new gear comes only from the option's refs. Unlike option-level `swaps: [{ from, to }]`, which name both sides and so belong to one option, `swapFrom` sits on the upgrade and covers every option, including those reached through an UpgradeReference to a shared faction upgrade, whose list replaces different gear in different units. An option with its own `swaps` uses those instead; the `default` option is never affected. Checks: `id` exists in the faction's weapons/equipment (sub-faction merging respected), `count` is positive; warnings if every option is the default or the unit holds the gear neither in `defaultGear` nor in a default option, unless the upgrade's `restrictions.required` names it (validator 1.7.0): the gear then comes from an earlier pick, and the swap applies only once it is held. Gear only elsewhere on the unit doesn't count as held, since gear is filed per profile (below): the warning then says whether it is the unit's at large while the upgrade has a `profileId`, or on a profile while the upgrade has none, and which `profileId` to add. Example: `perModel: { type: "one-in-x", everyX: 5 }`, `swapFrom: { kind: "weapon", id: "pistol" }`, options `none` plus `{ "id": "pistols-list", "target": "pistols-list" }`.
- **Where gear is filed.** Every piece of gear a unit holds is on one profile or the unit's at large: a `defaultGear` entry's under its `profileId`, a pick's under its upgrade's. Without a `profileId` it is the unit's at large, except on a unit with exactly one profile, where it is that profile's. `swapFrom` and option `swaps` take gear only from where their own upgrade files it: an upgrade with a `profileId` can't take gear that is the unit's at large, nor one without it gear on a profile. `restrictions` and `limitBy` count gear wherever it is filed, unless the condition has `profiles`.
- **Option `swaps`** (`[{ from, to }]`): each pick of the option takes one `from` off the profile that holds it and gives one `to`. `from` is a gear ref or (validator 1.7.0) a non-empty list of gear refs, each listed once: a pick then takes one of every listed gear and gives a single `to`, and the picks are capped by the scarcest `from` held, so a pick never takes some of them only ("pistol and sword for one pair of twin blades"). Checks: every `from` and the `to` exist; a `from` list is not empty and names no gear twice. The checker doesn't check that the unit holds a `from` by default (the option may follow another pick), nor that it is filed where the swap takes it from (a known gap, on hold: `docs/proposals/swap-reach-checks.md`). A sub-faction's `lockGear` (§4.5) can lock picks that take some gear, through `swapFrom`, `swaps`, a displaced `default` or `replaces`.
- **Upgrade `mirrorOf`** (validator 1.8.0): the id of a sibling unit upgrade (its **source**) whose pick this upgrade (the **mirror**) always copies: the same option id, never chosen by the player, with the amount set by the mirror's own `perModel` and `profileId`. It expresses "every model takes the same item" across profiles, since gear is filed per profile and an upgrade only gives to and swaps from its own profile. Cost is per pick, so each profile pays for its own models. Only on unit upgrades, not on faction upgrades. Checks (errors): the source exists in the same unit and isn't the mirror itself; the source has no `mirrorOf` (no chains, hence no cycles); the two have different `profileId`s; their option id sets, with UpgradeReferences expanded, are equal; their `default`s are equal; the mirror's `perModel.type` is `every` or `single`; neither `replaces` the other. Warnings: `multiSelect` differs from the source's; the mirror has `restrictions` (upgrade or reference) or `limitBy`, which could block the copy. Sub-faction `addUpgrade` copies and `grantedBy` don't interact with it: added copies come from faction upgrades, which can't mirror, and a source must be one of the unit's own upgrades.
- **Gear notes** (validator 1.11.0): a short text shown to players next to one use of a piece of gear rather than on its record, for a weapon mounted in different places on different units ("Turret mounted" on one vehicle, "Hull mounted" on another) while it keeps one id. A `defaultGear` entry's `note` is shown next to that gear. An upgrade's `gearNote` is shown next to every gear its picks give: its options' `weaponRefs` / `equipmentRefs` and swap `to`s, including the `default` option's and those of options reached through an UpgradeReference. So a shared faction upgrade can stay note-free while each unit's referencing upgrade gives the mount for that unit; when both have one, the referencing upgrade's wins. A faction upgrade's own `gearNote` goes with its sub-faction `addUpgrade` copies. Notes are for display only: restrictions, `limitBy`, `swapFrom`, swap `from` and `count` / `has` in expressions still match and count gear by kind and id, and a swap's `to` takes the note of the upgrade it is in, not the note of the gear it removes. There is no note on a single ref; gear in two places at once takes a note naming both, or is split into separate default gear entries or upgrades. Checks (warnings): an empty note; a `gearNote` on an upgrade none of whose options (references expanded) give gear. See `walker`, `gun-team`, `carrier` (the same rifle in two places, and a `pintle-weapon` exchange) and `trooper-sidearm` (a shared list) in `examples/full`.

    ```json
    "defaultGear": [{ "kind": "weapon", "id": "cannon", "note": "Turret mounted" }],
    "upgrades": {
        "hull-weapon": {
            "id": "hull-weapon",
            "name": "Hull weapon",
            "gearNote": "Hull mounted",
            "perModel": { "type": "single" },
            "default": "machine-gun",
            "options": {
                "machine-gun": { "id": "machine-gun", "name": "Machine gun", "cost": { "points": 0 }, "weaponRefs": ["machine-gun"] },
                "flamer": { "id": "flamer", "name": "Flamer", "cost": { "points": 10 }, "weaponRefs": ["flamer"] }
            }
        }
    }
    ```
- **Sub-choices** are shared records (game or faction `subChoices`) that options list by id, so a weapon's mount is defined once:

    ```json
    // game.json
    "subChoices": {
        "mount": {
            "id": "mount",
            "name": "Mount",
            "default": "fixed",
            "values": {
                "fixed": { "id": "fixed", "name": "Fixed" },
                "turret": { "id": "turret", "name": "Turret", "costMultiplier": { "points": 2 } }
            }
        }
    }
    // faction option
    "mounted-cannon": { "id": "mounted-cannon", "name": "Mounted cannon", "cost": { "points": 20, "slots": 2 },
                        "weaponRefs": ["cannon"], "subChoices": ["mount"] }
    ```

    `costMultiplier` is per resource, so a turret can double points but leave slots alone. Expressions read the value with `option.choice(mount)`.

## 7. Groups (formations, retinues, teams)

```json
"armoured-spearhead": {
    "id": "armoured-spearhead",
    "name": "Armoured Spearhead",
    "type": "reserve",
    "slots": [{ "roles": ["transport"], "repeat": { "max": 3 } }],
    "max": "1 + floor(root.count(role:troop) / 2)",
    "requires": [{ "units": { "roles": ["troop"] }, "count": 2, "scope": "root" }],
    "requirementText": "Needs two Troop units in its Core Formation"
}
```

- `type` is a game group type.
- **Slots** have `roles` (one or more, which a sub-faction's `slotRoleChanges` may change in its contingent, §4.4), optional `tags` (e.g. `prime`), `tagOptions` (validator 2.2.0: which categories of a tag's slot options the slot offers, §3.8), `required` (compulsory slots), `units` (a `UnitSelector`), `when`, `unitWhen` (validator 2.6.0, below), and **`repeat`**: the slot may be added more than once, each copy holding one unit. That covers a team of vehicles (`{ "min": 1 }`) and optional slots.
- `requires[].scope` is `contingent` (default) or `root`.
- Groups may have `when`, `min` and `max`. `min` makes a group mandatory, e.g. a required veteran formation.
- **`effects`** (validator 1.2.0): stat, special-rule, trait and slot-tag (§5.3) effects applied to every unit in the group, including units in slots a slot option adds. "Every unit in this group gains the Gun Line trait" is `"effects": [{ "kind": "trait", "add": ["Gun Line"] }]`. Each effect may carry `profiles` (stat, special-rule and, from validator 2.9.0, trait effects) and `when`.
- **`unitWhen`** (validator 2.6.0) on a slot is a condition on the unit filling it, in the scopes `unit`, `slot`, `group`, `contingent`, `root`, `main` and `list`.
    - It is evaluated live against the unit as configured: its options' effects and gear included, before the group's effects, the same point as the live check of `units`. While false, it is an issue on the slot.
    - It doesn't filter the units offered for the slot on their current state. Those are judged by role and `units` on the unit as its records give it plus list choice values, because upgrades are picked only once the unit is placed.
    - An app may instead judge `unitWhen` optimistically when offering units, counting any gear, trait or rule that one of the unit's options could give as held. It may hide a unit that fails even then, since no choice can make it qualify, and mark one that passes but doesn't meet the condition yet (for example with the message). A unit already in the slot is still judged live, and stays with an issue while false.
    - This is how "units of a second role may fill this slot only with some gear" is written: `{ "roles": ["officer", "heavy"], "unitWhen": { "if": "unit.is(role:officer) or unit.has(weapon:cannon)", "message": "…" } }`. The slot grants as its first granting role (§3.3), whichever role fills it.
    - Checks: the expression in those scopes, and a message. A condition that never reads `unit` is a warning.
- **`addedSlotRoles`** (validator 2.6.0) on a group limits the roles that the `slot` effects (§3.8) of slot options picked in the group's slots may add.
    - Each effect's `roleChoices` is narrowed to the listed roles, and an option left with none isn't offered. A pick of one that is already made is an issue.
    - `[]` allows no slot-adding options; left out, there is no limit. Options without a `slot` effect are unaffected.
    - Checks: game roles; a role listed twice and a role no loaded slot option's `roleChoices` holds are warnings.
- **`listEffects`** (validator 2.7.0) on a group is a list of `{ units?, scope?, effects }`. While the group is in the list, each entry's `effects` (stat, special-rule, trait and slot-tag effects, as on a list choice value, §3.7) apply to every unit in reach that matches `units`.
    - **Reach:** `scope: "list"` (default) is every unit in the list, in every contingent, allies included; `"contingent"` is the group's contingent. The group's own units are included when they match.
    - **When:** they apply right after list choice value effects (§5.2). `units` sees the resolved faction unit, as a choice value's does. An effect's `when` has the usual effect scopes and sees the unit's own slot and group.
    - **Rule ids** resolve where the group is defined.
    - **Checks:** as for a choice value's effects (stat ids, special-rule ids, trait effects, slot-tag effects, `when` expressions, profile filters) and the selector, whose `unitIds` may name any loaded faction's units. An entry with no effects is a warning.

### 7.1 Slots filled from elsewhere

Validator 1.3.0. Some rules add a slot that units from another faction, or from other sub-factions of the contingent's faction, may fill: "this slot may hold any unit from another regiment", "this slot may hold one Battle Construct from the Clockwork Guild". Such a slot has a **`source`**:

```json
{
    "roleChoices": ["troop", "support", "heavy"],
    "source": { "faction": "field-army", "subFactions": "any" },
    "units": { "exclude": [{ "traits": ["Veterans"] }, { "profiles": { "anyOf": ["Unique"] } }] },
    "effects": [{ "kind": "trait", "replace": { "from": ["Field Army", "Disciplined"], "to": "Veterans" } }]
}
```

- **Several factions** (validator 2.8.0). `source` may instead be a non-empty list of such objects: "units come from faction A or faction B, in any combination". The slot offers every entry's units, and each unit filling it may come from any entry, so copies of a `repeat` slot, or the slots a `count` adds, mix freely. A list of one means the same as the object form. An entry may take its own **`units`**, which narrows that entry only (its `unitIds` are that entry's units); the slot's `units` applies to every entry, and both must match. Example (`mixed-levy` in `examples/full`):

    ```json
    "source": [
        { "faction": "field-army", "units": { "roles": ["support"] } },
        { "faction": "clockwork-guild", "units": { "unitIds": ["siege-construct"] } }
    ]
    ```

    One trait effect changes units from every entry: `{ "kind": "trait", "replace": { "from": ["Field Army", "Foundry"], "to": "Levy" } }`. Consumers read either form through `slotSources(source)`, which returns a list.
- **`source.faction`** is any faction of the game, possibly from another source, and may be the contingent's own. **`source.subFactions`** adds units of that faction's sub-factions, whether or not the contingent took them: `"any"` for every one loaded, or a list of ids. Left out, only the faction's own units are offered (not its sub-factions', and not the contingent's).
- **Picking units.** The slot's `units` selector picks among the source's units, so a rule written as "any unit except…" needs no list of ids and keeps working as units are added. Its `unitIds` are the source's units (any entry's, for a list); named selectors (`"@name"`) are the slot owner's, as everywhere. The selector sees only each unit's own `traits`, before any unit modifier or effect. The group's own `units` doesn't apply to the slot. Use `exclude` (§8) for "not…" conditions.
- **The unit keeps its own records.** Its gear, special rules, upgrades and composition are the ones its home faction (and home sub-faction) defines, already checked there. Its home sub-faction's unit modifiers don't come along; the contingent's sub-faction unit modifiers apply as to any unit of the contingent, and the slot may be filled even though the unit isn't of the contingent's faction.
- **`effects`** on the slot (stat, special-rule, trait and slot-tag effects) apply to the unit in it, after the group's `effects`, which apply too. A trait effect is how a rule like "its faction trait becomes Veterans" is written. Their special rules resolve where the slot is defined.
- **Where it can appear:** a group's `slots` (with `roles`), a slot option's `slot` effect, and a special rule's **`slots`**: slots each unit with the rule adds to its group, once per unit ("when a model with this rule is in a group, add a slot…"). A slot a mechanic adds has `roleChoices` (at least one), optional `units`, `source` and `effects`.
- **`count`** (validator 2.4.0): a slot option's `slot` effect may take `count`, a whole number of 1 or more (default 1): how many such slots the option adds to the group, each holding its own unit. With several `roleChoices` the player picks one role, which all of them take. "Add three Support slots" is `{ "kind": "slot", "roleChoices": ["support"], "count": 3 }`. A slot option has at most one `slot` effect; group slots and a special rule's `slots` (already a list) take no `count`.

The checker reports an unknown `source` faction or sub-faction (a sub-faction must have the source faction as its parent), and `unitIds` that aren't among the source's units, and checks the slot's effects like any effect. For a list of sources (validator 2.8.0) it checks each entry the same way, at `source/<index>`, and also reports: an empty list (a shape error); a faction listed in two entries (an error: list it once, with every sub-faction it brings in); an entry's `unitIds` that aren't among that entry's units (an error); and a slot `unitIds` entry naming units of two entries (a warning, since either may fill the slot). A slot option with more than one `slot` effect is a warning: only the first is used, and `count` is the way to add several slots.

## 8. Selectors

```json
"selectors": {
    "line-troops": {
        "id": "line-troops",
        "name": "Line troops",
        "description": "Troop units with an Infantry profile",
        "match": { "roles": ["troop"], "profiles": { "anyOf": ["infantry"] } }
    }
}
```

Named `UnitSelector`s, referenced in expressions as `@line-troops`. They live in factions, sub-factions and the game.

**Typed selector fields accept them too:** group and slot `units`, `requires[].units`, unit modifier `selector`, and `units` on `resourceCap` / `count` list rules take either an inline `UnitSelector` or `"@name"`, so one definition serves expressions and typed rules:

```json
"requires": [{ "units": "@line-troops", "count": 2, "scope": "root" }]
```

A named selector's own `match` is always inline, so selectors can't refer to each other.

**`traits`** (validator 1.2.0) matches a unit with any of the listed traits, case-insensitively: `{ "traits": ["Field Army"] }`. A trait no unit has or is given is a warning. Profile filters don't match traits; use `when: unit.is(trait:…)` on an effect instead.

**`specialRules`** (validator 2.5.0) matches a unit when it or one of its profiles holds any of the listed rule ids, with any value: `{ "specialRules": ["skirmisher"] }`. It sees the unit's rules at the selector's point in the order, as `traits` sees its traits (§5.2): a group's and its slots' `units` before the group's effects, a slot option's `units` before slot-option effects, a sourced slot's `units` only the unit's own rules. A rule id no loaded game, faction or sub-faction defines is a warning.

**`exclude`** (validator 1.3.0) lists units to leave out: a unit matching any entry doesn't match the selector. Each entry takes `unitIds`, `roles`, `traits`, `profiles` and `specialRules`, all of which must match, like a selector. `{ "exclude": [{ "traits": ["Veterans"] }, { "profiles": { "anyOf": ["Unique"] } }] }` is "not a Veterans unit, and no Unique model": unlike `profiles.noneOf`, which matches a unit with *some* profile outside the list, an excluded `profiles.anyOf` leaves out a unit with *any* matching profile.

**"Made entirely of."** An excluded `profiles.noneOf` leaves out a unit with *some* profile outside the list, so it matches units whose every profile is in it. "Only for a unit made entirely of vehicle models with the Foundry trait" is:

```json
"units": { "traits": ["Foundry"], "exclude": [{ "profiles": { "noneOf": ["vehicle"] } }] }
```

`traits` is "every model" here when the trait is the unit's (on the record, or given without `profiles`), since every profile holds the unit's traits. A trait only some profiles hold can't be required of every profile: a profile filter matches type and tags, not traits.

## 9. Expressions in data

Expressions appear only in `when.if`, `min`, `max` (a composition block's `max` too, validator 1.10.0), `limit.max`, `repeat.max` and cost values (see the expression spec §3). Examples from the example sources:

| Where | Expression |
| --- | --- |
| Heavy formation `when` | `list.limit(points) >= 1000` |
| Defensive-only option `when` | `choice(stance) == defensive` |
| Reserve formation `max` | `1 + floor(root.count(role:troop) / 2)` |
| Sub-faction stat effect `when` | `contingent.count(@line-troops) >= 3` |
| Extension unit `limit.max` | `1 + floor(contingent.count(unit:squad) / 2)` |
| Count rule `max` | `1 + floor(list.count(formation:core) / 2)` (using the game's words for `group`) |

## 10. Example lists and validation

A source may list example lists in its manifest's `examples`: a list plus `expect: "valid"` or the issues it must raise. The list format belongs to the Force Org app; the validator accepts the manifest field but doesn't read the files.

The checker validates:

- the schema;
- ids equal keys and every reference resolves (game vocabulary, templates and stat keys, gear, upgrades, sub-choices, parents, overrides and slot sources);
- expressions (expression spec §12) and lint (§13);
- the example lists (by the app, not the validator).

Results:

- **Errors** keep that game or faction from loading and appear in a source report; **lint findings** are warnings.
- The same checker ships as a CLI (`fo-validate`) and a GitHub Action for data repos to run as CI checks, so nothing broken can merge.
