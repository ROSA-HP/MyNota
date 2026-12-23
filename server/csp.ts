/**
 * The Content-Security-Policy of production builds, kept apart from vite.config.ts so a test can read
 * it.
 */
export function buildCsp(supabaseUrl: string): string {
  const supabase = new URL(supabaseUrl)
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the OCR engine compile its WebAssembly; no JS eval is allowed.
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "font-src 'self'",
    // blob: shows page pictures after their bytes were checked; storage serves the signed files.
    `img-src 'self' data: blob: https://*.googleusercontent.com ${supabase.origin}`,
    // AI calls go straight from the browser to the provider with the student's own key. Students
    // can add any OpenAI-compatible endpoint, so any https origin is allowed, plus plain http
    // only for model servers on their own computer. Scripts stay locked to 'self'.
    `connect-src 'self' ${supabase.origin} wss://${supabase.host} https: http://localhost:* http://127.0.0.1:*`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}
