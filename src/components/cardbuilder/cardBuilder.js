// SlopTank modification notice: added or changed by SlopTank on 2026-09-08, 2026-09-09, 2026-11-29, 2026-12-13.

/**
 * Module for building cards from item data.
 * @module components/cardBuilder/cardBuilder
 */

import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
import escapeHtml from 'escape-html';

import { ItemAction } from 'constants/itemAction';
import browser from 'scripts/browser';
import datetime from 'scripts/datetime';
import dom from 'utils/dom';
import globalize from 'lib/globalize';
import { ServerConnections } from 'lib/jellyfin-apiclient';
import { getBackdropShape, getPortraitShape, getSquareShape } from 'utils/card';
import { getItemTypeIcon, getLibraryIcon } from 'utils/image';
import { getItemImageUrl } from 'utils/image/itemImageUrl';

import focusManager from '../focusManager';
import imageLoader from '../images/imageLoader';
import indicators from '../indicators/indicators';
import itemHelper from '../itemHelper';
import layoutManager from '../layoutManager';
import { playbackManager } from '../playback/playbackmanager';
import { getTilePlayAction, resolveTileAction } from './tileAction';

import 'elements/emby-button/paper-icon-button-light';

import './card.scss';
import '../guide/programs.scss';
import {
    getDesiredAspect,
    getPostersPerRow,
    isResizable,
    isUsingLiveTvNaming,
    resolveAction,
    resolveCardBoxCssClasses,
    resolveCardCssClasses,
    resolveCardImageContainerCssClasses,
    resolveMixedShapeByAspectRatio
} from './cardBuilderUtils';
import { getCardFooterText, getOuterCardFooter } from './cardFooterText';
import { getInfoLabelHtml } from './infoLabel';
import { loadDynamicModule } from 'utils/dynamicImport';

const enableFocusTransform = !browser.slow && !browser.edge;

/**
 * Generate the HTML markup for cards for a set of items.
 * @param items - The items used to generate cards.
 * @param [options] - The options of the cards.
 * @returns {string} The HTML markup for the cards.
 */
export function getCardsHtml(items, options) {
    if (arguments.length === 1) {
        options = arguments[0];
        items = options.items;
    }

    return buildCardsHtmlInternal(items, options);
}

/**
 * Gets the width of a card's image according to the shape and amount of cards per row.
 * @param {string} shape - Shape of the card.
 * @param {number} screenWidth - Width of the screen.
 * @param {boolean} isOrientationLandscape - Flag for the orientation of the screen.
 * @returns {number} Width of the image for a card.
 */
function getImageWidth(shape, screenWidth, isOrientationLandscape) {
    const imagesPerRow = getPostersPerRow(shape, screenWidth, isOrientationLandscape, layoutManager.tv);
    return Math.round(screenWidth / imagesPerRow);
}

/**
 * Normalizes the options for a card.
 * @param {Object} items - A set of items.
 * @param {Object} options - Options for handling the items.
 */
export function setCardData(items, options) {
    options.shape = options.shape || 'auto';

    const primaryImageAspectRatio = imageLoader.getPrimaryImageAspectRatio(items);

    if (['auto', 'autohome', 'autooverflow', 'autoVertical'].includes(options.shape)) {
        const requestedShape = options.shape;
        options.shape = null;

        if (primaryImageAspectRatio) {
            if (primaryImageAspectRatio >= 3) {
                options.shape = 'banner';
                options.coverImage = true;
            } else if (primaryImageAspectRatio >= 1.33) {
                options.shape = getBackdropShape(requestedShape === 'autooverflow');
            } else if (primaryImageAspectRatio > 0.8) {
                options.shape = getSquareShape(requestedShape === 'autooverflow');
            } else {
                options.shape = getPortraitShape(requestedShape === 'autooverflow');
            }
        }

        if (!options.shape) {
            options.shape = options.defaultShape || getSquareShape(requestedShape === 'autooverflow');
        }
    }

    if (options.preferThumb === 'auto') {
        options.preferThumb = options.shape === 'backdrop' || options.shape === 'overflowBackdrop';
    }

    options.uiAspect = getDesiredAspect(options.shape);
    options.primaryImageAspectRatio = primaryImageAspectRatio;

    if (!options.width && options.widths) {
        options.width = options.widths[options.shape];
    }

    if (options.rows && typeof (options.rows) !== 'number') {
        options.rows = options.rows[options.shape];
    }

    if (!options.width) {
        let screenWidth = dom.getWindowSize().innerWidth;
        const screenHeight = dom.getWindowSize().innerHeight;

        if (isResizable(screenWidth)) {
            const roundScreenTo = 100;
            screenWidth = Math.floor(screenWidth / roundScreenTo) * roundScreenTo;
        }

        options.width = getImageWidth(options.shape, screenWidth, screenWidth > (screenHeight * 1.3));
    }
}

