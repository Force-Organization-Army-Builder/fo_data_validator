import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { readSource } from '../src/game_data/read_source';
import { checkShapes, ShapeFile } from '../src/game_data/shape';

/* The shape check behind `npm run validate-data` */

const example = path.join(import.meta.dirname, '../examples/full');

async function files(): Promise<Array<ShapeFile>> {
    const [set] = (await readSource(example)).provided;
    return [
        { ...set.game, kind: 'GameSystem' },
        ...set.factions.map((f) => ({ ...f, kind: 'Faction' as const })),
        ...set.subFactions.map((f) => ({ ...f, kind: 'SubFaction' as const })),
    ];
}

describe('checkShapes', () => {
    it('accepts the example source', async () => {
        assert.deepEqual(checkShapes(await files()), []);
    });

    /* breaks one unit of the example faction and returns what the check says */
    async function issuesAfter(
        unit: string,
        change: (record: Record<string, unknown>) => void
    ) {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!;
        change(
            (faction.data as { units: Record<string, Record<string, unknown>> })
                .units[unit]
        );
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    it('reports a wrong type with its path', async () => {
        const issues = await issuesAfter(
            'carrier',
            (u) => (u.profiles = 'nope')
        );
        assert.ok(issues.some((i) => i.startsWith('units/carrier/profiles: ')));
    });

    it('reports a perModel count that is not a number', async () => {
        const issues = await issuesAfter('squad', (u) => {
            const upgrades = u.upgrades as Record<
                string,
                { perModel: Record<string, unknown> }
            >;
            upgrades['trooper-sidearm'].perModel.count = 'two';
        });
        assert.ok(
            issues.some((i) =>
                i.startsWith(
                    'units/squad/upgrades/trooper-sidearm/perModel/count: '
                )
            ),
            issues.join('\n')
        );
    });

    it('takes a composition max as a number or an expression', async () => {
        const blocks = (u: Record<string, unknown>) =>
            u.composition as Array<Record<string, unknown>>;
        assert.deepEqual(
            await issuesAfter('pioneer-squad', (u) => {
                blocks(u)[1].max = 3;
            }),
            []
        );
        const issues = await issuesAfter('pioneer-squad', (u) => {
            blocks(u)[1].max = true;
        });
        assert.ok(
            issues.some((i) =>
                i.startsWith('units/pioneer-squad/composition/1/max: ')
            ),
            issues.join('\n')
        );
    });

    it('reports an unknown effect kind (a discriminator no branch matches)', async () => {
        const issues = await issuesAfter('squad', (u) => {
            const upgrades = u.upgrades as Record<
                string,
                { options: Record<string, Record<string, unknown>> }
            >;
            upgrades['squad-options'].options['grenades'] = {
                id: 'grenades',
                name: 'Grenades',
                cost: { points: 5 },
                effects: [{ kind: 'stats', changes: [] }],
            };
        });
        assert.deepEqual(issues, [
            "units/squad/upgrades/squad-options/options/grenades/effects/0/kind: Invalid discriminator value. Expected 'stat' | 'specialRule' | 'trait' | 'subType' | 'unitType' | 'slotTag'",
        ]);
    });

    it('reports an unknown key', async () => {
        const issues = await issuesAfter(
            'squad',
            (u) => (u.cst = { points: 1 })
        );
        assert.ok(issues.some((i) => i.startsWith('units/squad/cst: ')));
    });

    it('takes one slot source or a non-empty list of them', async () => {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!;
        const groups = (
            faction.data as {
                groups: Record<string, { slots: Array<{ source?: unknown }> }>;
            }
        ).groups;
        groups['mixed-levy'].slots[0].source = [];
        groups['mixed-levy'].slots[1].source = [
            { faction: 'field-army' },
            { factio: 'clockwork-guild' },
        ];
        groups['armoured-spearhead'].slots[1].source = {
            faction: 'clockwork-guild',
            units: { unitIds: ['battle-construct'] },
        };
        assert.deepEqual(
            checkShapes(all).map((i) => `${i.path}: ${i.message}`),
            [
                'groups/mixed-levy/slots/0/source: a list of slot sources needs at least one',
                // about the bad entry, not "expected an object"
                "groups/mixed-levy/slots/1/source/1: missing required property 'faction'",
                "groups/mixed-levy/slots/1/source/1/factio: unknown property 'factio' (misspelt, or a field from a newer validator release)",
            ]
        );
    });

    it('reports a missing field', async () => {
        const issues = await issuesAfter('carrier', (u) => delete u.modelCount);
        assert.deepEqual(issues, [
            "units/carrier: missing required property 'modelCount'",
        ]);
    });

    it('takes stat groups on a template, each with at least one stat', async () => {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!;
        const vehicle = (
            game.data as {
                stats: { unit: Record<string, Record<string, unknown>> };
            }
        ).stats.unit['vehicle'];
        vehicle.groups = [{ label: 'Defence', stats: ['hull', 'armour'] }];
        assert.deepEqual(checkShapes(all), []);

        vehicle.groups = [{ label: 'Empty', stats: [] }];
        const issues = checkShapes(all).map((i) => i.path);
        assert.deepEqual(issues, ['stats/unit/vehicle/groups/0/stats']);
    });

    it('takes effects and units on list choice values', async () => {
        const choiceIssues = async (
            change: (values: Record<string, Record<string, unknown>>) => void
        ) => {
            const all = await files();
            const game = all.find((f) => f.kind === 'GameSystem')!;
            change(
                (
                    game.data as {
                        choices: Record<
                            string,
                            { values: Record<string, Record<string, unknown>> }
                        >;
                    }
                ).choices['stance'].values
            );
            return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        };
        // the example's offensive and defensive values carry both
        assert.deepEqual(await choiceIssues(() => {}), []);
        assert.deepEqual(
            await choiceIssues((v) => {
                v['offensive'].units = { roles: ['troop'] };
                v['defensive'].effects = [
                    { kind: 'specialRule', rule: { id: 'disciplined' } },
                ];
            }),
            []
        );

        const at = 'choices/stance/values/offensive';
        for (const [change, path] of [
            [(v: Record<string, unknown>) => (v.units = 3), `${at}/units`],
            [
                (v: Record<string, unknown>) =>
                    (v.effects = [{ kind: 'allowedRoles', roles: ['heavy'] }]),
                `${at}/effects/0/kind`,
            ],
            [
                (v: Record<string, unknown>) =>
                    (v.effects = { kind: 'trait', add: ['X'] }),
                `${at}/effects`,
            ],
            [(v: Record<string, unknown>) => (v.efects = []), `${at}/efects`],
        ] as const) {
            const issues = await choiceIssues((v) => change(v['offensive']));
            assert.ok(
                issues.some((i) => i.startsWith(`${path}: `)),
                issues.join('\n')
            );
        }
    });

    const badIds = [
        'Infantry-squad',
        'infantry squad',
        '-squad',
        'squad-',
        'infantry--squad',
        '',
    ];

    it('rejects a record key that is not a lowercase kebab-case id', async () => {
        for (const bad of badIds) {
            const all = await files();
            const faction = all.find((f) => f.kind === 'Faction')!;
            const units = (faction.data as { units: Record<string, unknown> })
                .units;
            units[bad] = structuredClone(units['squad']);
            const issues = checkShapes(all).map(
                (i) => `${i.path}: ${i.message}`
            );
            assert.equal(issues.length, 1, issues.join('\n'));
            assert.ok(
                issues[0].startsWith(
                    `units/${bad}: invalid key '${bad}': ids are lowercase kebab-case`
                ) && issues[0].includes('`infantry-squad`'),
                issues[0]
            );
        }
    });

    it('rejects an id value that is not a lowercase kebab-case id', async () => {
        for (const bad of badIds) {
            const issues = await issuesAfter('squad', (u) => (u.id = bad));
            assert.equal(issues.length, 1, issues.join('\n'));
            assert.match(
                issues[0],
                /^units\/squad\/id: ids are lowercase kebab-case.*`infantry-squad`/
            );
        }
    });

    it('rejects a selector reference to a malformed id', async () => {
        for (const bad of ['@Vehicles', '@', 'vehicles', '@-vehicles']) {
            const all = await files();
            const game = all.find((f) => f.kind === 'GameSystem')!;
            (
                game.data as {
                    listRules: Record<string, Record<string, unknown>>;
                }
            ).listRules['fixed-cap'].units = bad;
            const issues = checkShapes(all).map(
                (i) => `${i.path}: ${i.message}`
            );
            assert.deepEqual(
                issues,
                [
                    "listRules/fixed-cap/units: a selector reference is '@' followed by a selector id; ids are lowercase kebab-case: letters a-z and digits, with single hyphens between words, e.g. `infantry-squad`",
                ],
                bad
            );
        }
    });

    it('checks term words against the names expressions accept', async () => {
        const termIssues = async (word: string) => {
            const all = await files();
            const game = all.find((f) => f.kind === 'GameSystem')!;
            (
                game.data as { terms: Record<string, Record<string, unknown>> }
            ).terms['group'].word = word;
            return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        };
        assert.deepEqual(await termIssues('battle-group'), []);
        for (const bad of ['2nd-group', 'Group', 'battle--group']) {
            const issues = await termIssues(bad);
            assert.equal(issues.length, 1, bad);
            assert.match(
                issues[0],
                /^terms\/group\/word: .*start with a letter/
            );
        }
    });

    it('checks sub-faction groups', async () => {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!;
        const groups = (
            faction.data as { subFactionGroups: Record<string, object> }
        ).subFactionGroups;
        groups['doctrine'] = { ...groups['doctrine'], maxx: 2 };
        const sub = all.find(
            (f) => (f.data as { id: string }).id === 'coastal-heritage'
        )!;
        (sub.data as Record<string, unknown>).group = 3;
        const issues = checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        assert.ok(
            issues.some((i) => i.startsWith('subFactionGroups/doctrine/maxx: '))
        );
        assert.ok(issues.some((i) => i.startsWith('group: ')));
    });
});

describe('counts', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    /* changes one unit of the example faction and returns what the check says */
    async function issuesAfter(unit: string, change: (unit: Loose) => void) {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!;
        change((faction.data as Loose).units[unit]);
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    it('takes whole model counts only, at least 1', async () => {
        for (const modelCount of [0, -5, 2.5]) {
            assert.deepEqual(
                await issuesAfter('squad', (u) => (u.modelCount = modelCount)),
                ['units/squad/modelCount: a whole number, 1 or more']
            );
        }
    });

    it('takes a whole number of additional models, at least 1', async () => {
        assert.deepEqual(
            await issuesAfter('carrier', (u) => {
                u.additionalModels = { max: -1, cost: { points: 10 } };
            }),
            ['units/carrier/additionalModels/max: a whole number, 1 or more']
        );
    });

    it('takes a whole everyX, at least 1', async () => {
        for (const everyX of [0, 2.5]) {
            assert.deepEqual(
                await issuesAfter('squad', (u) => {
                    u.upgrades['trooper-sidearm'].perModel = {
                        type: 'one-in-x',
                        everyX,
                    };
                }),
                [
                    'units/squad/upgrades/trooper-sidearm/perModel/everyX: a whole number, 1 or more',
                ]
            );
        }
    });

    it('takes a min or max as a whole number or an expression', async () => {
        const maxOf = (max: unknown) =>
            issuesAfter('squad', (u) => {
                u.upgrades['trooper-sidearm'].max = max;
            });
        assert.deepEqual(await maxOf(0), []);
        assert.deepEqual(await maxOf('unit.models()'), []);
        for (const max of [-1, 1.5]) {
            assert.deepEqual(await maxOf(max), [
                'units/squad/upgrades/trooper-sidearm/max: a whole number, 0 or more',
            ]);
        }
    });

    it('still takes a fraction where one is meant', async () => {
        // the example's gear limit: one pick for every five of the gear
        assert.deepEqual(await issuesAfter('squad', () => {}), []);
    });
});

describe('slot tag effects and slot option categories', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    async function gameIssues(change: (game: Loose) => void) {
        const all = await files();
        change(all.find((f) => f.kind === 'GameSystem')!.data as Loose);
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    it("rejects a slotTag effect in a slot option's effects, saying why", async () => {
        const issues = await gameIssues((game) => {
            game.slotOptions['extra-support'].effects.push({
                kind: 'slotTag',
                add: ['prime'],
            });
        });
        assert.deepEqual(issues, [
            "slotOptions/extra-support/effects/1/kind: a slot option can't have a slotTag effect: slot options are applied last, so a tag one added could never offer anything; give the slot the tag (`tags`), or put the slotTag effect on the group, the slot, an upgrade option, a sub-faction unit modifier or a list choice value",
        ]);
    });

    it('takes no profile filter on a slotTag effect', async () => {
        const issues = await gameIssues((game) => {
            game.groups['heavy-detachment'].effects = [
                {
                    kind: 'slotTag',
                    add: ['prime'],
                    profiles: { anyOf: ['infantry'] },
                },
            ];
        });
        assert.deepEqual(issues, [
            "groups/heavy-detachment/effects/0/profiles: unknown property 'profiles' (misspelt, or a field from a newer validator release)",
        ]);
    });

    it('takes slug categories and tag ids only', async () => {
        const issues = await gameIssues((game) => {
            game.slotOptions['honoured-crew'].category = 'Honour';
            game.groups['heavy-detachment'].slots[0].tagOptions.prime = {
                categories: ['honour rank'],
            };
            game.groups['heavy-detachment'].effects = [
                { kind: 'slotTag', add: ['Prime'], categories: ['honour'] },
            ];
        });
        assert.equal(issues.length, 3, issues.join('\n'));
        for (const at of [
            'slotOptions/honoured-crew/category: ',
            'groups/heavy-detachment/slots/0/tagOptions/prime/categories/0: ',
            'groups/heavy-detachment/effects/0/add/0: ',
        ])
            assert.ok(
                issues.some(
                    (i) => i.startsWith(at) && i.includes('kebab-case')
                ),
                at
            );
    });

    it("checks an equipment's weapon profile", async () => {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!;
        const { equipment } = faction.data as {
            equipment: Record<string, { weapon?: Record<string, unknown> }>;
        };
        equipment['grenades'].weapon!.range = '6"';
        delete equipment['grenades'].weapon!.template;
        assert.deepEqual(
            checkShapes(all).map((i) => `${i.path}: ${i.message}`),
            [
                "equipment/grenades/weapon: missing required property 'template'",
                "equipment/grenades/weapon/range: unknown property 'range' (misspelt, or a field from a newer validator release)",
            ]
        );
    });

    it('takes a slotTag effect in a sub-faction unit modifier', async () => {
        // the example's veterans carry one
        assert.deepEqual(await gameIssues(() => {}), []);
    });
});

describe("a slot option's slot effect count", () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    async function countIssues(count: unknown) {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!.data as Loose;
        game.slotOptions['extra-support'].effects[0].count = count;
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    it('takes a whole number of 1 or more', async () => {
        assert.deepEqual(await countIssues(3), []);
        assert.deepEqual(await countIssues(1), []);
    });

    for (const bad of [0, 1.5]) {
        it(`rejects ${bad}`, async () => {
            const issues = await countIssues(bad);
            assert.equal(issues.length, 1, issues.join('\n'));
            assert.ok(
                issues[0].startsWith(
                    'slotOptions/extra-support/effects/0/count: '
                ) && issues[0].includes('a whole number, 1 or more'),
                issues[0]
            );
        });
    }

    it("isn't taken on a group's slot", async () => {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!.data as Loose;
        game.groups['heavy-detachment'].slots[0].count = 2;
        assert.deepEqual(
            checkShapes(all).map((i) => `${i.path}: ${i.message}`),
            [
                "groups/heavy-detachment/slots/0/count: unknown property 'count' (misspelt, or a field from a newer validator release)",
            ]
        );
    });
});

describe('special-rule remove and replace, and selector specialRules', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    async function issuesAfter(change: (faction: Loose) => void) {
        const all = await files();
        change(all.find((f) => f.kind === 'Faction')!.data as Loose);
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    it('takes an effect with remove or replace and no rule', async () => {
        assert.deepEqual(
            await issuesAfter((faction) => {
                faction.groups['gun-line'].effects.push({
                    kind: 'specialRule',
                    remove: ['skirmisher'],
                });
            }),
            []
        );
    });

    it('needs a to on replace and slug rule ids', async () => {
        const issues = await issuesAfter((faction) => {
            const option = faction.slotOptions['dig-in'];
            option.effects[0].replace = { from: ['Skirmisher'] };
            option.units = { specialRules: ['Skirmisher (X)'] };
        });
        const slug =
            'ids are lowercase kebab-case: letters a-z and digits, with single hyphens between words, e.g. `infantry-squad`';
        assert.deepEqual(issues, [
            `slotOptions/dig-in/units/specialRules/0: ${slug}`,
            `slotOptions/dig-in/effects/0/replace/from/0: ${slug}`,
            "slotOptions/dig-in/effects/0/replace: missing required property 'to'",
        ]);
    });
});

describe('model effects and sub-type effects', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    async function issuesAfter(change: (game: Loose, faction: Loose) => void) {
        const all = await files();
        change(
            all.find((f) => f.kind === 'GameSystem')!.data as Loose,
            all.find((f) => f.kind === 'Faction')!.data as Loose
        );
        return checkShapes(all).map((i) => `${i.path}: ${i.message}`);
    }

    const split = (effects: Array<unknown>) => ({ kind: 'model', effects });
    const places =
        "a model effect is allowed only in slot options' effects, groups' effects and slots' effects";

    it('takes a model effect in a slot option, a group and a slot, and a subType effect in a model effect', async () => {
        const issues = await issuesAfter((game) => {
            const one = split([{ kind: 'subType', add: ['elite'] }]);
            game.slotOptions['extra-support'].effects.push(one);
            game.groups['heavy-detachment'].effects = [one];
            game.groups['heavy-detachment'].slots[0].effects = [
                {
                    ...one,
                    count: 2,
                    name: 'Pair',
                    profiles: { anyOf: ['vehicle'] },
                },
            ];
        });
        assert.deepEqual(issues, []);
    });

    it('rejects profiles on an effect inside a model effect, saying why', async () => {
        const issues = await issuesAfter((game) => {
            game.slotOptions['lead-construct'].effects[0].effects[0].profiles =
                {
                    anyOf: ['vehicle'],
                };
        });
        assert.deepEqual(issues, [
            "slotOptions/lead-construct/effects/0/effects/0/profiles: an effect inside a model effect has no `profiles`: it reaches the split-off model only. To choose where the model comes from, give the model effect's own `profiles`",
        ]);
    });

    it('rejects weapons on a special-rule effect inside a model effect, saying why', async () => {
        const issues = await issuesAfter((game) => {
            game.slotOptions['lead-construct'].effects[0].effects.push({
                kind: 'specialRule',
                weapons: { templates: ['melee'] },
                rule: { id: 'fearless' },
            });
        });
        assert.deepEqual(issues, [
            "slotOptions/lead-construct/effects/0/effects/2/weapons: a special-rule effect inside a model effect has no `weapons`: the split-off model keeps its gear under its source profile, so it has no weapons of its own to change. Put the effect outside the model effect to change the whole unit's weapons",
        ]);
    });

    it('rejects a model or slotTag effect inside a model effect', async () => {
        const issues = await issuesAfter((game) => {
            game.slotOptions['lead-construct'].effects[0].effects.push(
                split([]),
                { kind: 'slotTag', add: ['prime'] }
            );
        });
        assert.deepEqual(issues, [
            "slotOptions/lead-construct/effects/0/effects/2/kind: a model effect's effects are stat, specialRule, trait, subType and unitType effects on the split-off model; a model effect can't go inside one",
            "slotOptions/lead-construct/effects/0/effects/3/kind: a model effect's effects are stat, specialRule, trait, subType and unitType effects on the split-off model; a slotTag effect can't go inside one",
        ]);
    });

    it('rejects a model effect on an upgrade option, a list choice value, a listEffects entry and a unit modifier', async () => {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!.data as Loose;
        const faction = all.find((f) => f.kind === 'Faction')!.data as Loose;
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        const one = split([{ kind: 'subType', add: ['elite'] }]);
        faction.units.squad.upgrades['squad-options'].options.grenades.effects =
            [one];
        game.choices.stance.values.offensive.effects = [one];
        faction.groups['gun-line'].listEffects = [{ effects: [one] }];
        Object.values(sub.unitModifiers as Loose)[0].actions.push(one);
        const issues = checkShapes(all).map((i) => i.message);
        assert.deepEqual(issues, [places, places, places, places]);
    });

    it('takes a subType effect directly in a slot option, with or without profiles', async () => {
        const issues = await issuesAfter((game) => {
            game.slotOptions['extra-support'].effects.push(
                { kind: 'subType', add: ['elite'] },
                {
                    kind: 'subType',
                    profiles: { anyOf: ['sergeant'] },
                    add: ['character'],
                    remove: ['line'],
                }
            );
        });
        assert.deepEqual(issues, []);
    });

    it('needs a positive whole count and slug sub-type ids', async () => {
        const issues = await issuesAfter((game) => {
            const effect = game.slotOptions['lead-construct'].effects[0];
            effect.count = 0;
            effect.effects[1].add = ['Sergeant'];
        });
        assert.equal(issues.length, 2, issues.join('\n'));
        assert.ok(
            issues[0].startsWith('slotOptions/lead-construct/effects/0/count: ')
        );
        assert.ok(
            issues[1].startsWith(
                'slotOptions/lead-construct/effects/0/effects/1/add/0: '
            ) && issues[1].includes('kebab-case')
        );
    });
});

