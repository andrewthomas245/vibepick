#!/usr/bin/env node
/* =====================================================================
   VibePick — custom-message discovery test runner.

   Runs scripts/custom-moods.json against a local /api/discover server,
   sequentially with pacing (LLM free-tier TPM is tight), and checks:
     - HTTP/API shape: source "engine", exactly 5 unique valid cards
     - inline interpretation fields (calm, artist, person, title, ...)
     - enforced constraints reflected in the verified picks
     - surprise mix rules (>=2 media types, albums/songs never mixed)

   Usage:
     node scripts/test-custom-moods.mjs --base http://localhost:8787 \
       --delay 13000 --out scripts/reports/custom-moods-report.json
   Options: --ids calm-01,artist-03  --category emotional_safety
            --retries 1  --limit 10
   ===================================================================== */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const args = process.argv.slice(2)
function arg(name, fallback = null) {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const BASE = arg('base', 'http://localhost:8787').replace(/\/$/, '')
const DELAY_MS = Number(arg('delay', '13000'))
const RETRIES = Number(arg('retries', '1'))
const LIMIT = Number(arg('limit', '0'))
const IDS = arg('ids', '') ? new Set(arg('ids', '').split(',').map((s) => s.trim()).filter(Boolean)) : null
const CATEGORY = arg('category', '')
const RESUME = args.includes('--resume')
const OUT = resolve(arg('out', 'scripts/reports/custom-moods-report.json'))
const CASES_PATH = resolve(arg('cases', 'scripts/custom-moods.json'))

const FORBIDDEN_CALM_GENRE = /Horror|Thriller|Crime|War|Action|Drama|Mystery|Fantasy/
const BLOCKED_CODES = new Set(['llm_rate_limit', 'llm_unavailable', 'llm_timeout', 'llm_auth'])

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))

function regexTest(pattern, value) {
  if (!pattern) return true
  return new RegExp(pattern, 'i').test(String(value || ''))
}

function pickText(pick) {
  return [pick.title, pick.meta, pick.artist, pick.tagline, pick.blurb].filter(Boolean).join(' | ')
}

function checkInterp(interp, expected, failures) {
  if (!expected) return
  if (!interp) {
    failures.push('interpretation missing')
    return
  }
  for (const [key, want] of Object.entries(expected)) {
    if (key === 'artistIncludes') {
      if (!String(interp.artist || '').toLowerCase().includes(String(want).toLowerCase())) {
        failures.push(`interp.artist "${interp.artist}" missing "${want}"`)
      }
    } else if (key === 'personIncludes') {
      if (!String(interp.person || '').toLowerCase().includes(String(want).toLowerCase())) {
        failures.push(`interp.person "${interp.person}" missing "${want}"`)
      }
    } else if (key === 'titleIncludes') {
      if (!String(interp.title || '').toLowerCase().includes(String(want).toLowerCase())) {
        failures.push(`interp.title "${interp.title}" missing "${want}"`)
      }
    } else if (key === 'similarToIncludes') {
      if (!String(interp.similarTo || '').toLowerCase().includes(String(want).toLowerCase())) {
        failures.push(`interp.similarTo "${interp.similarTo}" missing "${want}"`)
      }
    } else if (key === 'excludeIncludes') {
      const list = (interp.excludeTitles || []).map((entry) => String(entry).toLowerCase())
      if (!list.some((entry) => entry.includes(String(want).toLowerCase()))) {
        failures.push(`interp.excludeTitles ${JSON.stringify(interp.excludeTitles)} missing "${want}"`)
      }
    } else if (key === 'avoidIncludes') {
      const list = (interp.avoid || []).map((entry) => String(entry).toLowerCase())
      if (!list.some((entry) => entry.includes(String(want).toLowerCase()))) {
        failures.push(`interp.avoid ${JSON.stringify(interp.avoid)} missing "${want}"`)
      }
    } else if (key === 'languageOrCountry') {
      const options = Array.isArray(want) ? want.map((entry) => String(entry).toLowerCase()) : [String(want).toLowerCase()]
      const has = options.includes(String(interp.language || '').toLowerCase()) ||
        options.includes(String(interp.country || '').toUpperCase())
      if (!has) {
        failures.push(`interp language/country "${interp.language}/${interp.country}" not in ${JSON.stringify(want)}`)
      }
    } else if (key === 'language') {
      if (String(interp.language || '').toLowerCase() !== String(want).toLowerCase()) {
        failures.push(`interp.language "${interp.language}" !== "${want}"`)
      }
    } else if (key === 'country') {
      if (String(interp.country || '').toLowerCase() !== String(want).toLowerCase()) {
        failures.push(`interp.country "${interp.country}" !== "${want}"`)
      }
    } else if (key === 'decade') {
      if (Number(interp.decade) !== Number(want)) {
        failures.push(`interp.decade ${interp.decade} !== ${want}`)
      }
    } else if (key === 'calm') {
      if (Boolean(interp.calm) !== Boolean(want)) {
        failures.push(`interp.calm ${interp.calm} !== ${want}`)
      }
    } else {
      failures.push(`unknown interp expectation "${key}"`)
    }
  }
}

