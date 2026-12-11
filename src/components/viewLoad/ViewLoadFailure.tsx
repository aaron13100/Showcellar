// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import React, { useEffect, useRef, type FC } from 'react';

import Page from 'components/Page';
import { showViewLoadError } from 'components/viewLoad/viewLoad';

interface ViewLoadFailureProps {
    /** The rejection from the request the page was waiting for. */
    error: unknown
    /** Requests the page's data again. */
    retry: () => unknown
    /** Page classes, so the failure sits where the page's content would. */
    className?: string
}

/** Stands in for a page whose data could not be loaded: the server's reason and a Retry button. */
const ViewLoadFailure: FC<ViewLoadFailureProps> = ({ error, retry, className = 'mainAnimatedPage type-interior' }) => {
    const content = useRef<HTMLDivElement>(null);
    const latestRetry = useRef(retry);
    latestRetry.current = retry;

    useEffect(() => {
        if (content.current) {
            void showViewLoadError(content.current, error, () => latestRetry.current());
        }
    }, [ error ]);

    return (
        <Page id='viewLoadFailurePage' className={className}>
            <div ref={content} className='content-primary' />
        </Page>
    );
};

export default ViewLoadFailure;
