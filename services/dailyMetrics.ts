// Daily metrics helpers derived from refer/referCode/store/dailyMetrics.js
// Keep calculations in sync with device-side expectations.

export type AxisSeries = {
  x: number[]
  y: number[]
  z: number[]
}

export function calculateStep(accData: AxisSeries): number {
  if (!accData || !accData.x || !accData.y || !accData.z) {
    return 0
  }
  const len = Math.min(accData.x.length, accData.y.length, accData.z.length)
  let stepCount = 0
  for (let i = 0; i < len; i++) {
    const Ax = ((accData.x[i] - 32768) / 32768) * 4
    const Ay = ((accData.y[i] - 32768) / 32768) * 4
    const Az = ((accData.z[i] - 32768) / 32768) * 4
    const A = Math.sqrt(Ax * Ax + Ay * Ay + Az * Az)
    if (A > 1.2) stepCount++
  }
  return stepCount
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

function normalizeAccSample(value: number): number {
  if (!Number.isFinite(value)) return 0
  if (Math.abs(value) <= 8192) {
    return value / 1000
  }
  return ((value - 32768) / 32768) * 4
}

function sliceSeriesByRatio(series: number[] = [], start: number, length: number, baseLen: number): number[] {
  if (!Array.isArray(series) || !series.length || baseLen <= 0) return []
  const startRatio = Math.max(0, Math.min(1, start / baseLen))
  const endRatio = Math.max(startRatio, Math.min(1, (start + length) / baseLen))
  const from = Math.floor(startRatio * series.length)
  const to = Math.max(from + 1, Math.floor(endRatio * series.length))
  return series.slice(from, to)
}

function averageSeries(series: number[]): number | null {
  if (!Array.isArray(series) || !series.length) return null
  const valid = series.filter((n) => Number.isFinite(n))
  if (!valid.length) return null
  const sum = valid.reduce((a, b) => a + b, 0)
  return sum / valid.length
}

function computeMovementScore(window: AxisSeries): number {
  const len = Math.min(window.x.length, window.y.length, window.z.length)
  if (!len) return 0
  let lastMag: number | null = null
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

export function calculateSleep(accData, luxData, heartRateData, stepData) {
  if (!accData || !accData.x || !accData.y || !accData.z) {
    return 0
  }
  const accLen = Math.min(accData.x.length, accData.y.length, accData.z.length)
  if (!accLen) {
    return 0
  }

  let segmentStartSec: number | null = null
  let segmentEndSec = 0
  let totalSleepSeconds = 0

  for (let start = 0; start < accLen; start += SLEEP_WINDOW_STEP) {
    const accWindow: AxisSeries = {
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

export function calculateLux(luxData: number[]): number {
  if (!luxData || !luxData.length) {
    return 0
  }
  const sum = luxData.reduce((a, b) => a + b, 0)
  return sum / luxData.length
}

export function calculateHeartRate(hrData: number[]): number {
  if (!hrData || !hrData.length) {
    return 0
  }
  const valid = hrData.filter((v) => Number.isFinite(v) && v > 0 && v < 300)
  if (!valid.length) return 0
  const sum = valid.reduce((a, b) => a + b, 0)
  return sum / valid.length
}
