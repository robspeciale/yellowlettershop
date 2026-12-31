import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import * as icons from 'lucide-react'
import ts from 'typescript'
import * as button from '@/components/ui/button'
import * as alert from '@/components/ui/alert'
import * as service from '@/components/orders/steps/mailing-options/MailingServiceCard'
import * as format from '@/components/orders/steps/mailing-options/MailingFormatCard'
import * as postage from '@/components/orders/steps/mailing-options/MailingPostageCard'
import * as pricing from '@/components/orders/steps/mailing-options/MailingPricingCard'
import * as shipping from '@/components/orders/steps/mailing-options/MailingShippingCard'
import { calculatePricing } from '@/lib/orders/pricing'
import type { MailingOptionsConfig, OrderState, OrderStepProps } from '@/types/orders'

export const address = {
  address_line_1: '123 Example Street', address_line_2: '', city: 'Example City', state: 'CA', zip_code: '90001',
}
export const mailingOptions: MailingOptionsConfig = {
  serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
  mailPieceFormat: 'postcard_4x6', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: address,
}
export const price = calculatePricing(mailingOptions, 500)

export function order(overrides: Partial<OrderState> = {}): OrderState {
  return {
    step: 4, totalSteps: 6, currentStepValid: false, isDraft: true, entryPoint: 'dashboard_create_new',
    validationErrors: {}, createdAt: new Date(0), updatedAt: new Date(0), ...overrides,
  }
}

export function contactCard(): NonNullable<OrderState['contactCard']> {
  return {
    contactCardId: 'contact-test',
    contactCardData: {
      id: 'contact-test', firstName: 'Test', lastName: 'User', address,
      email: 'test@example.test', phone: '', isDefault: true, userId: 'user-test',
      createdAt: new Date(0), updatedAt: new Date(0),
    },
  }
}

export function validation(deliverableRecords = 500): NonNullable<OrderState['accuzipValidation']> {
  return {
    deliverableRecords, totalRecords: deliverableRecords, undeliverableRecords: 0,
    validationReport: [], orderId: 'validation-test', validatedAt: new Date(0),
  }
}

function elements(tree: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  return React.Children.toArray(tree).flatMap(node => {
    if (!React.isValidElement<Record<string, unknown>>(node)) return []
    return [node, ...elements(node.props.children as React.ReactNode)]
  })
}

export function findComponent<T extends React.ElementType>(tree: React.ReactNode, component: T) {
  const found = elements(tree).find(node => node.type === component)
  assert.ok(found, 'Expected component in the mailing options tree')
  return found as React.ReactElement<React.ComponentProps<T>>
}

export function hasComponent(tree: React.ReactNode, component: React.ElementType): boolean {
  return elements(tree).some(node => node.type === component)
}

export function findButtons(tree: React.ReactNode) {
  return elements(tree).filter(node => node.type === button.Button)
    .map(node => node as React.ReactElement<React.ComponentProps<typeof button.Button>>)
}

interface FakeResponse { ok: boolean; json: () => Promise<unknown> }
type FakeFetch = (url: string, init: RequestInit) => Promise<FakeResponse>

/** Run the real component with local hook state and an explicit fake network boundary. */
export function mailingFixture(fetchResponse?: FakeFetch) {
  const state: unknown[] = []
  const updates: Partial<OrderState>[] = []
  const requests: { url: string; init: RequestInit }[] = []
  const errors: unknown[][] = []
  const effects: { run: () => void; dependencies?: readonly unknown[] }[] = []
  let cursor = 0
  let nextCalls = 0
  let backCalls = 0
  const modules: Record<string, unknown> = {
    'react': {
      ...React,
      useState<T>(initial: T) {
        const index = cursor++
        if (!(index in state)) state[index] = initial
        return [state[index], (value: T) => { state[index] = value }]
      },
      useEffect(run: () => void, dependencies?: readonly unknown[]) { effects.push({ run, dependencies }) },
    },
    'react/jsx-runtime': jsxRuntime, 'lucide-react': icons,
    '@/components/ui/button': button, '@/components/ui/alert': alert,
    '../OrderProvider': { useOrderWorkflow: () => ({
      updateOrderState: (update: Partial<OrderState>) => { updates.push(update) },
      nextStep: () => { nextCalls++ }, previousStep: () => { backCalls++ },
    }) },
    './mailing-options/MailingServiceCard': service, './mailing-options/MailingFormatCard': format,
    './mailing-options/MailingPostageCard': postage, './mailing-options/MailingPricingCard': pricing,
    './mailing-options/MailingShippingCard': shipping,
  }
  const filename = resolve(__dirname, '../../components/orders/steps/MailingOptionsStep.tsx')
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  const output: { exports: { MailingOptionsStep?: (props: OrderStepProps) => React.ReactNode } } = { exports: {} }
  runInNewContext(compiled.outputText, {
    module: output, exports: output.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`)
      return modules[name]
    },
    fetch: async (url: string, init: RequestInit) => {
      requests.push({ url, init })
      return fetchResponse ? fetchResponse(url, init) : { ok: true, json: async () => price }
    },
    console: { error: (...args: unknown[]) => { errors.push(args) } },
  }, { filename, timeout: 1000 })
  assert.ok(output.exports.MailingOptionsStep)
  const Component = output.exports.MailingOptionsStep
  return {
    state, updates, requests, errors, effects,
    nextCalls: () => nextCalls, backCalls: () => backCalls,
    render(orderState: OrderState) {
      cursor = 0
      effects.length = 0
      return Component({
        orderState, onUpdateState: () => undefined, onNext: () => undefined,
        onBack: () => undefined, onSaveDraft: () => undefined,
        validation: { isValid: false, canProceed: false, errors: [], warnings: [], requiredFields: [], completedFields: [] },
      })
    },
  }
}
