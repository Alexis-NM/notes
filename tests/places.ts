// Where the app tried is served, apart from the one being worked on.

/** The app itself, over HTTP. */
export const APP_PORT = 3210;
/** In front of it, HTTPS: Safari keeps the cookie of a session only there. */
export const HTTPS_PORT = 3211;
export const HTTPS = `https://localhost:${HTTPS_PORT}`;

/** The session opened once for all the tests (login.setup.ts). */
export const SESSION_FILE = "test-results/session.json";
