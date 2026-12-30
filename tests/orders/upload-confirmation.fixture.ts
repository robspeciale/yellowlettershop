import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { v5 } from 'uuid'
import type { OrderState } from '@/types/orders'
import { simulatedEditor } from '../designer/placement-exercise'
import { fictionalOrder } from './upload-session-workflow'

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function run() {
  const { h, render, fireEvent, cleanup, dom, act, wait, db } = await simulatedEditor()
  const { csv, workbook } = await import('./upload-session-server')
  const source = (name: string, file: BlobPart): File =>
    Object.assign(new Blob([file]), { name, lastModified: 0, webkitRelativePath: '' })
  const first = source('Fictional.csv', csv)
  const second = source('Fictional.xlsx', new Uint8Array(await workbook()))
  const advanced: Partial<OrderState>[] = []
  const sent: string[] = []
  const replies: ((value: Response) => void)[] = []
  const session = {
    signal: new AbortController().signal,
    request: async (path: string, options: RequestInit) => {
      assert.equal(path, '/api/orders/upload-list')
      const payload = JSON.parse(String(options.body))
      assert.equal(payload.rows.length, 3)
      assert.equal(payload.rows[0].ZIP, '02108-0005')
      sent.push(payload.uploadId)
      return new Promise<Response>(resolve => { replies.push(resolve) })
    },
  }
  stub('@/components/orders/OrderProvider', { useOrderWorkflow: () => ({
    updateOrderState: (next: Partial<OrderState>) => { advanced.push(next) }, previousStep() {},
  }) })
  stub('@/components/orders/private-draft-session', { useDraftSession: () => session })
  stub('@/lib/supabase/mailing-lists', { getMailingListRecords() { throw Error('Unexpected list request') } })
  const { ColumnMappingStep } = await import('@/components/orders/steps/ColumnMappingStep')
  const form = (file: File) => h(ColumnMappingStep, { orderState: fictionalOrder(file) })
  const id = (index: number) => v5('urn:yls:order-upload:' + sent[index], v5.URL)
  const receipt = (file: File, index: number) => ({ mailingListId: id(index), name: file.name, recordCount: 3 })
  try {
    const view = render(form(first))
    const start = async () => {
      const index = sent.length
      await wait(() => !!view.queryByText('Confirm mapping and save list'))
      const button = view.getByText('Confirm mapping and save list')
      assert.ok(!button.hasAttribute('disabled'))
      await act(async () => { fireEvent.click(button) })
      await wait(() => replies.length === index + 1)
      assert.ok(view.getByText('Saving the complete mailing list…'))
      return index
    }
    for (const change of [{ mailingListId: randomUUID() }, { name: 'Other.csv' }, { recordCount: 4 }]) {
      const index = await start()
      await act(async () => { replies[index](Response.json({ ...receipt(first, index), ...change })) })
      assert.ok(view.getByRole('alert').textContent?.includes('does not match'))
      assert.equal(advanced.length, 0)
      assert.equal(sent[index], sent[0])
    }
    const pending = await start()
    await act(async () => { view.rerender(form(second)) })
    await act(async () => { replies[pending](Response.json(receipt(first, pending))) })
    assert.equal(advanced.length, 0)
    const switched = await start()
    assert.notEqual(sent[switched], sent[pending])
    await act(async () => { replies[switched](Response.json(receipt(first, pending))) })
    assert.equal(advanced.length, 0)
    const lost = await start()
    await act(async () => { replies[lost](Response.json({}, { status: 500 })) })
    assert.ok(view.getByRole('alert').textContent?.includes('Retry'))
    assert.equal(advanced.length, 0)
    const retry = await start()
    assert.equal(id(switched), id(retry))
    await act(async () => { replies[retry](Response.json(receipt(second, retry))) })
    assert.equal(advanced.length, 1)
    const saved = advanced[0]
    assert.equal(saved.listData?.selectedListId, id(retry))
    assert.equal(saved.listData?.totalRecords, 3)
    assert.equal(saved.listData?.uploadedFile, undefined)
    assert.equal(saved.dataAndMapping?.columnMapping?.isComplete, true)
    assert.deepEqual(saved.dataAndMapping?.columnMapping?.previewData, [])
    assert.equal(saved.addressValidation, undefined)
    assert.equal(saved.accuzipValidation, undefined)
    assert.deepEqual(db.requests, [])
    console.log('Verified current CSV and spreadsheet confirmations with one linked list')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
