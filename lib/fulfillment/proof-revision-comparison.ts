import type { ProofComparison } from './proof-comparison'
export { pinProofComparison } from './proof-comparison'

type Issue = ProofComparison['issues'][number]

// The same field can remain wrong even if the actual value changes. Pair repeated
// fields one-to-one instead of letting one occurrence match every previous one.
function indexIssues(issues: readonly Issue[]) {
  const counts = new Map<string, number>()
  const entries = new Map<string, Issue>()
  for (const issue of issues) {
    const label = JSON.stringify([issue.page, issue.location, issue.expected])
    const occurrence = (counts.get(label) ?? 0) + 1
    counts.set(label, occurrence)
    entries.set(label + ':' + occurrence, issue)
  }
  return entries
}

/** Complete comparisons for one file and approval, oldest first. A clean revision is an empty list. */
export function proofDifferences(history: readonly (readonly Issue[])[], current: readonly Issue[]) {
  const previous = indexIssues(history.at(-1) ?? [])
  const seen = new Set<string>()
  for (const list of history.slice(0, -1)) {
    for (const key of indexIssues(list).keys()) seen.add(key)
  }
  const latest = indexIssues(current)
  const resolved: Issue[] = []
  const remaining: Issue[] = []
  const reintroduced: Issue[] = []
  const introduced: Issue[] = []
  for (const [key, issue] of previous) if (!latest.has(key)) resolved.push(issue)
  for (const [key, issue] of latest) {
    if (previous.has(key)) remaining.push(issue)
    else if (seen.has(key)) reintroduced.push(issue)
    else introduced.push(issue)
  }
  return { resolved, remaining, reintroduced, introduced }
}
