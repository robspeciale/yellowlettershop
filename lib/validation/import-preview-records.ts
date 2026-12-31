import type { RecordIssue } from './import-preview-types'

/**
 * Transform data based on column mappings
 */
export function transformDataWithMappings(
  headers: string[],
  rows: string[][],
  columnMappings: Record<string, string>
): Record<string, string>[] {
  const transformedRows = []
  
  for (const row of rows) {
    const transformedRow: Record<string, string> = {}
    
    headers.forEach((header, index) => {
      const systemField = columnMappings[header]
      if (systemField && systemField !== '') {
        transformedRow[systemField] = row[index] || ''
      }
    })
    
    // Only include rows that have at least one mapped field with data
    if (Object.values(transformedRow).some(value => value !== '')) {
      transformedRows.push(transformedRow)
    }
  }
  
  return transformedRows
}

/**
 * Validate email field
 */
export function validateEmailField(email: string): RecordIssue[] {
  const issues: RecordIssue[] = []
  
  if (!email.trim()) {
    return issues
  }

  // Basic format check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) {
    issues.push({
      field: 'email',
      type: 'error',
      message: 'Invalid email format',
      suggestion: 'Check email format (example@domain.com)'
    })
    return issues
  }

  // Check for common issues
  if (email.includes('..')) {
    issues.push({
      field: 'email',
      type: 'warning',
      message: 'Email contains consecutive dots',
      suggestion: 'Verify email address is correct'
    })
  }

  if (email.length > 254) {
    issues.push({
      field: 'email',
      type: 'error',
      message: 'Email address is too long',
      suggestion: 'Email must be under 254 characters'
    })
  }

  // Check for suspicious patterns
  if (/test|example|sample|dummy/i.test(email)) {
    issues.push({
      field: 'email',
      type: 'warning',
      message: 'Email appears to be a test/example address',
      suggestion: 'Verify this is a real email address'
    })
  }

  return issues
}

/**
 * Validate phone field
 */
export function validatePhoneField(phone: string): RecordIssue[] {
  const issues: RecordIssue[] = []
  
  if (!phone.trim()) {
    return issues
  }

  const digits = phone.replace(/\D/g, '')
  
  if (digits.length < 10) {
    issues.push({
      field: 'phone',
      type: 'error',
      message: 'Phone number appears incomplete',
      suggestion: 'Phone number should have at least 10 digits'
    })
  } else if (digits.length > 11) {
    issues.push({
      field: 'phone',
      type: 'warning',
      message: 'Phone number has too many digits',
      suggestion: 'Verify phone number format'
    })
  } else if (digits.length === 11 && !digits.startsWith('1')) {
    issues.push({
      field: 'phone',
      type: 'warning',
      message: 'Unusual phone number format',
      suggestion: 'Verify country code and format'
    })
  }

  // Check for suspicious patterns
  if (/^(\d)\1{9,}$/.test(digits)) {
    issues.push({
      field: 'phone',
      type: 'warning',
      message: 'Phone number has repeating digits',
      suggestion: 'Verify this is a real phone number'
    })
  }

  return issues
}

/**
 * Validate address fields
 */
export function validateAddressFields(record: Record<string, string>): RecordIssue[] {
  const issues: RecordIssue[] = []

  // ZIP code validation
  if (record.zipCode) {
    const zipRegex = /^\d{5}(-\d{4})?$/
    if (!zipRegex.test(record.zipCode)) {
      issues.push({
        field: 'zipCode',
        type: 'error',
        message: 'Invalid ZIP code format',
        suggestion: 'Use 5-digit or ZIP+4 format (12345 or 12345-6789)'
      })
    }
  }

  // State validation
  if (record.state) {
    const validStates = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC']
    
    if (!validStates.includes(record.state.toUpperCase())) {
      issues.push({
        field: 'state',
        type: 'warning',
        message: 'State abbreviation not recognized',
        suggestion: 'Use standard 2-letter state abbreviation'
      })
    }
  }

  // Address completeness
  if (!record.address || record.address.length < 5) {
    issues.push({
      field: 'address',
      type: 'warning',
      message: 'Street address appears incomplete',
      suggestion: 'Verify street address is complete'
    })
  }

  return issues
}

/**
 * Calculate record completeness score
 */
export function calculateRecordCompleteness(record: Record<string, string>): number {
  let score = 0
  const fields = ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'state', 'zipCode']
  
  fields.forEach(field => {
    if (record[field] && record[field].trim()) {
      score += 12.5 // 100 / 8 fields
    }
  })

  return Math.round(score)
}
