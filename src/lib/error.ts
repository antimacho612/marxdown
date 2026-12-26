/** NOTE: Rust の `CoreError` は `{ kind, message }` の形で届き、`Error` のインスタンスではない。 */
export function toMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e !== null && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

export function errorKind(e: unknown): string | null {
  if (typeof e === 'object' && e !== null && 'kind' in e) return String((e as { kind: unknown }).kind);
  return null;
}