/**
 * Generates the internal HTML markup for cards.
 * @param {Object} items - Items for which to generate the markup.
 * @param {Object} options - Options for generating the markup.
 * @returns {string} The internal HTML markup of the cards.
 */
function buildCardsHtmlInternal(items, options) {
    let isVertical = false;

    if (options.shape === 'autoVertical') {
        isVertical = true;
    }

    setCardData(items, options);

    let html = '';
    let itemsInRow = 0;

    let currentIndexValue;
    let hasOpenRow;
    let hasOpenSection;

    const sectionTitleTagName = options.sectionTitleTagName || 'div';
    let apiClient;
    let lastServerId;

    for (const [i, item] of items.entries()) {
        const serverId = item.ServerId || options.serverId;

        if (serverId !== lastServerId) {
            lastServerId = serverId;
            apiClient = ServerConnections.getApiClient(lastServerId);
        }

        if (options.indexBy) {
            let newIndexValue = '';

            if (options.indexBy === 'PremiereDate') {
                if (item.PremiereDate) {
                    try {
                        newIndexValue = datetime.toLocaleDateString(datetime.parseISO8601Date(item.PremiereDate), { weekday: 'long', month: 'long', day: 'numeric' });
                    } catch (error) {
                        console.error('error parsing timestamp for premiere date', error);
                    }
                }
            } else if (options.indexBy === 'ProductionYear') {
                newIndexValue = item.ProductionYear;
            } else if (options.indexBy === 'CommunityRating') {
                const roundedRatingDecimal = item.CommunityRating % 1 >= 0.5 ? 0.5 : 0;
                newIndexValue = item.CommunityRating ? (Math.floor(item.CommunityRating) + roundedRatingDecimal) + '+' : null;
            }

            if (newIndexValue !== currentIndexValue) {
                if (hasOpenRow) {
                    html += '</div>';
                    hasOpenRow = false;
                    itemsInRow = 0;
                }

                if (hasOpenSection) {
                    html += '</div>';

                    if (isVertical) {
                        html += '</div>';
                    }
                    // eslint-disable-next-line sonarjs/no-dead-store
                    hasOpenSection = false;
                }

                if (isVertical) {
                    html += '<div class="verticalSection">';
                } else {
                    html += '<div class="horizontalSection">';
                }
                html += '<' + sectionTitleTagName + ' class="sectionTitle">' + newIndexValue + '</' + sectionTitleTagName + '>';
                if (isVertical) {
                    html += '<div class="itemsContainer vertical-wrap">';
                }
                currentIndexValue = newIndexValue;
                hasOpenSection = true;
            }
        }

        if (options.rows && itemsInRow === 0) {
            if (hasOpenRow) {
                html += '</div>';
                // eslint-disable-next-line sonarjs/no-dead-store
                hasOpenRow = false;
            }

            html += '<div class="cardColumn">';
            hasOpenRow = true;
        }

        html += buildCard(i, item, apiClient, options);

        itemsInRow++;

        if (options.rows && itemsInRow >= options.rows) {
            html += '</div>';
            hasOpenRow = false;
            itemsInRow = 0;
        }
    }

    if (hasOpenRow) {
        html += '</div>';
    }

    if (hasOpenSection) {
        html += '</div>';

        if (isVertical) {
            html += '</div>';
        }
    }

    return html;
}

/**
 * @typedef {Object} CardImageUrl
 * @property {string | null} imgUrl - Image URL.
 * @property {string | undefined} blurhash - Image blurhash.
 * @property {boolean} forceName - Force name.
 * @property {boolean} coverImage - Use cover style.
 */

/** Get the URL of the card's image.
 * @param {Object} item - Item for which to generate a card.
 * @param {Object} apiClient - API client object.
 * @param {Object} options - Options of the card.
 * @param {string} [shape] - Shape of the desired image.
 * @returns {CardImageUrl} Object representing the URL of the card's image.
 */
