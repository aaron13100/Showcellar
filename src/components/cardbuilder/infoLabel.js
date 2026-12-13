// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
/**
 * The labelled Info button drawn on tiles and rows whose picture plays.
 * It is a label inside a details link (or the desktop hover bar's link), never a control of its own.
 * @module components/cardbuilder/infoLabel
 */

import globalize from 'lib/globalize';

import './infoLabel.scss';

/**
 * @returns {string} The info sign and the word "Info" as one chip.
 */
export function getInfoLabelHtml() {
    return `<span class="infoLabel"><span class="material-icons infoLabel-icon info" aria-hidden="true"></span>${globalize.translate('ButtonInfo')}</span>`;
}
