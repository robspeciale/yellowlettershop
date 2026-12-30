import type { NextRequest } from 'next/server'
import { readTags } from '@/lib/tags/access'

export const GET = (request: NextRequest) => readTags(request, 'directory')
