import { ArrowRight, CalendarDays, FileText, Flame, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Alert, CountUp, Panel, Skeleton, buttonClasses } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import { COVER, SubjectDot, useUpdated } from '@/features/library/mapBits'
import { InvitesPanel } from '@/features/sharing/InvitesPanel'
import { useInvites } from '@/features/sharing/invitesStore'
import { dueToday, useOverview, type Overview } from '@/features/study/overviewStore'
import { streak } from '@/features/study/limits'
import { useAppSettings } from '@/lib/appSettings'
import { cn } from '@/lib/cn'
import type { DeckStatsRow, MapRow } from '@/lib/database.types'

function localDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The first screen after sign-in: what is due, how the week went, where to continue. */
export function HomePage() {
  const { t } = useTranslation()
  const userId = useAuth((s) => s.session?.user.id)
  const status = useOverview((s) => s.status)
  const data = useOverview((s) => s.data)
  const pagesEnabled = useAppSettings((s) => s.pagesEnabled)

  useEffect(() => {
    void useAppSettings.getState().load()
    if (userId) void useOverview.getState().load(userId)
    void useInvites.getState().load()
  }, [userId])

  useEffect(() => {
    if (status !== 'error' || !userId) return
    const retry = () => void useOverview.getState().load(userId)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [status, userId])

  return (
    <div
      data-buddy-avoid="soft"
      className="mynota-stagger mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8"
    >
      <Greeting />
      <InvitesPanel onAccepted={() => userId && void useOverview.getState().load(userId)} />
      {status === 'error' && !data ? (
        <Alert tone="danger">
          {t('home.loadFailed')}{' '}
          <button
            type="button"
            className="cursor-pointer font-semibold underline"
            onClick={() => userId && void useOverview.getState().load(userId)}
          >
            {t('library.retry')}
          </button>
        </Alert>
      ) : !data ? (
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]" role="status">
          <span className="sr-only">{t('common.loading')}</span>
          <Skeleton className="h-56 rounded-neo-lg" />
          <Skeleton className="h-56 rounded-neo-lg" />
        </div>
      ) : data.maps.length === 0 ? (
        <FirstMap />
      ) : (
        <>
          {pagesEnabled && data.maps[0] && <PagesBar firstMap={data.maps[0]} />}
          <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
            <DueToday data={data} />
            <ThisWeek data={data} />
          </div>
          <Continue data={data} pagesEnabled={pagesEnabled} />
          <Subjects data={data} />
        </>
      )}
    </div>
  )
}

function PagesBar({ firstMap }: { firstMap: MapRow }) {
  const { t } = useTranslation()
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-4 bg-ch-mint/35 p-4 sm:px-6 sm:py-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-neo border-2 border-line bg-ch-mint text-ink">
          <FileText size={20} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold sm:text-lg">{t('home.pagesBar.title')}</h2>
          <p className="text-sm text-ink-muted">{t('home.pagesBar.subtitle')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Link to="/library?show=lessons" className={buttonClasses({})}>
          <FileText size={16} aria-hidden />
          {t('home.pagesBar.openPages')}
        </Link>
        <Link
          to={`/maps/${firstMap.id}/pages?today=1`}
          className={buttonClasses({ variant: 'secondary' })}
        >
          <CalendarDays size={16} aria-hidden />
          {t('home.pagesBar.todayPage')}
        </Link>
      </div>
    </Panel>
  )
}

function Greeting() {
  const { t, i18n } = useTranslation()
  const profile = useAuth((s) => s.profile)
  const [now] = useState(() => new Date())
  const hour = now.getHours()
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const name = profile?.name?.split(' ')[0] || profile?.username || ''
  return (
    <div>
      <p className="font-semibold text-ink-muted">
        {new Intl.DateTimeFormat(i18n.language, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }).format(now)}
      </p>
      <h1 dir="auto" className="text-3xl font-bold tracking-tight sm:text-4xl">
        {t(`home.greeting.${part}`, { name })}
      </h1>
    </div>
  )
}

function FirstMap() {
  const { t } = useTranslation()
  return (
    <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight">{t('home.first.title')}</h2>
      <p className="max-w-xl text-ink-muted">{t('home.first.body')}</p>
      <Link to="/new" className={buttonClasses({})}>
        <Plus size={18} aria-hidden />
        {t('library.newMap')}
      </Link>
    </Panel>
  )
}

