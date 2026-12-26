export type Locale = 'ja' | 'en';

export type LanguageSetting = 'auto' | Locale;

let current: Locale = 'ja';

export function resolveLocale(setting: LanguageSetting, languages: readonly string[]): Locale {
  if (setting !== 'auto') return setting;
  return /^ja\b/i.test(languages[0] ?? '') ? 'ja' : 'en';
}

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  current = locale;
}
