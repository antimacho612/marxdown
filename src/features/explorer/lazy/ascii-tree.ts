import type { DirTree, TreeNode } from '@/platform';

const BRANCH = { last: '└── ', middle: '├── ' };

/** 空白だけ `repeat` を使うのは `unicorn/prefer-string-repeat` による。 */
const INDENT = { last: ' '.repeat(4), middle: '│   ' };

/** 利用者の環境を文書に含めないよう、絶対パスは出さない。 */
export function toAsciiTree(tree: DirTree): string {
  return [label(tree.name, true), ...lines(tree.nodes, '')].join('\n');
}

function lines(nodes: TreeNode[], prefix: string): string[] {
  return nodes.flatMap((node, index) => {
    const last = index === nodes.length - 1;
    const head = prefix + (last ? BRANCH.last : BRANCH.middle) + label(node.name, node.dir);
    if (node.children.length === 0) return [head];
    return [head, ...lines(node.children, prefix + (last ? INDENT.last : INDENT.middle))];
  });
}

function label(name: string, dir: boolean): string {
  if (!dir || name.endsWith('/') || name.endsWith('\\')) return name;
  return `${name}/`;
}
