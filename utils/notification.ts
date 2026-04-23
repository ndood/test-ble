/**
 * Ba-Notify 通知管理工具
 * 用于蓝牙后台常驻通知，保证数据接收
 */

// Ba-Notify 插件类型定义
interface BaNotifyPlugin {
  isNotifyEnabled: (callback: (res: { isNotifyEnabled: boolean }) => void) => void
  goSetNotify: () => void
  show: (
    options: {
      channelID: string
      channelName: string
      ID: number
      notifyType: number
      ticker: string
      title: string
      content: string
      ongoing: boolean
    },
    callback: (res: { code: number; message?: string }) => void
  ) => void
  cancel?: (options: { ID: number }, callback: (res: { code: number }) => void) => void
  cancelAll?: (callback: (res: { code: number }) => void) => void
}

// 通知渠道配置
const CHANNEL_ID = 'ble_service'
const CHANNEL_NAME = '蓝牙服务'
const NOTIFICATION_ID = 1001

// 获取插件实例
const getNotifyPlugin = (): BaNotifyPlugin | null => {
  try {
    const plugin = uni.requireNativePlugin('Ba-Notify')
    return plugin as unknown as BaNotifyPlugin
  } catch (e) {
    console.log('[NOTIFY] Ba-Notify 插件未安装')
    return null
  }
}

/**
 * 检查通知权限是否开启
 */
export const isNotifyEnabled = (): Promise<boolean> => {
  return new Promise((resolve) => {
    const notify = getNotifyPlugin()
    if (!notify) {
      resolve(false)
      return
    }
    notify.isNotifyEnabled((res: { isNotifyEnabled: boolean }) => {
      console.log('[NOTIFY] 通知权限状态:', res.isNotifyEnabled)
      resolve(res.isNotifyEnabled)
    })
  })
}

/**
 * 跳转到通知设置界面
 */
export const goSetNotify = () => {
  const notify = getNotifyPlugin()
  if (!notify) {
    uni.showToast({ title: '插件未安装', icon: 'none' })
    return
  }
  notify.goSetNotify()
}

/**
 * 显示蓝牙服务常驻通知
 * @param options 可选配置
 */
export const showBleServiceNotification = (options?: {
  title?: string
  content?: string
  ticker?: string
}): Promise<boolean> => {
  return new Promise((resolve) => {
    const notify = getNotifyPlugin()
    if (!notify) {
      console.log('[NOTIFY] 插件未安装，跳过通知')
      resolve(false)
      return
    }

    const config = {
      channelID: CHANNEL_ID,
      channelName: CHANNEL_NAME,
      ID: NOTIFICATION_ID,
      notifyType: 0,
      ticker: options?.ticker || '蓝牙服务运行中',
      title: options?.title || '智能睡眠监测',
      content: options?.content || '保持 APP 运行, 以便同步数据',
      ongoing: true, // 常驻，用户无法滑动删除,
    }

    notify.show(config, (res: { code: number; message?: string }) => {
      console.log('[NOTIFY] 显示通知结果:', res)
      resolve(res.code === 0)
    })
  })
}

/**
 * 更新常驻通知内容
 * @param content 新的通知内容
 */
export const updateBleNotificationContent = (content: string): Promise<boolean> => {
  return showBleServiceNotification({ content })
}

/**
 * 取消蓝牙服务通知
 */
export const cancelBleServiceNotification = (): Promise<boolean> => {
  return new Promise((resolve) => {
    const notify = getNotifyPlugin()
    if (!notify) {
      resolve(false)
      return
    }

    // Ba-Notify 取消通知
    if (typeof notify.cancel === 'function') {
      notify.cancel({ ID: NOTIFICATION_ID }, (res: { code: number }) => {
        console.log('[NOTIFY] 取消通知结果:', res)
        resolve(res.code === 0)
      })
    } else if (typeof notify.cancelAll === 'function') {
      notify.cancelAll((res: { code: number }) => {
        console.log('[NOTIFY] 取消所有通知结果:', res)
        resolve(res.code === 0)
      })
    } else {
      resolve(false)
    }
  })
}

/**
 * 检查并请求通知权限
 * 如果未开启，提示用户去设置
 */
export const ensureNotifyPermission = async (): Promise<boolean> => {
  const enabled = await isNotifyEnabled()
  if (!enabled) {
    uni.showModal({
      title: '通知权限',
      content: '为保证蓝牙数据正常接收，请开启通知权限',
      confirmText: '去设置',
      cancelText: '暂不开启',
      success: (res) => {
        if (res.confirm) {
          goSetNotify()
        }
      }
    })
    return false
  }
  return true
}

/**
 * 蓝牙连接时显示通知
 * @param deviceName 设备名称
 */
export const showBleConnectedNotification = (deviceName?: string) => {
  const content = deviceName 
    ? `已连接 ${deviceName}，正在同步数据`
    : '设备已连接，正在同步数据'
  return showBleServiceNotification({
    title: '智能睡眠监测',
    content,
    ticker: '蓝牙已连接'
  })
}

/**
 * 蓝牙断开时更新通知
 */
export const showBleDisconnectedNotification = () => {
  return showBleServiceNotification({
    title: '智能睡眠监测',
    content: '设备已断开，等待重新连接...',
    ticker: '蓝牙已断开'
  })
}

/**
 * 数据同步中通知
 * @param progress 进度描述，如 "50%"
 */
export const showBleSyncingNotification = (progress?: string) => {
  const content = progress 
    ? `正在同步数据 ${progress}`
    : '正在同步数据...'
  return showBleServiceNotification({
    title: '智能睡眠监测',
    content,
    ticker: '数据同步中'
  })
}

export default {
  isNotifyEnabled,
  goSetNotify,
  showBleServiceNotification,
  updateBleNotificationContent,
  cancelBleServiceNotification,
  ensureNotifyPermission,
  showBleConnectedNotification,
  showBleDisconnectedNotification,
  showBleSyncingNotification
}
