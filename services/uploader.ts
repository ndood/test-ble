import { fetchDailySummary } from './bleData'
import { propertySend, bindDevice, getDeviceDetail } from '../apis/module/device'
import bluetoothCurd from '../utils/bluetoothCurd'

export type UploadAllDaysParams = {
  productID: string
  deviceName: string
  /**
   * 云端物模型属性标识符（必须与产品物模型中的属性一致）
   * 用于承载完整天数据的字段名，例如 'daily_sync'、'ble_daily_full' 等
   */
  propertyKey?: string
  /** 每次上报打包的天数，默认 1（建议根据云端大小限制调整） */
  chunkSize?: number
  /** 影子控制模式，默认 4（代设备上报信息，计入日志） */
  shadowControl?: number
  /** 是否隐藏 Loading，默认 true */
  hideLoading?: boolean
  /** 是否隐藏 Toast，默认 false */
  hideToast?: boolean
}

export type UploadResult = {
  totalDays: number
  chunks: number
  success: number
  failures: Array<{ index: number; error: any }>
}

/**
 * 上报所有天的完整数据，通过 propertySend 发送至云端
 * 注意：propertySend 的 data 字段要求为 JSON 字符串，并且 key 必须是产品物模型里定义的属性标识符
 */
export async function uploadAllDaysUsingPropertySend(params: UploadAllDaysParams): Promise<UploadResult> {
  const {
    productID,
    deviceName,
    propertyKey = 'daily_sync',
    chunkSize = 1,
    shadowControl = 4,
    hideLoading = true,
    hideToast = false
  } = params

  if (!productID || !deviceName) {
    throw new Error('productID 与 deviceName 不能为空')
  }

  const days = await fetchDailySummary({ startDate: '', endDate: '' })
  const totalDays = Array.isArray(days) ? days.length : 0

  const chunks: any[][] = []
  for (let i = 0; i < totalDays; i += Math.max(1, chunkSize)) {
    chunks.push(days.slice(i, i + Math.max(1, chunkSize)))
  }

  const failures: Array<{ index: number; error: any }> = []
  let success = 0

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    // 构造云端属性上报数据结构
    const dataObj: any = {
      [propertyKey]: {
        version: 1,
        count: chunk.length,
        // 直接放入 SyncPayloadDay 数组（包含 date、metrics、accelerometer、luxSamples、heartSamples）
        days: chunk
      }
    }
    const dataStr = JSON.stringify(dataObj)

    try {
      await propertySend({
        productID,
        deviceName,
        data: dataStr,
        shadowControl,
        hideLoading,
        hideToast
      } as any)
      success += 1
    } catch (error) {
      failures.push({ index: i, error })
    }
  }

  return { totalDays, chunks: chunks.length, success, failures }
}

// === 新增：连接 BLE 后执行绑定并一次性上报“全量数据” ===
export type BindAndUploadParams = {
  /** 覆盖 BLE 获取的 productID（可选） */
  productID?: string
  /** 覆盖 BLE 获取的 deviceName（可选） */
  deviceName?: string
  /** 可选区域 ID，用于绑定归属 */
  areaID?: string
  /** 云端物模型属性标识符（必须与产品物模型中已定义） */
  propertyKey?: string
  /** 影子控制模式，默认 4（代设备上报信息，计入日志） */
  shadowControl?: number
  /** 是否隐藏 Loading，默认 true */
  hideLoading?: boolean
  /** 是否隐藏 Toast，默认 true */
  hideToast?: boolean
}

export type BindAndUploadResult = {
  bound: boolean
  totalDays: number
  success: boolean
  error?: any
}

/**
 * 执行“绑定设备 → 一次性上报全量数据”流程
 * - 优先使用传入的 productID/deviceName；若未提供则从 bluetoothCurd.blueConfig 读取
 * - 先检查设备详情（若存在，则视为已绑定）；否则尝试 bindDevice 绑定
 * - 使用 propertySend 进行一次性全量上报（不分片）
 */
export async function bindAndUploadAllDaysFull(params: BindAndUploadParams): Promise<BindAndUploadResult> {
  const {
    productID: overridePid,
    deviceName: overrideDn,
    areaID,
    propertyKey = 'daily_sync',
    shadowControl = 4,
    hideLoading = true,
    hideToast = true,
  } = params || {}

  const pid = overridePid || bluetoothCurd?.blueConfig?.productID
  const dn = overrideDn || bluetoothCurd?.blueConfig?.deviceName

  if (!pid || !dn) {
    throw new Error('无法获取设备标识：请提供 productID 与 deviceName，或确保已通过 BLE 连接并在 bluetoothCurd.blueConfig 中写入它们')
  }

  // 先尝试读取设备详情，判断是否已绑定到当前项目/账号
  let alreadyBound = false
  try {
    await getDeviceDetail({ productID: pid, deviceName: dn, hideLoading: true, withArea: false } as any)
    alreadyBound = true
  } catch (_err) {
    // 未绑定或无权限，继续走绑定流程
  }

  // 如果未绑定，则尝试绑定
  if (!alreadyBound) {
    try {
      await bindDevice({
        areaID,
        device: { productID: pid, deviceName: dn },
        hideLoading: true,
        hideToast: true,
      } as any)
      alreadyBound = true
    } catch (bindErr) {
      // 绑定失败，直接返回错误（也可以根据具体 msg/code 判断“已绑定”等情况后继续）
      return { bound: false, totalDays: 0, success: false, error: bindErr }
    }
  }

  // 获取“全量数据”
  const days = await fetchDailySummary({ startDate: '', endDate: '' })
  const totalDays = Array.isArray(days) ? days.length : 0

  // 一次性上报完整数组
  const dataObj: any = {
    [propertyKey]: {
      version: 1,
      count: totalDays,
      days,
    }
  }
  const dataStr = JSON.stringify(dataObj)

  try {
    await propertySend({
      productID: pid,
      deviceName: dn,
      data: dataStr,
      shadowControl,
      hideLoading,
      hideToast,
    } as any)
    return { bound: true, totalDays, success: true }
  } catch (error) {
    return { bound: true, totalDays, success: false, error }
  }
}