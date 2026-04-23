/**
 * 离线校验脚本：导入 refer/realData/bluetooth.json 按时间戳调用 ingestBlePacket，
 * 输出各日期的图表分桶与日指标，并生成序列化缓存文件。
 *
 * 使用方法：
 * 1) 先编译 TypeScript： npx tsc -p .
 * 2) 运行脚本： node scripts/validateChartsFromJson.js
 */

const fs = require('fs')
const path = require('path')

// 直接通过 ts-node 注册加载 TypeScript 源码，避免受项目 tsconfig 影响
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', target: 'es2019' } })
const ble = require(path.join(__dirname, '../services/bleData.ts'))

function parseLine(line) {
  if (!line || typeof line !== 'string') return null
  const start = line.indexOf('{')
  const end = line.lastIndexOf('}')
  if (start < 0 || end < 0 || end <= start) return null
  const jsonStr = line.slice(start, end + 1)
  try {
    const obj = JSON.parse(jsonStr)
    // 规范化字段
    const otp = String(obj.otp || '').trim()
    const tsRaw = obj.timestamp
    const ts = Number.isFinite(tsRaw) ? Number(tsRaw) : undefined
    const data = obj.data
    return { otp, timestamp: ts, data }
  } catch (err) {
    console.warn('[VALIDATE] 解析失败:', err)
    return null
  }
}

async function main() {
  const inputPath = path.join(__dirname, '../refer/realData/bluetooth.json')
  if (!fs.existsSync(inputPath)) {
    console.error('[VALIDATE] 未找到输入文件:', inputPath)
    process.exit(1)
  }
  const raw = fs.readFileSync(inputPath, 'utf-8')
  let arr
  try {
    arr = JSON.parse(raw)
  } catch (err) {
    console.error('[VALIDATE] 输入文件不是合法的 JSON 数组')
    process.exit(1)
  }
  if (!Array.isArray(arr)) {
    console.error('[VALIDATE] 输入文件根节点必须是数组')
    process.exit(1)
  }

  // 按行逐条导入 BLE 数据
  let count = 0
  for (const line of arr) {
    const packet = parseLine(line)
    if (!packet || !packet.otp) continue
    ble.ingestBlePacket(packet)
    count++
  }
  console.log(`[VALIDATE] 已导入 ${count} 条 BLE 数据`)

  // 输出所有日期的图表与指标
  const calendar = ble.getCalendarData()
  if (!Array.isArray(calendar) || !calendar.length) {
    console.warn('[VALIDATE] 没有生成任何日期数据，请检查输入样本与 timestamp 字段')
  }

  const outDir = path.join(__dirname, './out')
  fs.mkdirSync(outDir, { recursive: true })

  for (const entry of calendar) {
    const date = entry.date
    const metrics = ble.getMetrics(date)
    const payload = await ble.loadChartPayload(date)
    const summary = {
      date,
      metrics,
      exercise: payload?.exercise,
      sleep: payload?.sleep,
      light: payload?.light,
      heart: payload?.heart
    }
    const outFile = path.join(outDir, `charts_${date}.json`)
    fs.writeFileSync(outFile, JSON.stringify(summary, null, 2), 'utf-8')
    console.log('[VALIDATE] 导出图表与指标:', outFile)
  }

  // 导出序列化缓存，便于后续在 App 中 replaceFromStorage 调入
  const serialized = ble.exportSerializedDays()
  const cacheFile = path.join(outDir, 'ble_cache_serialized.json')
  fs.writeFileSync(cacheFile, JSON.stringify(serialized, null, 2), 'utf-8')
  console.log('[VALIDATE] 导出序列化缓存:', cacheFile)

  console.log('[VALIDATE] 完成')
}

main().catch((err) => {
  console.error('[VALIDATE] 运行失败:', err)
  process.exit(1)
})
