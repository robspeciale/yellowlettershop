'use client'

import { PrivateListSession } from '@/components/mailing-list-manager/private-list-session'
import MailingListManagerContent from './components/MailingListManagerContent'
import './mailing-list-manager.css'

export default function MailingListsPage() {
  return (
    <PrivateListSession>
      <MailingListManagerContent />
    </PrivateListSession>
  )
}
