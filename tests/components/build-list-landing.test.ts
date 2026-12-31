import assert from 'node:assert/strict'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import * as icons from 'lucide-react'
import * as button from '../../components/ui/button'
import * as card from '../../components/ui/card'
import * as badge from '../../components/ui/badge'
import * as content from '../../components/landing-pages/build-list-landing-content'
import { loadIsolatedRoute } from '../helpers/isolated-route'

const { BuildListLanding } = loadIsolatedRoute<typeof import('../../components/landing-pages/BuildListLanding')>(
  'components/landing-pages/BuildListLanding.tsx', {
    'react/jsx-runtime': jsxRuntime, 'lucide-react': icons,
    '@/components/ui/button': button, '@/components/ui/card': card, '@/components/ui/badge': badge,
    'next/navigation': { useRouter: () => ({ replace: () => undefined }) },
    './build-list-landing-content': content,
  },
)

describe('List-building landing content extraction', () => {
  it('retains all features, industries, and benefits in their original order', () => {
    assert.deepEqual(content.features.map(feature => feature.title), [
      'Precision Targeting', 'Geographic Filtering', 'Property Value Filters',
      'Demographic Insights', 'Real-time Estimates', 'Instant Delivery',
    ])
    assert.deepEqual(content.features.map(feature => feature.icon), [
      icons.Target, icons.MapPin, icons.DollarSign, icons.Users, icons.BarChart3, icons.Zap,
    ])
    assert.deepEqual(content.industries.map(industry => industry.name), [
      'Real Estate', 'Insurance', 'Home Services', 'Financial Services', 'Retail', 'Healthcare',
    ])
    assert.equal(content.benefits.length, 6)
  })

  it('renders the existing copy, prices, and sign-in controls without changing punctuation', () => {
    const dom = new JSDOM(renderToStaticMarkup(React.createElement(BuildListLanding)))
    try {
      const document = dom.window.document
      const text = document.body.textContent ?? ''
      for (const phrase of [
        "Whether you're in real estate", "Don't waste time", '$0.08', '$0.06', '$0.04',
        ...content.features.map(feature => feature.title),
        ...content.industries.map(industry => industry.name), ...content.benefits,
      ]) assert.ok(text.includes(phrase), phrase)
      assert.deepEqual(Array.from(document.querySelectorAll('button'), element => element.textContent?.trim()), [
        'Start Building Lists', 'Sign In', 'Try It Free', 'Sign In',
      ])
      assert.equal(document.querySelectorAll('section').length, 6)
    } finally {
      dom.window.close()
    }
  })
})
