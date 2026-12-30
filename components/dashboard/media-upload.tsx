import Link from 'next/link'
import { ImageIcon } from 'lucide-react'

export default function MediaUpload() {
  return (
    <Link href="/dashboard/media" className="flex items-center rounded-md border p-3 text-sm transition-colors hover:bg-muted">
      <ImageIcon aria-hidden className="mr-3 h-4 w-4 text-primary" />
      Media library
    </Link>
  )
}
