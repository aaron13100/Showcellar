// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-13, 2026-12-19.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { createMemoryHistory } from 'history';
import React from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// First, as in the app's entry point: Dashboard needs it already loaded.
import 'lib/jellyfin-apiclient';
import 'components/actionFailure/alertPresenter';
import { Component as RecordingsPage } from 'apps/dashboard/routes/livetv/recordings';
import { Component as LogsPage } from 'apps/dashboard/routes/logs';
import { Component as TranscodingPage } from 'apps/dashboard/routes/playback/transcoding';
import { Component as TrickplayPage } from 'apps/dashboard/routes/playback/trickplay';
import { Component as TasksPage } from 'apps/dashboard/routes/tasks';
import { Component as TaskPage } from 'apps/dashboard/routes/tasks/task';
import UserLibraryAccessPage from 'apps/dashboard/routes/users/access';
import UserNewPage from 'apps/dashboard/routes/users/add';
import UserParentalControlPage from 'apps/dashboard/routes/users/parentalcontrol';
import UserEditPage from 'apps/dashboard/routes/users/profile';
import UserDisplayPreferences from 'apps/experimental/routes/user/display';
import UserSettingsPage from 'apps/stable/routes/user/settings';
import UserProfilePage from 'apps/stable/routes/user/userprofile';
import { REASON, SERVER_ID, startRefusingServer } from 'components/actionFailure/refusingServer';
import UserPasswordForm from 'components/dashboard/users/UserPasswordForm';
import loading from 'components/loading/loading';
import { appRouter } from 'components/router/appRouter';
import { ApiContext } from 'hooks/useApi';
import dom from 'utils/dom';
import { toApi } from 'utils/jellyfin-apiclient/compat';

// The app shell from index.html: scripts/libraryMenu reads it when imported.
vi.hoisted(() => {
    document.head.innerHTML = '<meta id="themeColor" name="theme-color">';
    document.body.innerHTML = '<div class="mainDrawerHandle"></div><div class="skinHeader"></div><div class="mainDrawer hide"><div class="scrollContainer mainDrawer-scrollContainer"></div></div>';
});

const USER = {
    Id: 'user-1',
    Name: 'Sam',
    ServerId: SERVER_ID,
    HasConfiguredPassword: true,
    Configuration: {},
    Policy: { IsAdministrator: false, EnableUserPreferenceAccess: true, AuthenticationProviderId: '', PasswordResetProviderId: '' }
};
const EMPTY = { Items: [] };

let server: Awaited<ReturnType<typeof startRefusingServer>>;
let apiClient: ReturnType<typeof server.connect>;

beforeAll(async () => {
    // Dialogs record themselves in the app router's history.
    appRouter.initialize(createMemoryHistory());
    server = await startRefusingServer();
});

afterAll(() => server.close());

beforeEach(() => {
    apiClient = server.connect();
    window.ApiClient = apiClient;
    window.scrollTo = () => undefined;
});

afterEach(() => {
    cleanup();
    document.querySelectorAll('.dialogContainer, .dialogBackdrop').forEach(el => {
        el.remove();
    });
    loading.hide();
});

/** The real route component with the real providers, signed in to the test server. */
function open(element: React.ReactElement, location = '/?userId=user-1') {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const router = createMemoryRouter(
        [{ path: '/', element }, { path: '/:id', element }],
        { initialEntries: [location] }
    );
    return render(
        <ApiContext.Provider value={{ api: toApi(apiClient), __legacyApiClient__: apiClient, user: USER }}>
            <QueryClientProvider client={queryClient}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        </ApiContext.Provider>
    );
}

const spinner = () => document.querySelector('.docspinner.mdlSpinnerActive, .mdl-spinner.is-active');
const shown = (selector: string) => Array.from(document.querySelectorAll(selector)).map(el => el.textContent).join(' ');
const wait = (assert: () => void) => waitFor(assert, { timeout: 20000, interval: 50 });

