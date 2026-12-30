// The disposable exercise bundles this entry separately from the YLS application.
import { createRoot } from 'react-dom/client'
import { SmartPlanner } from '@/components/admin/reconciliation/smart-planner'
import { Button } from '@/components/ui/button'
import { endPrivateReview } from '@/lib/reconciliation/access-signal'

createRoot(document.getElementById('planner')!).render(
  <main className="mx-auto max-w-5xl space-y-4 p-3 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="font-semibold">YLS staff rehearsal</span>
      <form method="post" action="/sign-out" target="_top" onSubmit={endPrivateReview}>
        <Button type="submit" size="sm" variant="outline">Sign out</Button>
      </form>
    </header>
    <SmartPlanner active shared/>
  </main>,
)