export function getCardImageUrl(item, apiClient, options, shape) {
    item = item.ProgramInfo || item;

    const primaryImageAspectRatio = item.PrimaryImageAspectRatio;
    let forceName = false;
    let imgTag = null;
    let coverImage = false;
    const uiAspect = getDesiredAspect(shape);
    let imgType = null;
    let itemId = null;

    /* eslint-disable sonarjs/no-duplicated-branches */
    if (options.preferThumb && item.ImageTags?.Thumb) {
        imgType = 'Thumb';
        imgTag = item.ImageTags.Thumb;
    } else if ((options.preferBanner || shape === 'banner') && item.ImageTags?.Banner) {
        imgType = 'Banner';
        imgTag = item.ImageTags.Banner;
    } else if (options.preferDisc && item.ImageTags?.Disc) {
        imgType = 'Disc';
        imgTag = item.ImageTags.Disc;
    } else if (options.preferLogo && item.ImageTags?.Logo) {
        imgType = 'Logo';
        imgTag = item.ImageTags.Logo;
    } else if (options.preferLogo && item.ParentLogoImageTag && item.ParentLogoItemId) {
        imgType = 'Logo';
        imgTag = item.ParentLogoImageTag;
        itemId = item.ParentLogoItemId;
    } else if (options.preferThumb && item.SeriesThumbImageTag && options.inheritThumb !== false) {
        imgType = 'Thumb';
        imgTag = item.SeriesThumbImageTag;
        itemId = item.SeriesId;
    } else if (options.preferThumb && item.ParentThumbItemId && options.inheritThumb !== false && item.MediaType !== 'Photo') {
        imgType = 'Thumb';
        imgTag = item.ParentThumbImageTag;
        itemId = item.ParentThumbItemId;
    } else if (options.preferThumb && item.BackdropImageTags?.length) {
        imgType = 'Backdrop';
        imgTag = item.BackdropImageTags[0];
        forceName = true;
    } else if (options.preferThumb && item.ParentBackdropImageTags?.length && options.inheritThumb !== false && item.Type === 'Episode') {
        imgType = 'Backdrop';
        imgTag = item.ParentBackdropImageTags[0];
        itemId = item.ParentBackdropItemId;
    } else if (item.ImageTags?.Primary && (item.Type !== 'Episode' || item.ChildCount !== 0)) {
        imgType = 'Primary';
        imgTag = item.ImageTags.Primary;

        if (options.preferThumb && options.showTitle !== false) {
            forceName = true;
        }

        if (primaryImageAspectRatio && uiAspect) {
            coverImage = (Math.abs(primaryImageAspectRatio - uiAspect) / uiAspect) <= 0.2;
        }
    } else if (item.SeriesPrimaryImageTag) {
        imgType = 'Primary';
        imgTag = item.SeriesPrimaryImageTag;
        itemId = item.SeriesId;
    } else if (item.PrimaryImageTag) {
        imgType = 'Primary';
        imgTag = item.PrimaryImageTag;
        itemId = item.PrimaryImageItemId;

        if (options.preferThumb && options.showTitle !== false) {
            forceName = true;
        }

        if (primaryImageAspectRatio && uiAspect) {
            coverImage = (Math.abs(primaryImageAspectRatio - uiAspect) / uiAspect) <= 0.2;
        }
    } else if (item.ParentPrimaryImageTag) {
        imgType = 'Primary';
        imgTag = item.ParentPrimaryImageTag;
        itemId = item.ParentPrimaryImageItemId;
    } else if (item.AlbumId && item.AlbumPrimaryImageTag) {
        imgType = 'Primary';
        imgTag = item.AlbumPrimaryImageTag;
        itemId = item.AlbumId;

        if (primaryImageAspectRatio && uiAspect) {
            coverImage = (Math.abs(primaryImageAspectRatio - uiAspect) / uiAspect) <= 0.2;
        }
    } else if (item.Type === 'Season' && item.ImageTags?.Thumb) {
        imgType = 'Thumb';
        imgTag = item.ImageTags.Thumb;
    } else if (item.BackdropImageTags?.length) {
        imgType = 'Backdrop';
        imgTag = item.BackdropImageTags[0];
    } else if (item.ImageTags?.Thumb) {
        imgType = 'Thumb';
        imgTag = item.ImageTags.Thumb;
    } else if (item.SeriesThumbImageTag && options.inheritThumb !== false) {
        imgType = 'Thumb';
        imgTag = item.SeriesThumbImageTag;
        itemId = item.SeriesId;
    } else if (item.ParentThumbItemId && options.inheritThumb !== false) {
        imgType = 'Thumb';
        imgTag = item.ParentThumbImageTag;
        itemId = item.ParentThumbItemId;
    } else if (item.ParentBackdropImageTags?.length && options.inheritThumb !== false) {
        imgType = 'Backdrop';
        imgTag = item.ParentBackdropImageTags[0];
        itemId = item.ParentBackdropItemId;
    }
    /* eslint-enable sonarjs/no-duplicated-branches */

    const image = imgType && getItemImageUrl(apiClient, {
        itemId: itemId || item.Id,
        imageType: imgType,
        tag: imgTag,
        cssWidth: options.width,
        devicePixelRatio: window.devicePixelRatio || 1,
        blurhashes: options.imageBlurhashes || item.ImageBlurHashes
    });

    return {
        imgUrl: image?.url ?? null,
        blurhash: image?.blurhash,
        forceName: forceName,
        coverImage: coverImage
    };
}

