"use client"

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { FileText, Eye, Zap, RotateCcw, Download, BarChart3 } from 'lucide-react'
import { EnhancedColumnMappingSelector } from './EnhancedColumnMappingSelector'
import { DataPreview } from './DataPreview'
import { MappingValidation } from './MappingValidation'
import { performSmartAutoMapping } from './utils'
import { readUpload } from '@/lib/orders/persist-upload'
import { getMailingListRecords } from '@/lib/supabase/mailing-lists'
import {
  ColumnMappingData,
  ColumnMappingProps,
  YLS_FIELDS,
  REQUIRED_FIELDS,
  MappingValidation as ValidationResult
} from './types'

export function ColumnMappingPage({
  sourceFile,
  sourceData,
  onMappingComplete,
  mode,
  listId,
  listName
}: ColumnMappingProps) {
  const [mappingData, setMappingData] = useState<ColumnMappingData>({
    sourceColumns: [],
    mappedFields: {},
    previewData: [],
    requiredFields: REQUIRED_FIELDS,
    optionalFields: YLS_FIELDS.filter(f => !f.required).map(f => f.key)
  })
  
  const [showPreview, setShowPreview] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [useStreamlined, setUseStreamlined] = useState(true)
  const [useDragDrop, setUseDragDrop] = useState(true)
  const [showStats, setShowStats] = useState(false)
  const [mappingVersion, setMappingVersion] = useState(0)

  const [loadedSource, setLoadedSource] = useState<File | unknown[] | string>()
  const [fileError, setFileError] = useState(false)
  const source = sourceFile ?? sourceData ?? listId

  useEffect(() => {
    let current = true
    setFileError(false)
    setLoadedSource(undefined)
    setIsLoading(true)
    async function load() {
      try {
        const data = sourceFile ? await readUpload(sourceFile) : sourceData ??
          (listId ? (await getMailingListRecords(listId, { limit: 10 })).data : null)
        if (!current) return
        if (!data?.length) throw new Error('Missing mailing data')
        const sourceColumns = Object.keys(data[0])
        const blank = Object.fromEntries(YLS_FIELDS.map(({ key }) => [key, null]))
        setMappingData({
          sourceColumns,
          mappedFields: performSmartAutoMapping(sourceColumns, [], blank),
          previewData: data.slice(0, 10),
          recordCount: data.length,
          requiredFields: REQUIRED_FIELDS,
          optionalFields: YLS_FIELDS.filter(f => !f.required).map(f => f.key),
        })
      } catch {
        if (current) setFileError(true)
      } finally {
        if (current) {
          setLoadedSource(source)
          setIsLoading(false)
        }
      }
    }
    void load()
    return () => { current = false }
  }, [source, sourceFile, sourceData, listId])

  const validation = useMemo<ValidationResult>(() => {
    const data = mappingData
    const errors: string[] = []
    const warnings: string[] = []
    
    // Check required fields
    const unmappedRequired = REQUIRED_FIELDS.filter(field => !data.mappedFields[field])
    if (unmappedRequired.length > 0) {
      errors.push(`Required fields not mapped: ${unmappedRequired.join(', ')}`)
    }

    // Check for duplicate mappings
    const mappedColumns = Object.values(data.mappedFields).filter(Boolean)
    const duplicates = mappedColumns.filter((col, index) => 
      mappedColumns.indexOf(col) !== index
    )
    if (duplicates.length > 0) {
      errors.push(`Duplicate mappings detected: ${duplicates.join(', ')}`)
    }

    const recommendedFields = mode === 'order-workflow' ? [] : ['email', 'phone']
    const unmappedRecommended = recommendedFields.filter(field => !data.mappedFields[field])
    if (unmappedRecommended.length > 0) {
      warnings.push(`Consider mapping these useful fields: ${unmappedRecommended.join(', ')}`)
    }

    const validation: ValidationResult = {
      isValid: errors.length === 0,
      errors,
      warnings,
      requiredFieldsMapped: unmappedRequired.length === 0
    }

    return validation
  }, [mappingData, mode])

  const handleMappingChange = (ylsField: string, sourceColumn: string | null) => {
    setMappingData(current => ({
      ...current, mappedFields: { ...current.mappedFields, [ylsField]: sourceColumn },
    }))
  }

  const handleBulkMappingChange = useCallback((mappedFields: Record<string, string | null>) => {
    setMappingData(current => ({ ...current, mappedFields }))
  }, [])

  // A toolbar replacement supersedes the other picker's undo history.
  const replaceSelections = (fields: ColumnMappingData['mappedFields']) => {
    handleBulkMappingChange(fields)
    setMappingVersion(version => version + 1)
  }
  const autoMap = () => replaceSelections(
    performSmartAutoMapping(mappingData.sourceColumns, [], mappingData.mappedFields)
  )
  const clearAllMappings = () => replaceSelections(Object.fromEntries(YLS_FIELDS.map(({ key }) => [key, null])))

  const handleExport = useCallback(() => {
    const exportData = {
      mappings: mappingData.mappedFields,
      sourceColumns: mappingData.sourceColumns,
      timestamp: new Date().toISOString()
    }
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json'
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `column-mappings-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [mappingData])

  const handleContinue = () => {
    if (validation.isValid) {
      onMappingComplete(mappingData)
    }
  }

  const getDataSourceName = () => {
    if (sourceFile) {
      return sourceFile.name
    } else if (listName) {
      return listName
    } else if (sourceData && sourceData.length > 0) {
      return `${sourceData.length} manual records`
    }
    return null
  }

  if (fileError && loadedSource === source) return <p role="alert">Check your CSV or XLSX file. Use a unique heading for each column, UTF-8 for CSV and one worksheet for Excel. Choose the corrected file in Select Data Source.</p>

  if (isLoading || loadedSource !== source) {
    return (
      <div className="min-h-screen bg-gray-50 px-4 sm:px-6 lg:px-8 py-6">
        <div className="w-full">
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">Processing your file...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Main Content */}
      <div className="w-full px-4 sm:px-6 lg:px-8 py-6">
        <div className="space-y-6">
          {/* Top Section - Column Mapping */}
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <FileText className="h-5 w-5" />
                    <span>Column Mapping</span>
                    {getDataSourceName() && (
                      <>
                        <span className="text-gray-400">•</span>
                        <span className="min-w-0 break-words text-sm font-normal text-gray-600">{getDataSourceName()}</span>
                      </>
                    )}
                  </CardTitle>
                  <CardDescription>
                    Map your file columns to YLS fields. Required fields must be mapped to continue.
                  </CardDescription>
                </div>

                {/* Action Toolbar */}
                <div className="flex items-center flex-wrap gap-2">
                  {/* Interface Toggles */}
                  <div className="flex items-center space-x-2">
                    <Label htmlFor="streamlined-toggle" className="text-sm">
                      Streamlined
                    </Label>
                    <Switch
                      id="streamlined-toggle"
                      checked={useStreamlined}
                      onCheckedChange={setUseStreamlined}
                    />
                  </div>
                  {!useStreamlined && (
                    <div className="flex items-center space-x-2">
                      <Label htmlFor="dragdrop-toggle" className="text-sm">
                        Drag & Drop
                      </Label>
                      <Switch
                        id="dragdrop-toggle"
                        checked={useDragDrop}
                        onCheckedChange={setUseDragDrop}
                      />
                    </div>
                  )}
                  <div className="hidden h-4 w-px bg-gray-300 mx-2 sm:block" />

                  {/* Action Buttons */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={autoMap}
                    className="flex items-center space-x-1"
                  >
                    <Zap className="w-3 h-3" />
                    <span>Auto-Map</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearAllMappings}
                    className="flex items-center space-x-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear All</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExport}
                    className="flex items-center space-x-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPreview(!showPreview)}
                    className="flex items-center space-x-1"
                  >
                    <Eye className="w-3 h-3" />
                    <span>{showPreview ? 'Hide' : 'Show'} Preview</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowStats(!showStats)}
                    className="flex items-center space-x-1"
                  >
                    <BarChart3 className="w-3 h-3" />
                    <span>{showStats ? 'Hide' : 'Show'} Stats</span>
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <EnhancedColumnMappingSelector
                key={mappingVersion}
                mappingData={mappingData}
                onMappingChange={handleMappingChange}
                onBulkMappingChange={handleBulkMappingChange}
                validation={validation}
                useStreamlined={useStreamlined}
                useDragDrop={useDragDrop}
                showStats={showStats}
              />
            </CardContent>
          </Card>

          <MappingValidation validation={validation} />
          {mode === 'order-workflow' && (
            <Button className="h-auto max-w-full whitespace-normal" disabled={!validation.isValid} onClick={handleContinue}>Confirm mapping and save list</Button>
          )}

          {/* Bottom Section - Data Preview */}
          {showPreview && (
            <Card>
              <CardHeader>
                <CardTitle>Data Preview</CardTitle>
                <CardDescription>
                  Preview how your data will appear after mapping
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataPreview
                  mappingData={mappingData}
                  validation={validation}
                />
              </CardContent>
            </Card>
          )}
        </div>

      </div>
    </div>
  )
}
