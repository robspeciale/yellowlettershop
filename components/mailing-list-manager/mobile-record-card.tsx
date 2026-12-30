'use client'

import { Badge } from '@/components/ui/badge'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { formatDate } from '@/lib/utils'
import type { MailingRecordUI, TagOption } from '@/types/mailing-records'

interface MobileRecordCardProps {
  record: Partial<MailingRecordUI> & {
    id: string
    listName?: string
    createdDate?: string
    createdBy?: string
    modifiedDate?: string
  }
  onDelete?: (id: string) => void
  onAddTag?: (listId: string, tagId: string) => void
  onRemoveTag?: (listId: string, tagId: string) => void
  onUpdateStatus?: (id: string, status: 'active' | 'doNotContact' | 'returnedMail') => void
  onFieldEdit?: (id: string, field: string, value: string) => void
  onOpenCampaignModal?: (campaigns: MailingRecordUI['campaigns'], title: string) => void
  isSelected?: boolean
  onToggleSelect?: (id: string) => void
  availableTags?: TagOption[]
}

// A legacy card has no verified edit session. Keep its label and full unit
// address visible, without offering to reactivate or change a saved row.
export function MobileRecordCard({ record, onOpenCampaignModal, isSelected, onToggleSelect }: MobileRecordCardProps) {
  const [nameFormat] = useLocalStorage<'lastFirst' | 'firstLast'>('table-name-format-mailing-records', 'lastFirst')
  const name = nameFormat === 'lastFirst'
    ? [record.lastName, record.firstName].filter(Boolean).join(', ')
    : [record.firstName, record.lastName].filter(Boolean).join(' ')
  const campaigns = record.campaigns ?? []
  const created = record.createdDate || record.createdAt
  const modified = record.modifiedDate || record.modifiedAt
  const status = record.status === 'doNotContact' ? 'Do Not Contact'
    : record.status === 'returnedMail' ? 'Returned Mail'
    : record.status === 'active' ? 'Active' : 'Status needs review'
  return (
    <div className="mb-4 space-y-3 break-words rounded-lg border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {record.status === 'active' && isSelected !== undefined && onToggleSelect && (
          <input type="checkbox" aria-label={'Select ' + (name || 'record')}
            checked={isSelected} onChange={() => onToggleSelect(record.id)} />
        )}
        <h3 className="text-lg font-medium">{name || 'Unnamed record'}</h3>
        <Badge variant="outline">{status}</Badge>
      </div>
      <p className="text-muted-foreground">{record.listName}</p>
      <div>
        <p>{[record.address, record.addressLine2].filter(Boolean).join(' ')}</p>
        <p>{[record.city, record.state, record.zipCode].filter(Boolean).join(' ')}</p>
      </div>
      <dl className="space-y-1">
        <div><dt className="text-muted-foreground">Created</dt>
          <dd>{created ? formatDate(created) : 'Unknown'} {record.createdBy}</dd></div>
        <div><dt className="text-muted-foreground">Modified</dt>
          <dd>{modified ? formatDate(modified) : 'Unknown'} {record.modifiedBy}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-1">
        {record.tags?.map(tag => <Badge key={tag.id} variant="outline">{tag.name}</Badge>)}
      </div>
      {campaigns.length && onOpenCampaignModal ? (
        <button type="button" className="underline" onClick={() => onOpenCampaignModal(campaigns, 'Linked campaigns')}>
          View linked campaigns
        </button>
      ) : <p>Mailing history is unverified.</p>}
      <p className="text-muted-foreground">Use the Mailing List Manager to change a record.</p>
    </div>
  )
}
