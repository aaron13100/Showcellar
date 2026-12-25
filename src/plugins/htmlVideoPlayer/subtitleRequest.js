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
        const abort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve();
        }, ms);
        signal.addEventListener('abort', abort, { once: true });
    });
}

/**
 * The subtitle requests of the player's two text tracks: the first is track 0,
 * the second is track 1. Each has its own signal, replaced when that track is
 * torn down, so what was started for it ends and installs nothing. Picking the
 * same track again tears nothing down, so a track still being prepared is kept.
 */
export class SubtitleRequests {
    // eslint-disable-next-line compat/compat -- lib/legacy installs abortcontroller-polyfill before the app starts.
    #controllers = [ new AbortController(), new AbortController() ];
    #busy;
    #idle;

    /**
     * @param {object} indicator
     * @param {() => void} indicator.busy - A request started waiting.
     * @param {() => void} indicator.idle - That request ended, however it ended.
     */
    constructor({ busy, idle }) {
        this.#busy = busy;
        this.#idle = idle;
    }

    /**
     * @param {number} [track] - 1 for the second track, anything else for the first.
     * @returns {AbortSignal} Aborted once that track is torn down.
     */
    signal(track) {
        return this.#controllers[track === 1 ? 1 : 0].signal;
    }

    /**
     * @param {number} [track] - The track being torn down, or undefined for both.
     */
    abandon(track) {
        for (const index of track === 0 || track === 1 ? [ track ] : [ 0, 1 ]) {
            this.#controllers[index].abort();
            // eslint-disable-next-line compat/compat -- lib/legacy installs abortcontroller-polyfill before the app starts.
            this.#controllers[index] = new AbortController();
        }
    }

    /**
     * {@link requestSubtitle}, shown to the viewer as waiting for as long as it takes.
     *
     * @template T
     * @param {string} url - The track's address.
     * @param {object} request
     * @param {AbortSignal} request.signal - From {@link SubtitleRequests#signal}.
     * @param {(response: Response) => T | Promise<T>} request.read - Takes what is needed from the answer.
     * @returns {Promise<T>}
     */
    async load(url, { signal, read }) {
        this.#busy();
        try {
            return await requestSubtitle(url, { signal, read });
        } finally {
            this.#idle();
        }
    }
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
