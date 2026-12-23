// SlopTank modification notice: added or changed by SlopTank on 2026-12-23.
/**
 * How a details page lists episodes: the list rows themselves, and an add-on's chance to list a
 * series' episodes where the season cards would go.
 */
import imageLoader from 'components/images/imageLoader';
import listView from 'components/listview/listview';
import globalize from 'lib/globalize';
import { ServerConnections } from 'lib/jellyfin-apiclient';

/** The list rows episodes are drawn with. */
export function getEpisodeRowsHtml(items) {
    return listView.getListViewHtml({
        items,
        surface: 'episodeRow',
        enableOverview: true,
        imageSize: 'large',
        enableSideMediaInfo: false,
        highlight: false,
        includeParentInfoInTitle: false
    });
}

/**
 * Offers a series' children section to a loaded add-on.
 * @returns {boolean} true when the add-on listed the episodes, so the season cards are not wanted.
 */
export function renderAddonSeriesEpisodes(item, container) {
    return item.Type === 'Series' && Boolean(window.SlopTankAddon?.seriesEpisodes?.({
        apiClient: ServerConnections.getApiClient(item.ServerId),
        item,
        container,
        globalize,
        imageLoader,
        renderEpisodeRows: getEpisodeRowsHtml
    }));
}
