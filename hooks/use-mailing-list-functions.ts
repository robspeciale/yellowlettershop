'use client'

import { useListSession } from '@/components/mailing-list-manager/private-list-session'
import { getDbFieldName } from '@/lib/mappers/mailingListRecords'
import {
  updateMailingList, updateMailingListRecord,
} from '@/lib/supabase/mailing-lists'
import type { DirectoryList, DirectoryRecord } from '@/lib/mailing-lists/manager-rows'

const editable = new Set(['firstName', 'lastName', 'address', 'city', 'state', 'zipCode', 'phone', 'email'])

export function useMailingListFunctions() {
  const scope = useListSession()
  const listEdit = (list: DirectoryList) => {
    if (!list.updated_at || !list.is_active) throw Error('List changed')
    return { ...scope, version: list.updated_at }
  }
  const recordEdit = (row: DirectoryRecord, parent: DirectoryList) => {
    if (!row.updated_at || !row.mailing_list_id || row.status !== 'active') throw Error('Record unavailable')
    if (!parent.updated_at || !parent.is_active || parent.id !== row.mailing_list_id) throw Error('List unavailable')
    return { ...scope, version: row.updated_at, listId: parent.id, listVersion: parent.updated_at }
  }
  return {
    rename(list: DirectoryList, name: string) {
      if (!name.trim()) throw Error('Name required')
      return updateMailingList(list.id, { name: name.trim() }, listEdit(list))
    },
    edit(row: DirectoryRecord, parent: DirectoryList, field: string, value: string) {
      if (!editable.has(field) && !(field === 'status' && ['doNotContact', 'returnedMail'].includes(value))) {
        throw Error('Unsupported change')
      }
      return updateMailingListRecord(row.id, { [getDbFieldName(field)]: value }, recordEdit(row, parent))
    },
  }
}
