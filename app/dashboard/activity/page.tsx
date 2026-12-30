"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAdmin } from "@/hooks/use-admin"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"

export default function ActivityPage() {
  const router = useRouter()
  const { isAdmin, isLoading } = useAdmin()

  useEffect(() => {
    if (!isLoading && !isAdmin) router.replace("/dashboard")
  }, [isLoading, isAdmin, router])

  if (isLoading || !isAdmin) {
    return <p role="status" className="text-sm text-muted-foreground">
      {isLoading ? "Checking access…" : "Returning to the dashboard…"}
    </p>
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="text-2xl font-bold tracking-tight">Activity logs are unavailable</h1>
        <CardDescription>
          Open the order in the staff dashboard to check its current status and any holds.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href="/dashboard/admin/orders">View staff orders</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
