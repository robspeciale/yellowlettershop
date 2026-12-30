import { describe, it } from 'mocha'
import { example } from './library-examples'

describe('Personal file library client', () => {
  it('rechecks personal files, tag identity and interrupted selections', function () {
    this.timeout(65000)
    example('client')
  })
})
