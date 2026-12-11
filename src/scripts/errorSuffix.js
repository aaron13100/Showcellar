// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.

const MAX_REASON_LENGTH = 300;

/** The reason a parsed body states: a bare string, or ProblemDetails. */
function reasonFromParsed(parsed) {
    // ASP.NET's Unauthorized("msg") and friends answer with a bare JSON
    // string; it is the server's stated reason, like plain text.
    if (typeof parsed === 'string' && parsed) {
        return ` (${parsed.slice(0, MAX_REASON_LENGTH)})`;
    }

    const code = parsed && parsed.title;
    const detail = parsed && parsed.detail;
    return code || detail ? ` (${[code, detail].filter(Boolean).join(': ')})` : '';
}

/** The reason in a body's text, or '' for an empty body or a page of markup. */
function reasonFromText(bodyText) {
    try {
        return reasonFromParsed(JSON.parse(bodyText));
    } catch {
        const text = String(bodyText || '');
        return text && !text.trim().startsWith('<') ? ` (${text.slice(0, MAX_REASON_LENGTH)})` : '';
    }
}

/**
 * Extracts the real reason from a failed request, for display after translated
 * text. The server's own words come first (ProblemDetails, a JSON string or
 * plain text), then the HTTP status, then the network error's message.
 *
 * An HTML body (a proxy or a restarting server's placeholder page) is markup,
 * not a reason, so the status is reported instead.
 *
 * @param {Error|Response|null} err - The rejection from the api client, the SDK
 * (an AxiosError) or fetch.
 * @returns {Promise<string>} The parenthesized reason, or '' when nothing
 * usable is present. Never rejects.
 */
export function errorSuffix(err) {
    const response = err && err.response;
    const statusCode = (err && err.status) || (response && response.status);
    const status = statusCode ? ` (HTTP ${statusCode})` : '';

    return Promise.resolve()
        .then(function () {
            if (err && typeof err.text === 'function') {
                return err.text().then(bodyText => reasonFromText(bodyText) || status);
            }

            // The SDK has already read the body, into err.response.data.
            if (response) {
                const body = response.data;
                const reason = typeof body === 'string' ? reasonFromText(body) : reasonFromParsed(body);
                if (reason) {
                    return reason;
                }
            }

            return status || (err && err.message ? ` (${err.message})` : '');
        })
        .catch(function (readError) {
            // A body that was already consumed cannot be read again.
            console.warn('[errorSuffix] could not read the error body', readError);
            return status;
        });
}
