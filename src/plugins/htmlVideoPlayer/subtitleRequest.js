// SlopTank modification notice: added or changed by SlopTank on 2026-12-25.
/**
 * Asking the server for a subtitle track it may still have to prepare.
 *
 * Preparing a track means reading the whole video, which takes as long as it
 * takes, so the request has no deadline of its own: it ends when the server
 * answers or when the viewer leaves the track (the caller's signal). Something
 * between the browser and the server can give up first. The server carries on
 * preparing, so the track is then asked for again.
 */
import { currentTimeMs } from 'utils/clock';
import { fetchWithTimeout, NO_DEADLINE } from 'utils/fetch';

/** What a proxy answers when it stops waiting for the server. */
const PROXY_STOPPED_WAITING = new Set([504, 524]);
/**
 * A connection that drops after waiting this long was a wait cut short (a
 * browser or network idle limit). One that fails sooner is a failure.
 */
const CUT_WAIT_MS = 60_000;
const ASK_AGAIN_AFTER_MS = 3_000;

/** The server answered a subtitle request with a failure. */
export class SubtitleRequestError extends Error {
    constructor(status) {
        super(`HTTP ${status}`);
        this.name = 'SubtitleRequestError';
        this.code = 'SUBTITLE_REQUEST_FAILED';
        this.hint = 'Choosing the subtitle track again asks the server again.';
        this.status = status;
    }
}

function pause(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason);
            return;
        }
        let timer;
        const abort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve();
        }, ms);
        signal.addEventListener('abort', abort, { once: true });
    });
}

/**
 * Wait for a subtitle track for as long as the caller still wants it.
 *
 * @template T
 * @param {string} url - The track's address.
 * @param {object} request
 * @param {AbortSignal} request.signal - Aborted when the viewer leaves the track.
 * @param {(response: Response) => T | Promise<T>} request.read - Takes what is needed from a successful answer.
 * @returns {Promise<T>} What `read` returned. Rejects with the server's failure, or when the signal aborts.
 */
export async function requestSubtitle(url, { signal, read }) {
    for (;;) {
        const askedAt = currentTimeMs();
        try {
            const answer = await fetchWithTimeout(url, { signal }, NO_DEADLINE, async response => {
                if (PROXY_STOPPED_WAITING.has(response.status)) return { ready: false };
                if (!response.ok) throw new SubtitleRequestError(response.status);
                return { ready: true, value: await read(response) };
            });
            if (answer.ready) return answer.value;
        } catch (error) {
            const waitCutShort = error instanceof TypeError && currentTimeMs() - askedAt >= CUT_WAIT_MS;
            if (!waitCutShort || signal.aborted) throw error;
            console.warn('The connection was cut while the server prepared a subtitle track; asking again', error);
        }
        await pause(ASK_AGAIN_AFTER_MS, signal);
    }
}
