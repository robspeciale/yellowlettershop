import { verify, type KeyObject } from 'node:crypto'
import { z } from 'zod'
import { pilotValidationPolicy } from './pilot-validation'
import { sinceValidation } from './validation-reuse'

const token = z.string().regex(/^[A-Za-z0-9-]{1,80}$/)
const revision = z.number().int().safe().positive()
const instant = z.number().int().safe().positive().max(8_640_000_000_000_000)
const scope = {
  link:token, team:token, owner:token, draft:token, revision, mailAt:instant, challenge:token,
}
const mapping = z.object({ ref:token, revision, zip4:z.boolean() }).strict()
const verified = mapping.extend({
  zip4:z.literal(true), validatedAt:instant, validUntil:instant,
})
const payload = z.object({
  v:z.literal(1), issuer:z.literal('tessaras-simulation'), audience:z.literal('yls-simulation'),
  ...scope, issuedAt:instant, service:z.literal('CASS'), source:z.literal('customer-owned'),
  selection:z.array(mapping.pick({ref:true,revision:true})).min(1).max(pilotValidationPolicy.maxFresh),
  rows:z.array(verified).max(pilotValidationPolicy.maxFresh),
}).strict()
const receipt = z.object({
  payload, signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/),
}).strict()

// These are trusted local fixtures. Neither a request body nor the partner
// can establish this scope, supply the verification key or approve a spend.
export const expectedSelection = z.object({
  ...scope, rows:z.array(mapping).min(1).max(pilotValidationPolicy.maxFresh),
}).strict()
export type ExpectedSelection = z.infer<typeof expectedSelection>
export type VerificationRow = z.infer<typeof verified>
export type Coverage = { outcome:'hold'|'reuse'|'fresh'; fresh:number; reused:number }

export function timely(validatedAt:number, now:number, mailAt:number) {
  return Number.isSafeInteger(validatedAt) && instant.safeParse(now).success && instant.safeParse(mailAt).success &&
    validatedAt > 0 && validatedAt <= now && now <= mailAt && validatedAt > Date.parse(sinceValidation(mailAt))
}

export function unavailable():Coverage {
  return { outcome:'hold', fresh:0, reused:0 }
}

export function coverage(total:number, reused:number):Coverage {
  return { outcome:total === reused ? 'reuse' : 'hold', fresh:total-reused, reused }
}

/**
 * Compare one single-use challenge against a fresh, server-side selection.
 * No missing, expired or contradictory statement may trigger a new job.
 * The only supported v1 verdict is an applied, confirmed, current CASS result.
 */
export function verifyStatement(
  statement:unknown, verificationKey:KeyObject, expected:ExpectedSelection, now:number,
):ReadonlyMap<string,VerificationRow> | null {
  if (process.env.NODE_ENV === 'production' || verificationKey.type !== 'public' ||
    verificationKey.asymmetricKeyType !== 'ed25519' || !instant.safeParse(now).success) return null
  const context = expectedSelection.safeParse(expected)
  const received = receipt.safeParse(statement)
  if (!context.success || !received.success) return null
  const { payload:proof, signature } = received.data
  const bytes = Buffer.from(signature,'base64url')
  if (bytes.toString('base64url') !== signature ||
    !verify(null,Buffer.from(JSON.stringify(proof)),verificationKey,bytes)) return null
  const selection = context.data
  if (proof.link !== selection.link || proof.team !== selection.team || proof.owner !== selection.owner ||
    proof.draft !== selection.draft || proof.revision !== selection.revision ||
    proof.mailAt !== selection.mailAt || proof.challenge !== selection.challenge ||
    now < proof.issuedAt || now - proof.issuedAt >= 60_000) return null
  const rows = new Map(selection.rows.map(row=>[row.ref,row]))
  // The issuer must affirm the entire selection even when it has no usable
  // results. A partial reply cannot make unrelated rows eligible for spend.
  if (rows.size !== selection.rows.length || proof.selection.length !== rows.size) return null
  const signed = new Set<string>()
  for (const row of proof.selection) {
    if (signed.has(row.ref) || row.revision !== rows.get(row.ref)?.revision) return null
    signed.add(row.ref)
  }
  const results = new Map<string,VerificationRow>()
  for (const result of proof.rows) {
    const row = rows.get(result.ref)
    if (!row?.zip4 || row.revision !== result.revision || results.has(result.ref) ||
      result.validatedAt > proof.issuedAt || proof.mailAt >= result.validUntil ||
      !timely(result.validatedAt,now,proof.mailAt)) return null
    results.set(result.ref,result)
  }
  return results
}
