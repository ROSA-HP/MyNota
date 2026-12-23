import i18n from '@/lib/i18n'

/** 12.3 MB, or 45 KB for what would read as 0 MB. */
export function megabytes(bytes: number): string {
  const small = bytes > 0 && bytes < 104_858
  const n = small ? Math.max(1, Math.round(bytes / 1024)) : bytes / 1_048_576
  return `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(n)} ${small ? 'KB' : 'MB'}`
}
