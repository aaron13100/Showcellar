// SlopTank modification notice: added or changed by SlopTank on 2026-12-19.
import { describe, expect, it } from 'vitest';

import { showActionError } from './actionFailure';

// This file never imports ./alertPresenter, the way a screen would run if the app forgot to register it.
describe('showActionError with no dialog registered', () => {
    it('still tells the viewer, with the browser alert, and never fails silently', async () => {
        const shown: string[] = [];
        const original = window.alert;
        window.alert = (text?: unknown) => {
            shown.push(String(text));
        };

        try {
            await showActionError(new TypeError('Failed to fetch'), { title: 'Playback Error' });
        } finally {
            window.alert = original;
        }

        expect(shown).toHaveLength(1);
        expect(shown[0]).toContain('Playback Error');
        expect(shown[0]).toContain('(Failed to fetch)');
    });
});
