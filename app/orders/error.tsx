'use client'

import { ErrorBoundaryFallback } from '@/components/shared/error-boundary-fallback'

export default function OrdersError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <ErrorBoundaryFallback
      error={error}
      reset={reset}
      title="There was a problem with your order"
      description="Something interrupted your order. Check your order history and payment status before trying again."
      homeHref="/dashboard/orders"
      homeLabel="View my orders"
    />
  )
}
