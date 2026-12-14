// SlopTank modification notice: added or changed by SlopTank on 2026-12-11, 2026-12-13, 2026-12-14.

/**
 * Test support: the one stand-in the failed-request tests need is the server,
 * which does not exist under vitest. This is a real HTTP server that refuses
 * every request with 503 unless a test lists an answer for it, so the app
 * talks to it with its own ApiClient and SDK.
 */

import { createServer } from 'node:http';

import { ApiClient } from 'jellyfin-apiclient';

import { ServerConnections } from 'lib/jellyfin-apiclient';

export const SERVER_ID = 'failed-request-test-server';
/** What the server says when it refuses, as the app should show it. */
export const REASON = '(Library is locked)';

/**
 * @returns The running server: `connect()` forgets the listed answers and
 * signs a new ApiClient in to it, `answerWith(path, body)` lists an answer for
 * a GET, `refuseWith(path, status)` refuses any method with another status,
 * `hangUpOn(path)` drops the connection without answering (a network error),
 * and `close()` stops it.
 */
export async function startRefusingServer() {
    let answers = [];
    let refusals = [];
    let hangUps = [];

    const server = createServer((request, response) => {
        response.setHeader('Access-Control-Allow-Origin', request.headers.origin || '*');
        response.setHeader('Access-Control-Allow-Credentials', 'true');
        response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] || '*');
        response.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
        request.resume();

        if (request.method === 'OPTIONS') {
            response.writeHead(204).end();
            return;
        }

        const { pathname } = new URL(request.url, 'http://localhost');
        if (hangUps.some(path => path.test(pathname))) {
            request.socket.destroy();
            return;
        }

        const answer = request.method === 'GET' && answers.find(([path]) => path.test(pathname));
        const refusal = refusals.find(([path]) => path.test(pathname));
        if (refusal) {
            response.writeHead(refusal[1], { 'Content-Type': 'text/plain' }).end('Library is locked');
        } else if (answer) {
            response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer[1]));
        } else {
            response.writeHead(503, { 'Content-Type': 'text/plain' }).end('Library is locked');
        }
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;

    // Under jsdom the ApiClient's AbortSignal is jsdom's own, which Node's fetch
    // rejects before sending. The signal only serves timeouts, so it is left off.
    const nodeFetch = globalThis.fetch;
    globalThis.fetch = (input, init = {}) => nodeFetch(input, { ...init, signal: undefined });

    return {
        answerWith: (path, body) => answers.push([path, body]),
        refuseWith: (path, status) => refusals.push([path, status]),
        hangUpOn: path => hangUps.push(path),
        connect() {
            answers = [];
            refusals = [];
            hangUps = [];
            // A new client each time, so nothing it remembered carries over.
            const apiClient = new ApiClient(url, 'Test', '1', 'Test', 'test-device');
            apiClient.serverInfo({ Id: SERVER_ID, Name: 'Test server' });
            // The library's own bandwidth probe starts 6s after sign-in and
            // leaves its refusal unhandled; no screen asks for it.
            apiClient.enableAutomaticBitrateDetection = false;
            apiClient.setAuthenticationInfo('token', 'user-1');
            ServerConnections.addApiClient(apiClient);
            ServerConnections.setLocalApiClient(apiClient);
            return apiClient;
        },
        close() {
            globalThis.fetch = nodeFetch;
            server.closeAllConnections();
            server.close();
        }
    };
}
