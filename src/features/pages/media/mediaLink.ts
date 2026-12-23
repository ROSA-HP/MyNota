/** The share-link token while someone looks at a map through its link; pictures are asked for with it. */
let linkToken: string | null = null
export function setMediaLinkToken(token: string | null): void {
  linkToken = token
}
export const mediaLinkToken = () => linkToken
