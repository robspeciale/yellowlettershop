"use client"

import { useId, useState } from "react"
import { ChevronDown, ChevronUp, FileText, Heart, Mail, Mails } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { templatesData, type Template } from "@/data/templates-data"

// The original thumbnails and rankings are demonstration data. Only publish
// entries with a writing suggestion, independently of the print catalog.
const suggestions: Record<string, [string, string]> = {
  "re-001": [
    "Introduce a new listing with one standout feature.",
    "Lead with the neighborhood and a detail buyers can picture. End with a way to book a showing.",
  ],
  "re-002": [
    "Invite a buyer to a private property tour.",
    "Describe a distinctive room and how it connects to the rest of the home. Offer two times to visit.",
  ],
  "re-003": [
    "Share a recent sale with neighbors.",
    "Use a detail you have permission to share. Give neighbors a way to ask about other homes on the block.",
  ],
  "re-004": [
    "Explain a change in your local housing market.",
    "Compare the same area over two periods. Name the source of your figures and explain what changed.",
  ],
  "re-005": [
    "Help buyers plan a visit.",
    "Put the date, hours and street address together. Add parking directions and a number to call with questions.",
  ],
  "biz-001": [
    "Invite neighbors to your opening day.",
    "Include the date, business hours and a nearby landmark. If you offer a special, say when it ends.",
  ],
  "biz-002": [
    "Thank a customer for a recent milestone.",
    "Name the project or occasion. Explain what their support made possible and sign with a familiar name.",
  ],
  "biz-003": [
    "Introduce a new service to existing customers.",
    "Describe the problem it solves in one sentence. Add the start date and a direct way to request details.",
  ],
  "sea-001": [
    "Send a seasonal thank-you.",
    "Share a favorite moment from the year. Add any holiday hours customers may need and a personal closing.",
  ],
  "sea-002": [
    "Remind customers to book spring service.",
    "List what the visit includes. Add the booking window, service area and a single way to reserve a time.",
  ],
  "hc-001": [
    "Remind someone of an upcoming appointment.",
    "Keep the message brief. Provide a phone number to confirm or reschedule. Leave sensitive details off the envelope.",
  ],
  "hc-002": [
    "Introduce a wellness event or community resource.",
    "Explain who can attend and where it takes place. Add registration information and a contact for questions.",
  ],
  "auto-001": [
    "Invite a customer to schedule vehicle maintenance.",
    "Describe the service and how long it usually takes. Give a phone number or booking link for appointments.",
  ],
  "auto-002": [
    "Announce a sales event at your dealership.",
    "List event dates and hours, the location and any offer restrictions. Tell readers how to arrange a test drive.",
  ],
}

export const galleryIdeas = templatesData.templates.flatMap(({ id, name, category, type, tags }) => {
  const suggestion = suggestions[id]
  if (!suggestion) return []
  const [summary, detail] = suggestion
  return [{ id, name, category, type, tags, summary, detail }]
})

type Idea = (typeof galleryIdeas)[number]
const icons = { letter: FileText, postcard: Mails, envelope: Mail } satisfies Record<Template["type"], typeof Mail>

interface TemplateGridProps {
  ideas: Idea[]
  selection: string
  filtered: boolean
  onClear: () => void
  marked: string[]
  markedOnly: boolean
  onToggleMarked: () => void
  onMark: (id: string) => void
}

export function TemplateGrid({ ideas, selection, filtered, onClear, marked, markedOnly, onToggleMarked, onMark }: TemplateGridProps) {
  return (
    <section aria-label="Design ideas" className="space-y-4">
      <h2 className="sr-only">Design ideas</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm font-medium">
          {ideas.length ? ideas.length + (ideas.length === 1 ? " idea" : " ideas") : "No ideas"}
          {selection && " in " + selection}
          {markedOnly && " marked"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {(marked.length > 0 || markedOnly) && (
            <Button type="button" variant="outline" onClick={onToggleMarked}>
              {markedOnly ? "Show all matches" : "Show marked only"}
            </Button>
          )}
          {(filtered || markedOnly) && (
            <Button type="button" variant="ghost" onClick={onClear}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Marks appear only on this page and clear on reload.</p>
      {!ideas.length ? (
        <p className="rounded-lg border bg-card px-4 py-6 text-sm">
          {filtered || markedOnly ? "Try a different search or clear the filters." : "There are no design ideas to show yet."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ideas.map(idea => (
            <IdeaCard key={idea.id} idea={idea} marked={marked.includes(idea.id)} onMark={() => onMark(idea.id)} />
          ))}
        </div>
      )}
    </section>
  )
}

function IdeaCard({ idea, marked, onMark }: { idea: Idea; marked: boolean; onMark: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const detailId = useId()
  const Icon = icons[idea.type]
  const Chevron = expanded ? ChevronUp : ChevronDown

  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="inline-flex items-center gap-2 text-sm font-medium capitalize">
            <Icon aria-hidden="true" className="h-4 w-4" />{idea.type}
          </span>
          <Button type="button" variant="ghost" aria-pressed={marked} onClick={onMark}
            aria-label={"Mark " + idea.name + " for this visit"} className="px-2">
            <Heart aria-hidden="true" className={marked ? "fill-current" : undefined} />
            {marked ? "Marked" : "Mark"}
          </Button>
        </div>
        <h3 className="text-lg font-semibold leading-snug tracking-tight">{idea.name}</h3>
        <CardDescription className="leading-relaxed">{idea.summary}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto p-4 pt-0">
        <Button type="button" variant="outline" aria-expanded={expanded} aria-controls={detailId}
          onClick={() => setExpanded(!expanded)} className="w-full justify-between">
          {expanded ? "Hide details" : "Show details"}<span className="sr-only"> for {idea.name}</span>
          <Chevron aria-hidden="true" />
        </Button>
        <p className="pt-3 text-sm leading-relaxed" id={detailId} hidden={!expanded}>{idea.detail}</p>
      </CardContent>
    </Card>
  )
}