let refreshIndicatorLoaded;

/**
 * Imports the refresh indicator element.
 */
function importRefreshIndicator() {
    if (!refreshIndicatorLoaded) {
        refreshIndicatorLoaded = true;
        loadDynamicModule(() => import('../../elements/emby-itemrefreshindicator/emby-itemrefreshindicator'), '../../elements/emby-itemrefreshindicator/emby-itemrefreshindicator');
    }
}

/**
 * Builds the HTML markup for an individual card.
 * @param {number} index - Index of the card
 * @param {object} item - Item used to generate the card.
 * @param {object} apiClient - API client instance.
 * @param {object} options - Options used to generate the card.
 * @returns {string} HTML markup for the generated card.
 */
function buildCard(index, item, apiClient, options) {
    const tileAction = resolveTileAction(item, {
        surface: options.surface || 'grid',
        isPlayable: playbackManager.canPlay(item),
        routeOptions: { context: options.context, parentId: options.parentId, serverId: options.serverId }
    });
    const action = resolveAction({
        defaultAction: options.action || (tileAction.primary === 'details' ? ItemAction.Link : tileAction.primary),
        isFolder: item.IsFolder,
        isPhoto: item.MediaType === 'Photo'
    });

    const href = action === ItemAction.Link ? tileAction.href : null;
    // Where the picture plays, the words are the way to the item's page. A picture that
    // is itself that link already holds the keyboard stop.
    const infoLink = tileAction.infoButton && tileAction.href ? { href: tileAction.href, keyboardStop: !href, infoLabel: true } : null;
    let shape = options.shape;

    if (shape === 'mixed') {
        shape = resolveMixedShapeByAspectRatio(item.PrimaryImageAspectRatio);
    }

    const imgInfo = getCardImageUrl(item, apiClient, options, shape);
    const imgUrl = imgInfo.imgUrl;
    const blurhash = imgInfo.blurhash;
    const forceName = imgInfo.forceName;
    const overlayText = options.overlayText;

    const cardImageContainerClasses = resolveCardImageContainerCssClasses({
        itemType: item.Type,
        itemName: item.Name,
        hasCoverImage: options.coverImage || imgInfo.coverImage,
        imgUrl
    });

    let progressHtml = getCardProgressHtml(item, tileAction.infoButton && !!tileAction.playButton);

    let innerCardFooter = '';

    let logoUrl;

    if (options.showChannelLogo && item.ChannelPrimaryImageTag) {
        logoUrl = getItemImageUrl(apiClient, {
            itemId: item.ChannelId,
            imageType: 'Primary',
            tag: item.ChannelPrimaryImageTag,
            cssWidth: options.width,
            devicePixelRatio: window.devicePixelRatio || 1
        })?.url;
    } else if (options.showLogo && item.ParentLogoImageTag) {
        logoUrl = getItemImageUrl(apiClient, {
            itemId: item.ParentLogoItemId,
            imageType: 'Logo',
            tag: item.ParentLogoImageTag,
            cssWidth: options.width,
            devicePixelRatio: window.devicePixelRatio || 1
        })?.url;
    }

    if (overlayText) {
        logoUrl = null;

        const footerCssClass = progressHtml ? 'innerCardFooter fullInnerCardFooter' : 'innerCardFooter';
        innerCardFooter += getCardFooterText(item, apiClient, options, footerCssClass, progressHtml, { forceName, overlayText, isOuterFooter: false }, { imgUrl, logoUrl });
    } else if (progressHtml) {
        innerCardFooter += '<div class="innerCardFooter fullInnerCardFooter innerCardFooterClear">';
        innerCardFooter += progressHtml;
        innerCardFooter += '</div>';

        progressHtml = '';
    }

    const mediaSourceCount = item.MediaSourceCount || 1;
    if (mediaSourceCount > 1 && options.disableIndicators !== true) {
        innerCardFooter += '<div class="mediaSourceIndicator">' + mediaSourceCount + '</div>';
    }

    const outerCardFooter = getOuterCardFooter(item, apiClient, options, { progressHtml, forceName, imgUrl, logoUrl, href, infoLink });

    const cardBoxClass = resolveCardBoxCssClasses({
        hasOuterCardFooter: outerCardFooter.length > 0,
        cardLayout: options.cardLayout
    });

    const overlayButtons = getCardOverlayButtons(item, tileAction, options);
    const imageTag = href ? 'a' : 'button';
    const imageAction = href ? `href="${escapeHtml(href)}"` : 'type="button"';
    const imageAttributes = imgUrl ? ` data-src="${imgUrl}"` : '';
    const blurhashAttribute = blurhash ? ` data-blurhash="${blurhash}"` : '';
    const imageClasses = `${cardImageContainerClasses} cardContent itemAction${imgUrl ? ' lazy' : ''}`;
    // Don't use the IMG tag with Safari because it puts a white border around it.
    let cardImageContainerOpen = `<${imageTag} ${imageAction} data-action="${action}" class="${imageClasses}"${imageAttributes}${blurhashAttribute} aria-label="${escapeHtml(item.Name)}">`;
    const cardImageContainerClose = `</${imageTag}>`;

    let cardPadderIcon = '';

    // TV Channel logos are transparent so skip the placeholder to avoid overlapping
    if (imgUrl && item.Type !== 'TvChannel') {
        cardPadderIcon = getDefaultText(item, {
            // Always use an icon
            defaultCardImageIcon: 'folder',
            ...options
        });
    }

    cardImageContainerOpen = `<div class="${cardBoxClass}"><div class="cardScalable"><div class="cardPadder cardPadder-${shape}">${cardPadderIcon}</div>${cardImageContainerOpen}`;

    if (options.disableIndicators !== true) {
        let indicatorsHtml = '';

        if (options.missingIndicator !== false) {
            indicatorsHtml += indicators.getMissingIndicator(item);
        }

        indicatorsHtml += indicators.getSyncIndicator(item);
        indicatorsHtml += indicators.getTimerIndicator(item);

        indicatorsHtml += indicators.getTypeIndicator(item);

        if (options.showGroupCount) {
            indicatorsHtml += indicators.getChildCountIndicatorHtml(item, {
                minCount: 1
            });
        } else {
            indicatorsHtml += indicators.getPlayedIndicatorHtml(item);
        }

        if (item.Type === BaseItemKind.CollectionFolder || item.CollectionType) {
            const refreshClass = item.RefreshProgress ? '' : ' class="hide"';
            indicatorsHtml += '<div is="emby-itemrefreshindicator"' + refreshClass + ' data-progress="' + (item.RefreshProgress || 0) + '" data-status="' + item.RefreshStatus + '"></div>';
            importRefreshIndicator();
        }

        if (indicatorsHtml) {
            cardImageContainerOpen += '<div class="cardIndicators">' + indicatorsHtml + '</div>';
        }
    }

    if (!imgUrl) {
        cardImageContainerOpen += getDefaultText(item, options);
    }

    const nameWithPrefix = (item.SortName || item.Name || '');
    let prefix = nameWithPrefix.substring(0, Math.min(3, nameWithPrefix.length));

    if (prefix) {
        prefix = prefix.toUpperCase();
    }

    let timerAttributes = '';
    if (item.TimerId) {
        timerAttributes += ' data-timerid="' + item.TimerId + '"';
    }
    if (item.SeriesTimerId) {
        timerAttributes += ' data-seriestimerid="' + item.SeriesTimerId + '"';
    }

    const tabIndexAttribute = layoutManager.tv ? ' tabindex="-1"' : '';

    const className = resolveCardCssClasses({
        shape: shape,
        cardCssClass: options.cardCssClass,
        cardClass: options.cardClass,
        isTV: layoutManager.tv,
        enableFocusTransform: enableFocusTransform,
        isDesktop: layoutManager.desktop,
        showChildCountIndicator: options.showChildCountIndicator,
        childCount: item.ChildCount,
        tagName: 'div',
        itemType: item.Type
    });

    const positionTicksData = item.UserData?.PlaybackPositionTicks ? (' data-positionticks="' + item.UserData.PlaybackPositionTicks + '"') : '';
    const collectionIdData = options.collectionId ? (' data-collectionid="' + options.collectionId + '"') : '';
    const playlistIdData = options.playlistId ? (' data-playlistid="' + options.playlistId + '"') : '';
    const mediaTypeData = item.MediaType ? (' data-mediatype="' + item.MediaType + '"') : '';
    const collectionTypeData = item.CollectionType ? (' data-collectiontype="' + item.CollectionType + '"') : '';
    const channelIdData = item.ChannelId ? (' data-channelid="' + item.ChannelId + '"') : '';
    const pathData = item.Path ? (' data-path="' + escapeHtml(item.Path) + '"') : '';
    const contextData = options.context ? (' data-context="' + options.context + '"') : '';
    const parentIdData = options.parentId ? (' data-parentid="' + options.parentId + '"') : '';
    const startDate = item.StartDate ? (' data-startdate="' + item.StartDate.toString() + '"') : '';
    const endDate = item.EndDate ? (' data-enddate="' + item.EndDate.toString() + '"') : '';

    return `<div data-index="${index}"${timerAttributes} data-action="${action}" data-isfolder="${item.IsFolder || false}" data-serverid="${item.ServerId || options.serverId}" data-id="${item.Id || item.ItemId}" data-type="${item.Type}"${mediaTypeData}${collectionTypeData}${channelIdData}${pathData}${positionTicksData}${collectionIdData}${playlistIdData}${contextData}${parentIdData}${startDate}${endDate} data-prefix="${escapeHtml(prefix)}" class="${className}${tileAction.infoButton ? ' card-playbackTile' : ''} itemAction"${tabIndexAttribute}>`
        + cardImageContainerOpen + innerCardFooter + cardImageContainerClose
        + overlayButtons + '</div>' + outerCardFooter + '</div></div>';
}

