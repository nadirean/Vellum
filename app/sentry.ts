import * as Sentry from '@sentry/react-native';

const DSN =
  'https://4e52c738ac454ea92ce0bec6fb77726f@o4512594430197760.ingest.de.sentry.io/4512594647711827';

const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'set-cookie', 'x-api-key']);

export function initSentry(): void {
  if (!DSN) return;
  Sentry.init({
    dsn: DSN,
    environment: __DEV__ ? 'development' : 'production',
    tracesSampleRate: 0,
    sendDefaultPii: false,
    enableAutoSessionTracking: false,
    beforeBreadcrumb(crumb) {
      if (crumb.category === 'console' || crumb.category === 'log') return null;
      return crumb;
    },
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) {
          for (const key of Object.keys(event.request.headers)) {
            if (SENSITIVE_HEADERS.has(key.toLowerCase())) delete event.request.headers[key];
          }
        }
      }
      return event;
    },
  });
}

export const wrapApp = Sentry.wrap;
