// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { expect, type Page } from '@playwright/test';

import {
    clickOsdControl,
    login,
    requireEpisodeItemId,
    test,
    VIDEO_ROUTE,
    wakeOsd
} from './fixtures';

test.setTimeout(240_000);

/**
 * The now-playing title on the video player.
 *
 * What the viewer is promised: the title of what is playing is on screen only
 * while the player controls are (owner, 2026-09-28), is drawn once, and never
 * shares pixels with a control, windowed, narrow and in full screen.
 *
 * The player header draws it. A second copy in the bottom-left corner sat on
 * top of the previous, rewind and pause buttons whenever the controls showed,
 * so these checks read what is on screen rather than one element: any extra
 * copy of the title, wherever it comes from, fails them.
 */

/** What the viewer sees of the title and the controls at one instant. */
interface TitleOnScreen {
    controlsUp: boolean;
    copies: number;
    clipped: boolean;
    overControls: string[];
}

async function startPlayback(page: Page, item: { itemId: string, serverId: string }) {
    await page.goto(`/web/details?id=${item.itemId}&serverId=${item.serverId}`);
    await page.locator('.mainDetailButtons .btnPlay:visible').click();
    await page.waitForURL(VIDEO_ROUTE, { timeout: 60_000 });

    const video = page.locator('video').first();
    await expect(video).toBeVisible({ timeout: 60_000 });
    await expect
        .poll(async () => video.evaluate((element: HTMLVideoElement) => !element.paused && element.readyState >= 2), {
            timeout: 60_000,
            message: 'expected the selected item to start playing'
        })
        .toBe(true);

    return video;
}

/**
 * Read the composed title the playback header was given.
 *
 * It reaches the screen through LibraryMenu.setTitle() (the skinHeader's
 * .pageTitle) and the now-playing title store the experimental toolbar reads.
 * textContent works while the header is faded or hidden.
 */
async function readHeaderTitle(page: Page): Promise<string> {
    await expect
        .poll(async () => (await page.locator('.skinHeader .pageTitle').textContent())?.trim() || '', {
            timeout: 60_000,
            message: 'expected the playback header to receive the composed title'
        })
        .not
        .toBe('');

    return (await page.locator('.skinHeader .pageTitle').textContent())?.trim() || '';
}

/** Wait until the playback header carries a title different from `previous`. */
async function waitForHeaderTitleChange(page: Page, previous: string): Promise<string> {
    await expect
        .poll(async () => (await page.locator('.skinHeader .pageTitle').textContent())?.trim() || '', {
            timeout: 60_000,
            message: 'expected the playback header to change for the next episode'
        })
        .not
        .toBe(previous);

    return (await page.locator('.skinHeader .pageTitle').textContent())?.trim() || '';
}

