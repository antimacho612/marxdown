# 開発ガイド

Marxdown をソースからビルド・開発するための手順。
使い方は [README](README.md) を参照。

## 設計ドキュメント

要件・アーキテクチャ・ADR・実測値などの設計ドキュメントは、別の非公開リポジトリで管理している。
コードやコメントに出てくる `ADR-0009` / `OQ-36` / `F-EDIT-11` のような ID は、その中の文書を指す。
読めなくてもビルドと開発には支障がない。

`docs/` は利用者向けのドキュメントである。

## コントリビューション

不具合の報告と機能の要望は [Issue](https://github.com/antimacho612/marxdown/issues/new/choose) で受け付けている。
脆弱性は Issue に書かず、[SECURITY.md](SECURITY.md) の手順で報告する。

**Pull Request は、先に Issue で相談してから出す。**
設計ドキュメントが非公開のため、方針や性能予算と衝突するかどうかを外から判断しにくい。
誤字の修正や明らかな不具合の修正は、相談なしで構わない。

PR を出す前に、[テンプレート](.github/pull_request_template.md) の確認項目を満たしておく。

## ブランチ

| ブランチ | 役割 |
| --- | --- |
| `develop` | 開発の統合先（既定のブランチ）。**PR はすべてここに向ける** |
| `main` | リリース用。`develop` で確かめたものだけを取り込み、リリースのタグはここに打つ |

作業用のブランチは `develop` から切る。
`develop` から `main` へは PR を作り、マージコミットで取り込む（squash にすると、2 つのブランチの履歴がずれ続ける）。

## 必要なもの

- Node 24
- pnpm 12（npm / yarn ではない）
- Rust（版は [`rust-toolchain.toml`](rust-toolchain.toml) に固定している。`rustup` があれば自動で入る）
- macOS: Xcode Command Line Tools（`xcode-select --install`）
- Linux: Tauri が要求するシステムライブラリ（CI の `rust` と同じ一覧）

```bash
# Ubuntu / Debian
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev patchelf
```

```bash
pnpm install
pnpm dev              # Tauri アプリを起動
```

## UI だけを速く回す

```bash
pnpm dev:web          # Vite のみ。Tauri を起動しない
```

Platform 層（`src/platform/`）がブラウザ用のモック実装を持っているため、UI の大部分は Tauri のビルドサイクルを待たずに開発できる。
起動時間・単一インスタンス・EOL/BOM の保持はこの経路では確認できない。

URL パラメータで挙動を切り替えられる。

| パラメータ | 効果 |
| --- | --- |
| `?welcome` | 引数なし起動（Welcome 画面）を再現する |
| `?file=<path>` | 仮想 FS 上のファイルを開く |
| `?update` | 新しい版がある状態を再現する（更新の通知バー） |

## コンポーネントの状態を並べて見る

```bash
pnpm storybook        # http://localhost:6006
```

通知バーの 3 段階も、履歴が空の Welcome も、実アプリでは特定の失敗を再現しないと見られない。
Storybook はそれを並べるためだけに入っている。

## 紹介サイト

```bash
pnpm site             # http://localhost:4173/marxdown/
pnpm site:build       # site/dist に書き出す
pnpm site:preview     # 書き出したものを確認する
```

`site/` は GitHub Pages で公開する紹介ページとガイド（<https://antimacho612.github.io/marxdown/>）である。
main へのマージで `.github/workflows/pages.yml` が公開する。

ページは Svelte コンポーネントをビルド時に HTML へ変換したもので、Svelte のランタイムは配信しない。
ガイドの中身はアプリの実装から作るため、アプリ側を直せばサイトも追従する。

| ページ | 元になるもの |
| --- | --- |
| キーボードショートカット | `docs/keybindings.md` / `docs/keybindings.en.md` |
| 設定 | `src-tauri/src/settings/schema.rs`・設定画面の並び（`features/settings/lazy/layout.ts`）・`src/i18n/*/settings.ts` |
| 記法 | 書き方は `site/src/content/syntax.ts`、表示はアプリの Markdown パイプライン |
| はじめに | `site/src/content/guide/start.*.md` |

サイトだけの文言は `site/src/content/ja.ts` と `en.ts` にある。`ja.ts` が正で、`en.ts` に足し忘れると `tsc` が失敗する。

## 検査

```bash
pnpm check            # eslint + prettier --check + tsc --noEmit + svelte-check
pnpm fix              # eslint --fix + prettier --write
pnpm test             # Vitest
pnpm test:browser     # レイアウトや IME に依存するテスト。インストール済みの Chrome で動く
pnpm size             # バンドル予算のチェック
```

Chrome が既定の場所に無いときは、環境変数 `CHROME_PATH` に実行ファイルのパスを指定する。

`tsc` は `.svelte` を読まないので、型チェックは `svelte-check` と 2 本立てになっている。

Rust 側は `src-tauri/` で `cargo fmt` / `cargo clippy --all-targets -- -D warnings` / `cargo test`。

フロントエンドと受け渡す型は Rust 側が正で、`cargo test` が `src/platform/bindings.ts` に書き出す。
設定の既定値・範囲・選択肢も同じで、`src-tauri/src/settings/schema.rs` の `settings!` に 1 行で書いた定義から `src/platform/settings-table.ts` に書き出す。
Rust の定義を変えると、生成し直したうえでテストが 1 度失敗する。もう一度実行して通ることを確かめ、差分をコミットする。

## 計測

バンドルの予算は [`.size-limit.json`](.size-limit.json) にあり、CI の `size-limit` が超過を検出する。
超えたときに上限を引き上げてはいけない。遅延チャンクへ追い出すか、依存を減らすか、機能を諦める。

```bash
pnpm fixtures                                  # bench/fixtures/ の基準ファイルを生成
pnpm bench                                     # Markdown パイプライン単体
pnpm build                                     # release ビルド（計測には必須）
pnpm bench:boot                                # Cold Start（T0〜T9 の中央値）
node scripts/bench-startup.mjs --warm          # Warm Start（単一インスタンス）
pnpm analyze && node scripts/analyze-chunks.mjs  # バンドルの内訳
```

基準ファイルは Git に入れていない（`huge.md` 2MB / `extreme.md` 10MB）。
`scripts/gen-fixtures.mjs` がシード固定で生成するので、誰の環境でも同じ内容になる。

アプリ自身にも計測が仕込んである。

```bash
marxdown --trace-startup out.json README.md    # T0〜T9 を JSON に書き出す
marxdown --trace-startup nul README.md         # 計測はするが書き出さない
```

## ビルドしたものを自分で使う

```bash
pnpm build
```

Windows では `src-tauri/target/release/marxdown.exe` と、CLI シム（`src-tauri/target/release/bin/`）が出来る。
インストーラは `src-tauri/target/release/bundle/nsis/` に出来る。
**PATH に通すのは `bin` のほうである。**

```powershell
# PowerShell（ユーザー環境変数に追記。1 回だけ）
$bin = Resolve-Path .\src-tauri\target\release\bin
[Environment]::SetEnvironmentVariable(
  'Path',
  [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $bin,
  'User'
)
```

新しいターミナルを開くと `marxdown README.md` が通る。

> [!WARNING]
> `target\release` を直接通さないこと。
> そこにあるのは GUI の exe そのもので、cmd.exe と Git Bash は Marxdown を終了するまでプロンプトを返さない。
> `bin` のシムは起動を切り離してすぐに戻る。

> [!NOTE]
> release ビルドの出力を直接指しているのは意図的。
> インストーラを入れると、ビルドのたびに再インストールが要る。
> `pnpm build` の出力をそのまま指しておけば、ビルドし直すだけで次の起動から新しい版になる。
> インストール版と両方を PATH に入れると、先に書かれているほうが使われる。

macOS と Linux にシムは無い。
本体が自分自身を端末から切り離して起動し直すため、実行ファイルをそのまま PATH に通してよい（`src-tauri/src/detach.rs`）。
配布物は `src-tauri/target/release/bundle/` の `dmg`（macOS）、`deb` と `appimage`（Linux）に出来る。

```bash
# macOS
sudo ln -sf "$PWD/src-tauri/target/release/bundle/macos/Marxdown.app/Contents/MacOS/marxdown" /usr/local/bin/marxdown
# Linux
ln -sf "$PWD/src-tauri/target/release/marxdown" ~/.local/bin/marxdown
```

2 回目以降の `marxdown foo.md` は新しいプロセスを立てず、常駐しているプロセスにパスを転送する（単一インスタンス / ADR-0004）。
ここが速さの中心なので、ドッグフーディングではウィンドウを閉じずに置いておくのが本来の使い方。

## 変更履歴

利用者に見える変更は、PR の中で [`CHANGELOG.md`](CHANGELOG.md) の `## [Unreleased]` に書く。
Release の本文と、アプリの更新通知から開く「変更内容」はここから作られる。

- 見出しは `### 追加` / `### 変更` / `### 非推奨` / `### 削除` / `### 修正` / `### セキュリティ` を使う（[Keep a Changelog](https://keepachangelog.com/ja/1.1.0/)）
- 書くのは利用者から見た変化だけで、コミットの一覧ではない。`docs` / `refactor` / `test` / `chore` だけの変更は書かない
- 1 項目 1 行で、何ができるようになったか・何が直ったかを書く。設定のキーやショートカットは `` ` `` で囲む

## リリース

版の番号は `package.json` だけが持つ（`tauri.conf.json` はそれを参照し、`Cargo.toml` はスクリプトが合わせる）。
設計は ADR-0024 にある。

版上げは `develop` で行い、`main` に取り込んでからタグを打つ。

```bash
git switch -c release/v0.2.0 develop
pnpm release bump 0.2.0      # 版を上げ、CHANGELOG の Unreleased を 0.2.0 の節にし、release-notes/0.2.0.md の雛形を置く
# release-notes/0.2.0.md に Release の英語の本文を書く（下記）
git diff                     # package.json / Cargo.toml / Cargo.lock / CHANGELOG.md を確かめる
git add release-notes/0.2.0.md
git commit -am "chore(release): v0.2.0"
git push -u origin release/v0.2.0
# release/v0.2.0 → develop の PR をマージし、続けて develop → main の PR をマージする
git switch main && git pull
git tag v0.2.0
git push origin v0.2.0
```

`main` に無いコミットにタグを打つと、`release.yml` の最初の検査で止まる。
タグを push すると [`release.yml`](.github/workflows/release.yml) がビルドし、**下書きの Release** を作る。
下書きのインストーラを手元で入れて確かめてから、GitHub で公開する。

下書きのタイトルと本文は `release.mjs title` / `release.mjs notes` が作る。
英語の本文は CHANGELOG から作れないため、版上げの PR の中で `release-notes/<版>.md` に書く。
書いておけば、下書きはそのまま公開できる形になる。

```markdown
---
title: Cleaner tables and task lists in long documents
---

## What's new

- **Wide tables are centered.** A table wider than the text width used to stick to the left edge of the preview. It is now centered.

## Why it matters

Design documents and AI-generated plans are full of comparison tables and to-do lists.
```

- `title` は Release のタイトルの `Marxdown v0.2.0 — ` に続く部分になる
- Why it matters には、利用者から見て何が良くなったのかを 1〜3 文で書く
- 本文は「紹介の 1 行」「What's new」「Why it matters」「Download」「変更内容（日本語）」「Full changelog」の順に並ぶ。変更内容（日本語）は CHANGELOG の節である
- Download には、直近に公開した pre-release（macOS / Linux のプレビュー）へのリンクが入る
- 安定版でこのファイルが無いか、雛形のままだと、`release.mjs check` がタグの段階で止める
- pre-release はこのファイルを使わない。公開する前にタイトルを `Marxdown v0.4.0-beta.1 — <この版で試してほしいこと>` に変える

例は [`release-notes/0.4.0.md`](release-notes/0.4.0.md) にある。
公開した時点で `releases/latest/download/latest.json` が新しい版を指し、インストール済みのアプリに更新の通知が出る。

### プレリリース（macOS / Linux のプレビュー）

版に `-` を含むタグ（`v0.4.0-beta.1` など）はプレリリースになる（ADR-0028 §3.8）。
Windows に加えて macOS（Apple シリコン / Intel の `dmg`）と Linux（`deb` / `AppImage`）を作り、下書きに `--prerelease` を付ける。
安定版のタグでは Windows だけを作り、`latest.json` にも Windows の分しか載らない。
プレリリースは `releases/latest` に現れないため、安定版の利用者の updater には届かない。

```bash
pnpm release bump 0.4.0-beta.1   # 版の番号だけを上げる。CHANGELOG の Unreleased は確定させない
```

プレリリースでは CHANGELOG の Unreleased を確定させない。
本文は Unreleased から作り、次の安定版を出すときにそのまま確定させる。
確定させると、その項目が安定版の Release の本文から抜けるためである。

macOS と Linux のジョブは時間がかかる。
版上げの PR（`release/*` → `develop`）では、CI の `配布物` のジョブが `dmg` / `deb` / `AppImage` を作る。
これが通ってからタグを打つ。

> [!WARNING]
> 公開した Release を後から差し替えない。
> 直すときは版を上げて出し直す。
> 同じ版の中身が変わると、既に更新した利用者と、これから更新する利用者で中身が食い違う。

> [!WARNING]
> Release を GitHub の画面から作らない。タグの push で `release.yml` に下書きを作らせる。
> このリポジトリの Release は immutable で、一度公開した版のタグ名は、その Release を削除しても二度と使えない。
> 0.1.0 は画面から作った Release を下書きにせず公開してしまい、欠番になった。

### 署名鍵

updater の署名鍵（Tauri 独自の minisign 鍵。コード署名ではない）は 1 組だけで、次の場所にだけ置く。

| | 場所 |
| --- | --- |
| 公開鍵 | `src-tauri/tauri.conf.json` の `plugins.updater.pubkey` |
| 秘密鍵とパスワード | GitHub の Secrets（`TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）と、リポジトリの外のバックアップ |

**秘密鍵を失うと、既存の利用者に更新を届けられなくなる。**
公開鍵を差し替えた版は、利用者に手動で入れ直してもらうしかない。

手元のビルド（`pnpm build`）は updater の成果物を作らないため、秘密鍵は要らない。
リリースの CI だけが `src-tauri/tauri.release.conf.json` を重ねて署名する。

### 手元で更新を試す

自動の確認は release ビルドでだけ動く（開発ビルドでは公開版を毎回見つけてしまうため）。
コマンドパレットの「更新を確認」は開発ビルドでも動く。
ブラウザだけで通知バーを見るときは `pnpm dev:web` の URL に `?update` を付ける。

## 構成

```text
src/
  app/            起動シーケンス・アプリシェル・計測
  features/       document / preview / editor / …
  i18n/           UI の文言（ja/ と en/）
  markdown/       markdown-it パイプライン・サニタイズ
  platform/       Tauri API の唯一の呼び出し口（テスト時は `tests/platform.ts` で差し替え）
  styles/         デザイントークンとプレビューのタイポグラフィ
                  （コンポーネント固有の CSS は各 .svelte の <style> に同居）
site/             紹介サイト（GitHub Pages）。アプリには含まれない
src-tauri/src/
  cli.rs          CLI 引数解析
  bootstrap.rs    起動時の先読みと初期ペイロード
  document/       読み書き（エンコーディング / EOL / 原子的書き込み）
  scope.rs        パスのスコープ検証
  trace.rs        起動計測
```

守っている不変条件は 4 つ。

1. **クリティカルパスを太らせない** — `main` + `shared` + `pipeline` + 表示言語の文言 + アプリの CSS の合計を 150KB (gzip) 以内に保つ。エディター・Mermaid・KaTeX・ハイライタはすべて遅延チャンク。
2. **Markdown テキストが唯一の真実** — AST も DOM も派生物で、テキストへ書き戻す経路を作らない。編集・保存で、触っていない箇所のバイト列を変えない。
3. **ドキュメント本体をリアクティブな状態に置かない** — 本文の DOM はコンポーネントツリーの外にある。
4. **Rust は速いことだけを担当する** — UI ロジックと Markdown の意味解釈は TypeScript 側。

UI の文言はコンポーネントに直接書かず、`src/i18n/ja/` と `src/i18n/en/` の両方に同じキーで足す。
キーの構成は `ja/` が正で、`en/` に足し忘れると `tsc` が失敗する。
コードからは `t`（`@/i18n`）など、言語を問わない名前で参照する。