function getCardPlayTitle(action) {
    return globalize.translate(action === ItemAction.Resume ? 'ButtonResume' : 'Play');
}

function getCardProgressHtml(item, showEmpty) {
    return indicators.getProgressBarHtml(item) || (showEmpty ? indicators.getProgressHtml(0) : '');
}

/**
 * Renders the secondary controls alongside a card's primary target.
 * @param {object} item - The card's item.
 * @param {object} tileAction - The resolved playback and details actions.
 * @param {object} options - Card rendering options.
 * @returns {string} The overlay markup.
 */
function getCardOverlayButtons(item, tileAction, options) {
    let html = '<div class="cardOverlayContainer">';

    if (tileAction.playButton) {
        html += `<button is="paper-icon-button-light" type="button" class="cardOverlayButton cardOverlayButton-hover cardOverlayFab-primary itemAction" data-action="${tileAction.playButton}" title="${getCardPlayTitle(tileAction.playButton)}"><span class="material-icons cardOverlayButtonIcon cardOverlayButtonIcon-hover play_arrow" aria-hidden="true"></span></button>`;
    }

    if (!options.disableHoverMenu) {
        html += getHoverMenuHtml(item, item.ServerId || options.serverId, tileAction.href);
    }

    return html + '</div>';
}

function getHoverMenuHtml(item, serverId, detailsHref) {
    // Info and the round buttons are separate items: on a narrow picture Info takes the row above them
    let html = '<div class="cardOverlayButton-br flex">';
    const btnCssClass = 'cardOverlayButton cardOverlayButton-hover itemAction paper-icon-button-light';
    const desktopBtnCssClass = btnCssClass + ' cardOverlayButton-desktop';
    const userData = item.UserData || {};

    if (detailsHref) {
        // A pointer shortcut only: the picture or the words are the keyboard stop
        html += `<a class="cardOverlayButton cardOverlayButton-hover cardOverlayButton-desktop cardOverlayButton-barInfo itemAction" data-action="${ItemAction.Link}" href="${escapeHtml(detailsHref)}" tabindex="-1">${getInfoLabelHtml()}</a>`;
    }

    html += '<div class="cardOverlayButton-actions flex">';

    if (item.Type === BaseItemKind.Movie || item.Type === BaseItemKind.Series) {
        html += `<button is="emby-watchlistbutton" type="button" data-action="${ItemAction.None}" class="${desktopBtnCssClass}" data-itemid="${item.Id || item.ItemId}" data-serverid="${serverId}" title="${globalize.translate('Watchlist')}"><span class="material-icons cardOverlayButtonIcon cardOverlayButtonIcon-hover bookmark" aria-hidden="true"></span></button>`;
    }

    if (itemHelper.canMarkPlayed(item)) {
        loadDynamicModule(() => import('../../elements/emby-playstatebutton/emby-playstatebutton'), '../../elements/emby-playstatebutton/emby-playstatebutton');
        html += `<button is="emby-playstatebutton" type="button" data-action="${ItemAction.None}" class="${desktopBtnCssClass}" data-id="${item.Id}" data-serverid="${serverId}" data-itemtype="${item.Type}" data-played="${userData.Played}"><span class="material-icons cardOverlayButtonIcon cardOverlayButtonIcon-hover check" aria-hidden="true"></span></button>`;
    }

    if (itemHelper.canRate(item)) {
        const likes = userData.Likes == null ? '' : userData.Likes;

        loadDynamicModule(() => import('../../elements/emby-ratingbutton/emby-ratingbutton'), '../../elements/emby-ratingbutton/emby-ratingbutton');
        html += `<button is="emby-ratingbutton" type="button" data-action="${ItemAction.None}" class="${desktopBtnCssClass}" data-id="${item.Id}" data-serverid="${serverId}" data-itemtype="${item.Type}" data-likes="${likes}" data-isfavorite="${userData.IsFavorite}"><span class="material-icons cardOverlayButtonIcon cardOverlayButtonIcon-hover favorite" aria-hidden="true"></span></button>`;
    }

    html += `<button is="paper-icon-button-light" type="button" class="${btnCssClass}" data-action="${ItemAction.Menu}" title="${globalize.translate('ButtonMore')}"><span class="material-icons cardOverlayButtonIcon more_vert" aria-hidden="true"></span></button>`;
    return html + '</div></div>';
}