/** Measure every on-screen copy of `title` against every on-screen control. */
async function titleOnScreen(page: Page, title: string): Promise<TitleOnScreen> {
    return page.evaluate((expected: string) => {
        const shown = (node: Element) => {
            let opacity = 1;
            for (let n: Element | null = node; n; n = n.parentElement) {
                const style = window.getComputedStyle(n);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
                opacity *= Number.parseFloat(style.opacity);
            }
            return opacity >= 0.5;
        };
        const inViewport = (r: DOMRect) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0
            && r.left < window.innerWidth && r.top < window.innerHeight;
        const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1
            && a.top < b.bottom - 1 && b.top < a.bottom - 1;

        const copies = Array.from(document.body.querySelectorAll('*'))
            .filter(el => !el.childElementCount && (el.textContent || '').trim() === expected && shown(el))
            .map(el => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return { el, rects: Array.from(range.getClientRects()).filter(inViewport) };
            })
            .filter(copy => copy.rects.length > 0);
        const lines = copies.map(copy => copy.rects);

        // Cut off: past the screen, or past a box that hides its overflow (a
        // wrapped title in a one-line header loses its first and last rows).
        const visibleRegion = (el: Element) => {
            const region = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
            for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
                const style = window.getComputedStyle(n);
                if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
                const box = n.getBoundingClientRect();
                region.left = Math.max(region.left, box.left);
                region.top = Math.max(region.top, box.top);
                region.right = Math.min(region.right, box.right);
                region.bottom = Math.min(region.bottom, box.bottom);
            }
            return region;
        };
        const clipped = copies.some(({ el, rects }) => {
            const region = visibleRegion(el);
            return rects.some(r => r.left < region.left - 1 || r.right > region.right + 1
                || r.top < region.top - 3 || r.bottom > region.bottom + 3);
        });

        const overControls = Array.from(document.querySelectorAll('button, input[type="range"]'))
            .filter(el => shown(el) && inViewport(el.getBoundingClientRect()))
            .filter(control => lines.flat().some(line => overlaps(line, control.getBoundingClientRect())))
            .map(control => control.getAttribute('aria-label') || control.getAttribute('title') || control.className);

        // Scoped to the view on screen: a next-track transition leaves the
        // previous episode's view mounted but hidden.
        const bottom = document.querySelector('.page:not(.hide) .videoOsdBottom-maincontrols');

        return {
            controlsUp: !!bottom && !bottom.classList.contains('hide') && shown(bottom),
            copies: lines.length,
            clipped,
            overControls
        };
    }, title);
}

/**
 * Sit still until the OSD auto-hides, then keep sitting still.
 *
 * The viewer watching a movie does not move the pointer; the OSD hides itself
 * after ~3 idle seconds. Measured through the ancestor opacity chain (the
 * pattern of e2e/video-osd-chrome.spec.ts) because the hide is a transition,
 * and a mid-fade poll would read an element that is neither up nor away.
 */
async function waitUntilOsdHidden(page: Page): Promise<void> {
    await expect
        .poll(async () => page.evaluate(() => {
            let opacity = 1;
            // Scoped to the on-screen view: after a next-track transition the
            // previous episode's view stays mounted hidden, and the first
            // unscoped match can be that stale copy.
            let node: Element | null = document.querySelector('.page:not(.hide) .videoOsdBottom-maincontrols');
            while (node) {
                const style = window.getComputedStyle(node);
                if (style.display === 'none' || style.visibility === 'hidden') return 0;
                opacity *= Number.parseFloat(style.opacity) || 0;
                node = node.parentElement;
            }
            return opacity;
        }), {
            timeout: 30_000,
            message: 'expected the OSD controls to auto-hide while playback continues'
        })
        .toBeLessThan(0.05);
}

/** Wait until the document is (or is no longer) in element fullscreen. */
async function waitForFullscreen(page: Page, fullscreen: boolean): Promise<void> {
    await expect
        .poll(() => page.evaluate(() => document.fullscreenElement !== null), {
            timeout: 20_000,
            message: `expected the document to ${fullscreen ? 'enter' : 'leave'} fullscreen`
        })
        .toBe(fullscreen);
}

/**
 * Expect the title drawn once, whole, clear of every control, with the
 * controls up. One atomic sample, retried as a whole, with the OSD held awake
 * inside the poll so the idle timer cannot hide it between reads.
 */
async function expectTitleWithControls(page: Page, expected: string) {
    await expect
        .poll(async () => {
            await wakeOsd(page);
            return titleOnScreen(page, expected);
        }, {
            timeout: 30_000,
            message: 'expected the title drawn once, clear of the controls, while the controls are visible'
        })
        .toEqual({ controlsUp: true, copies: 1, clipped: false, overControls: [] });
}

/** Expect no copy of the title anywhere on screen. */
async function expectTitleGone(page: Page, expectation: { title: string, why: string }) {
    await expect
        .poll(() => titleOnScreen(page, expectation.title).then(seen => seen.copies), {
            timeout: 20_000,
            message: expectation.why
        })
        .toBe(0);
}

