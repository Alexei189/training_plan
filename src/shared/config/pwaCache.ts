export const dayPlanCacheName = "day-plan";

export const dayPlanCacheHeaderName = "X-Day-Plan-Cache";

export const dayPlanCacheHeaderValue = "today";

export const dayPlanCachePath = "/api/dayPlan";

export const dayPlanCacheMaxEntries = 1;

export const dayPlanCacheMaxAgeSeconds = 14 * 24 * 60 * 60;

export const dayPlanNetworkTimeoutSeconds = 3;

type DayPlanCacheRoute = {
  url: URL;
  request: Request;
};

/**
 * Workbox вставляет исходник этой функции в service worker как есть,
 * поэтому путь и заголовок записаны литералами, теми же, что константы модуля.
 */
export function matchDayPlanCache(input: Request | DayPlanCacheRoute): boolean {
  const request = input instanceof Request ? input : input.request;
  const pathname =
    input instanceof Request
      ? new URL(request.url).pathname
      : input.url.pathname;

  return (
    request.method === "GET" &&
    pathname === "/api/dayPlan" &&
    request.headers.get("X-Day-Plan-Cache") === "today"
  );
}

export function dayPlanCacheKeyWillBeUsed(): Promise<string> {
  return Promise.resolve("/api/dayPlan");
}

type StoredDayPlan = {
  response: Response;
  storedAt: number;
};

export function createDayPlanCache(now: () => number = Date.now) {
  let stored: StoredDayPlan | null = null;

  return {
    put(request: Request, response: Response): boolean {
      if (!matchDayPlanCache(request) || !response.ok) {
        return false;
      }

      stored = {
        response: response.clone(),
        storedAt: now(),
      };

      return true;
    },
    match(request: Request): Response | undefined {
      if (!matchDayPlanCache(request) || !stored) {
        return undefined;
      }

      const ageSeconds = (now() - stored.storedAt) / 1000;

      if (ageSeconds > dayPlanCacheMaxAgeSeconds) {
        stored = null;
        return undefined;
      }

      return stored.response.clone();
    },
    responses(): Response[] {
      return stored ? [stored.response] : [];
    },
  };
}

export const dayPlanRuntimeCaching = {
  urlPattern: matchDayPlanCache,
  handler: "NetworkFirst" as const,
  method: "GET" as const,
  options: {
    cacheName: dayPlanCacheName,
    networkTimeoutSeconds: dayPlanNetworkTimeoutSeconds,
    expiration: {
      maxEntries: dayPlanCacheMaxEntries,
      maxAgeSeconds: dayPlanCacheMaxAgeSeconds,
    },
    cacheableResponse: {
      statuses: [200],
    },
    plugins: [
      {
        cacheKeyWillBeUsed: dayPlanCacheKeyWillBeUsed,
      },
    ],
  },
};
