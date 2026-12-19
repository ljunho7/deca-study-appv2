// Copies the DECA ACT role plays into the app (desktop Role Play tab).
//
// Sources (the "DECA Role play" folder, set ROLEPLAY_DIR to override):
//   output/json/*.json                official role plays, one file each
//   source/*.pdf, source/NEW/*.pdf    the official PDFs; each one's Judge's
//                                     Evaluation Form decides its rubric layout
//   new scenarios/json/*.json         AI-made practice scenarios
//   new scenarios/rubrics/*.json      rubric written for each practice scenario
//
// Output (committed):
//   public/roleplays/index.json       list for the library screen
//   public/roleplays/<rp_id>.json     full role play plus its rubric
//   data/roleplay_ids.json            every role play id ever published
//
// Role play ids are permanent: attempts are saved under them. The script
// fails (RETIRED ROLE PLAY IDS) if an id that was published before is missing,
// unless run with --accept-retired. It never runs on Vercel and never replaces
// the content with an empty set.
//
//   npm run sync-roleplays [-- --accept-retired]

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

if (process.env.VERCEL) { console.log('sync-roleplays: skipped on Vercel'); process.exit(0) }

const ROOT = process.env.ROLEPLAY_DIR || 'C:\\Users\\ljunh\\OneDrive\\Desktop\\claude\\DECA Role play'
const OUT = 'public/roleplays'
const IDS = 'data/roleplay_ids.json'
const ACCEPT_RETIRED = process.argv.includes('--accept-retired')
const today = new Date().toISOString().slice(0, 10)

const readDir = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : []

// ── Rubric layouts, copied from the official Judge's Evaluation Forms ──────
const LEVELS = {
  exceeds: 'Demonstrated the performance indicator in an extremely professional manner; greatly exceeds business standards; would rank in the top 10% of business personnel performing this performance indicator.',
  meets: 'Demonstrated the performance indicator in an acceptable and effective manner; meets at least minimal business standards; there would be no need for additional formalized training at this time; would rank in the 70-89th percentile.',
  below: 'Demonstrated the performance indicator with limited effectiveness; performance generally fell below minimal business standards; additional training would be required; would rank in the 50-69th percentile.',
  little: 'Demonstrated the performance indicator with little or no effectiveness; a great deal of formal training would be needed immediately; would rank in the 0-49th percentile.',
}
const B = (little, below, meets, exceeds) => ({ little, below, meets, exceeds })
const STD_SKILLS = [
  'Critical Thinking: Reason effectively and use systems thinking',
  'Problem Solving: Make judgments and decisions and solve problems',
  'Communication: Communicate clearly',
  'Creativity and Innovation: Show evidence of creativity',
]
const OVERALL = "Overall impression and responses to the judge's questions"

function officialRubric(format, rp) {
  const pis = rp.performance_indicators
  if (format === 'legacy16') return { format, items: [
    ...pis.map(label => ({ kind: 'pi', label, max: 16, bands: B([0, 5], [6, 9], [10, 13], [14, 16]) })),
    { kind: 'skill', label: 'Reason effectively, use systems thinking, make judgments and decisions, and solve problems', max: 10, bands: B([0, 3], [4, 6], [7, 8], [9, 10]) },
    { kind: 'overall', label: OVERALL, max: 10, bands: B([0, 3], [4, 6], [7, 8], [9, 10]) },
  ] }
  if (format === 'sample18') return { format, items: [
    ...pis.map(label => ({ kind: 'pi', label, max: 18, bands: B([0, 5], [6, 11], [12, 15], [16, 18]),
      criteria: { exceeds: `Very effectively: ${label.toLowerCase()}.`, meets: `Effectively: ${label.toLowerCase()}.`, below: `Adequately: ${label.toLowerCase()}.`, little: 'Attempts were inadequate, weak or incorrect.' } })),
    { kind: 'overall', label: OVERALL, max: 10, bands: B([0, 1], [2, 4], [5, 7], [8, 10]),
      criteria: { exceeds: "Demonstrated skills confidently and professionally; answered the judge's questions very effectively and thoroughly.", meets: "Demonstrated the specified skills; answered the judge's questions effectively.", below: "Demonstrated limited ability to link some skills; answered the judge's questions adequately.", little: "Demonstrated few skills; could not answer the judge's questions." } },
  ] }
  // modern14: every form from 2017 to 2026
  const skills = rp.century_skills?.length ? rp.century_skills : STD_SKILLS
  return { format: 'modern14', items: [
    ...pis.map(label => ({ kind: 'pi', label, max: 14, bands: B([0, 4], [5, 8], [9, 11], [12, 14]) })),
    ...skills.map(label => ({ kind: 'skill', label, max: 6, bands: B([0, 1], [2, 3], [4, 4], [5, 6]) })),
    { kind: 'overall', label: OVERALL, max: 6, bands: B([0, 1], [2, 3], [4, 4], [5, 6]) },
  ] }
}

