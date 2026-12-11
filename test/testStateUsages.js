'use strict';

const assert = require('node:assert').strict;
const {
    collectStateUsages,
    filterStateUsages,
    getBindingIds,
    getStateUsages,
    KNOWN_TEMPLATES,
    patternToRegExp,
} = require('../build/lib/stateUsages');
const { commands } = require('../build/lib/langModel');

const NAMESPACE = 'text2command.0';
const OBJECT_ID = 'system.adapter.text2command.0';
const LINK = '#tab-text2command-0';

function rule(id, template, args, ack, more) {
    return { id, name: id.toUpperCase(), template, words: 'some words', args, ack, _break: true, ...more };
}

function collect(rules, options) {
    return collectStateUsages({ rules, namespace: NAMESPACE, lang: 'en', ...options });
}

/** The usages as [id, access, place, active] */
function short(usages) {
    return usages.map(usage => [usage.id, usage.access.join('+'), usage.where[usage.where.length - 1], usage.active]);
}

describe('Test state usages', function () {
    describe('templates', function () {
        it('knows what every template does', function () {
            assert.deepEqual(Object.keys(commands).sort(), [...KNOWN_TEMPLATES].sort());
        });

        it('reads the temperature and the bindings of the answer', function () {
            for (const template of ['outsideTemperature', 'insideTemperature']) {
                assert.deepEqual(short(collect([rule('t', template, ['w.0.temp', 1], 'It is %s, {w.0.hum}')])), [
                    ['w.0.temp', 'read', commands[template].args[0].name.en, undefined],
                    ['w.0.hum', 'read', 'Confirmation text', undefined],
                ]);
            }
        });

        it('writes the state of "Switch something on/off" and reads the bindings of the answer', function () {
            assert.deepEqual(
                collect([rule('r1', 'userDeviceControl', ['hm-rpc.0.light.STATE', 'true'], 'Light {hm-rpc.0.lux}')]),
                [
                    {
                        id: 'hm-rpc.0.light.STATE',
                        access: ['write'],
                        where: ['Rule "R1"', 'Device or variable ID'],
                        objectId: OBJECT_ID,
                        link: `${LINK}/r1`,
                    },
                    {
                        id: 'hm-rpc.0.lux',
                        access: ['read'],
                        where: ['Rule "R1"', 'Confirmation text'],
                        objectId: OBJECT_ID,
                        link: `${LINK}/r1`,
                    },
                ],
            );
        });

        it('reads the states of "Ask about something"', function () {
            assert.deepEqual(
                short(collect([rule('q', 'userQuery', ['a.0.first', true, 'a.0.second', 'a.0.third'], '%s %s1')])),
                [
                    ['a.0.first', 'read', 'Device or variable ID', undefined],
                    ['a.0.second', 'read', 'Device or variable ID (%s1, %u1)', undefined],
                    ['a.0.third', 'read', 'Argument 4', undefined],
                ],
            );
            // the checkbox is no ID
            assert.deepEqual(short(collect([rule('q', 'userQuery', ['', 'a.0.x'])])), []);
        });

        it('writes the state of "Write text to state" and reads the bindings of the value, not of the answer', function () {
            assert.deepEqual(
                short(collect([rule('s', 'sendText', ['javascript.0.mail', 'To {x.0.name}: %s'], 'Sent {x.0.not}')])),
                [
                    ['javascript.0.mail', 'write', 'Device or variable ID', undefined],
                    ['x.0.name', 'read', 'Value to write down', undefined],
                ],
            );
        });

        it('reads the bindings of "Create answer"', function () {
            assert.deepEqual(
                short(collect([rule('b', 'buildAnswer', [], 'Now {a.0.b} and {c.0.d.lc;dateinterval}')])),
                [
                    ['a.0.b', 'read', 'Confirmation text', undefined],
                    ['c.0.d', 'read', 'Confirmation text', undefined],
                ],
            );
        });

        it('finds no states in the other templates', function () {
            const rules = [
                rule('a', 'whatTimeIsIt', [], '{x.0.a}'),
                rule('b', 'whatIsYourName', [], 'I am {x.0.b}'),
                rule('c', 'functionOnOff', [true], true),
                rule('d', 'blindsUpDown', [], true),
                rule('e', 'goodBoy', [], 'Thanks {x.0.e}'),
                rule('f', 'thankYou', [], '{x.0.f}'),
                rule('g', 'openLock', ['x.0.g'], '{x.0.g}'),
                { template: 'userQuery' },
                null,
            ];
            assert.deepEqual(collect(rules), []);
        });
    });

    describe('bindings', function () {
        it('reads the IDs of simple bindings, formulas and attributes', function () {
            assert.deepEqual(getBindingIds('{a.0.b} {a.0.b;round(1)} {c.0.d.ts;date(hh:mm)} {e.0.f.ack}'), [
                'a.0.b',
                'c.0.d',
                'e.0.f',
            ]);
            assert.deepEqual(getBindingIds('{t: hm-rpc.0.x.TEMP; h: hm-rpc.0.y.HUM.val; t + h}'), [
                'hm-rpc.0.x.TEMP',
                'hm-rpc.0.y.HUM',
            ]);
        });

        it('ignores texts without bindings and escaped braces', function () {
            assert.deepEqual(getBindingIds('%s %u'), []);
            assert.deepEqual(getBindingIds('{{a.0.b}}'), []);
            assert.deepEqual(getBindingIds('{"val": 1}'), []);
            assert.deepEqual(getBindingIds(true), []);
            assert.deepEqual(getBindingIds(undefined), []);
        });
    });

    describe('collectStateUsages', function () {
        it('merges the accesses of one ID at one place', function () {
            const usages = collect([rule('b', 'buildAnswer', [], '{a.0.b} / {a.0.b.lc;dateinterval}')]);
            assert.equal(usages.length, 1);
            // the same ID in two places of a rule: two usages
            const two = collect([rule('u', 'userDeviceControl', ['a.0.b', 1], 'is {a.0.b}')]);
            assert.deepEqual(short(two), [
                ['a.0.b', 'write', 'Device or variable ID', undefined],
                ['a.0.b', 'read', 'Confirmation text', undefined],
            ]);
        });

        it('marks the rules without keywords as not active', function () {
            const usages = collect([
                rule('u', 'userDeviceControl', ['a.0.b', 1], '', { words: '' }),
                rule('v', 'userDeviceControl', ['c.0.d', 1], '', { words: undefined }),
                rule('w', 'userDeviceControl', ['e.0.f', 1], ''),
            ]);
            assert.deepEqual(
                usages.map(usage => [usage.id, usage.active]),
                [
                    ['a.0.b', false],
                    ['c.0.d', false],
                    ['e.0.f', undefined],
                ],
            );
        });

        it('lists the settings', function () {
            assert.deepEqual(collect([], { sayitInstance: 'sayit.0.tts.text', processorId: ' javascript.0.proc ' }), [
                {
                    id: 'sayit.0.tts.text',
                    access: ['write'],
                    where: ['Settings', 'Answer in ID'],
                    objectId: OBJECT_ID,
                    link: LINK,
                },
                {
                    id: 'javascript.0.proc',
                    access: ['read', 'write', 'trigger'],
                    where: ['Settings', "Processor's ID"],
                    objectId: OBJECT_ID,
                    link: LINK,
                },
            ]);
            assert.deepEqual(collect([], { sayitInstance: '', processorId: '' }), []);
        });

        it('names a rule without name like the tab and links the tab without rule ID', function () {
            const usages = collect([{ template: 'userQuery', words: 'x', args: ['a.0.b'] }]);
            assert.deepEqual(usages[0].where, ['Rule "Ask about something"', 'Device or variable ID']);
            assert.equal(usages[0].link, LINK);
            assert.equal(collect([rule('a b/c', 'buildAnswer', [], '{x.0.y}')])[0].link, `${LINK}/a%20b%2Fc`);
            assert.equal(
                collectStateUsages({
                    rules: [rule('r', 'buildAnswer', [], '{x.0.y}')],
                    namespace: 'text2command.12',
                })[0].link,
                '#tab-text2command-12/r',
            );
        });

        it('translates the places and falls back to English', function () {
            const rules = [rule('u', 'userDeviceControl', ['a.0.b', 1], '{c.0.d}')];
            const de = collect(rules, { lang: 'de', sayitInstance: 'sayit.0.tts.text' });
            assert.deepEqual(
                de.map(usage => usage.where),
                [
                    ['Regel "U"', 'Gerät- oder Variablen- ID'],
                    ['Regel "U"', 'Bestätigungstext'],
                    ['Einstellungen', 'Antwort in ID'],
                ],
            );
            // Ukrainian is missing in the language model: English
            const uk = collect(rules, { lang: 'uk' });
            assert.deepEqual(uk[0].where, ['Правило "U"', 'Device or variable ID']);
            assert.deepEqual(collect(rules, { lang: 'xx' }), collect(rules));
        });

        it('copes with a broken configuration', function () {
            assert.deepEqual(collect(undefined), []);
            assert.deepEqual(collect([{ template: 'userQuery', words: 'x', args: [{ default: 'a.0.b' }] }]), []);
            assert.deepEqual(collect([{ template: 'toString', words: 'x', args: ['a.0.b'] }]), []);
        });
    });

    describe('filterStateUsages', function () {
        const rules = [
            rule('u', 'userDeviceControl', ['a.0.b', 1], '{c.0.d}'),
            rule('q', 'userQuery', ['c.0.d'], '%s'),
        ];

        it('keeps the usages of the requested IDs', function () {
            const usages = collect(rules);
            assert.equal(filterStateUsages(usages), usages);
            assert.equal(filterStateUsages(usages, []), usages);
            assert.deepEqual(short(filterStateUsages(usages, ['c.0.d', 'not.0.used'])), [
                ['c.0.d', 'read', 'Confirmation text', undefined],
                ['c.0.d', 'read', 'Device or variable ID', undefined],
            ]);
        });

        it('keeps the patterns that match a requested ID', function () {
            const usages = [
                { id: 'hm-rpc.0.*.STATE', pattern: true, where: [] },
                { id: '/^zigbee\\.0\\..+$/', pattern: true, where: [] },
                { id: '/[broken/', pattern: true, where: [] },
                { id: 'hm-rpc.0.ABC.STATE', where: [] },
            ];
            assert.deepEqual(
                filterStateUsages(usages, ['hm-rpc.0.ABC.STATE']).map(usage => usage.id),
                ['hm-rpc.0.*.STATE', 'hm-rpc.0.ABC.STATE'],
            );
            assert.deepEqual(
                filterStateUsages(usages, ['zigbee.0.x.target']).map(usage => usage.id),
                ['/^zigbee\\.0\\..+$/'],
            );
        });
    });

    describe('patternToRegExp', function () {
        it('converts wildcards and regular expressions', function () {
            assert.ok(patternToRegExp('a.0.*.STATE').test('a.0.x.y.STATE'));
            assert.ok(!patternToRegExp('a.0.*.STATE').test('ab0.x.STATE'));
            assert.ok(patternToRegExp('/^A\\.0/i').test('a.0.x'));
            assert.equal(patternToRegExp('/[broken/'), null);
        });
    });

    describe('getStateUsages', function () {
        const config = {
            rules: [rule('u', 'userDeviceControl', ['a.0.b', 1], '{c.0.d}')],
            sayitInstance: 'sayit.0.tts.text',
            processorId: '',
        };

        it('answers the request of admin', function () {
            const answer = getStateUsages({ ids: ['c.0.d', 7, ''], lang: 'de' }, config, NAMESPACE);
            assert.equal(answer.version, 1);
            assert.deepEqual(
                answer.usages.map(usage => [usage.id, usage.where]),
                [['c.0.d', ['Regel "U"', 'Bestätigungstext']]],
            );
        });

        it('answers all usages in English without request and copes without configuration', function () {
            const answer = getStateUsages(undefined, config, NAMESPACE);
            assert.deepEqual(
                answer.usages.map(usage => usage.id),
                ['a.0.b', 'c.0.d', 'sayit.0.tts.text'],
            );
            assert.equal(answer.usages[0].where[0], 'Rule "U"');
            assert.deepEqual(getStateUsages({}, undefined, NAMESPACE), { version: 1, usages: [] });
        });
    });
});
