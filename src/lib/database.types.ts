// Hand-written to match supabase/migrations. Replace with `supabase gen types typescript`
// once the CLI is linked; keep the shapes identical.

export type ChapterColor =
  'yellow' | 'coral' | 'sky' | 'mint' | 'lavender' | 'pink' | 'orange' | 'lime'

export type ProfileRow = {
  id: string
  username: string
  name: string
  avatar_url: string | null
  role: 'student' | 'admin'
  status: 'active' | 'suspended' | 'banned'
  two_factor_enabled: boolean
  ui_language: 'en' | 'ar' | 'de'
  theme: 'light' | 'dark' | 'system'
  created_at: string
  updated_at: string
}

/** Flashcards: new cards and reviews per day (Settings › Study). Read on their own, so the
 *  profile query does not depend on the Phase 4 migration. */
export type StudyLimits = { daily_new_limit: number; daily_review_limit: number }

export type SubjectRow = {
  id: string
  owner_id: string
  name: string
  color: ChapterColor
  sort_order: number
  created_at: string
  updated_at: string
}

/** link_token is intentionally absent: it is not readable through the API. */
export type MapRow = {
  id: string
  owner_id: string
  subject_id: string | null
  type: 'book' | 'notes' | 'blank'
  title: string
  cover_color: ChapterColor
  languages: string[]
  link_access: 'off' | 'view' | 'edit'
  link_expires_at: string | null
  created_at: string
  updated_at: string
}

export type MapMemberRow = {
  map_id: string
  user_id: string
  role: 'editor' | 'viewer'
  invited_by: string | null
  added_at: string
}

export type NodeLevel = 'book' | 'chapter' | 'section' | 'block'
export type NodeType =
  | 'definition'
  | 'concept'
  | 'process_step'
  | 'event'
  | 'person'
  | 'formula'
  | 'example'
  | 'comparison'
  | 'key_fact'
  | 'warning'
  | 'vocabulary'
export type Importance = 'core' | 'supporting' | 'extra'
export type BranchView = 'tree' | 'process' | 'timeline' | 'comparison' | 'cause_effect'
export type RelationType =
  | 'causes'
  | 'leads_to'
  | 'part_of'
  | 'example_of'
  | 'contrasts_with'
  | 'prerequisite'
  | 'analogy'
  | 'derived_from'
  | 'related'

/** Detail blocks (stored as JSON in nodes.details). Validated with Zod in src/features/workspace/model. */
export type DetailBlock =
  | { kind: 'text'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'example'; text: string; translation?: string }
  | {
      kind: 'vocab'
      term: string
      meaning: string
      article?: string
      plural?: string
      lang?: string
    }
  | {
      kind: 'formula'
      latex: string
      variables?: string
      legend?: Array<{ symbol: string; meaning: string }>
    }
  | { kind: 'question'; front: string; back: string }
  | { kind: 'cloze'; text: string }

export type NodeRow = {
  id: string
  map_id: string
  parent_id: string | null
  sort_order: number
  level: NodeLevel
  title: string
  summary: string
  type: NodeType | null
  icon: string | null
  color: ChapterColor | null
  importance: Importance
  details: DetailBlock[]
  lang: string | null
  dir: 'ltr' | 'rtl'
  branch_view: BranchView
  position: { x: number; y: number } | null
  size: { w: number; h: number } | null
  collapsed: boolean
  source: { paragraphs: number[]; page?: number }
  ai_added: boolean
  ai_added_reason: string | null
  origin: 'user' | 'ai'
  created_by: string | null
  created_at: string
  updated_at: string
}

export type RelationRow = {
  id: string
  map_id: string
  from_node: string
  to_node: string
  type: RelationType
  label: string
  direction: 'forward' | 'backward' | 'both'
  /** dismissed: an AI suggestion the student turned down (kept so it is never suggested again). */
  status: 'suggested' | 'accepted' | 'dismissed'
  /** AI suggestions only. */
  confidence: 'high' | 'medium' | null
  origin: 'user' | 'ai'
  created_by: string | null
  created_at: string
  updated_at: string
}

export type SourceParagraph = { n: number; text: string; page?: number }

export type SourceRow = {
  id: string
  map_id: string
  chapter_node_id: string | null
  kind: 'pdf' | 'images' | 'text'
  storage_path: string | null
  pages: number | null
  paragraphs: SourceParagraph[]
  /** Book uploads: the original stays on the device; these find it again for page previews. */
  file_name: string | null
  file_size: number | null
  file_hash: string | null
  created_by: string | null
  created_at: string
}

