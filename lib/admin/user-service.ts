import { createServiceClient } from '@/utils/supabase/service';
import { logAdminAction } from './audit-logger';
import { id } from './history-contract'
import { hasAccount, verifiedAccount } from './account-profile'
import { creditHistory } from './credit-history'
export { getUserDetail } from './account-history';
export { listUsers } from './user-directory'

export async function updateUserStatus(
  userId: string,
  status: 'active' | 'suspended' | 'banned',
  actorId: string,
  reason?: string,
  previousStatus?: 'active' | 'suspended' | 'banned'
): Promise<void> {
  const supabase = createServiceClient();
  if (!await verifiedAccount(supabase, userId)) throw new Error('Unverified account');
  const { data: existing, error: readError } = await supabase
    .from('user_profiles')
    .select('user_id,account_status')
    .eq('user_id', userId)
    .single();
  if (readError || existing?.user_id !== userId || !existing.account_status ||
      (previousStatus !== undefined && existing.account_status !== previousStatus)) {
    throw new Error('Refresh the account');
  }

  const { data, error } = await supabase
    .from('user_profiles')
    .update({ account_status: status, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('account_status', existing.account_status)
    .select('user_id,account_status')
    .single();
  if (error || data?.user_id !== userId || data.account_status !== status) {
    throw new Error('Status change unconfirmed');
  }

  await logAdminAction({
    actorId,
    action: 'user_status_changed',
    targetType: 'user',
    targetId: userId,
    oldValue: { status: existing?.account_status },
    newValue: { status, reason },
  });
}

export async function updateUserRole(
  userId: string,
  role: string,
  actorId: string
): Promise<void> {
  const supabase = createServiceClient();

  const { data: existing } = await supabase
    .from('user_profiles')
    .select('role')
    .eq('user_id', userId)
    .single();

  const { error } = await supabase
    .from('user_profiles')
    .update({ role, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  if (error) throw new Error(`Failed to update role: ${error.message}`);

  // Also update user metadata so middleware can read role from JWT
  await supabase.auth.admin.updateUserById(userId, {
    user_metadata: { role },
  });

  await logAdminAction({
    actorId,
    action: 'user_role_changed',
    targetType: 'user',
    targetId: userId,
    oldValue: { role: existing?.role },
    newValue: { role },
  });
}

export async function resetUserPassword(
  userId: string,
  actorId: string
): Promise<void> {
  const supabase = createServiceClient();

  // Get email from auth system (not user_profiles — that table has no email column)
  const account = await supabase.auth.admin.getUserById(userId);
  const authUser = account.data?.user
  if (account.error || authUser?.id !== userId || !authUser.email) throw new Error('Account unavailable');

  // Generating a recovery link does not furnish an email delivery receipt.
  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'recovery',
    email: authUser.email,
  });

  if (error || data.user?.id !== userId || data.user.email !== authUser.email ||
      data.properties?.verification_type !== 'recovery' || !data.properties.action_link) {
    throw new Error('Recovery request unconfirmed');
  }

  await logAdminAction({
    actorId,
    action: 'user_password_reset',
    targetType: 'user',
    targetId: userId,
  });
}

export async function addUserNote(
  userId: string,
  content: string,
  authorId: string
): Promise<Record<string, unknown>> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('user_notes')
    .insert({ user_id: userId, author_id: authorId, content })
    .select('id,user_id,author_id,content')
    .single();

  if (error || !id.safeParse(data?.id).success || data?.user_id !== userId || data.author_id !== authorId || data.content !== content) {
    throw new Error('Note unconfirmed')
  }

  await logAdminAction({
    actorId: authorId,
    action: 'user_note_added',
    targetType: 'user',
    targetId: userId,
  });

  return { id: data.id, user_id: data.user_id };
}

// Retain the legacy balance helper for server readers. A missing account or
// incomplete journal must never supply an opening balance for a new entry.
export async function getUserCreditBalance(userId: string): Promise<number> {
  const db = createServiceClient()
  if (!await hasAccount(db, userId)) throw Error('Account unavailable')
  const checked = await creditHistory(db, userId)
  if (!checked || checked.hold==='receipt') throw Error('Credit history unavailable')
  return checked.balance
}
