// SlopTank modification notice: added or changed by SlopTank on 2026-12-25.
/**
 * Subtitle tracks the server has to prepare before it can answer: the player
 * waits as long as the viewer stays on the track, leaves when they leave, and
 * says what went wrong when the server reports a failure.
 *
 * The server, the player and the libass and libpgs libraries are real. jsdom
 * has no Web Worker and no canvas, so those browser primitives are supplied
 * here, and the worker keeps what each library sends it.
 */
import { createServer } from 'node:http';
import { transferableAbortController } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ServerConnections } from 'lib/jellyfin-apiclient';
import globalize from '../../lib/globalize';
import HtmlVideoPlayer from './plugin';

const SERVER_ID = 'subtitle-request-server';
const FAKED_CLOCKS = ['setTimeout', 'clearTimeout', 'Date', 'performance'];
const TRACK = { srt: 0, otherSrt: 1, ass: 2, pgs: 3 };

const jsdom = {
    AbortController: globalThis.AbortController,
    ImageData: globalThis.ImageData,
    Worker: globalThis.Worker,
    getContext: HTMLCanvasElement.prototype.getContext
};
const players = [];
const asked = [];
const toWorkers = [];
let server;
let serverOrigin;

class RecordingWorker {
    addEventListener() { /* the worker never sends anything back */ }
    removeEventListener() { /* nothing was registered */ }
    postMessage(message) {
        toWorkers.push(message);
    }

    terminate() { /* there is no thread to end */ }
}

const blankContext = {
    clearRect() { /* nothing is drawn in jsdom */ },
    drawImage() { /* nothing is drawn in jsdom */ },
    putImageData() { /* nothing is drawn in jsdom */ },
    getImageData: () => ({ data: new Uint8ClampedArray(4) })
};

beforeAll(async () => {
    // Node's fetch only accepts Node's own AbortSignal, not jsdom's.
    globalThis.AbortController = transferableAbortController().constructor;
    globalThis.Worker = RecordingWorker;
    globalThis.ImageData = class {
        constructor(data, width, height) {
            Object.assign(this, { data, width, height });
        }
    };
    HTMLCanvasElement.prototype.getContext = () => blankContext;
    document.body.insertAdjacentHTML('beforeend', '<div class="backgroundContainer"></div><div class="backdropContainer"></div>');

    globalize.register({ name: 'core', strings: [{ lang: 'en-us', path: 'en-us.json' }] });
    globalize.defaultModule('core');
    await globalize.loadStrings('core');

    // Every subtitle request is held until the test answers it, like a track being prepared.
    server = createServer((incoming, response) => {
        const headers = { 'Access-Control-Allow-Origin': window.location.origin };
        if (!incoming.url.startsWith('/track/')) {
            response.writeHead(200, headers);
            response.end();
            return;
        }
        const held = {
            abandoned: false,
            answer(status, body = '') {
                response.writeHead(status, headers);
                response.end(body);
            },
            drop() {
                incoming.socket.destroy();
            }
        };
        response.on('close', () => {
            held.abandoned = !response.writableEnded;
        });
        asked.push(held);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    serverOrigin = `http://127.0.0.1:${server.address().port}`;

    let serverInfo = { Id: SERVER_ID };
    ServerConnections.addApiClient({
        accessToken: () => 'token',
        getNamedConfiguration: () => Promise.resolve({ EnableFallbackFont: false }),
        getUrl: path => `${serverOrigin}/${path}`,
        serverAddress: () => serverOrigin,
        serverId: () => SERVER_ID,
        serverInfo(info) {
            if (info) serverInfo = info;
            return serverInfo;
        }
    });
});

afterEach(() => {
    vi.useRealTimers();
    for (const player of players.splice(0)) player.destroy();
    document.querySelectorAll('.videoPlayerContainer, .toast').forEach(element => {
        element.remove();
    });
    server.closeAllConnections();
    asked.length = 0;
    toWorkers.length = 0;
});

afterAll(() => {
    globalThis.AbortController = jsdom.AbortController;
    globalThis.ImageData = jsdom.ImageData;
    globalThis.Worker = jsdom.Worker;
    HTMLCanvasElement.prototype.getContext = jsdom.getContext;
    server.close();
});

function cueList(text) {
    return JSON.stringify({ TrackEvents: [{ Text: text, StartPositionTicks: 0, EndPositionTicks: 36_000_000_000 }] });
}

async function startPlayer() {
    const player = new HtmlVideoPlayer();
    players.push(player);
    const stream = (name, Codec) => ({
        Type: 'Subtitle', Index: TRACK[name], Codec, IsExternal: true, DeliveryMethod: 'External', Path: `${serverOrigin}/track/${name}`
    });
    const options = {
        playMethod: 'DirectPlay',
        item: { Id: 'local:episode', ServerId: SERVER_ID },
        mediaSource: {
            Container: 'mp4',
            MediaStreams: [stream('srt', 'srt'), stream('otherSrt', 'srt'), stream('ass', 'ass'), stream('pgs', 'pgssub')]
        }
    };
    await player.createMediaElement(options);
    player._currentPlayOptions = options;
    vi.useFakeTimers({ toFake: FAKED_CLOCKS });
    return player;
}

/** Waits on the real server while letting the player's own timers run. */
function until(assertion) {
    return vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
        assertion();
    }, { timeout: 20_000 });
}

/**
 * Waits for the player to drop a request. waitFor moves the faked clock only
 * by its own interval, at most 10 s here, so a deadline cannot pass for this.
 */
