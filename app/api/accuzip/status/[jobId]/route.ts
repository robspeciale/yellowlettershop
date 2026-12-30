import { createClient } from '@/utils/supabase/service'
import { privateValidation } from '@/lib/orders/validation-auth'
import { reviewStatus } from '@/lib/orders/validation-review'

type Params = { params: Promise<{ jobId: string }> }

export const GET = privateValidation<Params>(async (request, { userId }, { params }) =>
  reviewStatus(request, userId, (await params).jobId, createClient))
