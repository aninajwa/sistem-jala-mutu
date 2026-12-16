/** Shared policy for both attachment entry points and historical export. */
export function attachmentCategories(template: {scopeAttachmentRequirements?: Partial<Record<string, readonly string[]>>; attachmentRequirements?: readonly string[]}, survey: string, fields: readonly {section?: string; label: string}[]): string[] {
  return [...(template.scopeAttachmentRequirements?.[survey] ?? template.attachmentRequirements ?? new Set(fields.filter(f => /lampiran|dokumentasi|data mentah/i.test(`${f.section} ${f.label}`)).map(f => f.label)))];
}
export function historicalFields(hash: string, current: Record<string,string>, version?: {templateHash: string; fields: Record<string,string>}): Record<string,string> {
  if (version && version.templateHash !== hash) throw new Error('Template versi historis tidak tersedia; pratinjau atau unduhan tidak dapat direkonstruksi secara aman.');
  return {...(version?.fields ?? current)};
}
