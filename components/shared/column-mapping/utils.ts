import { ColumnStatistics } from './types'

/**
 * Analyze data columns to generate statistics
 */
export function analyzeColumnData(data: Record<string, unknown>[]): ColumnStatistics[] {
  if (!data || data.length === 0) return []

  const columns = Object.keys(data[0] || {})
  const totalRows = data.length

  return columns.map(columnName => {
    const values = data.map(row => row[columnName])
    const filledValues = values.filter(val => val !== null && val !== undefined && val !== '')
    const filledRows = filledValues.length
    const emptyRows = totalRows - filledRows
    const uniqueValues = new Set(filledValues).size
    const completeness = totalRows > 0 ? Math.round((filledRows / totalRows) * 100) : 0

    // Get sample values (first 5 unique non-empty values)
    const sampleValues = Array.from(new Set(filledValues))
      .slice(0, 5)
      .map(val => String(val).slice(0, 20)) // Truncate long values

    // Detect data type
    const dataType = detectDataType(filledValues)

    return {
      columnName,
      totalRows,
      filledRows,
      emptyRows,
      uniqueValues,
      sampleValues,
      dataType,
      completeness
    }
  })
}

/**
 * Detect the data type of a column based on its values
 */
function detectDataType(values: unknown[]): ColumnStatistics['dataType'] {
  if (values.length === 0) return 'text'

  // Take a sample of values for analysis
  const sample = values.slice(0, Math.min(100, values.length))

  let numberCount = 0
  let emailCount = 0
  let phoneCount = 0
  let addressCount = 0

  for (const value of sample) {
    const str = String(value).trim()

    // Check for numbers
    if (!isNaN(Number(str)) && str !== '') {
      numberCount++
    }

    // Check for emails
    if (isEmail(str)) {
      emailCount++
    }

    // Check for phone numbers
    if (isPhone(str)) {
      phoneCount++
    }

    // Check for addresses (basic heuristic)
    if (isAddress(str)) {
      addressCount++
    }
  }

  const threshold = sample.length * 0.7 // 70% threshold

  if (emailCount >= threshold) return 'email'
  if (phoneCount >= threshold) return 'phone'
  if (addressCount >= threshold) return 'address'
  if (numberCount >= threshold) return 'number'

  // Check for mixed types
  const typeCount = [numberCount, emailCount, phoneCount, addressCount].filter(count => count > 0).length
  if (typeCount > 1) return 'mixed'

  return 'text'
}

/**
 * Check if a string is likely an email address
 */
function isEmail(str: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(str)
}

/**
 * Check if a string is likely a phone number
 */
function isPhone(str: string): boolean {
  // Remove all non-digit characters
  const digitsOnly = str.replace(/\D/g, '')

  // Check for common phone number lengths (7-15 digits)
  if (digitsOnly.length < 7 || digitsOnly.length > 15) return false

  // Check for common phone patterns
  const phonePatterns = [
    /^\(\d{3}\)\s?\d{3}-?\d{4}$/, // (123) 456-7890
    /^\d{3}-?\d{3}-?\d{4}$/, // 123-456-7890
    /^\d{10,11}$/, // 1234567890 or 11234567890
    /^\+\d{1,4}\s?\d{7,14}$/ // +1 1234567890
  ]

  return phonePatterns.some(pattern => pattern.test(str))
}

/**
 * Check if a string is likely a street address
 */
function isAddress(str: string): boolean {
  // Basic heuristics for street addresses
  const addressIndicators = [
    /\b\d+\s+\w+\s+(st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|ct|court|pl|place|way|pkwy|parkway)\b/i,
    /\b\d+\s+[a-zA-Z\s]+\s+(st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|ct|court|pl|place|way|pkwy|parkway)\b/i,
    /^\d+\s+\w+/i // Starts with number followed by word
  ]

  return addressIndicators.some(pattern => pattern.test(str))
}

// Only a complete, unambiguous heading can select a field automatically.
// Removing all non-Latin characters used to turn some labels into the empty
// string. Substring matching then offered the same column for several fields.
const aliases: Record<string, string[]> = {
  first_name: ['firstname', 'first', 'fname', 'givenname'],
  last_name: ['lastname', 'last', 'lname', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'mail'],
  phone: ['phone', 'phonenumber', 'telephone', 'mobile', 'cell', 'tel'],
  address_line_1: ['address', 'address1', 'addressline1', 'street', 'streetaddress', 'mailingaddress', 'mailingaddress1'],
  address_line_2: ['address2', 'addressline2', 'unit', 'apt', 'suite', 'apartment', 'mailingaddress2'],
  city: ['city', 'town', 'municipality', 'mailingcity'],
  state: ['state', 'st', 'province', 'region', 'mailingstate'],
  zip_code: ['zip', 'zipcode', 'postal', 'postalcode', 'postcode', 'mailingzip', 'mailingzipcode'],
  company: ['company', 'companyname', 'business', 'organization', 'org'],
  property_type: ['propertytype', 'proptype'],
  bedrooms: ['bedrooms', 'beds', 'bedroomcount'],
  bathrooms: ['bathrooms', 'baths', 'bathroomcount'],
  square_feet: ['squarefeet', 'sqft', 'size'],
  year_built: ['yearbuilt', 'builtyear', 'constructionyear'],
  estimated_value: ['estimatedvalue', 'value', 'propertyvalue', 'homevalue'],
  loan_amount: ['loanamount', 'mortgageamount', 'loan'],
  loan_type: ['loantype'],
  interest_rate: ['interestrate'],
  age: ['age'],
  income: ['income', 'householdincome'],
  marital_status: ['maritalstatus'],
}

export function generateAutoMappingSuggestions(
  sourceColumns: string[],
  columnStats: ColumnStatistics[]
): Record<string, { column: string; confidence: number }> {
  // Preserve the shared call signature. Sample values cannot authorize a mapping.
  void columnStats
  const suggestions: Record<string, { column: string; confidence: number }> = {}
  const labels = sourceColumns.map(column => ({
    column, key: column.normalize('NFKC').toLowerCase().replace(/[\s_.-]+/gu, ''),
  }))
  for (const [field, patterns] of Object.entries(aliases)) {
    const matches = labels.filter(({ key }) => key && patterns.includes(key))
    if (matches.length === 1) suggestions[field] = { column: matches[0].column, confidence: 1 }
  }
  return suggestions
}

export function performSmartAutoMapping(
  sourceColumns: string[],
  columnStats: ColumnStatistics[],
  existingMappings: Record<string, string | null>
): Record<string, string | null> {
  const selected = { ...existingMappings }
  const used = new Set(Object.values(existingMappings))
  for (const [field, { column }] of Object.entries(generateAutoMappingSuggestions(sourceColumns, columnStats))) {
    if (selected[field] || used.has(column)) continue
    selected[field] = column
    used.add(column)
  }
  return selected
}
