import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import type { MailingList } from '@/types/supabase'
import type { CreateMailingListPayload } from '@/lib/supabase/mailing-lists'

export const createMailingList: (list: CreateMailingListPayload) => Promise<MailingList> = blockListChange
