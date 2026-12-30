'use client'

import { useEffect, useRef, useState } from 'react'
import { useListSession } from '@/components/mailing-list-manager/private-list-session'
import { useMailingListFunctions } from '@/hooks/use-mailing-list-functions'
import type { EditingRecord } from '@/types/mailing-records'
import type { ListManager } from './useMailingListManager'

interface CampaignUsage {
  id: string
  orderId: string
  mailedDate: string
}

type Name = { id: string; value: string; version: string }
type Exclusion = { target: Change; status: 'doNotContact' | 'returnedMail' }
type Change = {
  id: string
  type: 'list' | 'record'
  version: string
  parent?: { id: string; version: string }
}

export function useListActions(manager: ListManager) {
  const { signal } = useListSession()
  const operations = useMailingListFunctions()
  const { selectedList, lists, records, visible, refreshLists, viewMode } = manager
  const [exclusion, setExclusion] = useState<Exclusion | null>(null)
  const [campaign, setCampaign] = useState<{
    title: string; items: CampaignUsage[]; directory: ListManager['lists']; page: string
  }>()
  const [editingName, setEditingName] = useState<Name | null>(null)
  const [editingRecord, setEditingRecord] = useState<EditingRecord | null>(null)
  const [recordChange, setRecordChange] = useState<Change | null>(null)
  const [review, setReview] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const page = JSON.stringify(visible.map(row => row.id))
  const validCampaign = campaign?.directory === lists && campaign.page === page
  const currentName = editingName && viewMode === 'lists' &&
    visible.some(row => row.id === editingName.id) &&
    lists.some(row => row.id === editingName.id && row.updated_at === editingName.version)
  // A dialog may outlive the table while filters or permissions refresh.
  // Never restore an old title or an edit if its target returns later.
  useEffect(() => {
    if (campaign && !validCampaign) setCampaign(undefined)
    if (editingName && !currentName) {
      setEditingName(null)
      setNotice('This list changed or left the results. Review the list before renaming it.')
    }
  }, [campaign, validCampaign, editingName, currentName])

  const current = () => mounted.current && !signal.aborted
  const list = (id: string) => lists.find(item => item.id === id)
  const record = (id: string) => records.find(row => row.id === id &&
    (!selectedList || row.mailing_list_id === selectedList.id))

  function begin(id: string, type: Change['type']) {
    if (!current() || review || pending.current || !visible.some(item => item.id === id)) return
    const row = type === 'record' ? record(id) : undefined
    const parent = row ? list(row.mailing_list_id) : undefined
    const item = type === 'record' ? row : list(id)
    if (!item?.updated_at || (type === 'record' &&
      (row?.status !== 'active' || !parent?.is_active || !parent.updated_at))) {
      setNotice('This entry is protected or out of date. Check exclusions before changing the list.')
      return
    }
    setNotice('')
    return { id, type, version: item.updated_at,
      parent: parent?.updated_at ? { id: parent.id, version: parent.updated_at } : undefined,
    }
  }

  // Never restore a copy of an old page on failure. A response to a
  // previous view must not replace the active list or populate a new login.
  async function change(target: Change, field: string, value: string) {
    if (!current() || pending.current || review) return
    pending.current = true
    setBusy(true)
    setEditingRecord(null)
    setEditingName(null)
    setRecordChange(null)
    setNotice('')
    try {
      const { id, type, version } = target
      if (!version || !visible.some(item => item.id === id)) throw Error('Entry unavailable')
      if (type === 'list') {
        const item = list(id)
        if (viewMode !== 'lists' || item?.updated_at !== version) throw Error('List changed')
        if (field !== 'name') throw Error('Invalid list edit')
        await operations.rename(item, value)
      } else {
        const row = record(id)
        const parent = target.parent && list(target.parent.id)
        if (viewMode !== 'records' || row?.updated_at !== version || !parent ||
            parent.updated_at !== target.parent?.version || row.mailing_list_id !== parent.id) {
          throw Error('Record changed')
        }
        await operations.edit(row, parent, field, value)
      }
      if (!current()) return
      if (!await refreshLists()) throw Error('Refresh unavailable')
    } catch {
      if (current()) setReview(true)
    } finally {
      pending.current = false
      if (current()) setBusy(false)
    }
  }

  async function checkSavedList() {
    if (!current() || !review || pending.current) return
    pending.current = true
    setBusy(true)
    try {
      if (!await refreshLists()) throw Error('Saved list unavailable')
      if (current()) {
        if (viewMode === 'records') manager.refreshRecords()
        setReview(false)
        setNotice('')
      }
    } catch {
      if (current()) setNotice('We could not reload this list. Please check again.')
    } finally {
      pending.current = false
      if (current()) setBusy(false)
    }
  }

  return {
    notice, setNotice, busy, review, checkSavedList,
    editingName: currentName ? editingName : null, setEditingName,
    onNameEdit(id: string, value: string) {
      const item = begin(id, 'list')
      if (item) setEditingName({ id, value, version: item.version })
    },
    saveNameEdit() {
      if (editingName) void change({ id: editingName.id, type: 'list', version: editingName.version }, 'name', editingName.value)
    },
    editingRecord, setEditingRecord,
    onRecordFieldEdit(id: string, field: string, value: string) {
      const item = begin(id, 'record')
      if (item) { setRecordChange(item); setEditingRecord({ id, field, value }) }
    },
    saveRecordFieldEdit() {
      if (!editingRecord || editingRecord.id !== recordChange?.id) return
      void change(recordChange, editingRecord.field, editingRecord.value)
    },
    exclusion, setExclusion,
    onUpdateRecordStatus(id: string, status: string) {
      if (status !== 'doNotContact' && status !== 'returnedMail') return
      const target = begin(id, 'record')
      if (target) setExclusion({ target, status })
    },
    confirmExclusion() {
      if (!exclusion || pending.current) return
      setExclusion(null)
      void change(exclusion.target, 'status', exclusion.status)
    },
    campaign: validCampaign ? campaign : undefined, setCampaign,
    onOpenCampaignModal: (items: CampaignUsage[], title: string) => setCampaign({ items, title, directory: lists, page }),
  }
}
