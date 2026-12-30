'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDraftSession } from '../private-draft-session'
import { ColumnMappingStep } from './ColumnMappingStep'
import { Button } from '@/components/ui/button'
import { Upload, File, CheckCircle } from 'lucide-react'
import { OrderState, ListDataSelection } from '@/types/orders'
import { useEffect, useRef, useState } from 'react'
import { ManualEntryForm } from './ManualEntryForm'

// UI-level data-source discriminator carried on listData via the loosely typed
// onDataComplete callback (distinct from the persisted `dataSource` enum).
type ListDataWithSource = ListDataSelection & {
  source?: 'upload' | 'existing' | 'manual'
}

function ExistingLists({ selected, onSelect }: {
  selected?: string
  onSelect: (id: string) => void
}) {
  const session = useDraftSession()
  const [lists, setLists] = useState<{ id: string; name: string }[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    session.request('/api/orders/upload-list', { signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error('Unable to load lists')
        const data = await res.json()
        if (!controller.signal.aborted && !session.signal.aborted) setLists(data.lists)
      })
      .catch(() => { if (!controller.signal.aborted && !session.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt, session])
  if (failed) return <p role="alert">Could not load lists. <Button onClick={() => setAttempt(n => n + 1)}>Try again</Button></p>
  if (!lists) return <p role="status">Loading your lists…</p>
  if (!lists.length) return <p>No saved mailing lists. Upload a file or add recipients manually.</p>
  return (
    <label className="block">
      Choose a saved mailing list
      <select className="mt-2 block w-full rounded-md border p-2" value={selected ?? ''}
        onChange={event => onSelect(event.target.value)}>
        <option value="">Select a list</option>
        {lists.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  )
}

interface DataSourceDetailsSectionProps {
  activeTab: string
  onTabChange: (tab: string) => void
  hasListData: boolean
  orderState: OrderState
  onFileUpload?: (file: File) => void
  onDataComplete?: (listData: ListDataWithSource) => void
}

export function DataSourceDetailsSection({
  activeTab,
  onTabChange,
  hasListData,
  orderState,
  onFileUpload,
  onDataComplete
}: DataSourceDetailsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isDragActive, setIsDragActive] = useState(false)
  const [isHovering, setIsHovering] = useState(false)

  const handleFileSelect = (file: File) => {
    if (onFileUpload) {
      onFileUpload(file)
      // Reset hover state after successful upload
      setIsHovering(false)
      setIsDragActive(false)
    }
  }

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      handleFileSelect(file)
      event.target.value = ''
    }
  }

  const handleChooseFileClick = () => {
    fileInputRef.current?.click()
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragActive(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragActive(false)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragActive(false)

    const files = e.dataTransfer.files
    if (files && files[0]) {
      handleFileSelect(files[0])
    }
  }

  const handleAreaClick = () => {
    handleChooseFileClick()
  }

  // Only show the section if a data source has been selected
  const list = (orderState.dataAndMapping?.listData ?? orderState.listData) as ListDataWithSource | undefined
  const currentSource = list?.selectedListId ? 'existing' : list?.source ?? (
    list?.dataSource === 'manual_entry' ? 'manual' : list?.dataSource === 'upload' ? 'upload' : undefined
  )
  const uploadedFile = orderState.dataAndMapping?.listData?.uploadedFile || orderState.listData?.uploadedFile

  if (!currentSource) {
    return null
  }

  return (
    <div className="mt-8">
      <Tabs value={activeTab} onValueChange={onTabChange}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="select-data-source">1. Select Data Source</TabsTrigger>
          <TabsTrigger
            value="map-columns"
            disabled={!hasListData}
          >
            2. Map Columns
          </TabsTrigger>
        </TabsList>

        <TabsContent value="select-data-source" className="space-y-4">
          {currentSource === 'upload' && (
            <div className="space-y-4">
              <h4 className="text-md font-medium">Upload Your Mailing List</h4>

              {uploadedFile ? (
                // Success state - show uploaded file
                <div className="border-2 border-dashed border-green-400 bg-green-50 rounded-lg p-8 text-center">
                  <CheckCircle className="h-8 w-8 mx-auto mb-4 text-green-600" />
                  <p className="mb-2 text-green-700 font-medium">File selected. Confirm the mapping to save it.</p>
                  <p className="text-sm text-green-600 mb-4">{uploadedFile.name}</p>
                  <Button
                    variant="outline"
                    onClick={handleChooseFileClick}
                    className="border-green-400 text-green-700 hover:bg-green-100"
                  >
                    <File className="h-4 w-4 mr-2" />
                    Choose Different File
                  </Button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </div>
              ) : (
                // Upload state
                <div
                  className={`
                    border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all
                    ${isDragActive || isHovering
                      ? 'border-yellow-400 bg-yellow-50 text-yellow-700'
                      : 'border-gray-300 hover:border-gray-400 hover:bg-gray-50'
                    }
                  `}
                  onClick={handleAreaClick}
                  onDragEnter={handleDragEnter}
                  onDragLeave={handleDragLeave}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onMouseEnter={() => setIsHovering(true)}
                  onMouseLeave={() => setIsHovering(false)}
                >
                  <Upload className={`h-8 w-8 mx-auto mb-4 ${isDragActive || isHovering ? 'text-yellow-600' : 'text-gray-400'}`} />
                  <p className={`mb-4 ${isDragActive || isHovering ? 'text-yellow-700' : 'text-gray-600'}`}>
                    {isDragActive ? 'Drop your file here' : 'Drag and drop your CSV or XLSX file here'}
                  </p>
                  <Button
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleChooseFileClick()
                    }}
                    className={isDragActive || isHovering ? 'border-yellow-400 text-yellow-700 hover:bg-yellow-100' : ''}
                  >
                    <File className="h-4 w-4 mr-2" />
                    Choose File
                  </Button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </div>
              )}
            </div>
          )}

          {currentSource === 'existing' && (
            <div className="space-y-4">
              <h4 className="text-md font-medium">Select Existing List</h4>
              <ExistingLists selected={list?.selectedListId} onSelect={id => onDataComplete?.({
                source: 'existing', dataSource: 'mlm_select', useMailingData: true, selectedListId: id || undefined,
              })} />
            </div>
          )}

          {currentSource === 'manual' && (
            <div className="space-y-4">
              <h4 className="text-md font-medium">Enter Recipients Manually</h4>
              <ManualEntryForm
                records={
                  // Stored records are snake_case (the AccuZip/proof/dispatch
                  // contract); the form works in camelCase — translate on the
                  // way IN so previously added recipients display and survive.
                  ((list?.manualRecords ?? []) as (import('@/types/orders').ManualRecord &
                    Partial<import('./ManualEntryForm').ManualRecord>)[]).map(r => ({
                    id: r.id ?? crypto.randomUUID(),
                    firstName: r.firstName ?? r.first_name ?? '',
                    lastName: r.lastName ?? r.last_name ?? '',
                    addressLine1: r.addressLine1 ?? r.address_line_1 ?? '',
                    addressLine2: r.addressLine2 ?? r.address_line_2 ?? '',
                    city: r.city ?? '',
                    state: r.state ?? '',
                    zipCode: r.zipCode ?? r.zip_code ?? ''
                  }))
                }
                onRecordsChange={(records) => {
                  // Normalize camelCase → snake_case for AccuZip compatibility.
                  const normalized = records.map(r => ({
                    first_name: r.firstName,
                    last_name: r.lastName,
                    address_line_1: r.addressLine1,
                    address_line_2: r.addressLine2,
                    city: r.city,
                    state: r.state,
                    zip_code: r.zipCode,
                    id: r.id
                  }))
                  onDataComplete?.({
                    source: 'manual',
                    useMailingData: true,
                    dataSource: 'manual_entry',
                    manualRecords: normalized,
                    totalRecords: records.length
                  })
                }}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="map-columns" className="space-y-4">
          <ColumnMappingStep orderState={orderState} />
        </TabsContent>
      </Tabs>
    </div>
  )
}