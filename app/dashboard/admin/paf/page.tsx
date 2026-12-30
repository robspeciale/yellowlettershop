import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { PafDashboard } from '@/components/admin/paf/dashboard'

export default async function AdminPafPage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  const host = (await headers()).get('host')
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '')) notFound()
  return <PafDashboard />
}
