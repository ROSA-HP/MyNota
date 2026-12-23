import { megabytes } from '@/lib/fileSize'
import i18n from '@/lib/i18n'
import type { UploadProblem } from './mediaClient'

export function problemText(p: UploadProblem): string {
  if (p.kind === 'image') return i18n.t(`pages.img.problems.${p.problem}`)
  if (p.kind === 'quota')
    return i18n.t(p.scope === 'map' ? 'pages.img.problems.quotaMap' : 'pages.img.problems.quotaUser', {
      used: megabytes(p.used),
      quota: megabytes(p.quota),
    })
  return i18n.t(`pages.img.problems.${p.kind}`)
}
