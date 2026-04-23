type BatteryPromptState = {
  promptedAt: number
}

const STORAGE_KEY = 'ANDROID_IGNORE_BATTERY_OPTIMIZATIONS_V1'
const STORAGE_KEY_NOTIFICATIONS = 'ANDROID_POST_NOTIFICATIONS_V1'
const DEFAULT_SERVICE_CLASS = 'com.ble.keepalive.BleKeepAliveService'
const DEFAULT_TITLE = '蓝牙后台服务'
const DEFAULT_TEXT = '保持蓝牙连接并在后台采集数据'
const PROMPT_COOLDOWN_MS = 24 * 60 * 60 * 1000

let foregroundActive = false

const isAndroidApp = () =>
  typeof plus !== 'undefined' && !!plus.os && plus.os.name === 'Android'

const getSdkInt = () => {
  try {
    const Build = plus.android.importClass('android.os.Build')
    return Number(Build.VERSION.SDK_INT) || 0
  } catch (_) {
    return 0
  }
}

const readNotificationPromptState = (): BatteryPromptState | null => {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY_NOTIFICATIONS)
    if (raw && typeof raw === 'object' && Number.isFinite(raw.promptedAt)) {
      return { promptedAt: Number(raw.promptedAt) }
    }
  } catch (_) {}
  return null
}

const writeNotificationPromptState = () => {
  try {
    uni.setStorageSync(STORAGE_KEY_NOTIFICATIONS, { promptedAt: Date.now() })
  } catch (_) {}
}

const isNotificationPermissionRequired = () => getSdkInt() >= 33

const isNotificationPermissionGranted = () => {
  if (!isAndroidApp() || !isNotificationPermissionRequired()) return true
  try {
    const main = plus.android.runtimeMainActivity()
    const PackageManager = plus.android.importClass('android.content.pm.PackageManager')
    const permission = 'android.permission.POST_NOTIFICATIONS'
    return main.checkSelfPermission(permission) === PackageManager.PERMISSION_GRANTED
  } catch (_) {
    return false
  }
}

export const ensurePostNotificationsPermission = (options: { force?: boolean } = {}) => {
  if (!isAndroidApp() || !isNotificationPermissionRequired()) return true
  try {
    if (isNotificationPermissionGranted()) return true
    const { force = false } = options
    const promptState = readNotificationPromptState()
    if (!force && promptState && Date.now() - promptState.promptedAt < PROMPT_COOLDOWN_MS) {
      return false
    }
    writeNotificationPromptState()
    const main = plus.android.runtimeMainActivity()
    const permission = 'android.permission.POST_NOTIFICATIONS'
    const permissions = plus.android.newArray('java.lang.String', [permission])
    if (typeof main.requestPermissions === 'function') {
      main.requestPermissions(permissions, 10086)
    }
  } catch (error) {
    console.log('[KEEPALIVE][ANDROID] request notifications permission failed', error)
  }
  return false
}

const readPromptState = (): BatteryPromptState | null => {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw && typeof raw === 'object' && Number.isFinite(raw.promptedAt)) {
      return { promptedAt: Number(raw.promptedAt) }
    }
  } catch (_) {}
  return null
}

const writePromptState = () => {
  try {
    uni.setStorageSync(STORAGE_KEY, { promptedAt: Date.now() })
  } catch (_) {}
}

export const ensureIgnoreBatteryOptimizations = (options: { force?: boolean } = {}) => {
  if (!isAndroidApp()) return false
  try {
    const main = plus.android.runtimeMainActivity()
    const Context = plus.android.importClass('android.content.Context')
    const PowerManager = plus.android.importClass('android.os.PowerManager')
    const Intent = plus.android.importClass('android.content.Intent')
    const Settings = plus.android.importClass('android.provider.Settings')
    const Uri = plus.android.importClass('android.net.Uri')

    const pm = main.getSystemService(Context.POWER_SERVICE)
    const pkg = main.getPackageName()
    const ignored = typeof pm.isIgnoringBatteryOptimizations === 'function'
      ? pm.isIgnoringBatteryOptimizations(pkg)
      : false
    if (ignored) return true

    // 添加冷却时间机制，避免频繁弹窗（类似通知权限的处理）
    const { force = false } = options
    const promptState = readPromptState()
    if (!force && promptState && Date.now() - promptState.promptedAt < PROMPT_COOLDOWN_MS) {
      console.log('[KEEPALIVE][ANDROID] battery optimization prompt in cooldown, skip')
      return false
    }

    // 记录本次提示时间
    writePromptState()

    // 弹窗申请忽略电池优化
    const intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
    intent.setData(Uri.parse(`package:${pkg}`))
    main.startActivity(intent)
  } catch (error) {
    console.log('[KEEPALIVE][ANDROID] request ignore battery optimizations failed', error)
  }
  return false
}

export const startBleForegroundService = (options: { title?: string; text?: string; className?: string } = {}) => {
  if (!isAndroidApp()) {
    console.log('[KEEPALIVE][ANDROID] not android app, skip')
    return false
  }
  if (foregroundActive) {
    console.log('[KEEPALIVE][ANDROID] foreground already active')
    return true
  }
  try {
    // 注释掉通知权限检查，用户可以忽略并正常使用蓝牙
    // const needsPermission = isNotificationPermissionRequired()
    // const hasPermission = isNotificationPermissionGranted()
    // console.log('[KEEPALIVE][ANDROID] notification permission check', { needsPermission, hasPermission })

    // if (needsPermission && !hasPermission) {
    //   console.log('[KEEPALIVE][ANDROID] no notification permission, requesting...')
    //   ensurePostNotificationsPermission()
    //   return false
    // }
    const main = plus.android.runtimeMainActivity()
    const Intent = plus.android.importClass('android.content.Intent')
    const Build = plus.android.importClass('android.os.Build')

    const serviceClass = options.className || DEFAULT_SERVICE_CLASS
    console.log('[KEEPALIVE][ANDROID] starting service', serviceClass)

    const intent = new Intent()
    intent.setClassName(main, serviceClass)
    intent.putExtra('title', options.title || DEFAULT_TITLE)
    intent.putExtra('text', options.text || DEFAULT_TEXT)

    const sdkInt = Build.VERSION.SDK_INT
    if (sdkInt >= 26 && typeof main.startForegroundService === 'function') {
      console.log('[KEEPALIVE][ANDROID] using startForegroundService (SDK >= 26)')
      main.startForegroundService(intent)
    } else {
      console.log('[KEEPALIVE][ANDROID] using startService (SDK < 26)')
      main.startService(intent)
    }
    foregroundActive = true
    console.log('[KEEPALIVE][ANDROID] foreground service started successfully')
    return true
  } catch (error) {
    console.log('[KEEPALIVE][ANDROID] start foreground service failed', error)
    foregroundActive = false
    return false
  }
}

export const stopBleForegroundService = (options: { className?: string } = {}) => {
  if (!isAndroidApp()) return false
  try {
    const main = plus.android.runtimeMainActivity()
    const Intent = plus.android.importClass('android.content.Intent')
    const serviceClass = options.className || DEFAULT_SERVICE_CLASS
    const intent = new Intent()
    intent.setClassName(main, serviceClass)
    const stopped = main.stopService(intent)
    foregroundActive = false
    return Boolean(stopped)
  } catch (error) {
    console.log('[KEEPALIVE][ANDROID] stop foreground service failed', error)
    foregroundActive = false
    return false
  }
}

export const resetBleForegroundFlag = () => {
  foregroundActive = false
}