/**
 * Generates the text or icon used for default card backgrounds.
 * @param {object} item - Item used to generate the card overlay.
 * @param {object} options - Options used to generate the card overlay.
 * @returns {string} HTML markup of the card overlay.
 */
export function getDefaultText(item, options) {
    let icon;

    if (item.Type === BaseItemKind.CollectionFolder || item.CollectionType) {
        icon = getLibraryIcon(item.CollectionType);
    }

    if (!icon) {
        icon = getItemTypeIcon(item.Type, options?.defaultCardImageIcon);
    }

    if (icon) {
        return `<span class="cardImageIcon material-icons ${icon}" aria-hidden="true"></span>`;
    }

    const defaultName = isUsingLiveTvNaming(item.Type) ? item.Name : itemHelper.getDisplayName(item);
    return '<div class="cardText cardDefaultText">' + escapeHtml(defaultName) + '</div>';
}

/**
 * Builds a set of cards and inserts them into the page.
 * @param {Array} items - Array of items used to build the cards.
 * @param {options} options - Options of the cards to build.
 */
export function buildCards(items, options) {
    // Abort if the container has been disposed
    if (!document.body.contains(options.itemsContainer)) {
        return;
    }

    if (options.parentContainer) {
        if (items.length) {
            options.parentContainer.classList.remove('hide');
        } else {
            options.parentContainer.classList.add('hide');
            return;
        }
    }

    const html = buildCardsHtmlInternal(items, options);

    if (html) {
        if (options.itemsContainer.cardBuilderHtml !== html) {
            options.itemsContainer.innerHTML = html;
            options.itemsContainer.cardBuilderHtml = html;
        }

        imageLoader.lazyChildren(options.itemsContainer);
    } else {
        options.itemsContainer.innerHTML = html;
        options.itemsContainer.cardBuilderHtml = null;
    }

    if (options.autoFocus) {
        focusManager.autoFocus(options.itemsContainer, true);
    }
}

