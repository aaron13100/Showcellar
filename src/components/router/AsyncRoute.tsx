// SlopTank modification notice: added or changed by SlopTank on 2026-09-08, 2026-09-09, 2026-12-25.
import type { RouteObject } from 'react-router-dom';

import { AppType } from 'constants/appType';
import { loadDynamicModule } from 'utils/dynamicImport';

export interface AsyncRoute {
    /** The URL path for this route. */
    path: string
    /**
     * The relative path to the page component in the routes directory.
     * Will fallback to using the `path` value if not specified.
     */
    page?: string
    /** The app that this page is part of. */
    type?: AppType
}

const importRoute = (page: string, type: AppType, options?: { ahead: boolean }) => {
    switch (type) {
        case AppType.Dashboard:
            return loadDynamicModule(() => import(/* webpackChunkName: "[request]", webpackExclude: /(?:^|[\\/])(?:__tests__|__mocks__|__fixtures__|fixtures?|tests?|mocks?)(?:[\\/]|$)|(?:\.(?:test|spec|stories|story|bench|benchmark|fixture|mock)(?:-d)?\.[cm]?[jt]sx?|\.snap)$/i */ `../../apps/dashboard/routes/${page}`), `../../apps/dashboard/routes/${page}`, options);
        case AppType.Experimental:
            return loadDynamicModule(() => import(/* webpackChunkName: "[request]", webpackExclude: /(?:^|[\\/])(?:__tests__|__mocks__|__fixtures__|fixtures?|tests?|mocks?)(?:[\\/]|$)|(?:\.(?:test|spec|stories|story|bench|benchmark|fixture|mock)(?:-d)?\.[cm]?[jt]sx?|\.snap)$/i */ `../../apps/experimental/routes/${page}`), `../../apps/experimental/routes/${page}`, options);
        case AppType.Stable:
            return loadDynamicModule(() => import(/* webpackChunkName: "[request]", webpackExclude: /(?:^|[\\/])(?:__tests__|__mocks__|__fixtures__|fixtures?|tests?|mocks?)(?:[\\/]|$)|(?:\.(?:test|spec|stories|story|bench|benchmark|fixture|mock)(?:-d)?\.[cm]?[jt]sx?|\.snap)$/i */ `../../apps/stable/routes/${page}`), `../../apps/stable/routes/${page}`, options);
    }
};

/** Fetch the code of a page the person is about to open. If that fails, opening the page loads it the normal way. */
export const fetchPageAhead = (page: string, type: AppType): void => {
    importRoute(page, type, { ahead: true })?.catch((error: unknown) => {
        console.warn('[AsyncRoute] could not fetch a page ahead of need; opening it will load it', error);
    });
};

export const toAsyncPageRoute = ({
    path,
    page,
    type = AppType.Stable
}: AsyncRoute): RouteObject => {
    return {
        path,
        lazy: async () => {
            const {
                // If there is a default export, use it as the Component for compatibility
                default: Component,
                ...route
            } = await importRoute(page ?? path, type);

            return {
                Component,
                ...route
            };
        }
    };
};
