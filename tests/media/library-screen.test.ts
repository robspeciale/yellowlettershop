import { describe, it } from 'mocha'
import { example } from './library-examples'

describe('Personal file library screen', () => {
  it('clears dialogs and stale results and rechecks a partial save', function () {
    this.timeout(65000)
    example('screen')
  })
})
