// SlopTank modification notice: added or changed by SlopTank on 2026-12-19.
/**
 * Publishes how much of the viewport bottom the visible OSD controls cover,
 * so the subtitle renderers can stay above them. The controls' own box is the
 * only source: it is measured when the controls show and whenever it changes
 * size (a narrow window wraps the buttons onto more rows), and published as 0
 * when they hide.
 *
 * video/index.js constructs this and osdVisibility drives it.
 * @module controllers/playback/video/osdInset
 */
import ResizeObserver from 'resize-observer-polyfill';

import { EventType } from 'constants/eventType';
import Events from '../../../utils/events.ts';

/**
 * Build the OSD inset publisher.
 * @param {object} options - Elements this module does not own.
 * @param {HTMLElement} options.controlsElement - The visible controls block (title, slider and buttons), whose top edge is the inset.
 * @returns {{ show: Function, hide: Function }} `show` starts publishing the measured inset, `hide` publishes 0.
 */
export function createOsdInset({ controlsElement }) {
    let observer = null;
    let published = null;

    function publish(inset) {
        if (inset === published) {
            return;
        }
        published = inset;
        Events.trigger(document, EventType.VIDEO_OSD_INSET, [ inset ]);
    }

    function measure() {
        const top = controlsElement.getBoundingClientRect().top;
        const viewportHeight = controlsElement.ownerDocument.documentElement.clientHeight;
        publish(Math.max(0, Math.round(viewportHeight - top)));
    }

    return {
        show() {
            measure();
            if (!observer) {
                observer = new ResizeObserver(measure);
                observer.observe(controlsElement);
            }
        },
        hide() {
            observer?.disconnect();
            observer = null;
            publish(0);
        }
    };
}
