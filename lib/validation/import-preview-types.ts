export interface ImportPreview {
  summary: ImportSummary
  records: PreviewRecord[]
  issues: ImportIssue[]
  recommendations: string[]
  canProceed: boolean
  estimatedTime: number // seconds
}

export interface ImportSummary {
  totalRecords: number
  validRecords: number
  errorRecords: number
  warningRecords: number
  duplicateRecords: number
  qualityScore: number // 0-100
  breakdown: {
    hasName: number
    hasEmail: number
    hasPhone: number
    hasAddress: number
    emailValid: number
    addressValid: number
  }
}

export interface PreviewRecord {
  rowNumber: number
  data: Record<string, string>
  status: 'valid' | 'warning' | 'error'
  issues: RecordIssue[]
  completenessScore: number
  duplicateInfo?: {
    confidence: number
    matchedRecords: number
    suggestedAction: string
  }
}

export interface RecordIssue {
  field: string
  type: 'error' | 'warning' | 'info'
  message: string
  suggestion?: string
}

export interface ImportIssue {
  type: 'critical' | 'warning' | 'info'
  category: 'validation' | 'duplicates' | 'format' | 'completeness'
  message: string
  affectedRecords: number
  suggestion: string
}

export interface PreviewOptions {
  maxPreviewRecords?: number
  includeValidationDetails?: boolean
  checkDuplicates?: boolean
  requireEmail?: boolean
  requirePhone?: boolean
  requireAddress?: boolean
}
