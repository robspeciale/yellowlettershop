import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isDeepStrictEqual } from 'node:util'
import { isMailFormatId } from '@/components/designer/mail-spec'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'

const SaveDesignSchema = z.object({
  designState: z.object({
    designId: z.string().uuid().optional(),
    templateId: z.string().trim().min(1),
    templateName: z.string().trim().min(1),
    orientation: z.enum(['portrait', 'landscape']),
    formatId: z.string().refine(isMailFormatId).optional(),
    pages: z.object({
      front: z.array(z.object({}).passthrough()),
      back: z.array(z.object({}).passthrough()),
    }).strict(),
    elements: z.never().optional(),
    backgrounds: z
      .record(
        z.enum(['front', 'back']),
        z
          .object({
            color: z.string().optional(),
            image: z
              .object({
                assetId: z.string().optional(),
                src: z.string(),
                sourceUrl: z.string().optional(),
                fit: z.enum(['cover', 'contain']),
                opacity: z.number().optional(),
              })
              .optional(),
          })
          .strict(),
      )
      .optional(),
    updatedAt: z.string().datetime({ offset: true })
  }).passthrough(),
  // The revision-checked drafts route is the only place to link artwork.
  orderId: z.never().optional(),
  designId: z.string().uuid().optional(),
  creationId: z.string().uuid().optional(),
  previousUpdate: z.string().datetime({ offset: true }).optional(),
  templateId: z.string().optional(),
  formatId: z.string().refine(isMailFormatId).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  name: z.string().trim().min(1).optional(),
  description: z.string().optional()
}).strict()

const headers = { 'Cache-Control': 'private, no-store' }
const fields = 'id,user_id,name,description,design_data,created_at,updated_at'
type SaveInput = z.infer<typeof SaveDesignSchema>
type Stored = { id: string; user_id: string; name: string; description?: string; design_data: SaveInput['designState']; created_at: string; updated_at: string }

function failure(status: number) {
  const error = status === 400 ? 'Check the artwork, size and orientation.' :
    status === 409 ? 'This design has changed. Reopen the saved design or save a separate copy.' :
      'We could not confirm the saved design.'
  return NextResponse.json({ error }, { status, headers })
}

function receipt(row: Stored, input: SaveInput, id: string, owner: string) {
  const artwork = row.design_data
  if (!artwork || row.id !== id || row.user_id !== owner || !artwork.updatedAt ||
      !Number.isFinite(Date.parse(artwork.updatedAt)) || !Number.isFinite(Date.parse(row.updated_at))) return failure(500)
  // A retry may have a new browser timestamp. It can recover only identical
  // artwork on this owner's exact row. Never overwrite a competing revision.
  if ((input.name !== undefined && row.name !== input.name) ||
      (input.description !== undefined && row.description !== input.description) ||
      !isDeepStrictEqual(artwork, { ...input.designState, updatedAt: artwork.updatedAt })) return failure(409)
  return NextResponse.json({
    designId: id,
    revision: artwork.updatedAt,
    variablesUsed: extractVariablesFromDesign(artwork),
    savedAt: row.created_at,
    updatedAt: row.updated_at,
    message: 'Design saved successfully',
  }, { headers })
}

async function save(req: NextRequest, owner: string, update: boolean) {
  try {
    const parsed = SaveDesignSchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return failure(400)
    const input = parsed.data
    const art = input.designState
    if ((input.templateId !== undefined && input.templateId !== art.templateId) ||
        (input.formatId !== undefined && input.formatId !== art.formatId) ||
        (input.orientation !== undefined && input.orientation !== art.orientation)) return failure(400)
    if (update ? !input.designId || input.creationId || !input.previousUpdate :
      input.designId || input.previousUpdate || art.designId) return failure(400)
    const id = input.designId ?? input.creationId ?? crypto.randomUUID()
    if (art.designId !== undefined && art.designId !== id) return failure(400)
    const db = createClient()
    const table = () => db.from('saved_designs')
    const now = new Date().toISOString()
    if (update) {
      if (Date.parse(art.updatedAt) <= Date.parse(input.previousUpdate ?? '')) return failure(400)
      // Compare the exact saved JSON revision copied into the order draft.
      const { data, error } = await table().update({
        design_data: art, name: input.name, description: input.description, updated_at: now,
      }).eq('id', id).eq('user_id', owner).eq('design_data->>updatedAt', input.previousUpdate)
        .select(fields).maybeSingle()
      if (error) return failure(500)
      if (data) return receipt(data, input, id, owner)
    } else {
      const { data, error } = await table().insert({
        id, user_id: owner, name: input.name || art.templateName,
        description: input.description ?? null, design_data: art, is_template: false,
        created_at: now, updated_at: now,
      }).select(fields).single()
      if (!error && data) return receipt(data, input, id, owner)
      if (!input.creationId || error?.code !== '23505') return failure(500)
    }

    const { data, error } = await table().select(fields).eq('id', id).eq('user_id', owner).maybeSingle()
    if (error) return failure(500)
    if (!data) return failure(409)
    return receipt(data, input, id, owner)
  } catch {
    return failure(500)
  }
}

export const POST = withAuth(async (req: NextRequest, { userId }) => save(req, userId, false))
export const PUT = withAuth(async (req: NextRequest, { userId }) => save(req, userId, true))

// Extract variable placeholders from design state
function extractVariablesFromDesign(designState: z.infer<typeof SaveDesignSchema>['designState']): string[] {
  const variables = new Set<string>()
  
  // Convert design state to JSON string to search for variable patterns
  const designJson = JSON.stringify(designState)
  
  // Pattern to match {{variable_name}} placeholders
  const variablePattern = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g
  
  let match
  while ((match = variablePattern.exec(designJson)) !== null) {
    variables.add(match[1])
  }
  
  return Array.from(variables).sort()
}
