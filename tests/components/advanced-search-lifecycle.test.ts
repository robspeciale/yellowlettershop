import assert from 'node:assert/strict'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { useAdvancedSearchState } from '../../components/mailing-list-manager/page-components/advanced-search/useAdvancedSearchState'
import type { AdvancedSearchCriteria, ColumnFiltersSectionProps } from '../../components/mailing-list-manager/page-components/advanced-search/types'
import { loadIsolatedRoute } from '../helpers/isolated-route'
import { createReactDomHarness } from '../helpers/react-dom-harness'

type SearchModule = typeof import('../../components/mailing-list-manager/page-components/advanced-search')
const passthrough = ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children)
const button = ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) =>
  React.createElement('button', { onClick }, children)
const empty = () => null

const { AdvancedSearch } = loadIsolatedRoute<SearchModule>(
  'components/mailing-list-manager/page-components/advanced-search/index.tsx', {
    'react/jsx-runtime': jsxRuntime,
    '@/components/ui/button': { Button: button },
    '@/components/ui/badge': { Badge: passthrough },
    '@/components/ui/select': Object.fromEntries([
      'Select', 'SelectContent', 'SelectItem', 'SelectTrigger', 'SelectValue',
    ].map(name => [name, passthrough])),
    'lucide-react': { Filter: empty, X: empty },
    './useAdvancedSearchState': { useAdvancedSearchState },
    './ColumnFiltersSection': { ColumnFiltersSection: (props: ColumnFiltersSectionProps) =>
      React.createElement('section', { 'data-expanded': props.isExpanded },
        React.createElement('button', { id: 'toggle', onClick: props.onToggle }, 'Toggle'),
        React.createElement('button', { id: 'add', onClick: props.onAddFilter }, 'Add')) },
    './MailingListSection': { MailingListSection: empty },
    './TagFiltersSection': { TagFiltersSection: empty },
    './MailingHistorySection': { MailingHistorySection: empty },
    './RecordCountSection': { RecordCountSection: empty },
  },
)

function initialCriteria(): AdvancedSearchCriteria {
  return {
    columnFilters: [], tagFilter: { tags: [], matchType: 'any' }, listFilter: null,
    mailingHistoryFilter: null, recordCountFilter: null, logicalOperator: 'AND',
  }
}

describe('AdvancedSearch optional-data lifecycle', () => {
  let page: ReturnType<typeof createReactDomHarness>
  beforeEach(() => { page = createReactDomHarness() })
  afterEach(() => { page.dispose() })

  it('renders after initially missing criteria without changing Hook order', () => {
    const props = { availableTags: [], onCriteriaChange: () => undefined }
    // Older callers can supply missing data while their request is pending.
    page.render(React.createElement(AdvancedSearch, {
      ...props, criteria: undefined as unknown as AdvancedSearchCriteria,
    }))
    assert.equal(page.container.textContent, '')
    page.render(React.createElement(AdvancedSearch, { ...props, criteria: initialCriteria() }))
    assert.equal(page.container.querySelector('section')?.getAttribute('data-expanded'), 'true')
  })

  it('keeps expansion and generated filter IDs when criteria disappear and return', () => {
    let criteria = initialCriteria()
    const props = {
      availableTags: [],
      onCriteriaChange: (next: AdvancedSearchCriteria) => { criteria = next },
    }
    const render = (next: AdvancedSearchCriteria | undefined) => page.render(
      React.createElement(AdvancedSearch, { ...props, criteria: next as AdvancedSearchCriteria }),
    )
    render(criteria)
    page.click('#toggle')
    page.click('#add')
    render(criteria)
    assert.equal(criteria.columnFilters[0].id, 1)
    render(undefined)
    assert.equal(page.container.textContent, '')
    render(criteria)
    assert.equal(page.container.querySelector('section')?.getAttribute('data-expanded'), 'false')
    page.click('#add')
    assert.deepEqual(Array.from(criteria.columnFilters, filter => filter.id), [1, 2])
  })
})
