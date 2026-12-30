'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { usePrivateAccount } from '@/components/auth/private-account'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import { UploadHold } from '@/lib/assets/upload-recovery'

type Props = {
  transfers: ArtworkTransfers
  disabled: boolean
  uploading: (active: boolean) => void
  saved: () => void
}

const retry = 'Check the library first. To recover an interrupted upload, choose the same file again in this browser.'

function instruction(error: unknown) {
  if (error instanceof UploadHold) {
    switch (error.reason) {
      case 'other': return 'Another upload is in progress. Wait for it to finish and reload your files.'
      case 'pending': return 'An earlier upload with this name is unconfirmed. Choose the original file to finish it.'
      case 'invalid': return 'Choose a PNG or JPEG up to 10 MB. Check the file name and extension.'
      case 'storage': return 'This browser cannot confirm the upload record. Keep the original and ask for help.'
    }
  }
  return 'We could not confirm the upload. ' + retry
}

export function PrivateUpload({ transfers, disabled, uploading, saved }: Props) {
  const session = usePrivateAccount()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | undefined>(undefined)
  const [selection, choose] = useState<File>()
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState<{ text: string, failed?: boolean }>()

  useEffect(() => {
    function stop() {
      pending.current?.abort()
      pending.current = undefined
    }
    function hide() {
      if (!document.hidden) return
      if (pending.current) {
        stop()
        setWorking(false)
        uploading(false)
        setNotice({ text: retry, failed: true })
      }
      choose(undefined)
      if (input.current) input.current.value = ''
    }
    session.signal.addEventListener('abort', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      session.signal.removeEventListener('abort', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [session, uploading])

  async function submit() {
    if (!selection || disabled || working || pending.current || document.hidden || session.signal.aborted) return
    const controller = new AbortController()
    const { signal } = controller
    pending.current = controller
    setWorking(true)
    uploading(true)
    setNotice(undefined)
    choose(undefined)
    if (input.current) input.current.value = ''
    try {
      const result = await transfers.save({ ...session, signal }, selection)
      if (signal.aborted || session.signal.aborted || document.hidden) return
      setNotice({ text: result.recovered ? 'Original upload recovered and verified.' : 'Image uploaded and verified.' })
      saved()
    } catch (error) {
      if (!signal.aborted && !session.signal.aborted) setNotice({ text: instruction(error), failed: true })
    } finally {
      if (pending.current === controller) {
        pending.current = undefined
        setWorking(false)
        uploading(false)
      }
    }
  }

  return (
    <form className="grid min-w-0 gap-2 border-y py-4" aria-busy={working}
      onSubmit={event => { event.preventDefault(); void submit() }}>
      <Label htmlFor={id}>Private image</Label>
      <div className="flex flex-wrap items-center gap-3">
        <Input type="file" accept="image/png,image/jpeg" ref={input} id={id} aria-describedby={id + '-help'}
          disabled={disabled || working} className="min-w-0 max-w-sm"
          onChange={event => {
            choose(document.hidden ? undefined : event.currentTarget.files?.[0])
            setNotice(undefined)
          }} />
        <Button type="submit" disabled={disabled || working || !selection}>Upload image</Button>
      </div>
      <p id={id + '-help'} className="text-sm text-muted-foreground">PNG or JPEG up to 10 MB. Only you can open the original.</p>
      {working && <p role="status">Checking the upload…</p>}
      {notice && <p role={notice.failed ? 'alert' : 'status'} className="text-sm">{notice.text}</p>}
    </form>
  )
}