export type AiProvider = 'gemini' | 'anthropic' | 'openai_compatible'

export type CardType = 'basic' | 'reversed' | 'vocab' | 'cloze'

export type CardRow = {
  id: string
  map_id: string
  node_id: string | null
  page_id: string | null
  anchor: string | null
  type: CardType
  front: string
  back: string
  languages: string[]
  /** auto: from a block's type · ai: the AI's card ideas · manual: written by hand */
  origin: 'auto' | 'ai' | 'manual'
  /** Made cards: the rule that made it ('type', 'q:<n>', 'pg:<uid>:<kind>'), so syncing never adds it twice. */
  source_key: string | null
  /** A made card the student removed (hidden, so syncing never makes it again). */
  suspended: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

/** FSRS state of one card for one student (0 new, 1 learning, 2 review, 3 relearning). */
export type CardProgressRow = {
  card_id: string
  user_id: string
  map_id: string
  due: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: 0 | 1 | 2 | 3
  last_review: string | null
  updated_at: string
}

export type ReviewLogRow = {
  id: string
  card_id: string
  user_id: string
  map_id: string
  rating: 1 | 2 | 3 | 4
  state: 0 | 1 | 2 | 3
  elapsed_days: number
  scheduled_days: number
  duration_ms: number | null
  reviewed_at: string
}

export type MapRole = 'owner' | 'editor' | 'viewer'
export type LinkAccess = 'off' | 'view' | 'edit'

/** share_settings() / share_link_set() / share_link_reset() (owner only). */
export type ShareSettingsRow = {
  link_access: LinkAccess
  link_token: string | null
  link_expires_at: string | null
}

/** map_people(): owner, members and (for the owner) pending invites. */
export type MapPersonRow = {
  kind: 'owner' | 'member' | 'invite'
  user_id: string
  username: string
  name: string
  avatar_url: string | null
  role: MapRole
  invite_id: string | null
  since: string
}

/** my_invites(): invites waiting for the caller's answer. */
export type MyInviteRow = {
  invite_id: string
  map_id: string
  map_title: string
  map_type: MapRow['type']
  cover_color: ChapterColor
  role: 'editor' | 'viewer'
  inviter_username: string | null
  inviter_name: string | null
  created_at: string
}

export type PageKind = 'page' | 'folder' | 'sketch'

export type PageOutlineItem = {
  uid: string
  level: 1 | 2 | 3 | 4
  text: string
}

export type PagePaper = 'blank' | 'ruled' | 'margin' | 'grid' | 'dot' | 'cornell'
export type PagePalette =
  | 'mint-teal'
  | 'cherry'
  | 'golden'
  | 'lavender'
  | 'rose'
  | 'navy-ink'
  | 'graphite'
export type PageFontPair = 'pencil' | 'pen' | 'script' | 'clean'
export type PageRings = 'none' | 'binder' | 'spiral'
export type PageTextSize = 'small' | 'normal' | 'large' | 'xlarge' | 'huge'
export type PageWidth = 'a4' | 'wide' | 'fluid' | 'full'
export type PageDensity = 'compact' | 'normal' | 'relaxed'
export type PageTitleStyle = 'brush' | 'ribbon' | 'tape' | 'outline' | 'plain'
export type PageBulletStyle = 'dot' | 'dash' | 'arrow' | 'star' | 'heart' | 'check'
export type PageBorder = 'none' | 'line' | 'double' | 'dashed' | 'corners'

export type PageArrowFlip = 'auto' | 'off'

export type NotebookLookSettings = {
  paper?: PagePaper
  palette?: PagePalette
  fontPair?: PageFontPair
  rings?: PageRings
  width?: PageWidth
  density?: PageDensity
  titleStyle?: PageTitleStyle
  bulletStyle?: PageBulletStyle
  border?: PageBorder
  sketchy?: boolean
  smartSymbols?: boolean
  arrowFlip?: PageArrowFlip
  textSize?: PageTextSize
}

/** `paged`/`infinite`: sketch pages. `sheets`/`continuous`/`board`: writing pages. */
export type PageCanvasMode = 'paged' | 'infinite' | 'sheets' | 'continuous' | 'board'

export type PageSettings = NotebookLookSettings & {
  canvas?: PageCanvasMode
  cover?: string
  font?: string
  lang?: 'en' | 'ar' | 'de'
  moveDoneToBottom?: boolean
  /** Legacy line step override (px) preserved for existing pages until density is changed. */
  lineStep?: number
  /** Map-wide default look stored on the earliest page so no Postgres migration is needed. */
  mapDefaultLook?: NotebookLookSettings
  /** Optional per-page equation size scaling (`small` | `normal` | `large`). */
  mathSize?: 'small' | 'normal' | 'large'
  [key: string]: unknown
}

export type PageRefKind = 'page' | 'heading' | 'node' | 'equation'

export type PageRefRow = {
  map_id: string
  page_id: string
  target_kind: PageRefKind
  target_id: string
  target_uid: string
}

export type PageBacklinkRow = {
  page_id: string
  page_title: string
  page_icon: string | null
  snippet: string
}

export type PageJsonContent = {
  type?: string
  attrs?: Record<string, unknown>
  content?: PageJsonContent[]
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>
  text?: string
}

/** `pages.board_json`: board items (with each card's text) and the annotations between them. */
export type PageBoardJson = {
  v: 1
  items: unknown[]
  ann?: unknown[]
  /** Labels and covers of the page's images, by image id. */
  imgx?: Record<string, unknown>
  /** Free ink on the board, and the strokes of its drawing items by drawing id. */
  strokes?: unknown[]
  drawings?: Record<string, unknown[]>
}

export type PageRow = {
  id: string
  map_id: string
  parent_id: string | null
  sort_order: number
  kind: PageKind
  title: string
  icon: string | null
  settings: PageSettings
  outline: PageOutlineItem[]
  body_text: string
  content_json: PageJsonContent | null
  /** Missing until its migration is applied. */
  board_json?: PageBoardJson | null
  word_count: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  deleted_at?: string | null
}

/** `lessons` view: a written page under its subject, through the map it belongs to. */
export type LessonRow = Pick<
  PageRow,
  | 'id'
  | 'map_id'
  | 'parent_id'
  | 'kind'
  | 'title'
  | 'icon'
  | 'word_count'
  | 'sort_order'
  | 'created_at'
  | 'updated_at'
> & { map_title: string; subject_id: string | null; subject_name: string | null }

/** media_overview(): the pictures of one map and how much room is left. */
export interface MediaOverview {
  user_used: number
  user_quota: number
  map_used: number
  map_quota: number
  images: Array<{
    id: string
    bytes: number
    width: number
    height: number
    mime: string
    created_at: string
    pages: Array<{ id: string; title: string; trashed: boolean }>
  }>
}

/** link_open(): a map seen through its share link (read only). */
export type LinkView = {
  map: Pick<
    MapRow,
    'id' | 'title' | 'type' | 'cover_color' | 'languages' | 'updated_at' | 'created_at'
  >
  access: 'view' | 'edit'
  owner: { username: string; name: string } | null
  role: MapRole | null
  nodes: NodeRow[]
  relations: RelationRow[]
  sources: SourceRow[]
  pages?: PageRow[]
}

export type ReportReason = 'spam' | 'inappropriate' | 'copyright' | 'harmful' | 'other'

/** One search_all() result (Phase 4.5 + Pages). source: title is the paragraph number, node_id its chapter. */
export type SearchResultRow = {
  kind: 'map' | 'node' | 'card' | 'source' | 'page'
  map_id: string
  map_title: string
  map_type: MapRow['type']
  node_id: string | null
  card_id: string | null
  page_id: string | null
  title: string
  snippet: string
  rank: number
}

export type PageNodeLinkRow = {
  map_id: string
  page_id: string
  page_uid: string
  node_id: string
  created_at: string
}

export type PageTemplateRow = {
  id: string
  owner_id: string
  title: string
  category: string
  settings: PageSettings
  content_json: PageJsonContent
  created_at: string
  updated_at: string
}

export type DeckStatsRow = {
  map_id: string
  total: number
  new_cards: number
  due: number
  learning: number
  mastered: number
}

/** Library card numbers (Postgres function map_stats, read under RLS). */
export type MapStatsRow = {
  map_id: string
  blocks: number
  chapters: number
  chapters_built: number
  chapter_colors: ChapterColor[]
}

export type AiJobRow = {
  id: string
  map_id: string
  chapter_node_id: string | null
  node_id: string | null
  pass: 'outline' | 'details' | 'links' | 'merge' | 'tool'
  provider: AiProvider
  model: string
  prompt_version: string
  status: 'queued' | 'running' | 'done' | 'failed'
  tokens_in: number | null
  tokens_out: number | null
  duration_ms: number | null
  error: string | null
  created_by: string
  created_at: string
  updated_at: string
}

/** A sign-in attempt (Phase 7); people read their own. */
export type LoginEventRow = {
  id: number
  user_id: string | null
  at: string
  success: boolean
  method: 'password' | 'google' | 'mfa' | 'magic_link'
  device: string
  country: string | null
  ip_hash: string | null
}

/** Limits (`limits.*`, numbers) and feature switches (`features.*`, booleans). */
export type AppSettingRow = {
  key: string
  value: number | boolean
  updated_by: string | null
  updated_at: string
}

type Table<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        ProfileRow & StudyLimits,
        never,
        Partial<
          Pick<ProfileRow, 'username' | 'name' | 'avatar_url' | 'ui_language' | 'theme'> &
            StudyLimits
        >
      >
      subjects: Table<
        SubjectRow,
        Pick<SubjectRow, 'name'> & Partial<Pick<SubjectRow, 'id' | 'color' | 'sort_order'>>,
        Partial<Pick<SubjectRow, 'name' | 'color' | 'sort_order'>>
      >
      maps: Table<
        MapRow,
        Pick<MapRow, 'type' | 'title'> &
          Partial<Pick<MapRow, 'id' | 'subject_id' | 'cover_color' | 'languages'>>,
        Partial<Pick<MapRow, 'subject_id' | 'type' | 'title' | 'cover_color' | 'languages'>>
      >
      nodes: Table<
        NodeRow,
        Pick<NodeRow, 'map_id' | 'level' | 'title'> &
          Partial<
            Omit<NodeRow, 'map_id' | 'level' | 'title' | 'created_by' | 'created_at' | 'updated_at'>
          >,
        Partial<Omit<NodeRow, 'id' | 'map_id' | 'created_by' | 'created_at' | 'updated_at'>>
      >
      pages: Table<
        PageRow,
        Pick<PageRow, 'map_id'> &
          Partial<
            Omit<PageRow, 'map_id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>
          >,
        Partial<
          Omit<PageRow, 'id' | 'map_id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>
        >
      >
      relations: Table<
        RelationRow,
        Pick<RelationRow, 'map_id' | 'from_node' | 'to_node'> &
          Partial<
            Omit<
              RelationRow,
              'map_id' | 'from_node' | 'to_node' | 'created_by' | 'created_at' | 'updated_at'
            >
          >,
        Partial<
          Pick<
            RelationRow,
            'type' | 'label' | 'direction' | 'status' | 'confidence' | 'from_node' | 'to_node'
          >
        >
      >
      sources: Table<
        SourceRow,
        Pick<SourceRow, 'map_id' | 'paragraphs'> &
          Partial<
            Pick<
              SourceRow,
              | 'id'
              | 'chapter_node_id'
              | 'kind'
              | 'storage_path'
              | 'pages'
              | 'file_name'
              | 'file_size'
              | 'file_hash'
            >
          >,
        never
      >
      ai_jobs: Table<
        AiJobRow,
        Pick<AiJobRow, 'map_id' | 'pass' | 'provider' | 'model' | 'prompt_version'> &
          Partial<Pick<AiJobRow, 'id' | 'chapter_node_id' | 'node_id' | 'status'>>,
        Partial<Pick<AiJobRow, 'status' | 'tokens_in' | 'tokens_out' | 'duration_ms' | 'error'>>
      >
      cards: Table<
        CardRow,
        Pick<CardRow, 'map_id' | 'front'> &
          Partial<
            Pick<
              CardRow,
              | 'id'
              | 'node_id'
              | 'page_id'
              | 'anchor'
              | 'type'
              | 'back'
              | 'languages'
              | 'origin'
              | 'source_key'
              | 'suspended'
            >
          >,
        Partial<
          Pick<
            CardRow,
            | 'type'
            | 'front'
            | 'back'
            | 'languages'
            | 'node_id'
            | 'page_id'
            | 'anchor'
            | 'source_key'
            | 'suspended'
          >
        >
      >
      card_progress: Table<
        CardProgressRow,
        Omit<CardProgressRow, 'updated_at' | 'user_id'> & Partial<Pick<CardProgressRow, 'user_id'>>,
        Partial<Omit<CardProgressRow, 'card_id' | 'user_id' | 'map_id' | 'updated_at'>>
      >
      review_logs: Table<
        ReviewLogRow,
        Omit<ReviewLogRow, 'id' | 'user_id' | 'reviewed_at'> &
          Partial<Pick<ReviewLogRow, 'id' | 'user_id' | 'reviewed_at'>>,
        never
      >
      map_members: Table<
        MapMemberRow,
        Pick<MapMemberRow, 'map_id' | 'user_id' | 'role'>,
        Partial<Pick<MapMemberRow, 'role'>>
      >
      page_refs: Table<PageRefRow, PageRefRow, Partial<PageRefRow>>
      page_node_links: Table<
        PageNodeLinkRow,
        Pick<PageNodeLinkRow, 'map_id' | 'page_id' | 'node_id'> &
          Partial<Pick<PageNodeLinkRow, 'page_uid'>>,
        Partial<Pick<PageNodeLinkRow, 'page_uid' | 'node_id'>>
      >
      page_templates: Table<
        PageTemplateRow,
        Pick<PageTemplateRow, 'title' | 'settings' | 'content_json'> &
          Partial<Pick<PageTemplateRow, 'id' | 'owner_id' | 'category'>>,
        Partial<Pick<PageTemplateRow, 'title' | 'category' | 'settings' | 'content_json'>>
      >
      // Read only from the app (Phase 7): written by Edge Functions and admin functions.
      login_events: Table<LoginEventRow, never, never>
      app_settings: Table<AppSettingRow, never, never>
    }
    Views: { lessons: { Row: LessonRow; Relationships: [] } }
    Functions: {
      username_available: { Args: { candidate: string }; Returns: boolean }
      map_role: { Args: { target_map: string }; Returns: 'owner' | 'editor' | 'viewer' | null }
      is_admin: { Args: never; Returns: boolean }
      is_active_user: { Args: never; Returns: boolean }
      map_stats: { Args: { map_ids: string[] }; Returns: MapStatsRow[] }
      deck_stats: { Args: { map_ids?: string[] | null }; Returns: DeckStatsRow[] }
      study_activity: {
        Args: { days?: number; tz?: string }
        Returns: Array<{ day: string; reviews: number }>
      }
      search_all: { Args: { q: string; max_results?: number }; Returns: SearchResultRow[] }
      share_settings: { Args: { p_map: string }; Returns: ShareSettingsRow[] }
      share_link_set: {
        Args: { p_map: string; p_access: LinkAccess; p_expires_at?: string | null }
        Returns: ShareSettingsRow[]
      }
      share_link_reset: { Args: { p_map: string }; Returns: ShareSettingsRow[] }
      invite_member: {
        Args: { p_map: string; p_who: string; p_role: 'editor' | 'viewer' }
        Returns: Array<{ invite_id: string; invitee_id: string; username: string; name: string }>
      }
      invite_cancel: { Args: { p_invite: string }; Returns: undefined }
      invite_respond: { Args: { p_invite: string; p_accept: boolean }; Returns: string }
      member_set_role: {
        Args: { p_map: string; p_user: string; p_role: 'editor' | 'viewer' }
        Returns: undefined
      }
      member_remove: { Args: { p_map: string; p_user: string }; Returns: undefined }
      map_people: { Args: { p_map: string }; Returns: MapPersonRow[] }
      my_invites: { Args: never; Returns: MyInviteRow[] }
      link_open: { Args: { p_token: string }; Returns: LinkView }
      link_join: { Args: { p_token: string }; Returns: string }
      copy_map: { Args: { p_map?: string | null; p_token?: string | null }; Returns: string }
      report_map: {
        Args: {
          p_reason: ReportReason
          p_details?: string
          p_map?: string | null
          p_token?: string | null
        }
        Returns: string
      }
      two_factor_sync: { Args: never; Returns: boolean }
      report_client_error: {
        Args: {
          p_kind: 'error' | 'rejection' | 'render'
          p_message: string
          p_stack: string
          p_route: string
          p_version: string
          p_browser: string
        }
        Returns: undefined
      }
      doc_load: {
        Args: { p_map: string; p_keys: string[] }
        Returns: Array<{ doc_key: string; state: string | null; updates: string[]; upto: number }>
      }
      doc_push: { Args: { p_map: string; p_key: string; p_update: string }; Returns: number }
      doc_compact: {
        Args: { p_map: string; p_key: string; p_state: string; p_upto: number }
        Returns: boolean
      }
      page_backlinks: {
        Args: { p_map: string; p_kind: PageRefKind; p_id: string; p_uid?: string }
        Returns: PageBacklinkRow[]
      }
      media_reserve: {
        Args: {
          p_map: string
          p_page: string
          p_bytes: number
          p_width: number
          p_height: number
          p_sha256: string
          p_mime: string
        }
        Returns: { id: string; path: string; reused: boolean }
      }
      media_release: { Args: { p_id: string }; Returns: undefined }
      media_delete: { Args: { p_id: string }; Returns: string }
      media_overview: { Args: { p_map: string }; Returns: MediaOverview }
      purge_expired_deleted_pages: {
        Args: { p_map: string }
        Returns: number
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
