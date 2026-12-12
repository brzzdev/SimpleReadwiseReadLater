import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";
import { Fetch, ReaderApiLive } from "./reader-api.ts";
import { SettingsStore } from "./settings-store.ts";
import { checkEnteredToken, checkStoredToken } from "./token-check.ts";

const previousToken = "previous-token";

const harness = (respond: () => Promise<Response>, stored = Option.some(previousToken)) => {
  const requests: Array<{
    readonly init: RequestInit | undefined;
    readonly input: unknown;
  }> = [];
  const store = { token: stored };
  const fetch: typeof globalThis.fetch = (input, init) => {
    requests.push({ init, input });
    return respond();
  };
  const layer = Layer.mergeAll(
    ReaderApiLive.pipe(Layer.provide(Layer.succeed(Fetch, fetch))),
    Layer.succeed(SettingsStore, {
      read: Effect.sync(() => store.token),
      readOpenAfterSaving: Effect.succeed(false),
      write: (token) =>
        Effect.sync(() => {
          store.token = Option.some(token);
        }),
      writeOpenAfterSaving: () => Effect.die("a token check never changes the setting"),
    }),
  );
  return { layer, requests, store };
};

const respondWith =
  (status: number, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(new Response(null, { headers, status }));

it.effect.each([
  { answer: "a 401", message: "Readwise rejected this token", respond: respondWith(401) },
  {
    answer: "a 429 with Retry-After in seconds",
    message: "Too many requests, try again in 30 s",
    respond: respondWith(429, { "Retry-After": "30" }),
  },
  {
    answer: "a 429 without Retry-After",
    message: "Too many requests, try again shortly",
    respond: respondWith(429),
  },
  {
    answer: "a 429 with Retry-After as a date",
    message: "Too many requests, try again shortly",
    respond: respondWith(429, { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" }),
  },
  { answer: "a 200", message: "Readwise error (200)", respond: respondWith(200) },
  { answer: "a 503", message: "Readwise error (503)", respond: respondWith(503) },
  {
    answer: "a network failure",
    message: "Couldn't reach Readwise",
    respond: () => Promise.reject(new TypeError("Failed to fetch")),
  },
])("a check answered by $answer shows $message and stores nothing", ({ message, respond }) => {
  const { layer, store } = harness(respond);
  return Effect.gen(function* () {
    expect(yield* checkEnteredToken("new-token")).toBe(message);
    expect(store.token).toEqual(Option.some(previousToken));
  }).pipe(Effect.provide(layer));
});

it.effect("a 204 stores the trimmed token and sends it without cookies", () => {
  const { layer, requests, store } = harness(respondWith(204));
  return Effect.gen(function* () {
    expect(yield* checkEnteredToken("  new-token \n")).toBe("Token works");
    expect(store.token).toEqual(Option.some("new-token"));
    expect(requests).toEqual([
      {
        init: expect.objectContaining({
          credentials: "omit",
          headers: { Authorization: "Token new-token" },
        }),
        input: "https://readwise.io/api/v2/auth/",
      },
    ]);
  }).pipe(Effect.provide(layer));
});

it.effect("a check with no response after 15 seconds is unreachable and stores nothing", () => {
  const { layer, store } = harness(() => new Promise(() => {}));
  return Effect.gen(function* () {
    const check = yield* Effect.forkChild(checkEnteredToken("new-token"));
    yield* TestClock.adjust("14 seconds");
    expect(check.pollUnsafe()).toBeUndefined();
    yield* TestClock.adjust("1 second");
    expect(yield* Fiber.join(check)).toBe("Couldn't reach Readwise");
    expect(store.token).toEqual(Option.some(previousToken));
  }).pipe(Effect.provide(layer));
});

it.effect("a stored token that Readwise now rejects is reported as rejected", () => {
  const { layer, requests } = harness(respondWith(401));
  return Effect.gen(function* () {
    expect(yield* checkStoredToken(previousToken)).toBe("Readwise rejected this token");
    expect(requests[0]?.init?.headers).toEqual({ Authorization: `Token ${previousToken}` });
  }).pipe(Effect.provide(layer));
});
