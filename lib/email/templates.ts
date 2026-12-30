// Transactional email templates — pure functions, no I/O.

export interface EmailContent {
  subject: string
  html: string
  text: string
}

/**
 * Escape user-supplied values before they land in HTML. Team names, roles,
 * etc. are operator/user input; without this they could inject markup or
 * phishing links into an email sent from our trusted domain.
 */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Only allow http(s) URLs into an href. Anything else (javascript:, data:,
 * malformed) collapses to '#'. The result is still HTML-escaped by the caller.
 */
export function safeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return url
  } catch {
    /* fall through */
  }
  return '#'
}

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f8f7f4;font-family:Georgia,'Times New Roman',serif;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
    <div style="text-align:center;padding-bottom:20px;">
      <span style="font-size:20px;font-weight:bold;color:#1a1a1a;">Yellow Letter Shop</span>
    </div>
    <div style="background:#ffffff;border:1px solid #eee8d8;border-radius:8px;padding:28px;">
      <h1 style="margin:0 0 16px;font-size:22px;color:#1a1a1a;">${title}</h1>
      ${bodyHtml}
    </div>
    <p style="text-align:center;color:#999;font-size:12px;margin-top:20px;">
      Yellow Letter Shop · support@yellowlettershop.com
    </p>
  </div>
</body></html>`
}

function button(href: string, label: string): string {
  return `<a href="${esc(safeUrl(href))}" style="display:inline-block;background:#f59e0b;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:bold;margin:16px 0;">${esc(label)}</a>`
}

const paymentRule = 'We can charge your card only after you approve the proof.'
const releaseRule = 'Printing and mailing require a separate release from Yellow Letter Shop.'

export function orderConfirmationEmail(p: {
  orderId: string
  shortId: string
  total: number
  recordCount: number
  appUrl: string
}): EmailContent {
  const orderUrl = safeUrl(`${p.appUrl}/orders/${p.orderId}`)
  const amount = '$' + p.total.toFixed(2)
  return {
    subject: `Order #${p.shortId} received`,
    html: layout(
      'Order received',
      `<p>We received order <strong>#${esc(p.shortId)}</strong> for <strong>${p.recordCount.toLocaleString()}</strong> mail pieces.</p>
       <p>Your card issuer authorized a temporary hold of <strong>${amount}</strong>. ${paymentRule}</p>
       <p>Check your order page for your proof and current status.</p>
       ${button(orderUrl, 'View order status')}`
    ),
    text: `Order #${p.shortId} received for ${p.recordCount} mail pieces. Your card issuer authorized a temporary hold of ${amount}. ${paymentRule}\nCheck your order status at ${orderUrl}`,
  }
}

export function proofReadyEmail(p: { orderId: string; shortId: string; appUrl: string }): EmailContent {
  const orderUrl = safeUrl(`${p.appUrl}/orders/${p.orderId}`)
  const review = 'Review the proof and check the approval deadline on your order page. Approve only if the details are correct.'
  return {
    subject: `Your proof for order #${p.shortId} is ready to review`,
    html: layout(
      'Your proof is ready',
      `<p>The proof for order <strong>#${esc(p.shortId)}</strong> is ready. ${review}</p>
       <p>${paymentRule} ${releaseRule}</p>
       ${button(orderUrl, 'Review your proof')}`
    ),
    text: `Your proof for order #${p.shortId} is ready. ${review}\n${paymentRule} ${releaseRule}\n${orderUrl}`,
  }
}

export function paymentCapturedEmail(p: {
  orderId: string
  shortId: string
  total: number
  appUrl: string
}): EmailContent {
  const orderUrl = safeUrl(`${p.appUrl}/orders/${p.orderId}`)
  const amount = '$' + p.total.toFixed(2)
  return {
    subject: `Payment received for order #${p.shortId}`,
    html: layout(
      'Payment received',
      `<p>You approved the proof for order <strong>#${esc(p.shortId)}</strong>. We captured your payment of <strong>${amount}</strong>.</p>
       <p>${releaseRule}</p>
       ${button(orderUrl, 'View order status')}`
    ),
    text: `You approved the proof for order #${p.shortId}. We captured your payment of ${amount}. ${releaseRule}\nView order status at ${orderUrl}`,
  }
}

