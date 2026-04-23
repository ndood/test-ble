// Compute daily metrics (steps, light avg, heart avg, sleep minutes) from refer/realData/bluetooth.json
// using the same algorithms as services/dailyMetrics.ts
const fs = require('fs')

const path = require('path')
const filePath = path.join(__dirname, '..', 'refer', 'realData', 'bluetooth.json')
const LUX_INVALID_SENTINEL = 65535

function extractJSON(line) {
  const i = line.indexOf('{')
  if (i < 0) return null
  const raw = line.slice(i).trim()
  // Extract the JSON object part between the first { and the last }
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  let jsonText = m[0]
  // The file uses escaped quotes (\") inlined within a non-JSON wrapper; normalize to valid JSON
  jsonText = jsonText.replace(/\\\"/g, '"')
  try {
    return JSON.parse(jsonText)
  } catch (e) {
    return null
  }
}

function calculateStep(acc) {
  if (!acc || !acc.x || !acc.y || !acc.z) {
    return 0
  }
  const len = Math.min(acc.x.length, acc.y.length, acc.z.length)
  let stepCount = 0
  for (let i = 0; i < len; i++) {
    const Ax = (acc.x[i] - 32768) / 32768 * 4
    const Ay = (acc.y[i] - 32768) / 32768 * 4
    const Az = (acc.z[i] - 32768) / 32768 * 4
    const A = Math.sqrt(Ax * Ax + Ay * Ay + Az * Az)
    if (A > 1.2) stepCount++
  }
  return stepCount
}

function filterLuxSamples(samples = []) {
  const normalized = []
  if (!Array.isArray(samples) || !samples.length) {
    return normalized
  }
  for (const sample of samples) {
    const value = Number(sample)
    if (Number.isFinite(value) && value !== LUX_INVALID_SENTINEL) {
      normalized.push(value)
    }
  }
  return normalized
}

function calculateLux(luxData) {
  const values = filterLuxSamples(luxData)
  if (!values.length) {
    return 0
  }
  const sum = values.reduce((a, b) => a + b, 0)
  return sum / values.length
}

function calculateHeartRate(hrData) {
  if (!hrData || !hrData.length) {
    return 0
  }
  const valid = hrData.filter((v) => Number.isFinite(v) && v > 0 && v < 300)
  if (!valid.length) return 0
  const sum = valid.reduce((a, b) => a + b, 0)
  return sum / valid.length
}

function appendLuxSamples(target, samples) {
  const values = filterLuxSamples(samples)
  if (Array.isArray(target) && values.length) {
    target.push(...values)
  }
}

function computeStepSeries(acc) {
  if (!acc || !acc.x || !acc.y || !acc.z) return []
  const len = Math.min(acc.x.length, acc.y.length, acc.z.length)
  const series = new Array(len).fill(0)
  for (let i = 0; i < len; i++) {
    const Ax = (acc.x[i] - 32768) / 32768 * 4
    const Ay = (acc.y[i] - 32768) / 32768 * 4
    const Az = (acc.z[i] - 32768) / 32768 * 4
    const A = Math.sqrt(Ax * Ax + Ay * Ay + Az * Az)
    series[i] = A > 1.2 ? 1 : 0
  }
  return series
}

const ACC_SAMPLE_RATE = 25
const SLEEP_WINDOW_SECONDS = 60
const SLEEP_WINDOW_SIZE = SLEEP_WINDOW_SECONDS * ACC_SAMPLE_RATE
const SLEEP_WINDOW_STEP = SLEEP_WINDOW_SIZE / 2
const MOVEMENT_CALM_THRESHOLD = 0.0025
const MOVEMENT_WAKE_THRESHOLD = 0.006
const HEART_CALM_THRESHOLD = 110
const HEART_WAKE_THRESHOLD = 140
const LUX_CALM_THRESHOLD = 8000

function normalizeAccSample(value) {
  if (!Number.isFinite(value)) return 0
  if (Math.abs(value) <= 8192) {
    return value / 1000
  }
  return ((value - 32768) / 32768) * 4
}

function sliceSeriesByRatio(series = [], start, length, baseLen) {
  if (!Array.isArray(series) || !series.length || baseLen <= 0) return []
  const startRatio = Math.max(0, Math.min(1, start / baseLen))
  const endRatio = Math.max(startRatio, Math.min(1, (start + length) / baseLen))
  const from = Math.floor(startRatio * series.length)
  const to = Math.max(from + 1, Math.floor(endRatio * series.length))
  return series.slice(from, to)
}

function averageSeries(series) {
  if (!Array.isArray(series) || !series.length) return null
  const valid = series.filter((n) => Number.isFinite(n))
  if (!valid.length) return null
  const sum = valid.reduce((a, b) => a + b, 0)
  return sum / valid.length
}

function computeMovementScore(window) {
  const len = Math.min(window.x.length, window.y.length, window.z.length)
  if (!len) return 0
  let lastMag = null
  let deltaSum = 0
  for (let i = 0; i < len; i++) {
    const Ax = normalizeAccSample(window.x[i])
    const Ay = normalizeAccSample(window.y[i])
    const Az = normalizeAccSample(window.z[i])
    const mag = Math.sqrt(Ax * Ax + Ay * Ay + Az * Az)
    if (lastMag !== null) {
      deltaSum += Math.abs(mag - lastMag)
    }
    lastMag = mag
  }
  return len > 1 ? deltaSum / (len - 1) : 0
}

function calculateSleep(accData, luxData, heartRateData, stepData) {
  if (!accData || !accData.x || !accData.y || !accData.z) {
    return 0
  }
  const accLen = Math.min(accData.x.length, accData.y.length, accData.z.length)
  if (!accLen) {
    return 0
  }

  let segmentStartSec = null
  let segmentEndSec = 0
  let totalSleepSeconds = 0

  for (let start = 0; start < accLen; start += SLEEP_WINDOW_STEP) {
    const accWindow = {
      x: accData.x.slice(start, start + SLEEP_WINDOW_SIZE),
      y: accData.y.slice(start, start + SLEEP_WINDOW_SIZE),
      z: accData.z.slice(start, start + SLEEP_WINDOW_SIZE)
    }
    if (!accWindow.x.length) {
      break
    }
    const movementScore = computeMovementScore(accWindow)
    const luxWindow = sliceSeriesByRatio(luxData, start, SLEEP_WINDOW_SIZE, accLen)
    const hrWindow = sliceSeriesByRatio(heartRateData, start, SLEEP_WINDOW_SIZE, accLen)
    const avgLux = averageSeries(luxWindow)
    const avgHr = averageSeries(hrWindow)

    const calmMovement = movementScore < MOVEMENT_CALM_THRESHOLD
    const calmHeart = avgHr === null || avgHr < HEART_CALM_THRESHOLD
    const darkEnv = avgLux === null || avgLux < LUX_CALM_THRESHOLD
    const isCalm = calmMovement && calmHeart && darkEnv

    const windowStartSec = start / ACC_SAMPLE_RATE
    const windowEndSec = Math.min((start + SLEEP_WINDOW_SIZE) / ACC_SAMPLE_RATE, accLen / ACC_SAMPLE_RATE)

    if (isCalm) {
      if (segmentStartSec === null) {
        segmentStartSec = windowStartSec
      }
      segmentEndSec = Math.max(segmentEndSec, windowEndSec)
    } else if (segmentStartSec !== null) {
      const shouldEnd =
        movementScore > MOVEMENT_WAKE_THRESHOLD ||
        (avgHr !== null && avgHr > HEART_WAKE_THRESHOLD) ||
        (avgLux !== null && avgLux > LUX_CALM_THRESHOLD * 1.5)
      if (shouldEnd) {
        totalSleepSeconds += Math.max(0, segmentEndSec - segmentStartSec)
        segmentStartSec = null
        segmentEndSec = 0
      }
    }
  }

  if (segmentStartSec !== null) {
    totalSleepSeconds += Math.max(0, segmentEndSec - segmentStartSec)
  }

  if (totalSleepSeconds <= 0) {
    return 0
  }

  return totalSleepSeconds / 60
}

function main() {
  const text = fs.readFileSync(filePath, 'utf8')
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length)
  const pending = new Map()
  const agg = { x: [], y: [], z: [] }
  const lux = []
  const heart = []
  let packets = 0, completed = 0
  for (const line of lines) {
    const payload = extractJSON(line)
    if (!payload) continue
    const otp = String(payload.otp || '').toLowerCase()
    if (otp.includes('accelerometer')) {
      packets++
      const ts = typeof payload.timestamp === 'number' ? payload.timestamp : 0
      if (!ts) continue
      const p = pending.get(ts) || { x: null, y: null, z: null }
      const d = payload.data || {}
      if (Array.isArray(d.x) && d.x.length) p.x = d.x
      if (Array.isArray(d.y) && d.y.length) p.y = d.y
      if (Array.isArray(d.z) && d.z.length) p.z = d.z
      const complete = p.x && p.y && p.z
      if (complete) {
        agg.x.push(...p.x)
        agg.y.push(...p.y)
        agg.z.push(...p.z)
        pending.delete(ts)
        completed++
      } else {
        pending.set(ts, p)
      }
    } else if (otp === 'lx' || otp.includes('lux')) {
      const d = payload.data || {}
      if (Array.isArray(d)) {
        appendLuxSamples(lux, d)
      } else if (Array.isArray(d.samples)) {
        appendLuxSamples(lux, d.samples)
      }
    } else if (otp.includes('hr')) {
      const d = payload.data || {}
      if (Array.isArray(d)) {
        for (const n of d) {
          const v = Number(n)
          if (Number.isFinite(v) && v > 0 && v < 255) heart.push(v)
        }
      } else if (Array.isArray(d.samples)) {
        for (const n of d.samples) {
          const v = Number(n)
          if (Number.isFinite(v) && v > 0 && v < 255) heart.push(v)
        }
      }
    }
  }
  const step = calculateStep(agg)
  const luxAvg = calculateLux(lux)
  const luxLatest = lux.length ? lux[lux.length - 1] : null
  const heartAvg = calculateHeartRate(heart)
  const heartLatest = heart.length ? heart[heart.length - 1] : null
  const sleepHours = calculateSleep(agg, lux, heart, computeStepSeries(agg))
  const report = {
    lines: lines.length,
    accelerometerPackets: packets,
    completedTriAxisGroups: completed,
    samples: { x: agg.x.length, y: agg.y.length, z: agg.z.length },
    stepCount: step,
    luxAvg,
    luxLatest,
    // heartAvg,
    heartLatest,
    sleepHours
  }
  console.log(JSON.stringify(report, null, 2))
}

main()
