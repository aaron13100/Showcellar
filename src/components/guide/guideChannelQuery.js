// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
// Which channels the TV guide asks the server for, given the viewer's guide settings.

/**
 * @param {Object} options
 * @param {string} options.userId
 * @param {number} options.startIndex
 * @param {number} options.limit
 * @param {string[]} [options.categories] - chosen guide categories; none means everything.
 * @param {boolean} options.favoritesAtTop
 * @param {boolean} options.byDatePlayed - most recently watched first, instead of the server's order.
 * @returns {Object} the query for apiClient.getLiveTvChannels.
 */
export function getGuideChannelQuery({ userId, startIndex, limit, categories, favoritesAtTop, byDatePlayed }) {
    const query = {
        StartIndex: startIndex,
        EnableFavoriteSorting: favoritesAtTop,
        UserId: userId,
        Limit: limit,
        AddCurrentProgram: false,
        EnableUserData: false,
        EnableImageTypes: 'Primary',
        SortBy: byDatePlayed ? 'DatePlayed' : null,
        SortOrder: byDatePlayed ? 'Descending' : null
    };

    const chosen = categories || [];
    const shows = category => !chosen.length || chosen.indexOf(category) !== -1;
    const flags = {
        IsMovie: shows('movies'),
        IsSports: shows('sports'),
        IsKids: shows('kids'),
        IsNews: shows('news'),
        IsSeries: shows('series')
    };

    // With movies, sports, news and kids all wanted, no category filter applies.
    const unfiltered = flags.IsMovie && flags.IsSports && flags.IsNews && flags.IsKids;
    for (const [name, wanted] of Object.entries(flags)) {
        if (unfiltered) {
            query[name] = null;
        } else if (wanted) {
            query[name] = true;
        }
    }

    return query;
}