describe('unit-type effects', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    const unitType = {
        kind: 'unitType',
        replace: { from: ['infantry'], to: 'construct' },
    };

    it('takes a unit-type effect everywhere a subType effect goes, and inside a model effect', async () => {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!.data as Loose;
        const faction = all.find((f) => f.kind === 'Faction')!.data as Loose;
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        const aimed = { ...unitType, profiles: { anyOf: ['sergeant'] } };
        faction.units.squad.upgrades['squad-options'].options.grenades.effects =
            [unitType];
        game.choices.stance.values.offensive.effects = [unitType];
        faction.groups['gun-line'].listEffects = [{ effects: [unitType] }];
        faction.groups['gun-line'].effects = [aimed];
        faction.groups['gun-line'].slots[0].effects = [unitType];
        Object.values(sub.unitModifiers as Loose)[0].actions.push(aimed);
        game.slotOptions['extra-support'].effects.push(unitType, aimed);
        game.slotOptions['lead-construct'].effects[0].effects.push(unitType);
        assert.deepEqual(checkShapes(all), []);
    });

    it('needs replace with from and to, slug ids, and no profiles inside a model effect', async () => {
        const all = await files();
        const game = all.find((f) => f.kind === 'GameSystem')!.data as Loose;
        game.slotOptions['extra-support'].effects.push(
            { kind: 'unitType' },
            { kind: 'unitType', replace: { from: ['infantry'] } },
            {
                kind: 'unitType',
                replace: { from: ['Infantry'], to: 'construct' },
            }
        );
        game.slotOptions['lead-construct'].effects[0].effects.push({
            ...unitType,
            profiles: { anyOf: ['vehicle'] },
        });
        const issues = checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        assert.equal(issues.length, 4, issues.join('\n'));
        assert.deepEqual(issues.slice(0, 2), [
            "slotOptions/extra-support/effects/1: missing required property 'replace'",
            "slotOptions/extra-support/effects/2/replace: missing required property 'to'",
        ]);
        assert.ok(
            issues[2].startsWith(
                'slotOptions/extra-support/effects/3/replace/from/0: '
            ) && issues[2].includes('kebab-case')
        );
        assert.equal(
            issues[3],
            "slotOptions/lead-construct/effects/0/effects/2/profiles: an effect inside a model effect has no `profiles`: it reaches the split-off model only. To choose where the model comes from, give the model effect's own `profiles`"
        );
    });
});

