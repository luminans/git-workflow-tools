import test from 'node:test';
import assert from 'node:assert/strict';
import { selectTests, config } from '../tools/test-selection.mjs';
import { createReport } from '../tools/report.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('selects mapped tests and falls back for unknown changes', () => {
    const settings = { testMappings: { 'src/a.js': ['tests/a.test.mjs'] } };
    assert.deepEqual(selectTests(['src/a.js', 'tests/b.test.mjs', 'README.md'], settings),
        { full: false, tests: ['tests/a.test.mjs', 'tests/b.test.mjs'] });
    assert.equal(selectTests(['src/shared.js'], settings).full, true);
});

test('reports separate failures and preserve diagnostics', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'workflow-test-'));
    try {
        assert.deepEqual(config(dir).fullTestCommand, ['node', '--test']);
        const report = createReport(dir, 'commit', ['src/a.js']);
        assert.throws(() => report.run(['node', '-e', "console.error('diagnostic');process.exit(1)"]));
        report.finish(null, Error('failed'));
        assert.match(readFileSync(report.prompt, 'utf8'), /diagnostic/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