/**
 * Ensures the indicators for a card exist and creates them if they don't exist.
 * @param {HTMLDivElement} card - DOM element of the card.
 * @param {HTMLDivElement} indicatorsElem - DOM element of the indicators.
 * @returns {HTMLDivElement} - DOM element of the indicators.
 */
function ensureIndicators(card, indicatorsElem) {
    if (indicatorsElem) {
        return indicatorsElem;
    }

    indicatorsElem = card.querySelector('.cardIndicators');

    if (!indicatorsElem) {
        const cardImageContainer = card.querySelector('.cardImageContainer');
        indicatorsElem = document.createElement('div');
        indicatorsElem.classList.add('cardIndicators');
        cardImageContainer.appendChild(indicatorsElem);
    }

    return indicatorsElem;
}

/**
 * Adds user data to the card such as progress indicators and played status.
 * @param {HTMLDivElement} card - DOM element of the card.
 * @param {Object} userData - User data to apply to the card.
 */
function updateUserData(card, userData) {
    const type = card.getAttribute('data-type');
    const enableCountIndicator = type === 'Series' || type === 'BoxSet' || type === 'Season';
    let indicatorsElem = null;
    let playedIndicator = null;
    let countIndicator = null;

    if (userData.Played) {
        playedIndicator = card.querySelector('.playedIndicator');

        if (!playedIndicator) {
            playedIndicator = document.createElement('div');
            playedIndicator.classList.add('playedIndicator', 'indicator');
            indicatorsElem = ensureIndicators(card, indicatorsElem);
            indicatorsElem.appendChild(playedIndicator);
        }
        playedIndicator.innerHTML = '<span class="material-icons indicatorIcon check" aria-hidden="true"></span>';
    } else {
        playedIndicator = card.querySelector('.playedIndicator');
        if (playedIndicator) {
            playedIndicator.parentNode.removeChild(playedIndicator);
        }
    }
    if (userData.UnplayedItemCount) {
        countIndicator = card.querySelector('.countIndicator');

        if (!countIndicator) {
            countIndicator = document.createElement('div');
            countIndicator.classList.add('countIndicator', 'indicator');
            indicatorsElem = ensureIndicators(card, indicatorsElem);
            indicatorsElem.appendChild(countIndicator);
        }
        countIndicator.innerHTML = userData.UnplayedItemCount;
    } else if (enableCountIndicator) {
        countIndicator = card.querySelector('.countIndicator');
        if (countIndicator) {
            countIndicator.parentNode.removeChild(countIndicator);
        }
    }

    const playButton = card.querySelector('.cardOverlayFab-primary');
    const primaryAction = card.getAttribute('data-action');
    const primaryPlays = primaryAction === ItemAction.Play || primaryAction === ItemAction.Resume;
    card.setAttribute('data-positionticks', userData.PlaybackPositionTicks || 0);
    if (playButton) {
        const playAction = getTilePlayAction(userData);
        playButton.setAttribute('data-action', playAction);
        playButton.title = getCardPlayTitle(playAction);
        if (primaryPlays) {
            card.setAttribute('data-action', playAction);
            card.querySelector('.cardImageContainer').setAttribute('data-action', playAction);
        }
    }

    const progressHtml = getCardProgressHtml({
        Type: type,
        UserData: userData,
        MediaType: card.getAttribute('data-mediatype')
    }, primaryPlays && card.classList.contains('card-playbackTile'));

    const itemProgressBar = card.querySelector('.itemProgressBar');
    if (progressHtml) {
        if (itemProgressBar) {
            itemProgressBar.outerHTML = progressHtml;
        } else {
            let innerCardFooter = card.querySelector('.innerCardFooter');
            if (!innerCardFooter) {
                innerCardFooter = document.createElement('div');
                innerCardFooter.classList.add('innerCardFooter', 'fullInnerCardFooter', 'innerCardFooterClear');
                const cardImageContainer = card.querySelector('.cardImageContainer');
                cardImageContainer.appendChild(innerCardFooter);
            }
            innerCardFooter.insertAdjacentHTML('beforeend', progressHtml);
        }
    } else {
        itemProgressBar?.remove();
    }
}

