/** エディターで編集する範囲。`block` の行番号は 1 始まりで、`end` の行を含む（ADR-0030）。 */
export type EditScope = { kind: 'none' } | { kind: 'document' } | { kind: 'block'; start: number; end: number };

export type BlockScope = Extract<EditScope, { kind: 'block' }>;
