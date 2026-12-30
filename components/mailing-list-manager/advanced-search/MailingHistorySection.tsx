'use client';

import { Button } from '@/components/ui/button';
import type { MailingHistoryFilter } from './types';

interface MailingHistorySectionProps {
  mailingHistoryFilter: MailingHistoryFilter | null;
  onSetMailingHistoryFilter: (filter: MailingHistoryFilter | null) => void;
}

export function MailingHistorySection({ mailingHistoryFilter, onSetMailingHistoryFilter }: MailingHistorySectionProps) {
  return (
    <div className="space-y-2 text-sm">
      <p role="status">Mailing history filters are paused until we can verify printer records.</p>
      {mailingHistoryFilter && (
        <Button type="button" variant="outline" size="sm" onClick={() => onSetMailingHistoryFilter(null)}>
          Remove mailing history filter
        </Button>
      )}
    </div>
  );
}