function dropped(held) {
    return vi.waitFor(() => expect(held.abandoned).toBe(true), { timeout: 10_000 });
}

/** The subtitle request number `count`, once the server has received it. */
async function nthRequest(count) {
    await until(() => expect(asked.length).toBeGreaterThanOrEqual(count));
    return asked[count - 1];
}

const textIn = selector => document.querySelector(selector)?.textContent.replaceAll('\u200e', '') ?? null;
const shownText = () => textIn('.videoSubtitlesInner');
const toastText = () => document.querySelector('.toast')?.textContent ?? '';
const assTracks = () => toWorkers.filter(message => message.target === 'worker-init');
const pgsTracks = () => toWorkers.filter(message => message.op === 'loadFromUrl');

// The box runs a live server and other builds: a test may wait well past vitest's 5 s.
describe('a subtitle track the server is still preparing', { timeout: 30_000 }, () => {
    it('shows the text when preparing takes longer than 30 seconds', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        const first = await nthRequest(1);

        await vi.advanceTimersByTimeAsync(125_000);
        first.answer(200, cueList('ready at last'));

        await until(() => expect(shownText()).toBe('ready at last'));
    });

    it.each([504, 524])('asks again when a proxy stops waiting with %i', async status => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        (await nthRequest(1)).answer(status, 'gateway timeout');

        (await nthRequest(2)).answer(200, cueList('second ask'));

        await until(() => expect(shownText()).toBe('second ask'));
        expect(toastText()).toBe('');
    });

    it('asks again when the connection drops after a long wait', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        const first = await nthRequest(1);
        await vi.advanceTimersByTimeAsync(300_000);
        first.drop();

        (await nthRequest(2)).answer(200, cueList('after the drop'));

        await until(() => expect(shownText()).toBe('after the drop'));
    });

    it('cancels the request when the viewer changes track', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        const first = await nthRequest(1);

        player.setSubtitleStreamIndex(TRACK.otherSrt);
        const second = await nthRequest(2);

        await dropped(first);
        second.answer(200, cueList('new track'));
        await until(() => expect(shownText()).toBe('new track'));
    });

    it.each([
        ['turns subtitles off', player => player.setSubtitleStreamIndex(-1)],
        ['stops playback or moves to another item', player => player.stop(false)]
    ])('cancels the request when the viewer %s', async (_, leave) => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        const first = await nthRequest(1);

        void leave(player);

        await dropped(first);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(asked).toHaveLength(1);
        expect(toastText()).toBe('');
    });

    it('keeps waiting when the viewer picks the same track again', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        const first = await nthRequest(1);

        player.setSubtitleStreamIndex(TRACK.srt);
        await vi.advanceTimersByTimeAsync(1_000);
        first.answer(200, cueList('still wanted'));

        await until(() => expect(shownText()).toBe('still wanted'));
        expect(asked).toHaveLength(1);
    });

    it('shows the failure the server reports and asks again when the track is picked again', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        (await nthRequest(1)).answer(500, 'Error processing request.');

        await until(() => expect(toastText()).toBe('Subtitles could not be loaded (HTTP 500)'));
        expect(player.getSubtitleRenderingInfo().path).toBe('none');
        expect(asked).toHaveLength(1);

        player.setSubtitleStreamIndex(TRACK.srt);
        (await nthRequest(2)).answer(200, cueList('worked this time'));
        await until(() => expect(shownText()).toBe('worked this time'));
    });

    it('shows a connection that fails at once instead of asking again', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        (await nthRequest(1)).drop();

        await until(() => expect(toastText()).toContain('Subtitles could not be loaded ('));
        expect(asked).toHaveLength(1);
    });

    it('gives the ASS renderer the track once the server has it', async () => {
        const script = '[Script Info]\nScriptType: v4.00+\n';
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.ass);
        const first = await nthRequest(1);
        await vi.advanceTimersByTimeAsync(125_000);
        expect(assTracks()).toHaveLength(0);

        first.answer(200, script);

        await until(() => expect(assTracks()).toHaveLength(1));
        expect(assTracks()[0].subContent).toBe(script);
        expect(asked).toHaveLength(1);
    });

    it('starts the PGS renderer once the server has the track', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.pgs);
        (await nthRequest(1)).answer(524, 'gateway timeout');
        const second = await nthRequest(2);
        expect(pgsTracks()).toHaveLength(0);

        second.answer(200, 'PG');

        await until(() => expect(pgsTracks()).toHaveLength(1));
        expect(pgsTracks()[0].url).toBe(`${serverOrigin}/track/pgs`);
    });

    it.each(['ass', 'pgs'])('cancels the %s request when the viewer changes track', async name => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK[name]);
        const first = await nthRequest(1);

        player.setSubtitleStreamIndex(TRACK.srt);

        await dropped(first);
        expect([...assTracks(), ...pgsTracks()]).toHaveLength(0);
    });

    it('keeps the second language loading while the first one changes', async () => {
        const player = await startPlayer();
        player.setSubtitleStreamIndex(TRACK.srt);
        (await nthRequest(1)).answer(200, cueList('first language'));
        await until(() => expect(shownText()).toBe('first language'));

        player.setSecondarySubtitleStreamIndex(TRACK.otherSrt);
        const secondary = await nthRequest(2);
        player.setSubtitleStreamIndex(TRACK.ass);
        await nthRequest(3);
        secondary.answer(200, cueList('second language'));

        await until(() => expect(textIn('.videoSecondarySubtitlesInner')).toBe('second language'));
    });
});
