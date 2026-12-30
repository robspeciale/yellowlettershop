/**
 * Secure Excel parsing utility using ExcelJS
 * Replaces the vulnerable xlsx package with a secure alternative
 */

import ExcelJS from 'exceljs';

export interface ParsedSheet {
  name: string;
  data: ExcelJS.CellValue[][];
}

export interface ParsedWorkbook {
  sheets: ParsedSheet[];
}

const zipPlusFourFormats = new Set(['00000-0000', '00000\\-0000', '00000"-"0000']);

function readCell(cell: ExcelJS.Cell): ExcelJS.CellValue {
  const { value, numFmt } = cell;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || !numFmt) return value;

  // Excel stores numeric ZIPs without their leading zeros. Only honor explicit masks.
  if (/^0{2,15}$/.test(numFmt)) return String(value).padStart(numFmt.length, '0');
  if (value <= 999999999 && zipPlusFourFormats.has(numFmt)) {
    const digits = String(value).padStart(9, '0');
    return digits.slice(0, 5) + '-' + digits.slice(5);
  }
  return value;
}

/**
 * Parse Excel file buffer using ExcelJS (secure alternative to xlsx)
 * @param buffer File buffer
 * @returns Parsed workbook data
 */
export async function parseExcelBuffer(buffer: ArrayBuffer): Promise<ParsedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  
  try {
    await workbook.xlsx.load(buffer);
    
    const sheets: ParsedSheet[] = [];
    
    workbook.eachSheet((worksheet) => {
      const sheetData: ExcelJS.CellValue[][] = [];
      
      worksheet.eachRow((row) => {
        const rowData: ExcelJS.CellValue[] = [];
        row.eachCell({ includeEmpty: true }, (cell) => {
          rowData.push(readCell(cell));
        });
        sheetData.push(rowData);
      });
      
      sheets.push({
        name: worksheet.name,
        data: sheetData
      });
    });
    
    return { sheets };
  } catch (error) {
    throw new Error(`Failed to parse Excel file: ${error}`);
  }
}

/**
 * Convert sheet data to array of objects using first row as headers
 * @param sheetData Raw sheet data
 * @returns Array of objects
 */
export function sheetToObjects<T>(sheetData: T[][]): Record<string, T>[] {
  if (sheetData.length === 0) return [];
  
  const headers = sheetData[0];
  const rows = sheetData.slice(1);
  
  return rows.map(row => {
    const obj: Record<string, T> = {};
    headers.forEach((header, index) => {
      obj[String(header)] = row[index];
    });
    return obj;
  });
}
