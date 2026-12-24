import {
  ArrowLeft,
  Coffee,
  Compass,
  FileText,
  Folder,
  Layers,
  Lightbulb,
  Network,
  Pause,
  Play,
  Quote,
  Search,
  SkipForward,
  Sparkles,
  Square,
  Timer,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Button, IconButton, Spinner, toast } from '@/components/ui'
import { SubjectDot } from '@/features/library/mapBits'
import { Highlight } from '@/features/search/highlight'
import { dueToday, useOverview } from '@/features/study/overviewStore'
import { cn } from '@/lib/cn'
import type { SearchResultRow } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import type { Phase } from '../art/phases'
import { deckToQuiz, deckToStudy } from '../help/decks'
import {
  clock,
  doneOf,
  leftOf,
  pauseFocus,
  resumeFocus,
  startFocus,
  type Focus,
} from '../help/focus'
import { neglected, type StudyGroup } from '../help/neglect'
import { findNames, findSaid } from '../help/search'
import { nextPhase } from '../help/xp'
import { loadBodies } from './buddyData'
import { useBuddy, type Screen } from './buddyStore'
import { useLevel } from './levelStore'
import { compareNow } from './subjects'
import { useNow } from './useNow'

/** What Nota is saying. */
export type Say =
  | { kind: 'menu' | 'compare' | 'focusDone' | 'breakDone' }
  | { kind: 'neglected'; group: StudyGroup; nudge: true }
  | { kind: 'due'; count: number; nudge: true }
  | { kind: 'grew'; phase: Phase }

const DAY = 86_400_000
const TIPS = [1, 2, 3, 4, 5, 6, 7, 8] as const

interface Props {
  say: Say
  setSay: (say: Say | null) => void
  close: () => void
  /** Opened with the keyboard: the focus goes into the bubble. */
  focusFirst: boolean
  userId: string
  phase: Phase
  screen: Screen
  openMap: string | null
}

export function Bubble({ ref, ...p }: Props & { ref: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation()
  const { say, focusFirst } = p
  useEffect(() => {
    if (focusFirst)
      ref.current
        ?.querySelector<HTMLElement>('input, a[href], button:not([data-close])')
        ?.focus({ preventScroll: true })
  }, [focusFirst, say.kind, ref])
  const small = say.kind !== 'menu' && say.kind !== 'compare'
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t('buddy.title')}
      className={cn(
        'group/bubble fixed top-0 left-0 z-40 print:hidden',
        small ? 'w-72 max-w-[calc(100vw-1rem)]' : 'w-[21rem] max-w-[calc(100vw-1rem)]',
      )}
    >
      <div className="relative animate-pop">
        <div className="flex max-h-[min(30rem,var(--room,30rem))] flex-col overflow-hidden rounded-neo-lg border-2 border-line bg-surface text-ink neo-shadow">
          {say.kind === 'menu' ? (
            <Menu {...p} />
          ) : say.kind === 'compare' ? (
            <Compare {...p} />
          ) : (
            <Message {...p} />
          )}
        </div>
        {/* The tail points at Nota; the bubble may sit above it or beside it. */}
        <span
          aria-hidden
          className={cn(
            'absolute hidden size-4 rotate-45 border-line bg-surface',
            'group-data-[side=above]/bubble:-bottom-2 group-data-[side=above]/bubble:left-[calc(var(--tail)-8px)] group-data-[side=above]/bubble:block group-data-[side=above]/bubble:border-r-2 group-data-[side=above]/bubble:border-b-2',
            'group-data-[side=left]/bubble:top-[calc(var(--tail)-8px)] group-data-[side=left]/bubble:-right-2 group-data-[side=left]/bubble:block group-data-[side=left]/bubble:border-t-2 group-data-[side=left]/bubble:border-r-2',
            'group-data-[side=right]/bubble:top-[calc(var(--tail)-8px)] group-data-[side=right]/bubble:-left-2 group-data-[side=right]/bubble:block group-data-[side=right]/bubble:border-b-2 group-data-[side=right]/bubble:border-l-2',
          )}
        />
      </div>
    </div>
  )
}

// The menu -------------------------------------------------------------------------------------

