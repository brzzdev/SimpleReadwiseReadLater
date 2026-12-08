import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export class RateLimited extends Data.TaggedError("RateLimited")<{
  readonly retryAfterSeconds: Option.Option<number>;
}> {}
export class ServerError extends Data.TaggedError("ServerError")<{ readonly status: number }> {}
export class Unauthorised extends Data.TaggedError("Unauthorised") {}
export class Unreachable extends Data.TaggedError("Unreachable") {}
export class UrlRejected extends Data.TaggedError("UrlRejected") {}

export type ReaderError = RateLimited | ServerError | Unauthorised | Unreachable;

export const Fetch = Context.Reference<typeof globalThis.fetch>("Fetch", {
  defaultValue: () => globalThis.fetch.bind(globalThis),
});

export class ReaderApi extends Context.Service<
  ReaderApi,
  {
    readonly checkToken: (token: string) => Effect.Effect<void, ReaderError>;
    readonly save: (
      url: string,
      token: string,
    ) => Effect.Effect<Option.Option<string>, ReaderError | UrlRejected>;
  }
>()("ReaderApi") {}

const authUrl = "https://readwise.io/api/v2/auth/";
const responseTimeout = "15 seconds";
const savedUsing = "Simple Read Later";
const saveUrl = "https://readwise.io/api/v3/save/";

const decodeSavedDocument = Schema.decodeUnknownOption(Schema.Struct({ url: Schema.String }));

const isHttpsUrl = (url: string) => URL.parse(url)?.protocol === "https:";

const parseRetryAfter = (header: string | null): Option.Option<number> =>
  header !== null && /^\d+$/.test(header.trim()) ? Option.some(Number(header)) : Option.none();

const failureOf = (response: Response): Effect.Effect<never, ReaderError> => {
  switch (response.status) {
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

const readerUrlOf = (response: Response): Effect.Effect<Option.Option<string>> =>
  Effect.tryPromise((): Promise<unknown> => response.json()).pipe(
    Effect.timeout(responseTimeout),
    Effect.map((body) =>
      decodeSavedDocument(body).pipe(
        Option.map(({ url }) => url),
        Option.filter(isHttpsUrl),
      ),
    ),
    Effect.orElseSucceed(() => Option.none()),
  );

const fromSaveResponse = (
  response: Response,
): Effect.Effect<Option.Option<string>, ReaderError | UrlRejected> => {
  switch (response.status) {
    case 200:
    case 201:
      return readerUrlOf(response);
    case 400:
      return Effect.fail(new UrlRejected());
    default:
      return failureOf(response);
  }
};

export const ReaderApiLive = Layer.effect(
  ReaderApi,
  Effect.gen(function* () {
    const fetch = yield* Fetch;
    const send = (url: string, init: RequestInit) =>
      Effect.tryPromise({
        catch: () => new Unreachable(),
        try: (signal) => fetch(url, { ...init, credentials: "omit", signal }),
      }).pipe(
        Effect.timeoutOrElse({
          duration: responseTimeout,
          orElse: () => Effect.fail(new Unreachable()),
        }),
      );
    return {
      checkToken: (token) =>
        send(authUrl, { headers: { Authorization: `Token ${token}` } }).pipe(
          Effect.flatMap((response) =>
            response.status === 204 ? Effect.void : failureOf(response),
          ),
        ),
      save: (url, token) =>
        send(saveUrl, {
          body: JSON.stringify({ location: "later", saved_using: savedUsing, url }),
          headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
          method: "POST",
        }).pipe(Effect.flatMap(fromSaveResponse)),
    };
  }),
);
