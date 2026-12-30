"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { DesignConflict } from "./design-conflict"
import { DesignVisit, RecoveryHold, useDesignTransition, type EditorVisit } from "./design-visit"
import { CanvasArea } from "@/components/designer/canvas-area"
import { EditorArtwork } from "@/components/designer/editor-artwork"
import { DesignerHeader } from "@/components/designer/designer-header"
import { DesignerWorkspaceSidebar } from "@/components/designer/designer-workspace-sidebar"
import { HelpButton } from "@/components/designer/help-button"
import { PagesPanel } from "@/components/designer/pages-panel"
import { PreviewModal } from "@/components/designer/preview-modal"
import { ConfirmDialog } from "@/components/designer/ui/confirm-dialog"
import { DESIGN_TEMPLATES } from "@/components/designer/designer-templates"
import { canvasGuides, specRectsPx } from "@/components/designer/mail-spec"
import { loadDesignBackup, recoverDesign, storeDesignBackup, type Recovered } from "./recovery"
import { PrivateDraftSession, useDraftSession } from "@/components/orders/private-draft-session"
import { readDraft } from "@/lib/orders/submission"
import { useDesignerFonts } from "@/hooks/use-designer-fonts"
import type { ImageDestination } from "@/components/designer/image-placement"
import { useDesignerImages } from "@/hooks/use-designer-images"
import { useDesignerShortcuts } from "@/hooks/use-designer-shortcuts"
import { useDesignerAutosave } from "@/hooks/use-designer-autosave"
import { useDesignerSave } from "@/hooks/use-designer-save"
import { useDesignerDocument } from "@/hooks/use-designer-document"
import { designerRootClass } from "@/components/designer/designer-type"
import type { DesignerMode, DesignerPage, Tool, WorkspacePanel } from "@/types/designer"

import { initialDesign } from "@/lib/orders/product-catalog"
import type { OrderState } from "@/types/orders"

export default function DesignCustomizerPage() {
  return <PrivateDraftSession>
    <Suspense fallback={<p role="status">Checking your design…</p>}>
      <DesignVisit>{visit => <DesignEditor key={visit.id ?? 'standalone'} visit={visit} />}</DesignVisit>
    </Suspense>
  </PrivateDraftSession>
}

