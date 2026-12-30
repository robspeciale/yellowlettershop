import { Button } from "@/components/ui/button"

interface Props {
  pending: boolean
  existing: boolean
  error: string | null
  onCheck: () => void
  onRestore?: () => void
  onReturn: () => void
}

export function DesignConflict({ pending, existing, error, onCheck, onRestore, onReturn }: Props) {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-12">
      <h1 className="text-2xl font-semibold">{pending ? "Check your order draft" : "Two versions of your design"}</h1>
      <p role="alert">
        {error || (pending
          ? "The last save stopped before this browser could confirm your draft. Check again to finish linking the same artwork to the same draft."
          : "Your order draft changed after this browser saved a copy. Open the current draft to review it. The browser copy stays here.")}
      </p>
      {onRestore && (
        <p>You can also open the browser edits as a separate design. Your draft keeps its current artwork until you choose Next.</p>
      )}
      <div className="flex flex-wrap gap-3">
        {pending && <Button onClick={onCheck}>Check draft and finish saving</Button>}
        {onRestore && <Button onClick={onRestore}>Open edits as a copy</Button>}
        <Button variant="outline" onClick={onReturn}>{existing ? "Return to draft" : "Return to dashboard"}</Button>
      </div>
    </main>
  )
}
