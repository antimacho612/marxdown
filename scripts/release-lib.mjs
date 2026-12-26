export const REPOSITORY = 'https://github.com/antimacho612/marxdown';

export const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function isPrerelease(version) {
  return version.includes('-');
}
const UNRELEASED = '## [Unreleased]';
const SECTION = /^## \[([^\]]+)\]/gm;
const LINK_DEFINITION = /^\[[^\]]+\]: .*$/gm;

export function finalizeChangelog(text, version, date) {
  if (!text.includes(UNRELEASED)) throw new Error('CHANGELOG.md に `## [Unreleased]` が無い。');
  if (sectionBody(text, version) !== null) throw new Error(`CHANGELOG.md には既に ${version} の節がある。`);

  const body = sectionBody(text, 'Unreleased');
  if (!body?.trim())
    throw new Error('CHANGELOG.md の Unreleased が空である。利用者に見える変更を書いてから版を上げること。');

  const released = text.replace(UNRELEASED, `${UNRELEASED}\n\n## [${version}] - ${date}`);
  return rewriteLinks(released);
}

export function sectionBody(text, version) {
  const headings = text.matchAll(SECTION).toArray();
  const index = headings.findIndex((m) => m[1] === version);
  if (index === -1) return null;

  const heading = headings[index];
  const start = heading.index + heading[0].length;
  const next = headings[index + 1];
  const end = next ? next.index : text.length;
  return text
    .slice(start, end)
    .replace(/^ - \d{4}-\d{2}-\d{2}/, '')
    .replaceAll(LINK_DEFINITION, '')
    .trim();
}

export function rewriteLinks(text) {
  const versions = text
    .matchAll(SECTION)
    .map((m) => m[1])
    .filter((v) => v !== 'Unreleased')
    .toArray();
  const [latest] = versions;

  const links = [
    latest ? `[Unreleased]: ${REPOSITORY}/compare/v${latest}...HEAD` : `[Unreleased]: ${REPOSITORY}/commits/develop`,
    ...versions.map((version, i) => {
      const previous = versions[i + 1];
      return previous
        ? `[${version}]: ${REPOSITORY}/compare/v${previous}...v${version}`
        : `[${version}]: ${REPOSITORY}/releases/tag/v${version}`;
    }),
  ];

  const withoutLinks = text.replaceAll(LINK_DEFINITION, '').trimEnd();
  return `${withoutLinks}\n\n${links.join('\n')}\n`;
}

export function setCargoTomlVersion(text, version) {
  const packageHeader = text.indexOf('[package]');
  const next = text.indexOf('\n[', packageHeader + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(packageHeader, end).replace(/^version = ".*"$/m, `version = "${version}"`);
  return text.slice(0, packageHeader) + section + text.slice(end);
}

export function setCargoLockVersion(text, version) {
  return text.replace(/(\[\[package\]\]\r?\nname = "marxdown"\r?\nversion = )".*"/, `$1"${version}"`);
}

/** 整形を保つため、JSON として読み直さず文字列で置き換える。 */
export function setPackageJsonVersion(text, version) {
  return text.replace(/^( {2}"version": )".*"/m, `$1"${version}"`);
}

export function buildManifest({ version, notes, signature, fileName, pubDate }) {
  return {
    version,
    notes,
    pub_date: pubDate,
    platforms: {
      'windows-x86_64': {
        signature,
        url: `${REPOSITORY}/releases/download/v${version}/${fileName}`,
      },
    },
  };
}

export function latestVersion(text) {
  return (
    text
      .matchAll(SECTION)
      .map((m) => m[1])
      .find((v) => v !== 'Unreleased') ?? null
  );
}

export function previousVersion(text, version) {
  const versions = text
    .matchAll(SECTION)
    .map((m) => m[1])
    .filter((v) => v !== 'Unreleased')
    .toArray();
  const index = versions.indexOf(version);
  return index === -1 ? null : (versions[index + 1] ?? null);
}

const TAGLINE = 'Marxdown is a fast, reading-first Markdown viewer for Windows. Edit when you need to.';

export function releaseNotesTemplate(version) {
  return `---
title:
---

<!--
英語で書く。title は Release のタイトルの「Marxdown v${version} — 」に続く部分になる。
What's new は利用者から見た変化を、太字の見出しと 1〜2 文で並べる。
Why it matters は利用者から見た価値を 1〜3 文で書く。
日本語の変更内容は CHANGELOG から入る（CONTRIBUTING.md「リリース」）。
-->

## What's new

## Why it matters
`;
}

export function parseHighlights(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) throw new Error('Front Matter（`---` で囲んだ `title:`）が無い。');

  const title = /^title:[ \t]*(.*)$/m.exec(match[1])?.[1].trim() ?? '';
  if (!title) throw new Error('Front Matter の title が空である。');

  const body = text
    .slice(match[0].length)
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
  const written = body.split('\n').some((line) => line.trim() !== '' && !line.startsWith('#'));
  if (!written) throw new Error("What's new と Why it matters が書かれていない。");

  return { title, body };
}

