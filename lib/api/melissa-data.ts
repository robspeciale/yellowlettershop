import { rejectSourcing, sourcingMessage } from '@/lib/list-builder/unavailable'

export interface MelissaDataConfig {
  apiKey: string
  baseUrl: string
}

export interface MelissaDataListRequest {
  criteria: Record<string, unknown>
  maxRecords?: number
  format?: 'json' | 'csv'
  includeHeaders?: boolean
}

export interface MelissaDataRecord {
  first_name: string
  last_name: string
  address: string
  city: string
  state: string
  zip_code: string
  phone?: string
  email?: string
  age?: number
  income?: number
  home_value?: number
  property_type?: string
  [key: string]: unknown
}

export interface MelissaDataResponse {
  success: boolean
  recordCount: number
  records: MelissaDataRecord[]
  estimatedTotal?: number
  error?: string
}

// Dormant integration. Identity, credentials and even the contents of a
// validation request must remain unread while sourcing is unavailable.
export class MelissaDataClient {
  constructor(config: MelissaDataConfig) {
    // Preserve the constructor signature without keeping any configuration.
    void config
  }

  readonly estimateCount: (criteria: Record<string, unknown>) => Promise<number> = rejectSourcing
  readonly buildList: (request: MelissaDataListRequest) => Promise<MelissaDataResponse> = rejectSourcing
  readonly validateAddresses: (records: MelissaDataRecord[]) => Promise<MelissaDataRecord[]> = rejectSourcing
}

export function createMelissaDataClient(): MelissaDataClient {
  throw new Error(sourcingMessage)
}

/**
 * Utility function to convert MelissaData records to our format
 */
export function convertMelissaDataRecords(records: MelissaDataRecord[]): Record<string, unknown>[] {
  return records.map(record => ({
    first_name: record.first_name,
    last_name: record.last_name,
    address: record.address,
    city: record.city,
    state: record.state,
    zip_code: record.zip_code,
    phone: record.phone,
    email: record.email,
    additional_data: {
      age: record.age,
      income: record.income,
      home_value: record.home_value,
      property_type: record.property_type,
      // Store any additional fields in additional_data JSONB
      ...Object.fromEntries(
        Object.entries(record).filter(([key]) =>
          !['first_name', 'last_name', 'address', 'city', 'state', 'zip_code', 'phone', 'email'].includes(key)
        )
      )
    }
  }))
}
