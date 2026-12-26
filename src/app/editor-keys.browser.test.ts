import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';

import { documentStore, setDocumentText } from '@/features/document';
import { mountEditor } from '@/features/editor/lazy/editor';
import { initMode, setMode } from '@/features/mode';

import { installCommands } from './commands';

const TABLE = '| a | b |\n| --- | --- |\n| long | x |';

document.body.innerHTML = '<div id="mx-preview" class="mx-preview"></div><div id="mx-editor" class="mx-editor"></div>';
const host = document.querySelector<HTMLElement>('#mx-editor');
if (!host) throw new Error('受け皿が無い');

documentStore.meta = { path: 'C:/a.md', eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false };
installCommands();
initMode('preview');
const editor = mountEditor(host);
setDocumentText(TABLE);

it('Preview で押しても何も起きない', async () => {
  await userEvent.keyboard('{Shift>}{Alt>}F{/Alt}{/Shift}');
  expect(editor.getValue()).toBe(TABLE);
});

it('本文にフォーカスがあるときに押すと、表を整形する', async () => {
  await setMode('edit');
  editor.focus();
  editor.setPosition({ lineNumber: 1, column: 3 });
  await userEvent.keyboard('{Shift>}{Alt>}F{/Alt}{/Shift}');
  await expect.poll(() => editor.getValue()).toContain('| a    |');
});
