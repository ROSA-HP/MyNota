import { expect, it } from 'vitest'
import { megabytes } from '@/lib/fileSize'

it('writes small sizes in KB', () => {
  expect([0, 300, 46_080, 1_258_291].map(megabytes)).toEqual(['0 MB', '1 KB', '45 KB', '1.2 MB'])
})
