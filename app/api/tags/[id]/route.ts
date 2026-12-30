import type { NextRequest } from 'next/server'
import { pausedTagAction, writeTag } from '@/lib/tags/access'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return writeTag(request, id)
}

// A tag can be linked by ID on lists and by name in media. No safe unlink
// operation exists for both representations in one transaction.
export const DELETE = pausedTagAction
