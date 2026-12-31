/**
 * Import Preview System
 * Provides comprehensive preview and error flagging before import
 */

import type {
  ImportIssue, ImportPreview, ImportSummary, PreviewOptions, PreviewRecord, RecordIssue,
} from './import-preview-types'
import {
  calculateRecordCompleteness, transformDataWithMappings, validateAddressFields,
  validateEmailField, validatePhoneField,
} from './import-preview-records'
import {
  calculateOverallQualityScore, estimateProcessingTime, generateRecommendations, generateSummaryIssues,
} from './import-preview-summary'
export type {
  ImportIssue, ImportPreview, ImportSummary, PreviewOptions, PreviewRecord, RecordIssue,
} from './import-preview-types'

/**
 * Generate import preview with comprehensive analysis
 */
export async function generateImportPreview(
  headers: string[],
  rows: string[][],
  columnMappings: Record<string, string>,
  options: PreviewOptions = {}
): Promise<ImportPreview> {
  const {
    maxPreviewRecords = 100,
    includeValidationDetails = true,
    requireEmail = false,
    requirePhone = false,
    requireAddress = false
  } = options

  // Transform data based on column mappings
  const transformedRecords = transformDataWithMappings(headers, rows, columnMappings)
  
  // Initialize counters and collections
  const issues: ImportIssue[] = []
  const records: PreviewRecord[] = []
  let validCount = 0
  let errorCount = 0
  let warningCount = 0
  const duplicateCount = 0
  
  const breakdown = {
    hasName: 0,
    hasEmail: 0,
    hasPhone: 0,
    hasAddress: 0,
    emailValid: 0,
    addressValid: 0
  }

  // Analyze each record (limit for preview)
  const recordsToAnalyze = transformedRecords.slice(0, maxPreviewRecords)
  
  for (let i = 0; i < recordsToAnalyze.length; i++) {
    const record = recordsToAnalyze[i]
    const rowNumber = i + 2 // +2 for header and 1-based indexing
    
    const recordIssues: RecordIssue[] = []
    let recordStatus: 'valid' | 'warning' | 'error' = 'valid'
    
    // Validate required fields
    if (!record.firstName && !record.lastName) {
      recordIssues.push({
        field: 'name',
        type: 'error',
        message: 'Missing both first and last name',
        suggestion: 'Add at least first or last name'
      })
      recordStatus = 'error'
    } else {
      breakdown.hasName++
    }

    // Email validation
    if (record.email) {
      breakdown.hasEmail++
      if (includeValidationDetails) {
        const emailIssues = validateEmailField(record.email)
        recordIssues.push(...emailIssues)
        if (emailIssues.some(issue => issue.type === 'error')) {
          recordStatus = 'error'
        } else if (emailIssues.some(issue => issue.type === 'warning')) {
          recordStatus = recordStatus === 'valid' ? 'warning' : recordStatus
        } else {
          breakdown.emailValid++
        }
      }
    } else if (requireEmail) {
      recordIssues.push({
        field: 'email',
        type: 'error',
        message: 'Email is required but missing',
        suggestion: 'Add email address'
      })
      recordStatus = 'error'
    }

    // Phone validation
    if (record.phone) {
      breakdown.hasPhone++
      if (includeValidationDetails) {
        const phoneIssues = validatePhoneField(record.phone)
        recordIssues.push(...phoneIssues)
        if (phoneIssues.some(issue => issue.type === 'error')) {
          recordStatus = 'error'
        } else if (phoneIssues.some(issue => issue.type === 'warning')) {
          recordStatus = recordStatus === 'valid' ? 'warning' : recordStatus
        }
      }
    } else if (requirePhone) {
      recordIssues.push({
        field: 'phone',
        type: 'error',
        message: 'Phone is required but missing',
        suggestion: 'Add phone number'
      })
      recordStatus = 'error'
    }

    // Address validation
    const hasCompleteAddress = record.address && record.city && record.state && record.zipCode
    if (hasCompleteAddress) {
      breakdown.hasAddress++
      if (includeValidationDetails) {
        const addressIssues = validateAddressFields(record)
        recordIssues.push(...addressIssues)
        if (addressIssues.some(issue => issue.type === 'error')) {
          recordStatus = 'error'
        } else if (addressIssues.some(issue => issue.type === 'warning')) {
          recordStatus = recordStatus === 'valid' ? 'warning' : recordStatus
          breakdown.addressValid++
        } else {
          breakdown.addressValid++
        }
      }
    } else if (requireAddress) {
      recordIssues.push({
        field: 'address',
        type: 'error',
        message: 'Complete address is required but missing',
        suggestion: 'Add street address, city, state, and ZIP code'
      })
      recordStatus = 'error'
    }

    // Calculate completeness score
    const completenessScore = calculateRecordCompleteness(record)

    // Create preview record
    const previewRecord: PreviewRecord = {
      rowNumber,
      data: record,
      status: recordStatus,
      issues: recordIssues,
      completenessScore
    }

    records.push(previewRecord)

    // Update counters
    if (recordStatus === 'error') {
      errorCount++
    } else if (recordStatus === 'warning') {
      warningCount++
    } else {
      validCount++
    }
  }

  // Generate summary issues
  generateSummaryIssues(issues, {
    totalRecords: transformedRecords.length,
    validCount,
    errorCount,
    warningCount,
    breakdown,
    requireEmail,
    requirePhone,
    requireAddress
  })

  // Calculate quality score
  const qualityScore = calculateOverallQualityScore(breakdown, transformedRecords.length)

  // Generate recommendations
  const recommendations = generateRecommendations(breakdown, transformedRecords.length, issues)

  // Determine if import can proceed
  const canProceed = errorCount === 0 && qualityScore >= 50

  // Estimate processing time
  const estimatedTime = estimateProcessingTime(transformedRecords.length)

  const summary: ImportSummary = {
    totalRecords: transformedRecords.length,
    validRecords: validCount,
    errorRecords: errorCount,
    warningRecords: warningCount,
    duplicateRecords: duplicateCount,
    qualityScore,
    breakdown
  }

  return {
    summary,
    records,
    issues,
    recommendations,
    canProceed,
    estimatedTime
  }
}