/** Human labels for the enum-ish values stored on orders. */
function prettyLabel(value: string | null): string {
  if (!value) return 'Not specified'
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/**
 * The files and customer approval support proof preparation only. A production
 * release is a separate, revision-specific decision outside this handoff.
 */
export function vendorDispatchEmail(p: {
  shortId: string
  vendorName: string
  printerInstructions: string
  recordCount: number
  mailClass: string | null
  postageType: string | null
  proofUrl: string
  csvUrl: string
}): EmailContent {
  const vendor = esc(p.vendorName)
  if (!p.printerInstructions?.trim()) throw new Error('Missing approved printer instructions')
  const title = 'Production hold — proof only'
  const hold = 'Do not print or mail. Keep this job on hold until Yellow Letter Shop sends a separate explicit written release for this order and proof revision.'
  const request = 'Please prepare a proof for our review using the supplied files and specifications.'
  const reference = 'The customer approved the supplied proof and we captured the payment. Neither action authorizes production.'
  const followUp = 'These links expire in 7 days. If we later release this job, reply with tracking after shipment.'
  return {
    subject: `${title} #${p.shortId} — Do not print or mail without a separate explicit written release (${p.recordCount.toLocaleString()} pieces)`,
    html: layout(
      `${title} #${esc(p.shortId)}`,
      `<p><strong>${hold}</strong></p>
       <p>Hi ${vendor},</p>
       <p>${request}</p>
       <p>${reference}</p>
       <p>Print specifications for the proof</p>
       <p>${esc(p.printerInstructions).replace(/\r?\n/g, '<br>')}</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
         <tr><td style="padding:6px 0;color:#666;">Order</td><td style="padding:6px 0;"><strong>#${esc(p.shortId)}</strong></td></tr>
         <tr><td style="padding:6px 0;color:#666;">Quantity</td><td style="padding:6px 0;"><strong>${p.recordCount.toLocaleString()}</strong> pieces</td></tr>
         <tr><td style="padding:6px 0;color:#666;">Mailing service</td><td style="padding:6px 0;">${esc(prettyLabel(p.mailClass))}</td></tr>
         <tr><td style="padding:6px 0;color:#666;">Postage</td><td style="padding:6px 0;">${esc(prettyLabel(p.postageType))}</td></tr>
       </table>
       ${button(p.proofUrl, 'Download customer-approved proof')}
       <br>
       ${button(p.csvUrl, 'Download recipient list')}
       <p style="color:#666;font-size:13px;">${followUp}</p>`
    ),
    text: [
      `${title} #${p.shortId}`, hold, request, reference,
      `${p.recordCount} pieces, ${prettyLabel(p.mailClass)}, ${prettyLabel(p.postageType)}.`,
      'Print specifications for the proof', p.printerInstructions,
      `Customer-approved proof\n${safeUrl(p.proofUrl)}`,
      `Recipient list\n${safeUrl(p.csvUrl)}`, followUp,
    ].join('\n\n'),
  }
}

/** Sent to the customer when the vendor reports the job as shipped/mailed. */
export function orderShippedEmail(p: {
  orderId: string
  shortId: string
  trackingNumber?: string | null
  trackingCarrier?: string | null
  appUrl: string
}): EmailContent {
  const orderUrl = `${p.appUrl}/orders/${p.orderId}`
  const hasTracking = !!p.trackingNumber
  const trackingHtml = hasTracking
    ? `<p>Tracking${p.trackingCarrier ? ` (${esc(p.trackingCarrier)})` : ''}: <strong>${esc(p.trackingNumber as string)}</strong></p>`
    : ''
  const trackingText = hasTracking
    ? ` Tracking${p.trackingCarrier ? ` (${p.trackingCarrier})` : ''}: ${p.trackingNumber}.`
    : ''

  return {
    subject: `Order #${p.shortId} is in the mail`,
    html: layout(
      'Your mail is on its way',
      `<p>Order <strong>#${esc(p.shortId)}</strong> has been printed and handed to the postal service.</p>
       ${trackingHtml}
       <p>Delivery typically takes several business days depending on your mail class.</p>
       ${button(orderUrl, 'View order status')}`
    ),
    text: `Order #${p.shortId} has shipped.${trackingText} Status: ${orderUrl}`,
  }
}

export function teamInviteEmail(p: { teamName: string; inviteUrl: string; role: string }): EmailContent {
  // teamName and role are user-supplied → escape in HTML to prevent injecting
  // markup/phishing links into an email sent from our trusted domain.
  const team = esc(p.teamName)
  const role = esc(p.role)
  return {
    subject: `You've been invited to join ${p.teamName} on Yellow Letter Shop`,
    html: layout(
      `Join ${team}`,
      `<p>You've been invited to join <strong>${team}</strong> as a <strong>${role}</strong> on Yellow Letter Shop.</p>
       ${button(p.inviteUrl, 'Accept invitation')}
       <p style="color:#666;font-size:13px;">This invitation expires in 7 days.</p>`
    ),
    text: `You've been invited to join ${p.teamName} as a ${p.role} on Yellow Letter Shop. Accept: ${safeUrl(p.inviteUrl)}`,
  }
}
