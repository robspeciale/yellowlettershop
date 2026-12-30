import { NextResponse } from 'next/server'
import { directoryFilters } from '@/lib/admin/directory-contract'
import { invalidRead, withStaffHistory } from '@/lib/admin/history-access'
import { listUsers } from '@/lib/admin/user-directory'

export const GET = withStaffHistory(async (_request, { searchParams }) => {
  const filters = directoryFilters.safeParse(Object.fromEntries(searchParams))
  if (!filters.success || new Set(searchParams.keys()).size !== searchParams.size) return invalidRead()
  return NextResponse.json(await listUsers(filters.data))
})
