export interface WindowDoc {
  id: string;
  name: string;
  html: string;
  lines?: string[];
  chars: number;
  minutes: number;
}

export interface TreeItem {
  path: string;
  name: string;
  depth: number;
  folder: boolean;
}

export type WindowMode = 'preview' | 'edit' | 'split';