function checkPickCard(pick, index, failures) {
  const label = `pick[${index}]`
  if (!pick || typeof pick !== 'object') {
    failures.push(`${label} not an object`)
    return false
  }
  if (!pick.id) failures.push(`${label} missing id`)
  if (!pick.title) failures.push(`${label} missing title`)
  if (!pick.medium) failures.push(`${label} missing medium`)
  if (!Number.isFinite(Number(pick.year)) || Number(pick.year) <= 0) failures.push(`${label} invalid year ${pick.year}`)
  if (!pick.meta) failures.push(`${label} missing meta`)
  if (!pick.tagline) failures.push(`${label} missing tagline`)
  if (!pick.blurb) failures.push(`${label} missing blurb`)
  if (!pick.image || !/^https?:\/\//.test(String(pick.image))) failures.push(`${label} missing image`)
  const leaks = Object.keys(pick).filter((key) => key.startsWith('_'))
  if (leaks.length) failures.push(`${label} leaks internal fields: ${leaks.join(',')}`)
  return true
}

function checkPicks(data, expect, failures) {
  const picks = Array.isArray(data.picks) ? data.picks : []
  if (picks.length !== 5) {
    failures.push(`expected 5 picks, got ${picks.length}`)
    return
  }
  picks.forEach((pick, index) => checkPickCard(pick, index, failures))

  const ids = picks.map((pick) => pick.id)
  if (new Set(ids).size !== ids.length) failures.push('duplicate pick ids')
  const titles = picks.map((pick) => `${pick.medium}|${String(pick.title).toLowerCase()}|${String(pick.artist || '').toLowerCase()}`)
  if (new Set(titles).size !== titles.length) failures.push('duplicate pick titles')

  if (expect.allTitleRegex) {
    picks.forEach((pick, index) => {
      if (!regexTest(expect.allTitleRegex, pick.title)) failures.push(`pick[${index}] title "${pick.title}" !~ /${expect.allTitleRegex}/`)
    })
  }
  if (expect.someTitleRegex && !picks.some((pick) => regexTest(expect.someTitleRegex, pick.title))) {
    failures.push(`no title matches /${expect.someTitleRegex}/`)
  }
  if (expect.noTitleRegex) {
    picks.forEach((pick, index) => {
      if (regexTest(expect.noTitleRegex, pick.title)) failures.push(`pick[${index}] title "${pick.title}" matches forbidden /${expect.noTitleRegex}/`)
    })
  }
  if (expect.firstTitleRegex && picks[0] && !regexTest(expect.firstTitleRegex, picks[0].title)) {
    failures.push(`first title "${picks[0].title}" !~ /${expect.firstTitleRegex}/`)
  }
  if (expect.allArtistRegex) {
    picks.forEach((pick, index) => {
      if (!regexTest(expect.allArtistRegex, pick.artist || '')) failures.push(`pick[${index}] artist "${pick.artist || ''}" !~ /${expect.allArtistRegex}/`)
    })
  }
  if (expect.allMediumRegex) {
    picks.forEach((pick, index) => {
      if (!regexTest(expect.allMediumRegex, pick.medium)) failures.push(`pick[${index}] medium "${pick.medium}" !~ /${expect.allMediumRegex}/`)
    })
  }
  if (expect.allMetaRegex) {
    picks.forEach((pick, index) => {
      if (!regexTest(expect.allMetaRegex, pick.meta)) failures.push(`pick[${index}] meta "${pick.meta}" !~ /${expect.allMetaRegex}/`)
    })
  }
  if (expect.someMetaRegex && !picks.some((pick) => regexTest(expect.someMetaRegex, pick.meta))) {
    failures.push(`no meta matches /${expect.someMetaRegex}/`)
  }
  if (expect.metaNotRegex) {
    picks.forEach((pick, index) => {
      if (regexTest(expect.metaNotRegex, pick.meta)) failures.push(`pick[${index}] meta "${pick.meta}" matches forbidden /${expect.metaNotRegex}/`)
    })
  }
  if (expect.textNotRegex) {
    picks.forEach((pick, index) => {
      if (regexTest(expect.textNotRegex, pickText(pick))) failures.push(`pick[${index}] text matches forbidden /${expect.textNotRegex}/`)
    })
  }
  if (expect.minYear !== undefined) {
    picks.forEach((pick, index) => {
      if (Number(pick.year) < Number(expect.minYear)) failures.push(`pick[${index}] year ${pick.year} < ${expect.minYear}`)
    })
  }
  if (expect.maxYear !== undefined) {
    picks.forEach((pick, index) => {
      if (Number(pick.year) > Number(expect.maxYear)) failures.push(`pick[${index}] year ${pick.year} > ${expect.maxYear}`)
    })
  }
  if (expect.minDistinctMediums) {
    const distinct = new Set(picks.map((pick) => pick.medium))
    if (distinct.size < Number(expect.minDistinctMediums)) {
      failures.push(`only ${distinct.size} distinct media types (${[...distinct].join(',')})`)
    }
  }
  if (expect.noMixedAlbumSong) {
    const hasAlbum = picks.some((pick) => pick.medium === 'album')
    const hasSong = picks.some((pick) => pick.medium === 'song')
    if (hasAlbum && hasSong) failures.push('surprise mixed albums and songs')
  }
  if (expect.maxPerMedium) {
    const counts = new Map()
    picks.forEach((pick) => counts.set(pick.medium, (counts.get(pick.medium) || 0) + 1))
    for (const [medium, count] of counts) {
      if (count > Number(expect.maxPerMedium)) failures.push(`${count} picks in medium ${medium} > ${expect.maxPerMedium}`)
    }
  }
}

async function callDiscover(testCase) {
  const params = new URLSearchParams({
    intent: testCase.intent,
    mood: testCase.mood || 'custom',
    custom: testCase.mood ? (testCase.message || '') : testCase.message,
  })
  if (testCase.message) params.set('custom', testCase.message)
  if (testCase.format) params.set('format', testCase.format)
  if (testCase.weather) params.set('weather', testCase.weather)
  if (testCase.exclude) params.set('exclude', testCase.exclude)
  const started = Date.now()
  try {
    const response = await fetch(`${BASE}/api/discover?${params}`, {
      signal: AbortSignal.timeout(120000),
    })
    if (!response.ok) {
      return { data: { source: 'http-error', error: `HTTP ${response.status}` }, latencyMs: Date.now() - started }
    }
    return { data: await response.json(), latencyMs: Date.now() - started }
  } catch (error) {
    return { data: { source: 'network-error', error: String(error?.message || error) }, latencyMs: Date.now() - started }
  }
}

async function runCase(testCase) {
  const failures = []
  let result = null
  let attempts = 0
  const firstSources = []
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    attempts += 1
    result = await callDiscover(testCase)
    firstSources.push(result.data.source)
    if (result.data.source === 'engine') break
    // LLM rate limit / outage: retrying immediately just wastes quota.
    const code = result.data.error?.code || ''
    if (BLOCKED_CODES.has(code) || result.data.verification?.llmUnavailable) break
    if (attempt < RETRIES) await sleep(Math.max(DELAY_MS, 5000))
  }
  const data = result.data
  const errorCode = data.error?.code || ''
  const llmUnavailable = BLOCKED_CODES.has(errorCode) || Boolean(data.verification?.llmUnavailable)
  if (data.source !== 'engine') {
    failures.push(llmUnavailable
      ? `LLM unavailable/rate-limited (${errorCode || 'llm'})`
      : `source "${data.source}"${errorCode ? ` (${errorCode})` : ''}`)
  } else {
    checkInterp(data.interpretation, testCase.expect?.interp, failures)
    checkPicks(data, testCase.expect || {}, failures)
  }
  return {
    id: testCase.id,
    category: testCase.category,
    message: testCase.message,
    intent: testCase.intent,
    format: testCase.format || null,
    weather: testCase.weather || null,
    status: llmUnavailable ? 'BLOCKED' : (failures.length ? 'FAIL' : 'PASS'),
    attempts,
    sources: firstSources,
    latencyMs: result.latencyMs,
    interpretation: data.interpretation || null,
    verification: data.verification || null,
    picks: (data.picks || []).map((pick) => ({
      title: pick.title,
      medium: pick.medium,
      year: pick.year,
      meta: pick.meta,
      artist: pick.artist || undefined,
      tagline: pick.tagline,
    })),
    failures,
  }
}

