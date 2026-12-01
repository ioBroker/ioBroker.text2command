'use strict';

const assert = require('node:assert');
const { getRandomPhrase } = require('../build/lib/simpleAnswers');

describe('Commands: Test getRandomPhrase', function () {
    it('must convert literal \\n into a new line', function () {
        assert.strictEqual(getRandomPhrase('Line1\\nLine2'), 'Line1\nLine2');
    });

    it('must convert literal \\n in alternatives', function () {
        for (let i = 0; i < 20; i++) {
            const out = getRandomPhrase('A\\nB/C\\nD');
            assert.ok(out === 'A\nB' || out === 'C\nD', `Unexpected result: ${JSON.stringify(out)}`);
        }
    });

    it('must convert literal \\n in array alternatives', function () {
        assert.strictEqual(getRandomPhrase(['X\\nY']), 'X\nY');
    });

    it('must not split a telegram HTML answer at "/"', function () {
        assert.strictEqual(
            getRandomPhrase('<HTML><b>Termine Karneval Session 2021/2022</b>\\n24.02.2022 Weiberfastnacht</HTML>'),
            '<HTML><b>Termine Karneval Session 2021/2022</b>\n24.02.2022 Weiberfastnacht</HTML>',
        );
    });

    it('must not split telegram Markdown and MarkdownV2 answers at "/"', function () {
        assert.strictEqual(getRandomPhrase('<Markdown>*on/off*</Markdown>'), '<Markdown>*on/off*</Markdown>');
        assert.strictEqual(getRandomPhrase('<MarkdownV2>*on/off*</MarkdownV2>'), '<MarkdownV2>*on/off*</MarkdownV2>');
    });

    it('must choose between complete telegram HTML alternatives', function () {
        for (let i = 0; i < 20; i++) {
            const out = getRandomPhrase('<HTML><b>On</b></HTML>/<HTML><i>Done</i></HTML>');
            assert.ok(
                out === '<HTML><b>On</b></HTML>' || out === '<HTML><i>Done</i></HTML>',
                `Unexpected result: ${JSON.stringify(out)}`,
            );
        }
    });

    it('must still split plain text at "/"', function () {
        for (let i = 0; i < 20; i++) {
            const out = getRandomPhrase('Activated/Done');
            assert.ok(out === 'Activated' || out === 'Done', `Unexpected result: ${JSON.stringify(out)}`);
        }
    });

    it('must return empty string for null or undefined', function () {
        assert.strictEqual(getRandomPhrase(null), '');
        assert.strictEqual(getRandomPhrase(undefined), '');
    });
});
