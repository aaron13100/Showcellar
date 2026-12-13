// SlopTank modification notice: added or changed by SlopTank on 2026-12-14.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import React, { type PropsWithChildren } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ServerConnections } from 'lib/jellyfin-apiclient';
import CookieSessionApiClient from 'lib/jellyfin-apiclient/CookieSessionApiClient';

import ItemsHost, { type ItemsHostRender } from './ItemsHost';

const serverAddress = 'https://jellyfin.test.invalid';
const serverId = 'items-host-tests';
const api = new CookieSessionApiClient(serverAddress, 'SlopTank Web Tests', '0.0.0-test', 'Vitest', 'test-runner-id');

const cards: ItemsHostRender = { kind: 'cards', cardOptions: {} };
const list: ItemsHostRender = { kind: 'list', listOptions: {} };
const modes = [
    { render: cards, selector: '.card' },
    { render: list, selector: '.listItem' }
];

function movie(id: string): BaseItemDto {
    return { Id: id, ServerId: serverId, Type: BaseItemKind.Movie, Name: `Movie ${id}` };
}

/**
 * A `reloadItems` owner that records how often the host asked it for data. Like a query's
 * `refetch`, it resolves to a result object, which a container that renders would act on.
 */
function countingOwner(reply: () => Promise<unknown> = () => Promise.resolve({ status: 'success' })) {
    const owner = {
        reloads: 0,
        reloadItems: () => {
            owner.reloads += 1;
            return reply();
        }
    };
    return owner;
}

/** An owner whose reply stays pending until the test releases it. */
function heldOwner() {
    let release: () => void = () => undefined;
    const reply = new Promise<unknown>(resolve => {
        release = () => resolve({ status: 'success' });
    });
    return { owner: countingOwner(() => reply), release };
}

interface ItemsContainer extends HTMLDivElement {
    notifyRefreshNeeded: (isInForeground?: boolean) => void;
}

function mount(element: React.ReactElement) {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, ...render(element, { wrapper }) };
}

/** The legacy element upgrades the injected markup asynchronously. */
function upgradedContainer(root: HTMLElement) {
    return vi.waitFor(() => {
        const container = root.querySelector<ItemsContainer>('.itemsContainer');
        expect(container?.notifyRefreshNeeded).toBeTypeOf('function');
        return container as ItemsContainer;
    });
}

function nodesOf(root: HTMLElement, selector: string) {
    return Array.from(root.querySelectorAll(selector));
}

function idsOf(root: HTMLElement, selector: string) {
    return nodesOf(root, selector).map(node => node.getAttribute('data-id'));
}

describe('ItemsHost', () => {
    beforeAll(() => {
        api.updateServerInfo({
            Id: serverId,
            Name: 'SlopTank Web Tests',
            ManualAddress: serverAddress
        }, serverAddress);
        ServerConnections.addApiClient(api);
    });

    afterAll(() => ServerConnections.deleteServer(serverId));

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it.each(modes)('renders one $selector per item, carrying its data-id', ({ render: spec, selector }) => {
        const view = mount(<ItemsHost items={[movie('one'), movie('two')]} render={spec} />);

        expect(idsOf(view.container, selector)).toEqual(['one', 'two']);
    });

    it.each(modes)('keeps the same $selector nodes when re-rendered with the same items', ({ render: spec, selector }) => {
        const items = [movie('one'), movie('two')];
        const view = mount(<ItemsHost items={items} render={spec} />);
        const before = nodesOf(view.container, selector);

        view.rerender(<ItemsHost items={items} render={spec} />);

        const after = nodesOf(view.container, selector);
        expect(after).toHaveLength(2);
        after.forEach((node, index) => {
            expect(node).toBe(before[index]);
        });
    });

    it.each(modes)('rebuilds the $selector nodes for a new items array', ({ render: spec, selector }) => {
        const view = mount(<ItemsHost items={[movie('one'), movie('two')]} render={spec} />);

        view.rerender(<ItemsHost items={[movie('three')]} render={spec} />);

        expect(idsOf(view.container, selector)).toEqual(['three']);
    });

    it('refreshes through its owner once, leaving the container content in place', async () => {
        const queryKey = ['items-host-refresh'];
        const owner = countingOwner();
        const view = mount(
            <ItemsHost items={[movie('one')]} render={cards} queryKey={queryKey} reloadItems={owner.reloadItems} />
        );
        view.queryClient.setQueryData(queryKey, 'loaded');
        const container = await upgradedContainer(view.container);
        // The card builder skips identical markup, so only a foreign node shows an innerHTML replacement.
        const marker = document.createElement('span');
        container.append(marker);
        vi.useFakeTimers();

        container.notifyRefreshNeeded(true);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(view.queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
        expect(owner.reloads).toBe(1);
        expect(marker.parentElement).toBe(container);
    });

    it('ignores a late reply from the setup it has since replaced', async () => {
        const { owner: older, release: releaseOlder } = heldOwner();
        const newer = countingOwner();
        const items = [movie('one')];
        const view = mount(<ItemsHost items={items} render={cards} reloadItems={older.reloadItems} />);
        const container = await upgradedContainer(view.container);
        // An accepted reply restarts this schedule, which is what makes acceptance observable.
        container.setAttribute('data-refreshinterval', '60000');
        vi.useFakeTimers();

        container.notifyRefreshNeeded(true);
        view.rerender(<ItemsHost items={items} render={cards} reloadItems={newer.reloadItems} />);
        container.notifyRefreshNeeded(true);
        await vi.advanceTimersByTimeAsync(30_000);
        releaseOlder();
        // 60s interval from the newer reply, then the element's 10s background delay.
        await vi.advanceTimersByTimeAsync(40_000);

        expect({ older: older.reloads, newer: newer.reloads }).toEqual({ older: 1, newer: 2 });
    });

    it('leaves no refresh timer behind after unmount', async () => {
        const owner = countingOwner();
        const view = mount(<ItemsHost items={[movie('one')]} render={cards} reloadItems={owner.reloadItems} />);
        const container = await upgradedContainer(view.container);
        container.setAttribute('data-refreshinterval', '60000');
        vi.useFakeTimers();
        // A completed refresh starts the interval; a background notice adds the delayed refresh.
        container.notifyRefreshNeeded(true);
        await vi.advanceTimersByTimeAsync(0);
        container.notifyRefreshNeeded();
        expect(vi.getTimerCount()).toBe(2);

        view.unmount();
        // The element's detach callback runs from a MutationObserver microtask.
        await new Promise<void>(resolve => {
            queueMicrotask(resolve);
        });

        expect(vi.getTimerCount()).toBe(0);
    });
});
