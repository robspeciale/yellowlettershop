"use client"

import { useEffect, useMemo, useState } from "react"
import { checkedImage } from "@/components/designer/checked-image"
import { useEditorArtwork } from "@/components/designer/artwork-display"
import type { DesignElement } from "@/types/designer"

type Size = { w: number; h: number }
type Readings = Record<string, Size>
type Probe = { id: string; src: string }

export function useImageNaturalSizes(elements: DesignElement[]) {
  const { original } = useEditorArtwork()
  const [measured, setMeasured] = useState<{ sources: Probe[]; sizes: Readings }>()
  // Retain references to the current images only. Serializing a full artwork
  // file for every visible placement would copy the bytes on each render.
  const sources = useMemo(() => elements.flatMap(el => {
    if (el.type !== "image") return []
    const src = checkedImage(el)
    return src ? [{ id: el.id, src }] : []
  }), [elements])

  useEffect(() => {
    let cancelled = false
    setMeasured(undefined)
    const probes = sources.map(({ id, src }) => {
      const img = new Image()
      img.onload = () => {
        if (cancelled) return
        const size = { w: img.naturalWidth, h: img.naturalHeight }
        setMeasured(prev => ({ sources, sizes: { ...prev?.sizes, [id]: size } }))
      }
      img.src = src
      return img
    })
    return () => {
      cancelled = true
      for (const img of probes) img.onload = null
    }
  }, [sources])

  const sizes = measured?.sources === sources ? measured.sizes : {}
  const originals: [string, Size][] = []
  for (const el of elements) {
    if (el.type !== "image") continue
    const size = original(el)
    if (size) originals.push([el.id, { w: size.w, h: size.h }])
  }
  return originals.length ? { ...sizes, ...Object.fromEntries(originals) } : sizes
}
