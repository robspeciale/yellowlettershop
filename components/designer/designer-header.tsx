"use client"

import { Button } from "@/components/ui/button"
import { Eye, Redo, RectangleHorizontal, RectangleVertical, Save, Undo } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MAIL_FORMATS, type MailFormatId } from "@/components/designer/mail-spec"
import type { DesignerOrientation } from "@/types/designer"

interface DesignerHeaderProps {
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onPreview: () => void
  onNext: () => void
  onToggleOrientation: () => void
  onTemplateChange: (templateId: string) => void
  onFormatChange: (formatId: MailFormatId) => void
  canUndo: boolean
  canRedo: boolean
  orientation: DesignerOrientation
  templateId: string
  formatId: MailFormatId
  templates: { id: string; name: string }[]
  savedLabel: string
  saveDisabled?: boolean
  previewDisabled?: boolean
}

export function DesignerHeader({
  onUndo,
  onRedo,
  onSave,
  onPreview,
  onNext,
  onToggleOrientation,
  onTemplateChange,
  onFormatChange,
  canUndo,
  canRedo,
  orientation,
  templateId,
  formatId,
  templates,
  savedLabel,
  saveDisabled = false,
  previewDisabled = false,
}: DesignerHeaderProps) {
  const isPortrait = orientation === "portrait"
  return (
    <TooltipProvider delayDuration={300}>
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-4">
        {/* Left: what you're editing — template, size, orientation, history */}
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
          <Select value={templates.some(item => item.id === templateId) ? templateId : ""} onValueChange={onTemplateChange}>
            <SelectTrigger aria-label="Design template" className="h-9 min-w-0 flex-1 text-sm font-medium sm:w-[190px] sm:flex-none">
              <SelectValue placeholder={templateId === "blank" ? "New design" : "Saved design"} />
            </SelectTrigger>
            <SelectContent>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={formatId} onValueChange={(value) => onFormatChange(value as MailFormatId)}>
            <SelectTrigger aria-label="Mail piece size" className="h-9 min-w-0 flex-1 text-sm font-medium sm:w-[150px] sm:flex-none">
              <SelectValue placeholder="Size" />
            </SelectTrigger>
            <SelectContent>
              {Object.values(MAIL_FORMATS).map((format) => (
                <SelectItem key={format.id} value={format.id}>
                  {format.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="mx-1 hidden h-6 w-px bg-border sm:block" />

          <div className="flex w-full items-center gap-1 sm:w-auto">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={onSave} disabled={saveDisabled} aria-label="Save design">
                  <Save className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Save project</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={onUndo} disabled={!canUndo} aria-label="Undo">
                  <Undo className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Undo (Ctrl+Z)</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={onRedo} disabled={!canRedo} aria-label="Redo">
                  <Redo className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Redo (Ctrl+Y)</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onToggleOrientation}
                  aria-label={`Orientation: ${orientation}. Switch to ${isPortrait ? "landscape" : "portrait"}.`}
                >
                  {isPortrait ? <RectangleVertical className="h-5 w-5" /> : <RectangleHorizontal className="h-5 w-5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isPortrait ? "Portrait — switch to landscape" : "Landscape — switch to portrait"}</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Right: save status, then where you're going — proof, then order */}
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          {savedLabel ? (
            <span className="mr-auto text-xs font-medium text-muted-foreground sm:mr-1" aria-live="polite">
              {savedLabel}
            </span>
          ) : null}
          <Button variant="outline" size="sm" disabled={previewDisabled} onClick={onPreview}>
            <Eye className="mr-2 h-4 w-4" />
            Preview
          </Button>
          <Button size="sm" variant="brand" disabled={saveDisabled} onClick={onNext}>
            Next
          </Button>
        </div>
      </header>
    </TooltipProvider>
  )
}
