// SlopTank modification notice: added or changed by SlopTank on 2026-12-04, 2026-12-14, 2026-12-17, 2026-12-19.
/**
 * Commit gate: refuses staged JavaScript that calls or reads a name nothing
 * defines (ESLint `no-undef`), checked on the staged bytes.
 *
 * Why: the full typed lint takes many minutes here, so it runs neither in the
 * commit hook nor in the release path, and a module split that leaves a
 * caller behind still bundles and only throws at run time. That is how the
 * item page's Share command called a function moved out of
 * itemContextMenu.js and did nothing from 2026-10-06 until 2026-12-04.
 *
 * How: ESLint's bare Linter with its bundled parser (espree) and no plugins
 * runs `no-undef` alone over each staged .js/.cjs/.mjs/.jsx file's index
 * content under its real path. Which globals exist where comes from
 * eslint.environments.mjs, the same entries eslint.config.mjs uses. Inline
 * `globals` and disable comments still apply. TypeScript files are left to the
 * type checker, which already refuses an undefined name.
 *
 * Import only `eslint/universal`: the `eslint` entry point also loads the
 * ESLint class and every core rule, and the full lint's TypeScript parser
 * reads the multi-megabyte TypeScript compiler, which is not needed to parse
 * JavaScript. On a slow busy disk that read alone cost this gate most of a
 * minute of a commit (measured 2026-12-19: 45 s of 80 s in file reads, 27 s in
 * process spawns), so the staged files are also read with one git process.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GIT_BINARY_CANDIDATES, findGitBinary } from './gitBinary.mjs';

const LINTED_EXTENSIONS = /\.[cm]?jsx?$/;

/**
 * Lints one staged file's text and keeps what this gate refuses: undefined
 * names, plus a parse failure, which would hide them.
 *
 * @param {import('eslint').Linter} linter The shared linter.
 * @param {import('eslint').Linter.Config[]} config The gate's flat config.
 * @param {{ file: string, absolutePath: string, text: string }} staged The file's repository-relative path, its absolute
 *     path (which selects its environment) and its staged text.
 * @returns {Array<{ file: string, line: number, column: number, message: string }>} The refused problems.
 */
function undefinedNamesIn(linter, config, staged) {
    return linter.verify(staged.text, config, { filename: staged.absolutePath })
        .filter(message => message.ruleId === 'no-undef' || message.fatal)
        .map(message => ({ file: staged.file, line: message.line, column: message.column, message: message.message }));
}

/**
 * Reads the index content of every staged JavaScript file with two git
 * processes: one diff for each file's path and blob id, one `cat-file --batch`
 * for all the blobs (a process per file costs seconds each on this host).
 * Blob ids are hex, so they are safe batch input whatever the file names hold.
 *
 * @param {string} gitBinary Absolute path of git.
 * @param {string} repositoryRoot The repository's top-level directory.
 * @returns {Array<{ file: string, text: string }>} Each staged JavaScript file's repository-relative path and staged text.
 */
function stagedJavaScript(gitBinary, repositoryRoot) {
    const run = (args, input) => execFileSync(gitBinary, args, { cwd: repositoryRoot, input, maxBuffer: 256 * 1024 * 1024 });
    const fields = run([ 'diff', '--cached', '--raw', '--no-renames', '--no-abbrev', '--diff-filter=ACMR', '-z' ]).toString('utf8').split('\0');
    const staged = [];
    // Each entry is ":<old mode> <new mode> <old blob> <new blob> <status>", then its path.
    for (let index = 0; index + 1 < fields.length; index += 2) {
        const [ , newMode, , blob ] = fields[index].split(' ');
        if (LINTED_EXTENSIONS.test(fields[index + 1]) && newMode.startsWith('100')) {
            staged.push({ file: fields[index + 1], blob });
        }
    }
    if (staged.length === 0) {
        return [];
    }

    const batch = run([ 'cat-file', '--batch' ], `${staged.map(entry => entry.blob).join('\n')}\n`);
    let offset = 0;
    return staged.map(({ file, blob }) => {
        const headerEnd = batch.indexOf(0x0a, offset);
        const header = batch.toString('utf8', offset, headerEnd);
        const [ id, type, size ] = header.split(' ');
        if (id !== blob || type !== 'blob' || !Number.isInteger(Number(size))) {
            const message = `git cat-file --batch returned "${header}" for ${file} (blob ${blob}); expected a blob.`;
            throw new Error(message); // allow-raw-error: malformed git output is reported by this script's top-level catch
        }
        const contentStart = headerEnd + 1;
        offset = contentStart + Number(size) + 1;
        return { file, text: batch.toString('utf8', contentStart, contentStart + Number(size)) };
    });
}

async function main() {
    const gitBinary = findGitBinary();
    if (!gitBinary) {
        console.error(`undefined-names gate: git not found at any of ${GIT_BINARY_CANDIDATES.join(', ')}; refusing to proceed (fail closed).`);
        process.exitCode = 1;
        return;
    }
    const git = (cwd, args) => execFileSync(gitBinary, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

    const repositoryRoot = git(process.cwd(), [ 'rev-parse', '--show-toplevel' ]).trim();
    const staged = stagedJavaScript(gitBinary, repositoryRoot);
    if (staged.length === 0) {
        return;
    }

    // Load the lint dependencies only for commits with staged JavaScript.
    // eslint-disable-next-line import/no-unresolved -- the installed resolver cannot read this exports-map subpath
    const { Linter } = await import('eslint/universal');
    const { default: globals } = await import('globals');
    const { runtimeEnvironments } = await import('../eslint.environments.mjs');

    /**
     * The gate's flat config: the language options the full configuration takes
     * from its presets (typescript-eslint's base sets ES modules for every
     * file, the React and jsx-a11y presets enable JSX, and eslint-plugin-compat's
     * flat/recommended gives every file the browser globals), the shared runtime
     * environments, and `no-undef` as the only rule. The environments declare
     * every .js file commonjs, which the TypeScript parser accepts even where
     * the file has import and export statements and ESLint's own parser refuses,
     * so the last entry restores ES modules for .js and .jsx files (.cjs and
     * .mjs keep their extension's module system). Node globals reach every .js
     * file already, so `require` and `module` stay defined in both modes.
     *
     * @type {import('eslint').Linter.Config[]}
     */
    const config = [
        {
            languageOptions: {
                sourceType: 'module',
                parserOptions: { ecmaFeatures: { jsx: true } },
                globals: { ...globals.browser }
            }
        },
        ...runtimeEnvironments,
        { files: [ '**/*.{js,jsx}' ], languageOptions: { sourceType: 'module' } },
        {
            // Disable comments name rules this check does not run, so they are expected to look unused.
            linterOptions: { reportUnusedDisableDirectives: 'off' },
            rules: { 'no-undef': 'error' }
        }
    ];
    const linter = new Linter({ configType: 'flat', cwd: repositoryRoot });
    const problems = staged.flatMap(({ file, text }) => undefinedNamesIn(linter, config, {
        file,
        absolutePath: path.join(repositoryRoot, file),
        text
    }));
    if (problems.length > 0) {
        for (const problem of problems) {
            console.error(`${problem.file}:${problem.line}:${problem.column}  ${problem.message}`);
        }
        console.error(`undefined-names gate: ${problems.length} problem(s) above in the staged files; define or import each undefined name (or fix the code that does not parse), restage, and commit again.`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        await main();
    } catch (error) {
        console.error('undefined-names gate: could not lint the staged files:', error);
        process.exitCode = 1;
    }
}
