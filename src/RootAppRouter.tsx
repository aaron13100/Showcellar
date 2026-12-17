// SlopTank modification notice: added or changed by SlopTank on 2026-07-23, 2026-08-03, 2026-08-12, 2026-08-27, 2026-09-08, 2026-09-09, 2026-10-06, 2026-11-15, 2026-11-29, 2026-12-13, 2026-12-17.
import { ThemeProvider } from '@mui/material/styles';
import React from 'react';
import {
    Navigate,
    RouterProvider,
    createBrowserRouter,
    Outlet,
    type RouteObject,
    useLocation
} from 'react-router-dom';
import { CollectionType } from '@jellyfin/sdk/lib/generated-client/models/collection-type';

import { DASHBOARD_APP_PATHS, DASHBOARD_APP_ROUTES } from 'apps/dashboard/routes/routes';
import { EXPERIMENTAL_APP_CHILD_ROUTES } from 'apps/experimental/routes/routes';
import {
    LegacyRootRoute,
    PermalinkCompatibilityRoute,
    PermalinkRouteBoundary
} from 'apps/stable/routes/permalink/PermalinkRouteBoundary';
import { STABLE_APP_CHILD_ROUTES } from 'apps/stable/routes/routes';
import AppLayout from 'apps/stable/AppLayout';
import { WIZARD_APP_ROUTES } from 'apps/wizard/routes/routes';
import AppHeader from 'components/AppHeader';
import Backdrop from 'components/Backdrop';
import ConnectionRequired from 'components/ConnectionRequired';
import ErrorBoundary from 'components/router/ErrorBoundary';
import FallbackRoute from 'components/router/FallbackRoute';
import { SETTING_KEY as LAYOUT_SETTING_KEY } from 'components/layoutManager';
import BangRedirect from 'components/router/BangRedirect';
import { appRouter } from 'components/router/appRouter';
import { getDeploymentBasePath } from 'components/router/browserBase';
import { bridgeLegacyHashRoute } from 'components/router/legacyRouteBridge';
import { createRouterHistory } from 'components/router/routerHistory';
import { CanonicalLibraryProvider } from 'components/router/canonicalLibrary';
import ViewManagerPage, { type ViewManagerPageProps } from 'components/viewManager/ViewManagerPage';
import { useApi } from 'hooks/useApi';
import { useUserViews } from 'hooks/useUserViews';
import { LayoutMode } from 'constants/layoutMode';
import browser from 'scripts/browser';
import appTheme from 'themes';
import { ThemeStorageManager } from 'themes/themeStorageManager';
import { loadDynamicModule } from 'utils/dynamicImport';

// Registered in the main bundle on purpose: the legacy detail view's html
// carries <button is="emby-watchlistbutton"> and its own controller chunk
// cannot import the element (size-capped file), so the element must already
// be defined whenever any view's markup is parsed (c188).
import 'elements/emby-watchlistbutton/emby-watchlistbutton';

const layoutMode = browser.tv ? LayoutMode.Tv : localStorage.getItem(LAYOUT_SETTING_KEY);
const isExperimentalLayout = !layoutMode || layoutMode === LayoutMode.Experimental;
const primaryAppChildRoutes = isExperimentalLayout ?
    EXPERIMENTAL_APP_CHILD_ROUTES : STABLE_APP_CHILD_ROUTES;

type CanonicalLibraryPath = 'movies' | 'music' | 'tv' | 'homevideos';

const canonicalLibraries: Record<CanonicalLibraryPath, {
    collectionType: CollectionType
    stablePage?: ViewManagerPageProps
    loadExperimentalPage: () => Promise<{ default: React.ComponentType }>
}> = {
    movies: {
        collectionType: CollectionType.Movies,
        stablePage: { controller: 'movies/moviesrecommended', view: 'movies/movies.html' },
        loadExperimentalPage: () => loadDynamicModule(() => import('apps/experimental/routes/movies'), 'apps/experimental/routes/movies')
    },
    music: {
        collectionType: CollectionType.Music,
        stablePage: { controller: 'music/musicrecommended', view: 'music/music.html' },
        loadExperimentalPage: () => loadDynamicModule(() => import('apps/experimental/routes/music'), 'apps/experimental/routes/music')
    },
    tv: {
        collectionType: CollectionType.Tvshows,
        stablePage: { controller: 'shows/tvrecommended', view: 'shows/tvrecommended.html' },
        loadExperimentalPage: () => loadDynamicModule(() => import('apps/experimental/routes/shows'), 'apps/experimental/routes/shows')
    },
    homevideos: {
        collectionType: CollectionType.Homevideos,
        loadExperimentalPage: () => loadDynamicModule(() => import('apps/experimental/routes/homevideos'), 'apps/experimental/routes/homevideos')
    }
};

const canonicalLibraryPaths = Object.keys(canonicalLibraries) as CanonicalLibraryPath[];

function canonicalLibraryRoute(path: CanonicalLibraryPath): RouteObject {
    const definition = canonicalLibraries[path];
    if (!isExperimentalLayout && definition.stablePage) {
        return { path, element: <CanonicalLibraryPage path={path} /> };
    }

    return {
        path,
        lazy: async () => {
            const { default: ExperimentalPage } = await definition.loadExperimentalPage();
            return { element: <CanonicalLibraryPage path={path} ExperimentalPage={ExperimentalPage} /> };
        }
    };
}

bridgeLegacyHashRoute();

