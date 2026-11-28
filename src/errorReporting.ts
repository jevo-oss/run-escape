import {
    captureException,
    dedupeIntegration,
    eventFiltersIntegration,
    globalHandlersIntegration,
    init,
} from "@sentry/browser";

const dsn = import.meta.env.VITE_SENTRY_DSN;
// The installed apps also run the website's build, but only allow their configured services.
const enabled =
    import.meta.env.PROD &&
    dsn &&
    location.origin !== "https://run-escape.invalid" &&
    location.origin !== "https://appassets.androidplatform.net";

if (enabled) {
    init({
        dsn,
        release: __BUILD_ID__,
        defaultIntegrations: [
            globalHandlersIntegration(),
            eventFiltersIntegration(),
            dedupeIntegration(),
        ],
        sendClientReports: false,
    });
}

export function reportStartupError(error: unknown, phase: "loadViewer" | "createGameClient") {
    if (enabled) {
        captureException(error, { tags: { startup: phase } });
    }
}
