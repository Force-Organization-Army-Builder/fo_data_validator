import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { withAddedOptions } from '../src/game_data/added_options';
import { readSource } from '../src/game_data/read_source';
import {
    countPicks,
    mostPicks,
    picksTowardsMin,
    type UpgradePicks,
} from '../src/game_data/upgrade_picks';
import { validateGameData } from '../src/game_data/validate';
import { buildVocabulary } from '../src/game_data/vocabulary';
import type { FactionUpgrade, Option, Upgrade } from '../src/types';

/*
 * `unit.picks(upgrade:…)` and `profile.picks(upgrade:…)` (validator 2.18.0):
 * what `countPicks` counts, and which upgrades an expression may name where.
 */

const option = (id: string): Option => ({ id, name: id, cost: { points: 0 } });
const list = (id: string) => ({ id, target: id });
const upgrade = (
    id: string,
    options: Array<Upgrade['options'][string]>,
    extra: Partial<Upgrade> = {}
): Upgrade => ({
    id,
    name: id,
    perModel: { type: 'some' },
    options: Object.fromEntries(options.map((o) => [o.id, o])),
    ...extra,
});
const byId = <U extends { id: string }>(...upgrades: Array<U>) =>
    Object.fromEntries(upgrades.map((u) => [u.id, u]));

const shared = byId<FactionUpgrade>(
    upgrade('sidearms', [option('axe'), option('knife')]) as FactionUpgrade,
    upgrade('blades', [option('axe'), option('spear')]) as FactionUpgrade
);
const pick = (id: string, amount = 1) => ({ option: id, amount });

