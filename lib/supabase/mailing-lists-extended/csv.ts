import { rejectStandaloneRows } from '@/lib/jobs/deferred-jobs'
import type { MailingListRecord } from '@/types/supabase'

// Keep parsing and export independent from the paused standalone write.
export const bulkImportRecords: (
  listId: string,
  records: Partial<MailingListRecord>[],
  deduplicationField?: string,
) => Promise<{ success: number; failed: number; duplicates: number }> = rejectStandaloneRows

// Parse CSV data and prepare records for import
export function parseCSVData(csvData: string): Partial<MailingListRecord>[] {
  const lines = csvData.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().replace(/"/g, ''));
  const records: Partial<MailingListRecord>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map((v) => v.trim().replace(/"/g, ''));
    const record: Partial<MailingListRecord> = {};

    headers.forEach((header, index) => {
      const value = values[index];

      // Map CSV headers to database fields
      switch (header.toLowerCase()) {
        case 'first name':
        case 'firstname':
          record.first_name = value;
          break;
        case 'last name':
        case 'lastname':
          record.last_name = value;
          break;
        case 'address':
        case 'address1':
        case 'address line 1':
          record.address_line1 = value;
          break;
        case 'address2':
        case 'address line 2':
          record.address_line2 = value;
          break;
        case 'city':
          record.city = value;
          break;
        case 'state':
          record.state = value;
          break;
        case 'zip':
        case 'zipcode':
        case 'zip code':
          record.zip_code = value;
          break;
        case 'phone':
        case 'phone number':
          record.phone = value;
          break;
        case 'email':
        case 'email address':
          record.email = value;
          break;
        default:
          // Store other fields in metadata
          if (!record.metadata) {
            record.metadata = {};
          }
          (record.metadata as any)[header] = value;
      }
    });

    // Generate full name if not present
    if (!record.full_name && (record.first_name || record.last_name)) {
      record.full_name = `${record.first_name || ''} ${
        record.last_name || ''
      }`.trim();
    }

    records.push(record);
  }

  return records;
}

// Export records to CSV format
export function exportRecordsToCSV(
  records: Partial<MailingListRecord>[]
): string {
  if (!records || records.length === 0) return '';

  // Define headers
  const headers = [
    'First Name',
    'Last Name',
    'Address Line 1',
    'Address Line 2',
    'City',
    'State',
    'Zip Code',
    'Phone',
    'Email',
  ];
  const csvLines = [headers.join(',')];

  for (const record of records) {
    const values = [
      record.first_name ?? '',
      record.last_name ?? '',
      record.address_line1 ?? '',
      record.address_line2 ?? '',
      record.city ?? '',
      record.state ?? '',
      record.zip_code ?? '',
      record.phone ?? '',
      record.email ?? '',
    ];

    const escapedValues = values.map((val) => {
      const v = val == null ? '' : String(val);
      if (v.includes(',') || v.includes('"') || v.includes('\n') || v.includes('\r')) {
        return `"${v.replace(/"/g, '""')}"`;
      }
      return v;
    });

    csvLines.push(escapedValues.join(','));
  }

  return csvLines.join('\n');
}