/** Maps with something to study now, most due first. */
function studyList(maps: MapRow[], decks: Record<string, DeckStatsRow>) {
  return maps
    .map((m) => ({ map: m, deck: decks[m.id] }))
    .filter((x): x is { map: MapRow; deck: DeckStatsRow } =>
      Boolean(x.deck && (x.deck.due > 0 || x.deck.new_cards > 0)),
    )
    .sort((a, b) => b.deck.due - a.deck.due || b.deck.new_cards - a.deck.new_cards)
}

function DueToday({ data }: { data: Overview }) {
  const { t } = useTranslation()
  const today = dueToday(data)
  const list = useMemo(() => studyList(data.maps, data.decks), [data])
  const first = list[0]
  const nothing = today.reviews + today.fresh === 0

  return (
    <Panel className="flex flex-col gap-5 p-5 sm:p-6" aria-labelledby="due-h">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="due-h" className="text-lg font-bold">
            {t('home.due.title')}
          </h2>
          {data.studyReady ? (
            <>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="text-4xl font-bold tabular-nums">
                  <CountUp value={today.reviews} />
                </span>
                <span className="text-ink-muted">
                  {t('home.due.reviews', { count: today.reviews })}
                </span>
                <span dir="ltr" className="text-2xl font-bold text-brand tabular-nums">
                  +<CountUp value={today.fresh} />
                </span>
                <span className="text-ink-muted">{t('home.due.new', { count: today.fresh })}</span>
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {nothing
                  ? t('home.due.nothing')
                  : t('home.due.minutes', { count: Math.max(1, today.minutes) })}{' '}
                <Link to="/settings#study" className="underline underline-offset-2 hover:text-ink">
                  {t('home.due.limits', {
                    newLimit: data.limits.daily_new_limit,
                    reviewLimit: data.limits.daily_review_limit,
                  })}
                </Link>
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-ink-muted">{t('home.due.notReady')}</p>
          )}
        </div>
        {first && !nothing && (
          <Link to={`/maps/${first.map.id}/study`} className={buttonClasses({ size: 'lg' })}>
            {t('home.due.studyNow')}
            <ArrowRight size={18} aria-hidden className="rtl:-scale-x-100" />
          </Link>
        )}
      </div>
      {list.length > 0 && (
        <ul className="mynota-stagger flex flex-col divide-y-2 divide-line-subtle border-t-2 border-line-subtle">
          {list.slice(0, 5).map(({ map, deck }) => (
            <li key={map.id} className="flex items-center gap-3 py-2.5">
              <span
                aria-hidden
                className={cn(
                  'size-3 shrink-0 rounded-full border-[1.5px] border-line',
                  COVER[map.cover_color],
                )}
              />
              <Link
                to={`/maps/${map.id}/deck`}
                dir="auto"
                className="min-w-0 flex-1 truncate font-semibold hover:underline"
              >
                {map.title}
              </Link>
              <span className="shrink-0 text-sm text-ink-muted tabular-nums">
                {t('home.due.mapCounts', { due: deck.due, fresh: deck.new_cards })}
              </span>
              <Link
                to={`/maps/${map.id}/study`}
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                {t('ws.study')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function ThisWeek({ data }: { data: Overview }) {
  const { t, i18n } = useTranslation()
  const [now] = useState(() => new Date())
  const byDay = new Map(data.activity.map((a) => [a.day, a.reviews]))
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - 6 + i)
    const key = localDay(d)
    return {
      key,
      label: new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(d),
      reviews: byDay.get(key) ?? 0,
    }
  })
  const max = Math.max(1, ...week.map((w) => w.reviews))
  const total = week.reduce((s, w) => s + w.reviews, 0)
  const days = streak(data.activity, localDay(now))
  const mastered = Object.values(data.decks).reduce((s, d) => s + d.mastered, 0)

  return (
    <Panel className="flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="week-h">
      <h2 id="week-h" className="text-lg font-bold">
        {t('home.week.title')}
      </h2>
      <p className="flex items-baseline gap-2">
        <Flame
          size={28}
          aria-hidden
          className={cn(
            'self-center',
            days > 0 ? 'mynota-flicker fill-ch-orange text-(--ch-orange-strong)' : 'text-ink-faint',
          )}
        />
        <span className="text-4xl font-bold tabular-nums">
          <CountUp value={days} />
        </span>
        <span className="text-ink-muted">{t('home.week.streak', { count: days })}</span>
      </p>
      <div
        role="img"
        aria-label={t('home.week.chart', {
          list: week.map((w) => `${w.label} ${w.reviews}`).join(', '),
        })}
        className="flex h-28 items-end gap-2"
      >
        {week.map((w, i) => (
          <span key={w.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span
              className={cn(
                'mynota-grow-y w-full rounded-t-md border-2 border-b-0 border-line',
                w.reviews ? 'bg-brand' : 'bg-paper-sunken',
              )}
              style={{
                height: `${Math.max(6, (w.reviews / max) * 100)}%`,
                animationDelay: `${150 + i * 60}ms`,
              }}
            />
            <span className="text-xs text-ink-muted">{w.label}</span>
          </span>
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        {t('home.week.total', { count: total })} · {t('home.week.mastered', { count: mastered })}
      </p>
    </Panel>
  )
}

function Continue({ data, pagesEnabled }: { data: Overview; pagesEnabled: boolean }) {
  const { t } = useTranslation()
  const updated = useUpdated()
  const recent = data.maps.slice(0, 3)
  return (
    <section aria-labelledby="cont-h" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="cont-h" className="text-lg font-bold">
          {t('home.continue')}
        </h2>
        <Link to="/library" className="text-sm font-semibold text-brand hover:underline">
          {t('home.allMaps')}
        </Link>
      </div>
      <div className="mynota-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {recent.map((m) => {
          const d = data.decks[m.id]
          return (
            <div
              key={m.id}
              className="neo-btn group relative flex overflow-hidden rounded-neo-lg border-2 border-line bg-surface text-ink neo-shadow"
            >
              <span
                aria-hidden
                className={cn(
                  'w-3 shrink-0 border-e-2 border-line transition-[width] duration-300 ease-spring group-hover:w-6',
                  COVER[m.cover_color],
                )}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
                <Link
                  to={`/maps/${m.id}`}
                  dir="auto"
                  className="truncate font-bold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-brand"
                >
                  {m.title}
                </Link>
                <span className="text-sm text-ink-muted">{updated(m.updated_at)}</span>
                {d && d.total > 0 && (
                  <span className="mt-1 flex flex-wrap gap-x-3 text-xs font-semibold tabular-nums">
                    <Legend
                      tone="bg-success"
                      label={t('home.mastery.mastered', { count: d.mastered })}
                    />
                    <Legend
                      tone="bg-warning"
                      label={t('home.mastery.learning', { count: d.learning })}
                    />
                    <Legend
                      tone="bg-paper-sunken"
                      label={t('home.mastery.new', { count: d.new_cards })}
                    />
                  </span>
                )}
                {pagesEnabled && (
                  <Link
                    to={`/maps/${m.id}/pages`}
                    className="relative z-10 mt-2 inline-flex items-center gap-1.5 self-start rounded-neo border-2 border-line bg-ch-mint px-2.5 py-1 text-xs font-bold text-ink transition-transform hover:-translate-y-0.5"
                  >
                    <FileText size={13} aria-hidden />
                    {t('library.openPages')}
                  </Link>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

const Legend = ({ tone, label }: { tone: string; label: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden className={cn('size-2.5 rounded-full border-[1.5px] border-line', tone)} />
    {label}
  </span>
)

function Subjects({ data }: { data: Overview }) {
  const { t } = useTranslation()
  if (!data.subjects.length) return null
  return (
    <section aria-labelledby="subj-h" className="flex flex-col gap-3">
      <h2 id="subj-h" className="text-lg font-bold">
        {t('home.subjects')}
      </h2>
      <div className="mynota-stagger flex flex-wrap gap-2.5">
        {data.subjects.map((s) => {
          const maps = data.maps.filter((m) => m.subject_id === s.id)
          const due = maps.reduce((n, m) => n + (data.decks[m.id]?.due ?? 0), 0)
          return (
            <Link
              key={s.id}
              to={`/library?subject=${s.id}`}
              className="neo-btn group inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-line bg-surface px-4 font-semibold hover:bg-surface-muted"
            >
              <span className="inline-flex transition-transform duration-300 ease-spring group-hover:scale-130">
                <SubjectDot color={s.color} />
              </span>
              <span dir="auto">{s.name}</span>
              <span className="text-sm font-normal text-ink-muted tabular-nums">
                {t('home.subjectCounts', { count: maps.length, due })}
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
