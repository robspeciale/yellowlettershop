import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { Font, FontNames } from '@pdf-lib/standard-fonts'
import { postcardIssue, senderBlock } from '@/lib/orders/postcard-4x6'
import { approvedProducts, matchesProduct } from '@/lib/orders/production-check'
import { calculatePricing } from '@/lib/orders/pricing'
import { initialDesign } from '@/lib/orders/product-catalog'
import { sampleArtwork, sampleCard, candidate } from './postcard-sample'

const options = { mailPieceFormat:'postcard_4x6', serviceLevel:'full_service', postageType:'first_class_forever',
  paperStock:'standard_14pt', finish:'matte', includePostage:true } as const

describe('P0.9 static landscape 4×6 qualification', () => {
  const product = candidate('local')
  it('uses only a simulated product and does not release the live catalog', () => {
    assert.equal(approvedProducts.some(item => item.format === product.format),false)
    assert.equal(initialDesign(undefined,product)?.orientation,'landscape')
    assert.equal(initialDesign(undefined,product)?.formatId,'postcard_4x6')
    assert.equal(postcardIssue(sampleArtwork()),null)
    assert.equal(matchesProduct(product,options,1),true)
    assert.equal(matchesProduct(product,options,12),true)
    for (const count of [0,2.5,13,NaN]) assert.equal(matchesProduct(product,options,count),false)
    for (const patch of [{ finish:'gloss' },{ paperStock:'premium_16pt' },{ serviceLevel:'print_only' },
      { postageType:'standard' },{ includePostage:false },{ mailPieceFormat:'postcard_6x9' }] as const) {
      assert.equal(matchesProduct(product,{ ...options,...patch },2),false)
    }
    assert.equal(matchesProduct({ ...product,orientation:'portrait' },options,2),false)
  })

  it('preserves the old fallback price and discount boundary outside the candidate rate table', () => {
    for (const [count,cents] of [[1,118],[2,236],[12,1416],[499,58882],[500,58325]]) {
      const quote = calculatePricing(options,count)
      assert.equal(Math.round(100*quote.total),cents)
    }
  })

  it('rejects unrenderable artwork, overflow, unsupported type and invisible messages', () => {
    const art = sampleArtwork()
    const title = art.pages.front[1]
    for (const change of [{ content:'Overflow '.repeat(80) }, {content:'Unprintable 🌱'}, {content:'{{first_name}}'},
      { hidden:true }, { opacity:0 }, { rotation:90 }, {fontFamily:'custom'}, { x:0 }, { height:10 },
      { color:'#113f36' }, {type:'postage'}, {type:'image',src:'data:image/png;base64,broken'}]) {
      assert.ok(postcardIssue({ ...art,pages:{front:[{ ...title,...change }],back:[]} }),JSON.stringify(change))
    }
    assert.ok(postcardIssue({ ...art,backgrounds:{front:{image:{src:'missing'}}} }))
    assert.ok(postcardIssue({ ...art,pages:{front:[title,title],back:[]} }))
    assert.ok(postcardIssue({ ...art,orientation:'portrait' }))
  })

  it('keeps centered Helvetica inside the box even with a short line height', () => {
    const art = sampleArtwork()
    for (const [fontWeight, name] of [['normal', FontNames.Helvetica], [700, FontNames.HelveticaBold]] as const) {
      const { FontBBox, Ascender } = Font.load(name)
      assert.ok(typeof Ascender === 'number')
      const fontSize = 150
      const minimum = fontSize * Math.max(Ascender - 2 * FontBBox[1], 2 * FontBBox[3] - Ascender) / 1000
      const check = (height: number, front: boolean) => {
        const line = { ...art.pages.back[0], content:'g', color:'#111827', fontSize, lineHeight:1, fontWeight,
          width:160, x:300, height, y:front ? 375 - height : 25 }
        return postcardIssue({ ...art, pages:front ? { front:[line],back:[] } : { ...art.pages,back:[line] } })
      }
      assert.match(check(158, false) ?? '', /within its box/)
      assert.match(check(158, true) ?? '', /within its box/)
      assert.match(check(minimum - 0.01, true) ?? '', /within its box/)
      assert.equal(check(minimum, true), null)
    }
  })

  it('keeps overhanging Helvetica glyphs inside the horizontal edges of a text box', () => {
    const art = sampleArtwork()
    const check = (content: string, textAlign: string, fontSize = 280, fontWeight = 'normal') => {
      const line = { ...art.pages.front[0], content, textAlign, fontSize, fontWeight,
        lineHeight:1, x:25, y:25, width:550, height:350 }
      return postcardIssue({ ...art, pages:{ front:[line],back:[] } })
    }
    for (const weight of ['normal', 'bold']) {
      assert.match(check('j', 'left', 280, weight) ?? '', /within its box/)
      assert.match(check('f', 'right', 280, weight) ?? '', /within its box/)
      assert.equal(check('jf', 'center', 280, weight), null)
      assert.equal(check('fj', 'left', 280, weight), null)
      assert.equal(check('j', 'left', 60, weight), null)
    }
    assert.match(check('_', 'left') ?? '', /within its box/)
    assert.match(check('r', 'right', 299) ?? '', /within its box/)
    assert.equal(check('_', 'left', 280, 'bold'), null)
  })

  it('adds the sender address once while allowing a company mention or a different address', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    const card = sampleCard(id,id)
    const art = sampleArtwork()
    const copied = senderBlock(card)!.map(t => ({ ...t, fontSize:10, lineHeight:1, x:300,
      width:180, id:'copied-' + t.id }))
    const check = (back: typeof copied) => postcardIssue({ ...art, pages:{
      ...art.pages, back:[...art.pages.back,...back],
    } },card)
    assert.equal(check([]), null)
    assert.match(check(copied) ?? '', /return address/i)
    assert.match(check(copied.slice(2).reverse()) ?? '', /return address/i)
    assert.equal(check([copied[1]]), null)
    assert.equal(check(copied.map(t => ({ ...t, hidden:true }))), null)
    assert.equal(check(copied.map(t => ({ ...t, content:t.content.replace('100', '101') }))), null)
    const unit = { ...card, contactCardData:{ ...card.contactCardData,
      address:{ ...card.contactCardData.address, address_line_2:'UNIT 2' } } }
    const line = { ...copied[0], width:500, x:25, content:'100 Example Way, Apt 2, Boston MA 02108' }
    assert.match(postcardIssue({ ...art,pages:{ front:[line],back:[] } },unit) ?? '', /return address/i)
    assert.equal(postcardIssue({ ...art,pages:{ front:[{ ...line,content:line.content.replace('Apt 2','Apt 3') }],back:[] } },unit), null)
  })

  it('protects the Redstone address and postage boxes and copy margins on both sides', () => {
    const art = sampleArtwork()
    const slot = (x: number, y: number) => ({ id:'mark', type:'graphic', shape:'rectangle', fill:'#000000', x, y, width:20, height:20 })
    const back = (x: number, y: number) => postcardIssue({ ...art,pages:{ ...art.pages,back:[slot(x,y)] } })
    for (const [x,y] of [[25,120],[555,140],[475,25],[495,109],[25,201],[180,310],[287,25],[555,180]]) {
      assert.equal(back(x,y),null,JSON.stringify({x,y}))
    }
    for (const [x,y] of [[25,119],[286,25],[476,25],[495,108],[181,310],[150,231],
      [301,230],[550,60],[490,355],[555,181],[24,210],[556,140],[25,356]]) {
      assert.ok(back(x,y))
    }
    const title = art.pages.front[1]
    const front = (x: number) => postcardIssue({ ...art,pages:{front:[{ ...title,x }],back:[]} })
    assert.equal(front(25),null)
    assert.ok(front(24))
  })

  it('keeps five sender lines in the safe area and protects long addresses seen in earlier proofs', () => {
    const art = sampleArtwork()
    for (const [x,y] of [[25,45],[32,175],[32,320]]) {
      assert.ok(postcardIssue({ ...art,pages:{ ...art.pages,back:[{ ...art.pages.back[0],x,y }] } }))
    }
    const id = '00000000-0000-4000-8000-000000000001'
    const card = sampleCard(id,id)
    const rows = senderBlock(card)
    assert.deepEqual(rows?.map(r=>r.content),['Robin Example','Juniper Garden Club','100 EXAMPLE WAY','BOSTON, MA 02108'])
    const five = senderBlock({ ...card, contactCardData: { ...card.contactCardData,
      address: { ...card.contactCardData.address, address_line_2: 'UNIT 2' } } })
    assert.equal(five?.length, 5)
    assert.ok(five?.every(row => row.x >= 25 && row.y >= 25 && row.y + row.height <= 120))
    card.contactCardData.company = 'X'.repeat(100)
    assert.equal(senderBlock(card),null)
    assert.equal(senderBlock(null),null)
  })
})
