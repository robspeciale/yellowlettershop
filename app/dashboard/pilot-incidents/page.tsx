import { notFound } from 'next/navigation'
import { BackupIncidents } from '@/components/admin/proofs/backup-incidents'
import { isVerifiedBackup } from '@/lib/fulfillment/pilot-contact'
import { createServerClient } from '@/utils/supabase/server'
import { localShadowEnabled } from '@/lib/fulfillment/shadow-http'
import { headers } from 'next/headers'

export default async function PilotIncidentsPage() {
  if (!localShadowEnabled((await headers()).get('host'))) notFound()
  const client=await createServerClient()
  const {data,error}=await client.auth.getUser()
  if (error || !data.user || !isVerifiedBackup(data.user)) notFound()
  return <BackupIncidents />
}
