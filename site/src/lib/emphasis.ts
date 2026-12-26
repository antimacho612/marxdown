export interface Segment {
  text: string;
  em: boolean;
}

export function splitEmphasis(text: string): Segment[] {
  return text
    .split(/(\*[^*]+\*)/)
    .filter((part) => part !== '')
    .map((part) => (part.startsWith('*') ? { text: part.slice(1, -1), em: true } : { text: part, em: false }));
}
