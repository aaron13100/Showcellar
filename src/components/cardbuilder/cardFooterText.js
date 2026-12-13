// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
/**
 * The text that goes with a card: the lines under or over its picture.
 * @module components/cardBuilder/cardFooterText
 */

import { PersonKind } from '@jellyfin/sdk/lib/generated-client/models/person-kind';
import escapeHtml from 'escape-html';

import { ItemAction } from 'constants/itemAction';
import datetime from 'scripts/datetime';
import globalize from 'lib/globalize';

import itemHelper from '../itemHelper';
import { isUsingLiveTvNaming } from './cardBuilderUtils';
import { getInfoLabelHtml } from './infoLabel';
import { getItemCountsHtml } from './itemCountsText';

/**
 * Generates the HTML markup for a card's text.
 * @param {Array} lines - Array containing the text lines.
 * @param {string} cssClass - Base CSS class to use for the lines.
 * @param {boolean} forceLines - Flag to force the rendering of all lines.
 * @param {boolean} isOuterFooter - Flag to mark the text lines as outer footer.
 * @param {number} maxLines - Maximum number of lines to render.
 * @returns {string} HTML markup for the card's text.
 */
function getCardTextLines(lines, cssClass, forceLines, isOuterFooter, maxLines) {
    let html = '';

    let valid = 0;

    for (const text of lines) {
        let currentCssClass = cssClass;

        if (valid > 0 && isOuterFooter) {
            currentCssClass += ' cardText-secondary';
        } else if (valid === 0 && isOuterFooter) {
            currentCssClass += ' cardText-first';
        }

        if (text) {
            html += "<div class='" + currentCssClass + "'>";
            html += '<bdi>' + text + '</bdi>';
            html += '</div>';
            valid++;

            if (maxLines && valid >= maxLines) {
                break;
            }
        }
    }

    if (forceLines) {
        const linesLength = maxLines || Math.min(lines.length, maxLines || lines.length);

        while (valid < linesLength) {
            html += "<div class='" + cssClass + "'>&nbsp;</div>";
            valid++;
        }
    }

    return html;
}

/**
 * Wraps a card's words and the Info label in one link to the item's page.
 * @param {string} linkClass - CSS classes of the link.
 * @param {string} wordsHtml - The card's text lines, possibly empty.
 * @param {Object} link - Where the link goes.
 * @param {string} link.href - The item's page.
 * @param {boolean} link.keyboardStop - Whether this is the card's keyboard stop for that page.
 * @returns {string} HTML markup of the link.
 */
function getInfoFooterHtml(linkClass, wordsHtml, { href, keyboardStop }) {
    const tabIndex = keyboardStop ? '' : ' tabindex="-1"';
    return `<a class="${linkClass} cardFooterLink-withInfo itemAction" data-action="${ItemAction.Link}" href="${escapeHtml(href)}"${tabIndex}><div class="cardFooterWords">${wordsHtml}</div>${getInfoLabelHtml()}</a>`;
}

/**
 * Returns the air time text for the item based on the given times.
 * @param {object} item - Item used to generate the air time text.
 * @param {boolean} showAirDateTime - ISO8601 date for the start of the show.
 * @param {boolean} showAirEndTime - ISO8601 date for the end of the show.
 * @returns {string} The air time text for the item based on the given dates.
 */
