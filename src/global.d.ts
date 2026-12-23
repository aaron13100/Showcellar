// SlopTank modification notice: added or changed by SlopTank on 2026-12-23.
export declare global {
    import { ApiClient, Events } from 'jellyfin-apiclient';

    /**
     * Optional hook for a separately loaded add-on. The app reads it at the moment of need;
     * with no add-on, or a member left out, every caller does what it does without one.
     */
    interface SlopTankAddon {
        /** Draws above the home sections, inside their container. */
        homeHeader?(context: {
            apiClient: ApiClient;
            container: HTMLElement;
            globalize: typeof import('lib/globalize').default;
        }): void;
        /** Replaces the default order of the home sections. A saved order still wins. */
        defaultHomeSections?: string[];
        /** Returns true when it lists a series' episodes in place of the season cards. */
        seriesEpisodes?(context: {
            apiClient: ApiClient;
            item: { Id: string; ServerId: string };
            container: HTMLElement;
            globalize: typeof import('lib/globalize').default;
            imageLoader: typeof import('components/images/imageLoader').default;
            renderEpisodeRows(items: object[]): string;
        }): boolean;
    }

    interface Window {
        SlopTankAddon?: SlopTankAddon;
        ApiClient: ApiClient;
        Events: Events;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        NativeShell: any;
        Loading: {
            show();
            hide();
        }
    }

    interface DocumentEventMap {
        'viewshow': CustomEvent;
    }

    const __COMMIT_SHA__: string;
    const __JF_BUILD_VERSION__: string;
    const __PACKAGE_JSON_NAME__: string;
    const __PACKAGE_JSON_VERSION__: string;
    const __USE_SYSTEM_FONTS__: boolean;
    const __WEBPACK_SERVE__: boolean;
}
