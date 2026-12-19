// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-19.
import loading from 'components/loading/loading';
import globalize from 'lib/globalize';
import { errorSuffix } from 'scripts/errorSuffix';

/** What a presenter shows: plain text, never markup. */
export interface ActionErrorMessage {
    title?: string
    text: string
}

/**
 * Shows an action error until the viewer dismisses it. The dialog that does so
 * (components/alert) sits in the playback import cycle, so this module cannot
 * import it without joining that cycle: the app registers it at startup, from
 * components/actionFailure/alertPresenter.
 */
export type ActionErrorPresenter = (message: ActionErrorMessage) => Promise<unknown>;

let presenter: ActionErrorPresenter | undefined;

/**
 * Registers how action errors are shown.
 * @param next - The presenter to use from now on.
 */
export function setActionErrorPresenter(next: ActionErrorPresenter): void {
    presenter = next;
}

// Until the app registers its dialog, the browser's own alert still tells the viewer.
const nativePresenter: ActionErrorPresenter = ({ title, text }) => {
    window.alert(title ? `${title}\n\n${text}` : text);
    return Promise.resolve();
};

export interface ActionErrorOptions {
    /** Translation key that says what did not happen. */
    messageKey?: string
    /** Heading of the message, already translated. */
    title?: string
}

/**
 * Ends a save or an action that failed: releases the spinner and tells the
 * viewer why, in a message that stays until it is dismissed. Meant for the end
 * of a request chain: `.catch(showActionError)`. A view that failed to load
 * reports with components/viewLoad instead, which offers Retry.
 * @param error - The rejection from the request.
 * @returns A promise that settles when the message is requested; it never rejects.
 */
export function showActionError(error: unknown, { messageKey = 'MessageActionFailed', title }: ActionErrorOptions = {}): Promise<void> {
    loading.hide();
    console.error('[actionFailure] the request failed', error);

    return errorSuffix(error as Response).then(suffix => {
        (presenter ?? nativePresenter)({ title, text: globalize.translate(messageKey) + suffix })
            .catch(() => console.debug('[actionFailure] message closed without its button'));
    });
}

/**
 * A dialog or screen that could not open: there is no view yet to show the
 * failure in, so it is reported the way a failed action is.
 * @param error - The rejection from the request.
 * @returns A promise that settles when the message is requested; it never rejects.
 */
export function showOpenError(error: unknown): Promise<void> {
    return showActionError(error, { messageKey: 'MessageViewLoadFailed' });
}
