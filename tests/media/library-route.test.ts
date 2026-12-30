import { describe, it } from 'mocha'
import { example } from './library-examples'

describe('Personal file library route', () => {
  it('authenticates every operation and checks scoped revision receipts', function () {
    this.timeout(65000)
    example('route')
  })
})