describe('countPicks', () => {
    const upgrades = byId(
        upgrade('rifle-slot', [option('rifle'), list('sidearms')], {
            profileId: 'trooper',
            default: 'rifle',
        }),
        upgrade('knife-slot', [option('cannon'), list('sidearms')], {
            profileId: 'trooper',
        }),
        upgrade('sergeant-slot', [list('sidearms')], { profileId: 'sergeant' }),
        upgrade('squad-slot', [list('sidearms')])
    );
    const selections: UpgradePicks = {
        'rifle-slot': [pick('rifle', 5), pick('axe', 2), pick('knife')],
        'knife-slot': [pick('axe', 4), pick('cannon')],
        'sergeant-slot': [pick('axe')],
        'squad-slot': [pick('knife', 10)],
    };
    const count = (refs: Array<string>, profileId?: string) =>
        countPicks(upgrades, shared, selections, refs, { profileId });

    it("counts an upgrade's non-default picks by amount", () => {
        assert.equal(count(['rifle-slot']), 3);
        assert.equal(count(['knife-slot']), 5);
        assert.equal(count(['blades']), 0);
    });

    it('counts picks from a shared list across the upgrades that reference it', () => {
        assert.equal(count(['sidearms']), 3 + 4 + 1 + 10);
    });

    it("counts a profile's upgrades only, not the unit's at large", () => {
        assert.equal(count(['sidearms'], 'trooper'), 7);
        assert.equal(count(['sidearms'], 'sergeant'), 1);
        assert.equal(count(['rifle-slot'], 'sergeant'), 0);
    });

    it('narrows to picks matching both upgrades, in either order', () => {
        assert.equal(count(['knife-slot', 'sidearms']), 4);
        assert.equal(count(['sidearms', 'knife-slot']), 4);
        assert.equal(count(['sidearms', 'rifle-slot'], 'trooper'), 3);
        assert.equal(count(['rifle-slot', 'knife-slot']), 0);
    });

    it('never counts a default, even one from the shared list', () => {
        const unit = byId(
            upgrade('slot', [list('sidearms')], { default: 'knife' })
        );
        assert.equal(
            countPicks(
                unit,
                shared,
                { slot: [pick('knife', 8), pick('axe', 2)] },
                ['sidearms']
            ),
            2
        );
    });

    it("counts an own option that hides a list's as the upgrade's, not the list's", () => {
        const unit = byId(
            upgrade('slot', [list('sidearms'), option('axe'), list('blades')])
        );
        const picks = { slot: [pick('axe', 2), pick('knife'), pick('spear')] };
        assert.equal(countPicks(unit, shared, picks, ['slot']), 4);
        assert.equal(countPicks(unit, shared, picks, ['sidearms']), 1);
        assert.equal(countPicks(unit, shared, picks, ['blades']), 1);
        // between lists, the one referenced first supplies the option
        const lists = byId(upgrade('slot', [list('blades'), list('sidearms')]));
        assert.equal(countPicks(lists, shared, picks, ['blades']), 3);
        assert.equal(countPicks(lists, shared, picks, ['sidearms']), 1);
    });

    it('counts addUpgrade copies, whatever id they are kept under', () => {
        const copy = upgrade('marksmen:sidearms:trooper', [option('axe')], {
            profileId: 'trooper',
            grantedBy: 'marksmen',
        });
        const picks = { [copy.id]: [pick('axe', 2)] };
        assert.equal(
            countPicks(byId(copy), shared, picks, ['sidearms'], {
                profileId: 'trooper',
                copiedFrom: (u) =>
                    u.grantedBy ? u.id.split(':')[1] : undefined,
            }),
            2
        );
        assert.equal(countPicks(byId(copy), shared, picks, ['sidearms']), 0);
    });

    it('counts options a sub-faction adds to the list', () => {
        const added = withAddedOptions(shared, [
            { addOptions: { sidearms: { broadsword: option('broadsword') } } },
        ]);
        const picks = { 'squad-slot': [pick('broadsword', 2)] };
        assert.equal(countPicks(upgrades, added, picks, ['sidearms']), 2);
        // not taken: the list doesn't offer it, so a leftover pick is no pick
        assert.equal(countPicks(upgrades, shared, picks, ['sidearms']), 0);
    });

    it('counts a mirror as it stands: its own id, profile and amount', () => {
        const unit = byId(
            upgrade('heavy', [list('sidearms')], { profileId: 'trooper' }),
            upgrade('heavy-sergeant', [list('sidearms')], {
                profileId: 'sergeant',
                mirrorOf: 'heavy',
            })
        );
        const picks = {
            heavy: [pick('axe', 5)],
            'heavy-sergeant': [pick('axe')],
        };
        const mirrored = (refs: Array<string>, profileId?: string) =>
            countPicks(unit, shared, picks, refs, { profileId });
        assert.equal(mirrored(['sidearms']), 6);
        assert.equal(mirrored(['sidearms'], 'sergeant'), 1);
        assert.equal(mirrored(['heavy']), 5);
        assert.equal(mirrored(['heavy-sergeant']), 1);
        assert.equal(mirrored(['heavy'], 'sergeant'), 0);
    });

    it('is 0 without picks, and leaves its inputs alone', () => {
        assert.equal(countPicks(upgrades, shared, {}, ['sidearms']), 0);
        const before = structuredClone({ upgrades, shared, selections });
        count(['sidearms']);
        assert.deepEqual({ upgrades, shared, selections }, before);
    });
});

