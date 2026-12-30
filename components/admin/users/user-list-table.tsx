'use client'

import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { DirectoryProfile } from '@/lib/admin/directory-contract'
import { displayDate } from '@/lib/admin/history-contract'

const statusLabel = { active: 'Active', suspended: 'Suspended', banned: 'Banned' }
const roleLabel = { user: 'User', admin: 'Admin', super_admin: 'Super admin' }

export function UserListTable({ users }: { users: DirectoryProfile[] }) {
  return (
    <Table aria-label="User profiles" className="block sm:table">
      <TableHeader className="sr-only sm:not-sr-only">
        <TableRow>
          <TableHead scope="col">Name</TableHead>
          <TableHead scope="col">Role</TableHead>
          <TableHead scope="col">Status</TableHead>
          <TableHead scope="col">Joined</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="block sm:table-row-group">
        {users.map(user => {
          const name = user.full_name?.trim() ||
            [user.first_name?.trim(), user.last_name?.trim()].filter(Boolean).join(' ') || 'Name unavailable'
          const status = user.account_status
          return (
            <TableRow key={user.user_id} className="grid grid-cols-2 gap-2 p-4 sm:table-row sm:p-0">
              <TableCell className="col-span-2 min-w-0 p-0 sm:max-w-xs sm:p-4">
                <Link href={'/dashboard/admin/users/' + user.user_id} prefetch={false}
                  className="block break-words rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">
                  {name}
                  <span className="block break-all font-mono text-xs font-normal text-muted-foreground">
                    {user.user_id}
                  </span>
                </Link>
              </TableCell>
              <TableCell className="p-0 sm:p-4">
                <span className="block text-xs text-muted-foreground sm:hidden">Role</span>
                {roleLabel[user.role]}
              </TableCell>
              <TableCell className="p-0 sm:p-4">
                <span className="block text-xs text-muted-foreground sm:hidden">Status</span>
                <Badge variant={status === 'active' ? 'secondary' : 'outline'}>
                  {status ? statusLabel[status] : 'Unavailable'}
                </Badge>
              </TableCell>
              <TableCell className="col-span-2 p-0 sm:p-4">
                <span className="text-muted-foreground sm:hidden">Joined </span>
                {displayDate(user.created_at)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