function Menu(p: Props) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { close, setSay, userId, openMap, screen, phase } = p
  const overview = useOverview((s) => s.data)
  const focus = useBuddy((s) => s.focus)
  const [query, setQuery] = useState('')
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)] ?? 1)
  useEffect(() => {
    void useOverview.getState().load(userId, 30_000)
  }, [userId])

  const due = overview?.studyReady ? dueToday(overview) : null
  const study = overview && due ? deckToStudy(overview, openMap) : null
  const quiz = overview && due ? deckToQuiz(overview, openMap) : null
  const go = (href: string) => {
    close()
    void navigate(href)
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b-2 border-line-soft p-2">
        <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-neo border-2 border-line bg-paper px-2.5 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-brand pointer-coarse:min-h-11">
          <Search size={16} aria-hidden className="shrink-0 text-ink-muted" />
          <input
            type="search"
            value={query}
            dir="auto"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={toResults}
            placeholder={t('buddy.search')}
            aria-label={t('buddy.search')}
            enterKeyHint="search"
            // 16 px keeps phones from zooming in.
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-muted sm:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
        <IconButton
          data-close
          label={query ? t('buddy.clear') : t('common.close')}
          onClick={() => (query ? setQuery('') : close())}
        >
          <X size={18} aria-hidden />
        </IconButton>
      </div>
      {query.trim() ? (
        <Results query={query} onGo={close} />
      ) : (
        <div className="flex flex-col gap-3 overflow-y-auto p-3">
          {focus ? (
            <FocusPanel focus={focus} />
          ) : (
            due && (
              <p className="px-1 font-bold">
                {due.reviews
                  ? t('buddy.due', { count: due.reviews })
                  : due.fresh
                    ? t('buddy.fresh', { count: due.fresh })
                    : t('buddy.dueNone')}
              </p>
            )
          )}
          <div className="grid grid-cols-2 gap-2">
            {screen !== 'study' && (
              <>
                <Choice
                  icon={Layers}
                  tone="bg-ch-pink"
                  disabled={!study}
                  onClick={() => go(`/maps/${study}/study`)}
                >
                  {t('buddy.studyNow')}
                </Choice>
                <Choice
                  icon={Sparkles}
                  tone="bg-ch-yellow"
                  disabled={!quiz}
                  onClick={() => go(`/maps/${quiz}/study?quiz=1`)}
                >
                  {t('buddy.quiz')}
                </Choice>
              </>
            )}
            {!focus && (
              <Choice
                icon={Timer}
                tone="bg-ch-mint"
                onClick={() => {
                  useBuddy.getState().set({ focus: startFocus(Date.now()) })
                  close()
                }}
              >
                {t('buddy.focus')}
              </Choice>
            )}
            <Choice
              icon={Compass}
              tone="bg-ch-sky"
              wide={!!focus}
              onClick={() => setSay({ kind: 'compare' })}
            >
              {t('buddy.suggest')}
            </Choice>
          </div>
          <p className="flex gap-2 px-1 text-sm text-ink-muted">
            <Lightbulb size={16} aria-hidden className="mt-0.5 shrink-0" />
            <span>
              <span className="sr-only">{t('buddy.tip')}: </span>
              {t(`buddy.tips.${tip}`)}
            </span>
          </p>
          <Level phase={phase} />
          <div className="-mb-1 flex justify-between gap-2 border-t-2 border-line-soft pt-1">
            <Quiet onClick={() => go('/settings#nota')}>{t('buddy.settings')}</Quiet>
            <Quiet
              onClick={() => {
                useBuddy.getState().set({ show: false })
                toast(t('buddy.hidden'), 'info', {
                  durationMs: 7000,
                  action: {
                    label: t('buddy.showAgain'),
                    onClick: () => useBuddy.getState().set({ show: true }),
                  },
                })
              }}
            >
              {t('buddy.hide')}
            </Quiet>
          </div>
        </div>
      )}
    </>
  )
}

function Choice({
  icon: Icon,
  tone,
  wide,
  children,
  ...rest
}: {
  icon: LucideIcon
  tone: string
  wide?: boolean
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'neo-btn flex min-h-12 cursor-pointer items-center gap-2 rounded-neo border-2 border-line bg-surface p-1.5 text-start text-sm leading-tight font-semibold neo-shadow-sm',
        'disabled:cursor-not-allowed disabled:bg-paper-sunken disabled:text-ink-muted disabled:shadow-none',
        wide && 'col-span-2',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-line text-on-color',
          tone,
          rest.disabled && 'opacity-50',
        )}
      >
        <Icon size={16} aria-hidden />
      </span>
      {children}
    </button>
  )
}

const Quiet = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-9 cursor-pointer rounded-neo px-2 text-sm font-semibold text-ink-muted hover:bg-paper-sunken hover:text-ink pointer-coarse:min-h-11"
  >
    {children}
  </button>
)

