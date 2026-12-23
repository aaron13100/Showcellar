// SlopTank modification notice: added or changed by SlopTank on 2026-08-03, 2026-09-09, 2026-12-23.
import * as userSettings from 'scripts/settings/userSettings';

import { LibraryRoutes } from '../constants/libraryRoutes';

const webLibraryPath = (path: string) => {
    switch (path) {
        case '/movies': return '/web/movies';
        case '/music': return '/web/music';
        case '/tv': return '/web/tv';
        case '/homevideos': return '/web/homevideos';
        default: return path;
    }
};

/**
 * The library route a URL path shows, whether it is the /web form or the short library URL.
 */
export const findLibraryRoute = (path: string) => (
    LibraryRoutes.find(route => route.path === webLibraryPath(path))
);

/**
 * Utility function to check if a path is a library path.
 */
export const isLibraryPath = (path: string) => (
    Boolean(findLibraryRoute(path))
);

/**
 * Utility function to get the default view index for a specified URL path and library.
 */
export const getDefaultViewIndex = (path: string, libraryId?: string | null) => {
    if (!libraryId) return 0;

    const views = findLibraryRoute(path)?.views ?? [];
    const defaultView = userSettings.get('landing-' + libraryId, false);

    return views.find(view => view.view === defaultView)?.index
        ?? views.find(view => view.isDefault)?.index
        ?? 0;
};
