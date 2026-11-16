/**
 * When the map page may start the build the new-map flow asked for.
 *
 * The workspace store keeps the last map until the next one has loaded, so on the first render
 * of a new map the store can still say "ready" for the map opened before. Starting then begins
 * the build during the page's first mount, while the new map is still loading; in development,
 * React StrictMode's test unmount then runs the page's cleanup, which stops the build at once
 * ("Stopped. Sections already built are saved." with only the title card). So the build starts
 * only once the map loaded in the store is this route's map.
 */
export interface BuildStartCheck {
  /** The new-map flow asked for a build (router state). */
  requested: boolean
  /** The page already started it. */
  started: boolean
  status: string
  fromCache: boolean
  hasKey: boolean
  /** The map in the route. */
  mapId: string
  /** The map loaded in the workspace store (it may still be the previous one). */
  loadedMapId: string | undefined
  /** The map the build store is working on. */
  buildMapId: string | null
}

export function shouldStartBuild(c: BuildStartCheck): boolean {
  return (
    c.requested &&
    !c.started &&
    c.status === 'ready' &&
    c.loadedMapId === c.mapId &&
    !c.fromCache &&
    c.hasKey &&
    c.buildMapId !== c.mapId
  )
}
