'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Ban, MailX, X } from 'lucide-react';
import { TagsDropdown } from '../tags-dropdown';
import { CampaignUsageTooltip } from '../campaign-usage-tooltip';
import type { MailingRecordUI } from '@/types/mailing-records';

interface CampaignTooltipShape {
  id: string;
  name?: string;
  orderId: string;
  mailedDate: string;
}

interface EditingRecord {
  id: string;
  field: string;
  value: string;
}

export interface RecordCellProps {
  record: MailingRecordUI;
  onUpdateStatus: (
    id: string,
    status: 'active' | 'doNotContact' | 'returnedMail'
  ) => void;
  onAddTag: (listId: string, tagId: string) => void;
  onRemoveTag: (listId: string, tagId: string) => void;
  onRecordFieldEdit: (id: string, field: string, value: string) => void;
  editingRecord: { id: string; field: string; value: string } | null;
  saveRecordFieldEdit: () => void;
  setEditingRecord: (
    value: EditingRecord | null
  ) => void;
  availableTags: { id: string; name: string }[];
  onOpenCampaignModal: (campaigns: CampaignTooltipShape[], title: string) => void;
}

export function ActionsCell({
  record,
  onUpdateStatus,
}: {
  record: MailingRecordUI;
  onUpdateStatus: (
    id: string,
    status: 'active' | 'doNotContact' | 'returnedMail'
  ) => void;
}) {
  const name = [record.firstName, record.lastName].filter(Boolean).join(' ')
  const location = [record.address, record.addressLine2, record.city, record.state, record.zipCode].filter(Boolean).join(' ')
  const recipient = name || location || 'Unnamed record'
  const label = name && location ? name + ', ' + location : recipient
  const protection = record.status === 'doNotContact' ? 'Do Not Contact'
    : record.status === 'returnedMail' ? 'Returned Mail' : 'Status needs review'
  const actions = [
    { title: 'Mark as Do Not Contact', icon: Ban, run: () => onUpdateStatus(record.id, 'doNotContact') },
    { title: 'Mark as Returned Mail', icon: MailX, run: () => onUpdateStatus(record.id, 'returnedMail') },
  ]
  return (
    <div className="space-y-1 whitespace-normal break-words">
      <div className="max-w-[180px] text-sm font-medium">
        {recipient}
        {name && location && <p className="text-xs font-normal text-muted-foreground">{location}</p>}
      </div>
      {record.status !== 'active' ? (
        <span className="text-sm font-medium">{protection}</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          <TooltipProvider>
            {actions.map(({ title, icon: Icon, run }) => (
              <Tooltip key={title}>
                <TooltipTrigger asChild>
                  <Button type="button" className="yellow-hover-button" size="sm" variant="outline"
                    onClick={run} aria-label={title + ' for ' + label}>
                    <Icon className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{title}</TooltipContent>
              </Tooltip>
            ))}
          </TooltipProvider>
        </div>
      )}
    </div>
  )
}

export function TagsCell({
  record,
  onAddTag,
  onRemoveTag,
  availableTags,
}: {
  record: MailingRecordUI;
  onAddTag: (listId: string, tagId: string) => void;
  onRemoveTag: (listId: string, tagId: string) => void;
  availableTags: { id: string; name: string }[];
}) {
  return (
    <div className='flex flex-wrap gap-1 items-center'>
      {record.tags.map((tag: { id: string; name: string }, index: number) => (
        <Badge
          key={`${record.id}-${tag.id}-${index}`}
          variant='outline'
          className='flex items-center gap-1'
        >
          {tag.name}
          <button
            onClick={() => onRemoveTag(record.id, tag.id)}
            className='text-muted-foreground hover:text-foreground'
          >
            <X className='h-3 w-3' />
          </button>
        </Badge>
      ))}
      <TagsDropdown
        listId={record.listId}
        currentTags={record.tags}
        availableTags={availableTags}
        onAddTag={(tagId) => onAddTag(record.id, tagId)}
      />
    </div>
  );
}

export function CampaignsCell({
  record,
  onOpenCampaignModal,
}: {
  record: MailingRecordUI;
  onOpenCampaignModal: (
    campaigns: CampaignTooltipShape[],
    title: string
  ) => void;
}) {
  // Normalize campaign objects to the shape expected by CampaignUsageTooltip
  const campaigns: CampaignTooltipShape[] = Array.isArray(record?.campaigns)
    ? record.campaigns.map((c) => ({
        id: String(c?.id ?? ''),
        name: c?.name,
        orderId: '',
        mailedDate: '',
      })).filter(c => c.id)
    : [];

  return (
    <CampaignUsageTooltip
      campaigns={campaigns}
      onOpenModal={onOpenCampaignModal}
      title={'Campaign Usage'}
      isList={false}
    />
  );
}