interface ItemDetails {
    Name?: string;
    SeriesName?: string;
    ParentIndexNumber?: number;
    IndexNumber?: number;
    ProductionYear?: number;
}

async function fetchItem(page: Page, itemId: string): Promise<ItemDetails> {
    return page.evaluate(async (id) => {
        const api = (window as unknown as {
            ApiClient: {
                getCurrentUserId(): string;
                // allow-same-type-params: mirrors the ApiClient.getItem signature owned by the api client library
                getItem(userId: string, itemId: string): Promise<Record<string, unknown>>;
            }
        }).ApiClient;
        return api.getItem(api.getCurrentUserId(), id) as unknown as ItemDetails;
    }, itemId);
}

async function leavePlayer(page: Page, title: string) {
    await page.goBack();
    await expect(page.locator('video')).toHaveCount(0);
    await expectTitleGone(page, { title, why: 'expected the title off screen after leaving the player' });
}

// @covers video.now_playing_title.tracks_osd_visibility
// @covers video.now_playing_title.episode_string_and_episode_transition
// @covers video.now_playing_title.outlives_controls
// @covers video.now_playing_title.drawn_once_clear_of_controls
test('the episode title shows with the controls, hides when they auto-hide, returns with a mouse move', async ({ page, config }) => {
    const episodeId = requireEpisodeItemId();
    await login(page, config.username, config.password);
    await startPlayback(page, { itemId: episodeId, serverId: config.serverId });

    const episode = await fetchItem(page, episodeId);
    const title = await readHeaderTitle(page);
    // The full wanted shape: "Series - S1:E1 - Episode" (the composer may
    // append a year).
    expect(title).toContain(episode.SeriesName || '');
    expect(title).toContain(`S${episode.ParentIndexNumber}:E${episode.IndexNumber}`);
    expect(title).toContain(episode.Name || '');

    // Controls up: the title is up with them.
    await expectTitleWithControls(page, title);
    await page.screenshot({ path: test.info().outputPath('windowed-controls-shown.png') });

    // Controls auto-hide while the viewer sits still: the title must go with
    // them -- this is the 2026-09-28 owner report, windowed variant.
    await waitUntilOsdHidden(page);
    await expectTitleGone(page, { title, why: 'expected the title to hide when the OSD auto-hides' });
    await page.screenshot({ path: test.info().outputPath('windowed-controls-hidden.png') });

    // A mouse move brings the controls back; the title comes back with them.
    await expectTitleWithControls(page, title);

    // A narrow window keeps the same promise.
    await page.setViewportSize({ width: 420, height: 740 });
    await expectTitleWithControls(page, title);
    await page.screenshot({ path: test.info().outputPath('narrow-controls-shown.png') });

    await leavePlayer(page, title);
});

// @covers video.now_playing_title.tracks_osd_visibility_fullscreen
// @covers video.now_playing_title.outlives_controls
// @covers video.now_playing_title.drawn_once_clear_of_controls
test('in full screen the title hides with the controls and returns with them', async ({ page, config }) => {
    const episodeId = requireEpisodeItemId();
    await login(page, config.username, config.password);
    await startPlayback(page, { itemId: episodeId, serverId: config.serverId });

    const title = await readHeaderTitle(page);

    // Enter real fullscreen through the control a viewer presses.
    await clickOsdControl(page, '.videoOsdBottom-maincontrols .btnFullscreen');
    await waitForFullscreen(page, true);

    // Controls up in fullscreen: the title is up with them.
    await expectTitleWithControls(page, title);

    // The owner-reported case: controls auto-hide in fullscreen, and the
    // name must leave the screen with them, not stay over the movie.
    await waitUntilOsdHidden(page);
    await expectTitleGone(page, { title, why: 'expected the title hidden in full screen once the controls hide' });
    await page.screenshot({ path: test.info().outputPath('fullscreen-controls-hidden.png') });

    // A mouse move in fullscreen brings the controls back, and the title
    // comes back with them.
    await expectTitleWithControls(page, title);

    // Leave fullscreen the way a viewer does: the same button, now the exit
    // control (a bare Escape keypress is not mapped to exiting fullscreen
    // by this player, observed 2026-09-29). Then leave the player.
    await clickOsdControl(page, '.videoOsdBottom-maincontrols .btnFullscreen');
    await waitForFullscreen(page, false);
    await leavePlayer(page, title);
});

