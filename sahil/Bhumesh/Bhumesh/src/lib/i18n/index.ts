/**
 * Tiny runtime dictionary lookup.
 *
 * Deliberately not a translation library: three fixed dictionaries, one flat
 * key space, and English as the fallback. The UI must ask for a key, never
 * build a sentence at runtime.
 */

import { doi } from "./doi";
import { en } from "./en";
import { hi } from "./hi";

export type Lang = "en" | "hi" | "doi";

export const DEFAULT_LANG: Lang = "hi";

export const LANGS: { id: Lang; label: string; native: string }[] = [
  { id: "en", label: "English", native: "English" },
  { id: "hi", label: "Hindi", native: "हिन्दी" },
  { id: "doi", label: "Dogri", native: "डोगरी" },
];

const DICTS: Record<Lang, Record<string, string>> = { en, hi, doi };
const EN: Record<string, string> = en;

export function isLang(value: unknown): value is Lang {
  return value === "en" || value === "hi" || value === "doi";
}

export function t(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  // The signature already narrows this, but localStorage and URLs are runtime
  // input; an unknown tag must degrade to the default, not throw.
  const resolved: Lang = isLang(lang) ? lang : DEFAULT_LANG;
  const dict = DICTS[resolved];

  let template = dict[key];
  if (template === undefined) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[i18n] missing key "${key}" for "${resolved}"`);
    }
    template = EN[key];
  }
  if (template === undefined) return key;

  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

/**
 * Dogri has no dependable TTS voice, so it is spoken with the Hindi voice.
 * The UI must say that; this function must never pretend otherwise.
 */
export function speechLang(lang: Lang): "en-IN" | "hi-IN" {
  return isLang(lang) && lang === "en" ? "en-IN" : "hi-IN";
}
