import { ServiceStatus } from '@/components/admin/service-status'

export default function AdminSettingsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">System Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Review the latest service check for your staff session.
        </p>
      </div>
      <ServiceStatus detailed />
    </div>
  )
}
