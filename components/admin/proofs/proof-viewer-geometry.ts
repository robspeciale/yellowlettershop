// The Stage 1 comparator reports points on the full 7 by 5 inch sheet,
// including the crop marks. The origin of its coordinate system is bottom left.
const width = 504
const height = 360
export const raster = { width:width * 2, height:height * 2 }

const position = /^\((\d+(?:\.\d+)?), (\d+(?:\.\d+)?) pt\)$/
function point(text:string) {
  const pair = position.exec(text)
  if (!pair) return null
  const x = Number(pair[1])
  const y = Number(pair[2])
  return x <= width && y <= height ? { x, y } : null
}

export function issueBounds(location:string) {
  const pixels = location.startsWith('Pixels ')
  if (!pixels && !/^(Text|Placement|Font) /.test(location)) return null
  const coordinates = location.slice(location.indexOf(' ') + 1).split(' to ')
  if (coordinates.length !== (pixels ? 2 : 1)) return null
  const start = point(coordinates[0])
  const end = pixels ? point(coordinates[1]) : start
  if (!start || !end || end.x < start.x || end.y > start.y) return null
  return { x:start.x/width, y:(height-start.y)/height, w:(end.x-start.x)/width, h:(start.y-end.y)/height }
}

export function panTo(fraction:number, whole:number, visible:number) {
  return Math.max(0, Math.min(fraction * whole - visible / 2, whole - visible))
}

export function validProofImage(src:string | undefined): src is string {
  return !!src && src.length <= 6 * 1024 * 1024 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(src)
}

// This is a viewing aid only. The server's comparison report sets the grade.
// Mark even a single channel step, and retain a faint outline for orientation.
export function differencePixels(reference:Uint8ClampedArray, proof:Uint8ClampedArray) {
  if (!reference.length || reference.length % 4 || reference.length !== proof.length) {
    throw new Error('Cannot compare pages of different sizes')
  }
  const result = new Uint8ClampedArray(proof.length)
  for (let i=0; i<proof.length; i+=4) {
    const changed = reference[i] !== proof[i] || reference[i+1] !== proof[i+1] ||
      reference[i+2] !== proof[i+2] || reference[i+3] !== proof[i+3]
    const grey = 185 + (reference[i] + reference[i+1] + reference[i+2]) * 70 / (3 * 255)
    result[i] = changed ? 190 : grey
    result[i+1] = changed ? 18 : grey
    result[i+2] = changed ? 60 : grey
    result[i+3] = 255
  }
  return result
}
