import type { TableDesignElement, TextDesignElement } from '@/types/designer'
import { textFootprint } from './text-layout'
import { TextReview } from './text-review'

// Local rendering bounds. A single sheet at 100 units/inch has at most
// 1,100 units on either axis. Each cell needs padding and one line of text.
export const tableStyle = {
  header: '#f3f4f6',
  grid: '#9ca3af',
  size: 14,
  maxCells: 6144,
} as const

export function tableSize(rows: number, columns: number) {
  return [rows, columns].every(n => Number.isInteger(n) && n >= 1 && n <= 128) &&
    rows * columns <= tableStyle.maxCells
}

// Keep invalid drafts available for recovery. Do not infer the width of
// later rows from the first row or turn an absent value into a blank.
export function tableShape(item: TableDesignElement) {
  const { cells, rows, columns, headerRow } = item
  if (!tableSize(rows, columns) || !Array.isArray(cells) || cells.length !== rows ||
      (headerRow !== undefined && typeof headerRow !== 'boolean')) return false
  for (const row of cells) {
    if (!Array.isArray(row) || row.length !== columns) return false
    for (const value of row) if (typeof value !== 'string') return false
  }
  return true
}

export function checkTable(item: TableDesignElement, trim?: { w: number; h: number }) {
  if (!tableShape(item)) throw new TextReview('table')
  if (![item.x, item.y, item.width, item.height, item.zIndex].every(Number.isFinite) ||
      (item.rotation !== undefined && !Number.isFinite(item.rotation)) ||
      (item.opacity !== undefined && (!Number.isFinite(item.opacity) || item.opacity <= 0 || item.opacity > 1))) {
    throw new TextReview('visibility')
  }
  if (item.width / item.columns <= 8 || item.height / item.rows <= 8) throw new TextReview('cell')
  const box = textFootprint(item)
  if (trim && !(box.x >= -1e-7 && box.y >= -1e-7 && box.x + box.width <= trim.w + 1e-7 &&
      box.y + box.height <= trim.h + 1e-7)) throw new TextReview('visibility')
  return box
}

// Cell offsets are relative to the original table. The canvas rotates the
// entire group. For the PDF, rotate the cell center about the same pivot.
export function tableCell(item: TableDesignElement, row: number, col: number): TextDesignElement {
  const width = item.width / item.columns, height = item.height / item.rows
  const angle = ((item.rotation ?? 0) % 360) * Math.PI / 180
  const dx = (col + 0.5) * width - item.width / 2, dy = (row + 0.5) * height - item.height / 2
  return {
    type: 'text', id: item.id + '-' + row + '-' + col,
    name: 'Row ' + (row + 1) + ', column ' + (col + 1),
    width, height, zIndex: item.zIndex, opacity: item.opacity, rotation: item.rotation,
    x: item.x + item.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle) - width / 2,
    y: item.y + item.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle) - height / 2,
    content: item.cells[row][col], locked: item.locked, fontFamily: 'arial',
    fontSize: tableStyle.size, fontWeight: row === 0 && item.headerRow ? 'bold' : 'normal',
  }
}

// One stroke for the whole grid, including intersections. Keep the outer
// stroke within the frame, even at partial opacity.
export function gridPath(item: TableDesignElement) {
  const { rows, columns, width, height } = item
  const right = width - 0.5, bottom = height - 0.5
  const path = ['M 0.5 0.5 L ' + right + ' 0.5 L ' + right + ' ' + bottom + ' L 0.5 ' + bottom + ' Z']
  for (let c = 1; c < columns; c++) {
    const x = c * width / columns
    path.push('M ' + x + ' 0.5 L ' + x + ' ' + bottom)
  }
  for (let r = 1; r < rows; r++) {
    const y = r * height / rows
    path.push('M 0.5 ' + y + ' L ' + right + ' ' + y)
  }
  return path.join(' ')
}
