// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import escapeHtml from 'escape-html';

import alert from 'components/alert';
import loading from 'components/loading/loading';
import globalize from 'lib/globalize';
import { errorSuffix } from 'scripts/errorSuffix';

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
        // The reason is the server's own text, so it is escaped: the dialog parses markup.
        alert({ title, text: escapeHtml(globalize.translate(messageKey) + suffix) })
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
