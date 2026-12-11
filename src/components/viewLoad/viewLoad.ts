// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import layoutManager from 'components/layoutManager';
import loading from 'components/loading/loading';
import globalize from 'lib/globalize';
import { errorSuffix } from 'scripts/errorSuffix';

import 'elements/emby-button/emby-button';

import './viewLoad.scss';

const ERROR_CLASS = 'viewLoadError';

export interface ViewLoad<T> {
    /** Element that shows the failure. It holds at most one at a time. */
    view: Element
    /** The request the spinner is waiting for. */
    request: PromiseLike<T>
    /**
     * Draws the result, returning a promise for any further requests it needs.
     * A failure in here is reported like a failed request.
     */
    render?: (result: T) => unknown
    /** Runs the whole load again, from the Retry button. */
    retry: () => unknown
    /** Releases the caller's own loading state, on both outcomes. */
    release?: () => void
    /**
     * A form this load fills in. Saving it without that data would write blanks
     * over the saved values, so it stays hidden until a load succeeds.
     */
    form?: Element | null
}

/**
 * Takes away an earlier failure, when a load that does not go through
 * loadView starts again.
 * @param view - Element that shows the failure.
 */
export function clearViewLoadError(view: Element) {
    view.querySelector(`:scope > .${ERROR_CLASS}`)?.remove();
}

/**
 * Tells the viewer why this view could not load, with a way to try again, and
 * releases the spinner.
 * @param view - Element that shows the failure, above its other content.
 * @param error - The rejection from the request.
 * @param retry - Runs the load again.
 */
export function showViewLoadError(view: Element, error: unknown, retry: () => unknown) {
    loading.hide();
    console.error('[viewLoad] could not load the view', error);

    return errorSuffix(error as Response).then(suffix => {
        clearViewLoadError(view);

        const container = document.createElement('div');
        container.className = ERROR_CLASS;
        container.setAttribute('role', 'alert');

        // Parsed from markup, as every app template is, so the button is upgraded.
        container.innerHTML = '<p></p><button is="emby-button" type="button" class="raised button-submit emby-button"></button>';
        const [ message, button ] = container.children as HTMLCollectionOf<HTMLElement>;
        message.textContent = globalize.translate('MessageViewLoadFailed') + suffix;
        button.textContent = globalize.translate('Retry');
        button.addEventListener('click', () => {
            container.remove();
            retry();
        });

        view.prepend(container);

        if (layoutManager.tv) {
            button.focus();
        }
    });
}

/**
 * Finishes a view's load: draws the result or says why it failed, and always
 * releases the spinner. The caller shows the spinner when it starts the request.
 * @returns A promise that settles when the view is drawn; it never rejects.
 */
export function loadView<T>({ view, request, render, retry, release, form }: ViewLoad<T>): Promise<void> {
    clearViewLoadError(view);

    return Promise.resolve(request)
        .then(result => render?.(result))
        .then(() => {
            form?.removeAttribute('hidden');
        })
        .catch(error => {
            form?.setAttribute('hidden', '');
            return showViewLoadError(view, error, retry);
        })
        .finally(() => {
            release?.();
            loading.hide();
        });
}
