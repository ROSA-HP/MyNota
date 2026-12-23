import i18n from '@/lib/i18n'
import type { UploadProblem } from './mediaClient'

export const megabytes = (bytes: number) =>
  `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(bytes / 1_048_576)} MB`

export function problemText(p: UploadProblem): string {
  if (p.kind === 'image') return i18n.t(`pages.img.problems.${p.problem}`)
  if (p.kind === 'quota')
    return i18n.t(p.scope === 'map' ? 'pages.img.problems.quotaMap' : 'pages.img.problems.quotaUser', {
      used: megabytes(p.used),
      quota: megabytes(p.quota),
    })
  return i18n.t(`pages.img.problems.${p.kind}`)
}
