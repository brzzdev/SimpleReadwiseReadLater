import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

export class RateLimited extends Data.TaggedError("RateLimited")<{
  readonly retryAfterSeconds: Option.Option<number>;
}> {}
export class ServerError extends Data.TaggedError("ServerError")<{ readonly status: number }> {}
export class Unauthorised extends Data.TaggedError("Unauthorised") {}
export class Unreachable extends Data.TaggedError("Unreachable") {}

export type ReaderError = RateLimited | ServerError | Unauthorised | Unreachable;

export const Fetch = Context.Reference<typeof globalThis.fetch>("Fetch", {
  defaultValue: () => globalThis.fetch.bind(globalThis),
});

export class ReaderApi extends Context.Service<
  ReaderApi,
  { readonly checkToken: (token: string) => Effect.Effect<void, ReaderError> }
>()("ReaderApi") {}

const authUrl = "https://readwise.io/api/v2/auth/";
const responseTimeout = "15 seconds";

const parseRetryAfter = (header: string | null): Option.Option<number> =>
  header !== null && /^\d+$/.test(header.trim()) ? Option.some(Number(header)) : Option.none();

const outcomeOf = (response: Response): Effect.Effect<void, ReaderError> => {
  switch (response.status) {
    case 204:
      return Effect.void;
    case 401:
      return Effect.fail(new Unauthorised());
    case 429:
      return Effect.fail(
        new RateLimited({
          retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
        }),
      );
    default:
      return Effect.fail(new ServerError({ status: response.status }));
  }
};

export const ReaderApiLive = Layer.effect(
  ReaderApi,
  Effect.gen(function* () {
    const fetch = yield* Fetch;
    return {
      checkToken: (token) =>
        Effect.tryPromise({
          catch: () => new Unreachable(),
          try: (signal) =>
            fetch(authUrl, {
              credentials: "omit",
              headers: { Authorization: `Token ${token}` },
              signal,
            }),
        }).pipe(
          Effect.timeoutOrElse({
            duration: responseTimeout,
            orElse: () => Effect.fail(new Unreachable()),
          }),
          Effect.flatMap(outcomeOf),
        ),
    };
  }),
);
