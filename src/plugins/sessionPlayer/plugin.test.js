// SlopTank modification notice: added or changed by SlopTank on 2026-12-13, 2026-12-14.
/**
 * Regression (t_261204_160422_448): from a second browser controlling a
 * playing one, the shuffle and repeat buttons showed nothing, the shuffle
 * button threw "current value for shufflequeue is invalid", and "Clear queue"
 * was offered although choosing it did nothing. Driven through the real
 * playbackManager and Remote Control player, fed by the same "Sessions"
 * message the server pushes. The one stand-in is the server's API client.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Loaded here, not inside a hook: loading these takes longer than a hook's time limit on a busy machine.
import RemoteControl from 'components/remotecontrol/remotecontrol';
import { appRouter } from 'components/router/appRouter';
import queueTemplate from 'controllers/playback/queue/index.html';
import 'plugins/sessionPlayer/plugin';
import { ServerConnections } from 'lib/jellyfin-apiclient';
import { getCommands } from 'components/itemContextMenu';
import { playbackManager } from 'components/playback/playbackmanager';
import { pluginManager } from 'components/pluginManager';
import globalize from 'lib/globalize';
import serverNotifications from 'scripts/serverNotifications';
import { loadDynamicModule } from 'utils/dynamicImport';
import Events from 'utils/events';

// The now-playing bar reads the current page as soon as it loads, so the router has a history first.
appRouter.history = { location: { pathname: '/queue' }, listen: () => () => undefined };
await loadDynamicModule(() => import('components/nowPlayingBar/nowPlayingBar'), 'components/nowPlayingBar/nowPlayingBar');

const SERVER_ID = 'remote-session-test-server';
const SESSION_ID = 'session-playing';
const QUEUE = [
    { Id: 'track-1', PlaylistItemId: 'entry-1' },
    { Id: 'track-2', PlaylistItemId: 'entry-2' }
];

const sentCommands = [];
const tracks = QUEUE.map(({ Id }) => ({ Id, ServerId: SERVER_ID, Name: Id, Type: 'Audio', MediaType: 'Audio' }));
const apiClient = {
    serverId: () => SERVER_ID,
    serverInfo: () => ({ Id: SERVER_ID }),
    serverAddress: () => 'http://remote-session.test',
    accessToken: () => 'token',
    getSavedEndpointInfo: () => ({ IsInNetwork: true }),
    getEndpointInfo: () => Promise.resolve({ IsInNetwork: true }),
    deviceId: () => 'controlling-device',
    getCurrentUserId: () => 'user-1',
    getCurrentUser: () => Promise.resolve({ Id: 'user-1', Configuration: {}, Policy: {} }),
    getItems: () => Promise.resolve({ Items: tracks, TotalRecordCount: tracks.length }),
    getItem: (_userId, itemId) => Promise.resolve(tracks.find(track => track.Id === itemId)),
    getUrl: path => `http://remote-session.test/${path}`,
    getScaledImageUrl: itemId => `http://remote-session.test/image/${itemId}`,
    sendMessage: () => undefined,
    isMessageChannelOpen: () => true,
    sendCommand(sessionId, command) {
        sentCommands.push({ sessionId, ...command });
        return Promise.resolve();
    }
};

function sessionPlaying(playState) {
    return {
        Id: SESSION_ID,
        PlayState: { PositionTicks: 0, IsPaused: true, ...playState },
        NowPlayingItem: { ...tracks[1] },
        NowPlayingQueue: QUEUE,
        PlaylistItemId: 'entry-2'
    };
}

/** What the server pushes to a controlling browser. */
function serverSends(playState) {
    Events.trigger(serverNotifications, 'Sessions', [apiClient, [sessionPlaying(playState)]]);
}

const remotePlayer = () => pluginManager.plugins.find(plugin => plugin.id === 'remoteplayer');

/** Picks the playing session as the target, as from the cast menu. */
function controlSession(supportedCommands) {
    const player = remotePlayer();
    player.lastPlayerData = undefined;
    playbackManager.setActivePlayer(player, {
        id: SESSION_ID, name: 'Living room', playerName: player.name, isLocalPlayer: false, supportedCommands
    });
}

beforeAll(async () => {
    globalize.register({ name: 'core', strings: [] });
    globalize.defaultModule('core');
    ServerConnections.addApiClient(apiClient);
    ServerConnections.setLocalApiClient(apiClient);
    await pluginManager.loadPlugin(loadDynamicModule(() => import('plugins/sessionPlayer/plugin'), 'plugins/sessionPlayer/plugin'));
});