describe('slot role changes', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    it('takes slotRoleChanges on a sub-faction, with or without groupTypes', async () => {
        const all = await files();
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        sub.slotRoleChanges = [
            { replace: { from: ['troop'], to: 'support' } },
            {
                groupTypes: ['reserve'],
                replace: { from: ['heavy'], to: 'support' },
            },
        ];
        assert.deepEqual(checkShapes(all), []);
    });

    it('needs replace with from and to, slug ids, and no unknown keys', async () => {
        const all = await files();
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        sub.slotRoleChanges = [
            { groupTypes: ['core'] },
            { replace: { from: ['troop'] } },
            { replace: { from: ['Troop'], to: 'support' } },
            {
                groups: ['standard-core'],
                replace: { from: ['troop'], to: 'support' },
            },
        ];
        const issues = checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        assert.equal(issues.length, 4, issues.join('\n'));
        assert.deepEqual(issues.slice(0, 2), [
            "slotRoleChanges/0: missing required property 'replace'",
            "slotRoleChanges/1/replace: missing required property 'to'",
        ]);
        assert.ok(
            issues[2].startsWith('slotRoleChanges/2/replace/from/0: ') &&
                issues[2].includes('kebab-case')
        );
        assert.ok(issues[3].startsWith('slotRoleChanges/3'), issues[3]);
    });

    it("isn't taken on a faction", async () => {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!.data as Loose;
        faction.slotRoleChanges = [
            { replace: { from: ['troop'], to: 'support' } },
        ];
        const issues = checkShapes(all).map((i) => i.path);
        assert.deepEqual(issues, ['slotRoleChanges']);
    });
});