describe('upgrade: references in a source', () => {
    const full = path.join(import.meta.dirname, '..', 'examples', 'full');
    const load = async () => (await readSource(full)).provided[0];
    const issues = (set: Awaited<ReturnType<typeof load>>) =>
        validateGameData(set).map(
            (i) => `${i.severity} ${i.path}: ${i.message}`
        );
    const when = (id: string) => ({
        if: `unit.picks(upgrade:${id}) > 0`,
        message: 'Needs a pick',
    });

    it("accepts the unit's own upgrades, not another unit's", async () => {
        const set = await load();
        const { units } = set.factions[0].data;
        const kit = units['squad'].upgrades!['extra-kit'].options['pack'];
        assert.ok(!('target' in kit));

        kit.when = when('trooper-sidearm');
        assert.deepEqual(issues(set), []);

        const [other] = Object.values(units).flatMap((u) =>
            Object.keys(u.upgrades ?? {}).filter(
                (id) =>
                    !units['squad'].upgrades![id] &&
                    !set.factions[0].data.upgrades[id]
            )
        );
        kit.when = when(other);
        assert.equal(issues(set).length, 1);
        assert.match(
            issues(set)[0],
            new RegExp(
                `^error units/squad/upgrades/extra-kit/options/pack/when: unknown upgrade '${other}'.*; name a faction upgrade, or an upgrade of the unit$`
            )
        );
    });

    it("accepts any unit's upgrade in a shared list's option", async () => {
        const set = await load();
        const { axe } = set.factions[0].data.upgrades['sidearms'].options;
        axe.when = when('trooper-sidearm');
        assert.deepEqual(issues(set), []);
        axe.when = when('trooper-sidearn');
        assert.match(issues(set)[0], /did you mean 'trooper-sidearm'\?/);
        // the list doesn't know the profile that references it
        axe.when = {
            if: 'profile.picks(upgrade:sidearms) > 0',
            message: 'Needs a pick',
        };
        assert.match(issues(set)[0], /'profile' isn't available here/);
    });

    it("accepts a sub-faction's faction upgrade, in the parent and its other sub-factions", async () => {
        const set = await load();
        const [parent] = set.factions;
        const [sub, sibling] = set.subFactions.filter(
            (s) => s.data.parent.faction === parent.data.id
        );
        sub.data.upgrades = {
            ...sub.data.upgrades,
            'list-l': {
                ...structuredClone(parent.data.upgrades['sidearms']),
                id: 'list-l',
            },
        };
        const before = issues(set);
        const kit =
            parent.data.units['squad'].upgrades!['extra-kit'].options['pack'];
        assert.ok(!('target' in kit));
        kit.when = when('list-l');
        sibling.data.unitModifiers = {
            ...sibling.data.unitModifiers,
            listed: {
                id: 'listed',
                name: 'Listed',
                selector: { unitIds: ['squad'] },
                actions: [
                    {
                        kind: 'trait',
                        add: ['Disciplined'],
                        when: when('list-l'),
                    },
                ],
            },
        };
        assert.deepEqual(
            issues(set).filter((i) => i.includes('list-l')),
            []
        );
        assert.equal(issues(set).length, before.length);

        // another faction's lists stay unknown
        const other = set.factions.find((f) => f !== parent)!;
        const vocabulary = buildVocabulary(
            set.game.data,
            [other.data],
            set.factions.map((f) => f.data),
            set.subFactions.map((s) => s.data)
        );
        assert.ok(!vocabulary.upgrades!.includes('list-l'));
    });

    it('knows no upgrades in the game file', async () => {
        const set = await load();
        const [slotOption] = Object.values(set.game.data.slotOptions!);
        slotOption.when = when('sidearms');
        assert.match(issues(set)[0], /unknown upgrade 'sidearms'/);
    });
});

describe('picksTowardsMin', () => {
    const towards = (
        type: Upgrade['perModel']['type'],
        picks: UpgradePicks[string]
    ) => picksTowardsMin({ default: 'rifle', perModel: { type } }, picks);

    it('leaves out the default', () => {
        for (const type of ['single', 'multiple', 'every', 'some'] as const)
            assert.equal(towards(type, [pick('rifle', 3)]), 0);
        assert.equal(towards('some', [pick('rifle', 3), pick('axe', 2)]), 2);
    });

    it('counts amounts where the player chooses how many', () => {
        for (const type of ['multiple', 'some', 'one-in-x'] as const)
            assert.equal(towards(type, [pick('axe', 2), pick('knife')]), 3);
    });

    it('counts a single or every pick once, and none at 0', () => {
        assert.equal(towards('every', [pick('axe', 10)]), 1);
        assert.equal(towards('single', [pick('axe'), pick('knife')]), 2);
        assert.equal(towards('every', [pick('axe', 0)]), 0);
        assert.equal(towards('single', undefined), 0);
    });
});

describe('mostPicks', () => {
    const cases: Array<[Pick<Upgrade, 'multiSelect' | 'perModel'>, number]> = [
        [{ perModel: { type: 'every' } }, 1],
        [{ perModel: { type: 'single', max: 2 } }, 1],
        [{ perModel: { type: 'single', max: 2 }, multiSelect: true }, 2],
        [{ perModel: { type: 'single' }, multiSelect: true }, Infinity],
        [{ perModel: { type: 'multiple' } }, 1],
        [{ perModel: { type: 'multiple', max: 3 } }, 3],
        [{ perModel: { type: 'some', max: 3 } }, Infinity],
        [{ perModel: { type: 'one-in-x', everyX: 5 } }, Infinity],
    ];
    for (const [upgrade, most] of cases)
        it(`is ${most} for ${JSON.stringify(upgrade)}`, () => {
            assert.equal(mostPicks(upgrade), most);
        });
});
