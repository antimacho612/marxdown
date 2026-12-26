/**
 * NOTE: `localize()` を呼ぶモジュールより先に評価する必要があり、動的 import では順序を保証できない。
 * 日本語でなければ直後に取り消す（ADR-0026）。
 */
import 'monaco-editor/nls/lang/ja.js';

import { getLocale } from '@/i18n';

if (getLocale() !== 'ja') {
  Reflect.deleteProperty(globalThis, '_VSCODE_NLS_MESSAGES');
  Reflect.deleteProperty(globalThis, '_VSCODE_NLS_LANGUAGE');
}