const PAGES: [string, () => React.ReactElement, string?][] = [
    ['profile', () => <UserProfilePage />],
    ['another user\'s settings', () => <UserSettingsPage />, '/?userId=user-2'],
    // The viewer's own preferences never fail to load; another user's can.
    ['experimental display preferences', () => <UserDisplayPreferences />, '/?userId=user-2'],
    ['dashboard recordings', () => <RecordingsPage />],
    ['dashboard logs', () => <LogsPage />],
    ['dashboard transcoding', () => <TranscodingPage />],
    ['dashboard trickplay', () => <TrickplayPage />],
    ['dashboard tasks', () => <TasksPage />],
    ['dashboard task', () => <TaskPage />, '/task-1'],
    ['user library access', () => <UserLibraryAccessPage />],
    ['user parental control', () => <UserParentalControlPage />],
    ['new user', () => <UserNewPage />]
];

describe('a page whose request fails', () => {
    it.each(PAGES)('%s releases the spinner and says why', async (_name, element, location) => {
        open(element(), location);

        await wait(() => {
            expect(shown('.viewLoadError')).toContain(REASON);
            expect(spinner()).toBeNull();
        });
    }, 30000);
});

async function submitForm(selector: string) {
    const form = await waitFor(() => {
        const found = document.querySelector(selector);
        expect(found).not.toBeNull();
        expect(spinner()).toBeNull();
        return found as HTMLFormElement;
    }, { timeout: 20000 });
    fireEvent.submit(form);
}

const SAVES: [string, () => Promise<void>][] = [
    ['library access', async () => {
        server.answerWith(/\/Users\/user-1$/, USER);
        server.answerWith(/\/(MediaFolders|Channels|Devices)$/, EMPTY);
        open(<UserLibraryAccessPage />);
        await waitFor(() => expect(document.querySelector('h2')?.textContent).toContain('Sam'), { timeout: 20000 });
        await submitForm('.userLibraryAccessForm');
    }],
    ['parental control', async () => {
        server.answerWith(/\/Users\/user-1$/, USER);
        server.answerWith(/\/ParentalRatings$/, []);
        open(<UserParentalControlPage />);
        await waitFor(() => expect(document.querySelector('h2')?.textContent).toContain('Sam'), { timeout: 20000 });
        await submitForm('.userParentalControlForm');
    }],
    ['new user', async () => {
        server.answerWith(/\/(MediaFolders|Channels)$/, EMPTY);
        open(<UserNewPage />);
        await submitForm('.newUserProfileForm');
    }],
    ['edit user', async () => {
        server.answerWith(/\/Users\/user-1$/, USER);
        server.answerWith(/\/(MediaFolders|Channels)$/, EMPTY);
        server.answerWith(/\/(Providers|PasswordResetProviders)$/, []);
        server.answerWith(/\/Configuration\/network$/, {});
        open(<UserEditPage />);
        await waitFor(() => expect((document.querySelector('#txtUserName') as HTMLInputElement | null)?.value).toBe('Sam'), { timeout: 20000 });
        await submitForm('.editUserProfileForm');
    }],
    ['password reset', async () => {
        server.answerWith(/\/Users\/(user-1|Me)$/, USER);
        open(<UserPasswordForm user={USER} />);
        const button = await waitFor(() => {
            const found = document.querySelector('#btnResetPassword:not(.hide)');
            expect(found).not.toBeNull();
            return found as HTMLButtonElement;
        }, { timeout: 20000 });
        fireEvent.click(button);
        const ok = await waitFor(() => {
            const found = document.querySelector('.dialog [data-id="ok"]');
            expect(found).not.toBeNull();
            return found as HTMLButtonElement;
        }, { timeout: 20000 });
        const dialog = ok.closest('.dialog') as HTMLElement;
        ok.click();
        // jsdom never plays the closing animation the dialog waits for.
        await new Promise(resolve => setTimeout(resolve));
        dialog.dispatchEvent(new Event(dom.whichAnimationEvent() as string));
    }]
];

describe('a user save whose request fails', () => {
    it.each(SAVES)('%s releases the spinner and says why', async (_name, save) => {
        await save();

        await wait(() => {
            expect(shown('.dialog .formDialogContent .text')).toContain(REASON);
            expect(spinner()).toBeNull();
        });
    }, 40000);
});
