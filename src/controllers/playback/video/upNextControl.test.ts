// SlopTank modification notice: added or changed by SlopTank on 2026-10-07, 2026-11-15, 2026-12-04, 2026-12-10, 2026-12-19.
/**
 * Up Next prompt timing (c189, c331).
 *
 * The prompt must fire at the server-computed episode content-end boundary
 * when one is supplied, which happens only for a detected credits start
 * (terminal Outro; c331 withholds the RuntimePercentage watched threshold):
 * that boundary is authoritative, so the fixed 30/35/40-second timing and the
 * 10-minute floor do not apply in that branch. Sparse updates or a seek may
 * cross the former 20-seconds-remaining threshold before the next observation.
 * The prompt is suppressed at or after natural end. When no boundary is
 * available (legacy server, fetch
 * failure) the prompt keeps exactly the historical fixed-timing behavior.
 *
 * Driven through createUpNextControl with a plain playback adapter literal in
 * the style of src/components/playback/skipsegment.test.ts; userSettings, the
 * event utility, the OSD visibility controller and the upnext dialog all run
 * for real, so a fired prompt is observable as the rendered card holding the
 * OSD's 'upnext' menu. With no server connected the dialog keeps its static
 * "next episode" text.
 *
 * The preload happens at module-collect time, outside every per-test
 * budget: a cold transform of the dialog's import graph costs tens of
 * seconds on this contended box, which would blow any in-test ceiling once
 * the whole directory runs in parallel workers. With it cached, the
 * dynamic import inside showComingUpNext resolves in microtasks, so the
 * in-test poll budgets below are generous, load-independent ceilings.
 */
import { describe, expect, it } from 'vitest';

import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from 'constants/time';
import * as userSettings from 'scripts/settings/userSettings';
// Preload the real dialog module so the dynamic import in showComingUpNext
// resolves from cache; see the module comment above.
import '../../../components/upnextdialog/upnextdialog';
import { createEpisodeContentEndRequestTracker, fetchEpisodeContentEnd } from './episodeContentEnd';
import { createOsdInset } from './osdInset';
import { createOsdVisibility } from './osdVisibility';
import { createUpNextControl } from './upNextControl';

const RUNTIME_TICKS = 45 * TICKS_PER_MINUTE;
/** Poll ceiling; the cached import settles in milliseconds, not seconds. */
const SETTLED_BUDGET_MS = 5_000;
const POLL_INTERVAL_MS = 100;

const NEXT_EPISODE = { Id: 'next-episode', Type: 'Episode', Name: 'Next Episode' };

interface HarnessOptions {
    overlayEnabled?: boolean;
    /** What the queue holds after the current episode; null on the last one. */
    queued?: typeof NEXT_EPISODE | null;
    /** The server lookup of the queued item; the real manager rejects with no reason on an empty queue. */
    fetchNext?: () => Promise<unknown>;
}

function createUpNext({ overlayEnabled = true, queued = NEXT_EPISODE, fetchNext }: HarnessOptions = {}) {
    const queue = { next: queued };
    let nextItemRequests = 0;
    const playback = {
        duration: () => RUNTIME_TICKS,
        getNextItem: () => (queue.next ? { item: queue.next } : null),
        nextItem: () => {
            nextItemRequests += 1;
            if (fetchNext) return fetchNext();
            return queue.next ? Promise.resolve(queue.next) : Promise.reject();
        }
    };
    const view = document.createElement('div');
    view.innerHTML = '<div class="osdHeader"></div><div class="videoOsdBottom videoOsdBottom-hidden hide"></div>'
        + '<div class="upNextContainer hide"></div>';
    const controls = view.querySelector('.videoOsdBottom') as HTMLElement;
    const card = view.querySelector('.upNextContainer') as HTMLElement;
    const osd = createOsdVisibility({
        headerElement: view.querySelector('.osdHeader') as HTMLElement,
        osdBottomElement: controls,
        canAutoHide: () => false,
        toggleSubtitleSync: () => undefined,
        osdInset: createOsdInset({ controlsElement: controls })
    });
    userSettings.enableNextVideoInfoOverlay(overlayEnabled);
    const upNext = createUpNextControl({ view, playback, osd });
    return {
        upNext,
        osd,
        queue,
        promptShown: () => osd.getVisibleMenu() === 'upnext' && !card.classList.contains('hide'),
        cardRendered: () => card.childElementCount > 0,
        /** What a mouse move or key press does: ask for the playback controls and report whether they appeared. */
        askForControls: () => {
            osd.showOsd();
            return !controls.classList.contains('hide') && !controls.classList.contains('videoOsdBottom-hidden');
        },
        nextItemRequests: () => nextItemRequests
    };
}

