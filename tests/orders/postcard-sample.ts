import type { DesignerDocument, TextDesignElement } from '@/types/designer'
import type { PrintProduct } from '@/lib/orders/production-check'

// The test catalog exists only inside the isolated runner.
export function candidate(vendor: string): PrintProduct {
  return { format:'postcard_4x6', orientation:'landscape', vendor, channel:'redstone',
    revision:'local-4x6-20261217-1', postage:'first_class_forever', stock:'standard_14pt',
    printerInstructions:'Test only. Non-gloss. Include crop marks. Do not produce.',
    finish:'matte', minimum:1, maximum:12 }
}

export function sampleCard(userId: string, id: string) {
  return { contactCardId:id, contactCardData:{
    id, userId, firstName:'Robin', lastName:'Example', company:'Juniper Garden Club',
    email:'sample@example.test', phone:'202-555-0109', address:{
      address_line_1:'100 EXAMPLE WAY', address_line_2:null, city:'BOSTON', state:'MA', zip_code:'02108',
    },
  } }
}

export function sampleArtwork(): DesignerDocument {
  function line(id: string, content: string, y: number, fontSize: number, color: string,
    back = false, heavy = false): TextDesignElement {
    return { id, name:id, content, type:'text', x:32, y, width:536,
      height:Math.ceil(fontSize * 1.2 + 9), fontSize, fontWeight:heavy ? 'bold' : 'normal',
      fontFamily:'arial', color, textAlign:back ? 'left' : 'center', zIndex:1 }
  }
  return {
    templateId:'blank', templateName:'Local postcard example', formatId:'postcard_4x6',
    orientation:'landscape', updatedAt:'2026-12-14T15:00:00.000Z',
    backgrounds:{ front:{ color:'#113F36' }, back:{ color:'#FFFFFF' } },
    pages:{
      front:[
        line('club','JUNIPER GARDEN CLUB',48,16,'#FCD182',false,true),
        line('headline','Spring Seed Swap',125,51,'#FFFEF3',false,true),
        line('invitation','Bring seeds to share. Take home something new.',212,20,'#FFFEF3'),
        line('location','SATURDAY    /    10 AM    /    CLUBHOUSE',300,15,'#FCD182',false,true),
      ],
      back:[
        line('note','SAMPLE ONLY    /    All gardeners welcome.',122,17,'#113F36',true,true),
      ],
    },
  }
}