function pdfFormat(file) {
  let text = ''
  try { text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
  const form = text.slice(Math.max(0, text.search(/JUDGE.S EVALUATION FORM/i)))
  if (/12-13-14/.test(form)) return 'modern14'
  if (/14-15-16/.test(form)) return 'legacy16'
  if (/16, 17, 18/.test(form)) return 'sample18'
  return null
}

function findPdf(name) {
  for (const dir of ['source', path.join('source', 'NEW')]) {
    const p = path.join(ROOT, dir, path.basename(name || ''))
    if (name && fs.existsSync(p)) return p
  }
  return null
}

// ── Build ─────────────────────────────────────────────────────────────────
const warnings = [], errors = []
const official = readDir(path.join(ROOT, 'output', 'json'))
const practice = readDir(path.join(ROOT, 'new scenarios', 'json'))
if (official.length + practice.length === 0) { console.error(`No role plays found under ${ROOT}. Nothing written.`); process.exit(1) }

const all = []
for (const rp of official) {
  const pdf = findPdf(rp.source_pdf)
  let format = pdf ? pdfFormat(pdf) : null
  if (!format) { format = 'modern14'; warnings.push(`${rp.rp_id}: rubric layout not found in ${pdf || rp.source_pdf || 'no PDF'}; using the 2017-2026 form`) }
  all.push({ ...rp, kind: 'official', rubric: { ...officialRubric(format, rp), source: `Judge's Evaluation Form in ${path.basename(rp.source_pdf || '')}` } })
}
for (const rp of practice) {
  const file = path.join(ROOT, 'new scenarios', 'rubrics', `${rp.rp_id}.json`)
  let rubric
  if (fs.existsSync(file)) {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'))
    const pis = r.items.filter(i => i.kind === 'pi').map(i => i.label)
    const sum = r.items.reduce((s, i) => s + i.max, 0)
    if (sum !== 100) errors.push(`${rp.rp_id}: rubric maxes add to ${sum}, not 100`)
    if (JSON.stringify(pis) !== JSON.stringify(rp.performance_indicators)) warnings.push(`${rp.rp_id}: rubric PI labels differ from the scenario's performance indicators`)
    rubric = { format: r.format || 'modern14', items: r.items, key_points: r.key_points || [], source: r.written_by || 'Rubric written for this practice scenario' }
  } else {
    warnings.push(`${rp.rp_id}: no rubric in new scenarios/rubrics; using the 2017-2026 form without scenario criteria`)
    rubric = { ...officialRubric('modern14', rp), source: 'Standard 2017-2026 Judge\'s Evaluation Form' }
  }
  all.push({ ...rp, kind: 'practice', rubric })
}

// Real ACT role plays have no "Exhibits" section: data tables are printed
// inside the participant's instructions. The converted files moved those
// tables into exhibits; mark each one so Test mode can show only the tables
// that add data the scenario text does not already contain (inside the
// scenario, with no "Exhibits" heading), and hide judge-only tables.
const words = (s) => String(s).toLowerCase().replace(/,/g, '').match(/[a-z]{3,}|\d+(\.\d+)?/g) || []
for (const rp of all) {
  const text = new Set(words(rp.scenario))
  // A "[Table ...]" / "[...: see exhibits]" marker, or text pointing to the
  // exhibits, means the tables are part of the sheet: always show them.
  const placeholder = /\[Table|\bexhibits?\b/i.test(rp.scenario)
  rp.exhibits = (rp.exhibits || []).map(e => {
    const cells = words((e.rows || []).flat().join(' '))
    const covered = cells.length ? cells.filter(w => text.has(w)).length / cells.length : 1
    return { ...e, judge_only: /judge|solution/i.test(e.title || ''), repeats_scenario: !placeholder && covered >= 0.8 }
  })
}

// Exhibits placed where the scenario mentions them. Each exhibit gets
// at_paragraph (index of the scenario paragraph, split on blank lines) when
// the text refers to it: "Exhibit A" / "Exhibits A and B", a
// "[Title: see exhibits]" or "[Table: ...]" marker, or a general "exhibits"
// mention. The app shows it right after that paragraph and drops the marker.
const PLACEHOLDER = /\[(?:Table[^\]]*|[^\]]*\bsee exhibits?)\]/gi
const unplaced = []
for (const rp of all) {
  const paras = String(rp.scenario || '').split(/\n{2,}/)
  const exs = rp.exhibits || []
  const lettersIn = (p) => {
    const out = new Set()
    for (const m of p.matchAll(/\bExhibits?\s+((?:[A-Z]\b(?:\s*,\s*|\s+and\s+|\s*;\s*Exhibit\s+)?)+)/g)) for (const L of m[1].match(/\b[A-Z]\b/g) || []) out.add(L)
    return out
  }
  const overlap = (a, b) => {
    const A = new Set(words(a)), B = words(b)
    return B.length ? B.filter(w => A.has(w)).length / B.length : 0
  }
  exs.forEach(e => { delete e.at_paragraph })
  // 1. Exhibit letters.
  exs.forEach(e => {
    const L = /^Exhibit\s+([A-Z])\b/i.exec(e.title || '')?.[1]?.toUpperCase()
    if (!L) return
    const i = paras.findIndex(p => lettersIn(p).has(L))
    if (i >= 0) e.at_paragraph = i
  })
  // 2. "[Title: see exhibits]" and "[Table: ...]" markers, best title/content match.
  paras.forEach((p, i) => {
    for (const m of p.match(PLACEHOLDER) || []) {
      const label = m.replace(/^\[|\]$/g, '').replace(/:?\s*see exhibits?$/i, '').replace(/^Table:?\s*/i, '')
      let best = null, bestScore = 0
      for (const e of exs) {
        if (e.at_paragraph != null || /judge|solution/i.test(e.title || '')) continue
        const s = Math.max(overlap(e.title || '', label), overlap(label + ' ' + (e.rows || []).flat().join(' '), e.title || ''))
        if (s > bestScore) { best = e; bestScore = s }
      }
      if (best && bestScore >= 0.5) best.at_paragraph = i
    }
  })
  // 3. A general mention ("shown in the exhibits", a marker nothing matched):
  //    remaining participant tables go after the first such paragraph.
  const generic = paras.findIndex(p => /\bexhibits?\b|\[Table/i.test(p))
  if (generic >= 0) exs.forEach(e => { if (e.at_paragraph == null && !/judge|solution/i.test(e.title || '')) e.at_paragraph = generic })
  // 4. Tables with data the text does not contain: after a "shown below" /
  //    "the following" paragraph, else after the paragraph they match best
  //    (never after the "You must" task list or the closing paragraph).
  const body = paras.map((p, i) => i).filter(i => i < paras.length - 1 && !/^\s*(You must|You will meet)/i.test(paras[i]))
  for (const e of exs) {
    if (e.at_paragraph != null || e.repeats_scenario || /judge|solution/i.test(e.title || '')) continue
    const below = body.find(i => /\b(shown|listed) below\b|\bthe following\b[^.]*:\s*$/i.test(paras[i]))
    if (below != null) { e.at_paragraph = below; continue }
    let best = null, bestScore = 0
    for (const i of body) { const s = overlap(paras[i], `${e.title} ${(e.rows || []).flat().join(' ')}`); if (s > bestScore) { best = i; bestScore = s } }
    if (best != null) e.at_paragraph = best
  }
  for (const e of exs) if (e.at_paragraph == null && !/judge|solution/i.test(e.title || '') && paras.some(p => /\bexhibits?\b|\[Table/i.test(p))) unplaced.push(`${rp.rp_id}: "${e.title}"`)
}
if (unplaced.length) warnings.push(`exhibits the scenario mentions but that could not be placed:\n    ${unplaced.join('\n    ')}`)

// Solution tables (DECA Role play/solution_tables/<rp_id>.json): debit/credit
// and accounting-equation tables shown inside each solution step, with the
// bullets, entries and calculations they replace hidden (nothing shown twice).
const near = (a, b) => Math.abs(a - b) < 0.005
for (const rp of all) {
  const file = path.join(ROOT, 'solution_tables', `${rp.rp_id}.json`)
  if (!fs.existsSync(file)) continue
  const t = JSON.parse(fs.readFileSync(file, 'utf8'))
  const tasks = rp.solution?.by_task || []
  for (const tk of t.tasks || []) {
    if (!tasks[tk.task_index]) { errors.push(`${rp.rp_id}: solution table for missing task ${tk.task_index}`); continue }
    for (const tb of tk.tables || []) {
      if (tb.type === 'journal') {
        const d = tb.lines.reduce((s, l) => s + (l.debit || 0), 0), c = tb.lines.reduce((s, l) => s + (l.credit || 0), 0)
        if (!near(d, c)) errors.push(`${rp.rp_id}: journal table "${tb.title}" does not balance (${d} vs ${c})`)
      } else if (tb.type === 'equation') {
        for (const r of tb.rows || []) if (!near(r.assets, r.liabilities + r.equity)) errors.push(`${rp.rp_id}: equation row "${r.label}" does not balance`)
      } else errors.push(`${rp.rp_id}: unknown table type ${tb.type}`)
    }
  }
  if ((rp.solution?.journal_entries || []).length && !t.covers_journal_entries) warnings.push(`${rp.rp_id}: solution tables do not cover the existing journal entries; they stay in their own block`)
  rp.solution = { ...rp.solution, tables: { tasks: t.tasks || [], covers_journal_entries: !!t.covers_journal_entries, hide_calculations: t.hide_calculations || [] } }
}

// Account categories ("Asset - Cash") for every journal line, from
// data/account_categories.json. An account missing there fails the sync.
const CATS = JSON.parse(fs.readFileSync('data/account_categories.json', 'utf8')).accounts
const tagLines = (rp, lines) => lines.map(l => {
  const category = CATS[String(l.account).trim()]
  if (!category) errors.push(`${rp.rp_id}: account "${l.account}" has no category; add it to data/account_categories.json`)
  return { ...l, category: category || null }
})
for (const rp of all) {
  const sol = rp.solution || {}
  if (sol.journal_entries) sol.journal_entries = sol.journal_entries.map(je => ({ ...je, lines: tagLines(rp, je.lines || []) }))
  for (const tk of sol.tables?.tasks || []) tk.tables = (tk.tables || []).map(tb => tb.type === 'journal' ? { ...tb, lines: tagLines(rp, tb.lines) } : tb)
}

for (const rp of all) {
  if (!rp.rp_id || !/^[\w-]+$/.test(rp.rp_id)) errors.push(`bad rp_id ${JSON.stringify(rp.rp_id)}`)
  const total = rp.rubric.items.reduce((s, i) => s + i.max, 0)
  if (total !== 100) errors.push(`${rp.rp_id}: rubric totals ${total}, not 100`)
}
const seen = new Set()
for (const rp of all) { if (seen.has(rp.rp_id)) errors.push(`duplicate rp_id ${rp.rp_id}`); seen.add(rp.rp_id) }

// ── Permanent ids ─────────────────────────────────────────────────────────
const reg = fs.existsSync(IDS) ? JSON.parse(fs.readFileSync(IDS, 'utf8')) : { ids: {} }
const retired = []
for (const [id, e] of Object.entries(reg.ids)) {
  if (seen.has(id)) { if (e.retired) { delete e.retired; warnings.push(`REVIVED ROLE PLAY ID ${id}`) } continue }
  if (!e.retired) { retired.push(`${id} "${e.title}"`); if (ACCEPT_RETIRED) e.retired = today }
}
if (retired.length && !ACCEPT_RETIRED) errors.push(`RETIRED ROLE PLAY IDS: these were published before and are now missing, so their attempt history would stop showing:\n  ${retired.join('\n  ')}\n  If intended, run: npm run sync-roleplays -- --accept-retired`)
for (const rp of all) reg.ids[rp.rp_id] = { ...(reg.ids[rp.rp_id] || { since: today }), title: rp.title }

// ── Cards for RP (role play concept cards) ────────────────────────────────
// Sources: DECA Role play/rp_cards/*.json (one file per batch). Cards are
// merged by id, checked, given a frequency tier and written to
// public/rpcards.json. Card ids are permanent (data/rpcard_ids.json).
//
// Frequency (1 to 3) counts only actual (official) role plays linked to the
// card (rp_ids of kind official). Practice scenarios never raise it, so a
// concept used only in practice scenarios is always 1.
//   3 (core):      linked to 3+ official role plays
//   2 (often):     linked to 1 or 2 official role plays
//   1 (sometimes): no official role play (practice only, or PI list only)
// practice and piTested are kept in evidence for display only.
const RPC_DIR = path.join(ROOT, 'rp_cards')
const RPC_IDS = 'data/rpcard_ids.json'
const rpcFiles = fs.existsSync(RPC_DIR) ? fs.readdirSync(RPC_DIR).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort() : []
// PI names (rp_cards/_pi_list.json, from the ACT PI workbook)
const piText = new Map((fs.existsSync(path.join(RPC_DIR, '_pi_list.json')) ? JSON.parse(fs.readFileSync(path.join(RPC_DIR, '_pi_list.json'), 'utf8')).pis : []).map(p => [p.code, p.text]))
for (const r of all) for (const l of r.pi_links || []) if (!piText.has(l.code)) piText.set(l.code, l.text)
const rpById = new Map(all.map(r => [r.rp_id, r]))
const piOfficial = new Map()   // PI code -> number of official role plays testing it
for (const r of all) if (r.kind === 'official') for (const p of new Set((r.pi_links || []).map(l => l.code))) piOfficial.set(p, (piOfficial.get(p) || 0) + 1)
const rpcards = new Map()
for (const f of rpcFiles) {
  const d = JSON.parse(fs.readFileSync(path.join(RPC_DIR, f), 'utf8'))
  for (const c of d.cards || []) {
    if (!/^rpc-[a-z0-9-]+$/.test(c.id || '')) { errors.push(`rp card ${f}: bad id ${c.id}`); continue }
    const prev = rpcards.get(c.id)
    if (prev) {   // same concept from two batches: keep one card, combine evidence
      prev.pi_codes = [...new Set([...prev.pi_codes, ...(c.pi_codes || [])])]
      prev.rp_ids = [...new Set([...prev.rp_ids, ...(c.rp_ids || [])])]
      prev.foundational = prev.foundational || !!c.foundational
      warnings.push(`rp card ${c.id} appears in more than one batch; merged (kept ${prev.batch})`)
      continue
    }
    rpcards.set(c.id, { ...c, batch: d.batch || f, pi_codes: [...new Set(c.pi_codes || [])], rp_ids: [...new Set(c.rp_ids || [])] })
  }
}
// rp_cards/_merge.json: { merge: [{ keep, drop: [...], reason }] } folds duplicate
// concepts written in different batches into one card (PIs and role plays combined).
const mergeFile = path.join(RPC_DIR, '_merge.json')
if (fs.existsSync(mergeFile)) {
  for (const m of JSON.parse(fs.readFileSync(mergeFile, 'utf8')).merge || []) {
    const keep = rpcards.get(m.keep)
    if (!keep) { errors.push(`rp card merge: keep id ${m.keep} not found`); continue }
    for (const id of m.drop || []) {
      const d = rpcards.get(id)
      if (!d) { warnings.push(`rp card merge: drop id ${id} not found (already merged?)`); continue }
      keep.pi_codes = [...new Set([...keep.pi_codes, ...d.pi_codes])]
      keep.rp_ids = [...new Set([...keep.rp_ids, ...d.rp_ids])]
      keep.foundational = keep.foundational || !!d.foundational
      rpcards.delete(id)
    }
  }
}
for (const c of rpcards.values()) {
  for (const k of ['term', 'area', 'core', 'detail']) if (!c[k] || (Array.isArray(c[k]) && !c[k].length)) errors.push(`rp card ${c.id}: missing ${k}`)
  // core, detail and mistakes are lists of keyword lines (one bullet each).
  for (const k of ['core', 'detail', 'mistakes']) if (c[k] && !Array.isArray(c[k])) warnings.push(`rp card ${c.id}: ${k} is a sentence, not a list of keyword lines`)
  c.rp_ids = c.rp_ids.filter(id => { if (rpById.has(id)) return true; warnings.push(`rp card ${c.id}: unknown role play ${id} dropped`); return false })
  const official = c.rp_ids.filter(id => rpById.get(id).kind === 'official').length
  const practice = c.rp_ids.length - official
  const piTested = Math.max(0, ...c.pi_codes.map(p => piOfficial.get(p) || 0))
  c.frequency = official >= 3 ? 3 : official >= 1 ? 2 : 1
  c.evidence = { official, practice, piTested }
  c.pis = c.pi_codes.map(code => ({ code, text: piText.get(code) || null }))
  c.examples = c.rp_ids.map(id => { const r = rpById.get(id); return { rp_id: id, kind: r.kind, level: r.level, year: r.year || null, title: r.title } })
    .sort((a, b) => (a.kind === b.kind ? (b.year || 0) - (a.year || 0) : a.kind === 'official' ? -1 : 1))
}
// permanent ids
const rpcReg = fs.existsSync(RPC_IDS) ? JSON.parse(fs.readFileSync(RPC_IDS, 'utf8')) : { ids: {} }
const rpcRetired = []
for (const [id, e] of Object.entries(rpcReg.ids)) {
  if (rpcards.has(id)) { if (e.retired) delete e.retired; continue }
  if (!e.retired) { rpcRetired.push(`${id} "${e.term}"`); if (ACCEPT_RETIRED) e.retired = today }
}
if (rpcRetired.length && !ACCEPT_RETIRED) errors.push(`RETIRED RP CARD IDS: these cards were published before and are now missing, so their study history would stop showing:\n  ${rpcRetired.join('\n  ')}\n  If intended, run: npm run sync-roleplays -- --accept-retired`)
for (const c of rpcards.values()) rpcReg.ids[c.id] = { ...(rpcReg.ids[c.id] || { since: today }), term: c.term }

if (errors.length) { console.error(`\n✗ sync-roleplays failed\n  ${errors.join('\n  ')}\n`); process.exit(1) }

// ── Write ─────────────────────────────────────────────────────────────────
const writeIfChanged = (file, obj) => {
  const text = JSON.stringify(obj) + '\n'
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text)
}
fs.mkdirSync(OUT, { recursive: true })
const order = (rp) => [rp.kind === 'official' ? 0 : 1, -(rp.year || 0), rp.rp_id]
all.sort((a, b) => { const x = order(a), y = order(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0 })
for (const rp of all) writeIfChanged(path.join(OUT, `${rp.rp_id}.json`), rp)
// Remove files for role plays no longer published (their ids stay in the registry).
for (const f of fs.readdirSync(OUT)) if (f !== 'index.json' && f.endsWith('.json') && !seen.has(f.slice(0, -5))) fs.unlinkSync(path.join(OUT, f))
// Key terms under each title in the library: at most 10, and only concepts that
// have a Cards for RP card linked to this role play (never new terms). Ranked by
// how much of the card's name appears in the role play's title (x3), its own key
// concepts (x2) and its tasks (x1), with the card's frequency as a small tiebreak.
const KT_STOP = new Set('a an the of and or in on for to vs versus with by from its how why what when your our their is are be as at into per new using use used'.split(' '))
const ktWords = (s) => String(s || '').toLowerCase().replace(/\(([^)]*)\)/g, ' $1 ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
  .filter(w => w.length > 2 && !KT_STOP.has(w)).map(w => w.replace(/ies$/, 'y').replace(/s$/, ''))
const ktHas = (set, x) => set.has(x) || (x.length >= 5 && [...set].some(y => y.length >= 5 && y.slice(0, 6) === x.slice(0, 6)))
// Cards whose names are too generic or descriptive to be a key term (for example
// "Keeping a business financially sustainable") are listed in
// rp_cards/_keyterm_exclude.json ({ exclude: [card ids] }). They stay in Cards for
// RP; they are only left out of these tags.
const KT_EXCLUDE = (() => {
  const f = path.join(RPC_DIR, '_keyterm_exclude.json')
  if (!fs.existsSync(f)) return new Set()
  const ids = JSON.parse(fs.readFileSync(f, 'utf8')).exclude || []
  for (const id of ids) if (!rpcards.has(id)) warnings.push(`_keyterm_exclude.json: unknown card ${id}`)
  return new Set(ids)
})()
function keyTerms(rp) {
  const title = new Set(ktWords(rp.title)), kc = new Set((rp.key_concepts || []).flatMap(k => ktWords(k.term))), tasks = new Set(ktWords((rp.tasks || []).join(' ')))
  return [...rpcards.values()].filter(c => c.rp_ids.includes(rp.rp_id) && !KT_EXCLUDE.has(c.id)).map(c => {
    const w = [...new Set(ktWords(c.term))]
    const hit = (set) => w.length ? w.filter(x => ktHas(set, x)).length / w.length : 0
    return { term: c.term, score: 3 * hit(title) + 2 * hit(kc) + hit(tasks) + 0.15 * (c.frequency || 0) }
  }).sort((a, b) => b.score - a.score || a.term.localeCompare(b.term)).slice(0, 10).map(x => x.term)
}
writeIfChanged(path.join(OUT, 'index.json'), {
  synced: today,
  roleplays: all.map(rp => ({
    rp_id: rp.rp_id, kind: rp.kind, title: rp.title, level: rp.level, year: rp.year, event: rp.event_number,
    area: rp.instructional_area, difficulty: rp.difficulty?.score ?? null, participant_role: rp.participant_role,
    pis: rp.performance_indicators, rubric: rp.rubric.format,
    terms: keyTerms(rp),
  })),
})
if (rpcards.size) {
  const order = { 'Financial Analysis': 0, 'Professional Development': 1 }
  const list = [...rpcards.values()].sort((a, b) => (order[a.area] ?? 2) - (order[b.area] ?? 2) || String(a.group).localeCompare(String(b.group)) || b.frequency - a.frequency || a.term.localeCompare(b.term))
    .map(({ batch, ...c }) => c)
  writeIfChanged('public/rpcards.json', { synced: today, cards: list })
  writeIfChanged(RPC_IDS, { _readme: 'Written by scripts/sync-roleplays.mjs. Every Cards for RP id ever published. Do not edit; never delete entries.', ids: Object.fromEntries(Object.keys(rpcReg.ids).sort().map(k => [k, rpcReg.ids[k]])) })
}
const sorted = Object.fromEntries(Object.keys(reg.ids).sort().map(k => [k, reg.ids[k]]))
writeIfChanged(IDS, { _readme: 'Written by scripts/sync-roleplays.mjs. Every role play id ever published. Do not edit; never delete entries.', ids: sorted })

const count = (k) => all.filter(r => r.kind === k).length
const formats = all.reduce((m, r) => (m[r.rubric.format] = (m[r.rubric.format] || 0) + 1, m), {})
if (rpcards.size) { const t = [1, 2, 3].map(n => [...rpcards.values()].filter(x => x.frequency === n).length); console.log(`Cards for RP: ${rpcards.size} (frequency 3: ${t[2]}, 2: ${t[1]}, 1: ${t[0]}).`) }
console.log(`✓ ${all.length} role plays synced (${count('official')} official, ${count('practice')} practice). Rubric layouts: ${JSON.stringify(formats)}.`)
if (retired.length) console.log(`RETIRED ROLE PLAY IDS (recorded ${today}):\n  ${retired.join('\n  ')}`)
if (warnings.length) console.log(`Warnings:\n  ${warnings.join('\n  ')}`)
