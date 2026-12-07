import base from "../manifest/base.json" with { type: "json" };
import chrome from "../manifest/chrome.json" with { type: "json" };
import firefox from "../manifest/firefox.json" with { type: "json" };

type Json = boolean | null | number | string | Json[] | JsonObject;
type JsonObject = { [key: string]: Json };

export const browsers = ["chrome", "firefox"] as const;
export type Browser = (typeof browsers)[number];

const overlays: Record<Browser, JsonObject> = { chrome, firefox };

const isJsonObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const deepMerge = (base: JsonObject, overlay: JsonObject): JsonObject => {
  const merged = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    const existing = merged[key];
    merged[key] =
      isJsonObject(existing) && isJsonObject(value) ? deepMerge(existing, value) : value;
  }
  return merged;
};

export const manifestFor = (browser: Browser, version: string): JsonObject =>
  deepMerge(deepMerge(base, overlays[browser]), { version });
