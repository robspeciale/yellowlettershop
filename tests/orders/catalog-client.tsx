// Offline reproduction of the actual gallery, responsive editor header and
// mailing settings. The server permits only static assets on loopback.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import TemplatesPage from '@/app/templates/page'
import { DesignChoices } from '@/components/templates/catalog-notice'
import { DesignerHeader } from '@/components/designer/designer-header'
import { DESIGN_TEMPLATES, createDesignerDocument } from '@/components/designer/designer-templates'
import { DesignConflict } from '@/app/design/customize/design-conflict'
import { ContactCardsStep } from '@/components/orders/steps/ContactCardsStep'
import { OrderProvider, useOrderWorkflow } from '@/components/orders/OrderProvider'
import { PrivateDraftSession } from '@/components/orders/private-draft-session'
import { CampaignSettingsStep } from '@/components/orders/steps/CampaignSettingsStep'
import { calculatePricing } from '@/lib/orders/pricing'
import { estimateRequestSchema } from '@/lib/orders/mailing-estimate'
import type { OrderState, OrderStepProps } from '@/types/orders'
import { login } from './private-lists-service'
import { senderRow } from './sender-card.fixture'

login('A')
const id = crypto.randomUUID(), sender = crypto.randomUUID()
const address = { address_line_1: '100 EXAMPLE WAY', city: 'BOSTON', state: 'MA', zip_code: '02108' }
const order: Partial<OrderState> = {
  listData: { useMailingData: true, selectedListId: crypto.randomUUID(), totalRecords: 2 },
  step: 4, orderId: id, accuzipValidation: {
    orderId: crypto.randomUUID(), deliverableRecords: 2, totalRecords: 2, validationMode: 'skipped_dev',
    undeliverableRecords: 0, validationReport: [], validatedAt: new Date(),
  },
  contactCard: { contactCardId: sender, contactCardData: {
    id: sender, userId: '00000000-0000-4000-8000-a00000000000', firstName: 'Example', lastName: 'Sender',
    phone: '202-555-0101', email: 'sender@example.invalid', address, createdAt: new Date(0), updatedAt: new Date(0), isDefault: false,
  } },
  design: { designId: crypto.randomUUID(), variablesUsed: [], isCustomDesign: true,
    designJson: createDesignerDocument('postcard-offer', { formatId: 'postcard_4x6', orientation: 'landscape' }) },
  mailingOptions: {
    mailPieceFormat: 'postcard_4x6', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: address,
    serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
  },
  campaignOptions: { isRepeating: false, isSplitCampaign: false },
}

const original = senderRow(order.contactCard!.contactCardData)
let rows = [original]
let quotes = 0
window.fetch = async (path, options) => {
  if (path === '/api/contact-cards' && (options?.method ?? 'GET') === 'GET' &&
      new Headers(options?.headers).get('authorization') === 'Bearer fictional-A') {
    return Response.json(rows)
  }
  if (options?.method !== 'POST' || new Headers(options.headers).get('authorization') !== 'Bearer fictional-A') {
    throw Error('Unexpected fictional session')
  }
  if (path === '/api/orders/drafts') return Response.json({ orderId: id, updatedAt: new Date().toISOString() })
  if (path !== '/api/orders/calculate-pricing') throw Error('Unexpected local operation')
  const input = estimateRequestSchema.parse(JSON.parse(String(options.body)))
  if (quotes++ === 0) return new Response(null, { status: 409 })
  return Response.json({
    ...calculatePricing(input.mailingOptions, input.recordCount), requestId: input.requestId,
    selection: { ...input.mailingOptions, orientation: input.orientation },
  })
}

function Header() {
  const [label, show] = useState('Saved in this browser. Online save unconfirmed.')
  const [portrait, change] = useState(false)
  return (
    <DesignerHeader
      onUndo={() => show('Undo')} onRedo={() => show('Redo')} onSave={() => show('Simulated save')}
      onNext={() => show('Fictional draft')} onPreview={() => show('Fictional preview')}
      onFormatChange={show} onTemplateChange={show} onToggleOrientation={() => change(!portrait)}
      canUndo canRedo orientation={portrait ? 'portrait' : 'landscape'} templateId="blank"
      formatId="postcard_4x6" templates={DESIGN_TEMPLATES.map(({ id, name }) => ({ id, name }))}
      savedLabel={label}
    />
  )
}
function Sender() {
  const { orderState, senders } = useOrderWorkflow()
  const [complete, setComplete] = useState(false)
  if (complete) return <p role="status">Stopped before design. Fictional sender selected.</p>
  const show = (value: typeof rows) => {
    rows = value
    senders.refresh()
  }
  return (
    <>
      <div className="flex flex-wrap gap-2 p-3 text-sm">
        <button type="button" onClick={() => show([{ ...original, street_address: '200 NEW STREET' }])}>Change sender</button>
        <button type="button" onClick={() => show([])}>Remove sender</button>
        <button type="button" onClick={() => show([original])}>Restore sender</button>
      </div>
      <ContactCardsStep {...{ orderState, onNext: () => setComplete(true) } as OrderStepProps} />
    </>
  )
}

const sections = ['Gallery', 'Start', 'Header', 'Recovery', 'Estimate', 'Sender'] as const
function View() {
  const [section, select] = useState<typeof sections[number]>('Gallery')
  return (
    <>
      <nav aria-label="Fictional checks" className="flex flex-wrap gap-3 p-3 text-sm">
        {sections.map(name => <button type="button" className="underline" key={name} onClick={() => { rows = [original]; select(name) }}>{name}</button>)}
      </nav>
      {section === 'Gallery' && <TemplatesPage />}
      {section === 'Start' && <DesignChoices />}
      {section === 'Header' && <Header />}
      {section === 'Recovery' && <DesignConflict pending={false} existing error={null}
        onCheck={() => select('Header')} onRestore={() => select('Header')} onReturn={() => select('Start')} />}
      {section === 'Sender' && (
        <PrivateDraftSession>
          <OrderProvider initialState={{ ...order, step: 3 }}>
            {state => state.step === 3 ? <Sender /> : <p>Stopped at the previous step.</p>}
          </OrderProvider>
        </PrivateDraftSession>
      )}
      {section === 'Estimate' && (
        <PrivateDraftSession>
          <OrderProvider initialState={order}>
            {state => state.step === 4
              ? <CampaignSettingsStep {...{ orderState: state } as OrderStepProps} />
              : <p role="status">Stopped before proof and payment. Fictional estimate only.</p>}
          </OrderProvider>
        </PrivateDraftSession>
      )}
    </>
  )
}

createRoot(document.querySelector('main')!).render(<View />)
