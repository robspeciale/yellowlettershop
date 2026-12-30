import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'

// Give React and the category accordion an isolated DOM, independent of earlier tests.
if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else {
  describe('Closed design catalog', () => {
    it('keeps gallery ideas separate from saved artwork and handles keyboard and empty states', function () {
      this.timeout(90000)
      const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
        timeout: 80000, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
      })
      assert.match(result, /Verified gallery/)
    })
  })
}

async function exercise() {
  const dom = new JSDOM('<body></body>', { url: 'http://127.0.0.1:3010/templates', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'Node', 'HTMLElement', 'HTMLInputElement', 'Element',
    'MutationObserver', 'CustomEvent', 'Event', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame', 'self', 'localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  let requests = 0
  globalThis.fetch = async () => { requests++; throw Error('The gallery needs no network') }
  const { createElement } = await import('react')
  const { render, fireEvent, cleanup, within } = await import('@testing-library/react/pure')
  const { default: userEvent } = await import('@testing-library/user-event')
  const { default: TemplatesPage } = await import('@/app/templates/page')
  const { templatesData } = await import('@/data/templates-data')
  const user = userEvent.setup({ document: dom.window.document })

  try {
    const view = render(createElement(TemplatesPage))
    const button = (name: string | RegExp) => view.getByRole('button', { name })
    const status = () => view.getByRole('status').textContent
    const results = within(view.getByRole('region', { name: 'Design ideas' }))
    const names = () => results.getAllByRole('heading', { level: 3 }).map(el => el.textContent)
    const allNames = templatesData.templates.map(t => t.name).sort((a, b) => a.localeCompare(b))
    assert.equal(allNames.length, 14)
    assert.match(status() ?? '', /14 ideas/)
    assert.deepEqual(names(), allNames)
    assert.match(view.container.textContent ?? '', /New print designs and orders are paused/)
    assert.doesNotMatch(view.container.textContent ?? '', /popular|use template|download|preview|premium|loading/i)
    assert.equal(view.container.querySelectorAll('img').length, 0)
    assert.equal(view.getAllByRole('button', { name: /^Show details for / }).length, allNames.length)
    assert.equal(view.queryByRole('option', { name: /envelope/i }), null)
    assert.equal(view.getByRole('link', { name: 'Open the designer' }).getAttribute('href'), '/design/customize')

    const categories = button('Categories')
    assert.equal(categories.getAttribute('aria-expanded'), 'false')
    categories.focus()
    await user.keyboard('{Enter}')
    assert.equal(categories.getAttribute('aria-expanded'), 'true')
    assert.ok(document.getElementById(categories.getAttribute('aria-controls')!))

    const show = button('Show details for Appointment Reminder')
    show.focus()
    await user.keyboard('{Enter}')
    assert.equal(show.getAttribute('aria-expanded'), 'true')
    const details = document.getElementById(show.getAttribute('aria-controls')!)
    assert.ok(details && !details.hidden && details.textContent?.includes('reschedule'))
    await user.keyboard(' ')
    assert.equal(show.getAttribute('aria-expanded'), 'false')
    assert.equal(document.activeElement, show)

    const mark = 'Mark Appointment Reminder for this visit'
    fireEvent.click(button(mark))
    assert.equal(button(mark).getAttribute('aria-pressed'), 'true')
    assert.match(view.container.textContent ?? '', /only on this page/i)
    fireEvent.click(button('Show marked only'))
    assert.deepEqual(names(), ['Appointment Reminder'])
    assert.ok(button(/All ideas 1$/))
    assert.ok(button(/All Real Estate 0$/))
    fireEvent.click(button('Show all matches'))
    fireEvent.click(button(/All Real Estate 5/))
    assert.match(status() ?? '', /5 ideas/)
    fireEvent.click(button(/New Listings 2/))
    assert.deepEqual(names(), ['Luxury Property Showcase', 'Modern Listing Announcement'])
    fireEvent.change(view.getByLabelText('Mail type'), { target: { value: 'letter' } })
    assert.deepEqual(names(), ['Luxury Property Showcase'])
    assert.match(status() ?? '', /1 idea\b/)
    const search = view.getByLabelText('Search design ideas')
    fireEvent.change(search, { target: { value: '  OPEN HOUSE  ' } })
    assert.match(status() ?? '', /No ideas/)
    fireEvent.click(button('Clear filters'))
    assert.equal(document.activeElement, search)
    assert.deepEqual(names(), allNames)
    assert.equal(button(mark).getAttribute('aria-pressed'), 'true')
    fireEvent.change(search, { target: { value: '  OPEN HOUSE  ' } })
    assert.deepEqual(names(), ['Open House Invitation'])
    fireEvent.click(button('Clear search'))
    assert.equal(document.activeElement, search)
    fireEvent.click(button('Show marked only'))
    fireEvent.click(button(mark))
    assert.match(status() ?? '', /No ideas/)
    fireEvent.click(button('Clear filters'))
    fireEvent.click(button(mark))
    fireEvent.change(view.getByLabelText('Sort by'), { target: { value: 'reverse' } })
    assert.deepEqual(names(), [...allNames].reverse())

    view.unmount()
    const fresh = render(createElement(TemplatesPage))
    assert.equal(fresh.getByRole('button', { name: mark }).getAttribute('aria-pressed'), 'false')
    fresh.unmount()
    const { DesignChoices } = await import('@/components/templates/catalog-notice')
    const home = render(createElement(DesignChoices))
    assert.deepEqual(home.getAllByRole('link').map(el => el.getAttribute('href')), ['/design/customize', '/templates'])
    assert.match(home.container.textContent ?? '', /New print designs and orders are paused/)
    assert.doesNotMatch(home.container.textContent ?? '', /start a new design|upload|use template/i)
    home.unmount()

    // Exercise the authenticated campaign links without a session or a provider.
    await import('next/navigation')
    await import('@/utils/supabase/client')
    const navigation = require.cache[require.resolve('next/navigation')]
    const client = require.cache[require.resolve('@/utils/supabase/client')]
    assert(navigation && client)
    const redirects: string[] = []
    const router = { replace: (target: string) => redirects.push(target) }
    const auth = { getUser: async () => ({ data: { user: { id: 'fictional-campaign' } } }) }
    navigation.exports = { useRouter: () => router }
    client.exports = { createClient: () => ({ auth }) }
    const { default: Campaign } = await import('@/app/new-campaign/page')
    const campaign = render(createElement(Campaign))
    await campaign.findByRole('heading', { name: 'Plan a campaign' })
    assert.deepEqual(campaign.getAllByRole('link').map(el => el.getAttribute('href')), [
      '/orders/new?source=dashboard_create_new', '/orders/new', '/design/customize', '/templates',
    ])
    assert.match(campaign.container.textContent ?? '', /New print designs and orders are paused/)
    assert.doesNotMatch(campaign.container.textContent ?? '', /proven template|design first|start campaign/i)
    assert.deepEqual(redirects, [])
    assert.equal(localStorage.length + sessionStorage.length, 0)
    assert.equal(requests, 0)
    console.log('Verified gallery')
  } finally {
    cleanup()
    dom.window.close()
  }
}
