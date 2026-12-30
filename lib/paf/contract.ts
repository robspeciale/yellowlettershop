import { z } from 'zod'

const token = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const ref = z.string().uuid()
const revision = z.number().int().positive().safe()
const date = z.string().datetime().nullable()
const field = z.string().trim().max(120)
export const detailsSchema = z.object({
  company: field, firstName: field, lastName: field, title: field, email: field,
  street: field, city: field, state: field, zip: field, phone: field, naics: field,
}).strict()
export type OwnerDetails = z.infer<typeof detailsSchema>

const status = z.enum(['needs_details','ready','pending','verified','review','expired','revoked'])
export const viewSchema = z.object({
  ref, revision, status, nextAction: z.string().min(1).max(160), verifiedAt: date, expiresAt: date,
}).strict()
export type PafView = z.infer<typeof viewSchema>
export const allowSchema = z.object({
  decision:z.literal('allow'), revision, pafId:z.string().regex(/^SIM-[A-F0-9]{16}$/),
}).strict()
export const inputs = {
  request:z.object({key:token,ownerRef:token,details:detailsSchema}).strict(),
  status:z.object({ref}).strict(),
  revoke:z.object({ref,key:token}).strict(),
  verify:z.object({ref,revision,ownerRef:token,job:token,attempt:token,key:token}).strict(),
}
export type PafClient = {
  [K in keyof typeof inputs]: (input:z.infer<typeof inputs[K]>) =>
    Promise<K extends 'verify' ? z.infer<typeof allowSchema> : PafView>
}
const action = z.enum(['link','claim','begin','sent','uncertain','resolve','check','approve','withdraw','renew'])
export type StaffAction = z.infer<typeof action>
export const staffCommand = z.object({ref,revision,action}).strict()
export type Command = z.infer<typeof staffCommand>
export const actorSchema = z.string().regex(/^staff-[a-z0-9]{1,24}$/)
const row = z.object({
  ref,revision,status,app:z.enum(['yls','tessaras']),scope:token,supplier:token,details:detailsSchema.nullable(),
  assignee:actorSchema.nullable(),sentAt:date,lastCheck:date,expiresAt:date,
  nextAction:z.string(),actions:z.array(action),reason:z.string().nullable(),
}).strict()
export const staffQueueSchema = z.object({
  rows:z.array(row), paused:z.boolean(), actor:actorSchema,
}).strict()
export type StaffRow = z.infer<typeof row>
export type StaffQueue = z.infer<typeof staffQueueSchema>
