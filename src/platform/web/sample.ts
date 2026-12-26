/* eslint-disable unicorn/no-incorrect-template-string-interpolation */
export const SAMPLE = `# Marxdown — dev:web

Tauri を起動せずに UI を反復するためのモック環境。ファイル I/O は
\`localStorage\` 上の仮想 FS に置き換わっている。

## 確認できること

- Markdown パイプライン
- プレビューのタイポグラフィとテーマ
- 段階的描画

## 確認できないこと

- 起動時間（WebView2 の初期化が無い）
- 単一インスタンスの argv 転送
- EOL / BOM の保持

\`\`\`ts
const platform: Platform = import.meta.env.DEV ? webPlatform : tauriPlatform
\`\`\`

> Platform 層があることで、この 2 つは同じ Domain 層から使える。

## GitHub 由来の拡張記法

> [!NOTE]
> GitHub Alerts は 5 種類ある。

> [!TIP]
> 色とアイコンの確認用。

> [!IMPORTANT]
> 重要。

> [!WARNING]
> 警告。

> [!CAUTION]
> 危険。

- [x] タスクリスト（チェック済み）
- [ ] タスクリスト（未チェック）
  - [ ] ネストしたタスク
- 普通の箇条書きと混ざった場合

脚注はこう書く[^note]。

[^note]: 本文の末尾にまとまって出る。

## 表（F-EDIT-11）

| 記法 | 対応 | 備考 |
| --- | --- | --- |
| GFM のテーブル | 済 | Tab でセル移動、Shift+Alt+F で整形 |
| 日本語の列 | 済 | 全角を 2 桁として揃える |

## 追加記法（既定 OFF）

設定で有効にするまで、下の記法は素のテキストのまま残る。

H~2~O / x^2^ / ==マーカー== / ++挿入++

用語
: 定義リストの説明

## 数式（F-VIEW-13）

インラインは $E = mc^2$ のように書く。$5 と $10 は数式にならない。

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

$$
\\begin{aligned}
a &= b + c \\\\
  &= d
\\end{aligned}
$$

## Mermaid（F-VIEW-12）

\`\`\`mermaid
flowchart LR
  A[Markdown] --> B[markdown-it]
  B --> C[DOMPurify]
  C --> D[DOM]
\`\`\`

描けない記述はコードブロックとして残る。

\`\`\`mermaid
これは Mermaid の記法ではない
\`\`\`
`;
/* eslint-enable unicorn/no-incorrect-template-string-interpolation */
