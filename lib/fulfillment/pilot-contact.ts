import { z } from 'zod'
import type { User } from '@supabase/supabase-js'

// Local incident simulations only. Never infer an admin or production role from this contact.
export function matchesBackup(user:Pick<User,'email'>) {
  const configured=z.string().trim().email().safeParse(process.env.YLS_PILOT_BACKUP_EMAIL)
  return configured.success && user.email?.trim().toLowerCase()===configured.data.toLowerCase()
}

export function isVerifiedBackup(user:Pick<User,'email'|'email_confirmed_at'|'is_anonymous'>) {
  return !user.is_anonymous && !!user.email_confirmed_at && Number.isFinite(Date.parse(user.email_confirmed_at)) &&
    matchesBackup(user)
}
