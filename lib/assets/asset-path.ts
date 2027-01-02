/**
 * Checks for storage paths in the `assets` bucket.
 *
 * Accepts plain paths only. URL parsers rewrite dot segments, percent escapes,
 * backslashes and control characters, so those are refused.
 */
export function isPlainAssetPath(path: string): boolean {
  return path.length > 0 && !/\.\.|[%\\?#\x00-\x1f\x7f]/.test(path)
}

/** True when the path is plain and is in one of the user's two folder layouts. */
export function isOwnAssetPath(path: string, userId: string): boolean {
  if (!userId || !isPlainAssetPath(path)) return false
  return path.startsWith(`${userId}/`) || path.startsWith(`assets/${userId}/`)
}

/** File extension that is safe in a storage path. The client chooses the file name. */
export function safeFileExtension(fileName: string | undefined): string {
  const extension = fileName?.split('.').pop() ?? ''
  return fileName?.includes('.') && /^[a-z0-9]{1,10}$/i.test(extension) ? extension : 'bin'
}