/**
 * Handles when user data has changed.
 * @param {Object} userData - User data to apply to the card.
 * @param {HTMLElement} scope - DOM element to use as a scope when selecting cards.
 */
export function onUserDataChanged(userData, scope) {
    const cards = (scope || document.body).querySelectorAll('.card-withuserdata[data-id="' + userData.ItemId + '"]');

    for (let i = 0, length = cards.length; i < length; i++) {
        updateUserData(cards[i], userData);
    }
}

/**
 * Handles when a timer has been created.
 * @param {string} programId - ID of the program.
 * @param {string} newTimerId - ID of the new timer.
 * @param {HTMLElement} itemsContainer - DOM element of the itemsContainer.
 */
export function onTimerCreated(programId, newTimerId, itemsContainer) {
    const cells = itemsContainer.querySelectorAll('.card[data-id="' + programId + '"]');

    for (let i = 0, length = cells.length; i < length; i++) {
        const cell = cells[i];
        const icon = cell.querySelector('.timerIndicator');
        if (!icon) {
            const indicatorsElem = ensureIndicators(cell);
            indicatorsElem.insertAdjacentHTML('beforeend', '<span class="material-icons timerIndicator indicatorIcon fiber_manual_record" aria-hidden="true"></span>');
        }
        cell.setAttribute('data-timerid', newTimerId);
    }
}

/**
 * Handles when a timer has been cancelled.
 * @param {string} timerId - ID of the cancelled timer.
 * @param {HTMLElement} itemsContainer - DOM element of the itemsContainer.
 */
export function onTimerCancelled(timerId, itemsContainer) {
    const cells = itemsContainer.querySelectorAll('.card[data-timerid="' + timerId + '"]');

    for (const cell of cells) {
        const icon = cell.querySelector('.timerIndicator');
        if (icon) {
            icon.parentNode.removeChild(icon);
        }
        cell.removeAttribute('data-timerid');
    }
}

/**
 * Handles when a series timer has been cancelled.
 * @param {string} cancelledTimerId - ID of the cancelled timer.
 * @param {HTMLElement} itemsContainer - DOM element of the itemsContainer.
 */
export function onSeriesTimerCancelled(cancelledTimerId, itemsContainer) {
    const cells = itemsContainer.querySelectorAll('.card[data-seriestimerid="' + cancelledTimerId + '"]');

    for (const cell of cells) {
        const icon = cell.querySelector('.timerIndicator');
        if (icon) {
            icon.parentNode.removeChild(icon);
        }
        cell.removeAttribute('data-seriestimerid');
    }
}

export default {
    getCardsHtml: getCardsHtml,
    getDefaultText: getDefaultText,
    buildCards: buildCards,
    onUserDataChanged: onUserDataChanged,
    onTimerCreated: onTimerCreated,
    onTimerCancelled: onTimerCancelled,
    onSeriesTimerCancelled: onSeriesTimerCancelled
};
