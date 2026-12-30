import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import sharp from 'sharp'
import { ArtworkReview, inlineImage, prepareImage } from '@/lib/assets/artwork-bytes'
import { imageLimits } from '@/lib/assets/artwork-limits'
import { imageData, malformedImage, pixel } from './image-samples'

describe('Proof image inputs', () => {
  it('requires one supported, complete, canonical inline file without a network address', () => {
    for (const bad of [undefined, [], '', 'placeholder:Image', 'https://fictional.invalid/photo',
      'blob:local', '/assets/images/example', pixel + '\n', pixel + '==', pixel.replace('png', 'bmp'),
      'data:image/png;base64,', 'data:image/png;base64,AA?=', 'data:image/png;base64,AB==',
      'data:image/png;base64,' + 'a'.repeat(Math.ceil(imageLimits.bytes / 3) * 4 + 40)]) {
      assert.throws(() => inlineImage(bad), ArtworkReview)
    }
  })

  it('refuses the earlier malformed sample, changed checksums, appended data or an invalid container', async () => {
    const source = inlineImage(pixel)
    const bytes = Buffer.from(source.bytes)
    const damage = (index: number) => { const copy = Buffer.from(bytes); copy[index] ^= 1; return copy }
    const position = bytes.indexOf('IDAT')
    assert.ok(position > 4)
    const firstCheckByte = position + 4 + bytes.readUInt32BE(position - 4)
    const animation = Buffer.from(bytes)
    animation.write('acTL', position, 'ascii')
    for (const broken of [inlineImage(malformedImage).bytes, damage(0), damage(firstCheckByte), damage(bytes.length - 1),
      bytes.subarray(0, -1), animation, Buffer.concat([bytes, bytes]), new Uint8Array(), Buffer.from('unreadable')]) {
      await assert.rejects(prepareImage({ bytes: broken, mime: 'image/png' }), ArtworkReview)
    }
    await assert.rejects(prepareImage({ ...source, mime: 'image/jpeg' }), ArtworkReview)
  })

  it('fully decodes baseline and progressive JPEG, applies orientation, strips metadata and rejects truncation', async () => {
    const exif = await imageData(12, 4, 'jpeg', 6)
    const oriented = await prepareImage(inlineImage(exif.replace('image/jpeg', 'image/jpg')))
    assert.deepEqual([oriented.width, oriented.height], [4, 12])
    const meta = await sharp(oriented.png).metadata()
    assert.ok(!meta.orientation && !meta.exif && meta.format === 'png')
    const raw = Buffer.from(inlineImage(exif).bytes)
    const progressive = await sharp(raw).jpeg({ progressive: true }).toBuffer()
    assert.equal((await prepareImage({ bytes: progressive, mime: 'image/jpeg' })).width, 12)
    for (const broken of [raw.subarray(0, -2), Buffer.concat([raw, raw]), Buffer.concat([raw, Buffer.from('extra')]),
      Buffer.from([255,216,255,217]), Buffer.concat([raw.subarray(0, -25), raw.subarray(-2)])]) {
      await assert.rejects(prepareImage({ bytes: broken, mime: 'image/jpeg' }), ArtworkReview)
    }
    await assert.rejects(prepareImage({ bytes: raw, mime: 'image/png' }), ArtworkReview)
  })

  it('checks actual pixel, edge and file limits before embedding a large input', async () => {
    const source = inlineImage(await imageData(8, 16))
    const drawn = await prepareImage(source, 128)
    assert.deepEqual([drawn.width, drawn.height], [8, 16])
    assert.ok((await sharp(drawn.png).metadata()).hasAlpha)
    for (const budget of [0, 127, -1, 200.5, Infinity]) {
      await assert.rejects(prepareImage(source, budget), ArtworkReview)
    }
    await assert.rejects(prepareImage({ bytes: new Uint8Array(imageLimits.bytes + 1), mime: 'image/png' }), ArtworkReview)
    const edge = await prepareImage(inlineImage(await imageData(imageLimits.edge, 1)))
    assert.equal(edge.width, imageLimits.edge)
    await assert.rejects(prepareImage(inlineImage(await imageData(imageLimits.edge + 1, 1))), ArtworkReview)
  })
})
