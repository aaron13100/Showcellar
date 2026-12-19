// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-13, 2026-12-19.
import { afterEach, describe, expect, it, vi } from 'vitest';

import loading from 'components/loading/loading';

import './alertPresenter';
import { showActionError } from './actionFailure';

const spinnerActive = () => Boolean(document.querySelector('.docspinner.mdlSpinnerActive'));
const message = () => document.querySelector('.dialog .formDialogContent .text')?.textContent ?? '';
// dialog.js sets the heading through innerText, which jsdom keeps as a plain property.
const title = () => document.querySelector<HTMLElement>('.dialog .formDialogHeaderTitle')?.innerText ?? '';

afterEach(() => {
    document.querySelectorAll('.dialogContainer, .dialogBackdrop').forEach(el => {
        el.remove();
    });
    loading.hide();
});

describe('showActionError', () => {
    it('releases the spinner and says why in a message that stays up', async () => {
        loading.show();

        await showActionError(new Response('{"title":"Library is locked"}', { status: 409 }));

        expect(spinnerActive()).toBe(false);
        await vi.waitFor(() => expect(message()).toContain('(Library is locked)'));
    });

    it('takes a title and a translation key for the failed thing', async () => {
        await showActionError(new TypeError('Failed to fetch'), { messageKey: 'MessageViewLoadFailed', title: 'Playback Error' });

        await vi.waitFor(() => expect(message()).toContain('(Failed to fetch)'));
        expect(title()).toBe('Playback Error');
    });
});
