import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { type ReaderApi, ReaderApiLive } from "./reader-api.ts";
import { storedTokenCheckRequested } from "./settings-page.ts";
import { openAfterSavingKey, SettingsStore, SettingsStoreLive } from "./settings-store.ts";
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
const openAfterSavingError = element("open-after-saving-error", HTMLParagraphElement);
const result = element("check-result", HTMLParagraphElement);
const tokenSet = element("token-set", HTMLParagraphElement);

const services = Layer.mergeAll(ReaderApiLive, SettingsStoreLive);

const store = Effect.runSync(SettingsStore.pipe(Effect.provide(SettingsStoreLive)));

let storedOpenAfterSaving: boolean | undefined;

const showOpenAfterSaving = (enabled: boolean) => {
  if (storedOpenAfterSaving === undefined) {
    openAfterSaving.disabled = false;
  }
  storedOpenAfterSaving = enabled;
  openAfterSaving.checked = enabled;
  openAfterSavingError.textContent = "";
};

browser.storage.sync.onChanged.addListener((changes) => {
  const change = changes[openAfterSavingKey];
  if (change !== undefined) {
    showOpenAfterSaving(change.newValue === true);
  }
});

const loadOpenAfterSaving = async () => {
  try {
    const enabled = await Effect.runPromise(store.readOpenAfterSaving);
    if (storedOpenAfterSaving === undefined) {
      showOpenAfterSaving(enabled);
    }
  } catch {
    if (storedOpenAfterSaving === undefined) {
      openAfterSavingError.textContent =
        "Couldn't load this setting. Reload Settings to try again.";
    }
  }
};

const saveOpenAfterSaving = async () => {
  const enabled = openAfterSaving.checked;
  openAfterSaving.disabled = true;
  openAfterSavingError.textContent = "";
  try {
    await Effect.runPromise(store.writeOpenAfterSaving(enabled));
  } catch {
    openAfterSaving.checked = storedOpenAfterSaving ?? false;
    openAfterSavingError.textContent = "Couldn't save this setting. Try again.";
  } finally {
    openAfterSaving.disabled = false;
  }
};

openAfterSaving.addEventListener("change", () => void saveOpenAfterSaving());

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
void loadOpenAfterSaving();

browser.runtime.onMessage.addListener((message: unknown) => {
  if (message === storedTokenCheckRequested) {
    void checkStored();
  }
});
