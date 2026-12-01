import { swapFromRefs } from './schema';
import type {
    FactionUpgrade,
    GearRef,
    LockGearAction,
    Option,
    Upgrade,
} from '../types';

/*
 * A sub-faction's `lockGear` unit-modifier actions (validator 2.16.0, data
 * schema spec §4.5): which options of a unit's upgrades would take locked gear
 * off the unit, so they aren't offered and a pick of one is a list issue. The
 * app and the checker both read locks through this, so they agree.
 */

/** What `lockedGearOptions` reads of a `lockGear` action */
export type GearLock = Pick<LockGearAction, 'gear' | 'except'>;

/** upgrade id → option id → the locked gear a pick of that option would take */
export type LockedGearOptions = Record<string, Record<string, Array<GearRef>>>;

type Expanded = Map<string, { option: Option; via?: string }>;

const gearKey = (ref: GearRef) => `${ref.kind}:${ref.id}`;

/* the upgrade's options, references pulled in: its own win, then the shared upgrade referenced first */
function expandOptions(
    upgrade: Upgrade,
    factionUpgrades: Readonly<Record<string, Pick<FactionUpgrade, 'options'>>>
): Expanded {
    const options: Expanded = new Map();
    for (const entry of Object.values(upgrade.options))
        if (!('target' in entry)) options.set(entry.id, { option: entry });
    for (const entry of Object.values(upgrade.options)) {
        if (!('target' in entry)) continue;
        for (const option of Object.values(
            factionUpgrades[entry.target]?.options ?? {}
        ))
            if (!options.has(option.id))
                options.set(option.id, { option, via: entry.target });
    }
    return options;
}

/* the gear a pick of the option gives: its refs and its swaps' `to` */
function gives(option: Option | undefined): Map<string, GearRef> {
    const given = new Map<string, GearRef>();
    if (!option) return given;
    const add = (ref: GearRef) => given.set(gearKey(ref), ref);
    option.weaponRefs?.forEach((id) => add({ kind: 'weapon', id }));
    option.equipmentRefs?.forEach((id) => add({ kind: 'equipment', id }));
    option.swaps?.forEach((swap) => add(swap.to));
    return given;
}

/**
 * The options of a unit's upgrades that the given locks lock, with the locked
 * gear each would take. A non-default option takes gear when its upgrade's
 * `default` option gives it (picking another displaces it), when its upgrade
 * `replaces` a sibling whose `default` option gives it, through its upgrade's
 * `swapFrom` (when it has no `swaps` of its own) or through its own `swaps`;
 * gear it gives back itself (refs or a swap's `to`) it doesn't take. The
 * default option is never locked.
 *
 * A pick is exempt from a lock when its upgrade, or the faction upgrade an
 * `addUpgrade` copy was made from (`copiedFrom`, by default the upgrade's own
 * id), or the faction upgrade a reference pulled the option from, is in the
 * lock's `except`; a mirror is exempt when its source is. Mirrors are never
 * picked by the player, so what a mirror's options would take is reported on
 * its source's options of the same id, and mirrors have no entry.
 *
 * `upgrades` are the unit's upgrades as played (`addUpgrade` copies included)
 * and `factionUpgrades` the resolved faction upgrades references read. Options
 * without a lock have no entry. Never mutates the inputs.
 */
export function lockedGearOptions(
    upgrades: Readonly<Record<string, Upgrade>>,
    factionUpgrades: Readonly<Record<string, Pick<FactionUpgrade, 'options'>>>,
    locks: ReadonlyArray<GearLock>,
    {
        copiedFrom = (upgrade) => upgrade.id,
    }: { copiedFrom?: (upgrade: Upgrade) => string | undefined } = {}
): LockedGearOptions {
    const result: LockedGearOptions = {};
    if (!locks.length) return result;

    const expanded = new Map<string, Expanded>();
    const optionsOf = (upgrade: Upgrade) => {
        let options = expanded.get(upgrade.id);
        if (!options) {
            options = expandOptions(upgrade, factionUpgrades);
            expanded.set(upgrade.id, options);
        }
        return options;
    };
    const defaultGives = (upgrade: Upgrade | undefined) =>
        upgrade?.default
            ? gives(optionsOf(upgrade).get(upgrade.default)?.option)
            : new Map<string, GearRef>();

    const add = (upgradeId: string, optionId: string, refs: Array<GearRef>) => {
        const options = (result[upgradeId] ??= {});
        const held = (options[optionId] ??= []);
        for (const ref of refs)
            if (!held.some((h) => gearKey(h) === gearKey(ref)))
                held.push({ kind: ref.kind, id: ref.id });
    };

    for (const upgrade of Object.values(upgrades)) {
        const source = upgrade.mirrorOf
            ? upgrades[upgrade.mirrorOf]
            : undefined;
        const names = new Set(
            [upgrade, source].flatMap((u) => (u ? [u.id, copiedFrom(u)] : []))
        );
        // what displacing the defaults takes: its own, and the replaced siblings'
        const displaced = new Map(defaultGives(upgrade));
        for (const id of upgrade.replaces ?? [])
            if (id !== upgrade.id)
                for (const [key, ref] of defaultGives(upgrades[id]))
                    displaced.set(key, ref);

        for (const [id, { option, via }] of optionsOf(upgrade)) {
            if (id === upgrade.default) continue;
            const takes = new Map(displaced);
            if (option.swaps?.length) {
                for (const swap of option.swaps)
                    for (const ref of swapFromRefs(swap))
                        takes.set(gearKey(ref), ref);
            } else if (upgrade.swapFrom) {
                const { kind, id: gearId } = upgrade.swapFrom;
                takes.set(gearKey(upgrade.swapFrom), { kind, id: gearId });
            }
            for (const key of gives(option).keys()) takes.delete(key);
            if (!takes.size) continue;

            for (const lock of locks) {
                const exempt = (lock.except ?? []).some(
                    (name) => names.has(name) || name === via
                );
                if (exempt) continue;
                const locked = lock.gear.filter((ref) =>
                    takes.has(gearKey(ref))
                );
                if (locked.length)
                    add(
                        source ? source.id : upgrade.id,
                        id,
                        locked.map((ref) => takes.get(gearKey(ref))!)
                    );
            }
        }
    }
    return result;
}
