import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { type ReaderApi, ReaderApiLive } from "./reader-api.ts";
import { storedTokenCheckRequested } from "./settings-page.ts";
import { SettingsStore, SettingsStoreLive } from "./settings-store.ts";
import { checkEnteredToken, checkStoredToken } from "./token-check.ts";

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) {
    throw new Error(`settings.html has no ${type.name} #${id}`);
  }
  return found;
};

const button = element("check-token", HTMLButtonElement);
const form = element("token-form", HTMLFormElement);
const input = element("token", HTMLInputElement);
const openAfterSaving = element("open-after-saving", HTMLInputElement);
const result = element("check-result", HTMLParagraphElement);
const tokenSet = element("token-set", HTMLParagraphElement);

const services = Layer.mergeAll(ReaderApiLive, SettingsStoreLive);

const store = Effect.runSync(SettingsStore.pipe(Effect.provide(SettingsStoreLive)));

void Effect.runPromise(store.readOpenAfterSaving).then((enabled) => {
  openAfterSaving.checked = enabled;
  openAfterSaving.disabled = false;
});

openAfterSaving.addEventListener("change", () => {
  void Effect.runPromise(store.writeOpenAfterSaving(openAfterSaving.checked));
});

const showCheck = async (check: Effect.Effect<string, never, ReaderApi | SettingsStore>) => {
  button.disabled = true;
  result.textContent = "Checking…";
  try {
    result.textContent = await Effect.runPromise(check.pipe(Effect.provide(services)));
  } finally {
    button.disabled = false;
  }
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void showCheck(checkEnteredToken(input.value));
});

const checkStored = () =>
  showCheck(
    store.read.pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeed(""),
          onSome: (token) => {
            tokenSet.hidden = false;
            return checkStoredToken(token);
          },
        }),
      ),
    ),
  );

void checkStored();

browser.runtime.onMessage.addListener((message: unknown) => {
  if (message === storedTokenCheckRequested) {
    void checkStored();
  }
});