function Level({ phase }: { phase: Phase }) {
  const { t } = useTranslation()
  const xp = useLevel((s) => s.xp)
  if (xp === null) return null
  const next = nextPhase(xp, phase)
  return (
    <div className="px-1 text-xs">
      <div className="flex justify-between gap-2">
        <span className="font-bold">{t(`buddy.age.${phase}`)}</span>
        <span className="text-ink-muted">
          {next ? t('buddy.toNext', { count: next.missing }) : t('buddy.points', { count: xp })}
        </span>
      </div>
      {next && (
        <span
          aria-hidden
          className="mt-1 block h-2 overflow-hidden rounded-full border-[1.5px] border-line bg-paper-sunken"
        >
          <span className="block h-full bg-brand" style={{ width: `${next.share * 100}%` }} />
        </span>
      )}
    </div>
  )
}

// The focus timer ------------------------------------------------------------------------------

function FocusPanel({ focus }: { focus: Focus }) {
  const { t } = useTranslation()
  const now = useNow()
  const paused = focus.endsAt === null
  const set = (next: Focus | null) => useBuddy.getState().set({ focus: next })
  const work = focus.part === 'focus'
  return (
    <section
      aria-label={work ? t('buddy.focusing') : t('buddy.onBreak')}
      className={cn(
        'flex items-center gap-3 rounded-neo border-2 border-line p-3 text-on-color',
        work ? 'bg-ch-sky' : 'bg-ch-mint',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs font-bold">
          {work ? <Timer size={14} aria-hidden /> : <Coffee size={14} aria-hidden />}
          {paused ? t('buddy.paused') : work ? t('buddy.focusing') : t('buddy.onBreak')}
        </p>
        <p
          role="timer"
          dir="ltr"
          className="font-mono text-3xl font-bold tabular-nums rtl:text-end"
        >
          {clock(leftOf(focus, now))}
        </p>
        <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-black/15">
          <span
            className="block h-full bg-black/60"
            style={{ width: `${doneOf(focus, now) * 100}%` }}
          />
        </span>
      </div>
      {work ? (
        <IconButton
          label={paused ? t('buddy.resume') : t('buddy.pause')}
          onClick={() => {
            const at = Date.now()
            set(paused ? resumeFocus(focus, at) : pauseFocus(focus, at))
          }}
        >
          {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
        </IconButton>
      ) : (
        <IconButton
          label={t('buddy.skipBreak')}
          onClick={() => set(startFocus(Date.now(), focus.rounds))}
        >
          <SkipForward size={18} aria-hidden className="rtl:-scale-x-100" />
        </IconButton>
      )}
      <IconButton label={t('buddy.stop')} onClick={() => set(null)}>
        <Square size={16} aria-hidden />
      </IconButton>
    </section>
  )
}

// Search ---------------------------------------------------------------------------------------

const KIND_ICON: Record<string, LucideIcon> = {
  subject: Folder,
  map: Network,
  page: FileText,
  node: Network,
  card: Layers,
  source: Quote,
}

/** Arrow keys go from the field into the results and through them. */
function toResults(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return
  const root = e.currentTarget.closest('[role=dialog]')
  const links = [...(root?.querySelectorAll<HTMLElement>('[data-result]') ?? [])]
  const at = links.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Enter') {
    if (at < 0 && !e.nativeEvent.isComposing) links[0]?.click()
    return
  }
  e.preventDefault()
  const to = at + (e.key === 'ArrowDown' ? 1 : -1)
  if (to < 0) root?.querySelector<HTMLElement>('input')?.focus()
  else links[Math.min(to, links.length - 1)]?.focus()
}

interface Found {
  query: string
  rows: SearchResultRow[]
  bodies: Record<string, string>
  failed: boolean
}

function Results({ query, onGo }: { query: string; onGo: () => void }) {
  const { t } = useTranslation()
  const overview = useOverview((s) => s.data)
  const [found, setFound] = useState<Found | null>(null)
  const q = query.trim()

  useEffect(() => {
    let alive = true
    const id = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_all', { q, max_results: 40 })
      if (!alive) return
      const rows = data ?? []
      setFound({ query: q, rows, bodies: {}, failed: !!error })
      const pages = rows.flatMap((r) => (r.kind === 'page' && r.page_id ? [r.page_id] : []))
      if (!pages.length) return
      const bodies = await loadBodies(pages.slice(0, 20)).catch(() => ({}))
      if (alive) setFound({ query: q, rows, bodies, failed: !!error })
    }, 220)
    return () => {
      alive = false
      clearTimeout(id)
    }
  }, [q])

  // Names are there at once; what is inside follows. Old results stay until the new ones come.
  const names = useMemo(
    () =>
      findNames(
        q,
        { maps: overview?.maps ?? [], subjects: overview?.subjects ?? [] },
        found?.rows ?? [],
      ),
    [q, overview, found],
  )
  const said = useMemo(
    () => (found ? findSaid(found.query, found.rows, found.bodies) : []),
    [found],
  )
  const searching = found?.query !== q
  const [all, setAll] = useState(false)
  const shown = all ? names : names.slice(0, 6)

  return (
    <div className="min-h-24 overflow-y-auto pb-1" onKeyDown={toResults}>
      {names.length > 0 && (
        <section aria-label={t('buddy.names')}>
          <Heading>{t('buddy.names')}</Heading>
          {shown.map((n) => (
            <Row
              key={n.key}
              kind={n.kind}
              href={n.href}
              onGo={onGo}
              title={<Highlight text={n.title || t('pages.untitled')} query={q} />}
              text={n.where}
            />
          ))}
          {shown.length < names.length && (
            <Quiet onClick={() => setAll(true)}>+ {names.length - shown.length}</Quiet>
          )}
        </section>
      )}
      {said.length > 0 && (
        <section aria-label={t('buddy.inside')}>
          <Heading>{t('buddy.inside')}</Heading>
          {said.map((s) => (
            <Row
              key={s.key}
              kind={s.kind}
              href={s.href}
              onGo={onGo}
              title={s.title || t('pages.untitled')}
              text={<Highlight text={s.text} query={q} />}
            />
          ))}
        </section>
      )}
      <p role="status" className="px-3 py-2 text-sm text-ink-muted">
        {searching ? (
          <span className="flex items-center gap-2">
            <Spinner size={14} /> {t('buddy.searching')}
          </span>
        ) : found?.failed ? (
          t('buddy.searchFailed')
        ) : (
          !names.length && !said.length && t('buddy.noResults', { q })
        )}
      </p>
    </div>
  )
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="sticky top-0 bg-surface-muted px-3 py-1 text-xs font-bold text-ink-muted">
    {children}
  </h3>
)

