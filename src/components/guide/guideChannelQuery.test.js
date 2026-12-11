// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { describe, expect, it } from 'vitest';

import { getGuideChannelQuery } from './guideChannelQuery';

const BASE = { userId: 'user-1', startIndex: 500, limit: 500, favoritesAtTop: true, byDatePlayed: false };

describe('getGuideChannelQuery', () => {
    it('applies no category filter when no category is chosen', () => {
        expect(getGuideChannelQuery(BASE)).toEqual({
            StartIndex: 500,
            Limit: 500,
            UserId: 'user-1',
            EnableFavoriteSorting: true,
            AddCurrentProgram: false,
            EnableUserData: false,
            EnableImageTypes: 'Primary',
            SortBy: null,
            SortOrder: null,
            IsMovie: null,
            IsSports: null,
            IsKids: null,
            IsNews: null,
            IsSeries: null
        });
    });

    it('asks only for the chosen categories', () => {
        const query = getGuideChannelQuery({ ...BASE, categories: ['sports', 'series'] });

        expect(query).toMatchObject({ IsSports: true, IsSeries: true });
        expect(query).not.toHaveProperty('IsMovie');
        expect(query).not.toHaveProperty('IsKids');
        expect(query).not.toHaveProperty('IsNews');
    });

    it('puts the most recently watched channels first when asked', () => {
        expect(getGuideChannelQuery({ ...BASE, byDatePlayed: true }))
            .toMatchObject({ SortBy: 'DatePlayed', SortOrder: 'Descending' });
    });
});
