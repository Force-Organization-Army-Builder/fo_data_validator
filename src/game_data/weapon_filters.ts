import type {
    EquipmentWeapon,
    Weapon,
    WeaponFilter,
    WeaponProfile,
} from '../types';

/**
 * Whether a special-rule effect's `weapons` filter (validator 2.17.0) picks a
 * weapon profile: its template is the profile's own `template`, else its
 * weapon's, and it matches when `templates` is left out or names it.
 */
export function matchesWeaponFilter(
    filter: WeaponFilter,
    weapon: Pick<Weapon | EquipmentWeapon, 'template'>,
    profile: Pick<WeaponProfile, 'template'>
): boolean {
    const template = profile.template ?? weapon.template;
    return !filter.templates || filter.templates.includes(template);
}
