export interface HeaderCollapseInput {
  availableWidth: number
  hasStudy: boolean
  hasViewers: boolean
  hasLink: boolean
}

export interface HeaderCollapseSlots {
  showViewers: boolean
  showStudyText: boolean
  showStudyChip: boolean
  showStyleText: boolean
  showLinkChip: boolean
}

/**
 * Priority collapse rules for the single-row PageHeader.
 * Order kept inline as space grows: title + `⋯` -> Style icon -> Study chip ->
 * Style label -> Study label -> Map link chip -> Viewer avatars.
 */
export function computeHeaderSlots(input: HeaderCollapseInput): HeaderCollapseSlots {
  const w = Math.max(0, input.availableWidth)
  const showStyleText = w >= 420
  const showStudyChip = input.hasStudy && w >= 340
  const showStudyText = showStudyChip && w >= 560
  const showLinkChip = input.hasLink && w >= 720
  const showViewers = input.hasViewers && w >= 660
  return {
    showViewers,
    showStudyText,
    showStudyChip,
    showStyleText,
    showLinkChip,
  }
}
