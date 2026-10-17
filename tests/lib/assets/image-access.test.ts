import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { storageAssetId } from '../../../lib/assets/storage-fallback'
import {
  canReadAssetRow,
  extractAssetImageId,
  isOwnedStoragePath,
  ownedPathFromAssetId,
} from '../../../lib/assets/image-access'

describe('asset image access', () => {
  const owner = '11111111-1111-4111-8111-111111111111'
  const other = '22222222-2222-4222-8222-222222222222'

  it('allows only the owner folder of a storage-- id (IDOR)', () => {
    const mine = storageAssetId(`${owner}/photo.png`)
    const theirs = storageAssetId(`${other}/secret.png`)
    assert.equal(ownedPathFromAssetId(owner, mine), `${owner}/photo.png`)
    assert.equal(ownedPathFromAssetId(owner, theirs), null)
    assert.equal(isOwnedStoragePath(owner, `${other}/secret.png`), false)
    assert.equal(isOwnedStoragePath(owner, `${owner}/../${other}/x`), false)
  })

  it('extracts an asset id from the image proxy path', () => {
    assert.equal(
      extractAssetImageId('https://www.yellowlettershop.com/assets/images/abc%20123'),
      'abc 123'
    )
  })
})

describe('canReadAssetRow (public library images)', () => {
  const me = '11111111-1111-4111-8111-111111111111'
  const other = '22222222-2222-4222-8222-222222222222'
  it('owner can read own private asset', () => {
    assert.equal(canReadAssetRow(me, { file_path: `${me}/a.png`, user_id: me, is_public: false }), true)
  })
  it('signed-in user can read a public asset owned by someone else', () => {
    assert.equal(canReadAssetRow(me, { file_path: `${other}/stock.png`, user_id: other, is_public: true }), true)
  })
  it('other user cannot read a private asset', () => {
    assert.equal(canReadAssetRow(me, { file_path: `${other}/a.png`, user_id: other, is_public: false }), false)
    assert.equal(canReadAssetRow(me, { file_path: `${other}/a.png`, uploaded_by: other }), false)
  })
  it('rejects empty rows / missing user', () => {
    assert.equal(canReadAssetRow('', { file_path: 'x', is_public: true }), false)
    assert.equal(canReadAssetRow(me, null), false)
  })
})
