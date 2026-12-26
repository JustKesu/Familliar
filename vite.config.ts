/// <reference types="vitest/config" />
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const DATA = new URL('./data/', import.meta.url)
/** Asked for as ?v=<hash>, a data file can stay in the browser until its content changes (D497, vercel.json). */
const dataVersions = Object.fromEntries(
  readdirSync(DATA)
    .filter((name) => name.endsWith('.json'))
    .map((name) => [`data/${name}`, createHash('sha256').update(readFileSync(new URL(name, DATA))).digest('hex').slice(0, 10)]),
)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Unit tests answer fetch from the files on disk, where a name has no version.
  define: { __DATA_VERSIONS__: JSON.stringify(process.env.VITEST ? {} : dataVersions) },
  test: {
    // Default environment is 'node': the markup renderer is pure presentation
    // with no browser APIs, so its tests render to a static HTML string via
    // react-dom/server and never need a DOM. Component tests that simulate
    // real interaction (the creation wizard) opt into jsdom per-file with a
    // `// @vitest-environment jsdom` comment instead of paying the jsdom cost
    // for every test in the project.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
