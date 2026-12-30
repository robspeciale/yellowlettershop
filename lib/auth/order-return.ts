export function sessionRedirect(event: string, pathname: string) {
  return event === 'SIGNED_OUT' && pathname.startsWith('/dashboard') ? '/' : null
}

export function authDestination(path: string | null) {
  if (!path?.startsWith('/') || /^\/[/\\]/.test(path) || /[\r\n\t]/.test(path)) return undefined
  return path
}
