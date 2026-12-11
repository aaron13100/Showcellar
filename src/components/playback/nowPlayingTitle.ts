// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
/**
 * The title of the item the video player is showing, for app chrome drawn
 * outside the player view.
 *
 * Held as a value to read rather than announced as an event: the player
 * toolbar mounts after the view has already named what it is playing, so an
 * announcement made before then was lost and the toolbar stayed untitled for
 * the whole item.
 */

let title = '';
const listeners = new Set<() => void>();

/** @returns The composed title, or an empty string when nothing is named. */
export function getNowPlayingTitle(): string {
    return title;
}

/**
 * Names what the player is showing.
 *
 * @param next The composed title, or an empty string to drop it.
 */
export function setNowPlayingTitle(next: string): void {
    title = next;
    listeners.forEach(listener => {
        listener();
    });
}

/**
 * Subscribes to title changes.
 *
 * @param listener Called after every change; read the value with getNowPlayingTitle.
 * @returns An unsubscribe function.
 */
export function subscribeToNowPlayingTitle(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