function summarize(rows) {
  const passed = rows.filter((row) => row.status === 'PASS').length
  const failed = rows.filter((row) => row.status === 'FAIL').length
  const blocked = rows.filter((row) => row.status === 'BLOCKED').length
  const completed = passed + failed
  const byCategory = {}
  const bySource = {}
  for (const row of rows) {
    const cat = byCategory[row.category] || { total: 0, passed: 0, failed: 0, blocked: 0 }
    cat.total += 1
    if (row.status === 'PASS') cat.passed += 1
    else if (row.status === 'FAIL') cat.failed += 1
    else cat.blocked += 1
    byCategory[row.category] = cat
    const src = bySource[row.sources[row.sources.length - 1] || 'none'] || 0
    bySource[row.sources[row.sources.length - 1] || 'none'] = src + 1
  }
  const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b)
  const withVerification = rows.filter((row) => row.verification)
  const nominated = withVerification.reduce((sum, row) => sum + Number(row.verification.nominated || 0), 0)
  const verified = withVerification.reduce((sum, row) => sum + Number(row.verification.verified || 0), 0)
  const llmCalls = withVerification.reduce((sum, row) => sum + Number(row.verification.llmCalls || 0), 0)
  return {
    total: rows.length,
    completed,
    passed,
    failed,
    blocked,
    passRate: completed ? Math.round((passed / completed) * 1000) / 10 : 0,
    retried: rows.filter((row) => row.attempts > 1).length,
    avgLatencyMs: latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : 0,
    p95LatencyMs: latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0,
    verification: {
      measuredCases: withVerification.length,
      nominated,
      verified,
      rejected: nominated - verified,
      survivalRate: nominated ? Math.round((verified / nominated) * 1000) / 10 : null,
      llmCalls,
      singleRoundCases: withVerification.filter((row) => row.verification.rounds === 1).length,
      twoRoundCases: withVerification.filter((row) => row.verification.rounds >= 2).length,
    },
    byCategory,
    byFinalSource: bySource,
  }
}

