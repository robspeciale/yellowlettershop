import { createClient } from '@/utils/supabase/service'
import { privateValidation } from '@/lib/orders/validation-auth'
import { reviewValidation } from '@/lib/orders/validation-review'

type Params = { params: Promise<{ jobId: string }> }

const read = privateValidation<Params>(async (request, { userId }, { params }) =>
  reviewValidation(request, userId, (await params).jobId, createClient))

export const GET = read
// POST carries private input rows in the body. It performs no writes.
export const POST = read
