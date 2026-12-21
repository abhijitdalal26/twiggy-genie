import { z } from 'zod'

/**
 * Gemini wants an OpenAPI-ish subset of JSON Schema. Zod v4 can emit JSON
 * Schema directly, so the tool schemas stay single-sourced; this function only
 * removes the keywords Gemini rejects and upper-cases the type names.
 */
export function toGeminiSchema(schema: z.ZodObject<any>): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: 'input' }) as Record<string, any>
  const clean = (node: any): any => {
    if (Array.isArray(node)) return node.map(clean)
    if (!node || typeof node !== 'object') return node
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(node)) {
      if (k === '$schema' || k === 'additionalProperties' || k === 'default' || k === 'title') continue
      if (k === 'type' && typeof v === 'string') {
        out.type = v.toUpperCase()
        continue
      }
      out[k] = clean(v)
    }
    return out
  }
  return clean(json)
}
