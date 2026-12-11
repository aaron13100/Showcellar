// SlopTank modification notice: added or changed by SlopTank on 2026-12-11.
import { describe, expect, it } from 'vitest';
import { errorSuffix } from './errorSuffix';

/**
 * Regression coverage for the misleading delete-failure message (c47): the
 * old handler discarded the rejection entirely and asserted a permissions
 * cause the server never stated, sending the owner to check folder write
 * access for a permalink fence. The surfaced text must carry the real
 * refusal (the ProblemDetails title is the fence code) and the shipped
 * strings must never claim a write-access cause. The suffix extractor is
 * pure, so these tests drive it directly with the rejection shapes the api
 * client actually produces; no internal module is mocked.
 */
describe('errorSuffix', () => {
    it('surfaces the fence code and detail from a ProblemDetails body', async () => {
        const err = {
            status: 409,
            text: () => Promise.resolve(JSON.stringify({
                title: 'content-mismatch',
                detail: "Current content for '/media/F1.mp4' does not match capsule '49643eb3'."
            }))
        };

        const suffix = await errorSuffix(err);

        expect(suffix).toContain('content-mismatch');
        expect(suffix).toContain("Current content for '/media/F1.mp4'");
        expect(suffix).not.toContain('write access');
    });

    it('surfaces a bare JSON string body, the shape ASP.NET gives Unauthorized("...")', async () => {
        // Observed live 2026-10-02 (c187): DELETE /Items/{id} by a user who lacks
        // delete permission answered 401 with the body "Unauthorized access"
        // (a JSON string). The extractor parsed it, found no title/detail, and
        // dropped the server's stated reason for a bare "(HTTP 401)".
        const suffix = await errorSuffix({
            status: 401,
            text: () => Promise.resolve('"Unauthorized access"')
        });

        expect(suffix).toBe(' (Unauthorized access)');
    });

    it('falls back to the HTTP status when the body carries nothing usable', async () => {
        const suffix = await errorSuffix({ status: 500, text: () => Promise.resolve('') });

        expect(suffix).toBe(' (HTTP 500)');
    });

    it('uses an error message when no response surface exists', async () => {
        const suffix = await errorSuffix(new Error('network down'));

        expect(suffix).toBe(' (network down)');
    });

    it('reports the status, not the markup, when the body is an HTML page', async () => {
        const suffix = await errorSuffix({
            status: 503,
            text: () => Promise.resolve('\n<!DOCTYPE html><html><body>Server is starting</body></html>')
        });

        expect(suffix).toBe(' (HTTP 503)');
    });

    it('reports the status when the body cannot be read again', async () => {
        const suffix = await errorSuffix({ status: 502, text: () => Promise.reject(new TypeError('body already used')) });

        expect(suffix).toBe(' (HTTP 502)');
    });

    // The generated SDK rejects with an AxiosError: the body is already read, on err.response.data.
    it('surfaces the server reason from an SDK request error', async () => {
        const problem = Object.assign(new Error('Request failed with status code 409'), {
            status: 409,
            response: { status: 409, data: { title: 'content-mismatch', detail: 'Not the same file.' } }
        });
        const text = Object.assign(new Error('Request failed with status code 401'), {
            response: { status: 401, data: 'Unauthorized access' }
        });

        expect(await errorSuffix(problem)).toBe(' (content-mismatch: Not the same file.)');
        expect(await errorSuffix(text)).toBe(' (Unauthorized access)');
    });

    it('reports the status of an SDK request error whose body is a page or empty', async () => {
        const page = Object.assign(new Error('Request failed with status code 503'), {
            status: 503,
            response: { status: 503, data: '<html>starting</html>' }
        });

        expect(await errorSuffix(page)).toBe(' (HTTP 503)');
        expect(await errorSuffix(Object.assign(new Error('x'), { response: { status: 500, data: '' } }))).toBe(' (HTTP 500)');
    });

    it('degrades to empty for an empty rejection', async () => {
        expect(await errorSuffix(null)).toBe('');
    });
});
