import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { isOwnAssetPath, isPlainAssetPath, safeFileExtension } from '../../../lib/assets/asset-path'
import { generateSafeFilename } from '../../../lib/utils/filename'

const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'

describe('isPlainAssetPath', () => {
  it('accepts normal asset paths', () => {
    assert.equal(isPlainAssetPath(`${ALICE}/photo.png`), true)
    assert.equal(isPlainAssetPath(`assets/${ALICE}/my photo_1.png`), true)
  })
  it('rejects paths that are not plain', () => {
    for (const path of [
      '',
      '../other/file.pdf',
      `${BOB}/../${ALICE}/photo.png`,
      `${BOB}/%2e%2e/${ALICE}/photo.png`,
      `${BOB}\\..\\${ALICE}\\photo.png`,
      `${BOB}/.\t./${ALICE}/photo.png`,
      `${BOB}/photo.png?x=1`,
      `${BOB}/photo.png#x`,
    ]) {
      assert.equal(isPlainAssetPath(path), false, JSON.stringify(path))
    }
  })
})

describe('isOwnAssetPath', () => {
  it('accepts both folder layouts of the user', () => {
    assert.equal(isOwnAssetPath(`${ALICE}/photo.png`, ALICE), true)
    assert.equal(isOwnAssetPath(`assets/${ALICE}/photo.png`, ALICE), true)
  })
  it('rejects other folders, disguised paths and an empty user', () => {
    assert.equal(isOwnAssetPath(`${ALICE}/photo.png`, BOB), false)
    assert.equal(isOwnAssetPath(`assets/${ALICE}/photo.png`, BOB), false)
    assert.equal(isOwnAssetPath(`${BOB}-other/photo.png`, BOB), false)
    assert.equal(isOwnAssetPath(`${BOB}/../${ALICE}/photo.png`, BOB), false)
    assert.equal(isOwnAssetPath('/photo.png', ''), false)
  })
})

describe('safeFileExtension', () => {
  it('keeps a normal extension', () => {
    assert.equal(safeFileExtension('photo.PNG'), 'PNG')
    assert.equal(safeFileExtension('archive.tar.gz'), 'gz')
  })
  it('falls back to bin for a missing or unsafe extension', () => {
    for (const name of [undefined, '', 'photo', 'photo.', `a.x/%2e%2e/${ALICE}/file`, 'a.p/ng']) {
      assert.equal(safeFileExtension(name), 'bin', String(name))
    }
  })
})

describe('generateSafeFilename', () => {
  it('keeps a normal extension', () => {
    assert.equal(generateSafeFilename('old.png', 'New Name').sanitizedFilename, 'new-name.png')
  })
  it('removes path characters from the extension', () => {
    const { sanitizedFilename } = generateSafeFilename('old.x/%2e%2e/name', 'New Name')
    assert.equal(sanitizedFilename, 'new-name.x2e2ename')
  })
  it('gives a plain path for names with consecutive or trailing dots', () => {
    for (const name of ['summer..trip', 'trip.', 'a...b..']) {
      const { sanitizedFilename } = generateSafeFilename('old.png', name)
      assert.equal(isOwnAssetPath(`${ALICE}/${sanitizedFilename}`, ALICE), true, sanitizedFilename)
    }
    assert.equal(generateSafeFilename('old.png', 'summer..trip').sanitizedFilename, 'summer.trip.png')
  })
})
