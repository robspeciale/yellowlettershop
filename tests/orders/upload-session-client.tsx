import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Button } from '@/components/ui/button'
import { ColumnMappingStep } from '@/components/orders/steps/ColumnMappingStep'
import { UploadWorkflow, fictionalOrder } from './upload-session-workflow'
import type { OrderState } from '@/types/orders'

function UploadExercise() {
  const [file, setFile] = useState<File>()
  const [message, setMessage] = useState('Choose a fictional customer.')
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(0)

  async function action(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try { await work() }
    catch { setMessage('The local check failed.') }
    finally { setBusy(false) }
  }
  async function post(path: string) {
    return fetch(path, { method:'POST', mode:'same-origin', cache:'no-store', redirect:'error' })
  }
  async function list() {
    const result = await fetch('/api/orders/upload-list',{cache:'no-store'})
    if (!result.ok) throw Error('Check list')
    return (await result.json()).count as number
  }
  const signIn = (name: string) => action(async () => {
    if (!(await post('/session/' + name)).ok) throw Error('Sign-in')
    const n = await list()
    setCount(n)
    setMessage('This customer can see ' + n + (n === 1 ? ' saved list.' : ' saved lists.'))
    setAccount(name)
  })
  const signOut = () => action(async () => {
    setFile(undefined)
    setAccount('')
    setCount(0)
    setMessage('Signing out…')
    if (!(await post('/session/end')).ok) throw Error('Sign-out')
    setMessage('Signed out. Choose another fictional account.')
  })
  const choose = (name: string) => action(async () => {
    const response = await fetch('/sample/' + name, { cache:'no-store' })
    if (!response.ok) throw Error('Example')
    const blob = await response.blob()
    const extension = name === 'excel' ? 'xlsx' : 'csv'
    setFile(new File([blob], 'Fictional mailing.' + extension, { type:blob.type }))
    setMessage('Review the selected columns.')
  })
  const save = (current: Partial<OrderState>) => action(async () => {
    const n = await list()
    const saved = current.dataAndMapping
    if (n !== 1 || saved?.listData.totalRecords !== 3 || !saved.listData.selectedListId ||
        !saved.columnMapping?.isComplete || saved.columnMapping.previewData.length ||
        saved.listData.uploadedFile || current.addressValidation || current.accuzipValidation) throw Error('Check count')
    setCount(n)
    setFile(undefined)
    setMessage('Saved the three fictional records. Sign out and check the list again.')
  })
  const verify = () => action(async () => {
    const result = await post('/check')
    if (result.ok && account === 'owner') setMessage('Owner verified all three names, companies, units and ZIP codes.')
    else if (result.status === 404 && account === 'neighbor') setMessage('Other customer blocked. Zero lists visible.')
    else if (result.status === 401 && !account) setMessage('Signed-out access blocked.')
    else throw Error('Verification failed')
  })
  return <>
    <header className="p-4 space-y-3">
      <h1 className="text-lg font-semibold">Local mailing list rehearsal</h1>
      <nav className="flex gap-2 flex-wrap" aria-label="Fictional upload">
        {!account ? <>
          <Button disabled={busy} onClick={() => signIn('owner')}>Sign in as owner</Button>
          <Button disabled={busy} onClick={() => signIn('neighbor')}>Sign in as other customer</Button>
        </> : <Button disabled={busy} onClick={signOut}>Sign out</Button>}
        {account === 'owner' && count === 0 && <>
          <Button disabled={busy} onClick={() => choose('bad')}>Ambiguous file</Button>
          <Button disabled={busy} onClick={() => choose('good')}>Three addresses</Button>
          <Button disabled={busy} onClick={() => choose('excel')}>Excel addresses</Button>
        </>}
        <Button disabled={busy} onClick={verify}>Check access</Button>
      </nav>
      <p role="status">{message}</p>
    </header>
    {account === 'owner' && file && !count && !busy &&
      <UploadWorkflow.Provider value={{updateOrderState:save, previousStep:() => setFile(undefined)}}>
        <ColumnMappingStep orderState={fictionalOrder(file)} />
      </UploadWorkflow.Provider>}
  </>
}

window.addEventListener('pagehide', () => document.querySelector('main')?.replaceChildren())
window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })
createRoot(document.querySelector('main')!).render(<UploadExercise />)

