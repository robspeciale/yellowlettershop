import { canReadAssetRow, extractAssetImageId, isOwnedStoragePath, ownedPathFromAssetId } from '@/lib/assets/image-access'
import { filePathFromStorageAssetId } from '@/lib/assets/storage-fallback'
import { safeServerFetch } from '@/lib/security/safe-server-fetch'
import { createServiceClient } from '@/utils/supabase/service'

export type ImageBytes = { bytes: Uint8Array; kind: 'png' | 'jpg' }

function asImageBytes(buf: Uint8Array): ImageBytes {
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8
  return { bytes: buf, kind: isJpg ? 'jpg' : 'png' }
}

async function downloadOwnedAsset(userId: string, assetId: string): Promise<ImageBytes | null> {
  const supabase = createServiceClient()
  const storagePath = filePathFromStorageAssetId(assetId)
  let filePath: string | null = storagePath && isOwnedStoragePath(userId, storagePath) ? storagePath : null
  if (!filePath) {
    if (!ownedPathFromAssetId(userId, assetId) || storagePath) return null
    const { data: asset } = await supabase
      .from('user_assets')
      .select('file_path, file_type, user_id, uploaded_by, is_public')
      .eq('id', assetId)
      .single()
    if (!asset?.file_path || !canReadAssetRow(userId, asset)) return null
    filePath = asset.file_path as string
  }
  const { data, error } = await supabase.storage.from('assets').download(filePath)
  if (error || !data) return null
  return asImageBytes(new Uint8Array(await data.arrayBuffer()))
}

export async function fetchImageBytes(
  src: string,
  ownerUserId?: string
): Promise<ImageBytes | null> {
  try {
    if (src.startsWith('placeholder:')) return null
    if (src.startsWith('data:')) {
      const [meta, b64] = src.split(',')
      const bytes = Uint8Array.from(Buffer.from(b64, 'base64'))
      return { bytes, kind: meta.includes('jpeg') || meta.includes('jpg') ? 'jpg' : 'png' }
    }
    const assetId = extractAssetImageId(src)
    if (assetId && ownerUserId) {
      return downloadOwnedAsset(ownerUserId, assetId)
    }
    // DNS-checked, no redirects: a public URL that 30x's (or resolves) to a
    // private/metadata address is refused.
    const res = await safeServerFetch(src)
    if (!res || !res.ok) return null
    return asImageBytes(new Uint8Array(await res.arrayBuffer()))
  } catch {
    return null
  }
}
