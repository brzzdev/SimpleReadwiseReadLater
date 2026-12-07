import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { ReaderApi, type ReaderError } from "./reader-api.ts";
import { SettingsStore } from "./settings-store.ts";

const messageFor = <R>(check: Effect.Effect<void, ReaderError, R>) =>
  check.pipe(
    Effect.as("Token works"),
    Effect.catchTags({
      RateLimited: ({ retryAfterSeconds }) =>
        Effect.succeed(
          Option.match(retryAfterSeconds, {
            onNone: () => "Too many requests, try again shortly",
            onSome: (seconds) => `Too many requests, try again in ${seconds} s`,
          }),
        ),
      ServerError: ({ status }) => Effect.succeed(`Readwise error (${status})`),
      Unauthorised: () => Effect.succeed("Readwise rejected this token"),
      Unreachable: () => Effect.succeed("Couldn't reach Readwise"),
    }),
  );

export const checkEnteredToken = (input: string) =>
  Effect.gen(function* () {
    const token = input.trim();
    const api = yield* ReaderApi;
    const store = yield* SettingsStore;
    return yield* messageFor(api.checkToken(token).pipe(Effect.andThen(store.write(token))));
  });

export const checkStoredToken = (token: string) =>
  ReaderApi.use((api) => messageFor(api.checkToken(token)));
