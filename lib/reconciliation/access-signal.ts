// Conceal only. No credentials, user identifiers or access grants cross tabs.
export const reviewEnded='yls:private-review-ended'

function openChannel() {
  if (!window.BroadcastChannel) return null
  try {
    return new window.BroadcastChannel(reviewEnded)
  } catch (error) {
    // A browser can deny cross-tab storage. Local concealment and server checks still run.
    if (error instanceof DOMException && error.name==='SecurityError') return null
    throw error
  }
}

export function onReviewEnd(conceal:()=>void) {
  window.addEventListener(reviewEnded,conceal)
  const channel=openChannel()
  channel?.addEventListener('message',conceal)
  return ()=>{
    window.removeEventListener(reviewEnded,conceal)
    channel?.close()
  }
}

export function endPrivateReview() {
  if (process.env.NODE_ENV==='production') return
  window.dispatchEvent(new window.Event(reviewEnded))
  const channel=openChannel()
  channel?.postMessage('conceal')
  channel?.close()
}
