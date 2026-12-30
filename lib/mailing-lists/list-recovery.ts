// A count or a label cannot restore the original recipients, their exclusions
// and every link to a mailing. Keep these entry points closed before any write.
export const listChangeHold = {
  code: 'LIST_CHANGE_UNAVAILABLE',
  error: 'This list change is unavailable. This request made no changes.',
} as const

export async function blockListChange(): Promise<never> {
  throw Error(listChangeHold.code)
}

export const historyHold = {
  code: 'LIST_HISTORY_UNAVAILABLE',
  error: 'We could not verify this list’s version history.',
} as const
