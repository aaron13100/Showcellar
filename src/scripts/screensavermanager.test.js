// SlopTank modification notice: added or changed by SlopTank on 2026-12-10.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { playbackManager } from '../components/playback/playbackmanager';
import { pluginManager } from '../components/pluginManager';
import { PluginType } from '../types/plugin.ts';
import { loadDynamicModule } from '../utils/dynamicImport';
import * as userSettings from './settings/userSettings';

/**
 * When the screensaver may come up while a video plays. The real manager,
 * playbackManager and idle clock run; the players and the screensaver plugin
 * are real-but-test-configured implementations, since neither an HTML video
 * element nor a remote session exists under jsdom.
 */
let screensaverManager;
let shown = 0;

const screensaver = {
    id: 'testscreensaver',
    name: 'testscreensaver',
    type: PluginType.Screensaver,
    show: () => {
        shown += 1;
    },
    hide: () => Promise.resolve()
};

beforeAll(async () => {
    // Before the import, so the manager's own interval and idle clock are faked.
    vi.useFakeTimers();
    pluginManager.pluginsList.push(screensaver);
    userSettings.set('screensaver', screensaver.id, false);
    ({ default: screensaverManager } = await loadDynamicModule(() => import('./screensavermanager'), './screensavermanager'));
}, 120000);

afterEach(() => {
    screensaverManager.hide();
    shown = 0;
});

afterAll(() => {
    pluginManager.pluginsList.splice(pluginManager.pluginsList.indexOf(screensaver), 1);
    vi.useRealTimers();
});

function playVideoOn({ id, isLocalPlayer }) {
    const player = {
        id,
        name: id,
        isLocalPlayer,
        isPlaying: () => true,
        paused: () => false,
        getSupportedCommands: () => []
    };
    playbackManager.setActivePlayer(player, { id, name: id, playerName: id, supportedCommands: [] });
}

const idleForTenMinutes = () => vi.advanceTimersByTimeAsync(10 * 60 * 1000);

describe('screensaver during video playback', () => {
    it('stays off a video playing on this screen', async () => {
        playVideoOn({ id: 'htmlvideoplayer', isLocalPlayer: true });

        await idleForTenMinutes();

        expect(shown).toBe(0);
    });

    it('comes up while the video plays on another device', async () => {
        playVideoOn({ id: 'remoteplayer', isLocalPlayer: false });

        await idleForTenMinutes();

        expect(shown).toBe(1);
    });
});
