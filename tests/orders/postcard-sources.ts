import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { handleValidationRequest } from '@/lib/orders/validation-request'
import { batchConfigured } from '@/lib/orders/accuzip-mode'
import { uploadRecord } from '@/lib/orders/upload-recovery'
import { mapRowsToRecords, parseCsv } from '@/lib/orders/upload-list-mapper'
import { validationSource } from '@/lib/orders/accuzip-intake'

type Row = Record<string, unknown>
const columns = { first_name:'First', last_name:'Last', address_line_1:'Street', address_line_2:'Unit',
  city:'City', state:'State', zip_code:'ZIP' }
const mapping = { firstName:'first_name', lastName:'last_name', address:'address_line_1',
  address2:'address_line_2', city:'city', state:'state', zipCode:'zip_code' }

export async function prepareList(db: SupabaseClient, tables: Record<string, Row[]>, owner: string,
  source: 'manual' | 'upload' | 'legacy-upload' | 'saved' | 'reuse') {
  const saved = source === 'upload' || source === 'legacy-upload' || source === 'saved'
  const listId = randomUUID()
  const rows = ['One','Two'].map((first_name, i) => ({
    id: randomUUID(), first_name, last_name:'Example', address_line_1:(i+1)+' TEST ST',
    address_line_2:i ? 'UNIT 2' : '', city:'BOSTON', state:'MA', zip_code:'02108',
  }))
  if (saved) {
    tables.mailing_lists.push({ id:listId, created_by:owner, is_active:true })
    const csv = 'First,Last,Street,Unit,City,State,ZIP\nOne,Example,1 TEST ST,,BOSTON,MA,02108\nTwo,Example,2 TEST ST,UNIT 2,BOSTON,MA,02108'
    const input = { mappedFields: columns, rows: parseCsv(csv).map(row => ({ ...row, Company: 'Unselected' })) }
    const records = source === 'legacy-upload' ? mapRowsToRecords(parseCsv(csv), columns, listId).map((row, i) =>
      ({ ...row, id: rows[i].id, metadata: { uploadRow: i } })).reverse() :
      source === 'upload' ? input.rows.map((_, i) =>
      ({ ...uploadRecord(listId, input, i), id: rows[i].id })).reverse() :
      rows.map(row => ({ ...row, mailing_list_id:listId, address_line1:row.address_line_1, address_line2:row.address_line_2 }))
    tables.mailing_list_records.push(...records.map(row => ({ ...row, status:'active' })))
  }
  const list = { useMailingData:true, ...(saved ? { selectedListId:listId, totalRecords:2 } : { manualRecords:rows }) }
  let validations = 0
  async function check(input: typeof list) {
    const request = new Request('http://localhost/api/accuzip/upload', {
      method:'POST', body:JSON.stringify({ columnMapping:mapping, listData:validationSource(input) }),
    })
    const result = await handleValidationRequest(request,owner,() => db,async (batch,kind,progress) => {
      assert.equal(kind,'address')
      assert.equal(batch.length,2)
      assert.ok(progress)
      validations++
      const id = randomUUID()
      for (const stage of ['uploaded','requested','confirmed'] as const) await progress(stage,id)
      return batch.map(r => ({ recordId:r.id, valid:true, standardized:{
        line1:String(r.address_line_1), line2:String(r.address_line_2), city:String(r.city), state:String(r.state), zip:String(r.zip), plus4:'0005',
      } })).reverse()
    }, { ACCUZIP_API_KEY:'simulation-only' }, batchConfigured)
    const data = await result.json()
    assert.equal(result.status,200,JSON.stringify(data))
    return data
  }
  let result = await check(list)
  if (source === 'reuse') {
    assert.ok('manualRecords' in list)
    list.manualRecords = [{ ...rows[0], id:randomUUID(), first_name:'New' }]
    result = await check(list)
    assert.equal(result.reused,true)
  }
  assert.equal(validations,1)
  assert.equal(result.deliverableRecords,source === 'reuse' ? 1 : 2)
  return { listData:list, accuzipValidation:{ orderId:result.jobId }, count:result.deliverableRecords }
}
