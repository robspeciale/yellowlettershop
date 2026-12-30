import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { callerTables } from '@/lib/mailing-lists/paused-routes'

const columns = 'id,user_id,name,company,first_name,last_name,street_address,suite_unit_apt,city,state,zip_code,email,phone,is_default,is_soft_deleted,created_at,updated_at'
const required = z.string().trim().min(1)
const createCard = z.object({
  id: z.string().uuid().toLowerCase(),
  name: required,
  company: z.string().trim().default(''),
  first_name: required,
  last_name: required,
  street_address: required,
  suite_unit_apt: z.string().trim().default(''),
  city: required,
  state: z.string().trim().regex(/^[A-Z]{2}$/),
  zip_code: z.string().trim().regex(/^\d{5}(-\d{4})?$/),
  email: z.string().trim().email(),
  phone: z.string().trim().min(10),
  is_default: z.literal(false).default(false),
}).strict()

const unavailable = () => NextResponse.json({ error: 'Could not confirm your contact cards. Please retry.' }, { status: 503 })
const conflict = () => NextResponse.json({ error: 'Check your saved cards before using this name again.' }, { status: 409 })

// Keep auth failures private too. The table client uses the same credential as withAuth.
function privateRoute(handler: Parameters<typeof withAuth>[0]) {
  const run = withAuth(handler)
  return async (request: NextRequest) => {
    const response = await run(request, undefined)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const GET = privateRoute(async (request, { userId }) => {
  try {
    const db = await callerTables(request)
    // Dashboard grants may expose team cards. An order needs the owner's own saved sender.
    const { data, error } = await db.from('contact_cards').select(columns)
      .eq('user_id', userId).eq('is_soft_deleted', false)
      .order('is_default', { ascending: false }).order('created_at', { ascending: false })
      .abortSignal(request.signal)
    if (error || !Array.isArray(data) || data.some(row => row.user_id !== userId || row.is_soft_deleted !== false)) {
      return unavailable()
    }
    return NextResponse.json(data)
  } catch {
    return unavailable()
  }
})

export const POST = privateRoute(async (request, { userId }) => {
  const body = await request.json().catch(() => null)
  // Switching defaults needs a separate action. Never clear one before a new card exists.
  if (body?.is_default === true) {
    return NextResponse.json({ error: 'Change the default separately in Contact Cards.' }, { status: 409 })
  }
  const parsed = createCard.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check the contact details and retry.' }, { status: 400 })
  }
  const card = { ...parsed.data, user_id: userId }
  try {
    const db = await callerTables(request)
    const find = () => db.from('contact_cards').select(columns)
      .eq('id', card.id).eq('user_id', userId).eq('is_soft_deleted', false)
      .abortSignal(request.signal).maybeSingle()
    const receipt = (row: Record<string, unknown>, status: number) =>
      row.is_soft_deleted === false && Object.entries(card).every(([key, value]) => row[key] === value)
        ? NextResponse.json(row, { status }) : conflict()

    const prior = await find()
    if (prior.error) return unavailable()
    if (prior.data) return receipt(prior.data, 200)

    // A lost reply or concurrent retry can leave the card saved. The primary key
    // protects this attempt. A matching display name alone can never prove success.
    let created = false
    let duplicate = false
    try {
      const { error } = await db.from('contact_cards').insert(card).abortSignal(request.signal)
      created = !error
      duplicate = error?.code === '23505'
    } catch {
      if (request.signal.aborted) return unavailable()
      // Resolve the uncertain insert below, without issuing another write.
    }
    const saved = await find()
    if (saved.error) return unavailable()
    if (!saved.data) return duplicate ? conflict() : unavailable()
    return receipt(saved.data, created ? 201 : 200)
  } catch {
    return unavailable()
  }
})