/** Polls until check() holds or the budget runs out, whichever is first. */
async function settleUntil(check: () => boolean, budgetMs: number) {
    const deadline = Date.now() + budgetMs;
    while (!check() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
    }
}

const episode = { Id: 'current-episode', Type: 'Episode' };
// The card reads the runtime for its countdown; 0 means unknown, so it starts none.
const player = { name: 'Test Video Player', isLocalPlayer: true, duration: () => 0 };

describe('showComingUpNextIfNeeded content-end boundary', () => {
    it('prompts at the content-end boundary even with 100 seconds remaining', async () => {
        const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown } = createUpNext();

        upNext.showComingUpNextIfNeeded(player, episode, boundary, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(true);
    }, 30_000);

    it('does not prompt just under the content-end boundary', async () => {
        const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown, nextItemRequests } = createUpNext();

        upNext.showComingUpNextIfNeeded(player, episode, boundary - 1, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(false);
        expect(nextItemRequests()).toBe(0);
    }, 15_000);

    it('ignores the 10-minute floor when a boundary is present', async () => {
        const shortRuntime = 5 * TICKS_PER_MINUTE;
        const boundary = shortRuntime - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown } = createUpNext();

        upNext.showComingUpNextIfNeeded(player, episode, boundary, shortRuntime, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(true);
    }, 15_000);

    it('prompts on the first sparse update after crossing the old 20-second guard', async () => {
        const boundary = RUNTIME_TICKS - 24 * TICKS_PER_SECOND;
        const { upNext, promptShown, nextItemRequests } = createUpNext();

        // A timeupdate jump of 5 seconds leaves only 19 seconds, so a
        // competing remaining-time guard would incorrectly suppress it.
        upNext.showComingUpNextIfNeeded(player, episode, boundary + 5 * TICKS_PER_SECOND, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(true);
        expect(nextItemRequests()).toBe(1);
    }, 15_000);

    it('prompts after a seek beyond the old 20-second window but before natural end', async () => {
        const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown, nextItemRequests } = createUpNext();

        upNext.showComingUpNextIfNeeded(player, episode, RUNTIME_TICKS - TICKS_PER_SECOND, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(true);
        expect(nextItemRequests()).toBe(1);
    }, 15_000);

    it('does not prompt at or after natural end even when the boundary was crossed', async () => {
        const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown, nextItemRequests } = createUpNext();

        upNext.showComingUpNextIfNeeded(player, episode, RUNTIME_TICKS, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(false);
        expect(nextItemRequests()).toBe(0);
    }, 15_000);

    it('does not prompt past the boundary when the next-video overlay is disabled', async () => {
        const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
        const { upNext, promptShown, nextItemRequests } = createUpNext({ overlayEnabled: false });

        upNext.showComingUpNextIfNeeded(player, episode, boundary, RUNTIME_TICKS, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);

        expect(promptShown()).toBe(false);
        expect(nextItemRequests()).toBe(0);
    }, 15_000);
});

describe('showComingUpNextIfNeeded legacy fixed timing', () => {
    it('keeps the 35-second window for a 45-minute episode with no boundary', async () => {
        const withoutBoundary = createUpNext();

        withoutBoundary.upNext.showComingUpNextIfNeeded(
            player, episode, RUNTIME_TICKS - 100 * TICKS_PER_SECOND, RUNTIME_TICKS, undefined);
        await settleUntil(withoutBoundary.promptShown, SETTLED_BUDGET_MS);
        expect(withoutBoundary.promptShown()).toBe(false);
        expect(withoutBoundary.nextItemRequests()).toBe(0);

        const insideWindow = createUpNext();
        insideWindow.upNext.showComingUpNextIfNeeded(
            player, episode, RUNTIME_TICKS - 34 * TICKS_PER_SECOND, RUNTIME_TICKS, undefined);
        await settleUntil(insideWindow.promptShown, SETTLED_BUDGET_MS);
        expect(insideWindow.promptShown()).toBe(true);
    }, 30_000);
});

/**
 * c331: the EpisodeContentEnd answer flows through the real fetch, the real
 * request tracker and the real control, the same path video/index.js takes
 * (fetch result ContentEndTicks into setBoundaryTicks, getBoundaryTicks into
 * showComingUpNextIfNeeded). Only the apiClient is a stand-in.
 */
describe('Up Next timing from the EpisodeContentEnd answer (c331)', () => {
    /** A 53-minute episode: its fixed window opens 40 seconds before the end, at 3140 s. */
    const runtimeTicks = 3180 * TICKS_PER_SECOND;

    async function boundaryFrom(answer: Promise<unknown>) {
        const apiClient = {
            getUrl: (url: string) => `http://localhost/${url}`,
            ajax: () => answer
        };
        const tracker = createEpisodeContentEndRequestTracker();
        const request = tracker.begin({ Type: 'Episode', ServerId: 'server-1', Id: episode.Id }, 'play-session-1');
        const result = await fetchEpisodeContentEnd(apiClient, episode.Id);
        tracker.setBoundaryTicks(request!, result?.ContentEndTicks ?? null);
        return tracker.getBoundaryTicks();
    }

    async function expectPromptAt(boundary: number | null, seconds: number, shown: boolean) {
        const { upNext, promptShown, nextItemRequests } = createUpNext();
        upNext.showComingUpNextIfNeeded(player, episode, seconds * TICKS_PER_SECOND, runtimeTicks, boundary);
        await settleUntil(promptShown, SETTLED_BUDGET_MS);
        expect(promptShown()).toBe(shown);
        expect(nextItemRequests()).toBe(shown ? 1 : 0);
    }

    it('does not prompt at 2900 s for a RuntimePercentage answer at 90 percent, and prompts at 3141 s', async () => {
        const boundary = await boundaryFrom(Promise.resolve({
            ContentEndTicks: 2862 * TICKS_PER_SECOND, Source: 'RuntimePercentage'
        }));

        await expectPromptAt(boundary, 2900, false);
        await expectPromptAt(boundary, 3141, true);
    }, 30_000);

    it('prompts at 2920 s for a TerminalOutro answer at 2920 s', async () => {
        const boundary = await boundaryFrom(Promise.resolve({
            ContentEndTicks: 2920 * TICKS_PER_SECOND, Source: 'TerminalOutro'
        }));

        await expectPromptAt(boundary, 2919, false);
        await expectPromptAt(boundary, 2920, true);
    }, 30_000);

    it('uses the fixed end window when the fetch fails', async () => {
        const boundary = await boundaryFrom(Promise.reject(new Error('network error')));

        expect(boundary).toBeNull();
        await expectPromptAt(boundary, 3139, false);
        await expectPromptAt(boundary, 3141, true);
    }, 30_000);
});

describe('Up Next when no card can be shown', () => {
    const boundary = RUNTIME_TICKS - 100 * TICKS_PER_SECOND;
    const update = (control: ReturnType<typeof createUpNext>, ticks = boundary) =>
        control.upNext.showComingUpNextIfNeeded(player, episode, ticks, RUNTIME_TICKS, boundary);
    const menuClaimed = (control: ReturnType<typeof createUpNext>) => () => control.osd.getVisibleMenu() === 'upnext';

    /** A next-episode lookup the test answers when it chooses to. */
    function slowLookup() {
        const lookup: { deliver: (item: unknown) => void } = { deliver: () => undefined };
        const control = createUpNext({ fetchNext: () => new Promise(resolve => {
            lookup.deliver = resolve;
        }) });
        return { control, lookup };
    }

    it('leaves the controls usable on the last episode of the queue', async () => {
        const last = createUpNext({ queued: null });

        update(last);
        await settleUntil(menuClaimed(last), SETTLED_BUDGET_MS);

        expect(last.cardRendered()).toBe(false);
        expect(last.askForControls()).toBe(true);
    }, 15_000);

    it('does nothing when the outro prompt fires on the last episode', async () => {
        const last = createUpNext({ queued: null });

        last.upNext.onPromptSkip.call(player, null, { EndTicks: RUNTIME_TICKS });
        await settleUntil(menuClaimed(last), SETTLED_BUDGET_MS);

        expect(last.nextItemRequests()).toBe(0);
        expect(last.askForControls()).toBe(true);
    }, 15_000);

    it('offers an episode queued after the prompt point had passed', async () => {
        const control = createUpNext({ queued: null });
        update(control);
        await settleUntil(menuClaimed(control), SETTLED_BUDGET_MS);

        control.queue.next = NEXT_EPISODE;
        update(control, boundary + TICKS_PER_SECOND);
        await settleUntil(control.promptShown, SETTLED_BUDGET_MS);

        expect(control.promptShown()).toBe(true);
    }, 30_000);

    it('leaves the controls usable and asks once when the next episode cannot be fetched', async () => {
        const failing = createUpNext({ fetchNext: () => Promise.reject(Object.assign(new Error('gone'), { status: 404 })) });

        update(failing);
        await settleUntil(() => failing.nextItemRequests() > 0, SETTLED_BUDGET_MS);
        await settleUntil(() => false, POLL_INTERVAL_MS);
        update(failing, boundary + TICKS_PER_SECOND);
        await settleUntil(() => failing.nextItemRequests() > 1, SETTLED_BUDGET_MS);

        expect(failing.nextItemRequests()).toBe(1);
        expect(failing.cardRendered()).toBe(false);
        expect(failing.askForControls()).toBe(true);
    }, 30_000);

    it('waits for the controls to close when they were opened during the lookup', async () => {
        const { control, lookup } = slowLookup();
        update(control);
        await settleUntil(() => control.nextItemRequests() > 0, SETTLED_BUDGET_MS);

        expect(control.askForControls()).toBe(true);
        lookup.deliver(NEXT_EPISODE);
        await settleUntil(control.cardRendered, SETTLED_BUDGET_MS);
        expect(control.cardRendered()).toBe(false);

        control.osd.hideOsd();
        update(control, boundary + TICKS_PER_SECOND);
        await settleUntil(() => control.nextItemRequests() > 1, SETTLED_BUDGET_MS);
        lookup.deliver(NEXT_EPISODE);
        await settleUntil(control.promptShown, SETTLED_BUDGET_MS);
        expect(control.promptShown()).toBe(true);
    }, 30_000);

    it('drops a result that arrives after playback moved on', async () => {
        const { control, lookup } = slowLookup();
        update(control);
        await settleUntil(() => control.nextItemRequests() > 0, SETTLED_BUDGET_MS);

        control.upNext.reset();
        lookup.deliver(NEXT_EPISODE);
        await settleUntil(control.cardRendered, SETTLED_BUDGET_MS);

        expect(control.cardRendered()).toBe(false);
        expect(control.askForControls()).toBe(true);
    }, 15_000);
});
