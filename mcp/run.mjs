// Starts the MCP server, or `login`. A plain .mjs launcher, so every host can run one simple
// command (node mcp/run.mjs) from any folder; tsx then lets the server use the app's own
// TypeScript in src/ai, which keeps its checks the same as the app's.
import { fileURLToPath } from 'node:url'
import { register } from 'tsx/esm/api'

// tsx looks for a tsconfig in the folder it is started from. Name ours, which knows what `@/` is.
register({ tsconfig: fileURLToPath(new URL('./tsconfig.json', import.meta.url)) })
await import(process.argv[2] === 'login' ? './login.ts' : './server.ts')
