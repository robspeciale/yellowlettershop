import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { ESLint } from 'eslint'

describe('Application lint scope', function () {
  this.timeout(30_000)
  const eslint = new ESLint({ cwd: resolve(__dirname, '..'), cache: false })

  it('excludes retained archives and the regenerated Next.js type entry point', async () => {
    for (const file of [
      'archive/components/auth/auth-flow-modal/index-original.tsx',
      'archive/components/mailing-list-manager/csv-import-modal.tsx',
      'archive/components/payments/CheckoutForm.tsx',
      'next-env.d.ts',
    ]) {
      assert.equal(await eslint.isPathIgnored(file), true, file)
    }
  })

  it('keeps error rules enabled for application source', async () => {
    const filePath = 'components/lint-policy-probe.tsx'
    assert.equal(await eslint.isPathIgnored(filePath), false)
    const [result] = await eslint.lintText(`
      import { useState } from 'react'
      export interface Empty {}
      export function Probe({ enabled }: { enabled: boolean }) {
        if (enabled) useState(0)
        let value = 1
        return <span>Don't suppress source checks: {value}</span>
      }
    `, { filePath })
    for (const rule of [
      '@typescript-eslint/no-empty-object-type', 'react-hooks/rules-of-hooks',
      'prefer-const', 'react/no-unescaped-entities',
    ]) {
      assert.ok(result.messages.some(message => message.ruleId === rule && message.severity === 2), rule)
    }
  })
})
