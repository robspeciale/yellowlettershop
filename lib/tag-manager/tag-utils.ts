import { createClient } from '@/utils/supabase/client'
import { createTag, labelKey } from '@/lib/tags/contract'
import { confirmTag, personalTags, saveTag } from '@/lib/tags/client'

export function mediaTagRequest(name: string) {
  return createTag.parse({
    name, category: 'custom', color: generateDefaultTagColor(name),
    description: 'Auto-created tag for media files', visibility: 'private', sort_order: 100,
  })
}

// Check the owner again after every operation. A missing lookup is not
// evidence that a new tag is needed. Never retry an uncertain creation.
export function ensureTagExists(tagName: string, owner?: string): Promise<boolean> {
  return ensureTagsExist([tagName], owner)
}

export async function ensureTagsExist(tagNames: string[], owner?: string): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  const { signal } = controller
  try {
    const inputs = new Map(tagNames.map(raw => {
      const name = raw.trim()
      const input = mediaTagRequest(name)
      return [labelKey(name), input] as const
    }))
    if (!inputs.size) return true
    const { auth } = createClient()
    // Auth lookups cannot take an AbortSignal. Stop waiting on the same
    // deadline as the tag requests so a late lookup cannot resume a save.
    const stopped = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    const { data, error } = await Promise.race([auth.getUser(), stopped])
    if (error || !data.user || (owner && owner !== data.user.id)) return false
    const verified = data.user.id
    const session = {
      owner: verified,
      end: () => controller.abort(),
      async token() {
        const result = await Promise.race([auth.getSession(), stopped])
        const current = result.data.session
        if (result.error || !current?.access_token || current.user.id !== verified) {
          throw Error('Account changed')
        }
        return current.access_token
      },
    }
    let tags = await personalTags(session, signal)
    // Keep every reviewed identity through the last read. A new label does
    // not confirm an older label that disappeared during the same operation.
    const expected = tags.filter(tag => inputs.has(labelKey(tag.name)))
    const consistent = () => expected.every(tag => confirmTag(tags, tag))
    if (!consistent()) return false
    for (const [key, input] of inputs) {
      const matches = tags.filter(tag => labelKey(tag.name) === key)
      if (matches.length > 1) return false
      if (matches.length === 1) {
        if (!expected.some(tag => tag.id === matches[0].id)) expected.push(matches[0])
        continue
      }
      const receipt = await saveTag(session, signal, input)
      tags = await personalTags(session, signal)
      expected.push(receipt)
      if (!consistent()) return false
    }
    return expected.length === inputs.size && consistent()
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Generates a default color for a tag based on its name
 * Uses a simple hash to ensure consistent colors for the same tag name
 */
function generateDefaultTagColor(tagName: string): string {
  const colors = [
    '#3B82F6', // Blue
    '#10B981', // Green
    '#F59E0B', // Amber
    '#EF4444', // Red
    '#8B5CF6', // Purple
    '#06B6D4', // Cyan
    '#F97316', // Orange
    '#84CC16', // Lime
    '#EC4899', // Pink
    '#6366F1'  // Indigo
  ]

  // Simple hash function based on tag name
  let hash = 0
  for (let i = 0; i < tagName.length; i++) {
    const char = tagName.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32bit integer
  }

  return colors[Math.abs(hash) % colors.length]
}
