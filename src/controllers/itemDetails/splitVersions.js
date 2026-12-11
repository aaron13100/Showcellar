// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { showActionError } from 'components/actionFailure/actionFailure';
import confirm from 'components/confirm/confirm';
import loading from 'components/loading/loading';

/**
 * Asks, then splits a title's media sources back into separate library items.
 * @param {object} options
 * @param {import('jellyfin-apiclient').ApiClient} options.apiClient - The title's server.
 * @param {string} options.itemId - The title whose sources are split.
 * @param {() => void} options.onSplit - Draws the title again once it is split.
 */
export function splitVersions({ apiClient, itemId, onSplit }) {
    confirm('Are you sure you wish to split the media sources into separate items?', 'Split Media Apart').then(function () {
        loading.show();
        apiClient.ajax({
            type: 'DELETE',
            url: apiClient.getUrl('Videos/' + itemId + '/AlternateSources')
        }).then(function () {
            loading.hide();
            onSplit();
        }).catch(showActionError);
    });
}