describe('gear locks', () => {
    type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    const modifier = (sub: Loose, actions: Array<unknown>) => {
        sub.unitModifiers = {
            lock: { id: 'lock', name: 'Lock', selector: {}, actions },
        };
    };

    it('takes lockGear in a unit modifier, with or without except and message', async () => {
        const all = await files();
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        modifier(sub, [
            { kind: 'lockGear', gear: [{ kind: 'weapon', id: 'rifle' }] },
            {
                kind: 'lockGear',
                gear: [{ kind: 'equipment', id: 'rations' }],
                except: ['sidearms'],
                message: 'Keep the rations',
            },
        ]);
        assert.deepEqual(checkShapes(all), []);
    });

    it('needs gear refs and slug except ids, and no unknown keys', async () => {
        const all = await files();
        const sub = all.find((f) => f.kind === 'SubFaction')!.data as Loose;
        modifier(sub, [
            { kind: 'lockGear' },
            { kind: 'lockGear', gear: ['rifle'] },
            { kind: 'lockGear', gear: [], except: ['Sidearms'] },
            { kind: 'lockGear', gear: [], profiles: { anyOf: ['sergeant'] } },
        ]);
        const issues = checkShapes(all).map((i) => `${i.path}: ${i.message}`);
        assert.equal(issues.length, 4, issues.join('\n'));
        const base = 'unitModifiers/lock/actions';
        assert.equal(issues[0], `${base}/0: missing required property 'gear'`);
        assert.ok(issues[1].startsWith(`${base}/1/gear/0`), issues[1]);
        assert.ok(
            issues[2].startsWith(`${base}/2/except/0: `) &&
                issues[2].includes('kebab-case'),
            issues[2]
        );
        assert.ok(issues[3].startsWith(`${base}/3`), issues[3]);
    });

    it("isn't an effect", async () => {
        const all = await files();
        const faction = all.find((f) => f.kind === 'Faction')!.data as Loose;
        const option = Object.values(
            faction.upgrades as Record<string, Loose>
        )[0].options;
        const first = Object.values(option as Record<string, Loose>)[0];
        first.effects = [
            { kind: 'lockGear', gear: [{ kind: 'weapon', id: 'rifle' }] },
        ];
        const issues = checkShapes(all).map((i) => i.path);
        assert.equal(issues.length, 1, issues.join('\n'));
    });
});
