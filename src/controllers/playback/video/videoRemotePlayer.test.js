// SlopTank modification notice: added or changed by SlopTank on 2026-12-10.
import { createMemoryHistory } from 'history';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { playbackManager } from '../../../components/playback/playbackmanager';
import { appRouter } from '../../../components/router/appRouter';
import { loadDynamicModule } from '../../../utils/dynamicImport';
import template from './index.html';

/**
 * The video page with another device selected as the player. The real
 * controller, template, playbackManager and appRouter (over a memory history)
 * run; the players are real-but-test-configured implementations, since neither
 * an HTML video element nor a remote session exists under jsdom.
 */
let createVideoOsd;

beforeAll(async () => {
    // The controller's import graph reaches libraryMenu, which fills the app
    // shell's header and drawer as soon as it loads, so the shell comes first.
    document.body.insertAdjacentHTML('beforeend',
        '<div class="skinHeader"></div><div class="backgroundContainer"></div>'
        + '<div class="mainDrawer"><div class="scrollContainer mainDrawer-scrollContainer"></div></div>');
    ({ default: createVideoOsd } = await loadDynamicModule(() => import('./index'), './index'));
}, 120000);

function testPlayer({ id, isLocalPlayer }) {
    const calls = { stop: 0 };
    return {
        calls,
        id,
        name: id,
        isLocalPlayer,
        isPlaying: () => true,
        getPlaylist: () => Promise.resolve([]),
        getPlayerState: () => ({
            PlayState: { PositionTicks: 0, CanSeek: true },
            // No Id: nothing about this item is looked up on a server.
            NowPlayingItem: { Name: 'Item', MediaType: 'Video', Type: 'Movie' }
        }),
        getSupportedCommands: () => [],
        getRepeatMode: () => 'RepeatNone',
        getQueueShuffleMode: () => 'Sorted',
        getCurrentPlaylistItemId: () => null,
        getCurrentPlaylistIndex: () => 0,
        getPlaylistSync: () => [],
        currentTime: () => 0,
        duration: () => 0,
        paused: () => false,
        getVolume: () => 100,
        isMuted: () => false,
        canPlayMediaType: () => true,
        isFullscreen: () => false,
        // Only an in-page player describes the stream it is decoding.
        streamInfo: isLocalPlayer ? { mediaSource: { Id: 'item-1' } } : undefined,
        stop: () => {
            calls.stop += 1;
            return Promise.resolve();
        }
    };
}

const localPlayer = () => testPlayer({ id: 'htmlvideoplayer', isLocalPlayer: true });
const remotePlayer = () => testPlayer({ id: 'remoteplayer', isLocalPlayer: false });

function select(player) {
    playbackManager.setActivePlayer(player, { id: player.id, name: player.name, playerName: player.name, supportedCommands: [] });
}

function dispatch(view, type) {
    view.dispatchEvent(new CustomEvent(type, { detail: {} }));
}

/** appRouter defers the history write with setTimeout(0) and settles on the next viewshow. */
async function settleNavigation() {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.dispatchEvent(new CustomEvent('viewshow', { detail: {} }));
}

describe('video page with a remote player', () => {
    let view;
    let history;

    beforeEach(() => {
        history = createMemoryHistory({ initialEntries: [ '/web/details', '/web/video' ], initialIndex: 1 });
        appRouter.initialize(history);

        view = document.createElement('div');
        view.innerHTML = template;
        // jsdom has no customized built-ins, so the emby-slider elements
        // lack the methods the controller calls on them.
        view.querySelectorAll('input[type="range"]').forEach((slider) => {
            Object.assign(slider, {
                enableKeyboardDragging: () => undefined,
                setBufferedRanges: () => undefined,
                setIsClear: () => undefined,
                setKeyboardSteps: () => undefined
            });
        });
        document.body.append(view);
        createVideoOsd.call({}, view);
    });

    afterEach(async () => {
        dispatch(view, 'viewbeforehide');
        dispatch(view, 'viewdestroy');
        await settleNavigation();
        playbackManager._currentPlayer = null;
        view.remove();
    });

    it('replaces itself with the remote control page when opened with a remote selected', async () => {
        select(remotePlayer());

        dispatch(view, 'viewshow');
        await settleNavigation();

        expect(history.location.pathname).toBe('/web/queue');
        expect(history.index).toBe(1);
    });

    it('does not stop the remote when the page is left', () => {
        const remote = remotePlayer();
        select(remote);
        dispatch(view, 'viewshow');

        dispatch(view, 'viewbeforehide');

        expect(remote.calls.stop).toBe(0);
    });

    it('replaces itself with the remote control page after casting from it, without stopping the cast', async () => {
        select(localPlayer());
        dispatch(view, 'viewshow');
        await settleNavigation();
        expect(history.location.pathname).toBe('/web/video');

        const remote = remotePlayer();
        select(remote);
        await settleNavigation();

        expect(history.location.pathname).toBe('/web/queue');
        dispatch(view, 'viewbeforehide');
        expect(remote.calls.stop).toBe(0);
    });

    // On entry the page makes the document transparent (so the video behind
    // it shows) and asks a native app for fullscreen. Without a local player
    // to tear down, only the page can undo those.
    it.each([
        ['a remote is selected', () => select(remotePlayer())],
        ['nothing ever started playing', () => undefined]
    ])('leaves the next page opaque and windowed when %s', async (_name, choosePlayer) => {
        const fullscreenRequests = [];
        window.NativeShell = {
            enableFullscreen: () => fullscreenRequests.push('enable'),
            disableFullscreen: () => fullscreenRequests.push('disable')
        };
        onTestFinished(() => {
            delete window.NativeShell;
        });
        choosePlayer();
        dispatch(view, 'viewbeforeshow');
        dispatch(view, 'viewshow');
        await settleNavigation();

        dispatch(view, 'viewbeforehide');

        expect(document.documentElement.classList.contains('transparentDocument')).toBe(false);
        expect(fullscreenRequests).toEqual(['enable', 'disable']);
    });

    it('still stops local video when the page is left', async () => {
        const local = localPlayer();
        select(local);
        dispatch(view, 'viewshow');
        await settleNavigation();

        dispatch(view, 'viewbeforehide');

        expect(local.calls.stop).toBe(1);
    });
});