function DesignEditor({ visit }: { visit: EditorVisit }) {
  const session = useDraftSession()
  const { id, switching, current } = visit
  const observed = useRef<ReturnType<typeof loadDesignBackup>>(null)
  const [loaded, setLoaded] = useState(false)
  const [choice, setChoice] = useState<Recovered | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [activeTool, setActiveTool] = useState<Tool>("text")
  const [activePanel, setActivePanel] = useState<WorkspacePanel>("modules")
  const [selectedElement, setSelectedElement] = useState<string | null>(null)
  const [zoom, setZoom] = useState(70)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [mode, setMode] = useState<DesignerMode>("select")
  const [activePage, setActivePage] = useState<DesignerPage>("front")
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [imageReplaceTarget, setImageReplaceTarget] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [pendingTemplate, setPendingTemplate] = useState<string | null>(null)
  const router = useRouter()
  const fonts = useDesignerFonts()

  const order = useRef<{ id: string; updatedAt: string; state: OrderState } | null>(null)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState<string | null>(null)
  const saveDesignRef = useRef<() => Promise<unknown>>(async () => undefined)
  const [placing, setPlacing] = useState(false)
  const autosave = useDesignerAutosave({
    enabled: loaded && !placing && !switching,
    onSave: async () => { await saveDesignRef.current() },
  })
  const doc = useDesignerDocument({
    activePage,
    selectedElement,
    imageReplaceTarget,
    markDirty: autosave.setDirty,
    setSelectedElement,
    setActivePanel,
    setActiveTool,
    setMode,
    setImageReplaceTarget,
    setActivePage,
  })

  const { documentState, canvasSize, activeElements } = doc
  const selectedElementData = activeElements.find((element) => element.id === selectedElement) ?? null
  const templateOptions = useMemo(() => DESIGN_TEMPLATES.map(({ id, name }) => ({ id, name })), [])
  const template = templateOptions.find(item => item.id === pendingTemplate)
  const specRects = useMemo(
    () => specRectsPx(doc.formatId, documentState.orientation),
    [doc.formatId, documentState.orientation],
  )
  const activeBackground = documentState.backgrounds?.[activePage]
  const placement = useMemo(() => {
    if (!loaded || isPreviewOpen || pendingTemplate || pendingDelete) return null
    let where: ImageDestination
    if (activePanel === "background") where = { kind: "background" }
    else if (activePanel === "modules" && activeTool === "images") {
      where = imageReplaceTarget ? { kind: "replace", target: imageReplaceTarget } : { kind: "insert" }
    } else return null
    return { documentState, activePage, selectedElement, mode, where }
  }, [activePage, activePanel, activeTool, documentState, imageReplaceTarget, isPreviewOpen, loaded,
    mode, pendingDelete, pendingTemplate, selectedElement])
  useEffect(() => {
    if (imageReplaceTarget && (selectedElement !== imageReplaceTarget || activePanel !== "modules" ||
        activeTool !== "images" || selectedElementData?.type !== "image" || selectedElementData.locked ||
        selectedElementData.hidden)) setImageReplaceTarget(null)
  }, [activePanel, activeTool, imageReplaceTarget, selectedElement, selectedElementData])

  useEffect(() => {
    let active = true
    const loadDesign = async () => {
      try {
        let draftId = id
        let local = loadDesignBackup(session.owner, draftId)
        if (!draftId && local?.linked) {
          draftId = local.linked
          local = loadDesignBackup(session.owner, draftId)
        }
        observed.current = local
        let stored
        if (draftId) {
          const draft = await readDraft(draftId, session.request)
          if (!active) return
          await session.verifyOwner()
          if (!active || session.signal.aborted) return
          if ('submittedOrderId' in draft) {
            setSubmitted(draft.submittedOrderId)
            return
          }
          const { orderState, updatedAt } = draft
          order.current = { id: draftId, state: orderState, updatedAt }
          const design = orderState.designAndContent?.design ?? orderState.design
          stored = recoverDesign(design, local, updatedAt, draftId)
        } else {
          stored = recoverDesign(undefined, local)
        }
        if (stored?.conflict) {
          setChoice(stored)
          return
        }
        if (stored?.pending) setUnlinked(stored)
        let next = stored?.document
        if (!next) {
          const catalog = await session.request('/api/orders/catalog')
          if (!catalog.ok) throw Error('Catalog unavailable')
          const { product } = await catalog.json()
          if (!active) return
          await session.verifyOwner()
          if (!active || session.signal.aborted) return
          next = initialDesign(undefined, product) ?? undefined
        }
        if (!next) {
          setOrderError("New print designs are paused while we confirm sizes and prices. You can still open a saved design.")
          return
        }
        doc.hydrate(next, stored?.target)
        if (stored) autosave.setRecovered(new Date(next.updatedAt).toLocaleTimeString())
        else autosave.setIdle()
        setLoaded(true)
      } catch {
        if (!active || session.signal.aborted) return
        setOrderError("We could not verify this design. Your saved artwork and browser copy are unchanged. Reopen the original draft or ask for help.")
      } finally {
        if (active && !session.signal.aborted) setIsLoading(false)
      }
    }
    void loadDesign()
    return () => { active = false }
    // Hydrate once per visit. Editing must not restart draft recovery. The
    // reply can arrive while another design is selected. Keep it hidden, so a
    // return before the switch completes does not wait for a discarded read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, id])

  // Open a submitted order only while its own link is selected.
  useEffect(() => {
    if (submitted && !switching && current()) router.replace('/orders/' + submitted)
  }, [submitted, switching, current, router])

  const { saveDesign, savingDesign, continueToOrder, returning, unlinked, setUnlinked, hasConflict,
    startSeparateCopy, linkPending, needsCopy } = useDesignerSave({
    session, order, doc, autosave, loaded: loaded && !placing && !switching, current, observed, onProblem: setOrderError,
    onReturn: id => router.replace('/orders/new?draftId=' + encodeURIComponent(id)),
  })

  const transition = useDesignTransition({
    visit, session, observed, draft: order.current, artwork: documentState, target: doc.target,
    busy: savingDesign || linkPending,
    // Until an online save is confirmed, the browser copy may be the only
    // other one. This includes a save that is still running.
    changed: loaded && !unlinked && (needsCopy || savingDesign || ['dirty', 'error', 'unconfirmed'].includes(autosave.status)),
  })
  const designerImages = useDesignerImages(
    switching || returning || unlinked ? null : placement, doc.applyDesignerImage, setPlacing, savingDesign,
  )
  useEffect(() => {
    saveDesignRef.current = saveDesign
  }, [saveDesign])

  // Guarded delete: postage (stamp/indicia) areas require explicit confirmation;
  // everything else deletes immediately. Routes every delete entry point.
  const requestDeleteElement = useCallback(
    (id: string) => {
      const el = activeElements.find((element) => element.id === id)
      if (el?.type === "postage") setPendingDelete(id)
      else doc.deleteElement(id)
    },
    [activeElements, doc],
  )

  useDesignerShortcuts({
    canEdit: () => loaded && !switching && !returning && !unlinked && !isPreviewOpen && current(),
    selectedElement,
    onClearSelection: () => setSelectedElement(null),
    onDelete: requestDeleteElement,
    onDuplicate: doc.duplicateElement,
    onUndo: doc.handleUndo,
    onRedo: doc.handleRedo,
    onNudge: (id, dx, dy) => {
      const el = activeElements.find((element) => element.id === id)
      if (el) doc.updateElement(id, { x: el.x + dx, y: el.y + dy })
    },
  })

  const handleReplaceImageRequest = (id: string) => {
    setSelectedElement(id)
    setImageReplaceTarget(id)
    setActiveTool("images")
    setActivePanel("modules")
  }

  const handleBackgroundChange = (next: typeof activeBackground) => {
    doc.commitDocument({
      ...documentState,
      backgrounds: { ...documentState.backgrounds, [activePage]: next },
      updatedAt: new Date().toISOString(),
    })
  }

  if (switching) return transition.blocked
    ? <RecoveryHold draftId={id} retry={transition.retry} />
    : <p className="px-6 py-12" role="status">Checking your changes before opening the next design…</p>
  if (isLoading || returning) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="mr-2 h-6 w-6 animate-spin" />Loading...</div>
  if (unlinked || choice?.conflict) return (
    <DesignConflict
      pending={Boolean(unlinked)}
      onCheck={continueToOrder}
      onRestore={choice?.conflict ? () => {
        const document = { ...choice.document, designId: undefined }
        const target = { id: crypto.randomUUID() }
        if (!storeDesignBackup(session.owner, order.current?.id, {
          document, target, draftRevision: order.current?.updatedAt, attempt: crypto.randomUUID(),
        }, choice.attempt, observed)) {
          setOrderError("The browser copy changed or could not be saved. Reopen your draft to check it.")
          return
        }
        setOrderError(null)
        doc.hydrate(document, target)
        setChoice(null)
        setLoaded(true)
        autosave.setDirty()
      } : undefined}
      onReturn={() => router.push(order.current
        ? '/orders/new?draftId=' + encodeURIComponent(order.current.id) : '/dashboard')}
      existing={Boolean(order.current)} error={orderError}
    />
  )
  if (!loaded) return orderError ? (
    <main className="mx-auto max-w-xl space-y-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">Design unavailable</h1>
      <p role="alert">{orderError}</p>
      <button className="underline" onClick={() => router.push(order.current
        ? '/orders/new?draftId=' + encodeURIComponent(order.current.id) : '/dashboard')}>
        {order.current ? 'Return to your draft' : 'Return to dashboard'}
      </button>
    </main>
  ) : null

  return (
    <div className={`flex h-screen flex-col overflow-hidden bg-gray-100 text-gray-900 dark:bg-gray-900 dark:text-gray-50 ${designerRootClass}`}>
      {orderError && <p role="alert" className="px-4 py-2 text-sm">{orderError}</p>}
      {hasConflict && (
        <div className="flex flex-wrap gap-3 px-4 pb-2 text-sm">
          <span>The saved version has changed. Leave it intact and keep your edits as a copy.</span>
          <button type="button" className="underline" onClick={startSeparateCopy}>Create a separate copy</button>
        </div>
      )}
      <DesignerHeader
        onUndo={doc.handleUndo}
        onRedo={doc.handleRedo}
        onSave={saveDesign}
        saveDisabled={hasConflict || savingDesign || placing}
        previewDisabled={placing}
        onPreview={() => setIsPreviewOpen(true)}
        onNext={continueToOrder}
        onToggleOrientation={doc.toggleOrientation}
        onTemplateChange={setPendingTemplate}
        onFormatChange={doc.setFormat}
        canUndo={doc.historyIndex > 0}
        canRedo={doc.historyIndex < doc.history.length - 1}
        orientation={documentState.orientation}
        templateId={documentState.templateId}
        formatId={doc.formatId}
        templates={templateOptions}
        savedLabel={autosave.label}
      />
      {designerImages.transfers && placement && (placing || designerImages.message || designerImages.error) && (
        <div role="status" className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          {placing ? "Checking your image before you save or continue." : designerImages.message}
          <button type="button" className="underline"
            disabled={placing || designerImages.isLoading}
            onClick={() => { void designerImages.loadImages() }}>Check image library again</button>
        </div>
      )}
      <EditorArtwork elements={activeElements} page={activePage} background={activeBackground}
        transfers={designerImages.transfers}>
        <main className="flex flex-1 overflow-hidden">
          <DesignerWorkspaceSidebar
            activePanel={activePanel}
            activeTool={activeTool}
            elements={activeElements}
            canvasSize={canvasSize}
            fonts={fonts}
            selectedElement={selectedElementData}
            selectedElementId={selectedElement}
            savedImages={designerImages.images}
            imageLibraryError={designerImages.error}
            isLoadingImages={designerImages.isLoading}
            isUploadingImage={placing}
            imagePickerMode={imageReplaceTarget ? "replace" : "insert"}
            onPanelChange={setActivePanel}
            onToolChange={(tool) => { setActiveTool(tool); if (tool !== "images") setImageReplaceTarget(null) }}
            onAddModule={doc.addElement}
            onUploadImage={designerImages.uploadImage}
            onInsertImage={designerImages.chooseImage}
            onSelectElement={(id) => { setSelectedElement(id); setActivePanel("inspector") }}
            onUpdateElement={doc.updateElement}
            onMoveLayer={doc.moveLayer}
            onReorderLayers={doc.reorderLayers}
            onToggleHidden={(id) => doc.updateElement(id, { hidden: !activeElements.find((element) => element.id === id)?.hidden })}
            onToggleLocked={(id) => doc.updateElement(id, { locked: !activeElements.find((element) => element.id === id)?.locked })}
            onDuplicate={doc.duplicateElement}
            onDelete={requestDeleteElement}
            onReplaceImageRequest={handleReplaceImageRequest}
            activePage={activePage}
            pageBackground={activeBackground}
            onBackgroundChange={handleBackgroundChange}
            specRects={specRects}
          />
          <CanvasArea
            elements={activeElements}
            fonts={fonts}
            selectedElement={selectedElement}
            mode={mode}
            onModeChange={setMode}
            onSelectElement={(id) => {
              setSelectedElement(id)
              if (id) setActivePanel("inspector")
            }}
            zoom={zoom}
            onZoomChange={setZoom}
            pan={pan}
            onPanChange={setPan}
            onUpdateElement={doc.updateElement}
            onDeleteElement={requestDeleteElement}
            onDuplicateElement={doc.duplicateElement}
            onToggleLock={(id) => doc.updateElement(id, { locked: !activeElements.find((element) => element.id === id)?.locked })}
            onDropModule={doc.addElement}
            onDropAsset={designerImages.chooseImage}
            canvasSize={canvasSize}
            specRects={canvasGuides(specRects, activePage)}
            background={activeBackground}
            onReplaceImageRequest={handleReplaceImageRequest}
          />
          <div className="w-48 border-l border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <PagesPanel activePage={activePage} onPageChange={page => {
          setImageReplaceTarget(null)
          setSelectedElement(null)
          setActivePage(page)
        }} orientation={documentState.orientation} />
          </div>
        </main>
      </EditorArtwork>
      {isPreviewOpen && (
        <PreviewModal
          request={session.request}
          documentState={documentState}
          canvasSize={canvasSize}
          orderState={order.current?.state}
          draftId={order.current?.id}
          draftRevision={order.current?.updatedAt}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Remove this postage area?"
        description="Stamp and Indicia areas are postal-compliance elements. Removing this may affect how your mailpiece is processed — you can re-add it from the Postage tab."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (pendingDelete) doc.deleteElement(pendingDelete)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
      <ConfirmDialog
        open={Boolean(template)}
        title={`Use ${template?.name ?? "this template"} for a new copy?`}
        description="This replaces both sides in the editor. Your saved original stays unchanged. The new copy keeps your size and orientation. Check the artwork and mailing areas before you continue."
        confirmLabel="Use template"
        onConfirm={() => {
          if (template) doc.handleTemplateChange(template.id)
          setPendingTemplate(null)
          setOrderError(null)
        }}
        onCancel={() => setPendingTemplate(null)}
      />
      <HelpButton />
    </div>
  )
}
