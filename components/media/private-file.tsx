'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { usePrivateAccount } from '@/components/auth/private-account'
import { Button } from '@/components/ui/button'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import type { LibraryFile } from '@/lib/assets/library-contract'
import { downloadArtwork, presentArtwork } from '@/lib/assets/local-artwork'

type Props = { file: LibraryFile; transfers: ArtworkTransfers }

const failed = 'We could not verify this image. Reload your files and check the original before trying again.'

export function PrivateFile({ transfers, file }: Props) {
  const session = usePrivateAccount()
  const current = useRef<AbortController | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [url, show] = useState<string>()
  const [error, setError] = useState('')

  function clear(message = '') {
    current.current?.abort()
    current.current = undefined
    setLoading(false)
    show(undefined)
    setError(message)
  }

  useEffect(() => {
    const stop = () => current.current?.abort()
    const hide = () => { if (document.hidden) clear() }
    session.signal.addEventListener('abort', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      session.signal.removeEventListener('abort', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [session])

  async function open(action: 'preview' | 'download') {
    if (document.hidden || loading || session.signal.aborted || (current.current && !url)) return
    // A download must pass a new server check even during an active preview.
    clear()
    const controller = new AbortController()
    const { signal } = controller
    current.current = controller
    setLoading(true)
    try {
      const image = await transfers.read({ ...session, signal }, file)
      if (signal.aborted || session.signal.aborted || document.hidden) return
      if (action === 'download') {
        downloadArtwork(transfers, signal, image, file.filename)
        current.current = undefined
      } else {
        const preview = presentArtwork(transfers, signal, image, () => {
          if (!signal.aborted) clear('This preview expired. Open it again to check the latest file.')
        })
        show(preview.url)
      }
    } catch {
      if (!session.signal.aborted && !signal.aborted) clear(failed)
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }

  return (
    <section aria-label="Original image" className="grid min-w-0 gap-3">
      <div className="flex flex-wrap gap-2">
        {url ? <Button type="button" variant="outline" onClick={() => clear()}>Close preview</Button>
          : <Button type="button" disabled={loading} onClick={() => void open('preview')}>Preview image</Button>}
        <Button type="button" variant="outline" disabled={loading}
          onClick={() => void open('download')}>Download original</Button>
      </div>
      {loading && <p role="status">Verifying the original…</p>}
      {error && <p role="alert">{error}</p>}
      {url && (
        <figure>
          <Image src={url} alt={'Preview of ' + file.filename} unoptimized width={416} height={304}
            draggable={false} className="h-auto max-h-72 w-full object-contain" onError={() => clear(failed)} />
          <figcaption className="mt-2 text-sm text-muted-foreground">
            Private preview. Closes after 30 minutes or when you leave this tab.
          </figcaption>
        </figure>
      )}
    </section>
  )
}