// Extract duplicated editing logic into a reusable component
const EditableField = ({
  record,
  field,
  value,
  editingRecord,
  onRecordFieldEdit,
  setEditingRecord,
  saveRecordFieldEdit,
  className,
  suffix = '',
}: {
  record: MailingRecordUI;
  field: string;
  value: string;
  editingRecord: { id: string; field: string; value: string } | null;
  onRecordFieldEdit: (id: string, field: string, value: string) => void;
  setEditingRecord: (value: { id: string; field: string; value: string } | null) => void;
  saveRecordFieldEdit: () => void;
  className?: string;
  suffix?: string;
}) => {
  if (record.status !== 'active') return <span>{value}{suffix}</span>
  return editingRecord && editingRecord.id === record.id && editingRecord.field === field ? (
    <Input aria-label={'Edit ' + field}
      value={editingRecord.value}
      onChange={(e) => setEditingRecord({ ...editingRecord, value: e.target.value })}
      onBlur={saveRecordFieldEdit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') saveRecordFieldEdit()
        if (e.key === 'Escape') setEditingRecord(null)
      }}
      autoFocus
      className={className || "w-24 h-8"}
    />
  ) : (
    <button type="button" aria-label={'Edit ' + field + ' for ' + (record.firstName + ' ' + record.lastName).trim()}
      className="cursor-pointer text-left hover:underline"
      onClick={() => onRecordFieldEdit(record.id, field, value)}
    >
      {value || '—'}{suffix}
    </button>
  )
}

export function EditableNameCell({
  record,
  nameFormat,
  editingRecord,
  onRecordFieldEdit,
  setEditingRecord,
  saveRecordFieldEdit,
}: {
  record: MailingRecordUI
  nameFormat: 'lastFirst' | 'firstLast'
  editingRecord: { id: string; field: string; value: string } | null
  onRecordFieldEdit: (id: string, field: string, value: string) => void
  setEditingRecord: (value: { id: string; field: string; value: string } | null) => void
  saveRecordFieldEdit: () => void
}) {
  return (
    <div className="flex gap-1">
      {nameFormat === 'lastFirst' ? (
        <>
          <EditableField
            record={record}
            field="lastName"
            value={record.lastName}
            editingRecord={editingRecord}
            onRecordFieldEdit={onRecordFieldEdit}
            setEditingRecord={setEditingRecord}
            saveRecordFieldEdit={saveRecordFieldEdit}
            suffix="," 
          />
          <EditableField
            record={record}
            field="firstName"
            value={record.firstName}
            editingRecord={editingRecord}
            onRecordFieldEdit={onRecordFieldEdit}
            setEditingRecord={setEditingRecord}
            saveRecordFieldEdit={saveRecordFieldEdit}
          />
        </>
      ) : (
        <>
          <EditableField
            record={record}
            field="firstName"
            value={record.firstName}
            editingRecord={editingRecord}
            onRecordFieldEdit={onRecordFieldEdit}
            setEditingRecord={setEditingRecord}
            saveRecordFieldEdit={saveRecordFieldEdit}
          />
          <EditableField
            record={record}
            field="lastName"
            value={record.lastName}
            editingRecord={editingRecord}
            onRecordFieldEdit={onRecordFieldEdit}
            setEditingRecord={setEditingRecord}
            saveRecordFieldEdit={saveRecordFieldEdit}
          />
        </>
      )}
    </div>
  )
}

export function EditableTextCell({
  record,
  field,
  value,
  editingRecord,
  onRecordFieldEdit,
  setEditingRecord,
  saveRecordFieldEdit,
}: {
  record: MailingRecordUI;
  field: string;
  value: string;
  editingRecord: { id: string; field: string; value: string } | null;
  onRecordFieldEdit: (id: string, field: string, value: string) => void;
  setEditingRecord: (
    value: EditingRecord | null
  ) => void;
  saveRecordFieldEdit: () => void;
}) {
  return (
    <EditableField record={record} field={field} value={value}
      editingRecord={editingRecord} setEditingRecord={setEditingRecord}
      saveRecordFieldEdit={saveRecordFieldEdit} onRecordFieldEdit={onRecordFieldEdit}
      className="w-full h-8" />
  )
}