// @covers video.now_playing_title.episode_string_and_episode_transition
// @covers video.now_playing_title.transition_clears_previous_title
test('the title follows the next episode and never shows the previous episode over the new one', async ({ page, config }) => {
    const episodeId = requireEpisodeItemId();
    await login(page, config.username, config.password);
    await startPlayback(page, { itemId: episodeId, serverId: config.serverId });

    const episode = await fetchItem(page, episodeId);
    const firstTitle = await readHeaderTitle(page);
    expect(firstTitle).toContain(episode.SeriesName || '');
    expect(firstTitle).toContain(`S${episode.ParentIndexNumber}:E${episode.IndexNumber}`);

    await expectTitleWithControls(page, firstTitle);

    await clickOsdControl(page, '.videoOsdBottom-maincontrols .btnNextTrack');

    const nextTitle = await waitForHeaderTitleChange(page, firstTitle);
    expect(nextTitle).toContain(episode.SeriesName || '');
    expect(nextTitle).not.toContain(episode.Name || '');

    await expectTitleWithControls(page, nextTitle);
    await expectTitleGone(page, { title: firstTitle, why: 'expected nothing of the previous episode title on screen' });
    await page.screenshot({ path: test.info().outputPath('next-episode-controls-shown.png') });

    // And when the controls idle-hide again, the title goes with them.
    await waitUntilOsdHidden(page);
    await expectTitleGone(page, {
        title: nextTitle,
        why: 'expected the title to hide when the OSD auto-hides after the episode transition'
    });

    await leavePlayer(page, nextTitle);
});

// @covers video.now_playing_title.gone_when_playback_ends
test('the title is gone when playback ends on its own', async ({ page, config }) => {
    test.info().annotations.push({
        type: 'note',
        description: 'Ends playback by reaching the end of the file, the natural path a viewer hits.'
    });

    await login(page, config.username, config.password);
    await page.goto(`/web/details?id=${config.itemId}&serverId=${config.serverId}`);
    await page.locator('.mainDetailButtons .btnPlay:visible').click();
    await page.waitForURL(VIDEO_ROUTE, { timeout: 60_000 });

    const video = page.locator('video').first();
    await expect(video).toBeVisible({ timeout: 60_000 });
    await expect
        .poll(async () => video.evaluate((element: HTMLVideoElement) => !element.paused && element.readyState >= 2), {
            timeout: 60_000
        })
        .toBe(true);

    // The movie keeps its composed shape (name plus year) and the same
    // controls-coupled visibility before the ending is reached.
    const movie = await fetchItem(page, config.itemId);
    const title = await readHeaderTitle(page);
    expect(title).toContain(movie.Name || '');
    expect(title).toContain(`(${movie.ProductionYear})`);
    await expectTitleWithControls(page, title);

    await expect
        .poll(() => video.evaluate((element: HTMLVideoElement) => element.duration), {
            timeout: 20_000,
            message: 'expected the playing file to report a duration'
        })
        .toBeGreaterThan(0);
    await video.evaluate((element: HTMLVideoElement) => {
        element.currentTime = Math.max(0, element.duration - 1);
    });

    // The app leaves the player when playback ends (appRouter.back()), and the
    // title must not survive it.
    await expect
        .poll(() => page.url(), { timeout: 60_000, message: 'expected the app to leave the player when playback ends' })
        .not
        .toMatch(VIDEO_ROUTE);
    await expectTitleGone(page, { title, why: 'expected the title off screen after playback ended' });
});
