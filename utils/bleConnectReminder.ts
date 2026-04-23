const STORAGE_KEY_LAST_CONNECTED = 'BLE_LAST_CONNECTED_AT_V1'
const STORAGE_KEY_LAST_REMIND = 'BLE_CONNECT_REMIND_AT_V1'

const OVERDUE_MS = 12 * 60 * 60 * 1000
const REMIND_INTERVAL_MS = 30 * 60 * 1000
const REMINDER_TITLE = '连接提醒'
const REMINDER_BODY =
  '尊敬的家长，手环已超过12小时未与手机进行连接，请您打开安睡童瞳APP 并确保与配戴手环的小孩在一起！'

// Ba-Notify 通知渠道配置
const REMINDER_CHANNEL_ID = 'ble_connect_reminder'
const REMINDER_CHANNEL_NAME = '蓝牙连接提醒'
const REMINDER_NOTIFICATION_ID = 1002

let timer: number | null = null
let isConnectedChecker: (() => boolean) | null = null

// 获取 Ba-Notify 插件实例
const getBaNotifyPlugin = () => {
  try {
    return uni.requireNativePlugin('Ba-Notify')
  } catch (e) {
    console.log('[BLE_REMINDER] Ba-Notify 插件未安装')
    return null
  }
}

const loadTimestamp = (key: string): number | null => {
  try {
    const raw = uni.getStorageSync(key)
    const num =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'string'
          ? parseInt(raw, 10)
          : NaN
    if (Number.isFinite(num) && num > 0) {
      return num
    }
  } catch (e) {}
  return null
}

const saveTimestamp = (key: string, value: number) => {
  try {
    uni.setStorageSync(key, value)
  } catch (e) {}
}

const clearTimestamp = (key: string) => {
  try {
    uni.removeStorageSync(key)
  } catch (e) {}
}

const triggerNotification = () => {
  // 优先使用 Ba-Notify 插件，notifyType: 5
  const baNotify = getBaNotifyPlugin()
  if (baNotify && typeof baNotify.show === 'function') {
    try {
      baNotify.show(
        {
          channelID: REMINDER_CHANNEL_ID,
          channelName: REMINDER_CHANNEL_NAME,
          ID: REMINDER_NOTIFICATION_ID,
          notifyType: 5,
          ticker: REMINDER_TITLE,
          title: REMINDER_TITLE,
          content: REMINDER_BODY,
          ongoing: false
        },
        (res: { code: number; message?: string }) => {
          console.log('[BLE_REMINDER] Ba-Notify 通知结果:', res)
        }
      )
      return
    } catch (e) {
      console.log('[BLE_REMINDER] Ba-Notify 调用失败:', e)
    }
  }

  // 降级方案：使用 plus.push
  const isAppPlus = typeof plus !== 'undefined'
  if (isAppPlus && plus && plus.push && typeof plus.push.createMessage === 'function') {
    try {
      plus.push.createMessage(REMINDER_BODY, 'ble-connect', {
        title: REMINDER_TITLE,
        cover: false,
        sound: 'system'
      } as any)
      return
    } catch (e) {}
  }

  // 降级方案：Web Notification
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') {
      try {
        const n = new Notification(REMINDER_TITLE, {
          body: REMINDER_BODY,
          icon: '/static/logo.png'
        })
        setTimeout(() => n.close && n.close(), 5000)
        return
      } catch (e) {}
    }
  }

  // 最终降级：Toast
  uni.showToast({ title: REMINDER_BODY, icon: 'none' })
}

const clearTimer = () => {
  if (timer) {
    try {
      clearTimeout(timer as any)
    } catch (e) {}
    timer = null
  }
}

const scheduleNextCheck = () => {
  clearTimer()
  const now = Date.now()
  if (isConnectedChecker && isConnectedChecker()) {
    saveTimestamp(STORAGE_KEY_LAST_CONNECTED, now)
    clearTimestamp(STORAGE_KEY_LAST_REMIND)
  }
  let lastConnectedAt = loadTimestamp(STORAGE_KEY_LAST_CONNECTED)
  // 如果从未连接过，检查是否有绑定设备；有绑定设备但从未连接，初始化计时起点
  if (!lastConnectedAt) {
    try {
      const boundDevice = uni.getStorageSync('LAST_BLE_DEVICE')
      if (boundDevice && (boundDevice.name || boundDevice.deviceId)) {
        // 有绑定设备但无连接记录，以当前时间为起点开始计时
        // 保存到存储，下次启动时继续计时
        saveTimestamp(STORAGE_KEY_LAST_CONNECTED, now)
        lastConnectedAt = now
      } else {
        // 没有绑定设备，无需提醒
        return
      }
    } catch (e) {
      return
    }
  }
  const overdueAt = lastConnectedAt + OVERDUE_MS
  if (now < overdueAt) {
    timer = setTimeout(() => {
      scheduleNextCheck()
    }, overdueAt - now) as any
    return
  }

  const lastRemindAt = loadTimestamp(STORAGE_KEY_LAST_REMIND)
  let nextFrom = lastRemindAt || 0
  if (!lastRemindAt || now - lastRemindAt >= REMIND_INTERVAL_MS) {
    triggerNotification()
    saveTimestamp(STORAGE_KEY_LAST_REMIND, now)
    nextFrom = now
  }
  const nextDelay = Math.max(0, nextFrom + REMIND_INTERVAL_MS - now) || REMIND_INTERVAL_MS
  timer = setTimeout(() => {
    scheduleNextCheck()
  }, nextDelay) as any
}

export const recordBleConnection = (timestamp?: number) => {
  const ts = typeof timestamp === 'number' && timestamp > 0 ? timestamp : Date.now()
  saveTimestamp(STORAGE_KEY_LAST_CONNECTED, ts)
  clearTimestamp(STORAGE_KEY_LAST_REMIND)
  scheduleNextCheck()
}

export const startBleConnectionReminder = (options: { isConnected?: () => boolean } = {}) => {
  isConnectedChecker = options.isConnected || null
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      Notification.requestPermission()
    } catch (e) {}
  }
  scheduleNextCheck()
}

export const stopBleConnectionReminder = () => {
  clearTimer()
}

/**
 * 手动触发24小时未连接提醒通知（用于调试）
 */
export const debugTriggerBleReminder = () => {
  triggerNotification()
}
