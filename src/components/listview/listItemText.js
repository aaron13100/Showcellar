// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
/**
 * What a list row says: its text lines, its media details and its summary.
 * @module components/listview/listItemText
 */

import DOMPurify from 'dompurify';
import escapeHtml from 'escape-html';
import markdownIt from 'markdown-it';

import itemHelper from '../itemHelper';
import mediaInfo from '../mediainfo/mediainfo';
import layoutManager from '../layoutManager';
import datetime from '../../scripts/datetime';

function getTextLinesHtml(textlines, isLargeStyle) {
    let html = '';

    const largeTitleTagName = layoutManager.tv ? 'h2' : 'div';

    for (const [i, text] of textlines.entries()) {
        if (!text) {
            continue;
        }

        let elem;

        if (i === 0) {
            if (isLargeStyle) {
                elem = document.createElement(largeTitleTagName);
            } else {
                elem = document.createElement('div');
            }
        } else {
            elem = document.createElement('div');
            elem.classList.add('secondary');
        }

        elem.classList.add('listItemBodyText');

        elem.innerHTML = '<bdi>' + escapeHtml(text) + '</bdi>';

        html += elem.outerHTML;
    }

    return html;
}

/** When and where a programme airs. */
function getScheduleLines(item, options) {
    const lines = [];

    if (options.showProgramDateTime) {
        lines.push(datetime.toLocaleString(datetime.parseISO8601Date(item.StartDate), {

            weekday: 'long',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        }));
    }

    if (options.showProgramTime) {
        lines.push(datetime.getDisplayTime(datetime.parseISO8601Date(item.StartDate)));
    }

    if (options.showChannel && item.ChannelName) {
        lines.push(item.ChannelName);
    }

    return lines;
}

/** The series or programme the item belongs to, and its own name. */
function getTitleLines(item, options) {
    const lines = [];
    let parentTitle = null;

    if (options.showParentTitle) {
        if (item.Type === 'Episode') {
            parentTitle = item.SeriesName;
        } else if (item.IsSeries || (item.EpisodeTitle && item.Name)) {
            parentTitle = item.Name;
        }
    }

    let displayName = itemHelper.getDisplayName(item, {
        includeParentInfo: options.includeParentInfoInTitle
    });

    if (options.showIndexNumber && item.IndexNumber != null) {
        displayName = `${item.IndexNumber}. ${displayName}`;
    }

    if (options.showParentTitle && options.parentTitleWithTitle) {
        if (displayName) {
            if (parentTitle) {
                parentTitle += ' - ';
            }
            parentTitle = (parentTitle || '') + displayName;
        }

        lines.push(parentTitle || '');
    } else if (options.showParentTitle) {
        lines.push(parentTitle || '');
    }

    if (displayName && !options.parentTitleWithTitle) {
        lines.push(displayName);
    }

    return lines;
}

/** Who performs it, and what a channel is showing now. */
function getCreditLines(item, options) {
    const lines = [];

    if (item.IsFolder) {
        if (options.artist !== false && item.AlbumArtist && item.Type === 'MusicAlbum') {
            lines.push(item.AlbumArtist);
        }
    } else if (options.artist) {
        const artistItems = item.ArtistItems;
        if (artistItems && item.Type !== 'MusicAlbum') {
            lines.push(artistItems.map(a => {
                return a.Name;
            }).join(', '));
        }
    }

    if (item.Type === 'TvChannel' && item.CurrentProgram) {
        lines.push(itemHelper.getDisplayName(item.CurrentProgram));
    }

    return lines;
}

/** Summaries are server-supplied markdown that may carry HTML, so they are only ever shown sanitized. */
function getOverviewMarkup(item) {
    // eslint-disable-next-line sonarjs/disabled-auto-escaping
    return DOMPurify.sanitize(markdownIt({ html: true }).render(item.Overview));
}

/**
 * Renders the words of one list row.
 * @param {object} item - The row's item.
 * @param {object} options - List rendering options.
 * @param {object} style - How the list is laid out.
 * @returns {{bodyHtml: string, bottomOverviewHtml: string}} The text column, and the summary shown under the row on narrow screens.
 */
export function getListItemText(item, options, { isLargeStyle, enableSideMediaInfo }) {
    const overview = options.enableOverview && item.Overview ? getOverviewMarkup(item) : '';
    const textlines = [
        ...getScheduleLines(item, options),
        ...getTitleLines(item, options),
        ...getCreditLines(item, options)
    ];

    let cssClass = 'listItemBody';

    if (options.image === false) {
        cssClass += ' listItemBody-noleftpadding';
    }

    let html = `<div class="${cssClass}">`;

    html += getTextLinesHtml(textlines, isLargeStyle);

    if (options.mediaInfo !== false && !enableSideMediaInfo) {
        const mediaInfoClass = 'secondary listItemMediaInfo listItemBodyText';

        html += `<div class="${mediaInfoClass}">`;
        html += mediaInfo.getPrimaryMediaInfoHtml(item, {
            episodeTitle: false,
            originalAirDate: false,
            subtitles: false

        });
        html += '</div>';
    }

    if (overview) {
        html += '<div class="secondary listItem-overview listItemBodyText">';
        html += '<bdi>' + overview + '</bdi>';
        html += '</div>';
    }

    html += '</div>';

    let bottomOverviewHtml = '';

    if (overview) {
        bottomOverviewHtml += '<div class="listItem-bottomoverview secondary">';
        bottomOverviewHtml += '<bdi>' + overview + '</bdi>';
        bottomOverviewHtml += '</div>';
    }

    return { bodyHtml: html, bottomOverviewHtml };
}
