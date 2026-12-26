export type ExportFormat = 'html' | 'pdf';

export async function exportLazily(format: ExportFormat): Promise<void> {
  const { exportDocument } = await import('./lazy/export');
  await exportDocument(format);
}
