// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
// Regression (t_261211_003742_875): a library view whose list request failed kept
// the spinner up forever and told the viewer nothing.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import Guide from 'components/guide/guide';
import { ServerConnections } from 'lib/jellyfin-apiclient';

import livetvHtml from './livetv.html';
import livetvChannels from './livetv/livetvchannels';
import livetvRecordings from './livetv/livetvrecordings';
import livetvSchedule from './livetv/livetvschedule';
import livetvSeriesTimers from './livetv/livetvseriestimers';
import livetvSuggested from './livetv/livetvsuggested';
import movieCollections from './movies/moviecollections';
import movieGenres from './movies/moviegenres';
import movies from './movies/movies';
import moviesHtml from './movies/movies.html';
import musicHtml from './music/music.html';
import musicAlbums from './music/musicalbums';
import musicArtists from './music/musicartists';
import musicGenres from './music/musicgenres';
import musicPlaylists from './music/musicplaylists';
import musicRecommended from './music/musicrecommended';
import songs from './music/songs';
import episodes from './shows/episodes';
import tvGenres from './shows/tvgenres';
import tvHtml from './shows/tvrecommended.html';
import tvShows from './shows/tvshows';
import tvStudios from './shows/tvstudios';
import tvUpcoming from './shows/tvupcoming';

// The app shell from index.html: scripts/libraryMenu reads it when imported.
vi.hoisted(() => {
    document.body.innerHTML = '<div class="skinHeader"></div><div class="mainDrawer hide"><div class="scrollContainer mainDrawer-scrollContainer"></div></div>';
});

/**
 * The real controllers on their real templates. The only test-configured
 * boundary is the Jellyfin server (none exists under vitest), registered
 * through ServerConnections.addApiClient(): every request is refused with
 * HTTP 503 until `server.up` is set.
 */
const SERVER_ID = 'load-failure-test-server';
const server = { up: false, requests: 0, refuses: () => true };

let serverInfo = { Id: SERVER_ID };
const LOCAL_ANSWERS = {
    serverAddress: () => 'https://jellyfin.test.invalid',
    serverInfo(info) {
        if (info) {
            serverInfo = info;
        }
        return serverInfo;
    },
    serverId: () => SERVER_ID,
    serverName: () => 'Test server',
    getCurrentUserId: () => 'user-1',
    accessToken: () => 'token',
    getUrl: path => path,
    getScaledImageUrl: () => ''
};

function answer(...args) {
    server.requests++;
    if (!server.up && server.refuses(args)) {
        return Promise.reject(new Response('', { status: 503 }));
    }
    // Every list shape at once (a bare array and a query result), plus the guide's date range.
    return Promise.resolve(Object.assign([], {
        Items: [],
        TotalRecordCount: 0,
        StartDate: '2026-12-11T00:00:00Z',
        EndDate: '2026-12-12T00:00:00Z'
    }));
}

// Any other get* call is a server request.
const apiClient = new Proxy(LOCAL_ANSWERS, {
    get: (target, name) => target[name] || (typeof name === 'string' && name.startsWith('get') ? answer : undefined)
});

const spinnerActive = () => Boolean(document.querySelector('.docspinner.mdlSpinnerActive'));
const errors = () => Array.from(document.querySelectorAll('.viewLoadError'));

const stage = () => document.getElementById('stage');

async function mount(html, selector) {
    stage().innerHTML = html;
    // Custom elements upgrade on the next turn.
    await new Promise(resolve => setTimeout(resolve));
    const view = stage().firstElementChild;
    return { view, tabContent: view.querySelector(selector) };
}

function tab(html, selector, Factory, options) {
    return async () => {
        const { view, tabContent } = await mount(html, selector);
        const controller = new Factory(view, { topParentId: 'library' }, tabContent, options);
        controller.initTab?.();
        controller.preRender?.();
        controller.renderTab();
    };
}

function page(html, Factory) {
    return async () => {
        const { view } = await mount(html, '.pageTabContent');
        const controller = new Factory(view, { topParentId: 'library' });
        controller.initTab?.();
        controller.renderTab();
    };
}

