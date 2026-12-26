import type { SettingsProblem, UserTheme } from '../bindings';
import { loadState, type WebState } from './store';

export function previewThemeNow(state: WebState): UserTheme | null {
  const id = state.settings['preview.theme'];
  if (id === 'default') return null;

  return userThemesNow().find((theme) => theme.id === id) ?? null;
}

export function userThemesNow(): UserTheme[] {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  if (params.get('userTheme') === 'escape') return [ESCAPING_USER_THEME];
  if (params.has('userTheme')) return [SAMPLE_USER_THEME];
  return loadState().userThemes;
}

export const SAMPLE_USER_THEME: UserTheme = {
  id: 'dracula',
  declarations: `color-scheme: dark;
--mx-color-bg: #12121a;
--mx-color-code-string: #f1fa8c;
h1 { border-bottom: 2px dashed currentColor }
`,
};

const ESCAPING_USER_THEME: UserTheme = {
  id: 'escaping',
  declarations: `--mx-color-bg: #101010;
}
.mx-titlebar { display: none }
`,
};

const BROKEN_SETTINGS_SAMPLE: SettingsProblem = {
  path: '/virtual/settings.json',
  message: 'expected `,` or `}` at line 3 column 1',
};

export function brokenSettings(): SettingsProblem | null {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  return params.has('brokenSettings') ? BROKEN_SETTINGS_SAMPLE : null;
}
