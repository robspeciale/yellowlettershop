import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { PrivateListSession } from '@/components/mailing-list-manager/private-list-session'
import MailingListManagerContent from '@/app/mailing-services/mailing-list-manager/components/MailingListManagerContent'
import { login, pause, service, unexpected, writes } from './private-lists-service'

const key = 'yls-test-list-account'
const tabs = new BroadcastChannel(key)
const current = sessionStorage.getItem(key)
globalThis.fetch = service
login(current === 'A' || current === 'B' ? current : null)

function Fixture() {
  const [account, setAccount] = useState(current)
  const [visit, setVisit] = useState(0)
  const [counts, setCounts] = useState({ edits: writes.length, unexpected: unexpected.length })
  useEffect(() => {
    const refresh = () => setCounts({ edits: writes.length, unexpected: unexpected.length })
    window.addEventListener('yls-fixture-list-activity', refresh)
    refresh()
    return () => window.removeEventListener('yls-fixture-list-activity', refresh)
  }, [])
  const [finish, setFinish] = useState<() => void>()
  useEffect(() => {
    // A second local test tab can end a session while a modal owns focus.
    tabs.onmessage = event => {
      if (event.data === 'A' || event.data === 'B' || event.data === null) {
        sessionStorage.setItem(key, event.data ?? 'signed out')
        setAccount(event.data)
        login(event.data)
      }
    }
    return () => { tabs.onmessage = null }
  }, [])
  function enter(next: 'A' | 'B' | null) {
    tabs.postMessage(next)
    sessionStorage.setItem(key, next ?? 'signed out')
    login(next)
    setAccount(next)
    if (next) setVisit(value => value + 1)
  }
  return (
    <div className="mx-auto max-w-6xl">
      <section className="space-y-2 border-b p-3 text-sm">
        <p>Fictional accounts only · {account === 'A' || account === 'B' ? account : 'Signed out'}</p>
        <div className="flex flex-wrap gap-2">
          <button className="rounded border p-2" onClick={() => enter('A')}>Sign in A</button>
          <button className="rounded border p-2" onClick={() => enter('B')}>Sign in B</button>
          <button className="rounded border p-2" onClick={() => enter(null)}>Sign out</button>
          <a className="rounded border p-2" href="/away">Leave lists</a>
          {finish
            ? <button className="rounded border p-2" onClick={() => { finish(); setFinish(undefined) }}>Finish response</button>
            : <button className="rounded border p-2" onClick={() => {
              const release = pause('mailing_list_records')
              setFinish(() => release)
            }}>Delay next page</button>}
          {!finish && <button className="rounded border p-2" onClick={() => {
            const release = pause('mailing_list_versions')
            setFinish(() => release)
          }}>Delay next history</button>}
        </div>
        <p>Fictional edit requests · {counts.edits} · Unexpected requests · {counts.unexpected}</p>
      </section>
      <PrivateListSession key={visit}><MailingListManagerContent /></PrivateListSession>
    </div>
  )
}

const main = document.querySelector('main')
if (main) createRoot(main).render(<Fixture />)
