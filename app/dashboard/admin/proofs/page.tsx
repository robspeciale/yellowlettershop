import { notFound } from 'next/navigation'
import { ShadowDashboard } from '@/components/admin/proofs/shadow-dashboard'

export default function AdminProofReviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <ShadowDashboard />
}
