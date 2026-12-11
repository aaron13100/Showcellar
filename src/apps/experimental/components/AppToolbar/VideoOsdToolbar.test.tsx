// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { act, cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createNowPlayingDetails } from 'controllers/playback/video/nowPlayingDetails';

import VideoOsdToolbar from './VideoOsdToolbar';

// The title producer also writes the legacy header, whose module looks for
// index.html's header and drawer elements as it is imported.
vi.hoisted(() => {
    document.body.innerHTML = '<div class="skinHeader"></div>'
        + '<div class="mainDrawer"><div class="scrollContainer mainDrawer-scrollContainer"></div></div>';
});

/** Runs a player step and lets React draw what followed from it. */
function playerStep(step: () => void) {
    act(() => {
        step();
    });
}

/** The player's real title producer, over the view elements it writes to. */
function createPlayerDetails() {
    const view = document.createElement('div');
    view.innerHTML = '<h3 class="osdTitle"></h3><div class="osdSecondaryMediaInfo"></div>'
        + '<button class="btnRecord"></button><button class="btnUserRating"></button>';
    Object.assign(view.querySelector('.btnUserRating') as Element, { setItem: () => undefined });
    return createNowPlayingDetails({ view });
}

const movie = (name: string) => ({ Type: 'Movie', Name: name, ProductionYear: 2001 });

const renderToolbar = () => render(<MemoryRouter><VideoOsdToolbar /></MemoryRouter>);

describe('VideoOsdToolbar title', () => {
    // Vitest is not running with globals, so RTL registers no cleanup itself.
    afterEach(cleanup);

    // @covers video.now_playing_title.named_before_the_toolbar_mounts
    it('shows the title the player named before the toolbar mounted', () => {
        const details = createPlayerDetails();
        details.update(movie('Early'), movie('Early'));

        renderToolbar();

        expect(screen.getAllByText('Early (2001)')).toHaveLength(1);
        playerStep(() => details.clear());
    });

    // @covers video.now_playing_title.transition_clears_previous_title
    it('opens without the last title once the previous view released its player', () => {
        const details = createPlayerDetails();
        details.update(movie('Previous'), movie('Previous'));
        details.releaseTitle();

        renderToolbar();

        expect(screen.queryByText('Previous (2001)')).toBeNull();
    });

    // @covers video.now_playing_title.transition_clears_previous_title
    it('follows to the next item and drops the title when the player clears it', () => {
        const details = createPlayerDetails();
        renderToolbar();

        playerStep(() => details.update(movie('First'), movie('First')));
        expect(screen.getAllByText('First (2001)')).toHaveLength(1);

        playerStep(() => details.update(movie('Second'), movie('Second')));
        expect(screen.queryByText('First (2001)')).toBeNull();
        expect(screen.getAllByText('Second (2001)')).toHaveLength(1);

        playerStep(() => details.clear());
        expect(screen.queryByText('Second (2001)')).toBeNull();
    });
});