const allCases = JSON.parse(await readFile(CASES_PATH, 'utf8'))
let priorRows = []
if (RESUME) {
  try {
    const previous = JSON.parse(await readFile(OUT, 'utf8'))
    // Keep completed cases (PASS and genuine FAIL); only re-run cases that
    // were blocked by a quota/outage so an hourly batch never repeats work.
    priorRows = (previous.rows || []).filter((row) => row.status === 'PASS' || row.status === 'FAIL')
  } catch { priorRows = [] }
}
const priorIds = new Set(priorRows.map((row) => row.id))
let cases = allCases
if (IDS) cases = cases.filter((testCase) => IDS.has(testCase.id))
if (CATEGORY) cases = cases.filter((testCase) => testCase.category === CATEGORY)
if (RESUME) cases = cases.filter((testCase) => !priorIds.has(testCase.id))
if (LIMIT > 0) cases = cases.slice(0, LIMIT)
const caseOrder = new Map(allCases.map((testCase, index) => [testCase.id, index]))
const mergedRows = () => [...priorRows, ...rows].sort((a, b) => caseOrder.get(a.id) - caseOrder.get(b.id))

console.log(`Running ${cases.length} cases against ${BASE} (delay ${DELAY_MS}ms, retries ${RETRIES}${RESUME ? `, resumed with ${priorRows.length} passed` : ''})`)
const rows = []
let blockedStreak = 0
for (let index = 0; index < cases.length; index += 1) {
  const testCase = cases[index]
  const row = await runCase(testCase)
  rows.push(row)
  const detail = row.status === 'FAIL' ? ` — ${row.failures.slice(0, 3).join('; ')}` : ''
  const verifyNote = row.verification ? ` verified ${row.verification.verified}/${row.verification.nominated} rounds=${row.verification.rounds}` : ''
  console.log(`[${String(index + 1).padStart(3, '0')}/${cases.length}] ${row.status} ${row.id} (${row.latencyMs}ms${row.attempts > 1 ? `, ${row.attempts} tries` : ''}${verifyNote}) ${row.picks.map((pick) => `${pick.title}${pick.artist ? ` — ${pick.artist}` : ''}`).join(' / ')}${detail}`)
  // Save incrementally so a long run can be inspected while still going.
  await mkdir(dirname(OUT), { recursive: true })
  const merged = mergedRows()
  await writeFile(OUT, JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, summary: summarize(merged), rows: merged }, null, 2))
  if (row.status === 'BLOCKED') {
    blockedStreak += 1
    if (blockedStreak >= 2) {
      console.log('\nPaused: LLM is rate-limited/unavailable (free-tier quota). Re-run later with the same command plus --resume to continue.')
      break
    }
  } else {
    blockedStreak = 0
  }
  if (index < cases.length - 1) await sleep(DELAY_MS)
}

const finalRows = mergedRows()
const summary = summarize(finalRows)
console.log(`\nSummary: ${summary.passed}/${summary.completed} completed passed (${summary.passRate}%), blocked ${summary.blocked}, retried ${summary.retried}, avg ${summary.avgLatencyMs}ms, p95 ${summary.p95LatencyMs}ms`)
console.log('Verification:', JSON.stringify(summary.verification))
console.log('By category:', JSON.stringify(summary.byCategory))
const failed = rows.filter((row) => row.status === 'FAIL')
if (failed.length) {
  console.log('\nFailures:')
  for (const row of failed) console.log(`- ${row.id} "${row.message}" [${row.intent}${row.format ? '/' + row.format : ''}]: ${row.failures.join('; ')}`)
}
console.log(`\nReport: ${OUT}`)
process.exit(0)
