import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/utils/supabase/server"
import { isPlainAssetPath } from "@/lib/assets/asset-path"
import { filePathFromStorageAssetId } from "@/lib/assets/storage-fallback"

const notFound = () => NextResponse.json({ error: "Image not found" }, { status: 404 })

/**
 * Redirects to a fresh signed URL for an image.
 *
 * Every read uses the caller's own session, never the service role, so the
 * `user_assets` and storage policies decide who can open the file.
 */
export async function GET(_: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "User not authenticated" }, { status: 401 })

  let filePath = filePathFromStorageAssetId(assetId)
  if (filePath === null) {
    if (!z.string().uuid().safeParse(assetId).success) return notFound()
    const { data: asset } = await supabase
      .from("user_assets")
      .select("file_path, file_type")
      .eq("id", assetId)
      .maybeSingle()
    if (asset?.file_type !== "image") return notFound()
    filePath = asset.file_path
  }
  if (!filePath || !isPlainAssetPath(filePath)) return notFound()

  const { data, error } = await supabase.storage.from("assets").createSignedUrl(filePath, 3600)
  if (error || !data?.signedUrl) return notFound()
  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, no-store" },
  })
}
