import type { PageJsonContent, PageSettings, PageTemplateRow } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

const TEMPLATE_COLUMNS =
  'id, owner_id, title, category, settings, content_json, created_at, updated_at'

/**
 * Strips private `ref` chips (converting them to plain label text) and any flashcard progress fields
 * so saved templates never leak private links or card state across pages or maps.
 */
export function sanitizeTemplateDoc(doc: PageJsonContent | null | undefined): PageJsonContent {
  if (!doc || typeof doc !== 'object') return { type: 'doc', content: [{ type: 'paragraph' }] }

  const cleanNode = (node: PageJsonContent): PageJsonContent | null => {
    if (node.type === 'ref') {
      const label = String(node.attrs?.label ?? '').trim()
      return label ? { type: 'text', text: label } : null
    }
    const next: PageJsonContent = { ...node }
    if (next.attrs) {
      const attrs = { ...next.attrs }
      delete attrs.uid
      delete attrs.cardId
      delete attrs.progress
      if (Object.keys(attrs).length) next.attrs = attrs
      else delete next.attrs
    }
    if (Array.isArray(node.content)) {
      const cleanedChildren: PageJsonContent[] = []
      for (const child of node.content) {
        const c = cleanNode(child)
        if (c) cleanedChildren.push(c)
      }
      next.content = cleanedChildren
    }
    return next
  }

  return cleanNode(doc) ?? { type: 'doc', content: [{ type: 'paragraph' }] }
}

export async function listMyTemplates(): Promise<PageTemplateRow[]> {
  const { data, error } = await supabase
    .from('page_templates')
    .select(TEMPLATE_COLUMNS)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as PageTemplateRow[]
}

export async function saveMyTemplate(input: {
  ownerId: string
  name: string
  description?: string
  settings: PageSettings
  contentJson: PageJsonContent | null
}): Promise<PageTemplateRow> {
  const cleanTitle = input.name.trim().slice(0, 120)
  if (!cleanTitle) throw new Error('Template name required')
  const cleanDesc = (input.description ?? '').trim().slice(0, 200)
  const nextSettings: PageSettings = cleanDesc
    ? { ...input.settings, templateDescription: cleanDesc }
    : { ...input.settings }
  const sanitized = sanitizeTemplateDoc(input.contentJson)
  const { data, error } = await supabase
    .from('page_templates')
    .insert({
      owner_id: input.ownerId,
      title: cleanTitle,
      category: 'custom',
      settings: nextSettings,
      content_json: sanitized,
    })
    .select(TEMPLATE_COLUMNS)
    .single()
  if (error) throw error
  return data as PageTemplateRow
}

export async function renameMyTemplate(id: string, name: string): Promise<void> {
  const clean = name.trim().slice(0, 120)
  if (!clean) return
  const { error } = await supabase.from('page_templates').update({ title: clean }).eq('id', id)
  if (error) throw error
}

export async function deleteMyTemplate(id: string): Promise<void> {
  const { error } = await supabase.from('page_templates').delete().eq('id', id)
  if (error) throw error
}
