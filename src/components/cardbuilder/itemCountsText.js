// SlopTank modification notice: added or changed by SlopTank on 2026-12-13.
/**
 * The line that counts what an item contains (songs, albums, episodes).
 * @module components/cardBuilder/itemCountsText
 */

import globalize from 'lib/globalize';

/**
 * Generates HTML markup for the item count indicator.
 * @param {Object} options - Options used to generate the item count.
 * @param {Object} item - Item used to generate the item count.
 * @returns {string} HTML markup for the item count indicator.
 */
export function getItemCountsHtml(options, item) {
    const counts = [];
    let childText;

    if (item.Type === 'Playlist') {
        childText = '';

        if (item.RunTimeTicks) {
            let minutes = item.RunTimeTicks / 600000000;

            minutes = minutes || 1;

            childText += globalize.translate('ValueMinutes', Math.round(minutes));
        } else {
            childText += globalize.translate('ValueMinutes', 0);
        }

        counts.push(childText);
    } else if (item.Type === 'Genre' || item.Type === 'Studio') {
        if (item.MovieCount) {
            childText = item.MovieCount === 1 ?
                globalize.translate('ValueOneMovie') :
                globalize.translate('ValueMovieCount', item.MovieCount);

            counts.push(childText);
        }

        if (item.SeriesCount) {
            childText = item.SeriesCount === 1 ?
                globalize.translate('ValueOneSeries') :
                globalize.translate('ValueSeriesCount', item.SeriesCount);

            counts.push(childText);
        }
        if (item.EpisodeCount) {
            childText = item.EpisodeCount === 1 ?
                globalize.translate('ValueOneEpisode') :
                globalize.translate('ValueEpisodeCount', item.EpisodeCount);

            counts.push(childText);
        }
    } else if (item.Type === 'MusicGenre' || options.context === 'MusicArtist') {
        if (item.AlbumCount) {
            childText = item.AlbumCount === 1 ?
                globalize.translate('ValueOneAlbum') :
                globalize.translate('ValueAlbumCount', item.AlbumCount);

            counts.push(childText);
        }
        if (item.SongCount) {
            childText = item.SongCount === 1 ?
                globalize.translate('ValueOneSong') :
                globalize.translate('ValueSongCount', item.SongCount);

            counts.push(childText);
        }
        if (item.MusicVideoCount) {
            childText = item.MusicVideoCount === 1 ?
                globalize.translate('ValueOneMusicVideo') :
                globalize.translate('ValueMusicVideoCount', item.MusicVideoCount);

            counts.push(childText);
        }
    } else if (item.Type === 'Series') {
        childText = item.RecursiveItemCount === 1 ?
            globalize.translate('ValueOneEpisode') :
            globalize.translate('ValueEpisodeCount', item.RecursiveItemCount);

        counts.push(childText);
    }

    return counts.join(', ');
}
