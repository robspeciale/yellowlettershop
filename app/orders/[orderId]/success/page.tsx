import { redirect } from 'next/navigation'
import { z } from 'zod'

// A bookmarked URL cannot confirm a purchase. The regular order page verifies
// the signed-in owner and loads the current order before showing its status.
export default async function OrderSuccessPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = z.string().uuid().safeParse((await params).orderId)
  redirect(id.success ? '/orders/' + id.data.toLowerCase() : '/dashboard/orders')
}
