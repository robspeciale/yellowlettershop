'use client';

import type { UICampaign } from '@/lib/mailing-lists-utils/types';
import type { MailingListSummary } from '@/components/mailing-list-manager/add-record-modal/types';
import { AddListModal } from '@/components/mailing-list-manager/add-list-modal';
import { AddRecordModal } from '@/components/mailing-list-manager/add-record-modal';
import { EditListModal } from '@/components/mailing-list-manager/edit-list-modal';
import { DeleteConfirmModal } from '@/components/mailing-list-manager/delete-confirm-modal';
import { CampaignUsageModal } from '@/components/mailing-list-manager/campaign-usage-modal';
import { CSVImportModal } from '@/components/mailing-list-manager/csv-import-modal';
import { DeduplicationModal } from '@/components/mailing-list-manager/deduplication-modal';
import { VersionHistoryModal } from '@/components/mailing-list-manager/version-history-modal';

interface MailingListManagerModalsProps {
  // Modal states
  addListOpen: boolean;
  setAddListOpen: (open: boolean) => void;
  addRecordOpen: boolean;
  setAddRecordOpen: (open: boolean) => void;
  editListId: string | null;
  setEditListId: (id: string | null) => void;
  deleteId: string | null;
  setDeleteId: (id: string | null) => void;
  csvImportOpen: boolean;
  setCsvImportOpen: (open: boolean) => void;
  deduplicationOpen: boolean;
  setDeduplicationOpen: (open: boolean) => void;
  versionHistoryOpen: boolean;
  setVersionHistoryOpen: (open: boolean) => void;
  campaignModalOpen: boolean;
  setCampaignModalOpen: (open: boolean) => void;
  
  // Data
  selectedList: { id: string; name: string; record_count?: number } | null;
  campaignModalTitle: string;
  selectedCampaigns: UICampaign[];
  viewMode: 'lists' | 'records';
  lists: MailingListSummary[];
  
  // Handlers
  mutateLists: () => Promise<void>;
  refreshCurrentListRecords: () => Promise<void>;
}

export function MailingListManagerModals({
  addListOpen,
  setAddListOpen,
  addRecordOpen,
  setAddRecordOpen,
  editListId,
  setEditListId,
  deleteId,
  setDeleteId,
  csvImportOpen,
  setCsvImportOpen,
  deduplicationOpen,
  setDeduplicationOpen,
  versionHistoryOpen,
  setVersionHistoryOpen,
  campaignModalOpen,
  setCampaignModalOpen,
  selectedList,
  campaignModalTitle,
  selectedCampaigns,
  viewMode,
  lists,
  mutateLists,
  refreshCurrentListRecords,
}: MailingListManagerModalsProps) {
  // Compute CampaignUsageModal subject context
  const campaignSubjectName = (campaignModalTitle || '').replace(/^Campaign Usage:\s*/, '');
  const subjectList = (lists || []).find((l) => l.name === campaignSubjectName);
  const isListSubject = viewMode === 'lists' || !!subjectList;
  const computedRecordCount = isListSubject
    ? (subjectList?.recordCount ?? selectedList?.record_count ?? 0)
    : 0;

  return (
    <>
      <AddListModal
        open={addListOpen}
        onOpenChange={setAddListOpen}
        onSuccess={async () => {
          await mutateLists();
          setAddListOpen(false);
        }}
      />

      <AddRecordModal
        open={addRecordOpen}
        onOpenChange={setAddRecordOpen}
        onSuccess={async () => {
          await refreshCurrentListRecords();
          setAddRecordOpen(false);
        }}
        lists={lists || []}
        onCreateNewList={async () => {
          setAddListOpen(true);
          setAddRecordOpen(false);
          return null;
        }}
      />

      <EditListModal
        open={editListId !== null}
        onOpenChange={(open) => !open && setEditListId(null)}
        listId={editListId}
        onSuccess={async () => {
          await mutateLists();
          if (viewMode === 'records') {
            await refreshCurrentListRecords();
          }
          setEditListId(null);
        }}
      />

      <DeleteConfirmModal
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
      />

      <CSVImportModal
        isOpen={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        listId={selectedList?.id ?? ''}
        listName={selectedList?.name ?? ''}
        onImportComplete={async () => {
          await mutateLists();
          if (viewMode === 'records') {
            await refreshCurrentListRecords();
          }
        }}
      />

      <DeduplicationModal
        isOpen={deduplicationOpen}
        onClose={() => setDeduplicationOpen(false)}
        listId={selectedList?.id ?? ''}
        listName={selectedList?.name ?? ''}
        recordCount={selectedList?.record_count ?? 0}
      />

      <VersionHistoryModal
        isOpen={versionHistoryOpen}
        onClose={() => setVersionHistoryOpen(false)}
        listId={selectedList?.id ?? ''}
        listName={selectedList?.name ?? ''}
      />

      <CampaignUsageModal
        open={campaignModalOpen}
        onOpenChange={setCampaignModalOpen}
        campaigns={selectedCampaigns}
        title={campaignModalTitle}
        isList={isListSubject}
        recordCount={computedRecordCount}
      />
    </>
  );
}
