export const TRASH_RETENTION_DAYS = 30
const MS_PER_DAY = 86_400_000

export function isExpiredDeleted(deletedAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!deletedAt) return false
  const parsed = Date.parse(deletedAt)
  if (!Number.isFinite(parsed)) return false
  return nowMs - parsed >= TRASH_RETENTION_DAYS * MS_PER_DAY
}

export function daysUntilPurge(deletedAt: string | null | undefined, nowMs = Date.now()): number {
  if (!deletedAt) return TRASH_RETENTION_DAYS
  const parsed = Date.parse(deletedAt)
  if (!Number.isFinite(parsed)) return TRASH_RETENTION_DAYS
  const elapsedDays = Math.floor((nowMs - parsed) / MS_PER_DAY)
  return Math.max(0, TRASH_RETENTION_DAYS - Math.max(0, elapsedDays))
}