const router = createBrowserRouter([
    {
        element: <RootAppLayout />,
        errorElement: <ErrorBoundary startup />,
        children: [
            {
                // One app-layout instance owns both legacy /web pages and the
                // root pretty routes. Moving between /web/video and /w/:id is
                // only a spelling change, so it must not unmount AppBody and
                // erase the imperative legacy view container (c159).
                ...(isExperimentalLayout ?
                    { lazy: () => loadDynamicModule(() => import('./apps/experimental/AppLayout'), './apps/experimental/AppLayout') } :
                    { Component: AppLayout }),
                children: [
                    {
                        path: 'web/*',
                        children: [
                            {
                                path: 'p/:permalinkId',
                                element: <PermalinkCompatibilityRoute purpose='info' />
                            },
                            {
                                path: 'w/:permalinkId',
                                element: <PermalinkCompatibilityRoute purpose='watch' />
                            },
                            ...primaryAppChildRoutes,
                            {
                                path: '!/*',
                                Component: BangRedirect
                            }
                        ]
                    },
                    {
                        path: 'w/:permalinkId',
                        element: <PermalinkRouteBoundary purpose='watch' />
                    },
                    // The drawer also reads the app route lists, so their own
                    // library entries stay although these routes shadow them.
                    ...canonicalLibraryPaths.map(canonicalLibraryRoute),
                    // Old /web library addresses redirect from inside the shared
                    // layout: the header is filled once per page load, so
                    // unmounting it for a redirect leaves it empty.
                    ...canonicalLibraryPaths.map(path => ({
                        path: `web/${path}`,
                        element: <LegacyLibraryRedirect path={path} />
                    })),
                    {
                        path: ':permalinkId',
                        element: <PermalinkRouteBoundary purpose='info' />
                    }
                ]
            },
            {
                // Administrative and setup pages own different layouts. Keep
                // them outside the shared user-app layout while giving /web a
                // single non-wildcard branch; their specific descendants rank
                // ahead of the user-app's lone web/* catch-all.
                path: 'web',
                children: [
                    ...DASHBOARD_APP_ROUTES,
                    ...WIZARD_APP_ROUTES
                ]
            },
            {
                path: '*',
                Component: LegacyRootRoute
            }
        ]
    }
], { basename: getDeploymentBasePath() });

export const history = createRouterHistory(router);

// The composition root hands the router-backed history to the appRouter
// singleton; appRouter must not import this module (the upward dependency
// used to force the whole route tree to load as an import side effect).
appRouter.initialize(history);

export default function RootAppRouter() {
    return <RouterProvider router={router} />;
}

/**
 * Layout component that renders legacy components required on all pages.
 * NOTE: The app will crash if these get removed from the DOM.
 */
function RootAppLayout() {
    const location = useLocation();
    const isNewLayoutPath = Object.values(DASHBOARD_APP_PATHS)
        .some(path => location.pathname.startsWith(`/web/${path}`));

    return (
        <ThemeProvider
            theme={appTheme}
            defaultMode='dark'
            storageManager={ThemeStorageManager}
            // Read the stored scheme on the first render. This app renders only on the client.
            noSsr
        >
            <Backdrop />
            <AppHeader isHidden={isExperimentalLayout || isNewLayoutPath} />

            <Outlet />
        </ThemeProvider>
    );
}

function LegacyLibraryRedirect({ path }: Readonly<{ path: CanonicalLibraryPath }>) {
    const location = useLocation();
    // eslint-disable-next-line compat/compat
    const source = new URLSearchParams(location.search);
    // eslint-disable-next-line compat/compat
    const target = new URLSearchParams();
    const tab = source.get('tab');
    if (tab !== null) target.set('tab', tab);

    return <Navigate replace to={{ pathname: `/${path}`, search: target.toString() }} />;
}

type CanonicalLibraryPageProps = Readonly<{
    path: CanonicalLibraryPath
    ExperimentalPage?: React.ComponentType
}>;

function CanonicalLibraryPage(props: CanonicalLibraryPageProps) {
    // No layout wrapper here: the parent route owns the chrome, so that these
    // pages get whichever layout is configured rather than always the stable
    // one. Wrapping again would nest a second AppBody inside the first.
    return (
        <ConnectionRequired>
            <CanonicalLibraryContent {...props} />
        </ConnectionRequired>
    );
}

function CanonicalLibraryContent({ path, ExperimentalPage }: CanonicalLibraryPageProps) {
    const definition = canonicalLibraries[path];
    const location = useLocation();
    const { refreshUser, user } = useApi();
    const { data, isPending } = useUserViews(user?.Id);
    const library = data?.Items?.find(item => item.CollectionType === definition.collectionType);

    React.useEffect(() => {
        if (!user && refreshUser) {
            refreshUser().catch(error => {
                console.warn('[canonical-library] could not refresh the current user', error);
            });
        }
    }, [ refreshUser, user ]);

    if (isPending) return null;

    return (
        library?.Id ? (
            <CanonicalLibraryProvider libraryId={library.Id}>
                {ExperimentalPage ? (
                    <ExperimentalPage />
                ) : definition.stablePage && (
                    <ViewManagerPage
                        {...definition.stablePage}
                        routeParameters={libraryRouteParameters(
                            location.search,
                            library.Id,
                            definition.collectionType
                        )}
                    />
                )}
            </CanonicalLibraryProvider>
        ) : <FallbackRoute />
    );
}

function libraryRouteParameters(
    search: string,
    libraryId: string,
    collectionType: CollectionType
) {
    // eslint-disable-next-line compat/compat
    const parameters = new URLSearchParams(search);
    parameters.set('topParentId', libraryId);
    parameters.set('collectionType', collectionType);
    return parameters;
}
