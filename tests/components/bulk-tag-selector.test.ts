import assert from 'node:assert/strict'
import React from 'react'
import { BulkTagSelector, type BulkActionTag } from '../../components/media/inline-bulk-tag-selector'
import { CommandInput, CommandItem, CommandEmpty } from '../../components/ui/command'
import { Popover } from '../../components/ui/popover'
import { Button } from '../../components/ui/button'

function findElements<T extends React.ElementType>(
  node: React.ReactNode, component: T,
): React.ReactElement<React.ComponentProps<T>>[] {
  const matches: React.ReactElement<React.ComponentProps<T>>[] = []
  React.Children.forEach(node, child => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return
    if (child.type === component) matches.push(child as React.ReactElement<React.ComponentProps<T>>)
    matches.push(...findElements(child.props.children, component))
  })
  return matches
}

function text(node: React.ReactNode): string {
  let result = ''
  React.Children.forEach(node, child => {
    if (typeof child === 'string' || typeof child === 'number') result += child
    else if (React.isValidElement<{ children?: React.ReactNode }>(child)) result += text(child.props.children)
  })
  return result
}

function tag(name: string, count = 0): BulkActionTag {
  return {
    id: name, name, category: 'general', color: '#abcdef', visibility: 'private',
    sort_order: 0, user_id: 'fake-user', is_system: false,
    created_at: '2026-08-30T00:00:00Z', updated_at: '2026-08-30T00:00:00Z', count,
  }
}

function props(overrides: Partial<React.ComponentProps<typeof BulkTagSelector>> = {}) {
  return {
    open: true, newTagName: '', selectedTags: [], availableTags: [], isLoading: false,
    onOpenChange: () => undefined, onNameChange: () => undefined,
    onSelect: () => undefined, onCreate: () => undefined, ...overrides,
  }
}

describe('Extracted bulk tag selector', () => {
  it('keeps the controlled popover and search callbacks', () => {
    const changes: unknown[] = []
    const tree = BulkTagSelector(props({
      open: false, newTagName: 'Home',
      onOpenChange: value => changes.push(value), onNameChange: value => changes.push(value),
    }))
    const popover = findElements(tree, Popover)[0]
    const input = findElements(tree, CommandInput)[0]
    assert.equal(popover.props.open, false)
    assert.equal(input.props.value, 'Home')
    popover.props.onOpenChange?.(true)
    input.props.onValueChange?.('Office')
    assert.deepEqual(changes, [true, 'Office'])
  })

  it('excludes selected tags and filters names without case sensitivity', () => {
    const selected: string[] = []
    const tree = BulkTagSelector(props({
      availableTags: [tag('Home', 7), tag('Homeowner'), tag('Office')],
      selectedTags: ['Homeowner'], newTagName: 'hOmE', onSelect: name => selected.push(name),
    }))
    const choices = findElements(tree, CommandItem)
    assert.equal(choices.length, 1)
    assert.equal(text(choices[0]), 'Homegeneral7')
    choices[0].props.onSelect?.('ignored-command-value')
    assert.deepEqual(selected, ['Home'])
  })

  it('preserves exact quote characters and the trimmed new-tag label', () => {
    let created = 0
    const tree = BulkTagSelector(props({
      availableTags: [tag('Home')], newTagName: '  New tag  ', onCreate: () => { created += 1 },
    }))
    const createChoice = findElements(tree, CommandItem)[0]
    const emptyChoice = findElements(findElements(tree, CommandEmpty)[0], Button)[0]
    assert.equal(text(createChoice), 'Create "New tag"')
    assert.equal(text(emptyChoice), 'Create "New tag"')
    createChoice.props.onSelect?.('ignored-command-value')
    emptyChoice.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>)
    assert.equal(created, 2)
  })

  it('does not add a create-choice when the full name already exists', () => {
    const tree = BulkTagSelector(props({ availableTags: [tag('Home')], newTagName: 'HOME' }))
    assert.deepEqual(findElements(tree, CommandItem).map(text), ['Homegeneral'])
  })

  for (const isLoading of [false, true]) {
    it(`preserves the ${isLoading ? 'loading' : 'empty'} state`, () => {
      const tree = BulkTagSelector(props({ isLoading }))
      assert.equal(text(findElements(tree, CommandEmpty)[0]), isLoading ? 'Loading tags...' : 'No tags found')
      assert.equal(findElements(tree, CommandItem).length, 0)
    })
  }

  it('hides choices while the available tags load', () => {
    const tree = BulkTagSelector(props({ availableTags: [tag('Home')], isLoading: true }))
    assert.equal(findElements(tree, CommandItem).length, 0)
  })
})
