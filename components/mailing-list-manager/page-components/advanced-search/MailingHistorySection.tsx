'use client';

import { Button } from '@/components/ui/button';
import type { MailingHistorySectionProps } from './types';

export function MailingHistorySection({ mailingHistoryFilter, onTypeChange }: MailingHistorySectionProps) {
  return (
    <div className="space-y-2 text-sm">
      <p role="status">Mailing history filters are paused until we can verify printer records.</p>
      {mailingHistoryFilter && (
        <Button type="button" variant="outline" size="sm" onClick={() => onTypeChange('none')}>
          Remove mailing history filter
        </Button>
      )}
    </div>
  );
}
