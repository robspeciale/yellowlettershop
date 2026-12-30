import { PrivateAccount } from '@/components/auth/private-account'
import EnhancedTagManagerContent from '@/components/tags/enhanced-tag-manager-content'

export default function TagsPage() {
  return (
    <PrivateAccount closedTitle="Tag Manager closed">
      <EnhancedTagManagerContent />
    </PrivateAccount>
  )
}
