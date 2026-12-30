import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { ReconciliationDashboard } from '@/components/admin/reconciliation/dashboard'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { localApp } from '@/lib/reconciliation/http'
import { createServerClient } from '@/utils/supabase/server'

export default async function AdminReconciliationPage() {
  if (!localApp(await headers())) notFound()
  // The enclosing admin layout checks the platform role. Backup rehearsals remain deferred.
  const supabase = await createServerClient()
  const { data:{ user }, error } = await supabase.auth.getUser()
  if (error || !user || matchesBackup(user)) notFound()
  return <ReconciliationDashboard />
}
