import { loadHelpMessages } from '@/i18n/help';

import type { HelpAction } from '..';
import { openAbout } from './about';
import { bugReportUrl, FEATURE_REQUEST_URL } from './links';
import { appInfoOrNull, openBundled, openPage } from './open';

export async function runHelp(action: HelpAction): Promise<void> {
  await loadHelpMessages();
  switch (action) {
    case 'about': {
      openAbout();
      return;
    }
    case 'reportIssue': {
      await openPage(bugReportUrl(await appInfoOrNull()));
      return;
    }
    case 'suggestFeature': {
      await openPage(FEATURE_REQUEST_URL);
      return;
    }
    case 'license':
    case 'thirdPartyNotices': {
      await openBundled(action);
      return;
    }
  }
}
