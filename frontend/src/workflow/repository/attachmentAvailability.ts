/**
 * Which attachments can be opened. On the server the file list is enough: downloading every PDF only to check it
 * loaded Supabase Storage so much that other requests timed out. The file is fetched when someone opens it.
 */
export async function attachmentAvailability(
  files: { key: string; fileKey: string }[],
  onServer: boolean,
  read: (fileKey: string) => Promise<unknown>,
): Promise<Record<string, boolean>> {
  if (onServer) return Object.fromEntries(files.map(item => [item.key, true]));
  const items = await Promise.all(files.map(async item => [item.key, !!(await read(item.fileKey))] as const));
  return Object.fromEntries(items);
}
