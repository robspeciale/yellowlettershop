// Test transport only. Keep one backend per simulated computer, even across calls.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'

type Answer = { state: string; rows: string }
type Pending = {
  tag: string
  text: string
  timer: NodeJS.Timeout
  resolve: (value: Answer) => void
  reject: (error: Error) => void
}

export class BatchSqlError extends Error {
  readonly sqlState: string
  constructor(readonly code: string) {
    super('SQLSTATE ' + code)
    this.sqlState = code
  }
}

export class BatchPsql {
  private child?: ChildProcessWithoutNullStreams
  private pending?: Pending
  private tail: Promise<void> = Promise.resolve()
  private closing?: Promise<void>
  private broken = false

  constructor(private readonly container: string) {
    if (!/^yls-batch-[a-f0-9]{16}$/.test(container) || process.env.NODE_ENV === 'production') {
      throw Error('Expected a disposable YLS batch container')
    }
  }

  // A transport failure cannot establish whether PostgreSQL committed a write.
  private fail() {
    this.broken = true
    const pending = this.pending
    this.pending = undefined
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(Error('Batch database unavailable. Verify the original operation before retrying.'))
    }
    this.child?.stdin.destroy()
    if (this.child?.exitCode === null && !this.child.killed) this.child.kill()
  }

  private receive(chunk: string) {
    const pending = this.pending
    if (!pending) return this.fail()
    pending.text += chunk
    const at = pending.text.indexOf(pending.tag)
    if (at < 0 || !pending.text.endsWith('\n')) return
    const body = pending.text.slice(0,at)
    // psql 17 can leave SQLSTATE empty after a failed nested gexec. Capture
    // its terse error on the same ordered stream, never expose raw diagnostics.
    const error = body.match(/^(?:ERROR|FATAL|PANIC):\s+([A-Z0-9]{5})\s*$/m)
    const state = error?.[1] ?? pending.text.slice(at + pending.tag.length).trim()
    if (!/^[A-Z0-9]{5}$/.test(state) || (!error && /^(?:ERROR|FATAL|PANIC):/m.test(body))) return this.fail()
    this.pending = undefined
    clearTimeout(pending.timer)
    pending.resolve({state, rows:pending.text.slice(0,at).trim()})
  }

  private async start() {
    const child = this.child = spawn('docker', [
      'exec','-i',this.container,'/bin/sh','-c',
      'exec psql -X -w -qAt -h /var/run/postgresql -U postgres -d postgres -v ON_ERROR_STOP=off -v VERBOSITY=sqlstate 2>&1',
    ], {windowsHide:true, shell:false})
    for (const source of [child,child.stdin,child.stdout,child.stderr]) {
      source.on('error',()=>this.fail())
    }
    child.on('close',()=>this.fail())
    child.stderr.resume() // SQLSTATE is collected on stdout. Never relay SQL, data or diagnostics.
    child.stdout.setEncoding('utf8').on('data',(chunk:string)=>this.receive(chunk))
    const ready = await this.send(`select current_database()='postgres' and session_user='postgres'
      and inet_server_addr() is null and current_setting('yls.batch_container',true)='${this.container}';`)
    if (ready.state !== '00000' || ready.rows !== 't') {
      this.fail()
      throw Error('Expected a local socket in the disposable database')
    }
  }

  private send(command: string): Promise<Answer> {
    const child = this.child
    if (this.broken || !child || this.pending) throw Error('Batch database connection unavailable')
    const tag = 'yls_' + randomUUID()
    return new Promise((resolve,reject)=>{
      this.pending = {tag,text:'',resolve,reject,timer:setTimeout(()=>this.fail(),60_000)}
      child.stdin.write(command+'\n\\echo '+tag+' :SQLSTATE\n')
    })
  }

  // One server batch per request. Encoded text cannot become a psql backslash command.
  async query(sql: string): Promise<string> {
    if (this.closing || !sql.trim()) throw Error('Closed connection or empty batch')
    const queued = this.tail.then(async()=>{
      if (!this.child) await this.start()
      const encoded = Buffer.from(sql,'utf8').toString('base64')
      const result = await this.send("select convert_from(decode('"+encoded+"','base64'),'UTF8') \\gexec")
      if (result.state === '00000') return result.rows
      // Rollback goes directly to PostgreSQL. Even SELECT is illegal in an aborted transaction.
      const rollback = await this.send('rollback;')
      if (rollback.state !== '00000') {
        this.fail()
        throw Error('Could not verify batch rollback')
      }
      throw new BatchSqlError(result.state)
    })
    this.tail = queued.then(()=>undefined,()=>undefined)
    return queued
  }

  async close(): Promise<void> {
    this.closing ??= this.tail.then(async()=>{
      const child = this.child
      if (!child || this.broken) return
      await new Promise<void>(resolve=>{
        const timer = setTimeout(()=>this.fail(),5000)
        child.once('close',()=>{clearTimeout(timer);resolve()})
        child.stdin.end()
      })
    })
    return this.closing
  }
}
