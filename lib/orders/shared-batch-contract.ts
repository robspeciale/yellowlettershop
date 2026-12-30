import { z } from 'zod'

const id=z.string().uuid()
const text=z.string().trim().min(1).max(300)
const version=z.number().int().nonnegative().safe()
const pieces=z.number().int().positive().safe()
const orders=z.array(text).min(1)
const operation={operationId:id,reason:text}
const change={...operation,reservationId:id,version}

// A browser can identify a reviewed selection, never supply the orders, owner,
// prices, role, confirmation status or evidence used to accept it.
export const sharedAction=z.discriminatedUnion('action',[
  z.object({action:z.literal('reserve'),...operation,planId:id}).strict(),
  z.object({action:z.literal('transfer'),...change}).strict(),
  z.object({action:z.literal('dissolve'),...change}).strict(),
])

const plan=z.object({
  id,label:text,contributionCents:z.number().int().safe(),
  runs:z.array(z.object({orders,pieces}).strict()).min(1),
}).strict().refine(row=>{
  const members=row.runs.flatMap(run=>run.orders)
  return new Set(members).size===members.length
},'A plan cannot include an order twice.')

const reservation=z.object({
  id,owner:text,version,state:z.enum(['reserved','held','dissolved']),orders,pieces,
  mine:z.boolean(),overdue:z.boolean(),
}).strict()

export const sharedState=z.object({
  staff:text,held:z.boolean(),plans:z.array(plan),reservations:z.array(reservation),
  events:z.array(z.object({
    at:text.refine(value=>Number.isFinite(Date.parse(value))),action:text,staff:text,reference:text,
  }).strict()),
}).strict()

export const sharedReceipt=z.object({message:text}).strict()
export type SharedAction=z.infer<typeof sharedAction>
export type SharedState=z.infer<typeof sharedState>
