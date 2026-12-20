import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function config(root) {
    const file = path.join(root, 'workflow.config.json');
    const settings = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    return { fullTestCommand: ['node', '--test'], testMappings: {}, ...settings };
}

// Unknown code changes run the full suite. Mappings can explicitly select tests.
export function selectTests(changed, settings) {
    const tests = new Set();
    let full = false;
    for (const raw of changed) {
        const file = raw.replaceAll('\\', '/');
        if (Object.hasOwn(settings.testMappings, file)) {
            const mapped = settings.testMappings[file];
            if (!Array.isArray(mapped) || !mapped.length) full = true;
            else mapped.forEach(test => tests.add(test));
        } else if (/\.test\.(?:cjs|mjs|js)$/.test(file)) {
            tests.add(file);
        } else if (/\.md$/i.test(file)) {
            continue;
        } else full = true;
    }
    return { full, tests: [...tests].sort() };
}
