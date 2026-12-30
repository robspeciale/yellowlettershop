// Upper estimates in thousandths of an em. The standard PDF metrics
// supply advances but no per-glyph boxes. Only exceptional characters
// need a larger allowance. Recheck these bounds with the local Poppler
// rehearsal in tests/designer/font-bounds.mjs when the viewer changes.
// This does not establish which substitute font a printer will use.
type Groups = [number, string][]
const edges: Record<string, [Groups, Groups]> = {
  'Courier': [
    [[20, "¯"]],
    [[20, "¯"]],
  ],
  'Courier-Bold': [
    [[20, "<MWbm¬Ð"], [60, "AV_¯½ÀÁÂÃÄÅÆæŒœ—™"]],
    [[20, ">JWdqæœ"], [60, "AMRV_m¯½ÀÁÂÃÄÅÆŒ—"]],
  ],
  'Courier-Oblique': [
    [[20, "pþ"], [60, "™"], [105, "_"]],
    [[20, "%7>AOQx§»ÅÍÒÓÔÕÖÞŠŽ"], [60, "/6<=CDEGPTdgrvwy«¶¼½ÇÈÉÊËæøýÿœƒ”€"], [105, "FHJKMNUWXYfq¥¾ÆÑØÙÚÛÜÝŒŸ—"], [155, "V¯"]],
  ],
  'Courier-BoldOblique': [
    [[20, "AMyÀÁÂÃÄÅÆýÿ"], [60, "pþ"], [105, "_"]],
    [[20, "$(*23589?LPko»òóôõö–‰"], [60, "#+/7ABEIOQRSZbcmprx¤§«¬±¼¾ÀÁÂÃÄÅÈÉÊËÌÍÎÏÐÒÓÔÕÖÞçð÷þŠŽ”"], [105, "6<=>CDGHKTXYdfgqvwy¥©®¶½ÇÝæøýÿœŸƒ—€"], [155, "FJMNUVWÆÑØÙÚÛÜŒ™"], [220, "¯"]],
  ],
  'Helvetica': [
    [[20, "_¯Î€"], [60, "j"]],
    [[20, "_rÎ"], [60, "fî"], [220, "Ÿ"], [350, "¯"]],
  ],
  'Helvetica-Bold': [
    [[20, "_¯Îìƒ€"], [60, "jÆÏîï"]],
    [[20, "r"], [60, "fÎÏîï"], [155, "Ÿ"], [350, "¯"]],
  ],
  'Helvetica-Oblique': [
    [[20, "ApÀÁÂÃÄÅþ„"], [60, ")/X]Æ"], [105, "_}"], [155, "j"]],
    [[20, "$0568CR^czµ¼Ççž"], [60, "!#*7EFHIJMNPUZ]dijkltvwx£©ª®´¹º¾ÆÈÉÊËÑÙÚÛÜìŒŽˆ’†‡"], [105, "\"'(KTVXYry¨²³¶ÌÝíîïýÿ˜‘“”€"], [155, "/W[f{¥ÍÎÏ"], [350, "¯Ÿ"]],
  ],
  'Helvetica-BoldOblique': [
    [[20, "A_ÀÁÂÃÄÅþƒ"], [60, "/X]xµÆ"], [105, ")}"], [155, "j"]],
    [[20, "$0268?GS\\gquz¤¾ØÞáùúûüŠ"], [60, "!\"#57@CEHIJMNPRUZ]dijkltx£©ª«®°³¶·¹ºÆÇÈÉÊËÑÙÚÛÜŽžˆ‘’†‡•‰‹"], [105, "'(*FKTrvwy{¨²´ìýÿŒ˜“”€"], [155, "/VWXY[f¥ÌÎÝíîï"], [220, "ÍÏ"], [350, "¯Ÿ"]],
  ],
  'Times-Roman': [
    [[20, "N_¯ÆÑ–—€"], [105, "j"]],
    [[20, "KR_–—"], [60, "µ"], [105, "f"], [220, "¯Ÿ"]],
  ],
  'Times-Bold': [
    [[20, "_¯Æîï–—€"], [60, "j"]],
    [[20, "KR_k~íî—"], [60, "ï"], [105, "f"], [220, "¯Ÿ"]],
  ],
  'Times-Italic': [
    [[20, ",_s¸š–—‡"], [60, "/ABDEFHIJKLMNPRgxzµÀÁÂÃÄÅÆÈÉÊËÌÍÎÏÐÑÞž"], [105, "X]y}ýÿ"], [155, ")pþ"], [220, "fjß"]],
    [[20, "P_r¤§µÂØ–—"], [60, "\"#'67CEFSZ^dgklt£²³´ÁÃÆÇÈÉÊËëíŒŠšŽžˆ‘†"], [105, "HIJKMNTU[{¨ªºÄÌÍÎÑÙÚÛÜîï˜€™"], [155, "(/VWXY¥ÏÝ"], [220, "f"], [350, "¯Ÿ"]],
  ],
  'Times-BoldItalic': [
    [[20, ".z¥§¶ž—"], [60, ",ABDEHIKLMNPRSXZ[gxÀÁÂÃÄÅÆÈÉÊËÌÍÎÏÐÑÞŠŽ„"], [105, "/_y}µýÿ"], [155, ")]pþ"], [220, "fjß"]],
    [[20, "*6E]gkr¤ÆÈÉÊËëŒ–—‘’†"], [60, "'7@CFGPSdijlt£§°²³¶¹ÂÃÄÇýŠšžˆ“”"], [105, "(HIJKMNTUXZ[¨ª´ºÁÌÎÏÑÙÚÛÜéíîïŽ˜€"], [155, "/VWY{¥ÍÝ"], [220, "f"], [350, "¯Ÿ"]],
  ],
}

const top: Groups = [[815, "$"], [860, "¯"], [931, "ÀÁÂÅÈÉÊÌÍÎÒÓÔÙÚÛÝÃÄËÏÑÕÖÜŠŸŽ"]]
const bottom: Groups = [[310, "_"]]

function allowance(groups: Groups, ch: string, normal: number) {
  return groups.find(([, chars]) => chars.includes(ch))?.[0] ?? normal
}

export function glyphBounds(face: string, ch: string) {
  const [left, right] = edges[face]
  return {
    left: allowance(left, ch, 8),
    right: allowance(right, ch, 8),
    top: allowance(top, ch, 770),
    bottom: allowance(bottom, ch, 225),
  }
}
