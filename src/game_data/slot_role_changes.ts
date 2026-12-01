import type { SubFaction } from '../types';

/*
 * A sub-faction's `slotRoleChanges` (validator 2.15.0, data schema spec
 * §4.4): the roles of the slots in its contingent's groups, changed. Consumers
 * read a slot's roles through this wherever they decide what fills it, what it
 * grants and which slot options it offers, so the app and the checker agree.
 */

/**
 * A slot's roles after the changes of the contingent's sub-factions that reach
 * a group of type `groupType`. Each role in a change's `from` becomes its `to`,
 * in place, and a role then listed twice is kept at its first place. Every
 * change applies to the roles given, so changes never chain. When two changes
 * turn one of the slot's roles into different roles, the first (in the order
 * given, the sub-faction merge order) wins and the role is in `conflicts`.
 * Returns `roles` itself when nothing changes. Never mutates the inputs.
 */
export function changedSlotRoles(
    roles: ReadonlyArray<string>,
    groupType: string,
    subFactions: ReadonlyArray<Pick<SubFaction, 'slotRoleChanges'>>
): { roles: ReadonlyArray<string>; conflicts: Array<string> } {
    const to = new Map<string, string>();
    const conflicts = new Set<string>();
    for (const sub of subFactions) {
        for (const change of sub.slotRoleChanges ?? []) {
            if (change.groupTypes && !change.groupTypes.includes(groupType))
                continue;
            for (const role of change.replace.from) {
                if (!roles.includes(role)) continue;
                const before = to.get(role);
                if (before === undefined) to.set(role, change.replace.to);
                else if (before !== change.replace.to) conflicts.add(role);
            }
        }
    }
    if (!to.size) return { roles, conflicts: [] };
    const changed = [...new Set(roles.map((role) => to.get(role) ?? role))];
    return { roles: changed, conflicts: [...conflicts] };
}
