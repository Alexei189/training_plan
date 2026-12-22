import {
  createDayPlanCache,
  dayPlanCacheHeaderName,
  dayPlanCacheHeaderValue,
  dayPlanCacheMaxAgeSeconds,
  dayPlanCacheMaxEntries,
  dayPlanCacheName,
  dayPlanCachePath,
  dayPlanNetworkTimeoutSeconds,
  dayPlanRuntimeCaching,
  matchDayPlanCache,
} from "./pwaCache";

function request(path: string, header?: string): Request {
  return new Request(`http://localhost${path}`, {
    headers: header ? { [dayPlanCacheHeaderName]: header } : undefined,
  });
}

function dayPlanUrl(date: string): string {
  return `${dayPlanCachePath}?date=${date}&athleteId=ivanov`;
}

describe("pwaCache", () => {
  it("принимает GET /api/dayPlan с заголовком X-Day-Plan-Cache: today", () => {
    const accepted = request(dayPlanUrl("2026-06-15"), dayPlanCacheHeaderValue);

    expect(matchDayPlanCache(accepted)).toBe(true);
    expect(
      matchDayPlanCache({
        url: new URL(accepted.url),
        request: accepted,
      }),
    ).toBe(true);
  });

  it("тот же путь без заголовка не принимает", () => {
    expect(matchDayPlanCache(request(dayPlanUrl("2026-06-15")))).toBe(false);
  });

  it("/api/session не принимает", () => {
    expect(
      matchDayPlanCache(request("/api/session", dayPlanCacheHeaderValue)),
    ).toBe(false);
  });

  it("после двух принятых ответов в кэше не больше одной записи, и это последний ответ", async () => {
    const cache = createDayPlanCache();
    const firstRequest = request(
      dayPlanUrl("2026-06-01"),
      dayPlanCacheHeaderValue,
    );
    const secondRequest = request(
      dayPlanUrl("2026-06-02"),
      dayPlanCacheHeaderValue,
    );

    expect(
      cache.put(
        firstRequest,
        new Response(JSON.stringify({ mark: "first" }), { status: 200 }),
      ),
    ).toBe(true);
    expect(
      cache.put(
        secondRequest,
        new Response(JSON.stringify({ mark: "last" }), { status: 200 }),
      ),
    ).toBe(true);

    expect(cache.responses().length).toBeLessThanOrEqual(
      dayPlanCacheMaxEntries,
    );
    expect(cache.responses()).toHaveLength(1);
    await expect(cache.match(firstRequest)?.json()).resolves.toEqual({
      mark: "last",
    });
    await expect(cache.match(secondRequest)?.json()).resolves.toEqual({
      mark: "last",
    });
  });

  it("отдаёт runtime-кэш собранного worker: сеть, затем одна запись на 14 суток", async () => {
    expect(dayPlanRuntimeCaching.handler).toBe("NetworkFirst");
    expect(dayPlanRuntimeCaching.options.cacheName).toBe(dayPlanCacheName);
    expect(dayPlanRuntimeCaching.options.networkTimeoutSeconds).toBe(
      dayPlanNetworkTimeoutSeconds,
    );
    expect(dayPlanRuntimeCaching.options.expiration).toEqual({
      maxEntries: dayPlanCacheMaxEntries,
      maxAgeSeconds: dayPlanCacheMaxAgeSeconds,
    });
    expect(dayPlanCacheMaxAgeSeconds).toBe(14 * 24 * 60 * 60);
    expect(dayPlanNetworkTimeoutSeconds).toBe(3);
    await expect(
      dayPlanRuntimeCaching.options.plugins[0].cacheKeyWillBeUsed(),
    ).resolves.toBe(dayPlanCachePath);
  });
});
