// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import loading from 'components/loading/loading';

import { loadView } from './viewLoad';

let view: HTMLElement;

const errors = () => view.querySelectorAll('.viewLoadError');
const spinnerActive = () => Boolean(document.querySelector('.docspinner.mdlSpinnerActive'));
const refused = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(() => {
    view = document.createElement('div');
    view.innerHTML = '<div class="itemsContainer">kept</div>';
    document.body.appendChild(view);
    loading.show();
});

afterEach(() => {
    view.remove();
    loading.hide();
});

describe('loadView', () => {
    it('draws the result and releases the spinner', async () => {
        const drawn: string[] = [];
        let released = false;

        await loadView({
            view,
            request: Promise.resolve('items'),
            render: result => drawn.push(result),
            retry: () => undefined,
            release: () => {
                released = true;
            }
        });

        expect(drawn).toEqual([ 'items' ]);
        expect(released).toBe(true);
        expect(errors()).toHaveLength(0);
        expect(spinnerActive()).toBe(false);
    });

    it('shows the network error and keeps what the view already had', async () => {
        await loadView({ view, request: refused(), retry: () => undefined });

        expect(errors()).toHaveLength(1);
        expect(errors()[0].textContent).toContain('(Failed to fetch)');
        expect(view.querySelector('.itemsContainer')?.textContent).toBe('kept');
        expect(spinnerActive()).toBe(false);
    });

    it('reports a failure while drawing instead of leaving the spinner up', async () => {
        await loadView({
            view,
            request: Promise.resolve(null),
            render: () => {
                throw new TypeError('cannot draw this');
            },
            retry: () => undefined
        });

        expect(errors()[0].textContent).toContain('(cannot draw this)');
        expect(spinnerActive()).toBe(false);
    });

    it('shows one message however many loads fail, and a new load clears it', async () => {
        await loadView({ view, request: refused(), retry: () => undefined });
        await loadView({ view, request: refused(), retry: () => undefined });
        expect(errors()).toHaveLength(1);

        await loadView({ view, request: Promise.resolve(null), retry: () => undefined });
        expect(errors()).toHaveLength(0);
    });

    it('retries from the button and takes the message away', async () => {
        let retries = 0;

        await loadView({ view, request: refused(), retry: () => retries++ });
        errors()[0].querySelector('button')?.click();

        expect(retries).toBe(1);
        expect(errors()).toHaveLength(0);
    });
});