function Row({
  kind,
  href,
  title,
  text,
  onGo,
}: {
  kind: keyof typeof KIND_ICON
  href: string
  title: ReactNode
  text: ReactNode
  onGo: () => void
}) {
  const { t } = useTranslation()
  const Icon = KIND_ICON[kind] ?? FileText
  return (
    <Link
      data-result
      to={href}
      onClick={onGo}
      className="flex min-h-12 items-start gap-2.5 px-3 py-2 hover:bg-paper-sunken focus-visible:bg-paper-sunken focus-visible:outline-none"
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper">
        <Icon size={14} role="img" aria-label={t(`buddy.kind.${kind}` as 'buddy.kind.map')} />
      </span>
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-sm font-bold">
          {title}
        </span>
        {text && (
          <span dir="auto" className="line-clamp-2 text-sm text-ink-muted">
            {text}
          </span>
        )}
      </span>
    </Link>
  )
}

// What to study --------------------------------------------------------------------------------

function useDays() {
  const { i18n } = useTranslation()
  return (days: number) =>
    new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' }).format(-days, 'day')
}

function Compare({ userId, setSay, close }: Props) {
  const { t } = useTranslation()
  const ago = useDays()
  const [groups, setGroups] = useState<StudyGroup[] | null | 'loading'>('loading')
  const [now] = useState(() => Date.now())
  useEffect(() => {
    let alive = true
    void compareNow(userId).then((g) => alive && setGroups(g))
    return () => {
      alive = false
    }
  }, [userId])
  const ready = Array.isArray(groups) ? groups : []
  // Asked for, so "not now" from earlier does not count.
  const pick = neglected(ready, now)
  const most = Math.max(1, ...ready.map((g) => g.days))
  return (
    <>
      <div className="flex items-center gap-2 border-b-2 border-line-soft p-2">
        <IconButton label={t('buddy.back')} onClick={() => setSay({ kind: 'menu' })}>
          <ArrowLeft size={18} aria-hidden className="rtl:-scale-x-100" />
        </IconButton>
        <h2 className="min-w-0 flex-1 font-bold">{t('buddy.suggest')}</h2>
        <IconButton data-close label={t('common.close')} onClick={close}>
          <X size={18} aria-hidden />
        </IconButton>
      </div>
      <div className="flex flex-col gap-3 overflow-y-auto p-3">
        {groups === 'loading' ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner size={14} /> {t('buddy.comparing')}
          </p>
        ) : (
          <p role="status" className="font-bold" dir="auto">
            {groups === null
              ? t('buddy.compareFailed')
              : !ready.length
                ? t('buddy.noSubjects')
                : pick
                  ? t('buddy.neglected', { name: pick.name, count: pick.days })
                  : t('buddy.keptUp')}
          </p>
        )}
        {pick && <Go group={pick} onGo={close} />}
        {ready.length > 1 && (
          <div>
            <p className="mb-1.5 text-xs font-bold text-ink-muted">{t('buddy.lastTouched')}</p>
            <ul className="flex flex-col gap-2">
              {ready.slice(0, 5).map((g) => (
                <li key={g.key} className="text-sm">
                  <span className="flex items-center gap-2">
                    {g.color && <SubjectDot color={g.color} />}
                    <span className={cn('min-w-0 flex-1 truncate', g === pick && 'font-bold')}>
                      <bdi>{g.name}</bdi>
                    </span>
                    <span className="shrink-0 text-ink-muted">{ago(g.days)}</span>
                  </span>
                  <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-paper-sunken">
                    <span
                      className={cn(
                        'block h-full min-w-1.5 rounded-full',
                        g === pick ? 'bg-brand' : 'bg-ink-faint',
                      )}
                      style={{ width: `${(g.days / most) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  )
}

/** Study its cards if there are any to study, or open it. */
function Go({ group, onGo }: { group: StudyGroup; onGo: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const overview = useOverview((s) => s.data)
  const deck = overview?.decks[group.map.id]
  const cards = overview?.studyReady && deckToStudy(overview, group.map.id) === group.map.id && deck
  const go = (href: string) => {
    onGo()
    void navigate(href)
  }
  return (
    <div className="flex flex-wrap gap-2">
      {cards && (
        <Button size="sm" onClick={() => go(`/maps/${group.map.id}/study`)}>
          {t('buddy.study')}
        </Button>
      )}
      <Button
        size="sm"
        variant={cards ? 'secondary' : 'primary'}
        onClick={() => go(`/maps/${group.map.id}`)}
      >
        {t('buddy.openMap')}
      </Button>
    </div>
  )
}

// Short messages -------------------------------------------------------------------------------

function Message({ say, close, openMap }: Props) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const overview = useOverview((s) => s.data)
  const study = overview ? deckToStudy(overview, openMap) : null
  let text = ''
  let more: ReactNode = null
  if (say.kind === 'neglected') {
    text = t('buddy.neglected', { name: say.group.name, count: say.group.days })
    const { key } = say.group
    more = (
      <>
        <Go group={say.group} onGo={close} />
        <Quiet
          onClick={() => {
            const { snoozed, set } = useBuddy.getState()
            set({ snoozed: { ...snoozed, [key]: Date.now() + 3 * DAY } })
            close()
          }}
        >
          {t('buddy.notNow')}
        </Quiet>
      </>
    )
  } else if (say.kind === 'due') {
    text = t('buddy.due', { count: say.count })
    more = (
      <>
        {study && (
          <Button
            size="sm"
            onClick={() => {
              close()
              void navigate(`/maps/${study}/study`)
            }}
          >
            {t('buddy.studyNow')}
          </Button>
        )}
        <Quiet onClick={close}>{t('buddy.notNow')}</Quiet>
      </>
    )
  } else if (say.kind === 'focusDone') {
    text = t('buddy.focusDone')
    more = (
      <Quiet
        onClick={() => {
          const { focus, set } = useBuddy.getState()
          set({ focus: startFocus(Date.now(), focus?.rounds) })
          close()
        }}
      >
        {t('buddy.skipBreak')}
      </Quiet>
    )
  } else if (say.kind === 'breakDone') {
    text = t('buddy.breakDone')
    more = (
      <>
        <Button
          size="sm"
          onClick={() => {
            useBuddy.getState().set({ focus: startFocus(Date.now()) })
            close()
          }}
        >
          {t('buddy.again')}
        </Button>
        <Quiet onClick={close}>{t('buddy.enough')}</Quiet>
      </>
    )
  } else if (say.kind === 'grew') text = t('buddy.grew', { name: t(`buddy.age.${say.phase}`) })
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-start gap-2">
        <p role="status" dir="auto" className="min-w-0 flex-1 pt-1 font-bold">
          {text}
        </p>
        <IconButton data-close label={t('common.close')} onClick={close}>
          <X size={18} aria-hidden />
        </IconButton>
      </div>
      {more && <div className="flex flex-wrap items-center gap-2">{more}</div>}
    </div>
  )
}
