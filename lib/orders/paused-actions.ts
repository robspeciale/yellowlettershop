export const campaignUnavailable =
  'Campaign scheduling, repeat sends, execution history and cancellation are unavailable. No mail was sent by this request. Check your orders for past mailings.'

export function unavailableCampaign() {
  return Response.json({ error: campaignUnavailable },
    { status: 503, headers: { 'Cache-Control': 'no-store' } })
}
