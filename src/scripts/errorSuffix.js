// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.

/**
 * Extracts the real reason from a failed request, for display after translated
 * text. The server's own words come first (ProblemDetails, a JSON string or
 * plain text), then the HTTP status, then the network error's message.
 *
 * An HTML body (a proxy or a restarting server's placeholder page) is markup,
 * not a reason, so the status is reported instead.
 *
 * @param {Error|Response|null} err - The rejection from the api client or fetch.
 * @returns {Promise<string>} The parenthesized reason, or '' when nothing
 * usable is present. Never rejects.
 */
export function errorSuffix(err) {
    const status = err && err.status ? ` (HTTP ${err.status})` : '';

    return Promise.resolve()
        .then(function () {
            if (err && typeof err.text === 'function') {
                return err.text().then(function (bodyText) {
                    try {
                        const parsed = JSON.parse(bodyText);
                        // ASP.NET's Unauthorized("msg") and friends answer with a
                        // bare JSON string; it is the server's stated reason, so
                        // treat it exactly like the plain-text branch below.
                        if (typeof parsed === 'string' && parsed) {
                            return ` (${parsed.slice(0, 300)})`;
                        }

                        const code = parsed && parsed.title;
                        const detail = parsed && parsed.detail;
                        if (code || detail) {
                            return ` (${[code, detail].filter(Boolean).join(': ')})`;
                        }
                    } catch {
                        if (bodyText && !String(bodyText).trim().startsWith('<')) {
                            return ` (${String(bodyText).slice(0, 300)})`;
                        }
                    }

                    return status;
                });
            }

            return status || (err && err.message ? ` (${err.message})` : '');
        })
        .catch(function (readError) {
            // A body that was already consumed cannot be read again.
            console.warn('[errorSuffix] could not read the error body', readError);
            return status;
        });
}
