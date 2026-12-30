// These operations previously showed success without a write. The table
// must not pass customer records to an unverified bulk action.
export function DataOperationsNotice() {
  return <p className="text-sm text-muted-foreground">Bulk edits are paused.</p>
}
