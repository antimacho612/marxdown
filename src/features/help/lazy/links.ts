import type { AppInfo } from '@/platform';

export const REPOSITORY_URL = 'https://github.com/antimacho612/marxdown';

export const FEATURE_REQUEST_URL = `${REPOSITORY_URL}/issues/new?template=feature_request.yml`;

export const COPYRIGHT = '© 2026 antimacho612';

export function bugReportUrl(info: AppInfo | null): string {
  const params = new URLSearchParams({ template: 'bug_report.yml' });
  if (info) {
    params.set('version', info.version);
    params.set('os', info.os);
    if (info.webview !== null) params.set('extra', `WebView: ${info.webview}`);
  }
  return `${REPOSITORY_URL}/issues/new?${params.toString()}`;
}

export function describeInfo(info: AppInfo, unknown: string): string {
  return [`Marxdown: ${info.version}`, `OS: ${info.os}`, `WebView: ${info.webview ?? unknown}`].join('\n');
}