export function releaseTitle(version, highlights) {
  return highlights ? `Marxdown v${version} — ${highlights.title}` : `Marxdown v${version}`;
}

export function buildReleaseNotes({ version, body, previous, highlights = null, preview = null }) {
  const fileName = `Marxdown_${version}_x64-setup.exe`;
  const compare = previous
    ? `[v${previous}...v${version}](${REPOSITORY}/compare/v${previous}...v${version})`
    : `[v${version}](${REPOSITORY}/releases/tag/v${version})`;
  if (isPrerelease(version)) return buildPreviewNotes({ version, body, compare });

  const download = `## Download

**Windows 10 / 11 (x64):** [${fileName}](${REPOSITORY}/releases/download/v${version}/${fileName})

Already installed? Marxdown shows an update notification. Choose "Update and Restart".<br />
インストール済みの場合は、アプリ内の通知から「更新して再起動」で更新できます。

> [!NOTE]
> Windows may show a SmartScreen warning because the installer is currently unsigned. Choose "More info" and then "Run anyway".<br />
> インストーラーには現在コード署名をしていないため、SmartScreen の警告が表示されることがあります。「詳細情報」→「実行」で続けられます。
${preview ? `\n${previewLink(preview)}\n` : ''}`;
  const changelog = `## Full changelog

[CHANGELOG.md](${REPOSITORY}/blob/main/CHANGELOG.md) · ${compare}
`;

  if (highlights) {
    return `${TAGLINE}

${highlights.body}

${download}
## 変更内容（日本語）

${body}

${changelog}`;
  }

  return `<!--
公開する前に、タイトルを「Marxdown v${version} — <この版で良くなったこと>」に変え、下の Why it matters を書く（CONTRIBUTING.md「リリース」）。
-->

## What's new

${body}

<!--
## Why it matters

利用者から見て何が良くなったのかを 1〜3 文で書く。
-->

${download}
${changelog}`;
}

function previewLink(tag) {
  const link = `[${tag}](${REPOSITORY}/releases/tag/${tag})`;
  return `**macOS / Linux (preview):** available in ${link}. Previews do not update automatically.<br />
macOS / Linux 版はプレビューとして ${link} で配布しています（自動では更新されません）。`;
}

function buildPreviewNotes({ version, body, compare }) {
  const asset = (name) => `[${name}](${REPOSITORY}/releases/download/v${version}/${name})`;
  return `<!--
公開する前に、タイトルを「Marxdown v${version} — <この版で試してほしいこと>」に変える（CONTRIBUTING.md「リリース」）。
-->

> [!IMPORTANT]
> This is a pre-release. macOS and Linux builds are previews. They do not update automatically; download new versions from Releases.<br />
> これはプレリリースです。macOS と Linux はプレビュー版で、自動では更新されません。新しい版は Releases から入れてください。<br />
> Known limitations / 既知の制約: [README](${REPOSITORY}#macos--linux-preview)

## What's new

${body}

## Download

| OS | File |
| --- | --- |
| Windows 10 / 11 (x64) | ${asset(`Marxdown_${version}_x64-setup.exe`)} |
| macOS 14+ (Apple silicon) | ${asset(`Marxdown_${version}_aarch64.dmg`)} |
| macOS 14+ (Intel) | ${asset(`Marxdown_${version}_x64.dmg`)} |
| Linux (x86_64, .deb) | ${asset(`Marxdown_${version}_amd64.deb`)} |
| Linux (x86_64, AppImage) | ${asset(`Marxdown_${version}_amd64.AppImage`)} |

> [!NOTE]
> The builds are unsigned. On macOS, Gatekeeper blocks the first launch; see the README for how to open it. The AppImage needs \`libfuse2\`.<br />
> 署名していないため、macOS では初回の起動を Gatekeeper が止めます。開き方は README にあります。AppImage には \`libfuse2\` が要ります。

## Full changelog

[CHANGELOG.md](${REPOSITORY}/blob/develop/CHANGELOG.md) · ${compare}
`;
}
