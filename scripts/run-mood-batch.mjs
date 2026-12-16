#!/usr/bin/env node
/* =====================================================================
   VibePick — hourly custom-mood test batch.

   Runs up to `--limit` not-yet-completed cases from the 100-case suite,
   preserving completed cases via the test runner's --resume mode.
   Designed to be called by an hourly automation:

     node scripts/run-mood-batch.mjs --limit 10 --delay 18000 --retries 0

   - Starts a local backend if http://localhost:8787 is not healthy.
   - Skips cases that already completed (PASS/FAIL); quota-blocked cases
     are retried next hour.
   - Appends batch status to scripts/reports/automation.log.
   - Exits quietly once all 100 cases are complete.
   ===================================================================== */

import { spawn } from 'node:child_process'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
function arg(name, fallback = null) {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const LIMIT = Number(arg('limit', '10'))
const DELAY_MS = Number(arg('delay', '18000'))
const RETRIES = Number(arg('retries', '0'))
const BASE = arg('base', 'http://localhost:8787').replace(/\/$/, '')
const OUT = resolve(ROOT, arg('out', 'scripts/reports/custom-moods-report.json'))
const CASES_PATH = resolve(ROOT, 'scripts/custom-moods.json')
const LOG_PATH = resolve(ROOT, 'scripts/reports/automation.log')

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))

async function readRows(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'))
    return Array.isArray(parsed.rows) ? parsed.rows : []
  } catch {
    return []
  }
}

async function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`
  await mkdir(dirname(LOG_PATH), { recursive: true })
  await appendFile(LOG_PATH, `${line}\n`)
  console.log(line)
}

async function isHealthy() {
  try {
    const response = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(4000) })
    return response.ok
  } catch {
    return false
  }
}

async function ensureBackend() {
  if (await isHealthy()) return
  await log(`Backend not reachable at ${BASE}; starting local backend...`)
  const child = spawn(process.execPath, ['--env-file=.env', 'server.js'], {
    cwd: resolve(ROOT, 'backend'),
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(500)
    if (await isHealthy()) return
  }
  throw new Error(`Backend did not become healthy at ${BASE}`)
}

const cases = JSON.parse(await readFile(CASES_PATH, 'utf8'))
const total = cases.length
const rowsBefore = await readRows(OUT)
const completedBefore = rowsBefore.filter((row) => row.status === 'PASS' || row.status === 'FAIL').length

if (completedBefore >= total) {
  await log(`All ${total} cases are complete — nothing to run.`)
  process.exit(0)
}

await ensureBackend()
await log(`Starting batch: limit ${LIMIT}, delay ${DELAY_MS}ms, retries ${RETRIES}; completed before: ${completedBefore}/${total}`)

const runner = spawn(process.execPath, [
  resolve(ROOT, 'scripts/test-custom-moods.mjs'),
  '--base', BASE,
  '--delay', String(DELAY_MS),
  '--retries', String(RETRIES),
  '--limit', String(LIMIT),
  '--resume',
  '--out', OUT,
], { cwd: ROOT, stdio: 'inherit' })

const exitCode = await new Promise((resolveExit) => {
  runner.on('exit', (code, signal) => resolveExit(signal ? 1 : (code ?? 1)))
})

const rowsAfter = await readRows(OUT)
const passed = rowsAfter.filter((row) => row.status === 'PASS').length
const failed = rowsAfter.filter((row) => row.status === 'FAIL').length
const blocked = rowsAfter.filter((row) => row.status === 'BLOCKED').length
await log(`Batch finished (exit ${exitCode}): ${passed} PASS, ${failed} FAIL, ${blocked} blocked; ${passed + failed}/${total} completed.`)
process.exit(exitCode)
