import { saveProgress, isViewKey } from './storage.js'
import { dayKey } from './usage.js'

// Role play Self study time (desktop). While a role play is open in Self study,
// the page is visible and the student has touched, typed or scrolled in the
// last 2 minutes, every 15 s is added to that role play for today.
// Stored in the progress record as rpstudy[deviceId][YYYY-MM-DD][rp_id] = seconds,
// counted from Dec 18, 2026. Merging keeps the larger number per device, day
// and role play (like usage), so devices never overwrite each other.
// Never runs in view-as mode.

const TICK = 15, IDLE = 120, PUSH_EVERY = 300

export function mergeRpStudy(a = {}, b = {}) {
  const out = {}
  for (const src of [a, b]) {
    for (const [dev, days] of Object.entries(src || {})) {
      out[dev] ||= {}
      for (const [day, rps] of Object.entries(days || {})) {
        out[dev][day] ||= {}
        for (const [rp, sec] of Object.entries(rps || {})) out[dev][day][rp] = Math.max(out[dev][day][rp] || 0, sec || 0)
      }
    }
  }
  return out
}

// { day: { rp_id: seconds } } summed over devices.
export function rpStudyByDay(rpstudy = {}) {
  const out = {}
  for (const days of Object.values(rpstudy || {})) {
    for (const [day, rps] of Object.entries(days || {})) {
      out[day] ||= {}
      for (const [rp, sec] of Object.entries(rps || {})) out[day][rp] = (out[day][rp] || 0) + (sec || 0)
    }
  }
  return out
}

// Starts counting Self study time for one role play; returns a stop function.
export function startRpStudyTracking(userKey, rpId) {
  if (!userKey || !rpId || isViewKey(userKey)) return () => {}
  const KEY = `deca_progress_${userKey}`
  let dev = 'unknown'
  try { dev = localStorage.getItem('deca_device') || 'unknown' } catch {}
  let lastInput = Date.now(), unsent = 0
  const touch = () => { lastInput = Date.now() }
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']
  events.forEach(e => window.addEventListener(e, touch, { passive: true, capture: true }))
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } }
  const push = () => { if (unsent) { unsent = 0; saveProgress(userKey, read()).catch(() => {}) } }
  const beacon = () => {
    if (!unsent) return
    unsent = 0
    navigator.sendBeacon?.('/api/progress', new Blob([JSON.stringify({ user: userKey, data: read() })], { type: 'application/json' }))
  }
  const timer = setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE * 1000) return
    try {
      const s = read(), d = dayKey()
      s.rpstudy ||= {}; s.rpstudy[dev] ||= {}; s.rpstudy[dev][d] ||= {}
      s.rpstudy[dev][d][rpId] = (s.rpstudy[dev][d][rpId] || 0) + TICK
      localStorage.setItem(KEY, JSON.stringify(s))
      unsent += TICK
      if (unsent >= PUSH_EVERY) push()
    } catch {}
  }, TICK * 1000)
  const onVis = () => { if (document.visibilityState === 'hidden') beacon() }
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('pagehide', beacon)
  return () => {
    clearInterval(timer)
    events.forEach(e => window.removeEventListener(e, touch, { capture: true }))
    document.removeEventListener('visibilitychange', onVis)
    window.removeEventListener('pagehide', beacon)
    push()
  }
}
