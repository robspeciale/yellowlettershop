import type { ImportIssue, ImportSummary } from './import-preview-types'

/**
 * Generate summary issues
 */
export function generateSummaryIssues(
  issues: ImportIssue[],
  stats: {
    totalRecords: number
    validCount: number
    errorCount: number
    warningCount: number
    breakdown: ImportSummary['breakdown']
    requireEmail: boolean
    requirePhone: boolean
    requireAddress: boolean
  }
): void {
  const { totalRecords, errorCount, warningCount, breakdown, requireEmail, requirePhone, requireAddress } = stats

  // Critical issues
  if (errorCount > 0) {
    issues.push({
      type: 'critical',
      category: 'validation',
      message: `${errorCount} records have critical errors that prevent import`,
      affectedRecords: errorCount,
      suggestion: 'Fix validation errors before proceeding with import'
    })
  }

  // Missing required fields
  if (requireEmail && breakdown.hasEmail < totalRecords) {
    const missing = totalRecords - breakdown.hasEmail
    issues.push({
      type: 'critical',
      category: 'validation',
      message: `${missing} records missing required email addresses`,
      affectedRecords: missing,
      suggestion: 'Add email addresses to all records or change requirements'
    })
  }

  if (requirePhone && breakdown.hasPhone < totalRecords) {
    const missing = totalRecords - breakdown.hasPhone
    issues.push({
      type: 'critical',
      category: 'validation',
      message: `${missing} records missing required phone numbers`,
      affectedRecords: missing,
      suggestion: 'Add phone numbers to all records or change requirements'
    })
  }

  if (requireAddress && breakdown.hasAddress < totalRecords) {
    const missing = totalRecords - breakdown.hasAddress
    issues.push({
      type: 'critical',
      category: 'validation',
      message: `${missing} records missing required address information`,
      affectedRecords: missing,
      suggestion: 'Add complete address information or change requirements'
    })
  }

  // Warning issues
  if (warningCount > 0) {
    issues.push({
      type: 'warning',
      category: 'validation',
      message: `${warningCount} records have warnings that may affect quality`,
      affectedRecords: warningCount,
      suggestion: 'Review and fix warnings to improve data quality'
    })
  }

  // Completeness issues
  const emailCompleteness = (breakdown.hasEmail / totalRecords) * 100
  if (emailCompleteness < 50) {
    issues.push({
      type: 'warning',
      category: 'completeness',
      message: `Only ${Math.round(emailCompleteness)}% of records have email addresses`,
      affectedRecords: totalRecords - breakdown.hasEmail,
      suggestion: 'Consider adding more email addresses for better campaign reach'
    })
  }

  const addressCompleteness = (breakdown.hasAddress / totalRecords) * 100
  if (addressCompleteness < 50) {
    issues.push({
      type: 'warning',
      category: 'completeness',
      message: `Only ${Math.round(addressCompleteness)}% of records have complete addresses`,
      affectedRecords: totalRecords - breakdown.hasAddress,
      suggestion: 'Consider adding more address information for direct mail campaigns'
    })
  }
}

/**
 * Calculate overall quality score
 */
export function calculateOverallQualityScore(breakdown: ImportSummary['breakdown'], totalRecords: number): number {
  if (totalRecords === 0) return 0

  const nameScore = (breakdown.hasName / totalRecords) * 25
  const emailScore = (breakdown.hasEmail / totalRecords) * 25
  const phoneScore = (breakdown.hasPhone / totalRecords) * 20
  const addressScore = (breakdown.hasAddress / totalRecords) * 20
  const validationScore = ((breakdown.emailValid + breakdown.addressValid) / (breakdown.hasEmail + breakdown.hasAddress || 1)) * 10

  return Math.round(nameScore + emailScore + phoneScore + addressScore + validationScore)
}

/**
 * Generate recommendations
 */
export function generateRecommendations(breakdown: ImportSummary['breakdown'], totalRecords: number, issues: ImportIssue[]): string[] {
  const recommendations: string[] = []

  // Critical recommendations
  const criticalIssues = issues.filter(issue => issue.type === 'critical')
  if (criticalIssues.length > 0) {
    recommendations.push('Fix all critical errors before importing to ensure data quality')
  }

  // Data completeness recommendations
  const emailPercent = (breakdown.hasEmail / totalRecords) * 100
  if (emailPercent < 70) {
    recommendations.push('Consider adding more email addresses to improve digital marketing capabilities')
  }

  const addressPercent = (breakdown.hasAddress / totalRecords) * 100
  if (addressPercent < 70) {
    recommendations.push('Consider adding more complete addresses for direct mail campaigns')
  }

  // Validation recommendations
  const emailValidPercent = breakdown.hasEmail > 0 ? (breakdown.emailValid / breakdown.hasEmail) * 100 : 0
  if (emailValidPercent < 80) {
    recommendations.push('Run email validation to improve deliverability rates')
  }

  const addressValidPercent = breakdown.hasAddress > 0 ? (breakdown.addressValid / breakdown.hasAddress) * 100 : 0
  if (addressValidPercent < 80) {
    recommendations.push('Run address validation to improve mail delivery rates')
  }

  // General recommendations
  if (totalRecords > 1000) {
    recommendations.push('Large import detected - consider using background processing for better performance')
  }

  if (recommendations.length === 0) {
    recommendations.push('Data looks good! Ready to proceed with import')
  }

  return recommendations
}

/**
 * Estimate processing time
 */
export function estimateProcessingTime(recordCount: number): number {
  // Base time: 1 second per 100 records
  // Additional time for validation: 0.5 seconds per 100 records
  // Minimum 5 seconds, maximum 300 seconds (5 minutes)
  
  const baseTime = Math.ceil(recordCount / 100)
  const validationTime = Math.ceil(recordCount / 200)
  const totalTime = baseTime + validationTime
  
  return Math.min(Math.max(totalTime, 5), 300)
}
