import type { FactionUpgrade, Option, Upgrade } from '../types';

/*
 * What an upgrade offers, and the upgrade ids a pick of it goes by. Shared by
 * everything that names picks by upgrade, so one id means one thing: a
 * `lockGear` action's `except` (gear_locks.ts) and an expression's `upgrade:`
 * reference (upgrade_picks.ts).
 */

/** The resolved faction upgrades references read */
export type SharedUpgrades = Readonly<
    Record<string, Pick<FactionUpgrade, 'options'>>
>;

/**
 * Names the faction upgrade an `addUpgrade` copy was made from, for copies
 * kept under ids of their own
 */
export type CopiedFrom = (upgrade: Upgrade) => string | undefined;

/** By default an upgrade is its own source */
export const ownSource: CopiedFrom = (upgrade) => upgrade.id;

/** option id → the option, and the faction upgrade (`via`) a reference pulled it from */
export type Expanded = Map<string, { option: Option; via?: string }>;

/* the upgrade's options, references pulled in: its own win, then the shared upgrade referenced first */
export function expandOptions(
    upgrade: Upgrade,
    factionUpgrades: SharedUpgrades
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
