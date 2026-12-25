// SlopTank modification notice: added or changed by SlopTank on 2026-07-19, 2026-09-09, 2026-12-24, 2026-12-25.
import React, { useMemo } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

const BangRedirect = () => {
    const location = useLocation();

    // Mounted at `web/!/*` only, so the "!" is a whole segment of the address.
    const to = useMemo(() => ({
        pathname: location.pathname.replace(/\/!(\/|$)/, '/'),
        search: location.search,
        hash: location.hash
    }), [ location ]);

    console.warn('[BangRedirect] You are using a deprecated URL format. This will stop working in a future Showcellar update.');

    return (
        <Navigate
            replace
            to={to}
        />
    );
};

export default BangRedirect;
