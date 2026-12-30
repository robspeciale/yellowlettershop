import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { sourcingMessage } from '@/lib/list-builder/unavailable'

export function ListSourcingUnavailable() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">List Builder</h1>
          <CardDescription>{sourcingMessage} No list was purchased or imported.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <p>To start an order, upload your own file, choose a saved list, or enter addresses manually.</p>
          <Button asChild variant="brand">
            <Link href="/orders/new">Use my own contacts</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
