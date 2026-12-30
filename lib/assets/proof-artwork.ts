import { ArtworkReview, type ArtworkInput } from './artwork-bytes'
import type { PublicationIndex } from './preview-publication'
import { checkArtworkSet } from './artwork-index'
import { checkStore } from './artwork-store'
import type { ArtworkReference } from './artwork-reference'
import { resolveArtwork, type ArtworkAccess } from './private-artwork'

// A single PDF request owns this set. Do not share it across renders or
// return storage or authentication details in a proof error.
export class ProofArtwork {
  private readonly used = new Map<string, ArtworkReference>()

  constructor(
    readonly owner: string,
    private readonly open: () => Promise<ArtworkAccess>,
    readonly publications?: PublicationIndex,
  ) {}

  references() {
    return [...this.used.values()].map(ref => ({ ...ref }))
  }

  // Only used with a validated server manifest on a fresh request.
  async recheck(originals: ArtworkReference[]) {
    if (!originals.length || this.used.size) throw new ArtworkReview()
    for (const ref of originals) {
      if (this.used.has(ref.id)) throw new ArtworkReview()
      this.used.set(ref.id, { ...ref })
    }
    await this.verify()
  }

  private async load(ref: ArtworkReference): Promise<ArtworkInput> {
    try {
      const access = await this.open()
      if (access.owner !== this.owner) throw new ArtworkReview()
      return await resolveArtwork(access, ref)
    } catch {
      throw new ArtworkReview()
    }
  }

  async original(ref: ArtworkReference) {
    const previous = this.used.get(ref.id)
    if (previous && previous.sha256 !== ref.sha256) throw new ArtworkReview()
    const file = await this.load(ref)
    this.used.set(ref.id, { ...ref })
    return file
  }

  // An original can become inaccessible during rendering or a slow upload.
  // Check the complete set again before either step publishes its result.
  async verify() {
    for (const ref of this.used.values()) await this.load(ref)
    if (this.used.size < 2) return
    try {
      const access = await this.open()
      if (access.owner !== this.owner) throw new ArtworkReview()
      await checkStore(access.store)
      await access.current()
      await checkArtworkSet(access.db, this.owner, this.used)
      await access.current()
    } catch {
      throw new ArtworkReview()
    }
  }
}
