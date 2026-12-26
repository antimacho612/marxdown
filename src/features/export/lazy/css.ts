const CONTENT_SELECTOR = /:root|(?:^|[\s,(])html\b|\.mx-|#mx-preview|\.hljs|\.katex|\[data-mx-theme/;

/** NOTE: jsdom には `CSSGroupingRule` と `CSSFontFaceRule` が無いため、プロパティで判別する。 */
function keep(rule: CSSRule, fonts: boolean): string | null {
  if (isStyleRule(rule)) return CONTENT_SELECTOR.test(rule.selectorText) ? rule.cssText : null;

  if (isFontFace(rule)) return fonts && /katex/i.test(rule.cssText) ? rule.cssText : null;

  if ('cssRules' in rule) {
    const inner = [...(rule as CSSGroupingRule).cssRules]
      .map((child) => keep(child, fonts))
      .filter((text) => text !== null);
    if (inner.length === 0) return null;
    const prelude = rule.cssText.slice(0, rule.cssText.indexOf('{'));
    return `${prelude}{\n${inner.join('\n')}\n}`;
  }

  return null;
}

function isStyleRule(rule: CSSRule): rule is CSSStyleRule {
  return 'selectorText' in rule && 'style' in rule;
}

function isFontFace(rule: CSSRule): boolean {
  return rule.cssText.startsWith('@font-face');
}

export async function collectCss(fonts: boolean): Promise<string> {
  const parts: (string | Promise<string>)[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      const text = keep(rule, fonts);
      if (text === null) continue;
      parts.push(isFontFace(rule) ? inlineUrls(text, sheet.href) : text);
    }
  }
  const resolved = await Promise.all(parts);
  return resolved.join('\n');
}

async function inlineUrls(css: string, base: string | null): Promise<string> {
  const pattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  const urls = [...new Set(Array.from(css.matchAll(pattern), (match) => match[2] ?? ''))].filter(
    (url) => url !== '' && !url.startsWith('data:'),
  );

  const inlined = new Map<string, string>();
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetch(new URL(url, base ?? document.baseURI));
        if (response.ok) inlined.set(url, await toDataUri(await response.blob()));
      } catch {
        // 失敗しても、数式がフォールバックのフォントで描かれるだけである。
      }
    }),
  );

  return css.replace(pattern, (whole, _quote: string, url: string) => {
    const data = inlined.get(url);
    return data === undefined ? whole : `url("${data}")`;
  });
}

function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error ?? new Error('読み込めなかった')));
    reader.readAsDataURL(blob);
  });
}

export function lightTokens(): Map<string, string> {
  const themed = new Set<string>();
  const light = new Map<string, string>();

  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!isStyleRule(rule)) continue;
      const selector = rule.selectorText.replaceAll("'", '"');
      const base = selector === ':root' || selector === ':root[data-theme="light"]';
      const dark = selector.includes('data-theme="dark"');
      if (!base && !dark) continue;

      for (const name of rule.style) {
        if (!name.startsWith('--')) continue;
        if (base) light.set(name, rule.style.getPropertyValue(name).trim());
        if (dark) themed.add(name);
      }
    }
  }

  return new Map([...light].filter(([name]) => themed.has(name)));
}
