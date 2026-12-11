// SlopTank modification notice: added or changed by SlopTank on 2026-09-14, 2026-09-15, 2026-10-02, 2026-10-14, 2026-10-16, 2026-11-15, 2026-12-11.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DELETE_FAILURE_MESSAGE_KEYS, describeDeleteError } from './deleteHelper';

/**
 * Locale coverage for the delete-failure framing (c187): the old keys still
 * carry a write-access guess in the non-en-us locales, so the framing must
 * resolve through keys no locale defines with such a guess, in any file.
 */
describe('delete-failure message keys', () => {
    const stringsDir = resolve(__dirname, '../strings');
    const localeFiles = readdirSync(stringsDir).filter(name => name.endsWith('.json'));
    const mappedKeys = Object.values(DELETE_FAILURE_MESSAGE_KEYS);

    function readLocale(name) {
        return JSON.parse(readFileSync(resolve(stringsDir, name), 'utf8'));
    }

    // Reads every locale file (about 4 s alone, over 10 s beside other suites on a busy disk).
    it('never resolves to a write-access guess in any locale', { timeout: 60_000 }, () => {
        expect(localeFiles).toContain('en-us.json');

        for (const file of localeFiles) {
            const strings = readLocale(file);
            for (const key of mappedKeys) {
                if (strings[key] !== undefined) {
                    expect(strings[key], `${file}: ${key}`).not.toMatch(/write.?access/i);
                }
            }
        }
    });

    it('defines every mapped key in en-us.json', () => {
        const strings = readLocale('en-us.json');

        for (const key of mappedKeys) {
            expect(strings[key], `en-us.json: ${key}`).toBeDefined();
        }
    });

    it('does not map to the legacy keys that carry the guess', () => {
        for (const key of mappedKeys) {
            expect(['ErrorDeletingItem', 'ErrorDeletingLyrics'], key).not.toContain(key);
        }
    });

    it('rejects an unknown kind with a TypeError naming it', async () => {
        await expect(async () => describeDeleteError(null, 'nonsense'))
            .rejects.toThrow(TypeError);
        await expect(async () => describeDeleteError(null, 'nonsense'))
            .rejects.toThrow(/nonsense/);
    });
});
