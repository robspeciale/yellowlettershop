import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { RecordVerdict } from '../../orders/accuzip-processor'
import { BatchInputError, ProviderError, type BatchRow, type Transport } from './direct-mail'

const endpoint = 'https://api.cassonline.com/servoy-service/rest_ws/ws_address/ws_validate'
const field = z.string().trim()
const response = z.object({
  success: z.literal(true),
  Addr_Result: z.tuple([z.object({
    foreignid: field, dadl1: field, dadl3: field, dctys: field, dstaa: field, zipc: field, addon: field,
    DPVA: field, DPVF: field, DPVV: field, DPVX: field,
    DPVfoot_CC: field.optional(), DPVfoot_R7: field.optional(), DPVfoot_04: field.optional(),
  })]),
})

function input(value: unknown) {
  const text = String(value ?? '').trim()
  if (Array.from(text).some(c => c.charCodeAt(0) < 32)) {
    throw new BatchInputError('Remove control characters from the address.')
  }
  return text
}

function reject(reason: string): RecordVerdict {
  return { valid: false, errors: [reason] }
}

// Point-of-entry CASS is licensed separately. Only the server may supply this key.
export async function checkSingle(row: BatchRow, key: string, send: Transport = fetch): Promise<RecordVerdict> {
  if (!key.trim()) throw new ProviderError('configuration')
  const id = randomUUID()
  const address = {
    AZSetQuery_iadl1: input(row.address_line_1 ?? row.address_line1),
    AZSetQuery_iadl3: input(row.address_line_2 ?? row.address_line2),
    AZSetQuery_ictyi: input(row.city), AZSetQuery_istai: input(row.state),
    AZSetQuery_izipc: input(row.zip ?? row.zip_code),
    AZSetQuery_icountry: 'US', AZSetQuery_iforeignid: id,
  }
  if (!address.AZSetQuery_iadl1 || !address.AZSetQuery_ictyi ||
      !/^[a-z]{2}$/i.test(address.AZSetQuery_istai) || !/^\d{5}(?:-?\d{4})?$/.test(address.AZSetQuery_izipc)) {
    throw new BatchInputError('Enter a street, city, two-letter state and ZIP code.')
  }
  let data: unknown
  try {
    const res = await send(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ API_KEY: key.trim(), Address: [address] }),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    })
    if (!res.ok) throw new ProviderError('single', res.status)
    data = await res.json()
  } catch (error) {
    if (error instanceof ProviderError) throw error
    throw new ProviderError('single')
  }

  const parsed = response.safeParse(data)
  if (!parsed.success || parsed.data.Addr_Result[0].foreignid !== id) throw new ProviderError('single result')
  const r = parsed.data.Addr_Result[0]
  if (r.DPVA === 'D') return reject('Apartment or suite number required')
  if (r.DPVA === 'S' || r.DPVfoot_CC === '1') return reject('Apartment or suite number could not be confirmed')
  if (r.DPVV === 'Y') return reject('Address is vacant')
  if (r.DPVA !== 'Y' || r.DPVF !== 'N' || r.DPVV !== 'N' || r.DPVfoot_R7 === '1' ||
      !(r.DPVX === 'N' || (r.DPVX === 'Y' && r.DPVfoot_04 === '1'))) {
    return reject('Delivery point could not be confirmed')
  }
  if (!r.dadl1 || !r.dctys || !/^[A-Z]{2}$/.test(r.dstaa) || !/^\d{5}$/.test(r.zipc) || !/^\d{4}$/.test(r.addon)) {
    throw new ProviderError('incomplete standardized address')
  }
  // The service can move the apartment number into the street line.
  const unit = address.AZSetQuery_iadl3.toUpperCase().split(/[\s#]+/).pop()
  if (address.AZSetQuery_iadl3 && (!unit || ![r.dadl1, r.dadl3].some(line =>
    line.toUpperCase().split(/[\s#]+/).pop() === unit))) return reject('Check the second address line')
  return { valid: true, standardized: {
    line1: r.dadl1, line2: r.dadl3, city: r.dctys, state: r.dstaa, zip: r.zipc, plus4: r.addon,
  } }
}
