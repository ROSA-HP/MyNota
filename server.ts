import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createGeminiHandlers, GENERATE_BODY_LIMIT } from './server/gemini.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3000
const IS_PROD = process.env.NODE_ENV === 'production'

export async function createApp() {
  const app = express()
  const { modelsHandler, generateHandler } = createGeminiHandlers()

  app.use('/api/gemini/generate', express.json({ limit: GENERATE_BODY_LIMIT }))
  app.use('/api', express.json({ limit: '4mb' }))
  app.get('/api/gemini/models', modelsHandler)
  app.post('/api/gemini/generate', generateHandler)

  app.use('/api', (_req, res) => {
    res.status(404).json({ kind: 'bad_request', message: 'API route not found.' })
  })

  if (IS_PROD) {
    const distDir = path.join(__dirname, 'dist')
    const indexHtml = path.join(distDir, 'index.html')
    app.use(express.static(distDir))
    app.use((req, res, next) => {
      if ((req.method === 'GET' || req.method === 'HEAD') && existsSync(indexHtml)) {
        res.sendFile(indexHtml)
        return
      }
      next()
    })
  } else {
    const { createServer } = await import('vite')
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  return app
}

const isEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isEntry) {
  const app = await createApp()
  app.listen(PORT, '0.0.0.0', () => {
    console.warn(`MyNota server listening on http://0.0.0.0:${PORT}`)
  })
}
