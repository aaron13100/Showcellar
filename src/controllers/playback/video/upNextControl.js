// SlopTank modification notice: added or changed by SlopTank on 2026-09-24, 2026-10-07, 2026-11-15, 2026-11-29, 2026-12-10.
/**
 * Owns the 'up next' episode card shown near the end of playback.
 *
 * video/index.js constructs this and injects its dependencies.
 *
 * showComingUpNextIfNeeded takes (player, currentItem, currentTimeTicks,
 * runtimeTicks, [contentEndTicks]). The caller supplies a server boundary
 * only for a detected credits start. Otherwise the fixed 30/35/40-second
 * end window and 10-minute runtime floor apply.
 *
 * The card takes the OSD's place (the 'upnext' menu) and only the card's
 * 'hide' event gives it back, so the menu is claimed only once a card exists:
 * a missing or unfetchable next item leaves the playback controls usable.
 *
 * @module controllers/playback/video/upNextControl
 */
import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from 'constants/time';
import Events from '../../../utils/events.ts';
import * as userSettings from '../../../scripts/settings/userSettings';
import { loadDynamicModule } from 'utils/dynamicImport';

/**
 * Build the 'up next' episode card controller.
 * @param {object} options - Elements and adapters this module does not own.
 * @param {HTMLElement} options.view - Video OSD root.
 * @param {object} options.playback - Playback manager adapter.
 * @param {object} options.osd - OSD visibility controller (getVisibleMenu, setVisibleMenu).
 * @returns {{ onPromptSkip: Function, showComingUpNextIfNeeded: Function, reset: Function }}
 */
export function createUpNextControl(options) {
    const { view, playback, osd } = options;

    // The offer made for the current playback: one per item, and a lookup
    // answered after reset() no longer matches it.
    let currentOffer;
    let currentUpNextDialog;

    function resetUpNextDialog() {
        currentOffer = null;
        const dlg = currentUpNextDialog;

        if (dlg) {
            dlg.destroy();
            currentUpNextDialog = null;
        }
    }

    function onPromptSkip(e, mediaSegment) {
        const player = this;
        if (mediaSegment && player && mediaSegment.EndTicks != null
            && mediaSegment.EndTicks >= playback.duration(player)
            && userSettings.enableNextVideoInfoOverlay()
        ) {
            showComingUpNext(player);
        }
    }

    function showComingUpNextIfNeeded(player, currentItem, currentTimeTicks, runtimeTicks, contentEndTicks) {
        if (runtimeTicks && currentTimeTicks && !currentOffer && !osd.getVisibleMenu() && currentItem.Type === 'Episode' && userSettings.enableNextVideoInfoOverlay()) {
            const timeRemainingTicks = runtimeTicks - currentTimeTicks;

            // Detected credits can trigger the prompt before the fixed end
            // window and on episodes shorter than 10 minutes, while playback
            // is still before its natural end.
            if (contentEndTicks > 0) {
                if (currentTimeTicks >= contentEndTicks && currentTimeTicks < runtimeTicks) {
                    showComingUpNext(player);
                }
                return;
            }

            // Unknown credits use the fixed end window.
            let showAtSecondsLeft = 30;
            if (runtimeTicks >= 50 * TICKS_PER_MINUTE) {
                showAtSecondsLeft = 40;
            } else if (runtimeTicks >= 40 * TICKS_PER_MINUTE) {
                showAtSecondsLeft = 35;
            }
            const showAtTicks = runtimeTicks - showAtSecondsLeft * TICKS_PER_SECOND;

            if (currentTimeTicks >= showAtTicks && runtimeTicks >= (10 * TICKS_PER_MINUTE) && timeRemainingTicks >= (20 * TICKS_PER_SECOND)) {
                showComingUpNext(player);
            }
        }
    }

    function onUpNextHidden() {
        if (osd.getVisibleMenu() === 'upnext') {
            osd.setVisibleMenu(null);
        }
    }

    function showComingUpNext(player) {
        const queued = playback.getNextItem();
        if (!queued || currentOffer || osd.getVisibleMenu()) return;

        const offer = {};
        currentOffer = offer;
        Promise.all([
            loadDynamicModule(() => import('../../../components/upnextdialog/upnextdialog'),
                '../../../components/upnextdialog/upnextdialog'),
            playback.nextItem(player)
        ]).then(([{ default: UpNextDialog }, nextItem]) => {
            if (currentOffer !== offer) return;

            // The controls were opened during the lookup: offer again once they close.
            if (osd.getVisibleMenu()) {
                currentOffer = null;
                return;
            }

            currentUpNextDialog = new UpNextDialog({
                parent: view.querySelector('.upNextContainer'),
                player: player,
                nextItem: nextItem
            });
            osd.setVisibleMenu('upnext');
            Events.on(currentUpNextDialog, 'hide', onUpNextHidden);
        }).catch(error => {
            // No card for this item; playback and its controls carry on. The
            // error object is not logged whole: it may carry credentials.
            console.warn('Up Next prompt unavailable', {
                status: error?.status,
                message: error?.message || error?.statusText,
                itemId: queued.item?.Id
            });
        });
    }

    return { onPromptSkip, showComingUpNextIfNeeded, reset: resetUpNextDialog };
}