const VIEWS = {
    movies: tab(moviesHtml, '#moviesTab', movies, { mode: 'movies' }),
    moviecollections: tab(moviesHtml, '#collectionsTab', movieCollections),
    moviegenres: tab(moviesHtml, '#genresTab', movieGenres),
    tvshows: tab(tvHtml, '#seriesTab', tvShows),
    episodes: tab(tvHtml, '#episodesTab', episodes),
    tvgenres: tab(tvHtml, '#genresTab', tvGenres),
    tvstudios: tab(tvHtml, '#studiosTab', tvStudios),
    tvupcoming: tab(tvHtml, '#upcomingTab', tvUpcoming),
    musicalbums: tab(musicHtml, '#albumsTab', musicAlbums),
    musicartists: tab(musicHtml, '#artistsTab', musicArtists, { mode: 'artists' }),
    albumartists: tab(musicHtml, '#albumArtistsTab', musicArtists, { mode: 'albumartists' }),
    songs: tab(musicHtml, '#songsTab', songs),
    musicgenres: tab(musicHtml, '#genresTab', musicGenres),
    musicplaylists: tab(musicHtml, '#playlistsTab', musicPlaylists),
    musicsuggestions: page(musicHtml, musicRecommended),
    livetvchannels: tab(livetvHtml, '#channelsTab', livetvChannels),
    livetvrecordings: tab(livetvHtml, '#recordingsTab', livetvRecordings),
    livetvschedule: tab(livetvHtml, '#scheduleTab', livetvSchedule),
    livetvseries: tab(livetvHtml, '#seriesTab', livetvSeriesTimers),
    livetvsuggestions: page(livetvHtml, livetvSuggested),
    guide: async () => {
        const { view } = await mount('<div></div>', 'div');
        new Guide({ element: view, serverId: SERVER_ID });
    }
};

beforeAll(() => {
    ServerConnections.addApiClient(apiClient);
});

beforeEach(() => {
    server.up = false;
    server.requests = 0;
    server.refuses = () => true;
    window.ApiClient = apiClient;
    window.scrollTo = () => undefined;
    document.body.insertAdjacentHTML('beforeend', '<div id="stage"></div>');
});

afterEach(() => {
    stage().remove();
    document.querySelector('.docspinner')?.classList.remove('mdlSpinnerActive');
    delete window.ApiClient;
});

describe('a library view whose request fails', () => {
    it.each(Object.keys(VIEWS))('%s releases the spinner, says why, and recovers on Retry', async name => {
        await VIEWS[name]();

        await vi.waitFor(() => expect(errors()).not.toHaveLength(0), { timeout: 3000 });
        expect(errors()[0].textContent).toContain('HTTP 503');
        await vi.waitFor(() => expect(spinnerActive()).toBe(false));

        server.up = true;
        const requestsBefore = server.requests;
        errors().forEach(error => {
            error.querySelector('button').click();
        });

        await vi.waitFor(() => expect(server.requests).toBeGreaterThan(requestsBefore));
        await vi.waitFor(() => expect(spinnerActive()).toBe(false));
        expect(errors()).toHaveLength(0);
    });

    it('music Suggestions reports a failure of only the favorites', async () => {
        server.refuses = args => args.some(arg => arg?.Filters === 'IsFavorite');
        await VIEWS.musicsuggestions();

        await vi.waitFor(() => expect(errors()).toHaveLength(1), { timeout: 3000 });
        expect(errors()[0].textContent).toContain('HTTP 503');
        expect(spinnerActive()).toBe(false);
    });

    it('movies Shuffle releases the spinner and says why', async () => {
        server.up = true;
        await VIEWS.movies();
        await vi.waitFor(() => expect(spinnerActive()).toBe(false));

        server.up = false;
        document.querySelector('#moviesTab .btnShuffle').click();

        await vi.waitFor(() => expect(errors()).toHaveLength(1), { timeout: 3000 });
        expect(errors()[0].textContent).toContain('HTTP 503');
        expect(spinnerActive()).toBe(false);
    });
});
