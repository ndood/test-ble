const BLE_DEVICE_ADDR_MAP_KEY = 'BLE_DEVICE_ADDR_MAP'

export type BleDeviceAddrMap = Record<string, string>

export const normalizeBleDeviceKey = (value: string) => String(value || '').trim().toLowerCase()

export const loadBleDeviceAddrMap = (): BleDeviceAddrMap => {
  try {
    const raw = uni.getStorageSync(BLE_DEVICE_ADDR_MAP_KEY)
    const map: BleDeviceAddrMap = {}
    if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach((key) => {
        const value = (raw as Record<string, any>)[key]
        if (typeof value === 'string' && value.trim()) {
          map[key] = value.trim()
        }
      })
    }
    try {
      const legacy = uni.getStorageSync('MY_DEVICES')
      if (Array.isArray(legacy) && legacy.length) {
        legacy.forEach((item) => {
          const name = String(item?.name || item?.deviceName || item?.id || '').trim()
          const deviceId = String(item?.deviceId || '').trim()
          if (!name || !deviceId) return
          const nameKey = normalizeBleDeviceKey(name)
          const idKey = normalizeBleDeviceKey(deviceId)
          if (!nameKey || !idKey || nameKey === idKey) return
          if (!map[nameKey]) {
            map[nameKey] = deviceId
          }
        })
        saveBleDeviceAddrMap(map)
      }
      if (Array.isArray(legacy)) {
        try { uni.removeStorageSync('MY_DEVICES') } catch (_) {}
      }
    } catch (_) {}
    return map
  } catch (_) {
    return {}
  }
}

export const saveBleDeviceAddrMap = (map: BleDeviceAddrMap) => {
  try {
    uni.setStorageSync(BLE_DEVICE_ADDR_MAP_KEY, map)
  } catch (_) {}
}

// 不再使用缓存，每次都需要重新扫描获取 deviceId
export const getBleDeviceAddrByName = (deviceName: string): string => {
  return ''
}

export const upsertBleDeviceAddr = (deviceName: string, addr: string): boolean => {
  const key = normalizeBleDeviceKey(deviceName)
  const value = String(addr || '').trim()
  if (!key || !value) return false
  const map = loadBleDeviceAddrMap()
  if (map[key] === value) return true
  map[key] = value
  saveBleDeviceAddrMap(map)
  return true
}

export const removeBleDeviceAddr = (deviceName: string): boolean => {
  const key = normalizeBleDeviceKey(deviceName)
  if (!key) return false
  const map = loadBleDeviceAddrMap()
  if (!Object.prototype.hasOwnProperty.call(map, key)) return false
  delete map[key]
  saveBleDeviceAddrMap(map)
  return true
}
