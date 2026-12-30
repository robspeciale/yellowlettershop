import type { NextRequest } from 'next/server'
import { readTags, writeTag } from '@/lib/tags/access'

export const GET = (request: NextRequest) => readTags(request, 'list')
export const POST = (request: NextRequest) => writeTag(request)
