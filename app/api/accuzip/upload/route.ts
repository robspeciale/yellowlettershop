import { NextRequest } from 'next/server'
import { privateValidation } from '@/lib/orders/validation-auth'
import { createClient } from '@/utils/supabase/service'
import { batchValidateRecords } from '@/lib/api/accuzip/validation'
import { handleValidationRequest } from '@/lib/orders/validation-request'

// Leave time to persist the result after the 150-second provider deadline.
export const maxDuration = 180

export const POST = privateValidation((req: NextRequest, { userId }) =>
  handleValidationRequest(req, userId, createClient, batchValidateRecords)
)
