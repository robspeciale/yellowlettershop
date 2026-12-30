import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { fileEdit, sameFile, type LibraryFile } from '@/lib/assets/library-contract'
import { labelKey, type PersonalTag } from '@/lib/tags/contract'
import { alice, instant, personal, serial } from '../tags/examples'

export function file(n: number, owner = alice, changes: Partial<LibraryFile> = {}): LibraryFile {
  return {
    id: serial(n), user_id: owner, filename: 'Design ' + n + '.pdf', file_type: 'pdf',
    mime_type: 'application/pdf', file_size: n * 17, created_at: instant,
    updated_at: '2026-11-02T14:00:00.000001+00:00', tags: [], ...changes,
  }
}

export function example(name: 'route' | 'client' | 'screen') {
  const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/media/library-' + name + '.fixture.ts'],
    { encoding: 'utf8', stdio: 'pipe', windowsHide: true, timeout: 55000 })
  assert.ok(output.includes('Verified library ' + name + ' locally'))
}

export class DemoLibrary {
  owner: string | null = alice
  files = [file(1), file(2), file(3)]
  tags = [personal(1), { ...personal(2), name: 'Blue, green' }]
  mode = ''
  requests: string[] = []
  edits: string[] = []
  created: PersonalTag[] = []
  failures: unknown[] = []
  finish?: () => void

  fetch = async (input: RequestInfo | URL, options?: RequestInit) => {
    try {
      const headers = new Headers(options?.headers)
      const owner = this.owner
      assert.ok(owner)
      assert.equal(headers.get('x-yls-viewer'), owner)
      assert.equal(headers.get('Authorization'), 'Bearer demo-' + owner)
      assert.equal(options?.cache, 'no-store')
      assert.equal(options?.redirect, 'error')
      assert.equal(options?.mode, 'same-origin')
      assert.ok(options?.signal && !options.signal.aborted)
      const matched = this.mode === 'unmatched' ? {} as HeadersInit : { 'X-YLS-Viewer': 'matched' }
      const key = (options.method ?? 'GET') + ' ' + input
      this.requests.push(key)
      const wait = () => new Promise<void>(resolve => { this.finish = resolve })
      if (this.mode === 'denied') return Response.json({}, { status: 401 })
      if (key === 'GET /api/tags?userId=' + owner) {
        const tags = structuredClone(this.tags)
        if (this.mode === 'no-tags') return Response.json({}, { status: 503 })
        if (this.mode === 'late-tags') await wait()
        return Response.json({ tags }, { headers: matched })
      }
      if (key === 'GET /api/assets') {
        const files = structuredClone(this.files)
        if (this.mode === 'late') await wait()
        if (this.mode === 'no-files') return Response.json({}, { status: 503 })
        return Response.json({ files, count: files.length + Number(this.mode === 'partial') }, { headers: matched })
      }
      const body = JSON.parse(String(options.body))
      if (key === 'POST /api/tags') {
        const tag: PersonalTag = { ...personal(this.tags.length + 1, owner), ...body }
        this.created.push(tag)
        this.tags.push(tag)
        if (this.mode === 'lost-label') return Response.json({}, { status: 409 })
        if (this.mode === 'changed-label') this.tags[this.tags.length - 1] = { ...tag, id: serial(99) }
        return Response.json({ tag }, { headers: matched, status: 201 })
      }
      assert.equal(key, 'PATCH /api/assets')
      const { expected, change } = fileEdit.parse(body)
      const i = this.files.findIndex(candidate => sameFile(candidate, expected))
      assert.ok(i !== -1 && expected.user_id === owner)
      this.edits.push(expected.id)
      if (this.mode === 'conflict') return Response.json({}, { status: 409 })
      const tags = expected.tags ?? [], keyName = labelKey(change.name)
      const next = {
        ...expected, updated_at: new Date(Date.UTC(2026, 11, 1, 5, 0, this.edits.length)).toISOString(),
        ...(change.kind === 'rename' ? { filename: change.name } : {
          tags: change.kind === 'add' ? [...tags, change.name] : tags.filter(t => labelKey(t) !== keyName),
        }),
      }
      this.files[i] = next
      if (this.mode === 'lost-second' && i === 1) return Response.json({}, { status: 409 })
      if (this.mode === 'during-save') await wait()
      if (this.mode === 'later') this.files[i] = { ...next, filename: 'Different.pdf' }
      const receipt = this.mode === 'wrong-receipt' ? { ...next, id: serial(700) } :
        this.mode === 'same-revision' ? { ...next, updated_at: expected.updated_at } : next
      return Response.json({ file: receipt }, { headers: matched })
    } catch (err) {
      this.failures.push(err)
      throw err
    }
  }
}
