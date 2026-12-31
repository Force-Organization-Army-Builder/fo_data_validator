import type { Upgrade } from '../types';
import {
    expandOptions,
    ownSource,
    type CopiedFrom,
    type SharedUpgrades,
} from './upgrade_options';

/*
 * What `unit.picks(upgrade:…)` and `profile.picks(upgrade:…)` count
 * (validator 2.18.0, expression spec §10.1): what was chosen, never the gear
 * held. The app's scope views answer the verb through this, so a pick matches
 * an `upgrade:` reference the same way everywhere.
 */

/** upgrade id → its picks, default option included, as the app keeps them */
export type UpgradePicks = Readonly<
    Record<
        string,
        ReadonlyArray<{ option: string; amount: number }> | undefined
    >
>;

/**
 * How many picks count towards an upgrade's `min` (validator 2.19.0): its
 * non-default picks, by amount, except that a pick of a `single` or `every`
 * upgrade counts once (an `every` pick's amount is the number of models).
 * `picks` are the upgrade's own, without those of options no longer offered.
 */
export function picksTowardsMin(
    upgrade: Pick<Upgrade, 'default' | 'perModel'>,
    picks: UpgradePicks[string]
): number {
    const { type } = upgrade.perModel;
    const once = type === 'single' || type === 'every';
    return (picks ?? [])
        .filter(
            ({ option, amount }) => option !== upgrade.default && amount > 0
        )
        .reduce((total, { amount }) => total + (once ? 1 : amount), 0);
}

/**
 * The most `picksTowardsMin` can reach at any unit size: 1 for `every` and a
 * plain `single`, `perModel.max` where the type reads it, else no limit
 */
export function mostPicks(
    upgrade: Pick<Upgrade, 'multiSelect' | 'perModel'>
): number {
    const { type, max } = upgrade.perModel;
    switch (type) {
        case 'every':
            return 1;
        case 'single':
            return upgrade.multiSelect ? (max ?? Infinity) : 1;
        case 'multiple':
            return max ?? 1;
        case 'some':
        case 'one-in-x':
            return Infinity;
    }
}

/**
 * How many non-default picks of a unit match every one of `refs`, the upgrade
 * ids of the call's `upgrade:` references, by amount.
 *
 * A pick matches an id when its upgrade has that id, when its upgrade is an
 * `addUpgrade` copy of the faction upgrade with that id (`copiedFrom`, by
 * default the upgrade's own id), or when its option was reached through a
 * reference whose `target` is that id. An upgrade's own option hides a shared
 * one of the same id, so picking it doesn't match the shared list.
 *
 * `upgrades` are the unit's upgrades as played (`addUpgrade` copies included),
 * `factionUpgrades` the resolved faction upgrades (sub-factions' `addOptions`
 * applied) and `selections` the picks gear is counted from, with each
 * `mirrorOf` upgrade holding what its source leaves it: a mirror counts as an
 * upgrade of its own. With `profileId` (the `profile` scope) only upgrades of
 * that profile count; without it, all of the unit's. Picks of an option the
 * upgrade no longer offers don't count. Never mutates the inputs.
 */
export function countPicks(
    upgrades: Readonly<Record<string, Upgrade>>,
    factionUpgrades: SharedUpgrades,
    selections: UpgradePicks,
    refs: ReadonlyArray<string>,
    {
        profileId,
        copiedFrom = ownSource,
    }: { profileId?: string; copiedFrom?: CopiedFrom } = {}
): number {
    let total = 0;
    for (const upgrade of Object.values(upgrades)) {
        if (profileId !== undefined && upgrade.profileId !== profileId)
            continue;
        const picks = selections[upgrade.id];
        if (!picks?.length) continue;

        const options = expandOptions(upgrade, factionUpgrades);
        const source = copiedFrom(upgrade);
        for (const { option, amount } of picks) {
            if (option === upgrade.default || amount <= 0) continue;
            const offered = options.get(option);
            if (!offered) continue;
            const matches = refs.every(
                (id) => id === upgrade.id || id === source || id === offered.via
            );
            if (matches) total += amount;
        }
    }
    return total;
}
