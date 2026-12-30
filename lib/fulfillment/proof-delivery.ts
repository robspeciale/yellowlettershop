// Offline fixtures only. This form carries no authenticated order, job or proof revision.
import { createHash } from 'node:crypto'
import { z } from 'zod'

const envelope = z.object({
  method: z.literal('POST'),
  contentType: z.string().regex(/^application\/x-www-form-urlencoded(?:; *charset=utf-8)?$/i),
  body: z.string().min(1).max(65536).regex(/^[!-~]+$/),
}).strict()

// Local fixture restrictions. No real hosts, credentials, ports, query tokens or escaped path segments.
const fixtureOrigin = z.string().max(255).regex(
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:test|invalid|example)$/,
)
const fixturePath = /^(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$/

function invalid(): never {
  throw Error('Invalid fictional proof delivery')
}

function decode(value: string) {
  // URLSearchParams silently repairs malformed UTF-8. A fixture with ambiguous bytes must fail.
  let decoded: string
  try {
    decoded = decodeURIComponent(value.replace(/\+/g, ' '))
  } catch {
    return invalid()
  }
  if (decoded.includes('\0')) invalid()
  return decoded
}

function ordered(files: Map<number, string>) {
  const paths = Array.from({ length: files.size }, (_, index) => files.get(index) ?? invalid())
  return Object.freeze(paths)
}

export function parseFictionalProofDelivery(input: unknown, configuredOrigin: string) {
  const request = envelope.safeParse(input)
  if (!request.success || !fixtureOrigin.safeParse(configuredOrigin).success) invalid()
  const proof = new Map<number, string>()
  const data = new Map<number, string>()
  const paths = new Set<string>()
  let jobId: string | undefined
  let key: string | undefined
  let dotted: boolean | undefined
  let notesPresent = false
  let indexed: boolean | undefined

  for (const field of request.data.body.split('&')) {
    const parts = field.split('=')
    if (parts.length !== 2) invalid()
    let name = decode(parts[0])
    const value = decode(parts[1])
    if (name === 'job_id') {
      if (jobId || !/^fictional-[A-Za-z0-9_-]{1,118}$/.test(value)) invalid()
      jobId = value
      continue
    }
    // The supplier named the fields, but their precise form encoding still needs
    // a matched example. Exercise repeated dotted URLs and bracket arrays separately.
    const dot = name.startsWith('Proofs.')
    if (dotted !== undefined && dotted !== dot) invalid()
    dotted = dot
    if (dot) {
      if (name === 'Proofs.urls') name = 'Proofs[urls][]'
      else if (name === 'Proofs.key') name = 'Proofs[key]'
      else if (name === 'Proofs.notes') name = 'Proofs[notes]'
      else invalid()
    }
    if (name === 'Proofs[key]') {
      if (key || !/^fictional-[A-Za-z0-9_-]{1,120}$/.test(value)) invalid()
      key = value
    } else if (name === 'Proofs[notes]') {
      if (notesPresent) invalid()
      notesPresent = true
    } else {
      // Both [] and zero-based [n] are assumptions pending a supplier fixture.
      const match = /^Proofs\[(urls|data_print_file)\]\[(0|[1-9]\d{0,3})?\]$/.exec(name)
      if (!match || !value.startsWith(configuredOrigin)) invalid()
      const explicit = match[2] !== undefined
      if (indexed !== undefined && indexed !== explicit) invalid()
      indexed = explicit
      const files = match[1] === 'urls' ? proof : data
      const index = explicit ? Number(match[2]) : files.size
      const path = value.slice(configuredOrigin.length)
      if (!fixturePath.test(path) || paths.has(path) || files.has(index)) invalid()
      paths.add(path)
      files.set(index, path)
    }
  }
  if (!key || !proof.size || jobId?.includes(key)) invalid()
  for (const path of paths) if (path.includes(key)) invalid()
  const requestDigest = createHash('sha256').update(key).digest('hex')
  return Object.freeze({
    status: 'unassociated' as const, requestDigest, notesPresent,
    ...(jobId ? { jobId } : {}),
    proofPaths: ordered(proof), dataPrintPaths: ordered(data),
  })
}
