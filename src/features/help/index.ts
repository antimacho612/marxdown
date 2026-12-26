export type HelpAction = 'about' | 'reportIssue' | 'suggestFeature' | 'license' | 'thirdPartyNotices';

export async function runHelpLazily(action: HelpAction): Promise<void> {
  const { runHelp } = await import('./lazy/actions');
  await runHelp(action);
}