describe('controlling another session', () => {
    beforeEach(() => {
        sentCommands.length = 0;
        controlSession([]);
        serverSends({ RepeatMode: 'RepeatAll', PlaybackOrder: 'Shuffle' });
    });

    it('shows the playing session\'s repeat and shuffle modes', () => {
        expect(playbackManager.getRepeatMode()).toBe('RepeatAll');
        expect(playbackManager.getQueueShuffleMode()).toBe('Shuffle');
    });

    it('reads a session that reports no order as not shuffled', () => {
        serverSends({ RepeatMode: 'RepeatNone' });

        expect(playbackManager.getQueueShuffleMode()).toBe('Sorted');
    });

    it.each([
        ['Shuffle', 'Sorted'],
        ['Default', 'Shuffle']
    ])('the shuffle button on a session in %s order asks it for %s', (order, mode) => {
        serverSends({ PlaybackOrder: order });

        playbackManager.toggleQueueShuffleMode();

        expect(sentCommands).toEqual([{ sessionId: SESSION_ID, Name: 'SetShuffleQueue', Arguments: { ShuffleMode: mode } }]);
    });

    it('announces a change of the session\'s order, as it does for repeat', () => {
        const events = [];
        const record = e => events.push(e.type);
        Events.on(remotePlayer(), 'shufflequeuemodechange', record);
        Events.on(remotePlayer(), 'repeatmodechange', record);

        serverSends({ RepeatMode: 'RepeatAll', PlaybackOrder: 'Default' });

        Events.off(remotePlayer(), 'shufflequeuemodechange', record);
        Events.off(remotePlayer(), 'repeatmodechange', record);
        expect(events).toEqual(['shufflequeuemodechange']);
    });

    it('answers where the current item sits in the session\'s queue', async () => {
        await expect.poll(() => remotePlayer().playlist.length).toBe(QUEUE.length);

        expect(playbackManager.getCurrentPlaylistIndex()).toBe(1);
    });

    it('does not offer "Clear queue", which it cannot carry out', async () => {
        const ids = (await getCommands({
            item: tracks[0], user: { Policy: {} }, stopPlayback: true, clearQueue: true
        })).map(command => command.id);

        expect(ids).toContain('stopPlayback');
        expect(ids).not.toContain('clearQueue');
    });
});

describe('the shuffle button of a controlled player', () => {
    let queuePage;

    beforeAll(() => {
        document.body.insertAdjacentHTML('beforeend', '<div class="backdropContainer"></div><div class="backgroundContainer"></div>' + queueTemplate);
        queuePage = document.querySelector('#nowPlayingPage');
        window.CustomElements.upgradeSubtree(queuePage);
        const remoteControl = new RemoteControl();
        remoteControl.init(queuePage, queuePage.querySelector('.remoteControlContent'));
        remoteControl.onShow();
    });

    afterAll(async () => {
        // The page's item list loads this on attach; finish it before the test DOM goes away.
        await loadDynamicModule(() => import('components/multiSelect/multiSelect'), 'components/multiSelect/multiSelect');
        document.body.innerHTML = '';
        await new Promise(resolve => setTimeout(resolve));
    });

    // A Chromecast session offers repeat but not SetShuffleQueue: its receiver keeps no playback order.
    it.each([
        ['is offered where the player can set the order', ['SetRepeatMode', 'SetShuffleQueue'], false],
        ['is hidden where the player cannot set the order', ['SetRepeatMode'], true]
    ])('%s', (_title, supportedCommands, hidden) => {
        playbackManager.setDefaultPlayerActive();
        controlSession(supportedCommands);
        serverSends({ RepeatMode: 'RepeatNone' });

        const buttons = [
            ...document.querySelectorAll('.nowPlayingBar .btnShuffleQueue'),
            ...queuePage.querySelectorAll('.btnShuffleQueue')
        ];
        expect(buttons.length).toBeGreaterThan(1);
        expect(buttons.map(button => button.classList.contains('hide'))).toEqual(buttons.map(() => hidden));
    });
});

describe('the playing browser', () => {
    const localPlayer = {
        name: 'i359-local-player',
        isLocalPlayer: true,
        getVolume: () => 100,
        isMuted: () => false,
        paused: () => true,
        currentTime: () => 0,
        duration: () => 1000
    };
    const report = () => playbackManager.getPlayerState(localPlayer, tracks[0], { Id: 'source-1', MediaStreams: [], RunTimeTicks: 600000000 }).PlayState;

    it.each([
        ['Sorted', 'Default'],
        ['Shuffle', 'Shuffle']
    ])('reports %s as PlaybackOrder %s, the field the server keeps', (mode, order) => {
        playbackManager._playQueueManager.setShuffleMode(mode);

        expect(report().PlaybackOrder).toBe(order);
    });

    it('still offers "Clear queue" for its own queue', () => {
        expect(playbackManager.canClearQueue(localPlayer)).toBe(true);
    });
});
