"use client"

import React, { useState } from 'react'
import type { OrderStepProps, ListDataSelection } from '@/types/orders'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FileText } from 'lucide-react'
import { DataSourceSelectionButtons } from './DataSourceSelectionButtons'
import { DataSourceDetailsSection } from './DataSourceDetailsSection'

export function DataAndMappingStep({ orderState, onUpdateState }: OrderStepProps) {
  const [activeTab, setActiveTab] = useState('select-data-source')
  const [fileError, setFileError] = useState('')
  const list = orderState.dataAndMapping?.listData ?? orderState.listData
  const hasListData = Boolean(list?.uploadedFile || list?.selectedListId || list?.manualRecords?.length)

  const handleDataComplete = (listData: ListDataSelection & { source?: string }) => {
    setActiveTab('select-data-source')
    setFileError('')
    onUpdateState({
      listData,
      dataAndMapping: { listData },
      columnMapping: undefined,
      addressValidation: undefined,
      accuzipValidation: undefined,
    })
  }

  const handleFileUpload = (file: File) => {
    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      setFileError('Please upload a CSV or XLSX file.')
      return
    }
    handleDataComplete({ source: 'upload', useMailingData: true, dataSource: 'upload', uploadedFile: file })
  }

  return (
    <div className="w-full space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Data & Mapping</h2>
        <p className="text-gray-600">
          Select your data source and map columns to YLS fields
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>Configure Your Mailing Data</span>
          </CardTitle>
          <CardDescription>
            Choose your data source and complete the mapping process
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataSourceSelectionButtons
            orderState={orderState}
            onDataComplete={handleDataComplete}
          />

          {fileError && <p role="alert">{fileError}</p>}
          <DataSourceDetailsSection
            activeTab={activeTab}
            onTabChange={setActiveTab}
            hasListData={hasListData}
            orderState={orderState}
            onFileUpload={handleFileUpload}
            onDataComplete={handleDataComplete}
          />
        </CardContent>
      </Card>

    </div>
  )
}