export function getAirTimeText(item, showAirDateTime, showAirEndTime) {
    let airTimeText = '';

    if (item.StartDate) {
        try {
            let date = datetime.parseISO8601Date(item.StartDate);

            if (showAirDateTime) {
                airTimeText += datetime.toLocaleDateString(date, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ';
            }

            airTimeText += datetime.getDisplayTime(date);

            if (item.EndDate && showAirEndTime) {
                date = datetime.parseISO8601Date(item.EndDate);
                airTimeText += ' - ' + datetime.getDisplayTime(date);
            }
        } catch (e) {
            console.error('error parsing date: ' + item.StartDate, e);
        }
    }

    return airTimeText;
}

/**
 * Generates the HTML markup for the card's footer text.
 * @param {Object} item - Item used to generate the footer text.
 * @param {Object} apiClient - API client instance.
 * @param {Object} options - Options used to generate the footer text.
 * @param {string} footerClass - CSS classes of the footer element.
 * @param {string} progressHtml - HTML markup of the progress bar element.
 * @param {Object} flags - Various flags for the footer
 * @param {Object} urls - Various urls for the footer
 * @returns {string} HTML markup of the card's footer text element.
 */
export function getCardFooterText(item, apiClient, options, footerClass, progressHtml, flags, urls) {
    item = item.ProgramInfo || item;
    let html = '';

    if (urls.logoUrl) {
        html += '<div class="lazy cardFooterLogo" data-src="' + urls.logoUrl + '"></div>';
    }

    const showTitle = options.showTitle === 'auto' ? true : (options.showTitle || item.Type === 'PhotoAlbum' || item.Type === 'Folder');
    const showOtherText = flags.isOuterFooter ? !flags.overlayText : flags.overlayText;

    const cssClass = options.centerText ? 'cardText cardTextCentered' : 'cardText';

    let lines = [];
    const parentTitleUnderneath = item.Type === 'MusicAlbum' || item.Type === 'Audio' || item.Type === 'MusicVideo';
    let titleAdded;

    if (showOtherText && (options.showParentTitle || options.showParentTitleOrTitle) && !parentTitleUnderneath) {
        if (isUsingLiveTvNaming(item.Type)) {
            lines.push(escapeHtml(item.Name));

            if (!item.EpisodeTitle && !item.IndexNumber) {
                titleAdded = true;
            }
        } else {
            const parentTitle = item.SeriesName || item.Series || item.Album || item.AlbumArtist || '';

            if (parentTitle || showTitle) {
                lines.push(escapeHtml(parentTitle));
            }
        }
    }

    let showMediaTitle = (showTitle && !titleAdded) || (options.showParentTitleOrTitle && !lines.length);
    if (!showMediaTitle && !titleAdded && (showTitle || flags.forceName)) {
        showMediaTitle = true;
    }

    if (showMediaTitle) {
        const name = options.showTitle === 'auto' && !item.IsFolder && item.MediaType === 'Photo' ? '' : itemHelper.getDisplayName(item, {
            includeParentInfo: options.includeParentInfoInTitle
        });

        lines.push(escapeHtml(name));
    }

    if (showOtherText) {
        if (options.showParentTitle && parentTitleUnderneath) {
            if (flags.isOuterFooter && item.AlbumArtists?.length) {
                const artistText = item.AlbumArtists.map(artist => escapeHtml(artist.Name)).join(' / ');
                lines.push(artistText);
            } else {
                lines.push(escapeHtml(isUsingLiveTvNaming(item.Type) ? item.Name : (item.SeriesName || item.Series || item.Album || item.AlbumArtist || '')));
            }
        }

        if (item.ExtraType && item.ExtraType !== 'Unknown') {
            lines.push(globalize.translate(item.ExtraType));
        }

        if (options.showItemCounts) {
            lines.push(getItemCountsHtml(options, item));
        }

        if (options.textLines) {
            const additionalLines = options.textLines(item);
            for (const additionalLine of additionalLines) {
                lines.push(additionalLine);
            }
        }

        if (options.showSongCount) {
            let songLine = '';

            if (item.SongCount) {
                songLine = item.SongCount === 1 ?
                    globalize.translate('ValueOneSong') :
                    globalize.translate('ValueSongCount', item.SongCount);
            }

            lines.push(songLine);
        }

        if (options.showPremiereDate) {
            if (item.PremiereDate) {
                try {
                    lines.push(datetime.toLocaleDateString(
                        datetime.parseISO8601Date(item.PremiereDate),
                        { weekday: 'long', month: 'long', day: 'numeric' }
                    ));
                } catch {
                    lines.push('');
                }
            } else {
                lines.push('');
            }
        }

        if (options.showYear || options.showSeriesYear) {
            const productionYear = item.ProductionYear && datetime.toLocaleString(item.ProductionYear, { useGrouping: false });
            if (item.Type === 'Series') {
                if (item.Status === 'Continuing') {
                    lines.push(globalize.translate('SeriesYearToPresent', productionYear || ''));
                } else if (item.EndDate && item.ProductionYear) {
                    const endYear = datetime.toLocaleString(datetime.parseISO8601Date(item.EndDate).getFullYear(), { useGrouping: false });
                    lines.push(productionYear + ((endYear === productionYear) ? '' : (' - ' + endYear)));
                } else {
                    lines.push(productionYear || '');
                }
            } else {
                lines.push(productionYear || '');
            }
        }

        if (options.showRuntime) {
            if (item.RunTimeTicks) {
                lines.push(datetime.getDisplayRunningTime(item.RunTimeTicks));
            } else {
                lines.push('');
            }
        }

        if (options.showAirTime) {
            lines.push(getAirTimeText(item, options.showAirDateTime, options.showAirEndTime) || '');
        }

        if (options.showChannelName) {
            lines.push(escapeHtml(item.ChannelName || '') || '&nbsp;');
        }

        if (options.showCurrentProgram && item.Type === 'TvChannel') {
            if (item.CurrentProgram) {
                lines.push(escapeHtml(item.CurrentProgram.Name));
            } else {
                lines.push('');
            }
        }

        if (options.showCurrentProgramTime && item.Type === 'TvChannel') {
            if (item.CurrentProgram) {
                lines.push(getAirTimeText(item.CurrentProgram, false, true) || '');
            } else {
                lines.push('');
            }
        }

        if (options.showSeriesTimerTime) {
            if (item.RecordAnyTime) {
                lines.push(globalize.translate('Anytime'));
            } else {
                lines.push(datetime.getDisplayTime(item.StartDate));
            }
        }

        if (options.showSeriesTimerChannel) {
            if (item.RecordAnyChannel) {
                lines.push(globalize.translate('AllChannels'));
            } else {
                lines.push(escapeHtml(item.ChannelName || '') || globalize.translate('OneChannel'));
            }
        }

        if (options.showPersonRoleOrType && item.Type) {
            if (item.Role) {
                if ([ PersonKind.Actor, PersonKind.GuestStar ].includes(item.Type)) {
                    // List actor roles formatted like "as Character Name"
                    const roleText = globalize.translate('PersonRole', escapeHtml(item.Role));
                    lines.push(`<span title="${roleText}">${roleText}</span>`);
                } else if (item.Role.toLowerCase() === item.Type.toLowerCase()) {
                    // Role and Type are the same so use the localized Type
                    lines.push(escapeHtml(globalize.translate(item.Type)));
                } else if (item.Role.toLowerCase().includes(item.Type.toLowerCase())) {
                    // Avoid duplication if the Role includes the Type (i.e. Executive Producer)
                    lines.push(escapeHtml(item.Role));
                } else {
                    // Type and Role are unique so list both (i.e. Writer | Novel)
                    lines.push(escapeHtml(globalize.translate(item.Type)));
                    lines.push(escapeHtml(item.Role));
                }
            } else {
                // No Role so use the localized Type
                lines.push(escapeHtml(globalize.translate(item.Type)));
            }
        }
    }

    if ((showTitle || !urls.imgUrl) && flags.forceName && flags.overlayText && lines.length === 1) {
        lines = [];
    }

    if (flags.overlayText && showTitle) {
        lines = [escapeHtml(item.Name)];
    }

    html += getCardTextLines(lines, cssClass, !options.overlayText, flags.isOuterFooter, options.lines);

    if (progressHtml) {
        html += progressHtml;
    }

    if (flags.isOuterFooter && urls.href && (html || urls.infoLabel)) {
        const linkClass = urls.logoUrl || options.cardLayout ? footerClass + ' cardFooterLink' : 'cardFooterLink';
        if (urls.infoLabel) {
            return getInfoFooterHtml(linkClass, html, urls);
        }

        return `<a class="${linkClass} itemAction" data-action="${ItemAction.Link}" href="${escapeHtml(urls.href)}" tabindex="-1">${html}</a>`;
    }

    if (html && (!flags.isOuterFooter || urls.logoUrl || options.cardLayout)) {
        html = '<div class="' + footerClass + '">' + html;

        //cardFooter
        html += '</div>';
    }

    return html;
}

/**
 * Builds what goes below a card's picture: its words and, where the picture plays, the Info link.
 * @param {Object} item - Item used to generate the footer.
 * @param {Object} apiClient - API client instance.
 * @param {Object} options - Card rendering options.
 * @param {Object} card - What the card already worked out.
 * @param {string} card.progressHtml - Progress bar still to be drawn, if any.
 * @param {boolean} card.forceName - Whether the name must be shown.
 * @param {string} card.imgUrl - The picture's URL.
 * @param {string} [card.logoUrl] - The channel or series logo.
 * @param {string} [card.href] - Where the words go.
 * @param {Object} [card.infoLink] - The link that carries the Info label.
 * @returns {string} HTML markup of the footer.
 */
export function getOuterCardFooter(item, apiClient, options, { progressHtml, forceName, imgUrl, logoUrl, href, infoLink }) {
    if (options.overlayText) {
        // The words sit on the picture, so only the Info label goes below it
        return infoLink ? getInfoFooterHtml('cardFooterLink', '', infoLink) : '';
    }

    let footerClass = options.cardLayout ? 'cardFooter' : 'cardFooter cardFooter-transparent';
    if (logoUrl) {
        footerClass += ' cardFooter-withlogo';
    }

    return getCardFooterText(item, apiClient, options, footerClass, progressHtml,
        { forceName, overlayText: options.overlayText, isOuterFooter: true },
        { imgUrl, logoUrl: options.cardLayout ? logoUrl : null, href, ...infoLink });
}
