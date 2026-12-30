"use client"

import { useCallback } from "react"
import { useDesignerHistory } from "./use-designer-history"
import { placeOriginal, PlacementHold, type ImageDestination } from "@/components/designer/image-placement"
import type { ArtworkReference } from "@/lib/assets/artwork-reference"
import { createModuleElement } from "@/components/designer/module-definitions"
import { createDesignerDocument } from "@/components/designer/designer-templates"
import {
  canvasSizePx,
  LEGACY_FALLBACK_FORMAT,
  isMailFormatId,
  remapElements,
  type MailFormatId,
} from "@/components/designer/mail-spec"
import type {
  DesignElement,
  DesignerMode,
  DesignerPage,
  Tool,
  WorkspacePanel,
} from "@/types/designer"

export interface UseDesignerDocumentArgs {
  activePage: DesignerPage
  selectedElement: string | null
  imageReplaceTarget: string | null
  markDirty: () => void
  setSelectedElement: (id: string | null) => void
  setActivePanel: (panel: WorkspacePanel) => void
  setActiveTool: (tool: Tool) => void
  setMode: (mode: DesignerMode) => void
  setImageReplaceTarget: (id: string | null) => void
  setActivePage: (page: DesignerPage) => void
}

export function useDesignerDocument(args: UseDesignerDocumentArgs) {
  const {
    activePage,
    selectedElement,
    imageReplaceTarget,
    markDirty,
    setSelectedElement,
    setActivePanel,
    setActiveTool,
    setMode,
    setImageReplaceTarget,
    setActivePage,
  } = args

  const journal = useDesignerHistory(markDirty)
  const { documentState, commitDocument } = journal

  const formatId: MailFormatId = documentState.formatId ?? LEGACY_FALLBACK_FORMAT
  const canvasSize = canvasSizePx(formatId, documentState.orientation)
  const activeElements = documentState.pages[activePage]

  const updateElement = useCallback((id: string, updates: Partial<DesignElement>) => {
    const nextElements = activeElements.map((element) => (element.id === id ? ({ ...element, ...updates } as DesignElement) : element))
    commitDocument({
      ...documentState,
      pages: { ...documentState.pages, [activePage]: nextElements },
      updatedAt: new Date().toISOString(),
    })
  }, [activeElements, activePage, commitDocument, documentState])

  const addElement = useCallback((moduleId: string, position?: { x: number; y: number }) => {
    if (moduleId === "image") {
      setActiveTool("images")
      setActivePanel("modules")
      setImageReplaceTarget(null)
      return
    }
    const nextZ = Math.max(0, ...activeElements.map((element) => element.zIndex)) + 1
    const nextElement = createModuleElement(moduleId, position ?? { x: canvasSize.width / 2 - 140, y: canvasSize.height / 2 - 60 }, nextZ)
    commitDocument({
      ...documentState,
      pages: { ...documentState.pages, [activePage]: [...activeElements, nextElement] },
      updatedAt: new Date().toISOString(),
    })
    setSelectedElement(nextElement.id)
    setActivePanel("inspector")
    setMode("select")
  }, [activeElements, activePage, canvasSize.height, canvasSize.width, commitDocument, documentState, setActivePanel, setActiveTool, setImageReplaceTarget, setMode, setSelectedElement])

  const applyDesignerImage = useCallback((ref: ArtworkReference, where: ImageDestination) => {
    if (where.kind === "replace" && (where.target !== selectedElement || where.target !== imageReplaceTarget)) {
      throw new PlacementHold("target")
    }
    const { next, selected } = placeOriginal(documentState, activePage, ref, where)
    commitDocument(next)
    setImageReplaceTarget(null)
    setSelectedElement(selected ?? null)
    if (selected) {
      setMode("select")
      setActivePanel("inspector")
    }
  }, [activePage, commitDocument, documentState, imageReplaceTarget, selectedElement,
    setActivePanel, setImageReplaceTarget, setMode, setSelectedElement])

  const duplicateElement = useCallback((id: string) => {
    const source = activeElements.find((element) => element.id === id)
    if (!source) return
    const duplicate = {
      ...source,
      id: `${source.id}-copy-${Date.now()}`,
      name: `${source.name} Copy`,
      x: source.x + 24,
      y: source.y + 24,
      zIndex: Math.max(0, ...activeElements.map((element) => element.zIndex)) + 1,
    } as DesignElement
    commitDocument({
      ...documentState,
      pages: { ...documentState.pages, [activePage]: [...activeElements, duplicate] },
      updatedAt: new Date().toISOString(),
    })
    setSelectedElement(duplicate.id)
  }, [activeElements, activePage, commitDocument, documentState, setSelectedElement])

  const deleteElement = useCallback((id: string) => {
    commitDocument({
      ...documentState,
      pages: { ...documentState.pages, [activePage]: activeElements.filter((element) => element.id !== id) },
      updatedAt: new Date().toISOString(),
    })
    if (selectedElement === id) setSelectedElement(null)
  }, [activeElements, activePage, commitDocument, documentState, selectedElement, setSelectedElement])

  const reorderLayers = useCallback((orderedIds: string[]) => {
    const nextElements = activeElements.map((element) => {
      const topFirstIndex = orderedIds.indexOf(element.id)
      return topFirstIndex < 0 ? element : ({ ...element, zIndex: orderedIds.length - topFirstIndex } as DesignElement)
    })
    commitDocument({
      ...documentState,
      pages: { ...documentState.pages, [activePage]: nextElements },
      updatedAt: new Date().toISOString(),
    })
  }, [activeElements, activePage, commitDocument, documentState])

  const moveLayer = useCallback((id: string, direction: "up" | "down") => {
    const topFirst = [...activeElements].sort((a, b) => b.zIndex - a.zIndex)
    const currentIndex = topFirst.findIndex((element) => element.id === id)
    const nextIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= topFirst.length) return
    const reordered = [...topFirst]
    const [moved] = reordered.splice(currentIndex, 1)
    reordered.splice(nextIndex, 0, moved)
    reorderLayers(reordered.map((element) => element.id))
  }, [activeElements, reorderLayers])

  const handleTemplateChange = useCallback((templateId: string) => {
    const copy = createDesignerDocument(templateId, { formatId, orientation: documentState.orientation })
    commitDocument(copy, true)
    setActivePage("front")
    setSelectedElement(null)
    setImageReplaceTarget(null)
  }, [commitDocument, formatId, documentState.orientation, setActivePage, setSelectedElement, setImageReplaceTarget])

  const setGeometry = useCallback((nextFormatId: MailFormatId, orientation: 'portrait' | 'landscape') => {
    if (!isMailFormatId(nextFormatId) || (nextFormatId === formatId && orientation === documentState.orientation)) return
    const from = canvasSizePx(formatId, documentState.orientation)
    const to = canvasSizePx(nextFormatId, orientation)
    commitDocument({
      ...documentState,
      formatId: nextFormatId, orientation,
      pages: {
        front: remapElements([...documentState.pages.front], from, to),
        back: remapElements([...documentState.pages.back], from, to),
      },
      updatedAt: new Date().toISOString(),
    })
  }, [commitDocument, documentState, formatId])

  return {
    ...journal,
    formatId,
    canvasSize,
    activeElements,
    setFormat: (format: MailFormatId) => setGeometry(format, documentState.orientation),
    toggleOrientation: () => setGeometry(formatId, documentState.orientation === "portrait" ? "landscape" : "portrait"),
    updateElement,
    addElement,
    applyDesignerImage,
    duplicateElement,
    deleteElement,
    reorderLayers,
    moveLayer,
    handleTemplateChange,
  }
}
