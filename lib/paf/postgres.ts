import { execFile } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

type PafDatabase = { port: number; password: string; secret: Buffer; namespace: string }

// Local PG binaries should never inherit a development server's app keys,
// service profiles or connection redirects such as PGHOSTADDR.
export function localPostgresEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...extra, NODE_ENV: 'test' }
  for (const name of ['PATH', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'WINDIR']) {
    const value = process.env[name]
    if (value) env[name] = value
  }
  return env
}

function validRevision(revision: number) {
  return Number.isSafeInteger(revision) && revision > 0
}

/**
 * Local PAF rehearsal only. One sealed snapshot per independent state machine,
 * with atomic version checks so competing staff operations cannot both commit.
 */
export class PafPostgres {
  readonly #name: string
  readonly #port: number
  readonly #password: string
  readonly #secret: Buffer

  constructor({ port, password, secret, namespace }: PafDatabase) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
        !password || !Buffer.isBuffer(secret) || secret.length !== 32 ||
        typeof namespace !== 'string' || !/^[a-zA-Z0-9_.:-]{1,80}$/.test(namespace)) {
      throw new Error('Invalid local PAF database configuration')
    }
    this.#name = namespace
    this.#port = port
    this.#password = password
    this.#secret = Buffer.from(secret)
  }

  private async query(sql: string) {
    // The project has no pg driver. psql receives data on stdin, never on
    // the command line. Inherited libpq variables cannot redirect connections.
    const env = localPostgresEnv({ PGPASSWORD: this.#password, PGCONNECT_TIMEOUT: '4' })
    return new Promise<string>((resolve, reject) => {
      const failed = () => reject(new Error('Local PAF store unavailable'))
      const proc = execFile('psql', [
        '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1',
        '-p', String(this.#port), '-d', 'postgres', '-U', 'paf_service',
      ], { env, windowsHide: true, timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }, (error, out) => {
        if (error) failed()
        else resolve(out.trim())
      })
      proc.stdin?.once('error', failed)
      proc.stdin?.end(sql + ';\n')
    })
  }

  private context(version: number) {
    return Buffer.from(JSON.stringify(['yls-local-paf-v1', this.#name, version]))
  }

  async read(): Promise<{ version: number; value: string | null }> {
    const row = await this.query(
      `select revision, sealed from paf_local.snapshots where name = '${this.#name}'`,
    )
    if (row === '') return { version: 0, value: null }
    const [revision, sealed, extra] = row.split('|')
    const version = Number(revision)
    if (extra !== undefined || !validRevision(version) || !sealed) throw new Error('Invalid PAF snapshot')
    const data = Buffer.from(sealed, 'base64')
    if (data.length < 28 || data.toString('base64') !== sealed) throw new Error('Invalid PAF snapshot')
    const decipher = createDecipheriv('aes-256-gcm', this.#secret, data.subarray(0, 12))
    decipher.setAAD(this.context(version))
    decipher.setAuthTag(data.subarray(12, 28))
    const value = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
    return { version, value }
  }

  async write(version: number, value: string): Promise<boolean> {
    if (!Number.isSafeInteger(version) || !validRevision(version + 1) ||
        typeof value !== 'string' || Buffer.byteLength(value) > 10 * 1024 * 1024) {
      throw new Error('Invalid PAF write')
    }
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.#secret, nonce)
    cipher.setAAD(this.context(version + 1))
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    const sealed = Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64')
    // Inputs in SQL are limited to validated slugs, safe integers and base64.
    // A missing row may only be created when the caller observed version zero.
    const revision = await this.query(version === 0
      ? `insert into paf_local.snapshots(name, revision, sealed)
         values ('${this.#name}', 1, '${sealed}') on conflict (name) do nothing returning revision`
      : `update paf_local.snapshots set sealed = '${sealed}', revision = revision + 1
         where name = '${this.#name}' and revision = ${version} returning revision`)
    if (revision === '') return false
    if (revision !== String(version + 1)) throw new Error('Unknown PAF commit outcome')
    return true
  }
}
