// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import axios, { type AxiosAdapter, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { transferableAbortController } from 'node:util';
import React, { type FC } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { Api } from '@jellyfin/sdk/lib/api';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client';

// The api-client entry evaluates first: see components/viewContainer.test.js.
import 'lib/jellyfin-apiclient';
import PermalinkRedirectPage from 'apps/stable/routes/permalink/PermalinkRedirectPage';
import { appRouter } from 'components/router/appRouter';
import { canonicalizeLegacyGuidRoute } from 'components/router/permalinkCanonicalizer';
import { clearRememberedPermalinkAliases } from 'components/router/permalinkSession';
import { createRouterHistory } from 'components/router/routerHistory';
import { ApiContext } from 'hooks/useApi';
import globalize from 'lib/globalize';

import ViewManagerPage, { type ViewManagerPageProps } from './ViewManagerPage';

/**
 * Back and Forward between item pages, over the real router, canonicalizer,
 * permalink route and view container. The legacy controller is a small real
 * one standing in for the details controller: what is under test is WHICH view
 * is on screen, told apart by its element, not what the view draws.
 */

const SERVER_ID = 'server-1';
const USER_ID = 'user-1';

const SEASON: BaseItemDto = { Id: 'season-1', ServerId: SERVER_ID, Type: 'Season', ProviderIds: { Tvdb: '2199878' } };
const EPISODE: BaseItemDto = { Id: 'episode-1', ServerId: SERVER_ID, Type: 'Episode', ProviderIds: { Imdb: 'tt35733864' } };

const STAND_IN = { controller: 'session/resetPassword/index', view: 'session/resetPassword/index.html' };

const StandInViewPage: FC<ViewManagerPageProps> = ({ routeParameters }) => (
    <ViewManagerPage {...STAND_IN} routeParameters={routeParameters} />
);

/** The permalink endpoint, the one external service this flow talks to. */
function createApi(canonicalId: string): Api {
    const adapter: AxiosAdapter = (config: AxiosRequestConfig) => Promise.resolve({
        data: { CanonicalId: canonicalId },
        status: 200,
        statusText: '',
        headers: {},
        config: config as never
    } as AxiosResponse);

    return {
        axiosInstance: axios.create({ adapter }),
        basePath: 'https://media.example',
        authorizationHeader: 'MediaBrowser Token="abc"'
    } as unknown as Api;
}

function pageOnScreen(): Element | null {
    return document.querySelector('.mainAnimatedPages > .mainAnimatedPage:not(.hide)');
}

/** Waits until a view other than `previous` is on screen and returns it. */
async function nextPage(previous: Element | null): Promise<Element> {
    await waitFor(() => expect(pageOnScreen()).not.toBe(previous), { timeout: 10000 });
    return pageOnScreen()!;
}

async function canonicalize(item: BaseItemDto, alias: string) {
    await canonicalizeLegacyGuidRoute({ api: createApi(alias), item, kind: 'info', userId: USER_ID });
    await waitFor(() => expect(window.location.pathname).toBe(`/${alias}`));
}

function renderApp() {
    const router = createBrowserRouter([
        { path: '/web/details', element: <ViewManagerPage {...STAND_IN} /> },
        { path: '/:permalinkId', element: <PermalinkRedirectPage purpose='info' viewPageComponent={StandInViewPage} /> },
        { path: '*', element: null }
    ]);
    appRouter.initialize(createRouterHistory(router));

    const context = { api: createApi('unused'), user: { Id: USER_ID, ServerId: SERVER_ID } as UserDto };
    render(
        <QueryClientProvider client={new QueryClient()}>
            <ApiContext.Provider value={context as never}>
                <RouterProvider router={router} />
            </ApiContext.Provider>
        </QueryClientProvider>
    );
}

describe('Back and Forward between item pages', () => {
    const jsdomAbortController = globalThis.AbortController;

    beforeAll(async () => {
        // Navigation here completes on the views' own events, which act()
        // would hold back, so React renders on its own schedule as in the app.
        Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
        // The router builds a Node Request, which rejects jsdom's AbortSignal.
        globalThis.AbortController = transferableAbortController().constructor as typeof AbortController;
        globalize.register({ name: 'core', strings: [{ lang: 'en-us', path: 'en-us.json' }] });
        globalize.defaultModule('core');
        await globalize.loadStrings('core');
    });

    afterAll(() => {
        globalThis.AbortController = jsdomAbortController;
    });

    afterEach(async () => {
        cleanup();
        clearRememberedPermalinkAliases();
        window.history.replaceState(null, '', '/');
        // The views live outside React; remove them and let the custom
        // elements' observers run while jsdom still has a window.
        document.body.innerHTML = '';
        await new Promise(resolve => setTimeout(resolve, 0));
    });

    it('shows the page of the history entry, not the one that was on screen', async () => {
        const mainAnimatedPages = document.createElement('div');
        mainAnimatedPages.className = 'mainAnimatedPages';
        document.body.appendChild(mainAnimatedPages);

        window.history.replaceState(null, '', `/web/details?id=${SEASON.Id}&serverId=${SERVER_ID}`);
        renderApp();
        const seasonPage = await nextPage(null);
        await canonicalize(SEASON, 'tv-se-2199878');
        expect(pageOnScreen()).toBe(seasonPage);

        await appRouter.show(`/web/details?id=${EPISODE.Id}&serverId=${SERVER_ID}`);
        const episodePage = await nextPage(seasonPage);
        await canonicalize(EPISODE, 'tt35733864');
        expect(pageOnScreen()).toBe(episodePage);

        window.history.back();
        await waitFor(() => expect(window.location.pathname).toBe('/tv-se-2199878'));
        await waitFor(() => expect(pageOnScreen()).toBe(seasonPage), { timeout: 5000 });

        window.history.forward();
        await waitFor(() => expect(window.location.pathname).toBe('/tt35733864'));
        await waitFor(() => expect(pageOnScreen()).toBe(episodePage), { timeout: 5000 });
    }, 60000);
});
