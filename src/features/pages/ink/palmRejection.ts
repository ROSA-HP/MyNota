export type PointerKind = 'mouse' | 'pen' | 'touch'

export interface PalmRejectionState {
  penSeen: boolean
  stylusOnly: boolean
  activePointerId: number | null
  activeKind: PointerKind | null
}

export function createPalmRejectionState(stylusOnly = false): PalmRejectionState {
  return {
    penSeen: false,
    stylusOnly,
    activePointerId: null,
    activeKind: null,
  }
}

/**
 * Pure state machine deciding whether a pointer event may draw on the canvas.
 * Once a stylus (`pen`) has been detected on the device, or `stylusOnly` preference is enabled,
 * finger `touch` events are reserved for scrolling/zooming and never draw.
 */
export function decidePointerAction(
  state: PalmRejectionState,
  event: { pointerId: number; pointerType: string; isPrimary?: boolean },
  drawingToolActive: boolean,
): { allowDraw: boolean; nextState: PalmRejectionState } {
  const kind: PointerKind =
    event.pointerType === 'pen'
      ? 'pen'
      : event.pointerType === 'touch'
        ? 'touch'
        : 'mouse'

  const nextState: PalmRejectionState = {
    ...state,
    penSeen: state.penSeen || kind === 'pen',
  }

  if (!drawingToolActive) return { allowDraw: false, nextState }

  if (kind === 'touch' && (nextState.penSeen || nextState.stylusOnly)) {
    return { allowDraw: false, nextState }
  }

  if (nextState.activePointerId !== null && nextState.activePointerId !== event.pointerId) {
    return { allowDraw: false, nextState }
  }

  nextState.activePointerId = event.pointerId
  nextState.activeKind = kind
  return { allowDraw: true, nextState }
}

export function releasePointer(
  state: PalmRejectionState,
  pointerId: number,
): PalmRejectionState {
  if (state.activePointerId !== pointerId) return state
  return {
    ...state,
    activePointerId: null,
    activeKind: null,
  }
}

/** Returns CSS touch-action value: none only while a drawing tool is active and touches may draw. */
export function canvasTouchAction(state: PalmRejectionState, drawingToolActive: boolean): 'none' | 'pan-x pan-y pinch-zoom' {
  if (!drawingToolActive) return 'pan-x pan-y pinch-zoom'
  if (state.penSeen || state.stylusOnly) return 'pan-x pan-y pinch-zoom'
  return 'none'
}
