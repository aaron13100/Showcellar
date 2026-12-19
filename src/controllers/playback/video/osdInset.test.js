// SlopTank modification notice: added or changed by SlopTank on 2026-12-19.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EventType } from 'constants/eventType';
import Events from '../../../utils/events.ts';
import { createOsdInset } from './osdInset';

let controls;
let published;
const onInset = (_event, inset) => published.push(inset);

function placeControlsAt(top, viewportHeight = 720) {
    controls.getBoundingClientRect = () => ({ top });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: viewportHeight });
}

beforeEach(() => {
    controls = document.createElement('div');
    document.body.append(controls);
    published = [];
    Events.on(document, EventType.VIDEO_OSD_INSET, onInset);
});

afterEach(() => {
    Events.off(document, EventType.VIDEO_OSD_INSET, onInset);
    controls.remove();
    delete document.documentElement.clientHeight;
});

describe('the OSD inset the subtitle renderers stay above', () => {
    it('publishes the height the shown controls cover and 0 once they hide', () => {
        const inset = createOsdInset({ controlsElement: controls });
        placeControlsAt(580);
        inset.show();
        inset.hide();
        expect(published).toEqual([ 140, 0 ]);
    });

    it('does not repeat an unchanged inset', () => {
        const inset = createOsdInset({ controlsElement: controls });
        placeControlsAt(600);
        inset.show();
        inset.show();
        inset.hide();
        inset.hide();
        expect(published).toEqual([ 120, 0 ]);
    });
});
