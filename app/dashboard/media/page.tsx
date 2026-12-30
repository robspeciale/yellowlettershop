import { PrivateAccount } from '@/components/auth/private-account'
import MediaPageContent from '@/components/media/media-page-content'

export default function MediaPage() {
  return <PrivateAccount closedTitle="Media library closed"><MediaPageContent /></PrivateAccount>
}
