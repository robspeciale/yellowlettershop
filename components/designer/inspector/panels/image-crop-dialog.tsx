"use client"

import "react-image-crop/dist/ReactCrop.css"
import { useRef, useState } from "react"
import { checkedImage } from "@/components/designer/checked-image"
import { imageLimits } from "@/lib/assets/artwork-limits"
import ReactCrop, { type Crop } from "react-image-crop"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

export function ImageCropDialog({
  src,
  onCropped,
}: {
  src: string
  onCropped: (dataUrl: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [crop, setCrop] = useState<Crop>({ unit: "%", x: 10, y: 10, width: 80, height: 80 })
  const imgRef = useRef<HTMLImageElement | null>(null)

  const [error, setError] = useState(false)
  if (!checkedImage({ src })) return null

  const apply = () => {
    const image = imgRef.current
    if (!image || !image.complete || !image.width || !image.height ||
        !image.naturalWidth || !image.naturalHeight || image.naturalWidth > imageLimits.edge ||
        image.naturalHeight > imageLimits.edge || image.naturalWidth * image.naturalHeight > imageLimits.pixels) {
      return setError(true)
    }
    const scaleX = image.naturalWidth / image.width
    const scaleY = image.naturalHeight / image.height
    const pxX = (crop.unit === "%" ? (crop.x / 100) * image.width : crop.x) * scaleX
    const pxY = (crop.unit === "%" ? (crop.y / 100) * image.height : crop.y) * scaleY
    const pxW = (crop.unit === "%" ? (crop.width / 100) * image.width : crop.width) * scaleX
    const pxH = (crop.unit === "%" ? (crop.height / 100) * image.height : crop.height) * scaleY
    if (![pxX, pxY, pxW, pxH].every(Number.isFinite) || pxW <= 0 || pxH <= 0 ||
        pxX < 0 || pxY < 0 || pxX + pxW > image.naturalWidth + 1e-7 ||
        pxY + pxH > image.naturalHeight + 1e-7) return setError(true)
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(pxW))
    canvas.height = Math.max(1, Math.round(pxH))
    const ctx = canvas.getContext("2d")
    if (!ctx) return setError(true)
    let result: string | undefined
    try {
      ctx.drawImage(image, pxX, pxY, pxW, pxH, 0, 0, canvas.width, canvas.height)
      result = checkedImage({ src: canvas.toDataURL("image/png") })
    } catch { return setError(true) }
    if (!result) return setError(true)
    setError(false)
    onCropped(result)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full bg-transparent">
          Crop image
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Crop image</DialogTitle>
          <DialogDescription>Select the part of this image to keep in your design.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-auto">
          <ReactCrop crop={crop} onChange={(_, percentCrop) => setCrop(percentCrop)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={imgRef} src={src} alt="" crossOrigin="anonymous" className="max-w-full" />
          </ReactCrop>
        </div>
        {error && <p role="alert">The crop could not be saved. Check the image and select a smaller area.</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={apply}>
            Apply crop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
