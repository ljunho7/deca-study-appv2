import { useState, useEffect } from 'react'
import { getProgress } from '../lib/storage.js'
import { cardStatus, questionStatus } from '../lib/review.js'
import { usageByDay, dayKey } from '../lib/usage.js'
import PerformanceDetail from './PerformanceDetail.jsx'
import { loadRpCards, rpStatus } from '../desktop/rpcardsData.js'
import { attemptsFor } from '../lib/attempts.js'
import { rpStudyByDay } from '../lib/rpstudy.js'

// Read only view of another student's progress, shown on the Debug account's
// Profile. Reads the same server copy the student's devices sync to.

const fmtTime = (sec) => {
  const m = Math.round((sec || 0) / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}
const ago = (iso) => {
  if (!iso) return 'never'
  const min = Math.round((Date.now() - new Date(iso)) / 60000)
  if (min < 2) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`
  return new Date(iso).toLocaleDateString()
}

const Stat = ({ label, val, color = 'text-on-surface' }) => (
  <div className="bg-surface-container-low rounded-xl py-2.5 px-1 text-center">
    <p className="text-[9px] font-bold uppercase tracking-wide text-outline mb-0.5">{label}</p>
    <p className={`text-lg font-extrabold ${color}`}>{val}</p>
  </div>
)
const pctColor = (p) => p >= 75 ? 'text-secondary' : p >= 60 ? 'text-tertiary-container' : 'text-error'
const scoreColor = (a) => a?.grade ? pctColor(a.grade.total) : 'text-outline'
const Section = ({ title, children }) => (
  <div className="px-5 py-3.5 border-b border-surface-container last:border-0">
    <p className="text-[10px] font-bold uppercase tracking-widest text-outline mb-2">{title}</p>
    {children}
  </div>
)

// Cards for RP (desktop tab): studied / known overall, for core cards, and the
// weakest topic groups. Read only, like everything in this panel.
function RpCardsSummary({ prog }) {
  const [data, setData] = useState(null)
  useEffect(() => { loadRpCards().then(setData).catch(() => {}) }, [])
  if (!data?.cards.length) return null
  const rp = prog?.rpcards || {}
  const studied = (list) => list.filter(c => (rp[c.id]?.reviews || 0) > 0)
  const known = (list) => list.filter(c => rpStatus(rp[c.id]) === 'known')
  const core = data.cards.filter(c => c.frequency === 3)
  const groups = [...new Set(data.cards.map(c => c.group))].map(g => {
    const list = data.cards.filter(c => c.group === g), st = studied(list)
    return { g, total: list.length, studied: st.length, known: known(list).length }
  }).filter(x => x.studied >= 3).sort((a, b) => a.known / a.studied - b.known / b.studied).slice(0, 3)
  return (
    <Section title={`Cards for RP · ${studied(data.cards).length} of ${data.cards.length} studied`}>
      <div className="grid grid-cols-3 gap-1.5">
        <Stat label="Known" val={known(data.cards).length} color="text-secondary" />
        <Stat label="★★★ core studied" val={`${studied(core).length}/${core.length}`} />
        <Stat label="★★★ core known" val={known(core).length} color="text-secondary" />
      </div>
      {groups.length > 0 && <p className="text-[11px] text-on-surface-variant mt-2">Weakest groups: {groups.map(x => `${x.g} (${x.known}/${x.studied} known)`).join(', ')}</p>}
    </Section>
  )
}

// One day of activity, opened by tapping a bar in the usage chart. The record
// keeps only the latest answer time per card or question, so an item counts
// on the day it was last studied. Usage time is exact per day.
function DayDetail({ day, prog, questions, onClose, admin = false, rpTitles = {} }) {
  const onDay = (t) => t && dayKey(new Date(t)) === day
  const isNew = (id) => String(id).startsWith('NF')
  const fc = prog?.flashcards || {}, qp = prog?.questions || {}, rp = prog?.rpcards || {}
  // Answered by the student that day (cascade "review" flags are counted apart).
  const cardsDay = Object.entries(fc).filter(([, e]) => onDay(e.lastReviewed))
  const cStudied = cardsDay.filter(([, e]) => e.status === 'known' || e.status === 'forgot')
  const cFlagged = cardsDay.filter(([, e]) => e.status === 'review').length
  const qDay = Object.entries(qp).filter(([, e]) => onDay(e.last))
  const qAnswered = qDay.filter(([, e]) => e.status !== 'review')
  const qFlagged = qDay.length - qAnswered.length
  const right = (list) => list.filter(([, e]) => e.status === 'easy' || e.status === 'hard').length
  const split = (list) => [list.filter(([id]) => !isNew(id)), list.filter(([id]) => isNew(id))]
  const [cMain, cNew] = split(cStudied), [qMain, qNew] = split(qAnswered)
  const known = (list) => list.filter(([, e]) => e.status === 'known').length
  // Exam questions by category (main bank), weakest first.
  const qById = new Map((questions || []).map(q => [String(q.id), q]))
  const byCat = {}
  for (const [id, e] of qMain) {
    const cat = qById.get(id)?.category || 'Other'
    byCat[cat] ||= { n: 0, right: 0 }
    byCat[cat].n++; if (e.status === 'easy' || e.status === 'hard') byCat[cat].right++
  }
  const cats = Object.entries(byCat).sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n)
  const rpDay = Object.entries(rp).filter(([, e]) => onDay(e.lastReviewed))
  const usage = usageByDay(prog?.usage)[day] || 0
  const pct = (a, b) => b ? ` (${Math.round(a / b * 100)}% right)` : ''
  const Row = ({ label, children }) => <p className="text-xs text-on-surface py-0.5"><span className="font-semibold text-on-surface-variant">{label}:</span> {children}</p>
  // Debug only: role play Self study time and tests taken that day.
  const studyDay = admin ? Object.entries(rpStudyByDay(prog?.rpstudy)[day] || {}).sort((a, b) => b[1] - a[1]) : []
  // Completion time = presentation start (at) + how long it ran; earliest first.
  const doneAt = (a) => new Date(new Date(a.at).getTime() + (a.duration || 0) * 1000)
  const testsDay = admin ? attemptsFor(prog?.roleplays).filter(a => onDay(a.at)).sort((x, y) => doneAt(x) - doneAt(y)) : []
  const nothing = !usage && !cStudied.length && !qAnswered.length && !rpDay.length && !studyDay.length && !testsDay.length

  return (
    <div className="mt-3 bg-surface-container-low rounded-xl p-3">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-xs font-black text-on-surface">{new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</p>
        <button onClick={onClose} className="text-[11px] font-bold text-primary">Close</button>
      </div>
      {nothing ? <p className="text-xs text-on-surface-variant">No activity this day.</p> : (
        <>
          <Row label="Usage">{fmtTime(usage)}</Row>
          {cMain.length > 0 && <Row label="Cards">{cMain.length} studied, {known(cMain)} known, {cMain.length - known(cMain)} forgot</Row>}
          {cNew.length > 0 && <Row label="New cards">{cNew.length} studied, {known(cNew)} known, {cNew.length - known(cNew)} forgot</Row>}
          {qMain.length > 0 && <Row label="Exam">{qMain.length} answered{pct(right(qMain), qMain.length)}</Row>}
          {qNew.length > 0 && <Row label="New exam">{qNew.length} answered{pct(right(qNew), qNew.length)}</Row>}
          {rpDay.length > 0 && <Row label="Cards for RP">{rpDay.length} studied, {rpDay.filter(([, e]) => e.status === 'known').length} known</Row>}
          {(cFlagged > 0 || qFlagged > 0) && <Row label="Flagged for review">{cFlagged} cards, {qFlagged} questions (from linked answers)</Row>}
          {cats.length > 0 && (
            <div className="mt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-outline mb-0.5">Exam by category</p>
              {cats.map(([c, v]) => (
                <p key={c} className="text-xs flex justify-between gap-2"><span className="truncate">{c}</span><span className={`font-bold whitespace-nowrap ${v.right / v.n >= 0.75 ? 'text-secondary' : v.right / v.n >= 0.6 ? 'text-tertiary-container' : 'text-error'}`}>{v.right}/{v.n}</span></p>
              ))}
            </div>
          )}
          {studyDay.length > 0 && (
            <div className="mt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-outline mb-0.5">Role play Self study</p>
              {studyDay.map(([id, sec]) => <p key={id} className="text-xs flex justify-between gap-2"><span className="truncate">{rpTitles[id] || id}</span><span className="font-bold whitespace-nowrap">{fmtTime(sec)}</span></p>)}
            </div>
          )}
          {testsDay.length > 0 && (
            <div className="mt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-outline mb-0.5">Role play tests (time finished)</p>
              {testsDay.map(a => <p key={a.id} className="text-xs flex justify-between gap-2"><span className="text-on-surface-variant tabular-nums whitespace-nowrap w-16">{doneAt(a).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span><span className="truncate flex-1" title={a.title}>{a.title}</span><span className={`font-bold whitespace-nowrap ${scoreColor(a)}`}>{a.grade ? `${a.grade.total}/100` : 'not scored'}</span></p>)}
            </div>
          )}
          <p className="text-[10px] text-outline mt-2">Cards and questions count on the day they were last studied.</p>
        </>
      )}
    </div>
  )
}

// Debug only: one row per day for the last 14 days. Tap a row to open that day.
function DailyStats({ prog, questions, rpTitles }) {
  const [open, setOpen] = useState(null)
  const usage = usageByDay(prog?.usage), study = rpStudyByDay(prog?.rpstudy)
  const fc = Object.values(prog?.flashcards || {}), qp = Object.values(prog?.questions || {}), rc = Object.values(prog?.rpcards || {})
  const tests = attemptsFor(prog?.roleplays)
  const rows = [...Array(14)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - i)
    const key = dayKey(d), on = (t) => t && dayKey(new Date(t)) === key
    const qs = qp.filter(e => on(e.last) && e.status !== 'review')
    const right = qs.filter(e => e.status === 'easy' || e.status === 'hard').length
    const t = tests.filter(a => on(a.at) && a.grade)
    return {
      key, d, usage: usage[key] || 0,
      cards: fc.filter(e => on(e.lastReviewed) && (e.status === 'known' || e.status === 'forgot')).length,
      qs: qs.length, pct: qs.length ? Math.round(right / qs.length * 100) : null,
      rpcards: rc.filter(e => on(e.lastReviewed)).length,
      study: Object.values(study[key] || {}).reduce((s, x) => s + x, 0),
      tests: t.map(a => a.grade.total),
    }
  })
  const td = 'px-1.5 py-1.5 text-right tabular-nums'
  return (
    <Section title="Daily stats · last 14 days">
      <table className="w-full text-xs">
        <thead><tr className="text-[9px] uppercase tracking-wide text-outline">
          <th className="text-left px-1.5 pb-1 font-bold">Day</th><th className={`${td} font-bold`}>Time</th><th className={`${td} font-bold`}>Cards</th>
          <th className={`${td} font-bold`}>Exam Qs</th><th className={`${td} font-bold`}>RP cards</th><th className={`${td} font-bold`}>RP study</th><th className={`${td} font-bold`}>RP tests</th>
        </tr></thead>
        <tbody>
          {rows.map(r => {
            const empty = !r.usage && !r.cards && !r.qs && !r.rpcards && !r.study && !r.tests.length
            return (
              <tr key={r.key} onClick={() => setOpen(open === r.key ? null : r.key)}
                className={`border-t border-surface-container cursor-pointer hover:bg-surface-container-low ${open === r.key ? 'bg-primary/5' : ''} ${empty ? 'text-outline' : ''}`}>
                <td className="px-1.5 py-1.5 whitespace-nowrap font-semibold">{r.d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                <td className={td}>{r.usage ? fmtTime(r.usage) : '·'}</td>
                <td className={td}>{r.cards || '·'}</td>
                <td className={td}>{r.qs ? <>{r.qs} <span className={pctColor(r.pct)}>{r.pct}%</span></> : '·'}</td>
                <td className={td}>{r.rpcards || '·'}</td>
                <td className={td}>{r.study ? fmtTime(r.study) : '·'}</td>
                <td className={td}>{r.tests.length ? r.tests.join(', ') : '·'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {open && <DayDetail day={open} prog={prog} questions={questions} admin rpTitles={rpTitles} onClose={() => setOpen(null)} />}
      <p className="text-[10px] text-outline mt-1.5">Tap a day for details. Cards and questions count on the day they were last studied. RP study is time in Role Play Self study (counted from Dec 18, 2026). RP tests shows each test's score out of 100.</p>
    </Section>
  )
}

// Debug only: role play tests (with rubric scores) and Self study time.
function RolePlayPerformance({ prog, rpTitles }) {
  const [open, setOpen] = useState(null)
  const all = attemptsFor(prog?.roleplays)
  const real = all.filter(a => a.grade && (a.duration == null || a.duration >= 60))   // under 60 s = microphone check
  const last5 = real.slice(0, 5)
  const avg = last5.length ? Math.round(last5.reduce((s, a) => s + a.grade.total, 0) / last5.length) : null
  const best = real.length ? Math.max(...real.map(a => a.grade.total)) : null
  const byRp = {}
  for (const rps of Object.values(rpStudyByDay(prog?.rpstudy))) for (const [id, sec] of Object.entries(rps)) byRp[id] = (byRp[id] || 0) + sec
  const studyList = Object.entries(byRp).sort((a, b) => b[1] - a[1])
  const studyTotal = studyList.reduce((s, [, x]) => s + x, 0)
  const mmss = (s) => s == null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
  return (
    <Section title={`Role play · ${real.length} test${real.length === 1 ? '' : 's'}`}>
      <div className="grid grid-cols-4 gap-1.5 mb-3">
        <Stat label="Tests" val={real.length} />
        <Stat label="Last 5 avg" val={avg != null ? avg : 'n/a'} color={avg == null ? 'text-on-surface' : pctColor(avg)} />
        <Stat label="Best" val={best != null ? best : 'n/a'} color={best == null ? 'text-on-surface' : pctColor(best)} />
        <Stat label="Self study" val={fmtTime(studyTotal)} />
      </div>
      {all.length === 0 && <p className="text-xs text-on-surface-variant">No role play tests yet (desktop only).</p>}
      {all.map(a => {
        const mic = a.duration != null && a.duration < 60
        return (
          <div key={a.id} className="border-t border-surface-container first:border-0">
            <button onClick={() => setOpen(open === a.id ? null : a.id)} className={`w-full flex items-center gap-2 py-1.5 text-left ${mic ? 'text-outline' : ''}`}>
              <span className="text-[11px] text-on-surface-variant whitespace-nowrap w-16">{new Date(a.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
              <span className="flex-1 text-xs truncate" title={a.title}>{a.title}</span>
              <span className="text-[11px] text-on-surface-variant whitespace-nowrap">{mic ? 'mic check' : mmss(a.duration)}</span>
              <span className={`text-sm font-black w-12 text-right ${mic ? '' : scoreColor(a)}`}>{a.grade ? a.grade.total : 'n/a'}</span>
            </button>
            {open === a.id && a.grade && (
              <div className="bg-surface-container-low rounded-xl p-3 mb-2 space-y-1">
                {a.grade.items.map((it, i) => (
                  <p key={i} className="text-xs flex justify-between gap-2">
                    <span className="truncate">{i + 1}. {it.label}</span>
                    <span className={`font-bold whitespace-nowrap ${pctColor(it.score / it.max * 100)}`}>{it.score}/{it.max}</span>
                  </p>
                ))}
                {a.grade.summary && <p className="text-[11px] text-on-surface-variant pt-1">{a.grade.summary}</p>}
              </div>
            )}
          </div>
        )
      })}
      {studyList.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-outline mb-0.5">Self study time by role play</p>
          {studyList.slice(0, 8).map(([id, sec]) => <p key={id} className="text-xs flex justify-between gap-2 py-0.5"><span className="truncate">{rpTitles[id] || id}</span><span className="font-bold whitespace-nowrap">{fmtTime(sec)}</span></p>)}
        </div>
      )}
      <p className="text-[10px] text-outline mt-2">Tap a test for its rubric scores. Tests under 60 seconds are microphone checks and are not counted. Self study time is counted from Dec 18, 2026. Scores by rubric part are under Performance detail, Role play.</p>
    </Section>
  )
}

// New cards / New exam (our own 2026-27 practice content, ids NF27-...).
function NewContentSummary({ prog }) {
  const [d, setD] = useState(null)
  useEffect(() => {
    Promise.all([fetch('/new_flashcards.json').then(r => r.json()), fetch('/new_questions.json').then(r => r.json())])
      .then(([cards, questions]) => setD({ cards, questions })).catch(() => {})
  }, [])
  if (!d) return null
  const fc = prog?.flashcards || {}, qp = prog?.questions || {}
  const studied = d.cards.filter(c => (fc[c.id]?.reviews || 0) > 0).length
  const known = d.cards.filter(c => cardStatus(fc[c.id]) === 'known').length
  const answered = d.questions.filter(q => questionStatus(qp[q.id]) !== 'new')
  const att = answered.reduce((s, q) => s + (qp[q.id].attempts || 0), 0), cor = answered.reduce((s, q) => s + (qp[q.id].correct || 0), 0)
  return (
    <Section title="New cards and New exam">
      <div className="grid grid-cols-4 gap-1.5">
        <Stat label="Cards studied" val={`${studied}/${d.cards.length}`} />
        <Stat label="Cards known" val={known} color="text-secondary" />
        <Stat label="Qs answered" val={`${answered.length}/${d.questions.length}`} />
        <Stat label="Correct" val={att ? `${Math.round(cor / att * 100)}%` : 'n/a'} color="text-secondary" />
      </div>
    </Section>
  )
}

// self: the student's own Profile. It reads this device's copy of the record
// (the freshest; it is synced to the server) and shows no Debug-only controls.
export default function StudentProgress({ student, cards, questions, onViewAs, self = false }) {
  const [prog, setProg]   = useState(null)
  const [state, setState] = useState('loading')   // loading | ok | error
  const [error, setError] = useState('')
  const [day, setDay]     = useState(null)    // day picked in the usage chart (YYYY-MM-DD)

  async function load() {
    setState('loading')
    try {
      let local = null
      if (self) { try { local = JSON.parse(localStorage.getItem(`deca_progress_${student.key}`) || 'null') } catch {} }
      setProg(local || await getProgress(student.key)); setState('ok')
    }
    catch (e) { setError(e.message || 'Could not load'); setState('error') }
  }
  useEffect(() => { load() }, [student.key])
  // Role play titles for the Debug-only role play lists.
  const [rpTitles, setRpTitles] = useState({})
  useEffect(() => {
    if (self) return
    fetch('/roleplays/index.json').then(r => r.json()).then(d => setRpTitles(Object.fromEntries((d.roleplays || []).map(r => [r.rp_id, r.title])))).catch(() => {})
  }, [self])

  const fc = prog?.flashcards || {}, qp = prog?.questions || {}
  const cardList = cards || [], qList = questions || []
  const cCount = (st) => cardList.filter(c => cardStatus(fc[c.id]) === st).length
  const qCount = (st) => qList.filter(q => questionStatus(qp[q.id]) === st).length
  const marked = (kind, list) => list.filter(x => prog?.bookmarks?.[kind]?.[x.id]?.on).length
  const cKnown = cCount('known')
  // Studied = answered by the student; cascade-only "review" entries are not studied.
  const cStudied = cardList.filter(c => (fc[c.id]?.reviews || 0) > 0).length
  const attempts = Object.values(qp).reduce((s, e) => s + (e.attempts || 0), 0)
  const correct  = Object.values(qp).reduce((s, e) => s + (e.correct || 0), 0)

  // Usage and activity for the last 7 days (oldest first).
  const byDay = usageByDay(prog?.usage)
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d })
  const week = days.map(d => ({ d, key: dayKey(d), sec: byDay[dayKey(d)] || 0 }))
  const weekSec = week.reduce((s, x) => s + x.sec, 0)
  const allSec = Object.values(byDay).reduce((s, x) => s + x, 0)
  const maxSec = Math.max(60, ...week.map(x => x.sec))
  const since = Date.now() - 7 * 864e5
  const cardsWeek = Object.values(fc).filter(e => (e.lastReviewed || 0) >= since).length
  const qWeek = Object.values(qp).filter(e => (e.last || 0) >= since).length


  return (
    <div className="bg-surface-container-lowest rounded-2xl overflow-hidden shadow-[0px_2px_8px_rgba(26,27,33,0.04)]">
      <div className="px-5 py-3.5 border-b border-surface-container flex items-center justify-between">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.12em] text-on-surface-variant">{self ? 'My progress' : `${student.name}'s progress`}</p>
          {state === 'ok' && <p className="text-[11px] text-on-surface-variant mt-0.5">Last active {ago(prog?.lastActive)}</p>}
        </div>
        <div className="flex items-center gap-3">
        {onViewAs && (
          <button onClick={() => onViewAs(student)} className="text-xs font-bold text-primary flex items-center gap-1 active:opacity-70">
            <span className="material-symbols-outlined text-[18px]">visibility</span>View as {student.name}
          </button>
        )}
        <button onClick={load} aria-label={`Refresh ${student.name}'s progress`} className="text-primary active:opacity-70 flex items-center">
          <span className={`material-symbols-outlined text-[20px] ${state === 'loading' ? 'animate-spin' : ''}`}>refresh</span>
        </button>
        </div>
      </div>

      {state === 'error' && <p className="px-5 py-3.5 text-xs text-error">Could not load progress ({error}).</p>}
      {state === 'loading' && !prog && <p className="px-5 py-3.5 text-xs text-on-surface-variant">Loading…</p>}

      {prog && (
        <>
          <Section title="Usage time">
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              <Stat label="Today" val={fmtTime(byDay[dayKey()])} />
              <Stat label="7 days" val={fmtTime(weekSec)} />
              <Stat label="All time" val={fmtTime(allSec)} />
            </div>
            {/* Tap a bar to see that day only. */}
            <div className="flex items-end gap-1.5 h-16">
              {week.map(x => (
                <button key={x.key} onClick={() => setDay(day === x.key ? null : x.key)} aria-label={`Show ${x.key}`}
                  className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer" title={`${x.key}: ${fmtTime(x.sec)}`}>
                  <div className={`w-full rounded-t ${day === x.key ? 'bg-secondary' : 'bg-primary/80'}`} style={{ height: `${Math.max(x.sec ? 6 : 2, x.sec / maxSec * 100)}%`, opacity: x.sec || day === x.key ? 1 : 0.2 }} />
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 mt-1">
              {week.map(x => <span key={x.key} className={`flex-1 text-center text-[9px] ${day === x.key ? 'text-secondary font-bold' : 'text-outline'}`}>{x.d.toLocaleDateString('en-US', { weekday: 'narrow' })}</span>)}
            </div>
            {day ? <DayDetail day={day} prog={prog} questions={qList} admin={!self} rpTitles={rpTitles} onClose={() => setDay(null)} />
              : <p className="text-[11px] text-outline mt-1.5">Tap a bar to see that day.</p>}
            {!allSec && <p className="text-[11px] text-on-surface-variant mt-2">Usage time is counted from Sept 29, 2026 on, while the app is open and in use.</p>}
            <p className="text-[11px] text-on-surface-variant mt-2">Last 7 days: {cardsWeek} cards and {qWeek} questions studied.</p>
          </Section>

          {!self && <DailyStats prog={prog} questions={qList} rpTitles={rpTitles} />}

          <Section title={`Flashcards · ${cStudied} of ${cardList.length} studied · ★ ${marked('cards', cardList)}`}>
            <div className="grid grid-cols-4 gap-1.5">
              <Stat label="Known"  val={cKnown}            color="text-secondary" />
              <Stat label="Review" val={cCount('review')}  color="text-violet-700" />
              <Stat label="Forgot" val={cCount('forgot')}  color="text-error" />
              <Stat label="New"    val={cCount('new')} />
            </div>
          </Section>

          <Section title={`Exam questions · ${qList.length - qCount('new')} of ${qList.length} answered${attempts ? ` · ${Math.round(correct / attempts * 100)}% correct` : ''} · ★ ${marked('questions', qList)}`}>
            <div className="grid grid-cols-5 gap-1.5">
              <Stat label="Easy"      val={qCount('easy')}      color="text-secondary" />
              <Stat label="Hard"      val={qCount('hard')}      color="text-tertiary-container" />
              <Stat label="Incorrect" val={qCount('incorrect')} color="text-error" />
              <Stat label="Review"    val={qCount('review')}    color="text-violet-700" />
              <Stat label="New"       val={qCount('new')} />
            </div>
          </Section>

          <NewContentSummary prog={prog} />

          <RpCardsSummary prog={prog} />

          {!self && <RolePlayPerformance prog={prog} rpTitles={rpTitles} />}

          <Section title="Performance detail">
            <PerformanceDetail prog={prog} cards={cardList} questions={qList} />
          </Section>

        </>
      )}
    </div>
  )
}
