import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { ProviderError } from '@/lib/api/accuzip/direct-mail'

type Stage = 'uploaded' | 'requested' | 'confirmed'
export type Progress = (stage: Stage, id: string) => Promise<void>
type Receipt = { job_id: string; stage: string; provider_job: string | null; created_at: string }
const previous = { uploaded: 'reserved', requested: 'uploaded', confirmed: 'requested' }

export function validationReceipt(db: SupabaseClient, userId: string, fingerprint: string) {
  const key = { owner_id: userId, fingerprint }
  const table = () => db.from('validation_receipts')
  return {
    async pending(): Promise<Receipt | null> {
      const { data, error } = await table().select('job_id,stage,provider_job,created_at')
        .match(key).in('stage', ['reserved','uploaded','requested','confirmed']).maybeSingle()
      if (error) throw new ProviderError('receipt')
      return data
    },
    async reserve(jobId: string) {
      const created = await table().insert({ ...key, job_id: jobId }).select('job_id').single()
      if (created.error || !created.data) throw new ProviderError('receipt')
    },
    report(jobId: string): Progress {
      return async (stage, id) => {
        const provider = z.string().uuid().parse(id)
        let query = table().update({ stage, provider_job: provider, updated_at: new Date().toISOString() })
          .match({ ...key, job_id: jobId, stage: previous[stage] })
        query = stage === 'uploaded' ? query.is('provider_job', null) : query.eq('provider_job', provider)
        const saved = await query.select('job_id').single()
        if (saved.error || !saved.data) throw new ProviderError('receipt')
      }
    },
    async complete(jobId: string, provider?: string) {
      const saved = await table().update({ stage: 'completed', updated_at: new Date().toISOString() })
        .match({ ...key, job_id: jobId, stage: 'confirmed', ...(provider && { provider_job: provider }) })
        .select('job_id').single()
      if (saved.error || !saved.data) throw new ProviderError('receipt')
    },
  }
}
