import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAdmin } from '@/lib/admin/require-admin';
import { getUserDetail, updateUserStatus, updateUserRole } from '@/lib/admin/user-service';
import { id } from '@/lib/admin/history-contract'
import { invalidRead, missingRecord, withStaffHistory } from '@/lib/admin/history-access'
import { historyHeaders, noCache } from '@/lib/orders/history-page'
import { statuses } from '@/lib/admin/directory-contract'

const updateSchema = z.object({
  status: statuses.optional(),
  previousStatus: statuses.optional(),
  role: z.string().min(1).optional(),
  reason: z.string().max(500).optional(),
}).strict().refine(value => !!(value.status || value.role) && (!value.previousStatus || !!value.status));

export const GET = withStaffHistory(async (_request,url)=>{
  const key=id.safeParse(url.pathname.split('/').at(-1))
  if (!key.success || url.search) return invalidRead()
  const data=await getUserDetail(key.data)
  return data ? NextResponse.json({data}) : missingRecord()
})

export const PATCH = withAdmin(async (request: NextRequest, admin) => {
  const url = new URL(request.url);
  const key = id.safeParse(url.pathname.split('/').at(-1));
  const headers = historyHeaders(request, admin.userId);
  const review = () => NextResponse.json({ error: 'Check the account and activity log before another change.' },
    { status: 409, headers: noCache });
  if (!headers) return review();
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !key.success || url.search) {
    return NextResponse.json({ error: 'Invalid account change.' }, { status: 400, headers });
  }
  const userId = key.data;
  const { status, previousStatus, role, reason } = parsed.data;
  try {
    if (status) await updateUserStatus(userId, status, admin.userId, reason, previousStatus);
    if (role) await updateUserRole(userId, role, admin.userId);
    return NextResponse.json(status ? { success: true, userId, status } : { success: true }, { headers });
  } catch {
    return review();
  }
});
