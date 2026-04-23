<template>
  <view class="device-page-wrap">
    <scroll-view class="device-page" scroll-y>
    <!-- 已绑定设备列表（置顶显示） -->
    <view class="my-devices" v-if="myDevices && myDevices.length">
      <view
        class="my-device-card"
        v-for="(d, idx) in myDevices"
        :key="d.name + '_' + (d.id || idx)"
      >
        <view class="my-device-header">
          <view class="my-device-title-row">
            <!-- 连接状态指示灯 -->
            <view
              class="connection-status-indicator"
              :class="{ connected: d.connected }"
            ></view>
            <text class="my-device-title">{{ d.deviceAlias || d.productName || '--' }}</text>
          </view>
          <text class="my-device-id">ID：{{ d.id || d.deviceId || '' }}</text>
        </view>
        <view class="my-device-body">
          <view class="my-watch-wrap">
            <view
              v-if="shouldShowBattery(d)"
              class="device-battery watch-battery"
              :class="{ empty: getDeviceBatteryPercent(d) === null, low: isDeviceBatteryLow(d) }"
            >
              <view class="battery-icon">
                <view
                  class="battery-fill"
                  :class="{ low: isDeviceBatteryLow(d) }"
                  :style="{ width: getBatteryFillWidth(d) }"
                ></view>
                <view class="battery-cap"></view>
              </view>
              <text class="battery-text">{{ formatDeviceBattery(d) }}</text>
            </view>
            <text v-else class="device-offline watch-offline">未连接</text>
            <image class="my-watch-img" src="/static/ui/common/device.png" mode="aspectFit"></image>
            <!-- 设备卡片显示版本号 -->
            <text class="my-watch-ver">{{ (d.version || '—') }}</text>
          </view>
        </view>
        <view class="my-device-actions">
          <view class="my-reconnect" :class="{ loading: isReconnectLoading(d) }" @tap="reconnectSpecific(d)">
            <image class="reconnect-icon" src="/static/ui/common/icon-loading.png" mode="aspectFit"></image>
            <text class="reconnect-text">{{ isReconnectLoading(d) ? '连接中...' : '重新连接' }}</text>
          </view>
          <text class="delete-link" @tap="openDeleteConfirm(d)">删除设备</text>
        </view>
      </view>
    </view>

    <view class="add-box" @tap="handleAddDevice">
      <text class="add-text">点击添加设备</text>
    </view>

    <view class="log-box" @tap="printCollectedLogs" v-if="debug">
      <text class="log-text">打印蓝牙日志</text>
    </view>

    <view class="status-box" @tap="printBleStatus" v-if="debug">
      <text class="status-text">打印连接状态</text>
    </view>

    <!-- 手动上报版本按钮 -->
    <view class="report-box" @tap="triggerReportInfo" v-if="debug">
      <text class="report-text">手动比较版本</text>
    </view>

    <!-- 调试：获取云端最新版本号 -->
    <view class="cloud-ver-box" @tap="debugFetchCloudVersion" v-if="debug">
      <text class="cloud-ver-text">获取云端版本号</text>
    </view>

    <!-- 调试：显示云端 filePath 地址 -->
    <view class="cloud-file-box" @tap="debugToastCloudFilePath" v-if="debug">
      <text class="cloud-file-text">显示云端 filePath 地址</text>
    </view>

    <!-- 调试：手动下载固件（仅下载，不升级） -->
    <view class="firmware-dl-box" @tap="debugDownloadFirmware" v-if="debug">
      <text class="firmware-dl-text">手动下载固件</text>
    </view>

    <!-- 调试：查看本地计算指标 -->
    <view class="metrics-debug-box" @tap="debugShowCalculatedMetrics" v-if="debug">
      <text class="metrics-debug-text">查看本地指标</text>
    </view>

    <!-- 调试：手动申请常驻通知 -->
    <view class="keepalive-box" @tap="debugStartKeepAlive" v-if="debug">
      <text class="keepalive-text">申请常驻通知</text>
    </view>

    <!-- 调试：手动触发24小时未连接提醒 -->
    <view class="reminder-box" @tap="debugTriggerReminder" v-if="debug">
      <text class="reminder-text">触发连接提醒</text>
    </view>

    <!-- 可用设备列表 -->
    <view class="available-card" v-if="showAvailable">
      <view class="available-header">
        <text class="available-title">可用设备</text>
        <text class="refresh-link" @tap="refreshScan">刷新</text>
      </view>
      <view class="device-list">
        <view
          class="device-item"
          v-for="item in devices"
          :key="item.deviceId || item.id"
          @tap="onConnectTap(item)"
        >
          <image
            class="bt-icon"
            src="/static/ui/common/icon-device.png"
            mode="aspectFit"
          ></image>
          <view class="device-item-col">
            <text class="device-name">{{ item.name || item.deviceName || item.localName }}</text>
            <text class="device-id">{{ (item.deviceId || item.id) ? `设备ID：${item.deviceId || item.id}` : '' }}</text>
          </view>
        </view>
        <view v-if="!devices.length" class="empty-tip">
          <text>{{
            scanning ? '正在搜索附近设备...' : '点击刷新重新搜索'
          }}</text>
        </view>
      </view>
    </view>

    

    <!-- 信息录入弹窗 -->
    <view class="form-mask" v-if="showFormModal" @tap="closeFormModal"></view>
    <view class="form-modal" v-if="showFormModal">
      <view class="form-title">{{ editMode ? '信息编辑' : '信息录入' }}</view>
      <view class="form-row">
        <text class="form-label">姓名</text>
        <input class="form-input" type="text" v-model="form.realname" placeholder="请输入姓名" />
      </view>
      <view class="form-row">
        <text class="form-label">性别</text>
        <picker mode="selector" :range="genderOptions" :value="formGenderIndex" @change="onFormGenderChange">
          <view class="form-input picker-input">{{ form.gender || '请选择' }}</view>
        </picker>
      </view>
      <view class="form-row">
        <text class="form-label">出生日期</text>
        <picker mode="date" :value="form.birthday" :start="birthdayStart" :end="birthdayEnd" @change="onFormBirthdayChange">
          <view class="form-input picker-input">{{ form.birthday || '请选择' }}</view>
        </picker>
      </view>
      <view class="form-actions">
        <text class="btn cancel" @tap="closeFormModal">取消</text>
        <text class="btn ok" @tap="confirmFormSave">保存</text>
      </view>
    </view>

    <!-- 绑定确认弹窗 -->
    <view class="del-mask" v-if="showBindConfirmModal" @tap="closeBindConfirmModal"></view>
    <view class="del-modal" v-if="showBindConfirmModal">
      <view class="del-title">绑定设备</view>
      <view class="del-content">是否绑定设备 {{ (pendingConnect && pendingConnect.name) || '' }} ？</view>
      <view class="del-actions">
        <text class="btn cancel" @tap="closeBindConfirmModal">取消</text>
        <text class="btn ok" @tap="confirmBindDevice">确认绑定</text>
      </view>
    </view>

    <!-- 删除设备弹窗 -->
    <view class="del-mask" v-if="showDeleteModal" @tap="closeDeleteModal"></view>
    <view class="del-modal" v-if="showDeleteModal">
      <view class="del-title">删除设备</view>
      <view class="del-content">确认删除设备 {{ (deleteTarget && deleteTarget.name) || '' }} ？</view>
      <view class="del-actions">
        <text class="btn cancel" @tap="closeDeleteModal">取消</text>
        <text class="btn ok" @tap="confirmDelete">确认删除</text>
      </view>
    </view>

    <!-- 蓝牙日志弹窗 -->
    <view class="ble-log-mask" v-if="showBleLogModal" @tap="closeBleLogModal"></view>
    <view class="ble-log-modal" v-if="showBleLogModal">
      <view class="ble-log-header">
        <text class="ble-log-title">蓝牙日志</text>
        <text class="ble-log-close" @tap.stop="closeBleLogModal">关闭</text>
      </view>
      <scroll-view class="ble-log-body" scroll-y>
        <view class="ble-log-line" v-for="(line, idx) in bleLogModalLines" :key="idx">
          {{ line }}
        </view>
      </scroll-view>
    </view>
    </scroll-view>

    <!-- OTA 进度条（底部可折叠） -->
    <view
      class="ota-bar"
      v-if="otaBarVisible"
      :class="{ collapsed: otaBarCollapsed, failed: otaBarStatus === 'failed', completed: otaBarStatus === 'completed' }"
    >
      <view class="ota-bar-header" @tap="toggleOtaBar">
        <view class="ota-bar-title-wrap">
          <text class="ota-bar-title">OTA 升级</text>
          <text class="ota-bar-sub" v-if="otaBarDesc">{{ otaBarDesc }}</text>
        </view>
        <view class="ota-bar-actions">
          <text class="ota-bar-percent">{{ otaBarPercent }}%</text>
          <text class="ota-bar-toggle">{{ otaBarCollapsed ? '展开' : '收起' }}</text>
        </view>
      </view>
      <view class="ota-bar-body" v-if="!otaBarCollapsed">
        <view class="ota-progress-track">
          <view class="ota-progress-fill" :style="{ width: otaBarPercent + '%' }"></view>
        </view>
      <view class="ota-progress-meta">
        <text class="ota-progress-step">{{ otaBarStepText }}</text>
        <text class="ota-progress-pack" v-if="otaBarPackText">{{ otaBarPackText }}</text>
      </view>
      <view class="ota-progress-status" v-if="otaBarStatusText">{{ otaBarStatusText }}</view>
    </view>
  </view>
  </view>
</template>

<script>
import bluetoothCurd from '@/utils/bluetoothCurd.ts'
import CryptoES from 'crypto-es'
import { forceSyncAll, buildDailyReportPayload, getRawDaySamples, markDeviceAsDeleted, clearDeviceDeletedMark, isDeviceDeleted, deleteDevicePendingUploads } from '../../services/bleData'
import {
  bindDevice,
  unbindDevice,
  getDevice,
  devicePropertyLog,
  deviceUpdate,
  propertySend,
  deviceAuthLogin,
  deviceAuthAccess,
  checkDeviceBind
} from '../../apis/module/device'
import store from '@/store'
import ws from '../../utils/websocket'
import { ensureUserInfo, ensureProjectId, getStoredUserInfo } from '@/services/session.ts'
import { otaUpgrade } from '../../apis/module/device'
import { ensureFirmwareUrl } from '@/utils/firmware.ts'
import { getAutoConnectTarget, triggerAutoConnectIfNeeded, ensureBleDiscovery, ensureAdapterReady, cancelAutoConnect, suppressAutoConnectFor, setManualScanMode } from '@/utils/bleAutoConnect.ts'
import {
  BLE_LOG_MAX_ENTRIES,
  formatBleLogRecord,
  persistBleLogRecord,
  readBleLogsFromStorage,
  clearBleLogsStorage
} from '@/utils/bleLogs.ts'
import { safeUniOn } from '@/utils/safeUni.ts'
import {
  getBleDeviceAddrByName,
  upsertBleDeviceAddr,
  removeBleDeviceAddr
} from '@/utils/bleDeviceMap.ts'
// 【P0 修复】导入 DeviceNameManager 单一数据源
import {
  setManualDeviceName,
  setResolveDeviceName,
  getDeviceName
} from '@/utils/bleDeviceNameManager.ts'
import {
  ensurePostNotificationsPermission,
  ensureIgnoreBatteryOptimizations
} from '@/utils/androidKeepAlive.ts'
import {
  ensureNotifyPermission,
  showBleServiceNotification
} from '@/utils/notification'
import { debugTriggerBleReminder } from '@/utils/bleConnectReminder'
// 导入资源管理器（用于确保异常路径的资源清理）
import {
	setManagedTimeout,
	setManagedInterval,
	clearManagedTimer,
	addManagedListener,
	removeManagedListener
} from '@/utils/bleResourceManager'
// 导入统一状态管理器
import { bleState } from '@/utils/bleUnifiedState'

// 参考 refer/物模型.json -> profile.productID
const PRODUCT_ID = 'watch'
const PRODUCT_NAME = '儿童手表'

export default {
  data() {
    return {
      // ====== 由 bleState 管理的变量已迁移 ======
      // showAvailable -> bleState.scan.showAvailable
      // scanning -> bleState.scan.scanning
      // connectedDeviceName -> bleState.connection.connectedDeviceName
      // isConnected -> bleState.connection.isConnected
      // deviceIdForSync -> bleState.connection.deviceIdForSync
      // helloAcknowledged -> bleState.connection.helloAcknowledged
      // reconnectLoadingKey -> bleState.reconnect.reconnectLoadingKey
      // reconnectLoadingTimer -> bleState.timers.reconnectLoadingTimer
      // _currentLoadingTitle -> bleState.loading.currentTitle
      // manualDisconnecting -> bleState.flags.manualDisconnecting
      // autoConnectLock -> bleState.flags.autoConnectLock
      // bleSecretKey -> bleState.security.secretKey
      // bleFallbackKey -> bleState.security.fallbackKey (readonly)
      // scanTimer -> bleState.timers.scanTimer
      // connectTimer -> bleState.timers.connectTimer
      // idleDisconnectTimer -> bleState.timers.idleDisconnectTimer
      // workTimeoutTimer -> bleState.timers.workTimeoutTimer
      // heartbeatTimer -> bleState.timers.heartbeatTimer
      // scanTimeoutTimer -> bleState.timers.scanTimeoutTimer
      // _tempBlueHandler -> bleState.events.tempHandler
      // _tempBlueHandlerId -> bleState.events.handlerId
      // ============================================

      devices: [],
      lastDevice: null,
      currentVersion: '',
      scanRequested: false,
      scanLockedUntilRefresh: false,
      // 响应式触发器，用于触发视图更新
      showAvailableTrigger: 0,
      connectionStateTrigger: 0,
      // BLE 连接状态（响应式，用于控制指示灯）
      bleConnected: false,
      authInfo: null,
      bleTextLogs: [],
      showBleLogModal: false,
      bleLogModalLines: [],
      // OTA 进度条
      otaBarVisible: false,
      otaBarCollapsed: false,
      otaBarPercent: 0,
      otaBarDesc: '',
      otaBarStep: '',
      otaBarStatus: '',
      otaBarPackIndex: 0,
      otaBarPackTotal: 0,
      otaBarUserCollapsed: false,
      // 设备列表（接口获取）
      myDevices: [],
      // 连接前信息录入
      showFormModal: false,
      pendingConnect: null,
      form: { realname: '', gender: '', birthday: '' },
      genderOptions: ['男', '女'],
      birthdayStart: '1900-01-01',
      birthdayEnd: '',
      // 绑定确认弹窗
      showBindConfirmModal: false,
      // 删除设备确认
      showDeleteModal: false,
      deleteTarget: null,
      deleteLoading: false,
      editMode: false,
      editingDevice: null,
      debug: false,
      // 扫描/自动连接控制
      autoConnectLastTryAt: 0,
      // send_end ACK 防重复标记
      sendEndAckWeJustReplied: false,
      liveRssi: 0,
      bleRssiTimer: null,
      // 连接成功指示灯计时器（5秒后自动熄灭）
      connectedIndicatorTimer: null,
      // 数据接收与断开策略
      lastBleDataAt: 0,
      heartbeatIntervalMs: 1000,
      // 记录扫描设备的绑定状态，避免重复请求
      bindingStatusCache: {},
      bindingStatusPending: {},
      // 递增版本号，用于在删除设备后让绑定状态缓存失效，避免必须重启
      bindingStatusVersion: 0,
      // 删除后短暂放行设备展示（避免服务端解绑延迟导致列表无法看到）
      recentlyUnbound: {},
      // 管理的资源ID集合（用于资源管理器）
      managedTimerIds: [],
      managedListenerIds: [],
      // 断开后的重连节流控制
      reconnectScheduled: false,
      lastDisconnectTs: 0,
      reconnectCooldownMs: 3000,
      cloudDevicesFetching: false,
      lastCloudDevicesFetchAt: 0,
      cloudBatteryFetching: false,
      lastCloudBatteryFetchAt: 0,
      batteryRefreshTimers: {},
      batteryFetchInFlight: {},
      batteryLastFetchAt: {},
      resolveByNameTarget: null,
      resolveByNameTimer: null,
      // 设备超时隐藏：记录每个设备最后被搜索到的时间戳
      deviceLastSeenAt: {},
      // 定时器：定期检查并移除超过10秒未被搜索到的设备
      deviceStaleTimer: null,
      // 设备超时时间（毫秒）
      deviceStaleTimeoutMs: 10000
    }
  },
  created() {
    // 读取上次连接设备记录（仅作“重新连接”展示依据）
    const last = uni.getStorageSync('LAST_BLE_DEVICE')
    this.lastDevice = last && (last.id || last.deviceId) ? last : null
    this.birthdayEnd = this.formatDate(new Date())
    this.loadMyDevices()
    this.loadCachedBleLogs()
  },
  onShow() {
    // 移除可能残留的临时监听器，确保仅注册全局页面级监听器
    if (bleState.events.tempHandler) {
      try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
      bleState.events.clearTempHandler()
    }
    safeUniOn('blue', this.handleBlueEvent)
    // 监听 BLE OTA 进度（由 bluetoothCurd 统一派发）
    safeUniOn('otaProgress', this.handleOtaProgress)
    // 监听云端 OTA 下发状态
    // 云端 OTA 下发状态已由 App.vue 全局处理，这里不再监听，避免重复
    // 调试入口：重放 BLE 数据与模拟 OTA 推送
    safeUniOn('debugBleReplay', this.debugReplayBluetoothJson)
    // 监听 App.vue 全局解析后的 BLE 事件
    safeUniOn('ble:payload', this.handleBlePayloadEvent)
    safeUniOn('ble:hello', this.handleBleHelloEvent)
    safeUniOn('ble:send_end', this.handleBleSendEndEvent)
    safeUniOn('ble:keys_ack', this.handleBleKeysAckEvent)
    safeUniOn('devicePropertyReport', this.handleDevicePropertyReport)
    // 监听自动连接请求（来自 bleAutoConnect.ts）
    safeUniOn('ble:auto_connect_request', this.handleAutoConnectRequest)
    // 监听自动连接成功事件（更新设备列表中的 connected 状态）
    safeUniOn('ble:deviceConnected', this.handleAutoDeviceConnected)
    // 启动5秒自动重连（如果还没启动）
    ensureBleDiscovery()
    // 轻量预热账户信息，确保信息录入弹窗能拿到默认姓名/性别/生日（不会强制网络请求）
    try { void ensureUserInfo({ force: false }) } catch (_) {}
    this.loadMyDevices()
    this.syncDevicesFromCloud('page_show')
    if (bleState.scan.showAvailable && !bleState.scan.scanning && !this.scanLockedUntilRefresh) {
      console.log('[BLE][SCAN] device page shown, resume scanning for available list')
      this.startScan({ reason: 'page_show_resume', keepExisting: true })
    } else {
      console.log('[BLE][SCAN] device page shown, list hidden or locked, no auto scan', {
        showAvailable: bleState.scan.showAvailable,
        scanLockedUntilRefresh: this.scanLockedUntilRefresh
      })
    }
  },
  onHide() {
    // 页面隐藏时，停止当前扫描并清理页面级定时器
    try {
      this.stopAvailableScan('page_hide')
    } catch (e) {
      console.log('[BLE][SCAN] stop onHide failed', e)
    }
    // 清理连接状态
    this.resolveByNameTarget = null
    this.clearResolveByNameTimer()
    if (bleState.reconnect.reconnectLoadingKey) {
      this.clearReconnectLoading(bleState.reconnect.reconnectLoadingKey)
    }
    // 隐藏 loading
    try {
      this.hideBleLoading(true)
    } catch (_) {}
    try {
      this.clearInWorkTimers()
    } catch (e) {
      console.log('[BLE][SCAN] page onHide cleanup failed', e)
    }
    this.clearBatteryRefreshTimers()
    // 取消全局 BLE 解析事件监听（页面隐藏时，避免重复注册）
    try { uni.$off('ble:payload', this.handleBlePayloadEvent) } catch (_) {}
    try { uni.$off('ble:hello', this.handleBleHelloEvent) } catch (_) {}
    try { uni.$off('ble:send_end', this.handleBleSendEndEvent) } catch (_) {}
    try { uni.$off('ble:keys_ack', this.handleBleKeysAckEvent) } catch (_) {}
    try { uni.$off('devicePropertyReport', this.handleDevicePropertyReport) } catch (_) {}
    // 清理受管理的资源（确保异常路径的资源清理）
    try {
      this.clearManagedResources()
    } catch (e) {
      console.log('[DevicePage] 清理受管理资源失败', e)
    }
  },
  onUnload() {
    // 页面卸载时清理页面级定时器与监听器，并停止扫描
    try { this.stopAvailableScan('page_unload') } catch (e) {}
    // 清理连接状态
    this.resolveByNameTarget = null
    this.clearResolveByNameTimer()
    if (bleState.reconnect.reconnectLoadingKey) {
      this.clearReconnectLoading(bleState.reconnect.reconnectLoadingKey)
    }
    // 隐藏 loading
    try {
      this.hideBleLoading(true)
    } catch (_) {}
    this.clearInWorkTimers()
    this.clearBatteryRefreshTimers()
    if (bleState.connection.deviceIdForSync) {
      forceSyncAll(bleState.connection.deviceIdForSync).catch((err) => {
        console.log('[BLE][SYNC] forceSyncAll onUnload failed', err)
      })
    }
    // 取消当前设备的属性订阅
    try {
      const dn = this.getDeviceNameForRequest()
      if (dn) this.subscribeDeviceProperty('up.unsub', PRODUCT_ID, dn)
      // OTA 订阅已迁移至 App.vue 全局处理，这里不再执行取消订阅，避免打断全局订阅
    } catch (e) {}
    // 清理蓝牙事件监听器
    uni.$off('blue', this.handleBlueEvent)
    try { uni.$off('devicePropertyReport', this.handleDevicePropertyReport) } catch (_) {}
    // 额外清理一次性临时监听器
    if (bleState.events.tempHandler) {
      try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
      bleState.events.clearTempHandler()
    }
    try {
      uni.$off('otaProgress', this.handleOtaProgress)
    } catch (e) {}
    // 云端 OTA 下发状态已由 App.vue 全局处理
    try { uni.$off('debugBleReplay', this.debugReplayBluetoothJson) } catch (e) {}
    // 取消全局 BLE 解析事件监听
    try { uni.$off('ble:payload', this.handleBlePayloadEvent) } catch (_) {}
    try { uni.$off('ble:hello', this.handleBleHelloEvent) } catch (_) {}
    try { uni.$off('ble:send_end', this.handleBleSendEndEvent) } catch (_) {}
    try { uni.$off('ble:keys_ack', this.handleBleKeysAckEvent) } catch (_) {}
    // 清理受管理的资源（确保异常路径的资源清理）
    try {
      this.clearManagedResources()
    } catch (e) {
      console.log('[DevicePage] 清理受管理资源失败', e)
    }
  },
  computed: {
    // 暴露 bleState.scan.showAvailable 给模板
    showAvailable() {
      // 通过访问触发器来建立依赖关系
      const trigger = this.showAvailableTrigger
      return bleState.scan.showAvailable
    },
    // 暴露 bleState.scan.scanning 给模板
    scanning() {
      return bleState.scan.scanning
    },
    hasLastDevice() {
      const d = this.lastDevice || uni.getStorageSync('LAST_BLE_DEVICE')
      return !!(d && (d.id || d.deviceId))
    },
    // 让性别选择器默认选中与表单一致的选项
    formGenderIndex() {
      const g = String(this.form?.gender || '').trim()
      const idx = this.genderOptions.findIndex((x) => x === g)
      return idx > -1 ? idx : 0
    },
    watchFontSize() {
      const str = bleState.connection.isConnected
        ? bleState.connection.connectedDeviceName || '未知设备'
        : '未连接设备'
      const len = (str || '').length
      const base = 56,
        min = 28,
        threshold = 6,
        reducePerChar = 2
      const size = base - Math.max(0, len - threshold) * reducePerChar
      return `${Math.max(min, size)}rpx`
    },
    otaBarStepText() {
      const map = {
        start: '写入 OTA 信息',
        downloading: '下载固件',
        downloaded: '下载完成',
        decoded: '解码完成',
        start_send: '开始发送',
        sending: '正在发送',
        frame_sent: '分片写入成功',
        ack: '设备确认 OTA',
        ack_data: '设备确认分片',
        completed: '发送完成',
        failed: '发送失败',
        download_fail: '下载失败',
        decode_fail: '解码失败',
        blocked: '已取消',
        cloud_task_created: 'OTA 任务已创建',
        cloud_downloading: '设备下载固件中',
        cloud_downloaded: '设备下载完成',
        cloud_installing: '设备写入固件中',
        cloud_rebooting: '设备即将重启',
        cloud_success: '升级成功',
        cloud_failed: '升级失败'
      }
      const stepKey = String(this.otaBarStep || '')
      const label = map[stepKey] || (stepKey ? stepKey : '准备中')
      return `阶段：${label}`
    },
    otaBarPackText() {
      const total = Number(this.otaBarPackTotal || 0)
      const index = Number(this.otaBarPackIndex || 0)
      if (total > 0 && index > 0) {
        return `包进度：${index}/${total}`
      }
      if (total > 0) {
        return `包进度：0/${total}`
      }
      return ''
    },
    otaBarStatusText() {
      if (this.otaBarStatus === 'completed') {
        if (this.otaBarStep === 'cloud_success') {
          return '设备升级成功'
        }
        return '发送完成，等待设备处理'
      }
      if (this.otaBarStatus === 'failed') {
        return '发送失败，请重试'
      }
      return ''
    }
  },
  methods: {
    // Loading 管理（已迁移到状态机，此函数保留用于向后兼容和特殊场景）
    // 状态机自动管理 CONNECTING 状态的 loading，一般不需要手动调用
    showBleLoading(title = '正在连接蓝牙中...') {
      console.log('[BLE][Loading] showBleLoading 被调用:', title)
      // 检查状态机是否已经在管理 loading
      try {
        const currentState = bleState.getStateDescription()

        console.log('[BLE][Loading] 当前状态机状态:', currentState)

        const isConnectingState = currentState.includes('Connecting') || currentState.includes('Reconnecting')
        const normalized = String(title || '').trim()
        const isScanningTitle = normalized.includes('搜索') || normalized.includes('扫描')

        console.log('[BLE][Loading] 检查:', {
          currentState,
          isConnectingState,
          title: normalized,
          isScanningTitle
        })

        // 只在 CONNECTING 状态时跳过手动调用（状态机会显示"正在连接蓝牙中..."）
        // SCANNING 状态时允许手动显示 "正在搜索设备..." 等提示
        if (isConnectingState) {
          console.log('[BLE][Loading] 状态机正在管理loading，跳过手动调用:', title)
          return
        }
      } catch (e) {
        console.log('[BLE][Loading] 状态机检查失败，使用原有逻辑:', e)
        // 状态机不可用，回退到原有逻辑
      }

      // 状态机未管理时，使用原有逻辑
      const normalized = String(title || '').trim()
      if (bleState.loading.currentTitle !== normalized) {
        try {
          console.log('[BLE][Loading] 调用 uni.showLoading:', normalized)
          uni.showLoading({ title: normalized, mask: true })
        } catch (_) {}
        bleState.loading.currentTitle = normalized
      } else {
        console.log('[BLE][Loading] loading 标题相同，跳过:', normalized)
      }
    },
    hideBleLoading(force = false) {
      // 检查状态机是否在管理 loading
      try {
        const currentState = bleState.getStateDescription()

        const isConnectingState = currentState.includes('Connecting') || currentState.includes('Reconnecting')

        // 只在 CONNECTING 状态时跳过手动隐藏（状态机会管理）
        // SCANNING 状态时允许手动隐藏 "正在搜索设备..." 等提示
        if (isConnectingState && !force) {
          console.log('[BLE][Loading] 状态机正在管理loading，跳过手动隐藏')
          return
        }
      } catch (e) {
        // 状态机不可用，回退到原有逻辑
      }

      // 隐藏 loading 并清理状态
      console.log('[BLE][Loading] 隐藏loading')
      try {
        uni.hideLoading()
      } catch (_) {
        // 某些平台在多次调用 hideLoading 时可能抛错，忽略
      }
      bleState.loading.clear()
    },
    // ========== 资源管理器辅助方法 ==========
    /**
     * 创建受管理的定时器（自动清理）
     */
    createManagedTimer(handler, delay, description = 'timer') {
      const id = setManagedTimeout(handler, delay, `[DevicePage] ${description}`)
      this.managedTimerIds.push(id)
      return id
    },
    /**
     * 创建受管理的周期性定时器（自动清理）
     */
    createManagedInterval(handler, interval, description = 'interval') {
      const id = setManagedInterval(handler, interval, `[DevicePage] ${description}`)
      this.managedTimerIds.push(id)
      return id
    },
    /**
     * 清除受管理的定时器
     */
    clearManagedTimer(id) {
      if (clearManagedTimer(id)) {
        const index = this.managedTimerIds.indexOf(id)
        if (index > -1) {
          this.managedTimerIds.splice(index, 1)
        }
      }
    },
    /**
     * 添加受管理的事件监听器（自动清理）
     */
    createManagedListener(eventName, handler, description = 'listener') {
      const id = addManagedListener(eventName, handler, `[DevicePage] ${description}`)
      this.managedListenerIds.push(id)
      return id
    },
    /**
     * 移除受管理的事件监听器
     */
    clearManagedListener(id) {
      if (removeManagedListener(id)) {
        const index = this.managedListenerIds.indexOf(id)
        if (index > -1) {
          this.managedListenerIds.splice(index, 1)
        }
      }
    },
    /**
     * 清理所有受管理的资源（定时器和监听器）
     */
    clearManagedResources() {
      let timerCount = 0
      for (const id of this.managedTimerIds) {
        if (clearManagedTimer(id)) {
          timerCount++
        }
      }
      this.managedTimerIds = []

      let listenerCount = 0
      for (const id of this.managedListenerIds) {
        if (removeManagedListener(id)) {
          listenerCount++
        }
      }
      this.managedListenerIds = []

      console.log('[DevicePage] 清理受管理资源', { timerCount, listenerCount })
    },
    // ========== 资源管理器辅助方法结束 ==========
    async syncDevicesFromCloud(reason = '') {
      const token = store.state['ithingsToken']
      if (!token) return
      if (this.cloudDevicesFetching) return
      const now = Date.now()
      if (this.lastCloudDevicesFetchAt && now - this.lastCloudDevicesFetchAt < 1500) {
        return
      }
      this.lastCloudDevicesFetchAt = now
      this.cloudDevicesFetching = true
      try {
        if (!store.state['ithingsProjectId']) {
          try { await ensureProjectId({ force: true }) } catch (_) {}
        }
        if (!store.state['ithingsProjectId']) {
          return
        }
        const unwrap = (raw) => {
          let current = raw
          while (current && typeof current === 'object' && current.data && typeof current.data === 'object') {
            current = current.data
          }
          return (current && typeof current === 'object') ? current : {}
        }
        const resp = await getDevice({})
        const payload = unwrap(resp)
        const list = Array.isArray(payload.list)
          ? payload.list
          : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload)
              ? payload
              : []
        const existing = (this.myDevices && this.myDevices.length)
          ? this.myDevices
          : []
        const existingByName = {}
        existing.forEach((item) => {
          const name = String(item?.name || item?.deviceName || '').trim()
          if (name) existingByName[name] = item
        })
        const resolveDeviceId = (deviceName, prev) => {
          const mapped = getBleDeviceAddrByName(deviceName)
          const prevId = String(prev?.deviceId || '').trim()
          const candidate = mapped || prevId
          if (!candidate) return ''
          const nameKey = this.normalizeDeviceKey(deviceName)
          const idKey = this.normalizeDeviceKey(candidate)
          if (nameKey && idKey && nameKey === idKey) return ''
          return candidate
        }
        const next = list
          .map((item) => {
            const deviceName = String(item?.deviceName || '').trim()
            if (!deviceName) return null
            // 过滤掉本地已标记为删除的设备（避免删除后又从云端同步回来）
            if (isDeviceDeleted(deviceName)) {
              console.log('[device] 跳过已删除设备（云端仍返回）:', deviceName)
              return null
            }
            const prev = existingByName[deviceName]
            return {
              name: deviceName,
              id: deviceName,
              deviceId: resolveDeviceId(deviceName, prev),
              serviceId: (prev?.serviceId || prev?.serviceID || '').toString().toUpperCase(),
              version: String(item?.version || prev?.version || ''),
              profile: prev?.profile || { realname: '', gender: '', birthday: '' },
              lastCheckedAt: Number(prev?.lastCheckedAt || 0),
              boundLocal: true,
              onlineSig: prev?.onlineSig || '',
              battery: prev?.battery ?? null,
              cloudId: item?.id,
              productID: item?.productID,
              productName: item?.productName,
              deviceAlias: item?.deviceAlias
            }
          })
          .filter(Boolean)
        this.myDevices = next
        this.persistMyDevices()
        this.devices = this.filterOutMyDevices(this.devices)
        void this.refreshDeviceBatteriesFromCloud('sync_devices')
      } catch (error) {
        console.log('[device] sync cloud devices failed', reason, error)
      } finally {
        this.cloudDevicesFetching = false
      }
    },
    // 从账户信息构造默认的录入表单（姓名、性别、出生日期）
    getDefaultFormFromAccount() {
      try {
        const user = (typeof getStoredUserInfo === 'function' ? getStoredUserInfo() : {}) || {}
        const pubTags = user && typeof user.pubTags === 'object' ? user.pubTags : null
        const realname = String(
          user.realname || user.realName || user.nickName || user.nickname || user.name || ''
        ).trim()
        let gender = ''
        const sexFromUser = typeof user.sex !== 'undefined' ? Number(user.sex) : undefined
        const sexFromPubTags = pubTags && typeof pubTags.sex !== 'undefined' ? Number(pubTags.sex) : undefined
        const sexNum = Number.isFinite(sexFromUser) ? sexFromUser : (Number.isFinite(sexFromPubTags) ? sexFromPubTags : undefined)
        if (sexNum === 1) gender = '男'
        else if (sexNum === 2) gender = '女'
        else if (typeof user.gender === 'string') {
          const g = String(user.gender)
          if (g.includes('男')) gender = '男'
          else if (g.includes('女')) gender = '女'
        } else if (pubTags && typeof pubTags.gender === 'string') {
          const g = String(pubTags.gender)
          if (g.includes('男')) gender = '男'
          else if (g.includes('女')) gender = '女'
        }
        let birthday = String(
          (user &&
            (user.birthday ||
              (pubTags && pubTags.birthday) ||
              (user.tags && user.tags.birthday))) ||
          ''
        )
        // 标准化生日格式为 YYYY-MM-DD（若是 YYYYMMDD 则转为连字符）
        if (/^\d{8}$/.test(birthday)) {
          birthday = `${birthday.slice(0, 4)}-${birthday.slice(4, 6)}-${birthday.slice(6, 8)}`
        }
        return { realname, gender, birthday }
      } catch (_) {
        return { realname: '', gender: '', birthday: '' }
      }
    },
    openEditMyDevice(d) {
      if (!d) return
      // 进入编辑模式并预填信息
      this.editMode = true
      this.editingDevice = d
      this.pendingConnect = {
        id: d.deviceId || d.id,
        name: d.name || ''
      }
      const profile = (d && d.profile) ? d.profile : this.getDefaultFormFromAccount()
      this.form = { ...profile }
      this.showFormModal = true
    },
    subscribeDeviceProperty(type = 'up.sub', productID, deviceName) {
      const pid = productID || PRODUCT_ID
      const dn = deviceName || this.getDeviceNameForRequest()
      if (!pid || !dn) return
      try {
        ws.sendWs({
          type,
          body: {
            code: 'devicePropertyReport',
            params: { productID: pid, deviceName: dn }
          }
        })
      } catch (e) {
        console.log('[WS] subscribe devicePropertyReport failed', e)
      }
    },
    // 调试：重放 refer/realData/bluetooth.json 的 BLE 文本日志
    async debugReplayBluetoothJson() {
      try {
        // 优先尝试通过 require 读取（构建期打包）
        let lines = []
        try {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const raw = require('../../refer/realData/bluetooth.json')
          if (Array.isArray(raw)) lines = raw
        } catch (_) {}
        if (!lines.length) {
          // 退回使用网络请求（部分打包环境可能不可用）
          const resp = await uni.request({ url: '/refer/realData/bluetooth.json', method: 'GET' })
          const data = resp?.data
          if (Array.isArray(data)) lines = data
        }
        if (!lines.length) {
          uni.showToast({ title: '未找到模拟数据', icon: 'none' })
          return
        }
        let count = 0
        for (const l of lines) {
          const idx = String(l).indexOf('{')
          if (idx > -1) {
            const jsonText = String(l).slice(idx)
            try {
              // 按照全局解析事件通道进行重放，保证与真实回调一致
              let payload = null
              try { payload = JSON.parse(jsonText) } catch (_) {}
              if (payload) {
                uni.$emit('ble:payload', { text: jsonText, payload })
              }
            } catch (e) {}
            count++
          }
        }
      } catch (e) {
        console.log('[DEBUG] 重放 BLE 日志失败', e)
      }
    },
    
    // BLE OTA 进度事件处理：转发到云端并写入本地日志
    handleOtaProgress(evt) {
      try {
        const step = String(evt?.step || '')
        const desc = String(evt?.desc || '')
        const percent = Number(evt?.percent || 0)
        const module = String(evt?.module || 'firmware')
        const source = String(evt?.source || '')
        if (source === 'ws') {
          return
        }
        this.updateOtaBarFromProgress(step, percent, desc, evt?.packIndex, evt?.packTotal)
        const dn = this.getDeviceNameForRequest()
        const pid = PRODUCT_ID
        if (!dn || !pid) return
        this.otaProgressUp(pid, dn, step, percent, desc, module)
      } catch (e) {
        console.log('[OTA] handleOtaProgress failed', e)
      }
    },
    toggleOtaBar() {
      const next = !this.otaBarCollapsed
      this.otaBarCollapsed = next
      this.otaBarUserCollapsed = next
    },
    updateOtaBarFromProgress(step, percent, desc, packIndex, packTotal) {
      const stepKey = String(step || '')
      const descText = String(desc || '').trim()
      const resolvedPack = this.resolvePackInfo(packIndex, packTotal, descText)
      const currentPack = {
        index: Number(this.otaBarPackIndex || 0),
        total: Number(this.otaBarPackTotal || 0)
      }
      const mergedPack = {
        total: resolvedPack.total > 0 ? resolvedPack.total : currentPack.total,
        index: resolvedPack.index > 0
          ? resolvedPack.index
          : (resolvedPack.total > 0 ? 0 : currentPack.index)
      }
      if (mergedPack.total > 0) {
        this.otaBarPackTotal = mergedPack.total
      }
      if (mergedPack.index > 0 || (mergedPack.total > 0 && mergedPack.index === 0)) {
        this.otaBarPackIndex = mergedPack.index
      }
      let percentNum = Number(percent)
      if (!Number.isFinite(percentNum) || percentNum <= 0) {
        percentNum = this.resolvePercentFromPack(
          mergedPack.index,
          mergedPack.total,
          this.otaBarPercent
        )
      }
      percentNum = Math.max(0, Math.min(100, Math.round(percentNum)))
      const isFailed = ['failed', 'download_fail', 'decode_fail', 'cloud_failed', 'blocked'].includes(stepKey)
      const isCompleted = stepKey === 'completed'
      const startSteps = [
        'start',
        'downloading',
        'downloaded',
        'decoded',
        'start_send',
        'sending',
        'ack',
        'ack_data',
        'frame_sent',
        'prepare',
        'prompt',
        'cloud_task_created'
      ]
      if (!this.otaBarVisible) {
        this.otaBarVisible = true
        this.otaBarCollapsed = false
        this.otaBarUserCollapsed = false
      } else if (startSteps.includes(stepKey) && !this.otaBarUserCollapsed) {
        this.otaBarCollapsed = false
      }
      this.otaBarStep = stepKey
      if (isFailed) {
        this.otaBarStatus = 'failed'
        this.otaBarDesc = this.getOtaDescWithPack(stepKey, descText || 'OTA 发送失败', mergedPack)
        if (percentNum > 0) {
          this.otaBarPercent = percentNum
        }
        return
      }
      if (isCompleted) {
        this.otaBarStatus = 'completed'
        this.otaBarDesc = this.getOtaDescWithPack(stepKey, descText || '发送完成，等待设备重启', mergedPack)
        this.otaBarPercent = 100
        // OTA 数据发送完成后，延迟隐藏进度条，提示用户重新连接设备
        setTimeout(() => {
          this.otaBarVisible = false
          this.otaBarPercent = 0
          this.otaBarStatus = ''
          this.otaBarStep = ''
          this.otaBarPackIndex = 0
          this.otaBarPackTotal = 0
          uni.showToast({
            title: '固件已发送，请等待设备重启后重新连接',
            icon: 'none',
            duration: 3000
          })
        }, 500)
        return
      }
      this.otaBarStatus = 'running'
      this.otaBarDesc = this.getOtaDescWithPack(stepKey, descText, mergedPack)
      this.otaBarPercent = percentNum
    },
    resolvePackInfo(packIndex, packTotal, descText) {
      let index = Number(packIndex)
      let total = Number(packTotal)
      if (!Number.isFinite(index)) index = 0
      if (!Number.isFinite(total)) total = 0
      if (!total || !index) {
        const match = String(descText || '').match(/(\d+)\s*\/\s*(\d+)/)
        if (match) {
          const parsedIndex = Number(match[1])
          const parsedTotal = Number(match[2])
          if (Number.isFinite(parsedIndex) && parsedIndex > 0) index = parsedIndex
          if (Number.isFinite(parsedTotal) && parsedTotal > 0) total = parsedTotal
        }
      }
      return { index, total }
    },
    resolvePercentFromPack(index, total, fallback) {
      if (total > 0 && index > 0) {
        return Math.min(99, Math.round((index / total) * 100))
      }
      return Number.isFinite(Number(fallback)) ? Number(fallback) : 0
    },
    getOtaDescWithPack(stepKey, descText, packInfo) {
      const packLabel = packInfo.total > 0 && packInfo.index > 0 ? `第 ${packInfo.index}/${packInfo.total} 包` : ''
      if (descText) {
        const hasPack = /(\d+)\s*\/\s*(\d+)/.test(descText)
        if (packLabel && !hasPack) {
          return `${descText}（${packLabel}）`
        }
        return descText
      }
      if (packLabel) {
        return `分包发送中（${packLabel}）`
      }
      return this.getOtaDescFallback(stepKey)
    },
    getOtaDescFallback(stepKey) {
      const map = {
        start: '已发送 OTA 信息',
        downloading: '正在下载固件',
        downloaded: '固件下载完成',
        decoded: '固件解码完成',
        start_send: '开始发送分包',
        sending: '分包发送中',
        frame_sent: '分片写入成功',
        ack: '设备已收到 OTA 信息',
        ack_data: '设备已确认分片',
        prepare: '准备升级',
        prompt: '等待确认升级',
        cloud_task_created: 'OTA 任务已创建'
      }
      return map[stepKey] || 'OTA 处理中'
    },
    // 统一上报 OTA 进度到云端属性
    async otaProgressUp(productID, deviceName, step, percent, desc, module = 'firmware') {
      if (!productID || !deviceName) return
    },
    extractIpFromPayload(payload) {
      if (!payload || typeof payload !== 'object') return ''
      const candidates = [
        payload.ip,
        payload.IP,
        payload.Ip,
        payload.addr,
        payload.address,
        payload.serverAddr,
        payload.ServerAddr
      ]
      for (const v of candidates) {
        const s = typeof v === 'string' ? v : ''
        if (!s) continue
        // 支持形如 "192.168.1.10:1883" 的 host:port，先取冒号前部分
        const host = s.includes(':') ? s.split(':')[0] : s
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
          return host
        }
      }
      return ''
    },
    async ensureDeviceAuthLogin(clientId, username, password, ipFromPayload) {
      if (!clientId || !username) return
      try {
        const ip = ipFromPayload || ''
        await deviceAuthLogin({
          clientID: String(clientId),
          username: String(username),
          password: password ? String(password) : '',
          ip
        })
      } catch (e) {
        console.log('[BLE][AUTH] deviceAuthLogin failed', e)
      }
    },
    async ensureDeviceAuthAccess(clientId, username, ipFromPayload, productID, deviceName) {
      if (!clientId || !username) return
      const ip = ipFromPayload || ''
      const pid = productID || PRODUCT_ID
      const dn = deviceName || this.getDeviceNameForRequest()
      if (!pid || !dn) return
      // 统一构造常用主题：基础、通配、控制
      // const subscribeTopics = [
      //   `$thing/down/property/${pid}/${dn}`,
      //   `$thing/down/service/${pid}/${dn}`,
      //   `$thing/down/action/${pid}/${dn}`
      // ]
      // const publishTopics = [
      //   `$thing/up/property/${pid}/${dn}`,
      //   `$thing/up/event/${pid}/${dn}`,
      //   `$thing/up/service/${pid}/${dn}`
      // ]
      // for (const t of subscribeTopics) {
      //   try {
      //     // 订阅权限
      //     await deviceAuthAccess({
      //       username: String(username),
      //       topic: t,
      //       clientID: String(clientId),
      //       access: 'subscribe',
      //       ip
      //     })
      //     // 发布权限（控制主题常用），失败不阻断
      //     if (t.includes('/control/')) {
      //       try {
      //         await deviceAuthAccess({
      //           username: String(username),
      //           topic: t,
      //           clientID: String(clientId),
      //           access: 'publish',
      //           ip
      //         })
      //       } catch (e2) {
      //         console.log('[BLE][AUTH] deviceAuthAccess publish ignore', t, e2?.msg || e2)
      //       }
      //     }
      //   } catch (e1) {
      //     console.log('[BLE][AUTH] deviceAuthAccess subscribe failed', t, e1?.msg || e1)
      //   }
      // }
      // for (const t of publishTopics) {
      //   try {
      //     // 订阅权限
      //     await deviceAuthAccess({
      //       username: String(username),
      //       topic: t,
      //       clientID: String(clientId),
      //       access: 'subscribe',
      //       ip
      //     })
      //     // 发布权限（控制主题常用），失败不阻断
      //     if (t.includes('/control/')) {
      //       try {
      //         await deviceAuthAccess({
      //           username: String(username),
      //           topic: t,
      //           clientID: String(clientId),
      //           access: 'publish',
      //           ip
      //         })
      //       } catch (e2) {
      //         console.log('[BLE][AUTH] deviceAuthAccess publish ignore', t, e2?.msg || e2)
      //       }
      //     }
      //   } catch (e1) {
      //     console.log('[BLE][AUTH] deviceAuthAccess subscribe failed', t, e1?.msg || e1)
      //   }
      // }
    },
    // 统一获取用于请求的设备名称，尽量避免为空
    getDeviceNameForRequest() {
      try {
        const fromConnected = bleState.connection.connectedDeviceName || ''
        const fromBlueCfgName = (bluetoothCurd?.blueConfig?.deviceName || '')
        const fromDevInfo0 = (bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || '')
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const fromActive = active?.deviceName || active?.name || ''
        const directCandidate = [fromConnected, fromBlueCfgName, fromDevInfo0, fromActive]
          .find((v) => typeof v === 'string' && v.trim()) || ''
        if (directCandidate) {
          return String(directCandidate).trim()
        }
        const isConnected = Boolean(bleState.connection.isConnected || bluetoothCurd?.blueConfig?.isConnect)
        if (!isConnected) {
          return ''
        }
        const lastCached = (this.lastDevice || uni.getStorageSync('LAST_BLE_DEVICE')) || {}
        const fromLast = (lastCached && lastCached.name) ? lastCached.name : ''
        return String(fromLast || '').trim()
      } catch (_) {
        return ''
      }
    },
    // 统一获取用于请求的当前设备版本，尽量避免为空
    getVersionForRequest(deviceName) {
      try {
        // 优先使用本次会话的版本信息
        let ver = String(this.currentVersion || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[4] || '')
        if (ver && ver.trim()) return ver.trim()

        // 根据设备名从接口设备列表中兜底
        const dn = deviceName || this.getDeviceNameForRequest()
        if (dn) {
          const my = this.findMyDeviceByName(dn)
          if (my && my.version && String(my.version).trim()) {
            return String(my.version).trim()
          }
        }

        return ''
      } catch (_) {
        return ''
      }
    },
    async bindDeviceLegacy(productID, deviceName, productName) {
      if (!productID || !deviceName) return false
      try {
        console.log('[BLE][BIND] legacy bind flow start', { productID, productName, deviceName })
      } catch (_) {}
      try {
        if (bluetoothCurd && bluetoothCurd.blueConfig) {
          bluetoothCurd.blueConfig.productID = productID
          // 【P0 修复】使用 DeviceNameManager 设置设备名称（优先级保护）
          // 只有在 DeviceNameManager 接受设置后才更新 blueConfig.deviceName
          if (setManualDeviceName(deviceName, 'bleBind.legacyBindFlow')) {
            bluetoothCurd.blueConfig.deviceName = deviceName
          }
        }
      } catch (e) {
        console.log('[BLE][BIND] cache identifiers failed', e)
      }
      try {
        const saved = this.findMyDeviceByName(deviceName)
        if (saved && saved.boundLocal) {
          try { console.log('[BLE][BIND] skip legacy bind, already marked local', { deviceName }) } catch (_) {}
          return true
        }
      } catch (_) {}
      let loadingShown = false
      try {
        uni.showLoading({ title: '设备绑定中...', mask: true })
        loadingShown = true
      } catch (_) {}
      try {
        await bindDevice({
          device: { productID, productName: productName || PRODUCT_NAME, deviceName },
          // self: true,
          hideLoading: true,
          hideToast: true
        })
        try { console.log('[BLE][BIND] legacy bind success', { productID, deviceName }) } catch (_) {}
        try { this.updateMyDeviceBoundLocal(deviceName, true) } catch (_) {}
        try {
          const key = this.normalizeDeviceKey(deviceName)
          if (key) this.bindingStatusCache[key] = 'blocked'
        } catch (_) {}
        // 绑定成功后同步更新 LAST_BLE_DEVICE 和 ACTIVE_DEVICE_FOR_TODAY
        const currentDeviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress || bleState.connection.deviceIdForSync || ''
        const lastDevice = { id: currentDeviceId || '', name: deviceName }
        this.lastDevice = lastDevice
        try { uni.setStorageSync('LAST_BLE_DEVICE', lastDevice) } catch (_) {}
        try {
          const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
          uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
            deviceName: deviceName,
            deviceId: currentDeviceId || active.deviceId || '',
            profileName: active.profileName || ''
          })
        } catch (_) {}
        // 绑定成功后上报 registration_date
        void this.reportRegistrationDate(productID, deviceName)
        uni.showToast({ title: '设备已绑定', icon: 'success' })
        return true
      } catch (err) {
        const code = err?.code ?? err?.errCode
        const message = String(err?.msg || err?.message || '')
        try { console.log('[BLE][BIND] legacy bind failed', { productID, deviceName, code, message, raw: err }) } catch (_) {}
        if (code === 2000007 || /已绑定/.test(message)) {
          uni.showToast({ title: '设备已被其他账号绑定', icon: 'none' })
        } else {
          uni.showToast({ title: message || '设备绑定失败', icon: 'none' })
        }
        return false
      } finally {
        if (loadingShown) {
          try { uni.hideLoading() } catch (_) {}
        }
      }
    },
    // 上报设备注册时间（仅在绑定设备时调用一次）
    async reportRegistrationDate(productID, deviceName) {
      if (!productID || !deviceName) return
      console.log('[BLE][REG_DATE] reportRegistrationDate 开始', { productID, deviceName })
      try {
        const STORAGE_KEY_REG_DATES = 'BLE_DEVICE_REGISTRATION_DATES'
        let registrationDate = Date.now()

        // 尝试从本地存储获取已有的注册时间
        try {
          const storedDates = uni.getStorageSync(STORAGE_KEY_REG_DATES) || {}
          const existing = storedDates[deviceName]
          if (existing) {
            registrationDate = existing
            console.log('[BLE][REG_DATE] 使用已保存的注册时间:', registrationDate)
          } else {
            // 首次绑定，保存注册时间
            storedDates[deviceName] = registrationDate
            uni.setStorageSync(STORAGE_KEY_REG_DATES, storedDates)
            console.log('[BLE][REG_DATE] 首次绑定，保存注册时间:', registrationDate)
          }
        } catch (e) {
          console.log('[BLE][REG_DATE] 存储注册时间失败', e)
        }

        // 构建上报数据
        const payloadObj = {
          registration_date: registrationDate
        }

        // 获取设备ID（如果有）
        const dev = this.findMyDeviceByName(deviceName)
        const deviceAddr = dev?.deviceId || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] || bleState.connection.deviceIdForSync || ''
        if (deviceAddr) {
          Object.assign(payloadObj, { device_id: deviceAddr })
        }

        console.log('[BLE][REG_DATE] 执行上报:', JSON.stringify(payloadObj))
        await propertySend({
          productID,
          deviceName,
          data: JSON.stringify(payloadObj),
          shadowControl: 4,
          self: true,
          hideLoading: true,
          hideToast: true
        })

        // 更新本地设备记录中的 registration_date
        if (dev) {
          // 【P0 修复】使用统一的设备名称匹配逻辑（忽略大小写）
          const normalizeName = (name) => String(name || '').trim().toLowerCase()
          const idx = this.myDevices.findIndex((d) => normalizeName(d.name) === normalizeName(deviceName))
          if (idx > -1) {
            this.$set(this.myDevices, idx, { ...this.myDevices[idx], registration_date: registrationDate })
          }
        }

        console.log('[BLE][REG_DATE] 上报成功')
      } catch (e) {
        console.log('[BLE][REG_DATE] 上报失败', e)
      }
    },
    async ensureNotifyOnline(productID, deviceName, forceReport = false) {
      if (!productID || !deviceName) return
      console.log('[BLE][ONLINE] ensureNotifyOnline 开始', { productID, deviceName, forceReport })
      try {
        const user = (typeof getStoredUserInfo === 'function' ? getStoredUserInfo() : null) || {}
        console.log('[BLE][ONLINE] getStoredUserInfo 返回:', user)
        const pubTags = user && typeof user.pubTags === 'object' ? user.pubTags : null
        const privateTags = user && typeof user.tags === 'object' ? user.tags : null

        // 参考调试页面：直接从登录用户信息提取字段
        const userName = user?.userName || ''
        let genderVal
        if (typeof user?.sex === 'number') {
          genderVal = user.sex === 1 ? 1 : user.sex === 2 ? 0 : undefined
        } else if (typeof pubTags?.sex === 'number') {
          genderVal = pubTags.sex === 1 ? 1 : pubTags.sex === 2 ? 0 : undefined
        }
        const birthday = user?.birthday || pubTags?.birthday || ''
        const nation = user?.nation || pubTags?.nation || user?.info?.nation || ''

        console.log('[BLE][ONLINE] 从登录用户提取的字段:', {
          userName,
          genderVal,
          birthday,
          nation
        })

        // 如果登录用户信息为空，尝试从设备 profile 获取
        const dev = this.findMyDeviceByName(deviceName) || this.findMyDeviceById(bleState.connection.deviceIdForSync)
        let finalUserName = userName
        let finalGender = genderVal
        let finalBirthday = birthday
        let finalNation = nation

        if (dev && dev.profile) {
          if (!finalUserName) finalUserName = String(dev.profile.realname || '').trim()
          if (finalGender === undefined) {
            const g = String(dev.profile.gender || '').trim()
            finalGender = g.includes('男') ? 1 : g.includes('女') ? 0 : undefined
          }
          if (!finalBirthday) finalBirthday = dev.profile.birthday ? String(dev.profile.birthday) : ''
          if (!finalNation) {
            const pickNation = (...values) => {
              for (const val of values) {
                if (typeof val === 'string') {
                  const trimmed = val.trim()
                  if (trimmed) return trimmed
                } else if (typeof val === 'number' && Number.isFinite(val)) {
                  const trimmed = String(val).trim()
                  if (trimmed) return trimmed
                }
              }
              return ''
            }
            finalNation = pickNation(dev.profile.nation)
          }
        }

        const deviceAddr = bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] || bleState.connection.deviceIdForSync || ''

        // 构建上报数据
        const payloadObj = {}
        if (deviceAddr) Object.assign(payloadObj, { device_id: deviceAddr })

        if (finalUserName) Object.assign(payloadObj, { user_name: finalUserName })
        if (typeof finalGender === 'number') Object.assign(payloadObj, { gender: finalGender })
        if (finalBirthday) {
          // 生日格式处理：YYYY-MM-DD 格式
          let formattedBirthday = String(finalBirthday).trim()
          // 如果包含时分秒，只取日期部分
          if (formattedBirthday.includes(' ')) {
            formattedBirthday = formattedBirthday.split(' ')[0]
          }
          Object.assign(payloadObj, { birthday: formattedBirthday })
        }
        if (finalNation) Object.assign(payloadObj, { nation: finalNation })

        console.log('[BLE][ONLINE] 准备上报的数据:', payloadObj)

        // 签名检查（仅在非强制模式下）
        if (!forceReport) {
          const genderLabel = typeof finalGender === 'number' ? (finalGender === 1 ? '男' : '女') : ''
          const formatSigBirthday = (raw) => {
            if (!raw) return ''
            const str = String(raw).trim()
            if (/^\d{8}$/.test(str)) {
              return `${str.slice(0,4)}-${str.slice(4,6)}-${str.slice(6,8)}`
            }
            return str
          }
          const sigProfile = {
            realname: finalUserName,
            gender: genderLabel,
            birthday: formatSigBirthday(finalBirthday),
            nation: finalNation
          }
          const newSig = this.computeProfileSig(sigProfile)
          const oldSig = dev?.onlineSig || ''

          console.log('[BLE][ONLINE] 签名检查', {
            newSig,
            oldSig,
            willSkip: newSig && newSig === oldSig,
            forceReport
          })

          if (newSig && newSig === oldSig) {
            console.log('[BLE][ONLINE] 签名无变化，跳过上报')
            return
          }

          if (newSig !== oldSig) {
            console.log('[BLE][ONLINE] 签名有变化，执行上报')
          }
        } else {
          console.log('[BLE][ONLINE] 强制上报模式，跳过签名检查')
        }

        // 执行上报
        console.log('[BLE][ONLINE] 执行上报:', JSON.stringify(payloadObj))
        await propertySend({
          productID,
          deviceName,
          data: JSON.stringify(payloadObj),
          shadowControl: 4,
          self: true,
          hideLoading: true,
          hideToast: true
        })

        // 更新签名（仅当有有效用户信息时）
        if (finalUserName || finalBirthday || finalNation) {
          const genderLabel = typeof finalGender === 'number' ? (finalGender === 1 ? '男' : '女') : ''
          const formatSigBirthday = (raw) => {
            if (!raw) return ''
            const str = String(raw).trim()
            if (/^\d{8}$/.test(str)) {
              return `${str.slice(0,4)}-${str.slice(4,6)}-${str.slice(6,8)}`
            }
            return str
          }
          const sigProfile = {
            realname: finalUserName,
            gender: genderLabel,
            birthday: formatSigBirthday(finalBirthday),
            nation: finalNation
          }
          const newSig = this.computeProfileSig(sigProfile)
          try { this.updateMyDeviceOnlineSig(deviceName, newSig) } catch (_) {}
        }

        console.log('[BLE][ONLINE] 上报成功')
        await this.reportTodayMetrics(productID, deviceName)
      } catch (e) {
        console.log('[BLE][ONLINE] notify failed', e)
      }
    },
    // 移除版本上报，仅保留本地比较（保留方法名以兼容，但不执行上报）
    async reportInfo(productID, deviceName) {
      // 兼容旧调用：改为执行本地版本比较
      if (!productID || !deviceName) return
      try {
        await this.checkAndLogCloudVersion(productID, deviceName)
      } catch (e) {
        console.log('[REPORT] reportInfo shim failed', e)
      }
    },
    // 语义化版本比较：委托给 App.vue 全局方法
    compareVersionStrings(a, b) {
      return getApp().compareVersionStrings(a, b)
    },
    // 获取云端固件版本：委托给 App.vue 全局方法
    async fetchCloudLatestVersion(productID) {
      return await getApp().fetchCloudLatestVersion(productID)
    },
    // 获取固件详情：委托给 App.vue 全局方法
    async fetchLatestFirmwareDetail(productID) {
      return await getApp().fetchLatestFirmwareDetail(productID)
    },
    // 比较本地与云端版本并触发 OTA 弹窗：委托给 App.vue 全局方法
    async checkAndLogCloudVersion(productID, deviceName) {
      const localVer = this.currentVersion || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[4] || ''
      if (!productID || !deviceName || !localVer) return
      const app = getApp()
      const detail = await app.fetchLatestFirmwareDetail(productID)
      if (!detail || !detail.versions) return
      const cloudVer = detail.versions
      const cmp = app.compareVersionStrings(localVer, cloudVer)
      if (cmp < 0) {
        try {
          if (bluetoothCurd && bluetoothCurd.blueConfig && bluetoothCurd.blueConfig.ota) {
            bluetoothCurd.blueConfig.ota.versions = cloudVer
            bluetoothCurd.blueConfig.ota.bin_url = detail.fileUrl
            if (detail.md5_16) bluetoothCurd.blueConfig.ota.md5_16 = detail.md5_16
            if (detail.pack_size) bluetoothCurd.blueConfig.ota.pack_size = detail.pack_size
          }
        } catch (_) {}
        try {
          uni.$emit('otaPrompt', {
            source: 'cloud_version_check',
            localVer,
            versions: detail.versions,
            fileUrl: detail.fileUrl,
            md5_16: detail.md5_16,
            pack_size: detail.pack_size
          })
        } catch (e) {
          console.log('[OTA] emit global prompt failed', e)
        }
      }
    },
    // 手动比较版本入口（点击按钮触发）
    async triggerReportInfo() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        if (!dn) {
          uni.showToast({ title: '请先连接设备', icon: 'none' })
          return
        }
        // 获取本地与云端版本并进行比较，同时弹窗展示版本信息
        const localVer = this.currentVersion || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[4] || ''
        const cloudVer = await this.fetchCloudLatestVersion(pid)
        console.log(localVer,'localVer');
        console.log(cloudVer,'cloudVer');
        if (!localVer) {
          uni.showToast({ title: '本地版本未知，请先连接并获取设备信息', icon: 'none' })
          return
        }
        if (!cloudVer) {
          uni.showToast({ title: '云端版本获取失败', icon: 'none' })
          // 仍记录日志方便排查
          return
        }
        const cmp = this.compareVersionStrings(localVer, cloudVer)
        let resultText = ''
        if (cmp < 0) {
          resultText = `检测到新版本\n本地 ${localVer} < 云端 ${cloudVer}`
          try {
            if (bluetoothCurd && bluetoothCurd.blueConfig && bluetoothCurd.blueConfig.ota) {
              bluetoothCurd.blueConfig.ota.versions = cloudVer
            }
          } catch (_) {}
          // 直接触发全局 OTA 弹窗
          try {
            const detail = await this.fetchLatestFirmwareDetail(pid)
            if (detail && detail.versions && detail.fileUrl) {
              try {
                bluetoothCurd.blueConfig.ota.versions = detail.versions
                bluetoothCurd.blueConfig.ota.bin_url = detail.fileUrl
                if (detail.md5_16) bluetoothCurd.blueConfig.ota.md5_16 = detail.md5_16
                if (detail.pack_size) bluetoothCurd.blueConfig.ota.pack_size = detail.pack_size
              } catch (_) {}
              uni.$emit('otaPrompt', {
                source: 'manual_compare',
                force: true,
                localVer,
                versions: detail.versions,
                fileUrl: detail.fileUrl,
                md5_16: detail.md5_16,
                pack_size: detail.pack_size
              })
            } else {
              uni.showModal({
                title: '版本更新',
                content: `${resultText}\n\n固件包信息获取失败，请稍后重试。`,
                showCancel: false
              })
            }
          } catch (e) {
            console.log('[OTA] manual compare global prompt failed', e)
          }
          // 新版本场景下不再弹“版本比较结果”，改为走全局升级弹窗
          return
        } else if (cmp > 0) {
          resultText = `本地版本高于云端\n本地 ${localVer} > 云端 ${cloudVer}`
        } else {
          resultText = `已是最新版本：${localVer}`
        }
        uni.showModal({
          title: '版本比较结果',
          content: `本地版本：${localVer}\n云端版本：${cloudVer}\n\n${resultText}`,
          showCancel: false
        })
      } catch (e) {
        uni.showToast({ title: '比较失败，请稍后重试', icon: 'none' })
      }
    },
    async reportTodayMetrics(productID, deviceName) {
      if (!productID || !deviceName) return
      try {
        const payload = await buildDailyReportPayload()
        if (!payload) {
          console.log('[BLE][ONLINE] skip daily report: empty payload')
          return
        }
        const data = JSON.stringify(payload)
        await propertySend({
          productID,
          deviceName,
          data,
          shadowControl: 4,
          self: true,
          hideLoading: true,
          hideToast: true
        })
      } catch (error) {
        console.log('[BLE][ONLINE] daily report failed', error)
      }
    },
    // 调试：获取云端最新版本号并弹窗显示
    async debugFetchCloudVersion() {
      try {
        const pid = PRODUCT_ID
        const latest = await this.fetchCloudLatestVersion(pid)
        if (latest) {
          uni.showModal({ title: '云端最新版本', content: String(latest), showCancel: false })
        } else {
          uni.showToast({ title: '云端暂无版本', icon: 'none' })
        }
      } catch (e) {
        uni.showToast({ title: '获取失败，请稍后重试', icon: 'none' })
        console.log('[DEBUG] 获取云端版本失败', e)
      }
    },
    // 调试：获取云端最新版本并 Toast 其 filePath 地址
    async debugToastCloudFilePath() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        const localVer = this.getVersionForRequest(dn)
        if (!pid || !dn || !localVer) {
          uni.showToast({ title: '参数不足：请连接设备', icon: 'none' })
          return
        }
        const resp = await otaUpgrade({ productID: pid, deviceName: dn, version: localVer, startUpdate: false, hideLoading: true })
        const root = resp?.data?.data || resp?.data || resp || {}
        const fw = root?.firmware || {}
        const files = Array.isArray(fw?.files) ? fw.files : []
        if (!files.length) {
          uni.showToast({ title: '云端暂无版本', icon: 'none' })
          return
        }
        const f0 = files[0]
        const rawUrl = f0?.fileUrl || f0?.filePath || ''
        const fullUrl = ensureFirmwareUrl(String(rawUrl || ''))
        if (!fullUrl) {
          uni.showToast({ title: '云端暂无下载地址', icon: 'none' })
          return
        }
        uni.showToast({ title: fullUrl, icon: 'none', duration: 3500 })
      } catch (e) {
        uni.showToast({ title: '获取失败，请稍后重试', icon: 'none' })
        console.log('[DEBUG] 获取云端 filePath 失败', e)
      }
    },
    // 简单模式：手动下载固件按钮仅触发接口调用，不做其他逻辑
    async debugDownloadFirmware() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        const localVer = this.getVersionForRequest(dn)
        if (!pid || !dn || !localVer) {
          uni.showToast({ title: '参数不完整', icon: 'none' })
          try { console.log('[OTA][SIMPLE] 参数不完整，跳过调用', { productID: pid, deviceName: dn, version: localVer }) } catch (_) {}
          return
        }
        const reqBody = { productID: pid, deviceName: dn, version: localVer, startUpdate: false }
        try { console.log('[OTA][SIMPLE] 请求 info/ota/upgrade', reqBody) } catch (_) {}
        uni.showLoading({ title: '请求中...', mask: false })
        const resp = await otaUpgrade({ ...reqBody, hideLoading: true })
        try { uni.hideLoading() } catch (_) {}
        try { console.log('[OTA][SIMPLE] 响应', resp) } catch (_) {}
        const msg = resp?.data?.msg || resp?.msg || '已调用接口'
        uni.showToast({ title: String(msg), icon: 'none' })
      } catch (e) {
        try { uni.hideLoading() } catch (_) {}
        try { console.log('[OTA][SIMPLE] 请求失败', e) } catch (_) {}
        uni.showToast({ title: '请求失败', icon: 'none' })
      }
    },
    // 调试：展示本地计算的步数/光照/睡眠/心率指标
    async debugShowCalculatedMetrics() {
      try {
        const payload = await buildDailyReportPayload()
        if (!payload) {
          uni.showToast({ title: '暂无本地指标', icon: 'none' })
          return
        }
        const rawSamples = getRawDaySamples()
        if (rawSamples) {
          try {
            console.log('[DEBUG] 本地指标原始数组', {
              date: rawSamples.date,
              accelerometer: rawSamples.accelerometer,
              lux: rawSamples.lux,
              heart: rawSamples.heart
            })
          } catch (e) {
            console.log('[DEBUG] 打印原始数组失败', e)
          }
        } else {
          console.log('[DEBUG] 无原始数组可打印')
        }
        const { day_steps: steps, sleep_time: sleep, lux, heart_rate: heart } = payload
        const fmtNum = (val) => (Number.isFinite(val) && val >= 0 ? String(val) : '—')
        const lines = [
          `步数：${fmtNum(steps?.value)} 步`,
          `光照：${fmtNum(lux?.value)} lux（${this.formatDebugTimestamp(lux?.timestamp)}）`,
          `心率：${fmtNum(heart?.value)} bpm（${this.formatDebugTimestamp(heart?.timestamp)}）`,
          `睡眠：${fmtNum(sleep?.sleep_time)} 分钟`,
          `睡眠区间：${this.formatDebugTimestamp(sleep?.start_time)} ~ ${this.formatDebugTimestamp(sleep?.stop_time)}`
        ]
        uni.showModal({ title: '本地计算指标', content: lines.join('\n'), showCancel: false })
      } catch (error) {
        console.log('[DEBUG] 获取本地指标失败', error)
        uni.showToast({ title: '获取失败', icon: 'none' })
      }
    },
    // 调试：手动申请常驻通知
    async debugStartKeepAlive() {
      try {
        ensurePostNotificationsPermission({ force: true })
        ensureIgnoreBatteryOptimizations({ force: true })
        const enabled = await ensureNotifyPermission()
        if (enabled) {
          await showBleServiceNotification()
          uni.showToast({ title: '已申请常驻通知', icon: 'success' })
        }
      } catch (error) {
        console.log('[DEBUG] 申请常驻通知失败', error)
        uni.showToast({ title: '申请失败', icon: 'none' })
      }
    },
    // 调试：手动触发24小时未连接提醒通知
    debugTriggerReminder() {
      try {
        debugTriggerBleReminder()
        uni.showToast({ title: '已触发提醒通知', icon: 'success' })
      } catch (error) {
        console.log('[DEBUG] 触发提醒失败', error)
        uni.showToast({ title: '触发失败', icon: 'none' })
      }
    },
    clearScanTimer() {
      if (bleState.timers.scanTimer) {
        clearTimeout(bleState.timers.scanTimer)
        bleState.timers.scanTimer = null
      }
    },
    clearConnectTimer() {
      if (bleState.timers.connectTimer) {
        clearTimeout(bleState.timers.connectTimer)
        bleState.timers.connectTimer = null
      }
    },
    // 扫描策略改为页面级按需触发，不再维护额外的周期扫描定时器
    // 会话内断开策略：
    // 1) 闲置断开：超过一定时间未收到数据则主动断开
    // 2) 兜底超时：会话超过最大时长仍未结束则主动断开
    setupInWorkTimers() {
      this.clearInWorkTimers()
      const idleWindowMs = 12000 // 12s 无数据判定闲置
      const checkIntervalMs = 5000
      const workTimeoutMs = 120000 // 2min 兜底断开
      bleState.timers.idleDisconnectTimer = setInterval(() => {
        try {
          if (!bleState.connection.isConnected) return
          const last = this.lastBleDataAt || 0
          const now = Date.now()
          const idle = now - last
          if (idle >= idleWindowMs) {
            bleState.flags.manualDisconnecting = true
            try {
              bluetoothCurd.closeBLEConnection(this.pendingConnect?.id || bleState.connection.deviceIdForSync)
            } catch (e) {
              console.log('[BLE][IDLE] close connection error', e)
            }
          }
        } catch (e) {
          console.log('[BLE][IDLE] check error', e)
        }
      }, checkIntervalMs)
      bleState.timers.workTimeoutTimer = setTimeout(() => {
        try {
          if (!bleState.connection.isConnected) return
          bleState.flags.manualDisconnecting = true
          try {
            bluetoothCurd.closeBLEConnection(this.pendingConnect?.id || bleState.connection.deviceIdForSync)
          } catch (e) {
            console.log('[BLE][TIMEOUT] close connection error', e)
          }
        } catch (e) {
          console.log('[BLE][TIMEOUT] handler error', e)
        }
      }, workTimeoutMs)
    },
    clearInWorkTimers() {
      if (bleState.timers.idleDisconnectTimer) {
        try { clearInterval(bleState.timers.idleDisconnectTimer) } catch (_) {}
        bleState.timers.idleDisconnectTimer = null
      }
      if (bleState.timers.workTimeoutTimer) {
        try { clearTimeout(bleState.timers.workTimeoutTimer) } catch (_) {}
        bleState.timers.workTimeoutTimer = null
      }
      this.stopRssiPolling()
      this.stopBleHeartbeat()
    },
    ensureBleKey() {
      if (!bleState.security.secretKey) {
        try {
          bleState.security.secretKey = CryptoES.enc.Utf8.parse(bleState.security.fallbackKey)
        } catch (error) {
          console.log('[BLE][SECURITY] parse fallback key failed', error)
          bleState.security.secretKey = null
        }
      }
      return bleState.security.secretKey
    },
    updateBleKey(keyString) {
      if (!keyString || typeof keyString !== 'string') {
        return
      }
      try {
        bleState.security.secretKey = CryptoES.enc.Utf8.parse(keyString)
        // 注意: fallbackKey 是只读的，保持默认值 'yk_secret_663432'
        console.log('[BLE][SECURITY] updated key from payload')
      } catch (error) {
        console.log('[BLE][SECURITY] update key failed', error)
      }
    },
    encryptEcbHex(message) {
      const key = bleState.security.secretKey || this.ensureBleKey()
      if (!key) {
        return ''
      }
      const encrypted = CryptoES.AES.encrypt(message, key, {
        mode: CryptoES.mode.ECB,
        padding: CryptoES.pad.ZeroPadding
      })
      return CryptoES.enc.Hex.stringify(encrypted.ciphertext)
    },
    hexToArrayBuffer(hexString) {
      if (!hexString || typeof hexString !== 'string') {
        return null
      }
      const clean = hexString.replace(/\s+/g, '')
      if (clean.length % 2 !== 0) {
        return null
      }
      const buffer = new ArrayBuffer(clean.length / 2)
      const view = new Uint8Array(buffer)
      for (let i = 0; i < clean.length; i += 2) {
        const byte = parseInt(clean.substr(i, 2), 16)
        if (Number.isNaN(byte)) {
          return null
        }
        view[i / 2] = byte
      }
      return buffer
    },
    asciiToArrayBuffer(text) {
      if (!text || typeof text !== 'string') return null
      const buf = new ArrayBuffer(text.length)
      const view = new Uint8Array(buf)
      for (let i = 0; i < text.length; i++) {
        view[i] = text.charCodeAt(i)
      }
      return buf
    },
    resetBleLogs(options = {}) {
      const { clearStorage = false } = options || {}
      this.bleTextLogs = []
      if (clearStorage) {
        clearBleLogsStorage()
      }
    },

    trimBleLogs() {
      if (this.bleTextLogs.length > BLE_LOG_MAX_ENTRIES) {
        this.bleTextLogs.splice(0, this.bleTextLogs.length - BLE_LOG_MAX_ENTRIES)
      }
    },

    getStoredBleLogs() {
      return readBleLogsFromStorage()
    },

    loadCachedBleLogs() {
      this.bleTextLogs = []
    },
    writeBleBuffer(buffer) {
      if (!buffer) {
        return
      }
      try {
        bluetoothCurd.writeBLECharacteristicValue(buffer)
      } catch (error) {
        console.log('[BLE][WRITE] writeBLECharacteristicValue failed', error)
      }
    },
    sendBleJson(payload, options = {}) {
      if (!payload || typeof payload !== 'object') {
        return false
      }
      try {
        const text = JSON.stringify(payload)
        const buffer = this.asciiToArrayBuffer(text)
        if (!buffer) {
          return false
        }
        const { silent = false, logTag = '' } = options || {}
        this.writeBleBuffer(buffer)
        return true
      } catch (error) {
        console.log('[BLE][SEND] sendBleJson failed', error, payload)
        return false
      }
    },
    buildAckPackets(payload) {
      const acks = []
      if (!payload || typeof payload !== 'object') {
        return acks
      }
      const otpRaw = String(payload.otp || '')
      const otp = otpRaw.toLowerCase()
      const pushAck = (ackOtp) => {
        if (!ackOtp) return
        acks.push({ otp: ackOtp, state: 'succeed' })
      }
      if (otp === 'lx') {
        pushAck('LX_ack')
        return acks
      }
      if (otp === 'power') {
        pushAck('power_ack')
        return acks
      }
      if (otp === 'hrrest') {
        pushAck('hrrest_ack')
        return acks
      }
      if (otp === 'hrrest2') {
        pushAck('hrrest2_ack')
        return acks
      }
      if (otp === 'accelerometer') {
        const data = payload.data || {}
        const axisKeys = ['x', 'y', 'z']
        axisKeys.forEach((axis) => {
          const axisData = data?.[axis] ?? data?.[axis.toUpperCase()]
          if (Array.isArray(axisData) && axisData.length) {
            pushAck(`accelerometer_${axis}_ack`)
          }
        })
      }
      return acks
    },
    dispatchAcksForPayload(payload) {
      try {
        const ackPackets = this.buildAckPackets(payload)
        if (!ackPackets.length) {
          return
        }
        ackPackets.forEach((ack) => {
          const label = ack?.otp ? `ACK ${ack.otp}` : 'ACK'
          const ok = this.sendBleJson(ack, { logTag: label })
          if (!ok) {
            console.log('[BLE][ACK] send failed', ack)
          }
        })
      } catch (error) {
        console.log('[BLE][ACK] dispatch failed', error, payload)
      }
    },
    ensureServicesReady() {
      try {
        const cfg = bluetoothCurd?.blueConfig || {}
        return Boolean(cfg.connectDeviceAddress && cfg.serviceId && cfg.writeId && cfg.notifyId)
      } catch (_) {
        return false
      }
    },
    sendBleGreeting(delay = 0) {
      const runner = () => {
        if (!this.ensureServicesReady()) {
          console.log('[BLE][SEND] greeting skipped, services incomplete')
          return
        }
        const greetingHex = this.encryptEcbHex('hi')
        if (!greetingHex) {
          return
        }
        const buffer = this.hexToArrayBuffer(greetingHex)
        this.writeBleBuffer(buffer)
      }
      if (delay > 0) {
        setTimeout(runner, delay)
      } else {
        runner()
      }
    },
    sendBleTextCommand(text, options = {}) {
      if (!text) {
        return false
      }
      const { delay = 0, logTag = '' } = options || {}
      const runner = () => {
        if (!this.ensureServicesReady()) {
          console.log('[BLE][CMD] skip', text, 'services incomplete')
          return
        }
        try {
          const hex = this.encryptEcbHex(text)
          if (!hex) {
            console.log('[BLE][CMD] encrypt failed', text)
            return
          }
          const buffer = this.hexToArrayBuffer(hex)
          if (!buffer) {
            console.log('[BLE][CMD] buffer convert failed', text)
            return
          }
          this.writeBleBuffer(buffer)
          if (logTag) {
          }
        } catch (error) {
          console.log('[BLE][CMD] sendBleTextCommand failed', text, error)
        }
      }
      if (delay > 0) {
        setTimeout(runner, delay)
      } else {
        runner()
      }
      return true
    },
    sendHelloCommand(delay = 0) {
      if (!this.ensureServicesReady()) {
        console.log('[BLE][CMD] hello skipped, services incomplete')
        return false
      }
      return this.sendBleTextCommand('hello', { delay, logTag: 'hello' })
    },
    sendByebyeCommand(delay = 0) {
      if (!bluetoothCurd?.blueConfig?.isConnect) {
        return false
      }
      if (!this.ensureServicesReady()) {
        console.log('[BLE][CMD] byebye skipped, services incomplete')
        return false
      }
      return this.sendBleTextCommand('byebye', { delay, logTag: 'byebye' })
    },
    sleep(ms = 0) {
      const duration = Math.max(0, Number(ms) || 0)
      return duration ? new Promise((resolve) => setTimeout(resolve, duration)) : Promise.resolve()
    },
    async safeCloseBleConnections(ids, options = {}) {
      const list = Array.isArray(ids) ? ids : []
      const unique = Array.from(new Set(list.map((id) => (typeof id === 'string' ? id : String(id || ''))).filter(Boolean)))
      if (!unique.length) {
        return
      }
      const settleTimeout = Number.isFinite(options.settleTimeout) ? Number(options.settleTimeout) : 800
      const waitAfterEach = Number.isFinite(options.waitAfter) ? Number(options.waitAfter) : 180
      const releaseTimeout = Number.isFinite(options.releaseTimeout) ? Number(options.releaseTimeout) : 2200
      const logTag = options.reason ? `[BLE][CLOSE] ${options.reason}` : '[BLE][CLOSE] preparing close'
      try { console.log(logTag, unique) } catch (_) {}
      for (const id of unique) {
        let settled = false
        try {
          const maybePromise = bluetoothCurd?.closeBLEConnection?.(id)
          if (maybePromise && typeof maybePromise.then === 'function') {
            await Promise.race([
              maybePromise.then(() => { settled = true }).catch((err) => {
                settled = true
                console.log('[BLE][CLOSE] close error', id, err)
              }),
              this.sleep(settleTimeout)
            ])
          } else {
            await this.sleep(settleTimeout)
            settled = true
          }
        } catch (err) {
          console.log('[BLE][CLOSE] invoke close failed', id, err)
        }
        if (!settled) {
          console.log('[BLE][CLOSE] close pending beyond timeout', id)
        }
        const released = await this.waitForBleRelease(id, releaseTimeout)
        if (!released) {
          console.log('[BLE][CLOSE] still reporting active after wait', id)
        }
        await this.sleep(waitAfterEach)
      }
    },
    isBleSessionActive(deviceId) {
      const cfg = bluetoothCurd?.blueConfig || {}
      if (!cfg.isConnect) {
        return false
      }
      const currentId = String(cfg.connectDeviceAddress || '')
      const target = deviceId ? String(deviceId) : ''
      if (target) {
        if (currentId && currentId === target) {
          return true
        }
        const syncId = String(bleState.connection.deviceIdForSync || '')
        if (syncId && syncId === target) {
          return true
        }
        return false
      }
      return true
    },
    async waitForBleRelease(deviceId, timeoutMs = 2000) {
      const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0)
      while (Date.now() < deadline) {
        if (!this.isBleSessionActive(deviceId)) {
          return true
        }
        await this.sleep(120)
      }
      return !this.isBleSessionActive(deviceId)
    },
    resolveBleErrorCode(evt) {
      if (!evt) return ''
      const raw = evt.code ?? evt.errCode ?? evt?.err?.errCode ?? ''
      if (typeof raw === 'number') return String(raw)
      return typeof raw === 'string' ? raw : ''
    },
    isBenignDisconnectError(evt) {
      const code = this.resolveBleErrorCode(evt)
      return code === '10006'
    },
    printCollectedLogs() {
      const collected = this.collectBleLogsForPrint()
      if (collected.length) {
        console.log('[BLE][DATA] collected logs', collected)
        this.bleLogModalLines = collected
        this.showBleLogModal = true
        uni.showToast({
          title: `已输出 ${collected.length} 条`,
          icon: 'none'
        })
      } else {
        console.log('[BLE][DATA] collected logs empty')
        this.bleLogModalLines = []
        this.showBleLogModal = false
        uni.showToast({ title: '暂无蓝牙数据', icon: 'none' })
      }
    },
    closeBleLogModal() {
      this.showBleLogModal = false
    },

    collectBleLogsForPrint() {
      const merged = []
      const seen = new Set()
      const appendUnique = (list = []) => {
        list.forEach((entry) => {
          if (typeof entry !== 'string') return
          if (seen.has(entry)) return
          seen.add(entry)
          merged.push(entry)
        })
      }
      appendUnique(this.getStoredBleLogs())
      appendUnique(this.bleTextLogs)
      return merged
    },
    printBleStatus() {
      try {
        const config = (bluetoothCurd && bluetoothCurd.blueConfig) || {}
        const status = {
          adapterOpen: !!config.isAdapter,
          bluetoothOpen: !!config.isOpen,
          searching: !!config.isSearch,
          listeningConnect: !!config.isListenConnect,
          listeningCharacteristic: !!config.isListenCharacteristic,
          isConnect: !!config.isConnect,
          connectDeviceAddress: config.connectDeviceAddress || '',
          productID: config.productID || PRODUCT_ID,
          deviceName: config.deviceName || bleState.connection.connectedDeviceName || '',
          notifyId: (config.notifyId || config.bleConnectDevInfo?.[2] || '').toUpperCase(),
          writeId: (config.writeId || config.bleConnectDevInfo?.[3] || '').toUpperCase(),
          serviceId: (config.serviceId || config.bleStaticWorkId || '').toUpperCase(),
          mtu: config.MTU || 0,
          lastDevice: this.lastDevice,
          deviceIdForSync: bleState.connection.deviceIdForSync,
          autoConnectTarget: typeof getAutoConnectTarget === 'function' ? getAutoConnectTarget() : null
        }
        console.log('[BLE][DEBUG] connection status', status, config)
        uni.showToast({ title: '已打印蓝牙状态', icon: 'none' })
      } catch (error) {
        console.log('[BLE][DEBUG] print status failed', error)
        uni.showToast({ title: '打印失败', icon: 'none' })
      }
    },
    updateLiveRssiFromConfig() {
      try {
        const rssi = Number(bluetoothCurd?.blueConfig?.RSSI)
        if (Number.isFinite(rssi)) {
          this.liveRssi = rssi
        }
      } catch (error) {
        console.log('[BLE][RSSI] update failed', error)
      }
    },
    startRssiPolling(deviceId) {
      this.stopRssiPolling()
      if (!deviceId) return
      const poll = () => {
        try {
          bluetoothCurd.getBLEDeviceRSSI(deviceId)
        } catch (error) {
          console.log('[BLE][RSSI] poll failed', error)
        }
        this.updateLiveRssiFromConfig()
      }
      poll()
      this.bleRssiTimer = setInterval(poll, 10000)
    },
    stopRssiPolling() {
      if (this.bleRssiTimer) {
        try { clearInterval(this.bleRssiTimer) } catch (_) {}
        this.bleRssiTimer = null
      }
    },
    startBleHeartbeat() {
      this.stopBleHeartbeat()
      // 按需求停用蓝牙心跳包发送：不再定时发送 hello
      console.log('[BLE][HEARTBEAT] disabled')
    },
    stopBleHeartbeat() {
      if (bleState.timers.heartbeatTimer) {
        try { clearInterval(bleState.timers.heartbeatTimer) } catch (_) {}
        bleState.timers.heartbeatTimer = null
      }
    },
    handleHelloHandshake(rawText = '') {
      if (bleState.connection.helloAcknowledged && !bleState.flags.manualDisconnecting) {
        this.updateLiveRssiFromConfig()
        return
      }
      bleState.connection.helloAcknowledged = true
      console.log('[BLE][HELLO] handshake received', rawText)
      bleState.flags.manualDisconnecting = false
      try { this.hideBleLoading() } catch (e) {}
      // 【P0 修复】使用状态机同步连接状态，而不是直接设置
      if (!bleState.connection.isConnected) {
        // 触发状态机转换到 CONNECTED 状态
        try {
          if (bluetoothCurd?.bleStateMachine?.transitionTo) {
            bluetoothCurd.bleStateMachine.transitionTo('connected', 'hello_handshake')
          }
          bleState.connection.isConnected = true
        } catch (e) {
          console.log('[BLE][HELLO] 状态机转换失败，直接设置状态', e)
          bleState.connection.isConnected = true
        }
      }
      const config = (bluetoothCurd && bluetoothCurd.blueConfig) || {}
      const deviceId = config.connectDeviceAddress || bleState.connection.deviceIdForSync || ''
      if (deviceId) {
        bleState.connection.deviceIdForSync = deviceId
        this.startRssiPolling(deviceId)
      } else {
        this.stopRssiPolling()
      }
      const resolvedName = bleState.connection.connectedDeviceName
        || config.deviceName
        || (Array.isArray(config.bleConnectDevInfo) ? config.bleConnectDevInfo[0] : '')
        || ''
      if (!bleState.connection.connectedDeviceName && resolvedName) {
        bleState.connection.connectedDeviceName = resolvedName
      }
      if (resolvedName) {
        // 【P0 修复】使用 DeviceNameManager 设置设备名称（优先级保护）
        // 只有在 DeviceNameManager 接受设置后才更新 blueConfig.deviceName
        if (setManualDeviceName(resolvedName, 'connectUsingSavedProfile.resolveByName')) {
          try { bluetoothCurd.blueConfig.deviceName = resolvedName } catch (_) {}
        }
        // 只在首次解析到设备名时更新存储（避免定期hello握手覆盖多设备场景下的状态）
        const currentActive = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const currentLast = uni.getStorageSync('LAST_BLE_DEVICE') || {}
        const needsUpdate = !currentActive.deviceName || !currentLast.name ||
          this.normalizeDeviceKey(currentActive.deviceName || '') === this.normalizeDeviceKey(resolvedName)
        if (needsUpdate) {
          const lastDevice = { id: deviceId, name: resolvedName }
          this.lastDevice = lastDevice
          try { uni.setStorageSync('LAST_BLE_DEVICE', lastDevice) } catch (_) {}
          try {
            uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
              deviceName: resolvedName,
              deviceId: deviceId || currentActive.deviceId || '',
              profileName: currentActive.profileName || ''
            })
          } catch (_) {}
        }
      }
      if (deviceId) {
        this.updateMyDeviceCheckedAt(deviceId)
      } else if (bleState.connection.connectedDeviceName) {
        this.updateMyDeviceCheckedAt(bleState.connection.connectedDeviceName)
      }
      this.startBleHeartbeat()
    },
    // 全局解析后的 hello 握手（页面侧处理 UI/状态）
    handleBleHelloEvent(evt) {
      try {
        const rawText = String(evt?.text || '')
        if (rawText) {
          this.handleHelloHandshake(rawText)
          const pre = typeof evt?.logRecord === 'string' ? evt.logRecord : null
          if (pre) {
          } else {
          }
        }
      } catch (e) {
        console.log('[BLE][EVENT] handleBleHelloEvent error', e)
      }
    },
    // 全局解析后的 payload（页面侧业务处理）
    async handleBlePayloadEvent(evt) {
      try {
        if (!evt) return
        const text = String(evt.text || '')
        const recordFromApp = typeof evt.logRecord === 'string' && evt.logRecord ? evt.logRecord : null
        if (recordFromApp) {
        } else if (text) {
        }
        const payload = evt.payload || null
        if (!payload) {
          return
        }
        // 记录最近一次收到设备数据的时间，用于闲置断开判断
        this.lastBleDataAt = Date.now()
        // 页面侧仅负责 ACK 与 UI 业务，不再做数据摄取（已由 App.vue 全局处理）
        if (payload.otp) {
          this.dispatchAcksForPayload(payload)
        }
        if (payload?.keys) {
          this.updateBleKey(payload.keys)
        }
        // 关心的 OTP 处理（页面侧）
        const otp = String(payload?.otp || '').toLowerCase()
        if (otp === 'cont_ack') {
          console.log('[BLE][BIND] cont_ack received', payload)
          if (bluetoothCurd.blueConfig && Array.isArray(bluetoothCurd.blueConfig.bleConnectDevInfo)) {
            bluetoothCurd.blueConfig.bleConnectDevInfo[4] = payload.versions
            this.currentVersion = payload.versions || ''
            const devId = bluetoothCurd.blueConfig.bleConnectDevInfo[1]
            const devName = bluetoothCurd.blueConfig.bleConnectDevInfo[0] || bluetoothCurd.blueConfig.deviceName || ''
            // 用蓝牙地址或设备名称查找设备
            // 【P0 修复】设备名称使用大小写不敏感匹配
            const normalizeName = (name) => String(name || '').trim().toLowerCase()
            const normalizedDevName = normalizeName(devName)
            const idx = this.myDevices.findIndex((d) => {
              if (devId && (d.id === devId || d.deviceId === devId)) return true
              if (normalizedDevName && (normalizeName(d.id) === normalizedDevName || normalizeName(d.name) === normalizedDevName)) return true
              return false
            })
            if (idx > -1) {
              const updated = { ...this.myDevices[idx], version: this.currentVersion }
              this.$set(this.myDevices, idx, updated)
              this.persistMyDevices()
              console.log('[BLE][VERSION] device version updated', { devName, devId, version: this.currentVersion })
            }
            // 版本信息就绪后，执行云端版本比对（不做上报）
            try {
              const dn = this.getDeviceNameForRequest()
              if (dn) this.checkAndLogCloudVersion(PRODUCT_ID, dn)
            } catch (e) { console.log('[REPORT] reportInfo after cont_ack failed', e) }

            // 【备选方案】设备固件不发送 get_keys_ack，在 cont_ack 收到后主动上报用户信息
            try {
              const dn = this.getDeviceNameForRequest()
              if (dn) {
                console.log('[BLE][BIND] cont_ack: 主动上报用户信息（备选方案）')
                void this.ensureNotifyOnline(PRODUCT_ID, dn, true)
              }
            } catch (e) {
              console.log('[BLE][BIND] cont_ack: 上报用户信息失败', e)
            }
          }
        } else if (otp === 'ota_ack') {
        } else if (otp === 'ota_data_ack') {
          const total = Number(payload?.pack_num || 0)
          const index = Number(payload?.index || 0)
        } else if (otp === 'power') {
          const deviceName = bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || payload?.deviceName || this.getDeviceNameForRequest() || ''
          const productID = bluetoothCurd?.blueConfig?.productID || PRODUCT_ID
          // 直接从 BLE payload 提取电量值并更新设备电量
          const batteryVal = this.extractBatteryValueFromPayload(payload)
          if (batteryVal !== null && deviceName) {
            console.log('[BLE][POWER] 收到 BLE 电量数据包:', { deviceName, batteryVal })
            this.updateMyDeviceBattery(deviceName, batteryVal)
          } else {
            console.log('[BLE][POWER] 收到 BLE power 数据包但无法提取电量:', { deviceName, payload, batteryVal })
          }
          // 同时从云端刷新电量（作为备份）
          this.scheduleBatteryRefresh(deviceName, productID, 'ble_power')
        }
      } catch (error) {
        console.log('[BLE][EVENT] handleBlePayloadEvent error', error)
      }
    },
    // 全局解析后的 send_end（页面侧：同步数据、仅跟进 UI 状态）
    async handleBleSendEndEvent(eventPayload) {
      try {
        const payload = eventPayload && typeof eventPayload === 'object' && eventPayload.payload
          ? eventPayload.payload
          : eventPayload || {}
        const upgradeStartedFromApp = Boolean(eventPayload && typeof eventPayload === 'object' && 'upgradeStarted' in eventPayload
          ? eventPayload.upgradeStarted
          : false)
        const otaHandledByApp = Boolean(eventPayload && typeof eventPayload === 'object' && 'otaHandled' in eventPayload
          ? eventPayload.otaHandled
          : true)
        console.log('[BLE][SYNC] send_end received (page)', payload)
        const currentVersion = bluetoothCurd.blueConfig?.bleConnectDevInfo?.[4]
        if (currentVersion) {
          console.log('[BLE][SYNC] device firmware version', currentVersion)
          this.currentVersion = currentVersion
        }
        if (bleState.connection.deviceIdForSync) {
          // 云端上报已由 App.vue 全局触发；这里仅更新本地“最近检查时间”标记
          this.updateMyDeviceCheckedAt(bleState.connection.deviceIdForSync)
        }
        // 上报完成后，拉取云端最新数据（包括电量等）
        try {
          await this.syncDevicesFromCloud('after_send_end')
        } catch (e) {
          console.log('[BLE][SYNC] syncDevicesFromCloud after send_end failed', e)
        }
        // App.vue 已经完成 OTA 判断与断开，这里只需要在 UI 中标记
        if (!upgradeStartedFromApp) {
          bleState.flags.manualDisconnecting = true
          try { this.clearInWorkTimers() } catch (e) {}
          if (!otaHandledByApp) {
            console.log('[BLE][SYNC] ota check skipped globally, page-side no longer runs fallback logic')
          }
        } else {
          bleState.flags.manualDisconnecting = false
        }
      } catch (e) {
        console.log('[BLE][EVENT] handleBleSendEndEvent error', e)
      }
    },
    // 全局解析后的 get_keys_ack（页面侧：登录/绑定/订阅）
    async handleBleKeysAckEvent(payload) {
      try {
        this.authInfo = { clientId: payload.ClientId, username: payload.Username, password: payload.Password }
        const dn = this.getDeviceNameForRequest()
        const _clientId = String(payload.ClientId || '')
        const _username = String(payload.Username || '')
        const _password = String(payload.Password || '')
        const _ip = this.extractIpFromPayload(payload)
        void this.ensureDeviceAuthLogin(_clientId, _username, _password, _ip)
        void this.ensureDeviceAuthAccess(_clientId, _username, _ip, PRODUCT_ID, dn)
        if (dn) {
          // 先确保用户信息已加载，再上报用户信息
          try {
            await ensureUserInfo({ force: false })
          } catch (e) {
            console.log('[BLE][KEYS_ACK] ensureUserInfo failed', e)
          }
          void this.ensureNotifyOnline(PRODUCT_ID, dn, true) // 使用强制上报模式
          this.subscribeDeviceProperty('up.sub', PRODUCT_ID, dn)
          // OTA 订阅已迁移至 App.vue 全局处理，页面不再重复订阅
        }
      } catch (e) {
        console.log('[BLE][EVENT] handleBleKeysAckEvent error', e)
      }
    },
    // 处理自动连接请求（来自 bleAutoConnect.ts）
    handleAutoConnectRequest(request) {
      try {
        const { deviceName, deviceId, forceScan } = request || {}
        if (!deviceName) {
          console.log('[BLE][AUTO_CONNECT] 无效的自动连接请求', request)
          return
        }

        // 如果正在显示可用设备列表（添加设备模式），不处理自动连接请求
        if (bleState.scan.showAvailable) {
          console.log('[BLE][AUTO_CONNECT] 添加设备模式，跳过自动连接', { deviceName, showAvailable: true })
          return
        }

        console.log('[BLE][AUTO_CONNECT] 收到自动连接请求', { deviceName, deviceId, forceScan })

        // 使用与手动重连相同的逻辑：先扫描，再连接
        this.startResolveDeviceByName(
          { name: deviceName, deviceName },
          {
            connectOnFound: true,
            forceScan: forceScan !== false,  // 默认强制扫描
            timeoutMs: 15000,
            isReconnect: true,
            // 标记为自动连接，用于区分提示
            isAutoConnect: true
          }
        )
      } catch (e) {
        console.log('[BLE][AUTO_CONNECT] 处理自动连接请求失败', e)
      }
    },
    // 处理自动连接成功事件（更新设备列表中的 connected 状态）
    handleAutoDeviceConnected(data) {
      try {
        const { deviceName, deviceId } = data || {}
        console.log('[BLE][AUTO_CONNECT] 自动连接成功，更新设备状态', { deviceName, deviceId })

        // 查找并更新对应设备的 connected 状态
        const idx = this.myDevices.findIndex((d) => {
          const dName = String(d.name || d.deviceName || '').trim()
          const targetName = String(deviceName || '').trim()
          return dName.toLowerCase() === targetName.toLowerCase()
        })

        if (idx > -1) {
          // 更新当前设备的 connected 状态
          this.$set(this.myDevices, idx, { ...this.myDevices[idx], connected: true })
          console.log('[BLE][AUTO_CONNECT] 已更新设备 connected 状态', this.myDevices[idx].name)
        }

        // 清除其他设备的 connected 状态（互斥）
        this.myDevices.forEach((d, i) => {
          if (i !== idx && d.connected) {
            this.$set(this.myDevices, i, { ...d, connected: false })
          }
        })
      } catch (e) {
        console.log('[BLE][AUTO_CONNECT] 处理自动连接成功事件失败', e)
      }
    },
    async handleBlueEvent(event) {
      console.log('[BLE][EVENT] handleBlueEvent called', { type: event?.type, curd: event?.curd })
      if (!event || typeof event !== 'object') {
        return
      }
      const { type, err, msg, data, curd } = event
      if (type === 'auth') {
        if (!bluetoothCurd.blueConfig || bluetoothCurd.blueConfig.isAdapter) {
          return
        }
        try {
          bluetoothCurd.openBluetoothAdapter()
        } catch (error) {
          console.log('[BLE][EVENT] open adapter failed', error)
        }
        return
      }
      if (type === 'adapter' && curd === 'open') {
        if (msg === 'ok') {
          // 适配器已打开，扫描按需在页面内触发
        } else if (msg === 'fail') {
          // 复位页面扫描状态，提示用户
          bleState.scan.scanning = false
          this.scanRequested = false
          uni.showToast({ title: '蓝牙授权失败', icon: 'none' })
        }
        return
      }
      if (type === 'search') {
        if (curd === 'start') {
          bleState.scan.scanning = true
          this.scanRequested = true
        } else if (curd === 'end') {
          console.log('[BLE][SCAN] search end event received, update local status')
          bleState.scan.scanning = false
          this.scanRequested = false
          this.clearScanTimer()
        }
        return
      }
      if (type === 'devices') {
        const rawList = Array.isArray(data?.devices)
          ? data.devices
          : Array.isArray(data)
          ? data
          : []
        if (rawList.length) {
          try {
            rawList.forEach((dev) => {
              const devId = dev?.deviceId || dev?.id || ''
              const devName = dev?.name || dev?.deviceName || dev?.localName || ''
              console.log('[BLE][SCAN] devices event ->', devId, devName)
            })
          } catch (logErr) {
            console.log('[BLE][SCAN] devices log failed', logErr)
          }
          this.devices = this.mergeDevices(rawList)
          console.log('[BLE][SCAN] 扫描结果处理完成, resolveByNameTarget:', this.resolveByNameTarget ? '存在' : '不存在')
          // 使用 Promise.allSettled 处理异步调用，避免阻塞
          Promise.allSettled(rawList.map((dev) => this.handleBleDeviceResolved(dev).catch(e => {
            console.log('[BLE][SCAN] handleBleDeviceResolved error', e)
            return false
          })))
          // 刷新设备列表后尝试自动连接
          this.maybeAutoConnectFromAvailable()
        }
        return
      }
      if (type === 'characteristics' && curd === 'notify') {
        console.log('[BLE][EVENT] notify ready, sending greeting')
        // 记录服务ID到本地缓存，便于后续快速恢复连接参数
        try {
          const sid = String(bluetoothCurd?.blueConfig?.serviceId || bluetoothCurd?.blueConfig?.bleStaticWorkId || '').toUpperCase()
          const key = bleState.connection.deviceIdForSync || bleState.connection.connectedDeviceName || ''
          if (sid && key) {
            this.updateMyDeviceServiceId(key, sid)
          }
        } catch (_) {}
        // 【修复】自动连接时设备灯不亮：需要发送 hello 命令，而不仅仅是 greeting
        // sendBleGreeting 发送加密的 "hi"，但设备需要 "hello" 才会亮灯
        this.sendBleGreeting(200)
        if (!bleState.connection.helloAcknowledged) {
          console.log('[BLE][EVENT] 发送 hello 命令让设备亮灯')
          this.sendHelloCommand(100)
        }
        return
      }
      if (type === 'services') {
        console.log('[BLE][SERVICE] received services event', data)
        try {
          const svcList = Array.isArray(data?.services) ? data.services : data
          const matched = (svcList || []).some((svc) => {
            const uuid = String(svc?.uuid || svc?.serviceId || '').toUpperCase()
            return uuid === String(bluetoothCurd?.blueConfig?.bleStaticWorkId || '').toUpperCase()
          })
          if (matched) {
            // 缓存服务ID，提升后续连接体验
            try {
              const sid = String(bluetoothCurd?.blueConfig?.serviceId || bluetoothCurd?.blueConfig?.bleStaticWorkId || '').toUpperCase()
              const key = bleState.connection.deviceIdForSync || bleState.connection.connectedDeviceName || ''
              if (sid && key) {
                this.updateMyDeviceServiceId(key, sid)
              }
            } catch (_) {}
            // 服务已准备到自定义 UUID，发送 hello（首包延迟 300ms）
            if (bleState.connection.isConnected && !bleState.connection.helloAcknowledged) {
              this.sendHelloCommand(300)
            }
          } else {
            console.log('[BLE][SERVICE] target service not yet discovered, skip hello')
          }
        } catch (serviceErr) {
          console.log('[BLE][SERVICE] parse services event failed', serviceErr)
        }
        return
      }
      if (type === 'findDevice' && curd === 'success') {
        console.log('[BLE][SCAN] findDevice event received, checking resolveByNameTarget:', {
          hasTarget: !!this.resolveByNameTarget,
          targetKey: this.resolveByNameTarget?.key
        })
        const result = Array.isArray(data) ? data : []
        if (result.length >= 2) {
          try {
            console.log('[BLE][SCAN] findDevice event ->', result[1], result[0])
          } catch (logErr) {
            console.log('[BLE][SCAN] findDevice log failed', logErr)
          }
          const device = {
            deviceId: result[1],
            name: result[0],
            advertisServiceUUIDs: result[2] ? [result[2]] : []
          }

          // 标记设备已找到（用于区分失败原因）
          if (this.resolveByNameTarget && this.resolveByNameTarget.key) {
            this.resolveByNameTarget.deviceFound = true
            console.log('[BLE][RESOLVE] 设备已找到，准备连接')
          }

          const matched = await this.handleBleDeviceResolved(device)
          if (!matched) {
            void this.processScannedDevice(device)
          }
        }
        return
      }
      // callback 事件已由 App.vue 全局接管解析与转发，这里不再重复处理
      if (type === 'connect' && curd === 'connect') {
        this.resetBleLogs({ clearStorage: true })
        // 恢复自动连接定时器
        try { setManualScanMode(false) } catch (_) {}
        return
      }
      if (type === 'connect' && curd === 'disconnected') {
        // 标记最近一次断开时间，用于节流后续的自动重连
        bleState.connection.isConnected = false
        bleState.connection.helloAcknowledged = false
        this.stopRssiPolling()
        this.lastDisconnectTs = Date.now()
        this.scanLockedUntilRefresh = false
        bleState.flags.manualDisconnecting = false
        // 只在没有重连目标且没有重连加载状态时才清除重连状态
        // 重连加载状态存在时，说明正在进行重连操作，不应被清除
        if (!this.resolveByNameTarget && !bleState.reconnect.reconnectLoadingKey) {
          this.clearReconnectLoading()
        }
        this.resumeAvailableScanIfNeeded('connect_disconnected')
        // 不再自动重连：断开连接后应由用户主动重新连接，避免无限重连循环
        return
      }
      if (type === 'connect' && curd === 'connected') {
        // 兜底隐藏”正在连接蓝牙中”的 loading
        try { this.hideBleLoading() } catch (e) {}
        this.clearConnectTimer()
        // 标记为已连接，并尽可能记录当前设备ID，便于后续握手与数据同步
        try {
          this.stopAvailableScan('connect_event_connected')
          this.scanLockedUntilRefresh = true
          this.clearReconnectLoading()
          // 连接成功后隐藏可用设备列表
          bleState.scan.showAvailable = false
          this.showAvailableTrigger = Date.now()

          // 立即获取设备ID
          const id = bluetoothCurd?.blueConfig?.connectDeviceAddress || (data?.data?.deviceId || '')

          // 直接使用 blueConfig.deviceName（它在连接成功时就已经被设置了）
          // 【P0 修复】优先从 bleConnectDevInfo[0] 获取设备名称，因为它是连接成功时设置的
          const deviceName = bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || bluetoothCurd?.blueConfig?.deviceName || ''

          console.log('[BLE][EVENT] connected 事件 - deviceName:', deviceName, 'deviceId:', id, 'bleConnectDevInfo:', bluetoothCurd?.blueConfig?.bleConnectDevInfo)

          // 【关键修复】立即将 deviceId 更新到 myDevices 中，确保指示灯能立即亮起
          // 优先通过 deviceName 查找，如果找不到，更新第一个没有 deviceId 的设备
          if (id) {
            let idx = -1
            if (deviceName) {
              idx = this.myDevices.findIndex((d) => String(d.name || '') === String(deviceName))
            }
            // 如果通过 deviceName 找不到，尝试通过 id 字段查找（id 字段是设备名称）
            if (idx === -1) {
              idx = this.myDevices.findIndex((d) => String(d.id || '') === id)
            }
            // 更新 deviceId
            if (idx > -1 && this.myDevices[idx].deviceId !== id) {
              this.$set(this.myDevices, idx, { ...this.myDevices[idx], deviceId: id })
            }
          }

          // 立即设置 bleState.connection.connectedDeviceName（确保指示灯能立即亮起）
          if (deviceName) {
            bleState.connection.connectedDeviceName = deviceName
          }

          // 现在设置 isConnected = true（此时 connectedDeviceName 已经准备好了）
          bleState.connection.isConnected = true

          if (id) {
            bleState.connection.deviceIdForSync = id
          }

          // 同步更新 LAST_BLE_DEVICE 和 ACTIVE_DEVICE_FOR_TODAY
          if (deviceName) {
            const lastDevice = { id: id || '', name: deviceName }
            this.lastDevice = lastDevice
            try { uni.setStorageSync('LAST_BLE_DEVICE', lastDevice) } catch (_) {}
            // 从 myDevices 获取 productID 并设置到 blueConfig
            const saved = this.findMyDeviceByName(deviceName)
            if (saved?.productID) {
              try { bluetoothCurd.blueConfig.productID = String(saved.productID) } catch (_) {}
            }
            try {
              const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
              uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
                deviceName: deviceName,
                deviceId: id || active.deviceId || '',
                profileName: active.profileName || ''
              })
            } catch (_) {}
          }
        } catch (_) {}
        // 【修复】更新 myDevices 列表中的 connected 状态，让绿灯亮起
        console.log('[BLE][EVENT] 处理 connected 事件，deviceName:', deviceName, 'myDevices:', this.myDevices.map(d => ({ name: d.name, connected: d.connected })))
        if (deviceName) {
          // 使用更宽松的匹配逻辑：忽略大小写和前后空格
          const normalizeName = (name) => String(name || '').trim().toLowerCase()
          const targetName = normalizeName(deviceName)
          const idx = this.myDevices.findIndex((d) => normalizeName(d.name || '') === targetName)
          console.log('[BLE][EVENT] 查找设备索引:', idx, 'deviceName:', deviceName, 'targetName:', targetName)
          if (idx > -1) {
            this.$set(this.myDevices, idx, { ...this.myDevices[idx], connected: true })
            console.log('[BLE][EVENT] 已更新设备 connected 状态', deviceName, '索引:', idx)
          } else {
            console.warn('[BLE][EVENT] 未找到设备:', deviceName, 'myDevices:', this.myDevices.map(d => ({ name: d.name, normalized: normalizeName(d.name) })))
          }
          // 清除其他设备的 connected 状态（互斥）
          this.myDevices.forEach((d, i) => {
            if (i !== idx && d.connected) {
              this.$set(this.myDevices, i, { ...d, connected: false })
            }
          })
        } else {
          console.warn('[BLE][EVENT] deviceName 为空，无法更新设备状态')
        }
        // 自动重连成功后，尽快发送 hello 握手（首包延迟 300ms；若服务尚未就绪将被跳过，稍后在 services 事件中再次尝试）
        if (!bleState.connection.helloAcknowledged) {
          this.sendHelloCommand(300)
        }
        return
      }
      if (type === 'disconnect' && curd === 'close') {
        // 【调试】打印断开连接日志
        console.log('[BLE][EVENT] 收到断开连接事件，清除所有设备 connected 状态')
        // 断开后复位ACK标记，并记录本地检查时间
        try {
          const id = bleState.connection.deviceIdForSync || bluetoothCurd?.blueConfig?.connectDeviceAddress || ''
          if (id) this.updateMyDeviceCheckedAt(id)
        } catch (_) {}
        this.sendEndAckWeJustReplied = false
        bleState.flags.manualDisconnecting = false
        bleState.connection.helloAcknowledged = false
        this.stopRssiPolling()
        this.scanLockedUntilRefresh = false
        // 清除所有设备的 connected 状态
        this.myDevices.forEach((d, i) => {
          if (d.connected) {
            this.$set(this.myDevices, i, { ...d, connected: false })
          }
        })
        // 只在没有重连目标且没有重连加载状态时才清除重连状态
        // 重连加载状态存在时，说明正在进行重连操作，不应被清除
        if (!this.resolveByNameTarget && !bleState.reconnect.reconnectLoadingKey) {
          this.clearReconnectLoading()
        }
        this.resumeAvailableScanIfNeeded('disconnect_close')
        return
      }
      if (type === 'error') {
        if (event.code === '10001') {
          // 页面仅提示用户开启蓝牙，不再继续扫描
          bleState.scan.scanning = false
          uni.showToast({ title: '请先开启蓝牙', icon: 'none' })
        } else if (err && err.errMsg) {
          console.log('[BLE][EVENT] error', err.errMsg)
        }
        bleState.connection.helloAcknowledged = false
        this.stopRssiPolling()
        // 连接失败时，清除重连加载状态
        // 检查是否有 resolveByNameTarget 正在进行
        if (this.resolveByNameTarget) {
          this.resolveByNameTarget.connectFailed = true
        }
        // 清除重连加载状态
        this.clearReconnectLoading()
        // 隐藏 loading
        this.hideBleLoading(true)
      }
    },

    async handleReconnect(target, reconnectOptions = {}) {
      const isAutoConnect = reconnectOptions.isAutoConnect === true
      // 不在这里显示 loading，让 startResolveDeviceByName 管理搜索阶段，状态机管理连接阶段
      const last = (target && (target.deviceId || target.id))
        ? { id: (target.deviceId || target.id), name: target.name || '' }
        : (this.lastDevice || uni.getStorageSync('LAST_BLE_DEVICE'))
      if (!last || (!last.id && !last.name)) {
        this.clearReconnectLoading()
        uni.showToast({ title: '暂无最近设备', icon: 'none' })
        return
      }
      // 优先使用设备名称，先扫描确认设备存在后再连接
      const deviceName = last.name || ''
      if (!deviceName) {
        this.clearReconnectLoading()
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return
      }

      // 步骤1：统一在重连前尝试关闭此前可能残留的连接（不论系统认定是否连接）
      try {
        const cfg = bluetoothCurd?.blueConfig || {}
        const candidateIds = []
        if (bleState.connection.deviceIdForSync) candidateIds.push(bleState.connection.deviceIdForSync)
        if (last.id) candidateIds.push(last.id)
        if (cfg.connectDeviceAddress) candidateIds.push(cfg.connectDeviceAddress)
        if (Array.isArray(cfg.bleConnectDevInfo) && cfg.bleConnectDevInfo[1]) candidateIds.push(cfg.bleConnectDevInfo[1])
        if (Array.isArray(cfg.bleConnectList) && cfg.bleConnectList.length > 0) {
          try {
            cfg.bleConnectList.forEach((it) => {
              if (Array.isArray(it) && it[1]) candidateIds.push(it[1])
            })
          } catch (_) {}
        }
        bleState.flags.manualDisconnecting = true
        if (bluetoothCurd?.blueConfig?.isConnect || bleState.connection.isConnected) {
          try { this.sendByebyeCommand() } catch (_) {}
          await this.sleep(120)
        }
        await this.safeCloseBleConnections(candidateIds, {
          reason: 'reconnect_pre_close',
          settleTimeout: 900,
          waitAfter: 200,
          releaseTimeout: 2600
        })
        await this.sleep(120)
      } catch (e) {
        console.log('[BLE][RECONNECT] pre-close batch error', e)
      } finally {
        bleState.flags.manualDisconnecting = false
      }

      // 预填连接参数，确保与初次连接保持一致（包括是否走绑定握手）
      try {
        const config = bluetoothCurd.blueConfig || {}
        if (!bluetoothCurd.blueConfig) {
          bluetoothCurd.blueConfig = config
        }
        // 不在这里设置 bleStartConnect，让连接流程在找到设备后自动开始
        // config.bleStartConnect = true
        const saved = this.findMyDeviceById(last.id) || this.findMyDeviceByName(last.name)
        const isBoundLocal = !!(saved && saved.boundLocal)
        config.bleStartBinding = !isBoundLocal
        config.connectDeviceAddress = last.id
        if (!Array.isArray(config.bleConnectDevInfo)) {
          config.bleConnectDevInfo = []
        }
        config.bleConnectDevInfo[0] = last.name || ''
        config.bleConnectDevInfo[1] = last.id
        config.deviceName = last.name || config.deviceName || ''
        if (saved && saved.serviceId) {
          config.serviceId = String(saved.serviceId).toUpperCase()
        }
      } catch (e) {
        console.log('[BLE][RECONNECT] prefill config error', e)
      }

      // 重置蓝牙栈，避免死锁或缓存导致的连接卡住
      try {
        // 先重置连接状态变量，清除上一次连接的残留状态
        bluetoothCurd.resetBleConnectionState()
        // 手动重连时绕过最大重试次数限制，允许多次重试
        if (bluetoothCurd?.blueConfig) {
          bluetoothCurd.blueConfig.connectRetryBypassLimit = true
          bluetoothCurd.blueConfig.connectRetryCount = 0
        }
        await this.resetBleAdapter()
      } catch (e) {
        console.log('[BLE][RECONNECT] resetBleAdapter error', e)
      }

      // 最后启动扫描并连接设备（在适配器重置后）
      console.log('[BLE][RECONNECT] 开始扫描并连接设备:', deviceName)

      // 确保状态机处于正确状态（避免之前的状态残留导致 loading 不显示）
      try {
        const currentState = bluetoothCurd?.bleStateMachine
          ? bluetoothCurd.bleStateMachine.getCurrentState()
          : null
        console.log('[BLE][RECONNECT] 当前状态机状态:', currentState)
        // 如果状态是 CONNECTED 或 CONNECTING，先转换到 IDLE
        if (currentState === 'connected' || currentState === 'connecting') {
          console.log('[BLE][RECONNECT] 重置状态机到 IDLE')
          bluetoothCurd.bleStateMachine.transitionTo(
            'idle',
            'user_disconnect_request'
          )
          // 等待状态转换完成
          await this.sleep(100)
        }
      } catch (e) {
        console.log('[BLE][RECONNECT] 状态机重置失败', e)
      }

      // 调用 startResolveDeviceByName，由它管理搜索阶段的 loading
      // 连接阶段由状态机显示 "正在连接蓝牙中..."
      this.startResolveDeviceByName(
        { name: deviceName, deviceName },
        {
          connectOnFound: true,
          forceScan: true,
          timeoutMs: 15000,
          reconnectKey: this.getReconnectKey(last),
          // 标记这是重连操作，用于区分错误提示
          isReconnect: true,
          // 传递 isAutoConnect，控制是否显示 loading
          isAutoConnect: isAutoConnect
        }
      )

      // 移除临时监听器相关代码，连接流程由 startResolveDeviceByName 处理
      // 不再直接显示 "正在连接蓝牙中" 和尝试连接
      // 连接流程由 startResolveDeviceByName 处理：
      // 1. 扫描设备（显示 "正在搜索设备..."）
      // 2. 找到设备后，connectUsingSavedProfile 会显示 "正在连接蓝牙中" 并尝试连接
      console.log('[BLE][RECONNECT] 等待扫描找到设备后再连接')
    },
    handleAddDevice() {
      const nextVisible = !bleState.scan.showAvailable
      bleState.scan.showAvailable = nextVisible
      // 触发响应式更新
      this.showAvailableTrigger = Date.now()
      if (!nextVisible) {
        this.stopAvailableScan('collapse_available_list')
        return
      }
      if (this.scanLockedUntilRefresh) {
        console.log('[BLE][SCAN] available list expanded but scan locked，等待手动刷新')
        return
      }
      this.startScan({ reason: 'toggle_available' })
    },
    async refreshScan() {
      console.log('[BLE][SCAN] refreshScan: 手动刷新可用设备列表')
      this.scanLockedUntilRefresh = false
      this.devices = []
      // 清空设备最后发现时间记录
      this.deviceLastSeenAt = {}
      // 清理 resolveByNameTarget，确保设备能正常显示
      this.resolveByNameTarget = null
      this.clearResolveByNameTimer()
      this.stopAvailableScan('manual_refresh_before_restart')
      await this.startScan({ reason: 'manual_refresh', resetAdapter: true, force: true })
    },
    // 在每次重新扫描前，确保执行 stop -> close -> open 的顺序，避免蓝牙栈卡死或缓存残留
    async resetBleAdapter() {
      const waitForAdapterReady = (timeoutMs = 3000) => new Promise((resolve) => {
        const deadline = Date.now() + timeoutMs
        const tick = () => {
          const ready = !!(bluetoothCurd && bluetoothCurd.blueConfig && bluetoothCurd.blueConfig.isAdapter)
          if (ready) return resolve(true)
          if (Date.now() >= deadline) return resolve(false)
          setTimeout(tick, 150)
        }
        tick()
      })
      // 重置特征值监听标记，避免适配器重置后不再回调导致数据（如电量）不更新
      try {
        if (bluetoothCurd && bluetoothCurd.blueConfig) {
          bluetoothCurd.blueConfig.isListenCharacteristic = false
        }
        if (typeof uni.offBLECharacteristicValueChange === 'function') {
          try { uni.offBLECharacteristicValueChange() } catch (_) {}
        }
      } catch (_) {}
      try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (e) {
        console.log('[BLE][RESET] stopBluetoothDevicesDiscovery error', e)
      }
      try {
        await bluetoothCurd.closeBluetoothAdapter()
      } catch (e) {
        console.log('[BLE][RESET] closeBluetoothAdapter error', e)
      }
      try {
        if (bluetoothCurd && bluetoothCurd.blueConfig) {
          bluetoothCurd.blueConfig.isAdapter = false
          bluetoothCurd.blueConfig.isOpen = false
          bluetoothCurd.blueConfig.isSearch = false
        }
      } catch (_) {}
      try {
        bluetoothCurd.openBluetoothAdapter()
      } catch (e) {
        console.log('[BLE][RESET] openBluetoothAdapter error', e)
      }
      return waitForAdapterReady()
    },
    // ====== 设备信息录入与设备映射 ======
    formatDate(d) {
      const date = d instanceof Date ? d : new Date(d)
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const dd = String(date.getDate()).padStart(2, '0')
      return `${y}-${m}-${dd}`
    },
    formatDebugTimestamp(ts) {
      const num = Number(ts)
      if (!Number.isFinite(num) || num <= 0) {
        return '—'
      }
      const ms = num > 1e12 ? num : num * 1000
      const date = new Date(ms)
      if (!Number.isFinite(date.getTime())) {
        return '—'
      }
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const d = String(date.getDate()).padStart(2, '0')
      const hh = String(date.getHours()).padStart(2, '0')
      const mm = String(date.getMinutes()).padStart(2, '0')
      return `${y}-${m}-${d} ${hh}:${mm}`
    },
    normalizeBatteryPercent(value) {
      if (value === undefined || value === null) {
        return null
      }
      let num
      if (typeof value === 'string') {
        const match = value.trim().match(/-?\d+(?:\.\d+)?/)
        num = match ? Number(match[0]) : NaN
      } else {
        num = Number(value)
      }
      if (!Number.isFinite(num)) {
        return null
      }
      if (num > 100 && num <= 1000) {
        num = num / 10
      } else if (num > 1000) {
        num = num / 100
      }
      num = Math.round(num)
      if (num < 0) num = 0
      if (num > 100) num = 100
      return num
    },
    extractBatteryValueFromPayload(payload) {
      if (!payload || typeof payload !== 'object') return null
      const data = payload.data
      if (Array.isArray(data) && data.length) {
        return data[0]
      }
      if (data !== undefined && data !== null) {
        if (typeof data === 'object') {
          const objVal = data.power ?? data.percent ?? data.battery ?? data.value
          if (objVal !== undefined) return objVal
        } else {
          return data
        }
      }
      const fallback = payload.percent ?? payload.power ?? payload.battery ?? payload.value
      return fallback !== undefined ? fallback : null
    },
    parseCloudValue(raw) {
      if (raw === null || raw === undefined) return null
      if (typeof raw === 'string') {
        const trimmed = raw.trim()
        if (!trimmed) return null
        try {
          return JSON.parse(trimmed)
        } catch (_) {
          const num = Number(trimmed)
          return Number.isFinite(num) ? num : trimmed
        }
      }
      return raw
    },
    extractNumberFieldFromObject(source, keys) {
      if (!source || typeof source !== 'object') return null
      for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(source, key)) {
          const num = Number(source[key])
          if (Number.isFinite(num)) return num
        }
      }
      if (Object.prototype.hasOwnProperty.call(source, 'value')) {
        return this.extractNumberFieldFromObject(source.value, keys)
      }
      return null
    },
    extractBatteryValueFromCloud(raw, depth = 0) {
      if (depth > 3) return null
      const parsed = this.parseCloudValue(raw)
      if (parsed === null || parsed === undefined) return null
      if (typeof parsed === 'number') {
        return Number.isFinite(parsed) ? parsed : null
      }
      if (typeof parsed === 'string') {
        const num = Number(parsed)
        return Number.isFinite(num) ? num : null
      }
      if (typeof parsed === 'object') {
        const direct = parsed.power ?? parsed.percent ?? parsed.battery ?? parsed.value
        if (direct !== undefined) return this.extractBatteryValueFromCloud(direct, depth + 1)
        if (parsed.data !== undefined) return this.extractBatteryValueFromCloud(parsed.data, depth + 1)
      }
      return null
    },
    resolveLogTimestampMs(entry) {
      const raw = entry?.timestamp ?? entry?.time ?? entry?.ts
      const num = Number(raw)
      if (Number.isFinite(num)) return num > 1e12 ? Math.floor(num) : Math.floor(num * 1000)
      const parsed = this.parseCloudValue(entry?.value)
      const nested = this.extractNumberFieldFromObject(parsed, ['timestamp', 'ts', 'time'])
      if (nested !== null) return nested > 1e12 ? Math.floor(nested) : Math.floor(nested * 1000)
      return 0
    },
    collectPropertyReportItems(body) {
      const items = []
      const push = (it) => {
        if (it && typeof it === 'object') items.push(it)
      }
      if (Array.isArray(body?.data)) body.data.forEach(push)
      if (Array.isArray(body?.list)) body.list.forEach(push)
      if (Array.isArray(body?.data?.list)) body.data.list.forEach(push)
      if (!items.length) {
        if (body?.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
          push(body.data)
        } else {
          push(body)
        }
      }
      return items
    },
    handleDevicePropertyReport(message) {
      try {
        if (!message || typeof message !== 'object') return
        const body = message.body || message.data || message || {}
        const deviceInfo = body.device || body.deviceInfo || {}
        const fallbackDeviceName = String(
          deviceInfo.deviceName || deviceInfo.name || body.deviceName || body.name || ''
        ).trim()
        const items = this.collectPropertyReportItems(body)
        items.forEach((item) => {
          if (!item || typeof item !== 'object') return
          const dataID = String(item.dataID || item.dataId || item.identifier || item.id || '').toLowerCase()
          let rawValue = item.value ?? item.data ?? item.payload ?? item.params?.value ?? item.params?.data
          let isPower = dataID === 'power'
          if (!isPower) {
            if (rawValue && typeof rawValue === 'object' && Object.prototype.hasOwnProperty.call(rawValue, 'power')) {
              rawValue = rawValue.power
              isPower = true
            } else if (Object.prototype.hasOwnProperty.call(item, 'power')) {
              rawValue = item.power
              isPower = true
            } else if (item.data && typeof item.data === 'object' && Object.prototype.hasOwnProperty.call(item.data, 'power')) {
              rawValue = item.data.power
              isPower = true
            }
          }
          if (!isPower) return
          const powerVal = this.extractBatteryValueFromCloud(rawValue)
          if (powerVal === null) return
          const deviceName = String(item.deviceName || item.name || fallbackDeviceName || this.getDeviceNameForRequest() || '').trim()
          if (!deviceName) return
          const updated = this.updateMyDeviceBattery(deviceName, powerVal)
          if (!updated) {
            const deviceId = String(item.deviceId || item.deviceID || item.id || '').trim()
            if (deviceId) this.updateMyDeviceBattery(deviceId, powerVal)
          }
        })
      } catch (e) {
        console.log('[WS] devicePropertyReport handle failed', e)
      }
    },
    scheduleBatteryRefresh(deviceName, productID, reason = '', delay = 800) {
      const name = String(deviceName || '').trim()
      if (!name) return
      const key = this.normalizeDeviceKey(name)
      if (!key) return
      if (this.batteryRefreshTimers[key]) {
        try { clearTimeout(this.batteryRefreshTimers[key]) } catch (_) {}
      }
      this.batteryRefreshTimers[key] = setTimeout(() => {
        delete this.batteryRefreshTimers[key]
        void this.fetchDeviceBatteryFromCloud(name, productID, { reason, minIntervalMs: 300 })
      }, Math.max(0, Number(delay) || 0))
    },
    clearBatteryRefreshTimers() {
      try {
        const timers = this.batteryRefreshTimers || {}
        Object.keys(timers).forEach((key) => {
          try { clearTimeout(timers[key]) } catch (_) {}
        })
      } catch (_) {}
      this.batteryRefreshTimers = {}
    },
    async refreshDeviceBatteriesFromCloud(reason = '') {
      if (this.cloudBatteryFetching) return
      const now = Date.now()
      if (this.lastCloudBatteryFetchAt && now - this.lastCloudBatteryFetchAt < 1500) {
        return
      }
      this.lastCloudBatteryFetchAt = now
      this.cloudBatteryFetching = true
      try {
        const list = Array.isArray(this.myDevices) ? this.myDevices : []
        for (const device of list) {
          const name = String(device?.name || device?.deviceName || '').trim()
          if (!name) continue
          await this.fetchDeviceBatteryFromCloud(device, device?.productID || PRODUCT_ID, {
            reason: reason || 'refresh_all',
            force: true,
            minIntervalMs: 0
          })
        }
      } catch (e) {
        console.log('[DEVICE] refresh battery from cloud failed', reason, e)
      } finally {
        this.cloudBatteryFetching = false
      }
    },
    async fetchDeviceBatteryFromCloud(deviceOrName, productID, options = {}) {
      const name = typeof deviceOrName === 'string'
        ? String(deviceOrName || '').trim()
        : String(deviceOrName?.name || deviceOrName?.deviceName || '').trim()
      if (!name) return false
      const token = store.state['ithingsToken']
      if (!token) return false
      const key = this.normalizeDeviceKey(name)
      if (!key) return false
      if (this.batteryFetchInFlight[key]) return false
      const now = Date.now()
      const minIntervalMs = Number(options?.minIntervalMs ?? 1000)
      if (!options?.force) {
        const last = Number(this.batteryLastFetchAt?.[key] || 0)
        if (last && now - last < minIntervalMs) return false
      }
      this.batteryFetchInFlight[key] = true
      try {
        if (!store.state['ithingsProjectId']) {
          try { await ensureProjectId({ force: true }) } catch (_) {}
        }
        if (!store.state['ithingsProjectId']) {
          return false
        }
        const pid = String(productID || deviceOrName?.productID || PRODUCT_ID)
        const endMs = Date.now()
        const startMs = endMs - 7 * 24 * 60 * 60 * 1000
        const resp = await devicePropertyLog({
          productID: pid,
          deviceName: name,
          dataID: 'power',
          timeStart: String(startMs),
          timeEnd: String(endMs),
          self: true,
          hideLoading: true
        })
        const list = Array.isArray(resp?.data?.list)
          ? resp.data.list
          : Array.isArray(resp?.list)
            ? resp.list
            : []
        let bestVal = null
        let bestTs = -1
        for (const entry of list) {
          const rawVal = this.extractBatteryValueFromCloud(entry?.value ?? entry?.data ?? entry?.payload ?? entry)
          if (rawVal === null) continue
          const ts = this.resolveLogTimestampMs(entry)
          if (ts >= bestTs) {
            bestTs = ts
            bestVal = rawVal
          }
        }
        if (bestVal === null) return false
        const percent = this.normalizeBatteryPercent(bestVal)
        if (percent === null) return false
        const updated = this.updateMyDeviceBattery(name, percent)
        if (!updated && typeof deviceOrName === 'object') {
          const deviceId = String(deviceOrName?.deviceId || deviceOrName?.id || '').trim()
          if (deviceId) this.updateMyDeviceBattery(deviceId, percent)
        }
        return true
      } catch (e) {
        console.log('[DEVICE] fetch battery from cloud failed', name, e)
        return false
      } finally {
        this.batteryLastFetchAt[key] = Date.now()
        this.batteryFetchInFlight[key] = false
      }
    },
    loadMyDevices() {
      try {
        // 先尝试从 storage 加载（优先使用缓存的设备列表）
        try {
          const cached = uni.getStorageSync('MY_DEVICES_CACHED')
          if (Array.isArray(cached) && cached.length > 0) {
            console.log('[DEVICE] 从 MY_DEVICES_CACHED 加载设备列表', cached.length)
            this.myDevices = cached.map((d) => {
              const battery = this.normalizeBatteryPercent(d?.battery ?? d?.batteryPercent ?? d?.power)
              const name = d.name || d.deviceName || ''
              const mappedId = name ? getBleDeviceAddrByName(name) : ''
              const resolvedDeviceId = mappedId || String(d?.deviceId || '').trim()
              return {
                ...d,
                name,
                id: name,
                deviceId: resolvedDeviceId,
                battery
              }
            })
            this.devices = this.filterOutMyDevices(this.devices)
            return
          }
        } catch (e) {
          console.warn('[DEVICE] 从 MY_DEVICES_CACHED 加载失败', e)
        }

        // Fallback: 使用现有的 myDevices（内存中或云端同步的）
        const list = Array.isArray(this.myDevices) ? this.myDevices : []
        this.myDevices = list.map((d) => {
          const battery = this.normalizeBatteryPercent(d?.battery ?? d?.batteryPercent ?? d?.power)
          const name = d.name || d.deviceName || ''
          const mappedId = name ? getBleDeviceAddrByName(name) : ''
          const resolvedDeviceId = mappedId || String(d?.deviceId || '').trim()
          return {
            ...d,
            name,
            id: name,
            deviceId: resolvedDeviceId,
            battery
          }
        })
        this.devices = this.filterOutMyDevices(this.devices)
      } catch (e) {
        this.myDevices = []
      }
    },
    persistMyDevices() {
      try {
        // deviceId 不再持久化缓存，每次连接时通过扫描获取
        // 同步更新 MY_DEVICES_CACHED，供自动连接逻辑使用
        try {
          uni.setStorageSync('MY_DEVICES_CACHED', this.myDevices)
        } catch (e) {}
      } catch (e) {}
    },
    findMyDeviceById(id) {
      if (!id) return null
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层应该用 deviceName 标识设备
      // 这里只匹配数据库主键 id，不匹配 deviceId
      return (this.myDevices || []).find((d) => d.id === id) || null
    },
    findMyDeviceByName(name) {
      if (!name) return null
      return (this.myDevices || []).find((d) => String(d.name || '').trim() === String(name || '').trim()) || null
    },
    upsertMyDevice(item) {
      if (!item) return
      const rawId = item.deviceId || item.id || ''
      const name = item.name || item.deviceName || item.localName || ''
      if (!name) return
      const mappedId = getBleDeviceAddrByName(name)
      let devId = rawId || mappedId
      const nameKey = this.normalizeDeviceKey(name)
      const devIdKey = this.normalizeDeviceKey(devId)
      if (devIdKey && nameKey && devIdKey === nameKey) {
        devId = ''
      }
      const idx = this.myDevices.findIndex((d) => {
        if (devId && d.deviceId && d.deviceId === devId) return true
        return String(d.name || '') === String(name || '')
      })
      const profile = this.form && (this.form.realname || this.form.gender || this.form.birthday)
        ? { realname: this.form.realname, gender: this.form.gender, birthday: this.form.birthday }
        : (idx > -1 ? this.myDevices[idx].profile : { realname: '', gender: '', birthday: '' })
      const prev = idx > -1 ? this.myDevices[idx] : null
      const resolvedServiceId = String((bluetoothCurd?.blueConfig?.serviceId || bluetoothCurd?.blueConfig?.bleStaticWorkId || prev?.serviceId || '')).toUpperCase()
      const resolvedBattery = this.normalizeBatteryPercent(
        (item && Object.prototype.hasOwnProperty.call(item, 'battery') ? item.battery : null) ?? prev?.battery ?? null
      )
      const next = {
        name,
        id: name, // id 使用设备名字
        deviceId: devId || '', // 保留 deviceId（从扫描获取），不要设为空
        serviceId: resolvedServiceId,
        version: this.currentVersion || (prev ? prev.version : ''),
        profile,
        lastCheckedAt: Number(prev?.lastCheckedAt || 0),
        boundLocal: !!(prev?.boundLocal),
        onlineSig: prev?.onlineSig || '',
        battery: resolvedBattery,
        // 保留云端同步的字段
        cloudId: prev?.cloudId,
        productID: prev?.productID,
        productName: prev?.productName,
        deviceAlias: prev?.deviceAlias,
        // 保留设备注册时间（首次上报时记录，之后保持不变）
        registration_date: prev?.registration_date || null
      }
      if (idx > -1) {
        this.$set(this.myDevices, idx, next)
      } else {
        this.myDevices.unshift(next)
        // 清除已删除标记（设备重新添加时）
        try { clearDeviceDeletedMark(name) } catch (e) {
          console.log('[BLE][UPSERT] clearDeviceDeletedMark failed', e)
        }
      }
      this.persistMyDevices()
    },
    async updateDeviceAliasInCloud(deviceName, alias) {
      const targetName = String(deviceName || '').trim()
      const targetAlias = String(alias || '').trim()
      if (!targetName || !targetAlias) return false
      try {
        if (!store.state['ithingsProjectId']) {
          try { await ensureProjectId({ force: true }) } catch (_) {}
        }
        const dev = this.findMyDeviceByName(targetName) || this.editingDevice
        const productID = String(dev?.productID || PRODUCT_ID)
        await deviceUpdate({
          productID,
          deviceName: targetName,
          deviceAlias: targetAlias,
          self: true,
          hideToast: true
        })
        this.updateMyDeviceAlias(targetName, targetAlias)
        return true
      } catch (e) {
        console.log('[DEVICE] update deviceAlias failed', e)
        return false
      }
    },
    computeProfileSig(profile) {
      const p = profile || { realname: '', gender: '', birthday: '', nation: '' }
      return [
        String(p.realname || '').trim(),
        String(p.gender || '').trim(),
        String(p.birthday || '').trim(),
        String(p.nation || '').trim()
      ].join('|')
    },
    updateMyDeviceAlias(idOrName, alias) {
      if (!idOrName) return
      const val = String(alias || '').trim()
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => d.id === idOrName || String(d.name || '') === String(idOrName || ''))
      if (idx > -1) {
        const updated = { ...this.myDevices[idx], deviceAlias: val }
        this.$set(this.myDevices, idx, updated)
      }
    },
    updateMyDeviceCheckedAt(idOrName, ts) {
      if (!idOrName) return
      const now = Number.isFinite(ts) ? Number(ts) : Math.floor(Date.now() / 1000)
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => d.id === idOrName || String(d.name || '') === String(idOrName || ''))
      if (idx > -1) {
        const updated = { ...this.myDevices[idx], lastCheckedAt: now }
        this.$set(this.myDevices, idx, updated)
        this.persistMyDevices()
      }
    },
    updateMyDeviceOnlineSig(idOrName, sig) {
      if (!idOrName) return
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => d.id === idOrName || String(d.name || '') === String(idOrName || ''))
      if (idx > -1) {
        const updated = { ...this.myDevices[idx], onlineSig: String(sig || '') }
        this.$set(this.myDevices, idx, updated)
        this.persistMyDevices()
      }
    },
    updateMyDeviceBoundLocal(idOrName, bound = true) {
      if (!idOrName) return
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => d.id === idOrName || String(d.name || '') === String(idOrName || ''))
      if (idx > -1) {
        const updated = { ...this.myDevices[idx], boundLocal: !!bound }
        this.$set(this.myDevices, idx, updated)
        this.persistMyDevices()
      }
    },
    updateMyDeviceServiceId(idOrName, serviceId) {
      const sid = String(serviceId || '').toUpperCase()
      if (!idOrName || !sid) return
      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => d.id === idOrName || String(d.name || '') === String(idOrName || ''))
      if (idx > -1) {
        const updated = { ...this.myDevices[idx], serviceId: sid }
        this.$set(this.myDevices, idx, updated)
        this.persistMyDevices()
      }
    },
    updateMyDeviceBattery(idOrName, level) {
      if (!idOrName) return
      const percent = this.normalizeBatteryPercent(level)
      if (percent === null) return
      console.log('[BLE][BATTERY] 尝试更新电量', { idOrName, percent, myDevicesCount: this.myDevices?.length })

      // 【P0 修复】deviceId 只是蓝牙通信用的，app 层统一用 deviceName 标识设备
      const idx = this.myDevices.findIndex((d) => {
        const matchById = d.id === idOrName
        const matchByName = String(d.name || '') === String(idOrName || '')
        const matchByDeviceName = String(d.deviceName || '') === String(idOrName || '')
        return matchById || matchByName || matchByDeviceName
      })

      if (idx > -1) {
        const updated = { ...this.myDevices[idx], battery: percent }
        this.$set(this.myDevices, idx, updated)
        this.persistMyDevices()
        console.log('[BLE][BATTERY] 更新成功', { idx, device: this.myDevices[idx].name || this.myDevices[idx].deviceName, percent })
        return true
      }
      console.warn('[BLE][BATTERY] 更新失败：未找到设备', { idOrName, myDevices: this.myDevices?.map(d => ({ id: d.id, deviceId: d.deviceId, name: d.name, deviceName: d.deviceName })) })
      return false
    },
    getDeviceBatteryPercent(device) {
      if (!device) return null
      if (Object.prototype.hasOwnProperty.call(device, 'battery')) {
        return this.normalizeBatteryPercent(device.battery)
      }
      return null
    },
    formatDeviceBattery(device) {
      const percent = this.getDeviceBatteryPercent(device)
      // 没有电量数据时显示 0%（加载状态）
      return percent === null ? '0%' : `${percent}%`
    },
    getBatteryFillWidth(device) {
      const percent = this.getDeviceBatteryPercent(device)
      if (percent === null) return '0%'
      return `${percent}%`
    },
    isDeviceBatteryLow(device) {
      const percent = this.getDeviceBatteryPercent(device)
      return percent !== null && percent <= 20
    },
    hasDeviceHistory(device) {
      if (!device) return false
      const checkedAt = Number(device.lastCheckedAt || 0)
      if (Number.isFinite(checkedAt) && checkedAt > 0) return true
      return this.getDeviceBatteryPercent(device) !== null
    },
    shouldShowBattery(device) {
      // 连接状态、已检查过、或已有电量数据时显示电池图标
      if (!device) return false
      const deviceName = String(device.name || device.deviceName || '').trim()
      const connectedName = String(bleState.connection.connectedDeviceName || '').trim()
      const isConnected = bleState.connection.isConnected && deviceName && connectedName && deviceName === connectedName
      const percent = this.getDeviceBatteryPercent(device)
      const hasHistory = (Number(device.lastCheckedAt || 0) > 0)
      return isConnected || hasHistory || percent !== null
    },
    getReconnectKey(device) {
      if (!device) return ''
      const id = String(device.deviceId || device.id || '').trim()
      if (id) return id
      return String(device.name || device.deviceName || device.localName || '').trim()
    },
    isReconnectLoading(device) {
      const key = this.getReconnectKey(device)
      return !!(key && bleState.reconnect.reconnectLoadingKey === key)
    },
    // 判断设备是否正在连接（实际BLE连接状态）
    isDeviceConnecting(device) {
      if (!device) return false
      const deviceName = String(device.name || device.deviceName || '').trim().toLowerCase()
      // 检查是否是该设备正在连接
      const target = this.resolveByNameTarget
      if (target && target.connectAttempted && !target.connectFailed) {
        const targetName = String(target.name || '').trim().toLowerCase()
        if (deviceName && targetName && deviceName === targetName) {
          return true
        }
      }
      // 检查重连加载状态
      if (this.isReconnectLoading(device)) {
        return true
      }
      return false
    },
    // 判断设备当前是否已连接（实际BLE连接状态）
    isDeviceCurrentlyConnected(device) {
      if (!device) return false
      // 简化判断：只要 blueConfig.isConnect = true，就认为已连接
      // 因为用户只连接一个设备，连接成功后指示灯应该立即亮起
      return bluetoothCurd?.blueConfig?.isConnect || false
    },
    clearReconnectLoadingTimer() {
      if (this.reconnectLoadingTimer) {
        try { clearTimeout(this.reconnectLoadingTimer) } catch (_) {}
        this.reconnectLoadingTimer = null
      }
    },
    setReconnectLoading(key) {
      const normalized = String(key || '').trim()
      if (!normalized) return
      console.log('[BLE][RECONNECT] 设置重连loading:', normalized)
      bleState.reconnect.reconnectLoadingKey = normalized
      this.clearReconnectLoadingTimer()
      this.reconnectLoadingTimer = setTimeout(() => {
        console.log('[BLE][RECONNECT] 超时自动清除loading:', normalized)
        if (bleState.reconnect.reconnectLoadingKey === normalized) {
          bleState.reconnect.reconnectLoadingKey = ''
        }
        this.reconnectLoadingTimer = null
      }, 15000)
    },
    clearReconnectLoading(key) {
      const normalized = String(key || '').trim()
      console.log('[BLE][RECONNECT] 手动清除loading:', {
        normalized,
        currentKey: bleState.reconnect.reconnectLoadingKey
      })
      if (!normalized || bleState.reconnect.reconnectLoadingKey === normalized) {
        bleState.reconnect.reconnectLoadingKey = ''
      }
      this.clearReconnectLoadingTimer()
    },
    isDeviceConnected(device) {
      if (!bleState.connection.isConnected || !device) return false
      const connectedId = String(bleState.connection.deviceIdForSync || '').trim()
      const connectedName = String(
        bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || ''
      ).trim()
      const itemId = String(device.id || '').trim()
      const itemDeviceId = String(device.deviceId || '').trim()
      const itemName = String(device.name || device.deviceName || '').trim()
      if (connectedId && (connectedId === itemDeviceId || connectedId === itemId)) {
        return true
      }
      return Boolean(connectedName && itemName && connectedName === itemName)
    },
    openDeleteConfirm(d) {
      this.deleteTarget = d || null
      this.showDeleteModal = true
    },
    closeDeleteModal() {
      this.showDeleteModal = false
      this.deleteTarget = null
    },
    async confirmDelete() {
      // 【修复】添加超时保护，防止删除操作卡死
      // 使用 Promise.race 来设置最大等待时间
      try {
        await Promise.race([
          this.doConfirmDelete(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('删除操作超时')), 30000))
        ])
      } catch (e) {
        console.log('[BLE][DELETE] 删除操作异常或超时:', e)
        uni.hideLoading()
        this.deleteLoading = false
        // 清除删除标记，恢复设备活动
        try {
          const target = this.deleteTarget
          if (target?.name) {
            clearDeviceDeletedMark(target.name)
          }
        } catch (_) {}
        uni.showModal({
          title: '删除失败',
          content: e?.message || '删除操作超时，请重试',
          showCancel: false
        })
      }
    },
    async doConfirmDelete() {
        // 防止重复点击
        if (this.deleteLoading) return
        this.deleteLoading = true
        const target = this.deleteTarget
        if (!target) {
          this.deleteLoading = false
          return this.closeDeleteModal()
        }
        const id = target.id || target.deviceId
        const name = target.name || target.deviceName || ''
        if (!name) {
          this.deleteLoading = false
          uni.showToast({ title: '设备信息异常', icon: 'none' })
          return
        }

        // 辅助函数
        const keyOf = (val) => this.normalizeDeviceKey(val)
        const targetName = String(name || '').trim()
        const rawDeleteId = String(id || '').trim()
        const mappedIdByName = targetName ? String(getBleDeviceAddrByName(targetName) || '').trim() : ''
        const targetDeviceId = String(target.deviceId || '').trim() || mappedIdByName
        const targetNameKey = keyOf(targetName)
        const targetIdKeys = [rawDeleteId, targetDeviceId, mappedIdByName]
          .map((val) => keyOf(val))
          .filter(Boolean)
        const isTargetDevice = (rawName, rawId) => {
          const nameKey = keyOf(rawName)
          const idKey = keyOf(rawId)
          if (targetNameKey && nameKey && targetNameKey === nameKey) {
            return true
          }
          if (idKey && targetIdKeys.length && targetIdKeys.includes(idKey)) {
            return true
          }
          return false
        }

        // 关闭弹窗，显示loading
        this.closeDeleteModal()
        uni.showLoading({ title: '正在删除...', mask: true })

        let deleteSuccess = false
        let errorMsg = ''

        try {
          // 步骤0：标记设备为已删除（立即停止所有活动：数据上报、缓存、自动连接等）
          console.log('[BLE][DELETE] 步骤0：标记设备为已删除，停止所有活动')
          try { markDeviceAsDeleted(targetName) } catch (e) {
            console.log('[BLE][DELETE] markDeviceAsDeleted failed', e)
          }

          // 步骤1：断开BLE连接（快速，几百毫秒）- 添加超时保护
          console.log('[BLE][DELETE] 步骤1：断开BLE连接')
          try {
            await Promise.race([
              this.cleanupBleSessionAfterDelete(targetName, targetDeviceId || rawDeleteId),
              new Promise((_, reject) => setTimeout(() => reject(new Error('断开连接超时')), 5000))
            ])
          } catch (e) {
            console.log('[BLE][DELETE] 断开BLE连接失败或超时，继续执行', e)
          }

          // 步骤2：调用后端解绑接口 - 添加超时保护
          console.log('[BLE][DELETE] 步骤2：调用后端解绑接口')
          let unbindSuccess = false
          try {
            let retryCount = 0
            const maxRetry = 2  // 减少重试次数，加快删除速度
            while (retryCount <= maxRetry) {
              try {
                console.log('[BLE][DELETE] 正在解绑云端设备:', targetName, `重试${retryCount}/${maxRetry}`)
                await Promise.race([
                  unbindDevice({
                    productID: PRODUCT_ID,
                    productName: PRODUCT_NAME,
                    deviceName: name,
                    hideLoading: true,
                    hideToast: true
                  }),
                  new Promise((_, reject) => setTimeout(() => reject(new Error('解绑超时')), 10000))
                ])
                unbindSuccess = true
                console.log('[BLE][DELETE] 云端解绑成功:', targetName)
                break
              } catch (error) {
                retryCount++
                console.log('[BLE][DELETE] 云端解绑失败:', error, `重试${retryCount}/${maxRetry}`)
                if (retryCount <= maxRetry) {
                  await new Promise((r) => setTimeout(r, 300))
                } else {
                  errorMsg = '云端解绑失败，请检查网络后重试'
                }
              }
            }
          } catch (e) {
            console.log('[BLE][DELETE] 云端解绑异常:', e)
            errorMsg = '云端解绑异常，请重试'
          }

          if (!unbindSuccess) {
            throw new Error(errorMsg || '云端解绑失败')
          }

        // 步骤3：解绑成功，清除本地数据
        console.log('[BLE][DELETE] 步骤3：清除本地数据')

        // 3.1 过滤 myDevices
        this.myDevices = (this.myDevices || []).filter((d) => {
          const itemName = String(d?.name || d?.deviceName || '').trim()
          const itemId = String(d?.deviceId || d?.id || '').trim()
          return !isTargetDevice(itemName, itemId)
        })

        // 3.2 过滤 devices（扫描结果）
        this.devices = (this.devices || []).filter((d) => {
          const itemName = String(d?.name || d?.deviceName || d?.localName || '').trim()
          const itemId = String(d?.deviceId || d?.id || '').trim()
          return !isTargetDevice(itemName, itemId)
        })

        // 3.3 清理绑定状态缓存
        const keysToClear = [targetName, target.deviceName, rawDeleteId, target.deviceId, targetDeviceId]
          .map((k) => this.normalizeDeviceKey(k))
          .filter(Boolean)
        this.bindingStatusVersion += 1
        const now = Date.now()
        keysToClear.forEach((k) => {
          delete this.bindingStatusCache[k]
          delete this.bindingStatusPending[k]
          this.recentlyUnbound[k] = now + 5 * 60 * 1000  // 5 分钟内允许重新绑定
        })

        // 3.4 清除设备地址映射
        try { removeBleDeviceAddr(targetName) } catch (_) {}

        // 3.5 取消自动连接
        try { cancelAutoConnect() } catch (_) {}

        // 3.6 清理 ACTIVE_DEVICE_FOR_TODAY
        try {
          const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
          if (active) {
            const activeName = String(active.deviceName || active.name || '').trim()
            const activeId = String(active.deviceId || active.id || '').trim()
            const nameMatch = activeName && targetName && this.normalizeDeviceKey(activeName) === targetNameKey
            const idMatch = activeId && targetIdKeys.some(key => key && key === this.normalizeDeviceKey(activeId))
            if (nameMatch || idMatch) {
              console.log('[BLE][DELETE] 清理 ACTIVE_DEVICE_FOR_TODAY')
              uni.removeStorageSync('ACTIVE_DEVICE_FOR_TODAY')
            }
          }
        } catch (_) {}

        // 3.7 清理 LAST_BLE_DEVICE
        try {
          const last = this.lastDevice || uni.getStorageSync('LAST_BLE_DEVICE')
          if (last) {
            const lastName = String(last.name || last.deviceName || '').trim()
            const lastId = String(last.id || last.deviceId || '').trim()
            const nameMatch = lastName && targetName && this.normalizeDeviceKey(lastName) === targetNameKey
            const idMatch = lastId && targetIdKeys.some(key => key && key === this.normalizeDeviceKey(lastId))
            if (nameMatch || idMatch) {
              console.log('[BLE][DELETE] 清理 LAST_BLE_DEVICE')
              this.lastDevice = null
              uni.removeStorageSync('LAST_BLE_DEVICE')
            }
          }
        } catch (_) {}

        // 3.8 清理 blueConfig（匹配时）
        const cfg = bluetoothCurd?.blueConfig || {}
        const currentId = String(bleState.connection.deviceIdForSync || cfg.connectDeviceAddress || '').trim()
        const currentName = String(bleState.connection.connectedDeviceName || cfg.deviceName || '').trim()
        const targetIdKey = this.normalizeDeviceKey(targetDeviceId)
        const idMatches = targetIdKey && targetIdKey === this.normalizeDeviceKey(currentId)
        const nameMatches = targetNameKey && targetNameKey === this.normalizeDeviceKey(currentName)

        if (nameMatches || idMatches) {
          console.log('[BLE][DELETE] 清理 blueConfig')
          bleState.connection.isConnected = false
          bleState.connection.helloAcknowledged = false
          this.sendEndAckWeJustReplied = false
          bleState.connection.connectedDeviceName = ''
          bleState.connection.deviceIdForSync = ''

          const blueCfg = bluetoothCurd?.blueConfig
          if (blueCfg) {
            if (nameMatches) blueCfg.deviceName = ''
            if (idMatches || nameMatches) blueCfg.connectDeviceAddress = ''
            if (Array.isArray(blueCfg.bleConnectDevInfo)) {
              if (nameMatches) blueCfg.bleConnectDevInfo[0] = ''
              if (idMatches || nameMatches) blueCfg.bleConnectDevInfo[1] = ''
            }
            blueCfg.isConnect = false
            blueCfg.bleStartBinding = false
            blueCfg.bleStartConnect = false
            if (Array.isArray(blueCfg.bleConnectList)) {
              blueCfg.bleConnectList = blueCfg.bleConnectList.filter((item) => {
                if (!Array.isArray(item)) return true
                const itemName = String(item[0] || '').trim().toLowerCase()
                const itemId = String(item[1] || '').trim().toLowerCase()
                return itemName !== targetNameKey && itemId !== targetIdKey
              })
            }
            blueCfg.serviceId = ''
            blueCfg.notifyId = ''
            blueCfg.writeId = ''
            blueCfg.readId = ''
            blueCfg.indicateId = ''
            blueCfg.rxJsonBuffer = ''
          }
        }

        // 3.9 清理设备注册时间
        try {
          const regDatesKey = 'BLE_DEVICE_REGISTRATION_DATES'
          const storedDates = uni.getStorageSync(regDatesKey) || {}
          if (storedDates[targetName]) {
            delete storedDates[targetName]
            uni.setStorageSync(regDatesKey, storedDates)
            console.log('[BLE][DELETE] 已清理设备注册时间')
          }
        } catch (_) {}

        // 3.10 清理待上报数据（使用服务层函数，支持分片存储）
        try {
          deleteDevicePendingUploads(targetName)
        } catch (_) {}

        // 3.11 持久化
        this.persistMyDevices()

        // 【修复】不再立即清除删除标记，避免缓存更新时序问题
        // 删除标记在内存中，应用重启后会自动清空，所以不需要手动清除
        // try { clearDeviceDeletedMark(targetName) } catch (_) {}

        deleteSuccess = true
      } catch (e) {
        console.log('[BLE][DELETE] 删除失败:', e)
        errorMsg = errorMsg || e?.message || '删除失败，请重试'
      } finally {
        uni.hideLoading()
        this.deleteLoading = false
      }

      // 结果处理
      if (deleteSuccess) {
        uni.showToast({ title: '已删除设备', icon: 'success' })
        console.log('[BLE][DELETE] 删除完成')
      } else {
        // 失败时清除删除标记，恢复设备活动
        try { clearDeviceDeletedMark(targetName) } catch (_) {}
        uni.showModal({
          title: '删除失败',
          content: errorMsg,
          showCancel: false
        })
        console.log('[BLE][DELETE] 删除失败:', errorMsg)
      }
    },
    subscribeDeviceOta(type = 'up.sub', productID, deviceName) {
      const pid = productID || PRODUCT_ID
      const dn = deviceName || this.getDeviceNameForRequest()
      if (!pid || !dn) return
      try {
        ws.sendWs({
          type,
          body: {
            code: 'deviceOtaReport',
            params: { productID: pid, deviceName: dn }
          }
        })
      } catch (e) {
        console.log('[WS] subscribe deviceOtaReport failed', e)
      }
    },
    async cleanupBleSessionAfterDelete(name, id) {
      const targetName = String(name || '').trim()
      const targetId = String(id || '').trim()
      const cfg = bluetoothCurd?.blueConfig || {}
      const currentId = String(bleState.connection.deviceIdForSync || cfg.connectDeviceAddress || cfg.bleConnectDevInfo?.[1] || '').trim()
      const currentName = String(bleState.connection.connectedDeviceName || cfg.deviceName || cfg.bleConnectDevInfo?.[0] || '').trim()
      const keyOf = (val) => (typeof this.normalizeDeviceKey === 'function' ? this.normalizeDeviceKey(val) : String(val || '').trim().toLowerCase())
      const targetNameKey = keyOf(targetName)
      const currentNameKey = keyOf(currentName)
      const targetIdKey = keyOf(targetId)
      const currentIdKey = keyOf(currentId)
      const nameMatched = Boolean(targetNameKey && currentNameKey && targetNameKey === currentNameKey)
      const idMatched = Boolean(targetIdKey && currentIdKey && targetIdKey === currentIdKey)
      const cfgName = String(cfg.deviceName || '').trim()
      const cfgId = String(cfg.connectDeviceAddress || '').trim()
      const infoName = String(cfg.bleConnectDevInfo?.[0] || '').trim()
      const infoId = String(cfg.bleConnectDevInfo?.[1] || '').trim()
      const cfgNameKey = keyOf(cfgName)
      const cfgIdKey = keyOf(cfgId)
      const infoNameKey = keyOf(infoName)
      const infoIdKey = keyOf(infoId)
      const cfgMatched = Boolean(
        (targetNameKey && (cfgNameKey === targetNameKey || infoNameKey === targetNameKey)) ||
        (targetIdKey && (cfgIdKey === targetIdKey || infoIdKey === targetIdKey))
      )
      if (!nameMatched && !idMatched && !cfgMatched) {
        return
      }
      try {
        if (targetName) {
          this.subscribeDeviceProperty('up.unsub', PRODUCT_ID, targetName)
          this.subscribeDeviceOta('up.unsub', PRODUCT_ID, targetName)
        }
      } catch (_) {}
      try { cancelAutoConnect() } catch (_) {}
      // 检查是否需要断开：名称/ID/配置任一匹配
      const shouldDisconnect = nameMatched || idMatched || cfgMatched
      if (shouldDisconnect) {
        console.log('[BLE][DELETE] 检测到匹配设备，执行断开连接', {
          targetName,
          targetId,
          currentName,
          currentId,
          nameMatched,
          idMatched,
          cfgMatched,
          isConnected: bleState.connection.isConnected,
          isConnect: cfg.isConnect,
          willForceDisconnect: true  // 删除设备时强制断开，不依赖状态
        })

        // 删除设备时，立即标记为未连接状态，让 androidSafeDisconnect 跳过适配器重启
        // 这样可以避免等待适配器重启的时间，让删除操作更快速
        const wasConnected = bleState.connection.isConnected || cfg.isConnect || false
        if (wasConnected && cfg.isConnect !== false) {
          cfg.isConnect = false
          console.log('[BLE][DELETE] 预先设置 isConnect=false，跳过适配器重启以加速删除')
        }

        bleState.flags.manualDisconnecting = true
        this.stopRssiPolling()
        try { this.sendByebyeCommand() } catch (_) {}

        // 收集所有可能的设备ID，确保断开连接
        const closeIds = [currentId, targetId, cfg.connectDeviceAddress, cfg.bleConnectDevInfo?.[1]]
          .map((v) => (typeof v === 'string' ? v : String(v || '')))
          .filter((v) => v && v !== targetId) // 避免重复

        // 总是尝试断开，不依赖 isConnect 状态（状态可能不同步）
        try {
          // 先尝试关闭目标设备的连接（此时 isConnect=false，会跳过适配器重启）
          if (targetId) {
            await bluetoothCurd.closeBLEConnection(targetId)
          }
          // 删除设备时使用更短的等待时间，避免用户感知到延迟
          if (wasConnected) {
            // 再尝试通过 closeBLEConnections 批量关闭（使用快速模式）
            await this.safeCloseBleConnections(closeIds, {
              reason: 'delete_device',
              settleTimeout: 200,   // 减少等待时间
              waitAfter: 50,        // 减少等待时间
              releaseTimeout: 300   // 大幅减少等待时间
            })
          } else {
            console.log('[BLE][DELETE] 设备未真正连接，跳过等待')
          }
        } catch (e) {
          console.log('[BLE][DELETE] close failed (expected if not connected)', e)
        }
        bleState.connection.isConnected = false
        bleState.connection.connectedDeviceName = ''
        bleState.connection.deviceIdForSync = ''
        bleState.connection.helloAcknowledged = false
        this.sendEndAckWeJustReplied = false
        try { this.clearInWorkTimers() } catch (_) {}
        this.scanLockedUntilRefresh = false
        this.resumeAvailableScanIfNeeded('delete_device')
        bleState.flags.manualDisconnecting = false
      }
      if (nameMatched || idMatched || cfgMatched) {
        if (nameMatched) {
          bleState.connection.connectedDeviceName = ''
        }
        if (idMatched || cfgMatched) {
          bleState.connection.deviceIdForSync = ''
        }
        bleState.connection.helloAcknowledged = false
      }
      this.clearBleConfigForDeleted(targetName, targetId)
      // 清理 resolveByNameTarget（避免删除设备后扫描时自动连接）
      try {
        if (this.resolveByNameTarget) {
          const targetKey = this.resolveByNameTarget.key || ''
          const targetNameKey = this.normalizeDeviceKey(targetName)
          if (targetKey === targetNameKey) {
            console.log('[BLE][DELETE] 清理 resolveByNameTarget:', { targetKey, targetName })
            this.resolveByNameTarget = null
            this.clearResolveByNameTimer()
          }
        }
      } catch (e) {
        console.log('[BLE][DELETE] 清理 resolveByNameTarget 失败', e)
      }
    },
    clearBleConfigForDeleted(name, id) {
      const cfg = bluetoothCurd?.blueConfig
      if (!cfg) return
      const targetName = String(name || '').trim()
      const targetId = String(id || '').trim()
      const keyOf = (val) => (typeof this.normalizeDeviceKey === 'function' ? this.normalizeDeviceKey(val) : String(val || '').trim().toLowerCase())
      const targetNameKey = keyOf(targetName)
      const targetIdKey = keyOf(targetId)
      const cfgName = String(cfg.deviceName || '').trim()
      const cfgId = String(cfg.connectDeviceAddress || '').trim()
      const infoName = String(cfg.bleConnectDevInfo?.[0] || '').trim()
      const infoId = String(cfg.bleConnectDevInfo?.[1] || '').trim()
      const cfgNameKey = keyOf(cfgName)
      const cfgIdKey = keyOf(cfgId)
      const infoNameKey = keyOf(infoName)
      const infoIdKey = keyOf(infoId)
      const nameMatched = Boolean(targetNameKey && (cfgNameKey === targetNameKey || infoNameKey === targetNameKey))
      const idMatched = Boolean(targetIdKey && (cfgIdKey === targetIdKey || infoIdKey === targetIdKey))
      if (!nameMatched && !idMatched) return
      if (nameMatched) cfg.deviceName = ''
      if (idMatched || nameMatched) cfg.connectDeviceAddress = ''
      if (nameMatched || idMatched) {
        cfg.isConnect = false
        cfg.bleStartBinding = false
        cfg.bleStartConnect = false
        // 清理特征值ID（可能缓存了旧设备的特征值）
        cfg.serviceId = ''
        cfg.notifyId = ''
        cfg.writeId = ''
        cfg.readId = ''
        cfg.indicateId = ''
        // 清理接收缓存
        cfg.rxJsonBuffer = ''
      }
      // 清理该设备的 OTA 状态（避免缓存残留）
      try {
        if (nameMatched || idMatched) {
          // 尝试通过多个可能的 deviceId 清理 OTA 状态
          const idsToClean = [targetId, cfgId, infoId].filter(Boolean)
          idsToClean.forEach((id) => {
            try {
              bluetoothCurd.resetOtaStateForDevice?.(id, true)
            } catch (_) {}
          })
        }
      } catch (_) {}
      if (Array.isArray(cfg.bleConnectDevInfo)) {
        cfg.bleConnectDevInfo = []
      }
      // 清理连接列表中的已删除设备（避免自动重连时连接到已删除设备）
      if (Array.isArray(cfg.bleConnectList)) {
        cfg.bleConnectList = cfg.bleConnectList.filter((item) => {
          if (!Array.isArray(item)) return true
          const itemName = keyOf(String(item[0] || ''))
          const itemId = keyOf(String(item[1] || ''))
          // 保留不匹配已删除设备的条目
          return itemName !== targetNameKey && itemId !== targetIdKey
        })
      }
      if (cfg.ota) {
        cfg.ota.md5_16 = ''
        cfg.ota.versions = ''
        cfg.ota.pack_size = 0
        cfg.ota.pack_num = 0
        cfg.ota.bin_url = ''
        cfg.ota.userConfirmed = false
        cfg.ota.suppressPromptInSession = false
      }
      cfg.otaSending = false
      cfg.otaAckAwait = false
      cfg.otaAckCallback = null
      cfg.otaAckPending = null
      if (cfg.otaAckTimer) {
        try { clearTimeout(cfg.otaAckTimer) } catch (_) {}
        cfg.otaAckTimer = 0
      }
      cfg.bin = ''
      cfg.binData = new ArrayBuffer(0)
      cfg.binDataLen = 0
      // 清理心跳和 cont 相关状态（避免残留）
      try {
        if (cfg.pingTimer) {
          try { clearInterval(cfg.pingTimer) } catch (_) {}
          cfg.pingTimer = 0
        }
        cfg.pingInFlight = false
      } catch (_) {}
      try {
        if (cfg.contWatchdogTimer) {
          try { clearTimeout(cfg.contWatchdogTimer) } catch (_) {}
          cfg.contWatchdogTimer = 0
        }
        cfg.contRetryCount = 0
        cfg.contAwaitAck = false
        cfg.contAckReceived = false
        cfg.lastNotifyTs = 0
      } catch (_) {}
      try {
        if (cfg.timesSetWatchdogTimer) {
          try { clearTimeout(cfg.timesSetWatchdogTimer) } catch (_) {}
          cfg.timesSetWatchdogTimer = 0
        }
        cfg.timesSetAwaitAck = false
        cfg.timesSetAckReceived = false
        cfg.timeSetAckCallback = null
      } catch (_) {}
    },
    onConnectTap(item) {
      // 直接弹出绑定确认弹窗，避免信息录入流程导致设备超时断开
      this.pendingConnect = {
        id: item?.deviceId || item?.id,
        name: item?.name || item?.deviceName || item?.localName || ''
      }
      this.showBindConfirmModal = true
    },
    onFormGenderChange(e) {
      const idx = Number(e?.detail?.value)
      const g = Number.isFinite(idx) ? this.genderOptions[idx] : ''
      this.form.gender = g || ''
    },
    onFormBirthdayChange(e) {
      const v = e?.detail?.value || ''
      this.form.birthday = v
    },
    closeFormModal() {
      this.showFormModal = false
      this.pendingConnect = null
      this.editMode = false
      this.editingDevice = null
    },
    closeBindConfirmModal() {
      this.showBindConfirmModal = false
      this.pendingConnect = null
    },
    async confirmBindDevice() {
      if (!this.pendingConnect || !this.pendingConnect.id) {
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return
      }
      this.showBindConfirmModal = false
      // 点击确认后立即隐藏可用设备列表
      bleState.scan.showAvailable = false
      this.showAvailableTrigger = Date.now()
      const item = { deviceId: this.pendingConnect.id, name: this.pendingConnect.name }
      // 使用默认账户信息更新设备映射
      this.form = this.getDefaultFormFromAccount()
      this.upsertMyDevice(this.pendingConnect)
      // 检查是否需要先绑定
      const savedRecord = this.findMyDeviceById(item.deviceId) || this.findMyDeviceByName(item.name)
      const needBindFirst = !(savedRecord && savedRecord.boundLocal)
      if (needBindFirst) {
        const deviceName = item.name || ''
        if (!deviceName) {
          uni.showToast({ title: '设备信息异常', icon: 'none' })
          this.pendingConnect = null
          return
        }
        const boundOk = await this.bindDeviceLegacy(PRODUCT_ID, deviceName, PRODUCT_NAME)
        if (!boundOk) {
          this.pendingConnect = null
          return
        }
      }
      // 如果有姓名，更新云端别名
      if (this.form.realname) {
        await this.updateDeviceAliasInCloud(item.name, this.form.realname)
      }
      this.pendingConnect = null
      try { this.removeDeviceFromAvailable(item.deviceId) } catch (e) {}
      // 【修复】先同步云端设备数据（包括电量），再发起连接
      // 删除设备后重新绑定的情况下，云端可能还没有电量数据，需要先同步
      try {
        await this.syncDevicesFromCloud('after_bind')
      } catch (e) {
        console.log('[DEVICE] syncDevicesFromCloud after bind failed', e)
      }
      // 【修复】传递 isAuto: false 和 reconnectKey，确保连接失败时能正确清除状态
      item.isAuto = false
      item.reconnectKey = item.deviceId || item.name
      void this.connect(item)
    },
    async confirmFormSave() {
      const f = this.form || {}
      if (!f.realname) {
        uni.showToast({ title: '请填写姓名', icon: 'none' })
        return
      }
      if (!f.gender) {
        uni.showToast({ title: '请选择性别', icon: 'none' })
        return
      }
      if (!f.birthday) {
        uni.showToast({ title: '请选择出生日期', icon: 'none' })
        return
      }
      if (!this.pendingConnect || !this.pendingConnect.id) {
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return
      }
      // 更新设备映射与会话信息
      this.upsertMyDevice(this.pendingConnect)
      const item = { deviceId: this.pendingConnect.id, name: this.pendingConnect.name }
      // 编辑模式下：仅保存，不触发连接
      if (this.editMode) {
        await this.updateDeviceAliasInCloud(item.name, f.realname)
        // 修改后重新发送属性到云端（包含姓名/性别/生日等），以便设备/云端更新
        try {
          const dn = item.name || ''
          if (dn) await this.ensureNotifyOnline(PRODUCT_ID, dn)
        } catch (e) {
          console.log('[PROPERTY] resend after edit failed', e)
        }
        this.showFormModal = false
        this.pendingConnect = null
        this.editMode = false
        this.editingDevice = null
        uni.showToast({ title: '已保存设备信息', icon: 'success' })
        return
      }
      // 新增设备：保存后发起连接
      const savedRecord = this.findMyDeviceById(item.deviceId) || this.findMyDeviceByName(item.name)
      const needBindFirst = !(savedRecord && savedRecord.boundLocal)
      if (needBindFirst) {
        const deviceName = item.name || ''
        if (!deviceName) {
          uni.showToast({ title: '设备信息异常', icon: 'none' })
          return
        }
        const boundOk = await this.bindDeviceLegacy(PRODUCT_ID, deviceName, PRODUCT_NAME)
        if (!boundOk) {
          return
        }
      }
      await this.updateDeviceAliasInCloud(item.name, f.realname)
      this.showFormModal = false
      this.pendingConnect = null
      try { this.removeDeviceFromAvailable(item.deviceId) } catch (e) {}
      // 【修复】先同步云端设备数据（包括电量），再发起连接
      // 删除设备后重新绑定的情况下，云端可能还没有电量数据，需要先同步
      try {
        await this.syncDevicesFromCloud('after_form_save')
      } catch (e) {
        console.log('[DEVICE] syncDevicesFromCloud after form save failed', e)
      }
      // 【修复】传递 isAuto: false 和 reconnectKey，确保连接失败时能正确清除状态
      item.isAuto = false
      item.reconnectKey = item.deviceId || item.name
      void this.connect(item)
    },
    async reconnectSpecific(d, options = {}) {
      if (!d) return
      // 检查是否需要显示loading（默认显示，静默重连时隐藏）
      const showLoading = options.showLoading !== false
      const key = this.getReconnectKey(d)

      // 清除状态机管理的 loading 标志，确保手动调用能显示 loading
      try {
        if (typeof bluetoothCurd !== 'undefined' && bluetoothCurd.clearStateMachineLoading) {
          bluetoothCurd.clearStateMachineLoading()
        }
      } catch (_) {}

      // 检查是否有其他设备正在连接
      // 检查是否有其他设备正在连接
      if (bleState.reconnect.reconnectLoadingKey && bleState.reconnect.reconnectLoadingKey !== key) {
        // 检查之前的连接是否已经超时清理
        const target = this.resolveByNameTarget
        if (target && target.connectAttempted && !target.connectFailed) {
          // 之前的连接还在进行中
          uni.showToast({ title: '正在连接中，请稍后', icon: 'none' })
          return
        }
        // 之前的连接已经完成或失败，可以清理
        this.clearReconnectLoading(bleState.reconnect.reconnectLoadingKey)
      }
      if (this.isReconnectLoading(d)) return
      if (key) this.setReconnectLoading(key)
      // loading 由状态机自动管理，无需手动调用
      try {
        cancelAutoConnect()
        suppressAutoConnectFor(30000)
      } catch (_) {}
      const name = d.name || d.deviceName || d.localName || ''
      let deviceId = d.deviceId || d.id || ''
      if (!deviceId && name) {
        deviceId = getBleDeviceAddrByName(name)
      }
      const idKey = this.normalizeDeviceKey(deviceId)
      const nameKey = this.normalizeDeviceKey(name)
      if (idKey && nameKey && idKey === nameKey) {
        deviceId = ''
      }

      // 检查设备信息是否完整
      if (!name && !deviceId) {
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return
      }

      // 如果有 deviceId，打印 deviceId
      if (deviceId) {
        console.log(`[重连] deviceId: ${deviceId}`)
        uni.showToast({
          title: `deviceId: ${deviceId}`,
          icon: 'none',
          duration: 2000
        })
      }

      // 无论有没有 deviceId，都强制实时扫描，不使用缓存
      // deviceId 是每次扫描实时获得的，不用于重连
      const target = { name, deviceName: name }
      console.log('[重连] 强制实时扫描设备', target)

      const ok = await this.startResolveDeviceByName(target, {
        reconnectKey: key,
        isAutoConnect: !showLoading,  // 不显示loading时标记为自动连接
        isReconnect: true,         // 标记为重连操作
        forceScan: true,           // 强制扫描，不使用缓存
        connectOnFound: true,      // 找到设备后自动连接
        timeoutMs: 15000           // 15秒超时
      })
      if (!ok && key) this.clearReconnectLoading(key)
    },
    async startScan(options = {}) {
      const {
        reason = 'manual',
        resetAdapter = false,
        force = false,
        keepExisting = false
      } = options
      if (!bleState.scan.showAvailable) {
        console.log('[BLE][SCAN] startScan skipped：available list hidden', { reason })
        return
      }
      if (this.scanLockedUntilRefresh && !force) {
        console.log('[BLE][SCAN] startScan locked until refresh', { reason })
        return
      }
      if (bleState.scan.scanning && !force) {
        console.log('[BLE][SCAN] startScan ignored：already scanning', { reason })
        return
      }
      console.log('[BLE][SCAN] startScan', { reason, resetAdapter })
      // 【架构修复】不再停止自动连接，让自动连接与手动扫描共存
      // 自动连接会在扫描到"我的设备"时自动连接，与手动扫描不冲突
      // 移除 setManualScanMode(true) 调用，让自动连接始终可用
      bleState.scan.scanning = true
      this.scanRequested = true
      if (!keepExisting) {
        this.devices = []
      }
      this.clearScanTimer()
      // 启动设备超时检查定时器，自动移除10秒内未被搜索到的设备
      this.startDeviceStaleTimer()
      if (resetAdapter) {
        try {
          await this.resetBleAdapter()
        } catch (e) {
          console.log('[BLE][SCAN] resetBleAdapter failed', e)
        }
      }
      try {
        bluetoothCurd.setScanDevicesConfigs({
          mode: 2,
          scanTimeOut: 10000,
          deviceNames: ['hx-a'],
          isFilter: true,
          isAutoConnect: false  // 【P0 修复】标记为手动扫描（非自动连接）
        })
      } catch (e) {
        console.log('[BLE][SCAN] setScanDevicesConfigs failed', e)
      }
      try {
        await ensureAdapterReady()
      } catch (e) {
        console.log('[BLE][SCAN] ensureAdapterReady failed', e)
      }
      bleState.timers.scanTimer = setTimeout(() => {
        if (bleState.scan.scanning) {
          console.log('[BLE][SCAN] scanning超过10秒仍未结束，保持监听')
        }
      }, 10000)

      // 扫描超时提示定时器：15秒后如果没有找到可用设备，提示用户
      bleState.timers.scanTimeoutTimer = setTimeout(() => {
        if (bleState.scan.scanning) {
          const availableCount = (this.devices || []).length
          console.log('[BLE][SCAN] 扫描超时，可用设备数量:', availableCount)
          if (availableCount === 0) {
            console.log('[BLE][SCAN] 未找到可用设备，提示用户')
            uni.showToast({
              title: '未找到可添加的新设备',
              icon: 'none',
              duration: 2500
            })
          }
        }
      }, 15000)
    },
    stopAvailableScan(reason = '') {
      console.log('[BLE][SCAN] stopAvailableScan', { reason })
      this.clearScanTimer()
      // 清除扫描超时提示定时器
      if (bleState.timers.scanTimeoutTimer) {
        try { clearTimeout(bleState.timers.scanTimeoutTimer) } catch (_) {}
        bleState.timers.scanTimeoutTimer = null
      }
      // 停止设备超时检查定时器
      this.stopDeviceStaleTimer()
      bleState.scan.scanning = false
      this.scanRequested = false
      // 关闭手动扫描模式，恢复自动连接
      try { setManualScanMode(false) } catch (_) {}
      try {
        bluetoothCurd.stopBluetoothDevicesDiscovery()
      } catch (e) {
        console.log('[BLE][SCAN] stop discovery error', e)
      }
    },
    resumeAvailableScanIfNeeded(reason = '') {
      if (!bleState.scan.showAvailable) return
      if (this.scanLockedUntilRefresh) return
      if (bleState.scan.scanning) return
      this.startScan({ reason, keepExisting: true })
    },
    async connect(item) {
      console.log('[BLE][CONNECT] connect 函数开始执行')
      // 提取 reconnectKey，用于在失败时清除正确的 loading 状态
      const reconnectKey = item?.reconnectKey || ''

      // 【修复】提前检查设备是否已经连接成功，如果是则直接返回
      const deviceId = item?.deviceId || item?.id || ''
      const deviceName = item?.name || item?.deviceName || item?.localName || ''
      if (deviceId && deviceName) {
        const isConnected = bleState.connection.isConnected
        const helloAcked = bleState.connection.helloAcknowledged
        const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
        const targetName = deviceName.trim()
        // 只有同时满足 isConnected 和 helloAcknowledged 才是真正已连接
        const alreadyConnected = isConnected && helloAcked && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)
        const sameDevice = String(bleState.connection.deviceIdForSync || bluetoothCurd?.blueConfig?.connectDeviceAddress || '') === String(deviceId)

        if (alreadyConnected && sameDevice) {
          console.log('[BLE][CONNECT] 设备已连接成功，跳过连接流程')
          return
        }
      }

      try {
        // 每次连接前重置 send_end ACK 标记，避免重复回复
        this.sendEndAckWeJustReplied = false
      bleState.connection.helloAcknowledged = false
      this.stopRssiPolling()
      const deviceName =
        item.name || item.deviceName || item.localName || '未知设备'
      const rawId = item?.deviceId || item?.id || ''
      const mappedId = deviceName ? getBleDeviceAddrByName(deviceName) : ''
      let id = rawId
      const idKey = this.normalizeDeviceKey(id)
      const nameKey = this.normalizeDeviceKey(deviceName)
      if (!id || (idKey && nameKey && idKey === nameKey)) {
        id = mappedId || id
      }
      if (!id) {
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return
      }
      // deviceId 不再持久化缓存
      const config = bluetoothCurd.blueConfig || {}
      if (!bluetoothCurd.blueConfig) {
        bluetoothCurd.blueConfig = config
      }
      const currentId = config.connectDeviceAddress || ''
      const sameDevice = currentId && currentId === id
      const isConnect = config.isConnect

      console.log('[BLE][CONNECT] 连接参数检查', {
        currentId,
        targetId: id,
        isConnect,
        sameDevice,
        isConnected: bleState.connection.isConnected
      })

      // 如果已经连接了同设备，直接返回成功
      if (sameDevice && bleState.connection.isConnected) {
        console.log('[BLE][CONNECT] 设备已连接，无需重复连接')
        this.sendHelloCommand(300)
        uni.showToast({ title: '已连接当前设备', icon: 'none' })
        return
      }

      // 连接过程中保持扫描持续进行，避免页面搜索状态中断
      bleState.security.secretKey = null
      bleState.security.fallbackKey = 'yk_secret_663432'
      console.log('[BLE][CONNECT] request connect', {
        targetId: id,
        targetName: deviceName,
        currentId,
        isSameDevice: sameDevice
      })

      // 按参考项目写入连接所需的全局信息，方便后续回调处理
      config.bleStartConnect = true
      // 根据传入的参数判断是否为自动连接
      const isAuto = item.isAuto === true
      config.isAutoConnecting = isAuto
      let savedRecord = null
      // 根据本地是否已绑定，决定是否走绑定握手
      try {
        savedRecord = this.findMyDeviceById(id) || this.findMyDeviceByName(deviceName)
        const isBoundLocal = !!(savedRecord && savedRecord.boundLocal)
        config.bleStartBinding = !isBoundLocal
      } catch (_) {
        config.bleStartBinding = true
      }
      if (savedRecord && savedRecord.serviceId) {
        config.serviceId = String(savedRecord.serviceId).toUpperCase()
      }
      config.deviceName = deviceName
      config.connectDeviceAddress = id
      if (!Array.isArray(config.bleConnectDevInfo)) {
        config.bleConnectDevInfo = []
      }
      config.bleConnectDevInfo[0] = deviceName
      config.bleConnectDevInfo[1] = id

      // 暂停全局页面级事件处理，使用一次性临时监听器，避免叠加多次
      try { uni.$off('blue', this.handleBlueEvent) } catch (_) {}
      if (bleState.events.tempHandler) {
        try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
      }

      // 【修复】清除之前的超时定时器，避免多个连接尝试互相干扰
      this.clearConnectTimer()

      // 递增handlerId，用于处理器内部自检
      const connectHandlerId = bleState.events.incrementHandlerId()
      const tempHandler = (data) => {
        // 自检：如果handlerId已变化，说明当前处理器已失效，直接返回
        if (bleState.events.handlerId !== connectHandlerId) {
          return
        }
        if (!data || typeof data !== 'object') return
        if (data.type === 'connect' && (data.curd === 'connect' || data.curd === 'connected')) {
          if (data.curd === 'connect') {
            this.resetBleLogs({ clearStorage: true })
          }
          this.hideBleLoading()
          this.clearConnectTimer()
          bleState.flags.manualDisconnecting = false
          bleState.connection.isConnected = true
          bleState.flags.autoConnectLock = false
          // 连接成功后抑制1分钟自动连接
          try { suppressAutoConnectFor(60000) } catch (_) {}
          // 连接成功后隐藏可用设备列表
          bleState.scan.showAvailable = false
          this.showAvailableTrigger = Date.now()
          bleState.connection.connectedDeviceName = deviceName
          // 【P0 修复】使用 DeviceNameManager 设置设备名称（优先级保护）
          // 只有在 DeviceNameManager 接受设置后才更新 blueConfig.deviceName
          if (setManualDeviceName(deviceName, 'connect.temporaryHandler.manualConnect')) {
            try { bluetoothCurd.blueConfig.deviceName = bleState.connection.connectedDeviceName } catch (_) {}
          }
          // 从 myDevices 获取 productID 并设置到 blueConfig
          const saved = this.findMyDeviceByName(bleState.connection.connectedDeviceName)
          if (saved?.productID) {
            try { bluetoothCurd.blueConfig.productID = String(saved.productID) } catch (_) {}
          }
          this.lastDevice = { id, name: bleState.connection.connectedDeviceName }
          uni.setStorageSync('LAST_BLE_DEVICE', this.lastDevice)
          bleState.connection.deviceIdForSync = id
          // 恢复/更新 ACTIVE_DEVICE_FOR_TODAY（无条件设置，确保删除设备后重新绑定能恢复）
          try {
            const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
            // 无条件设置 ACTIVE_DEVICE_FOR_TODAY，即使之前被清空也能恢复
            uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
              deviceName: bleState.connection.connectedDeviceName,
              deviceId: id,
              profileName: active.profileName || ''
            })
            console.log('[BLE][CONNECT] 恢复 ACTIVE_DEVICE_FOR_TODAY:', { deviceName: bleState.connection.connectedDeviceName, deviceId: id })
          } catch (e) {
            console.log('[BLE][CONNECT] 设置 ACTIVE_DEVICE_FOR_TODAY 失败', e)
          }
          // 启动会话内的闲置/兜底断开定时器
          this.lastBleDataAt = Date.now()
          this.setupInWorkTimers()
          // 连接成功后，从可用设备列表移除该设备
          try { this.removeDeviceFromAvailable(id) } catch (e) {}
          this.stopAvailableScan('connected_success')
          this.scanLockedUntilRefresh = true
          bluetoothCurd.getBLEDeviceServices(id)
          // 首次会话 hello 指令统一延迟 300ms
          this.sendHelloCommand(300)

          // 自动连接不显示"连接成功"提示
          if (!isAuto) {
            uni.showToast({ title: '连接成功', icon: 'success' })
          }
          // 【第一性原理】提示连接成功的同时，立即更新 myDevices 中对应设备的 connected 状态
          const idx = this.myDevices.findIndex((d) => String(d.name || '') === String(deviceName))
          if (idx > -1) {
            this.$set(this.myDevices, idx, { ...this.myDevices[idx], connected: true })
          }
          // 清除其他设备的 connected 状态
          this.myDevices.forEach((d, i) => {
            if (i !== idx && d.connected) {
              this.$set(this.myDevices, i, { ...d, connected: false })
            }
          })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          // 恢复全局页面级事件处理
          safeUniOn('blue', this.handleBlueEvent)
          // 【修复】连接成功后清除重连loading状态
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          }
        } else if (data.type === 'disconnect') {
          // 【修复】临时处理器中也处理断开连接，确保清除 connected 状态
          console.log('[BLE][CONNECT] 临时处理器收到断开连接事件')
          this.hideBleLoading()
          this.clearConnectTimer()
          bleState.connection.isConnected = false
          bleState.flags.manualDisconnecting = false
          bleState.connection.helloAcknowledged = false
          this.stopRssiPolling()
          // 清除所有设备的 connected 状态
          this.myDevices.forEach((d, i) => {
            if (d.connected) {
              this.$set(this.myDevices, i, { ...d, connected: false })
            }
          })
          // 清除重连loading状态
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          } else {
            this.clearReconnectLoading()
          }
          // 恢复全局处理器
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
        } else if (data.type === 'error') {
          if (this.isBenignDisconnectError(data)) {
            try { console.log('[BLE][CONNECT] ignore benign close error during switch', data) } catch (_) {}
            return
          }

          // 【修复】在显示连接失败前检查设备是否已经连接成功
          const isConnected = bleState.connection.isConnected
          const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
          const targetName = deviceName.trim()
          const alreadyConnected = isConnected && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)

          if (alreadyConnected) {
            console.log('[BLE][CONNECT] 收到错误事件，但设备已连接成功，忽略错误')
            this.clearConnectTimer()
            return
          }

          this.hideBleLoading()
          this.clearConnectTimer()
          bleState.flags.manualDisconnecting = false
          bleState.flags.autoConnectLock = false
          // 自动重连时也显示连接失败提示
          uni.showToast({ title: '连接失败，请重试', icon: 'none' })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
          // 清除重连loading状态
          this.clearReconnectLoading()
        }
      }
      bleState.events.setTempHandler(tempHandler, connectHandlerId)
      uni.$on('blue', bleState.events.tempHandler)
      console.log('[BLE][CONNECT] 临时处理器已注册，开始条件判断')

      const startConnection = () => {
        console.log('[BLE][CONNECT] startConnection 被调用', { deviceId: id, deviceName })
        try {
          console.log('[BLE][CONNECT] 准备调用 createBLEConnection')
          bleState.flags.manualDisconnecting = false
          // 确保适配器已打开
          try {
            // 热更新后可能丢失权限状态，先重新校验
            try { bluetoothCurd.checkBlueAuth() } catch (e) { console.log('[BLE][CONNECT] checkBlueAuth before open failed', e) }
            if (!bluetoothCurd.blueConfig || !bluetoothCurd.blueConfig.isAdapter) {
              bluetoothCurd.openBluetoothAdapter()
              try { bluetoothCurd.openBLEConnectionStateChange() } catch (e) { console.log('[BLE][CONNECT] openBLEConnectionStateChange before connect failed', e) }
            }
          } catch (e) {
            console.log('[BLE][CONNECT] openBluetoothAdapter before connect failed', e)
          }
          bluetoothCurd.createBLEConnection(id)
        } catch (error) {
          console.log('[BLE][CONNECT] createBLEConnection failed', error)
          this.hideBleLoading(true)  // 强制隐藏loading
          this.clearConnectTimer()
          bleState.flags.autoConnectLock = false
          uni.showToast({ title: '连接异常', icon: 'none' })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
          // 【修复】清除重连loading状态，传入 reconnectKey
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          } else {
            this.clearReconnectLoading()
          }
        }
      }

      if (config.isConnect && currentId && currentId !== id) {
        console.log('[BLE][CONNECT] 分支1: 切换设备连接', { currentId, targetId: id })
        bleState.flags.manualDisconnecting = true
        try { this.sendByebyeCommand() } catch (error) {
          console.log('[BLE][CONNECT] sendByebye before switch failed', error)
        }
        // loading 由状态机自动管理
        try {
          await this.safeCloseBleConnections([currentId], {
            reason: 'connect_switch_pre_close',
            settleTimeout: 900,
            waitAfter: 220,
            releaseTimeout: 2500
          })
        } catch (error) {
          console.log('[BLE][CONNECT] safeCloseBleConnections failed', error)
        }
        await this.sleep(150)
        bleState.flags.manualDisconnecting = false
        this.clearConnectTimer()
        bleState.timers.connectTimer = setTimeout(() => {
          // 【修复】检查设备是否已经连接成功
          const isConnected = bleState.connection.isConnected
          const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
          const targetName = deviceName.trim()
          const alreadyConnected = isConnected && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)

          if (alreadyConnected) {
            console.log('[BLE][CONNECT] 超时检查（分支1）：设备已连接成功，忽略超时')
            return
          }

          this.hideBleLoading()
          bleState.flags.manualDisconnecting = false
          bleState.flags.autoConnectLock = false
          uni.showToast({ title: '连接超时，请重试', icon: 'none' })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
          // 【修复】清除重连loading状态，传入 reconnectKey
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          } else {
            this.clearReconnectLoading()
          }
        }, 15000)
        startConnection()
      } else if (config.isConnect && sameDevice && !bleState.connection.isConnected) {
        console.log('[BLE][CONNECT] 分支2: 同设备重置连接')
        bleState.flags.manualDisconnecting = true
        try { this.sendByebyeCommand() } catch (error) {
          console.log('[BLE][CONNECT] sendByebye before same-device reset failed', error)
        }
        try {
          await this.safeCloseBleConnections([currentId], {
            reason: 'connect_same_device_reset',
            settleTimeout: 900,
            waitAfter: 200,
            releaseTimeout: 2500
          })
        } catch (error) {
          console.log('[BLE][CONNECT] safeClose on same-device reset failed', error)
        }
        await this.sleep(150)
        bleState.flags.manualDisconnecting = false
        this.clearConnectTimer()
        // loading 由状态机自动管理
        bleState.timers.connectTimer = setTimeout(() => {
          // 【修复】检查设备是否已经连接成功
          const isConnected = bleState.connection.isConnected
          const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
          const targetName = deviceName.trim()
          const alreadyConnected = isConnected && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)

          if (alreadyConnected) {
            console.log('[BLE][CONNECT] 超时检查（分支2）：设备已连接成功，忽略超时')
            return
          }

          this.hideBleLoading() // 超时隐藏（会被状态机检查跳过）
          bleState.flags.manualDisconnecting = false
          bleState.flags.autoConnectLock = false
          uni.showToast({ title: '连接超时，请重试', icon: 'none' })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
        }, 15000)
        startConnection()
      } else if (config.isConnect && sameDevice && bleState.connection.isConnected) {
        console.log('[BLE][CONNECT] 分支3: 已连接同设备')
        this.hideBleLoading()
        this.clearConnectTimer()
        bleState.flags.manualDisconnecting = false
        bleState.flags.autoConnectLock = false
        // 【修复】清除重连loading状态，传入 reconnectKey
        if (reconnectKey) {
          this.clearReconnectLoading(reconnectKey)
        } else {
          this.clearReconnectLoading()
        }
        bleState.connection.deviceIdForSync = id
        bleState.connection.connectedDeviceName = deviceName
        // 【P0 修复】使用 DeviceNameManager 设置设备名称（手动连接，最高优先级）
        setManualDeviceName(deviceName, 'connect.connectUsingSavedProfile')
        try { bluetoothCurd.blueConfig.deviceName = bleState.connection.connectedDeviceName } catch (_) {}
        // 同步更新 LAST_BLE_DEVICE 和 ACTIVE_DEVICE_FOR_TODAY
        this.lastDevice = { id, name: bleState.connection.connectedDeviceName }
        try { uni.setStorageSync('LAST_BLE_DEVICE', this.lastDevice) } catch (_) {}
        try {
          const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
          uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
            deviceName: bleState.connection.connectedDeviceName,
            deviceId: id,
            profileName: active.profileName || ''
          })
        } catch (_) {}
        // 已连接同设备时的”会话内” hello 也统一使用 300ms 延迟
        this.sendHelloCommand(300)

        // 已连接同设备，无需重复注册通知，保持现有数据流
        uni.showToast({ title: '已连接当前设备', icon: 'none' })
        try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
        bleState.events.clearTempHandler()
        safeUniOn('blue', this.handleBlueEvent)
        return
      } else {
        // loading 由状态机自动管理
        console.log('[BLE][CONNECT] 进入 else 分支（新设备连接）', { deviceId: id, deviceName })
        this.clearConnectTimer()
        this.clearConnectTimer()
        bleState.timers.connectTimer = setTimeout(() => {
          // 【修复】检查设备是否已经连接成功，如果已连接则不显示错误提示
          const isConnected = bleState.connection.isConnected
          const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
          const targetName = deviceName.trim()
          const alreadyConnected = isConnected && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)

          if (alreadyConnected) {
            console.log('[BLE][CONNECT] 超时检查：设备已连接成功，忽略超时')
            return
          }

          console.log('[BLE][CONNECT] 连接超时', { deviceId: id, deviceName })
          this.hideBleLoading()
          bleState.flags.manualDisconnecting = false
          bleState.flags.autoConnectLock = false
          uni.showToast({ title: '连接超时，请重试', icon: 'none' })
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
          safeUniOn('blue', this.handleBlueEvent)
          // 【修复】清除重连loading状态，传入 reconnectKey
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          } else {
            this.clearReconnectLoading()
          }
        }, 15000)
        console.log('[BLE][CONNECT] 准备调用 startConnection()')
        startConnection()
      }
      } catch (error) {
        console.log('[BLE][CONNECT] connect 函数异常', error)
        // 清理连接状态
        this.hideBleLoading(true)
        this.clearConnectTimer()
        bleState.flags.manualDisconnecting = false
        bleState.flags.autoConnectLock = false
        // 使用 reconnectKey 清除正确的 loading 状态
        if (reconnectKey) {
          this.clearReconnectLoading(reconnectKey)
        } else {
          this.clearReconnectLoading()
        }
        uni.showToast({ title: '连接异常，请重试', icon: 'none' })
        try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
        bleState.events.clearTempHandler()
        safeUniOn('blue', this.handleBlueEvent)
      }
    },
    // 使用”初次连接”的保存流程，但不展示弹窗，直接复用已保存的表单信息进行连接
    async connectUsingSavedProfile(dev, isAuto = false, reconnectKey = '') {
      try {
        const id = dev?.deviceId || dev?.id
        const name = dev?.name || dev?.deviceName || dev?.localName || ''
        console.log('[BLE][AUTO] connectUsingSavedProfile', { deviceId: id, name, isAuto, reconnectKey })
        if (!id) {
          // 清除重连 loading 状态
          if (reconnectKey) {
            this.clearReconnectLoading(reconnectKey)
          }
          return
        }
        // 取已保存的 profile，若不存在则使用账户默认信息，并做字段级兜底，避免校验失败
        const saved = this.findMyDeviceById(id) || this.findMyDeviceByName(name)
        const def = this.getDefaultFormFromAccount()
        const p = (saved && saved.profile) ? saved.profile : {}
        this.pendingConnect = { id, name }
        this.form = {
          realname: String(p.realname || def.realname || '').trim(),
          gender: String(p.gender || def.gender || '').trim(),
          birthday: String(p.birthday || def.birthday || '').trim()
        }
        // 复用初次连接的”更新设备映射”逻辑，但不展示弹窗
        this.upsertMyDevice(this.pendingConnect)
        try { this.removeDeviceFromAvailable(id) } catch (e) {}
        // 清理 pendingConnect，避免后续误判为编辑模式
        const item = { deviceId: id, name, isAuto, reconnectKey }
        this.pendingConnect = null
        this.editMode = false
        this.showFormModal = false
        console.log('[BLE][AUTO] 准备调用 connect', item)
        // 发起连接（connect 会根据 boundLocal 决定是否走绑定握手）
        // 不使用 await，让 connect 函数独立执行
        void this.connect(item)
        console.log('[BLE][AUTO] connect 调用已发起')
      } catch (e) {
        console.log('[BLE][AUTO] connectUsingSavedProfile error', e)
        // 清除重连 loading 状态
        if (reconnectKey) {
          this.clearReconnectLoading(reconnectKey)
        }
        // 兜底直接走 connect
        const id = dev?.deviceId || dev?.id
        const name = dev?.name || dev?.deviceName || dev?.localName || ''
        void this.connect({ deviceId: id, name, isAuto, reconnectKey })
      }
    },
    normalizeDevices(list) {
      const now = Date.now()
      return (list || []).map((d) => ({
        deviceId: d.deviceId || d.deviceID || d.id,
        name: d.name || d.deviceName || d.localName || '未知设备',
        lastSeenAt: now
      }))
    },
    // 从可用设备中过滤掉已添加到”我的设备”的设备，避免重复展示
    filterOutMyDevices(list) {
      const addedIds = new Set()
      const addedNames = new Set()
      const myList = this.myDevices || []
      myList.forEach((m) => {
        const rawName = m?.name || m?.deviceName || ''
        const normalizedName = this.normalizeDeviceKey(rawName)
        if (normalizedName) {
          addedNames.add(normalizedName)
        }
        const deviceId = String(m?.deviceId || '').trim()
        if (deviceId) {
          addedIds.add(this.normalizeDeviceKey(deviceId))
        }
      })
      const connectedId = String(bleState.connection.deviceIdForSync || bluetoothCurd?.blueConfig?.connectDeviceAddress || '').trim()
      if (connectedId) {
        addedIds.add(this.normalizeDeviceKey(connectedId))
      }
      const connectedNameRaw = bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || ''
      if (connectedNameRaw) {
        // 检查该设备是否已删除，如果已删除则不加入过滤列表
        // 这样可以让已删除设备重新出现在可用列表中
        if (!isDeviceDeleted(connectedNameRaw)) {
          addedNames.add(this.normalizeDeviceKey(connectedNameRaw))
        } else {
          console.log('[BLE][SCAN] filterOutMyDevices: 跳过已删除设备的过滤:', connectedNameRaw)
        }
      }

      const filtered = (list || []).filter((dev) => {
        const idKey = this.normalizeDeviceKey(dev?.deviceId || dev?.id || '')
        const nameKey = this.normalizeDeviceKey(dev?.name || dev?.deviceName || dev?.localName || '')

        if (idKey && addedIds.has(idKey)) {
          console.log('[BLE][SCAN] filterOutMyDevices: 过滤设备(ID已添加):', dev?.deviceId || dev?.id)
          return false
        }
        if (nameKey && addedNames.has(nameKey)) {
          console.log('[BLE][SCAN] filterOutMyDevices: 过滤设备(名称已添加):', dev?.name || dev?.deviceName)
          return false
        }
        return true
      })

      console.log('[BLE][SCAN] filterOutMyDevices: 输入', list?.length, '个, 输出', filtered.length, '个')
      return filtered
    },
    // 从当前可用设备列表中移除指定设备
    removeDeviceFromAvailable(id) {
      if (!id) return
      const targetId = String(id)
      this.devices = (this.devices || []).filter((d) => {
        const did = String(d.deviceId || d.id || '')
        return did && did !== targetId
      })
    },
    normalizeDeviceKey(name) {
      return String(name || '').trim().toLowerCase()
    },
    getBleDeviceId(device) {
      return String(device?.deviceId || device?.id || '').trim()
    },
    getBleDeviceName(device) {
      return String(device?.name || device?.deviceName || device?.localName || '').trim()
    },
    clearResolveByNameTimer() {
      if (this.resolveByNameTimer) {
        clearTimeout(this.resolveByNameTimer)
        this.resolveByNameTimer = null
      }
    },
    patchMyDeviceIdFromScan(device) {
      const deviceId = this.getBleDeviceId(device)
      const deviceName = this.getBleDeviceName(device)
      if (!deviceId || !deviceName) return false
      const targetKey = this.normalizeDeviceKey(deviceName)
      if (!targetKey) return false
      const idx = (this.myDevices || []).findIndex((d) => {
        return this.normalizeDeviceKey(d?.name || d?.deviceName || '') === targetKey
      })
      if (idx < 0) return false
      const existing = this.myDevices[idx] || {}
      const existingId = String(existing?.deviceId || '').trim()
      const existingKey = this.normalizeDeviceKey(existingId)
      const nameKey = this.normalizeDeviceKey(existing?.name || deviceName)
      const shouldPatch = !existingId || (existingKey && nameKey && existingKey === nameKey)
      if (!shouldPatch) return false
      const hasConflict = (this.myDevices || []).some((d, i) => {
        return i !== idx && String(d?.deviceId || '') === deviceId
      })
      if (hasConflict) return false
      const updated = { ...existing, deviceId, id: existing.name || deviceName }
      this.$set(this.myDevices, idx, updated)
      this.persistMyDevices()
      this.devices = this.filterOutMyDevices(this.devices)
      return true
    },
    async handleBleDeviceResolved(device) {
      const deviceId = this.getBleDeviceId(device)
      const deviceName = this.getBleDeviceName(device)
      if (!deviceId || !deviceName) return false
      console.log('[BLE][RESOLVE] handleBleDeviceResolved ->', { deviceId, deviceName })
      try {
        // deviceId 不再持久化缓存
      } catch (_) {}
      this.patchMyDeviceIdFromScan({ deviceId, name: deviceName })
      const target = this.resolveByNameTarget
      console.log('[BLE][RESOLVE] resolveByNameTarget 检查:', target ? { targetKey: target.key, targetName: target.name } : '不存在')
      if (!target) return false
      const deviceKey = this.normalizeDeviceKey(deviceName)
      console.log('[BLE][RESOLVE] 设备名称匹配:', { deviceKey, targetKey: target.key, match: deviceKey === target.key })
      if (target.key !== deviceKey) return false

      // 标记已找到设备
      target.deviceFound = true
      // 标记即将尝试连接
      target.connectAttempted = true
      console.log('[BLE][RESOLVE] 找到设备，准备连接')

      // 【修复】不要在这里清除 reconnectLoadingKey，让连接阶段来清除
      // 否则连接失败时无法正确清除 loading 状态

      this.resolveByNameTarget = null
      this.clearResolveByNameTimer()
      if (target.startedScan && !bleState.scan.showAvailable) {
        this.stopAvailableScan('resolve_by_name_found')
      }
      // 恢复自动连接模式（连接成功会有60秒抑制期，连接失败会立即重试）
      try { setManualScanMode(false) } catch (_) {}

      // 隐藏搜索阶段的 loading，让连接阶段的 loading 能够显示
      // 人工操作：显示 "正在连接蓝牙中..."
      // 自动操作：不显示 loading（状态机会静默处理）
      if (target.connectOnFound) {
        bleState.flags.autoConnectLock = true
        // 隐藏搜索 loading，准备显示连接 loading
        this.hideBleLoading()
        // 使用 target.isAutoConnect 决定是否标识为自动连接
        const isAuto = target.isAutoConnect === true
        // 传递 reconnectKey 以便在连接失败时清除正确的 loading 状态
        void this.connectUsingSavedProfile({ deviceId, name: deviceName }, isAuto, target.reconnectKey)
      } else {
        // 不需要自动连接，隐藏搜索loading
        this.hideBleLoading()
      }
      return true
    },
    async startResolveDeviceByName(target, options = {}) {
      const name = typeof target === 'string' ? target : (target?.name || target?.deviceName || '')
      const trimmed = String(name || '').trim()
      const forceScan = options.forceScan === true
      if (!trimmed) {
        uni.showToast({ title: '设备信息异常', icon: 'none' })
        return false
      }
      const key = this.normalizeDeviceKey(trimmed)
      const reconnectKey = options.reconnectKey || key // 使用传入的 reconnectKey，默认为 normalize 后的 name
      const isAutoConnect = options.isAutoConnect === true
      const isReconnect = options.isReconnect === true

      // 【P0 修复】立即设置 resolveByNameTarget，确保设备发现时能匹配
      // 必须在任何可能提前返回的代码之前设置
      this.resolveByNameTarget = {
        name: trimmed,
        key,
        reconnectKey,
        connectOnFound: options.connectOnFound !== false,
        startedScan: false,
        deviceFound: false,  // 跟踪是否找到设备
        connectAttempted: false,  // 跟踪是否尝试了连接
        connectFailed: false,  // 跟踪连接是否失败
        isAutoConnect,  // 标记是否为自动连接，用于区分是否显示提示
        isReconnect  // 标记是否为重连操作，用于显示不同的提示信息
      }
      console.log('[BLE][RESOLVE] ✅ resolveByNameTarget 已设置', {
        name: trimmed,
        key,
        forceScan,
        isAutoConnect,
        isReconnect
      })

      // 确保状态机处于正确状态（避免之前的状态残留导致 loading 不显示）
      try {
        const currentState = bluetoothCurd?.bleStateMachine
          ? bluetoothCurd.bleStateMachine.getCurrentState()
          : null
        console.log('[BLE][RESOLVE] 当前状态机状态:', currentState)
        // 如果状态是 CONNECTED 或 CONNECTING，先转换到 IDLE
        if (currentState === 'connected' || currentState === 'connecting') {
          console.log('[BLE][RESOLVE] 状态机状态异常(' + currentState + ')，重置到 IDLE')
          try {
            bluetoothCurd.bleStateMachine.transitionTo('idle', 'user_disconnect_request')
          } catch (e) {
            console.log('[BLE][RESOLVE] 状态转换失败', e)
          }
        }
      } catch (e) {
        console.log('[BLE][RESOLVE] 状态机检查失败，继续执行', e)
      }

      if (this.resolveByNameTarget && this.resolveByNameTarget.key === key) {
        console.log('[BLE][RESOLVE] resolveByNameTarget 已存在，重新设置')
        // 已在函数开头设置，这里只需清除定时器
        this.clearResolveByNameTimer()
      }

      // 跳过 myDevices 检查的标志（用于避免循环调用 handleReconnect）
      const skipMyDevicesCheck = options.skipMyDevicesCheck === true
      if (!forceScan && !skipMyDevicesCheck) {
        const existing = (this.myDevices || []).find((d) => {
          return this.normalizeDeviceKey(d?.name || d?.deviceName || '') === key
        })
        if (existing) {
          const resolvedId = existing.deviceId || getBleDeviceAddrByName(existing.name || trimmed)
          if (resolvedId) {
            // 传递 isAutoConnect 参数
            void this.handleReconnect({ deviceId: resolvedId, name: existing.name || trimmed }, { isAutoConnect })
            // 【P0 修复】提前返回时清除 resolveByNameTarget
            this.resolveByNameTarget = null
            this.clearResolveByNameTimer()
            return true
          }
        }
      }
      if (!forceScan) {
        const cached = (this.devices || []).find((d) => {
          const devName = this.normalizeDeviceKey(d?.name || d?.deviceName || d?.localName || '')
          return devName === key && (d?.deviceId || d?.id)
        })
        if (cached) {
          const resolvedId = cached.deviceId || cached.id
          const resolvedName = cached.name || cached.deviceName || cached.localName || trimmed
          this.handleBleDeviceResolved({ deviceId: resolvedId, name: resolvedName })
          // 【P0 修复】提前返回时清除 resolveByNameTarget
          this.resolveByNameTarget = null
          this.clearResolveByNameTimer()
          return true
        }
      }

      // 检查当前状态机状态，帮助调试 loading 不显示的问题
      try {
        const currentState = bluetoothCurd?.bleStateMachine
          ? bluetoothCurd.bleStateMachine.getCurrentState()
          : null
        console.log('[BLE][RESOLVE] startResolveDeviceByName 当前状态:', currentState, {
          isAutoConnect,
          isReconnect,
          willShowLoading: !isAutoConnect
        })
      } catch (e) {
        console.log('[BLE][RESOLVE] 获取状态机状态失败', e)
      }

      if (!isAutoConnect) {
        // 搜索阶段统一显示 "正在搜索设备中"
        const loadingTitle = '正在搜索设备中'
        console.log('[BLE][RESOLVE] 显示 loading:', loadingTitle)
        this.showBleLoading(loadingTitle)
      } else {
        console.log('[BLE][RESOLVE] 自动连接模式，跳过显示 loading')
      }
      this.clearResolveByNameTimer()
      const timeoutMs = Number(options.timeoutMs || 15000)
      this.resolveByNameTimer = setTimeout(() => {
        const current = this.resolveByNameTarget
        if (!current || current.key !== key) return

        // 【修复】检查设备是否已经连接成功，如果已连接则不显示错误提示
        const isConnected = bleState.connection.isConnected
        const connectedName = String(bleState.connection.connectedDeviceName || bluetoothCurd?.blueConfig?.deviceName || '').trim()
        const targetName = String(current.name || '').trim()
        const alreadyConnected = isConnected && targetName && connectedName && this.normalizeDeviceKey(targetName) === this.normalizeDeviceKey(connectedName)

        if (alreadyConnected) {
          console.log('[BLE][RESOLVE] 超时检查：设备已连接成功，忽略超时')
          this.resolveByNameTarget = null
          this.clearResolveByNameTimer()
          return
        }

        this.resolveByNameTarget = null
        this.clearResolveByNameTimer()

        // 根据扫描和连接状态，给出明确的错误提示
        // - 人工操作：显示所有提示（包括未找到设备）
        // - 自动重连/自动连接：只显示连接异常提示
        if (!current.isAutoConnect) {
          // 人工操作：显示所有提示
          if (!current.deviceFound) {
            // 扫描超时未找到设备
            if (current.isReconnect) {
              // 重连场景：设备不存在或不在附近
              console.log('[BLE][RESOLVE] 扫描超时，重连设备不存在')
              uni.showToast({
                title: '未找到设备，请确保设备已开机并在附近',
                icon: 'none',
                duration: 3000
              })
            } else {
              // 普通连接场景：提示设备可能未开机
              console.log('[BLE][RESOLVE] 扫描超时，未找到设备')
              uni.showToast({ title: '未找到设备，请确保设备已开机并在附近', icon: 'none' })
            }
          } else if (!current.connectAttempted) {
            // 找到设备但未尝试连接（异常情况）
            console.log('[BLE][RESOLVE] 找到设备但未尝试连接')
            uni.showToast({ title: '连接异常，请重试', icon: 'none' })
          } else if (current.connectFailed) {
            // 尝试连接但失败
            console.log('[BLE][RESOLVE] 连接失败')
            uni.showToast({ title: '连接失败，请重试', icon: 'none' })
          } else {
            // 连接超时
            console.log('[BLE][RESOLVE] 连接超时')
            uni.showToast({ title: '连接超时，请重试', icon: 'none' })
          }
        } else {
          // 自动重连/自动连接：只显示连接异常提示
          if (current.connectFailed) {
            console.log('[BLE][AUTO_CONNECT] 连接失败')
            uni.showToast({ title: '连接失败，请重试', icon: 'none' })
          } else if (!current.connectAttempted && current.deviceFound) {
            console.log('[BLE][AUTO_CONNECT] 找到设备但未尝试连接')
            uni.showToast({ title: '连接异常，请重试', icon: 'none' })
          } else if (current.deviceFound && !current.connectFailed) {
            console.log('[BLE][AUTO_CONNECT] 连接超时')
            uni.showToast({ title: '连接超时，请重试', icon: 'none' })
          } else {
            // 未找到设备：静默处理
            console.log('[BLE][AUTO_CONNECT] 扫描超时，未找到设备（静默）')
          }
        }

        this.hideBleLoading(true)  // 强制隐藏loading
        this.clearReconnectLoading(current.reconnectKey || key)
        if (current.startedScan && !bleState.scan.showAvailable) {
          this.stopAvailableScan('resolve_by_name_timeout')
        }
        // 恢复自动连接
        try { setManualScanMode(false) } catch (_) {}
      }, timeoutMs)

      const isSearching = Boolean(bluetoothCurd?.blueConfig?.isSearch)
      this.resolveByNameTarget.startedScan = forceScan || !isSearching

      console.log('[BLE][RESOLVE] 扫描状态:', { isSearching, forceScan, willStartScan: forceScan || !isSearching })

      // 【架构修复】不再停止自动连接，让自动连接与手动扫描共存
      // 自动连接会在扫描到"我的设备"时自动连接，与手动操作不冲突
      // try { setManualScanMode(true) } catch (_) {}

      if (forceScan || !isSearching) {
        try {
          // 直接调用 ensureAdapterReady 启动扫描，避免通过 ensureBleDiscovery 触发自动连接
          // ensureBleDiscovery 会启动自动连接定时器，可能干扰手动操作
          await ensureAdapterReady({ forceRestart: forceScan })
          console.log('[BLE][RESOLVE] ensureAdapterReady 完成，扫描已启动')
        } catch (e) {
          console.log('[BLE][RESOLVE] ensureAdapterReady failed', e)
        }
        // 延迟获取设备列表，确保扫描已经启动
        // ensureAdapterReady 中有 300ms 延迟启动扫描，这里再延迟 500ms 确保扫描完成
        setTimeout(() => {
          try {
            console.log('[BLE][RESOLVE] 延迟获取设备列表')
            bluetoothCurd.getBlueDevices()
          } catch (_) {}
        }, 800)
      } else {
        // 已经在扫描中，直接获取设备列表
        try {
          bluetoothCurd.getBlueDevices()
        } catch (_) {}
      }
      // 注释掉"正在搜索同名设备"提示，避免与"正在连接蓝牙中"冲突
      // uni.showToast({ title: '正在搜索同名设备', icon: 'none' })
      return true
    },
    getActiveDeviceSelection() {
      try {
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
        if (active && (active.deviceId || active.deviceName)) {
          const deviceName = String(active.deviceName || '').trim()
          // 检查设备是否在"我的设备"列表中，已删除的设备不应该被自动选择
          const isMyDevice = (this.myDevices || []).some((d) => {
            const nameKey = this.normalizeDeviceKey(d?.name || d?.deviceName || '')
            const targetKey = this.normalizeDeviceKey(deviceName)
            return nameKey && nameKey === targetKey
          })
          if (!isMyDevice) {
            console.log('[BLE][AUTO] 设备不在我的设备中，清除 ACTIVE_DEVICE_FOR_TODAY:', deviceName)
            try { uni.removeStorageSync('ACTIVE_DEVICE_FOR_TODAY') } catch (_) {}
            return null
          }
          if (deviceName && !active.deviceId) {
            const mapped = getBleDeviceAddrByName(deviceName)
            if (mapped) {
              const next = { ...active, deviceId: mapped }
              try { uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', next) } catch (_) {}
              return next
            }
          }
          return active
        }
      } catch (_) {}
      return null
    },
    isDeviceOwned(device) {
      if (!device) return null
      const id = device.deviceId || device.id || ''
      const name = device.name || device.deviceName || device.localName || ''
      const result = this.findMyDeviceById(id) || this.findMyDeviceByName(name) || null
      if (result) {
        console.log('[BLE][SCAN] isDeviceOwned: 设备已在"我的设备"中', name, id)
      } else {
        console.log('[BLE][SCAN] isDeviceOwned: 设备不在"我的设备"中', name, id)
      }
      return result
    },
    parseBindStatus(resp) {
      const payload = (resp && (resp.data || resp.result)) || {}
      const boolCandidates = [payload.canBind, payload.can_bind, payload.can, payload.available, payload.result]
      for (const candidate of boolCandidates) {
        if (typeof candidate === 'boolean') {
          return candidate ? 'available' : 'blocked'
        }
        if (typeof candidate === 'number') {
          return candidate === 1 ? 'available' : 'blocked'
        }
        if (typeof candidate === 'string') {
          const lower = candidate.toLowerCase()
          if (['1', 'true', 'yes', 'available', 'ok'].includes(lower)) {
            return 'available'
          }
          if (['0', 'false', 'no', 'bound', 'binded', 'occupied'].includes(lower)) {
            return 'blocked'
          }
        }
      }
      const statusRaw = payload.status ?? payload.bindStatus
      if (typeof statusRaw === 'number') {
        return statusRaw === 0 ? 'available' : 'blocked'
      }
      if (typeof statusRaw === 'string') {
        const lower = statusRaw.toLowerCase()
        if (lower.includes('other') || lower.includes('bound') || lower.includes('occupied')) {
          return 'blocked'
        }
        if (lower.includes('free') || lower.includes('available')) {
          return 'available'
        }
      }
      const msg = String(resp?.msg || '').toLowerCase()
      if (msg.includes('已绑定') || msg.includes('绑定')) {
        return 'blocked'
      }
      return resp?.code === 0 ? 'available' : 'unknown'
    },
    async ensureRemoteBindStatus(deviceName) {
      const key = this.normalizeDeviceKey(deviceName)
      if (!key) {
        return 'unknown'
      }
      const now = Date.now()
      const allowUntil = Number(this.recentlyUnbound?.[key] || 0)
      if (allowUntil) {
        if (now < allowUntil) {
          return 'available'
        }
        delete this.recentlyUnbound[key]
      }
      if (this.bindingStatusCache[key]) {
        return this.bindingStatusCache[key]
      }
      if (!store.state['ithingsToken']) {
        this.bindingStatusCache[key] = 'unknown'
        return 'unknown'
      }
      if (!this.bindingStatusPending[key]) {
        const versionAtStart = this.bindingStatusVersion || 0
        const pendingPromise = (async () => {
          try {
            const resp = await checkDeviceBind({
              device: { productID: PRODUCT_ID, deviceName },
              hideLoading: true,
              hideToast: true
            })
            const status = this.parseBindStatus(resp)
            if (versionAtStart !== this.bindingStatusVersion) {
              return 'unknown'
            }
            this.bindingStatusCache[key] = status
            return status
          } catch (error) {
            const message = String(error?.msg || error?.message || '')
            const blocked = /已绑定|绑定/.test(message)
            const status = blocked ? 'blocked' : 'unknown'
            if (versionAtStart !== this.bindingStatusVersion) {
              return 'unknown'
            }
            this.bindingStatusCache[key] = status
            return status
          } finally {
            if (this.bindingStatusPending[key] === pendingPromise) {
              delete this.bindingStatusPending[key]
            }
          }
        })()
        this.bindingStatusPending[key] = pendingPromise
      }
      return this.bindingStatusPending[key]
    },
    async processScannedDevice(device) {
      try {
        const deviceName = device.name || device.deviceName || ''
        console.log('[BLE][SCAN] processScannedDevice:', deviceName, 'deviceId:', device.deviceId)

        if (this.isDeviceOwned(device)) {
          console.log('[BLE][SCAN] 设备已在"我的设备"中，跳过绑定检查')
          this.devices = this.mergeDevices([device])
          this.maybeAutoConnectFromAvailable()
          return
        }

        // 【第一性原理】只要不在"我的设备"中，就应该显示在可用列表
        // 不需要检查云端绑定状态，让用户决定是否绑定
        console.log('[BLE][SCAN] 设备不在"我的设备"中，添加到可用列表:', deviceName)
        this.devices = this.mergeDevices([device])
        this.maybeAutoConnectFromAvailable()
      } catch (error) {
        console.log('[BLE][SCAN] processScannedDevice error', error)
        this.devices = this.mergeDevices([device])
      }
    },
    // 简化自动连接逻辑：只要扫描到的设备在”我的设备”中，就直接自动连接
    maybeAutoConnectFromAvailable() {
      try {
        if (bleState.flags.autoConnectLock) return
        if (bleState.connection.isConnected || bluetoothCurd?.blueConfig?.isConnect) return

        // 获取当前扫描到的设备（按设备名称索引）
        const discoveredByName = new Map()
        for (const d of (this.devices || [])) {
          const nameKey = this.normalizeDeviceKey(d?.name || d?.deviceName || d?.localName || '')
          if (nameKey) discoveredByName.set(nameKey, d)
        }

        if (!discoveredByName.size) return

        // 检查每个”我的设备”，如果被扫描到了就自动连接
        for (const my of (this.myDevices || [])) {
          if (!my.boundLocal) continue

          const name = my.name || my.deviceName || ''
          const nameKey = this.normalizeDeviceKey(name)

          // 按设备名称匹配
          if (nameKey && discoveredByName.has(nameKey)) {
            const hit = discoveredByName.get(nameKey)
            console.log('[BLE][AUTO] 扫描到已绑定的设备:', name, hit)
            bleState.flags.autoConnectLock = true
            this.autoConnectLastTryAt = Math.floor(Date.now() / 1000)
            void this.connectUsingSavedProfile(hit, true)
            return
          }
        }
      } catch (e) {
        console.log('[BLE][AUTO] maybeAutoConnectFromAvailable error', e)
      }
    },
    // 启动设备超时检查定时器
    startDeviceStaleTimer() {
      this.stopDeviceStaleTimer()
      this.deviceStaleTimer = setInterval(() => {
        this.removeStaleDevices()
      }, 2000) // 每2秒检查一次
    },
    // 停止设备超时检查定时器
    stopDeviceStaleTimer() {
      if (this.deviceStaleTimer) {
        clearInterval(this.deviceStaleTimer)
        this.deviceStaleTimer = null
      }
    },
    // 移除超过10秒未被搜索到的设备
    removeStaleDevices() {
      const now = Date.now()
      const timeout = this.deviceStaleTimeoutMs || 10000
      const before = this.devices.length
      this.devices = (this.devices || []).filter((d) => {
        const lastSeen = d.lastSeenAt || 0
        // 如果没有 lastSeenAt（旧数据），保留设备
        if (!lastSeen) return true
        // 检查是否超时
        const elapsed = now - lastSeen
        if (elapsed > timeout) {
          console.log('[BLE][SCAN] 移除超时设备:', d.name || d.deviceId, '已超过', Math.round(elapsed / 1000), '秒未被搜索到')
          return false
        }
        return true
      })
      const after = this.devices.length
      if (before !== after) {
        console.log('[BLE][SCAN] 超时设备清理完成，移除了', before - after, '个设备')
      }
    },
    // 设备去重方法
    deduplicateDevices(devices) {
      const seen = new Set()
      return devices.filter((device) => {
        const id = device.deviceId || device.id
        if (!id || seen.has(id)) {
          return false
        }
        seen.add(id)
        return true
      })
    },
    // 合并并去重设备列表，同时更新已存在设备的 lastSeenAt 时间戳
    mergeDevices(newDevices) {
      const now = Date.now()
      const normalized = this.normalizeDevices(newDevices)
      // 构建新设备的 key 映射，用于快速查找
      const newDeviceMap = {}
      normalized.forEach((d) => {
        const key = this.normalizeDeviceKey(d.deviceId || d.name)
        if (key) {
          newDeviceMap[key] = d
        }
      })
      // 更新已存在设备的 lastSeenAt，或保留原有时间戳
      const updatedExisting = (this.devices || []).map((d) => {
        const key = this.normalizeDeviceKey(d.deviceId || d.name)
        if (key && newDeviceMap[key]) {
          // 设备再次被搜索到，更新时间戳
          return { ...d, lastSeenAt: now }
        }
        // 保留原有时间戳
        return d
      })
      // 添加新发现的设备（不在现有列表中的）
      const existingKeys = new Set()
      updatedExisting.forEach((d) => {
        const key = this.normalizeDeviceKey(d.deviceId || d.name)
        if (key) existingKeys.add(key)
      })
      const newOnly = normalized.filter((d) => {
        const key = this.normalizeDeviceKey(d.deviceId || d.name)
        return key && !existingKeys.has(key)
      })
      console.log('[BLE][SCAN] mergeDevices: 输入', normalized.length, '个, 已存在', updatedExisting.length, '个, 新发现', newOnly.length, '个')
      newOnly.forEach((d) => {
        console.log('[BLE][SCAN] mergeDevices: 新设备', d.name, d.deviceId)
      })
      const merged = [...updatedExisting, ...newOnly]
      const unique = this.deduplicateDevices(merged)
      console.log('[BLE][SCAN] mergeDevices: 去重后', unique.length, '个')
      return this.filterOutMyDevices(unique)
    },
    handleDisconnect() {
      const syncId = bleState.connection.deviceIdForSync
      bleState.connection.helloAcknowledged = false
      this.stopRssiPolling()
      // 通知 App.vue 用户主动断开了连接，防止后台自动重连
      try { uni.$emit('user_manual_disconnect') } catch (_) {}
      if (syncId) {
        // 清理一次性临时监听器，避免叠加
        if (bleState.events.tempHandler) {
          try { uni.$off('blue', bleState.events.tempHandler) } catch (_) {}
          bleState.events.clearTempHandler()
        }
        bleState.flags.manualDisconnecting = true
        this.sendByebyeCommand()
        try { bluetoothCurd.closeBLEConnection(syncId) } catch (error) {
          console.log('[BLE][DISCONNECT] closeBLEConnection error', error)
        }
        // 立即更新页面状态（全局 handleBlueEvent 会做兜底复位）
        bleState.connection.isConnected = false
        bleState.connection.connectedDeviceName = ''
        bleState.connection.deviceIdForSync = ''
        try { this.clearInWorkTimers() } catch (e) {}
        this.sendEndAckWeJustReplied = false
        try { this.updateMyDeviceCheckedAt(syncId) } catch (e) {}
        if (syncId) {
          forceSyncAll(syncId).catch((err) => {
            console.log('[BLE][SYNC] forceSyncAll after disconnect failed', err)
          })
        }
        this.scanLockedUntilRefresh = false
        this.resumeAvailableScanIfNeeded('manual_disconnect')
        uni.showToast({ title: '已断开连接', icon: 'success' })
        setTimeout(() => {
          if (bleState.flags.manualDisconnecting) {
            bleState.flags.manualDisconnecting = false
          }
        }, 2500)
      } else {
        bleState.flags.manualDisconnecting = false
        bleState.connection.isConnected = false
        bleState.connection.connectedDeviceName = ''
        this.sendByebyeCommand()
        this.scanLockedUntilRefresh = false
        this.resumeAvailableScanIfNeeded('manual_disconnect')
        uni.showToast({ title: '已断开连接', icon: 'success' })
      }
    }
  }
}
</script>

<style>
.device-page-wrap {
  min-height: 100vh;
  background-color: #f7f9fd;
}
.device-page {
  padding: 32rpx;
  padding-bottom: 220rpx;
  background-color: #f7f9fd;
  box-sizing: border-box;
  height: auto;
}

.card {
  background-color: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 10rpx 26rpx rgba(18, 57, 112, 0.06);
  padding: 28rpx;
}

.card-title {
  font-size: 32rpx;
  color: #1a1f36;
  font-weight: 600;
}

.watch-box {
  width: 360rpx;
  height: 360rpx;
  border-radius: 24rpx;
  background-color: #eff2f6;
  margin: 28rpx auto;
  display: flex;
  align-items: center;
  justify-content: center;
}

.watch-time {
  font-size: 56rpx;
  color: #1a1f36;
  font-weight: 600;
}

.card-row {
  margin-top: 12rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.my-reconnect {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  padding: 0;
  border-radius: 0;
  background-color: transparent;
  position: relative;
  z-index: 5;
}

.reconnect-text {
  color: #ff5c41;
  font-size: 28rpx; /* 与删除设备保持一致 */
}
.reconnect-icon {
  width: 28rpx;
  height: 28rpx;
  opacity: 0.65;
}
.my-reconnect.loading {
  opacity: 0.7;
}
.my-reconnect.loading .reconnect-icon {
  opacity: 1;
  animation: reconnect-spin 1s linear infinite;
}
.my-reconnect.loading .reconnect-text {
  color: #9aa0a6;
}

@keyframes reconnect-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.disconnect {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 0;
  border-radius: 0;
  background-color: transparent;
}
.disconnect-text {
  color: #1f64ff;
}

.add-box {
  margin-top: 24rpx;
  padding: 40rpx;
  border: 2rpx dashed #d6deed;
  border-radius: 24rpx;
  background-color: #ffffff;
  position: relative;
  z-index: 10;
}
.add-text {
  color: #6b7280;
  font-size: 28rpx;
  text-align: center;
  display: block;
}

.log-box {
  margin-top: 16rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.log-text {
  color: #1f64ff;
  font-size: 28rpx;
}

.status-box {
  margin-top: 16rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.status-text {
  color: #0ea5e9;
  font-size: 28rpx;
}

/* 手动上报版本按钮样式 */
.report-box {
  margin-top: 16rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.report-text {
  color: #10b981; /* 绿色，区分日志按钮 */
  font-size: 28rpx;
}

/* 调试：获取云端版本号按钮样式 */
.cloud-ver-box {
  margin-top: 16rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.cloud-ver-text {
  color: #7c3aed; /* 紫色，区分其他按钮 */
  font-size: 28rpx;
}

/* 调试：显示云端 filePath 地址按钮样式 */
.cloud-file-box {
  margin-top: 12rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.cloud-file-text {
  color: #0ea5e9; /* 青色，区分其他按钮 */
  font-size: 28rpx;
}

/* 调试：手动下载固件按钮样式 */
.firmware-dl-box {
  margin-top: 12rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.firmware-dl-text {
  color: #f59e0b; /* 琥珀色，强调下载测试 */
  font-size: 28rpx;
}

.metrics-debug-box {
  margin-top: 12rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.metrics-debug-text {
  color: #10b981; /* 绿色强调指标 */
  font-size: 28rpx;
}

.keepalive-box {
  margin-top: 12rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.keepalive-text {
  color: #f59e0b; /* 橙色强调常驻通知 */
  font-size: 28rpx;
}

.reminder-box {
  margin-top: 12rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #ffffff;
  box-shadow: 0 6rpx 16rpx rgba(18, 57, 112, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
}
.reminder-text {
  color: #ef4444; /* 红色强调提醒通知 */
  font-size: 28rpx;
}

.available-card {
  margin-top: 24rpx;
  background-color: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 10rpx 26rpx rgba(18, 57, 112, 0.06);
  padding: 12rpx 0;
  position: relative;
  z-index: 1;
}
.available-header {
  padding: 24rpx 24rpx 8rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.available-title {
  font-size: 26rpx;
  color: #6b7280;
}
.refresh-link {
  font-size: 26rpx;
  color: #1f64ff;
}

.device-list {
  padding: 0 16rpx 16rpx;
}
.device-item {
  background-color: #f9fafb;
  border-radius: 16rpx;
  padding: 24rpx;
  margin: 12rpx 8rpx;
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.bt-icon {
  width: 40rpx;
  height: 40rpx;
}
.device-name {
  font-size: 30rpx;
  color: #1a1f36;
}
.empty-tip {
  padding: 24rpx;
  text-align: center;
  color: #9aa0b4;
}

/* ===== 新增样式：设备ID和版本展示 ===== */
.watch-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
}
.watch-id {
  font-size: 28rpx;
  color: #1a1f36;
}
.watch-ver {
  font-size: 26rpx;
  color: #9aa0b4;
}
.device-item-col {
  display: flex;
  flex-direction: column;
}
.device-id {
  margin-top: 4rpx;
  font-size: 24rpx;
  color: #6b7280;
}

/* ===== 我的小设备列表卡片 ===== */
.my-devices {
  margin-top: 24rpx;
}
.my-device-card {
  background-color: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 10rpx 26rpx rgba(18, 57, 112, 0.06);
  padding: 24rpx;
  margin-bottom: 16rpx;
}
.my-device-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.my-device-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
}
/* 连接状态指示灯 */
.connection-status-indicator {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background-color: #d1d5db;
  flex-shrink: 0;
}
.connection-status-indicator.connected {
  background-color: #22c55e;
  box-shadow: 0 0 8rpx 2rpx rgba(34, 197, 94, 0.4);
}
.my-device-title {
  font-size: 28rpx;
  color: #1a1f36;
}
.my-device-id {
  font-size: 24rpx;
  color: #6b7280;
}
.device-battery {
  display: flex;
  align-items: center;
  gap: 8rpx;
}
.device-offline {
  font-size: 24rpx;
  color: #9aa0b4;
}
.device-battery.low .battery-text {
  color: #ef4444;
}
.device-battery.empty .battery-text {
  color: #9aa0b4;
}
.battery-text {
  font-size: 24rpx;
  color: #1a1f36;
}
.battery-icon {
  position: relative;
  width: 40rpx;
  height: 20rpx;
  border: 2rpx solid #1a1f36;
  border-radius: 6rpx;
  box-sizing: border-box;
}
.device-battery.empty .battery-icon {
  border-color: #d1d5db;
}
.battery-fill {
  position: absolute;
  left: 2rpx;
  top: 2rpx;
  bottom: 2rpx;
  border-radius: 4rpx;
  background-color: #22c55e;
  width: 0;
}
.battery-fill.low {
  background-color: #ef4444;
}
.device-battery.empty .battery-fill {
  background-color: transparent;
}
.battery-cap {
  position: absolute;
  right: -6rpx;
  top: 50%;
  width: 4rpx;
  height: 10rpx;
  background-color: #1a1f36;
  border-radius: 2rpx;
  transform: translateY(-50%);
}
.device-battery.empty .battery-cap {
  background-color: #d1d5db;
}
.my-device-body {
  margin-top: 16rpx;
  display: flex;
  justify-content: center;
}
.my-watch-wrap {
  width: 520rpx;
  height: 360rpx;
  border-radius: 24rpx;
  background-color: #eff2f6;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}
.watch-battery {
  position: absolute;
  top: 16rpx;
  right: 16rpx;
}
.watch-offline {
  position: absolute;
  top: 16rpx;
  right: 16rpx;
}
.my-watch-img {
  /* width: 420rpx; */
  height: 390rpx;
  margin-top: -20rpx;
  /* border-radius: 12rpx; */
}
.my-watch-box {
  width: 320rpx;
  height: 200rpx;
  border-radius: 16rpx;
  background-color: #eff2f6;
  display: flex;
  align-items: center;
  justify-content: center;
}
.my-watch-ver {
  position: absolute;
  right: 24rpx;
  bottom: 16rpx;
  font-size: 26rpx;
  color: #6f7d92;
  background: rgba(255, 255, 255, 0.85);
  padding: 6rpx 12rpx;
  border-radius: 12rpx;
}
.my-device-actions {
  margin-top: 16rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.delete-link {
  color: #ef4444;
  font-size: 28rpx; /* 与重新连接字体大小一致 */
}

/* ===== 信息录入弹窗 ===== */
.form-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.36);
  z-index: 1200;
}
.form-modal {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 80%;
  background-color: #ffffff;
  border-radius: 16rpx;
  box-shadow: 0 12rpx 28rpx rgba(18, 57, 112, 0.12);
  padding: 24rpx;
  z-index: 1300;
}
.form-title {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 600;
}
.form-row {
  margin-top: 16rpx;
  display: flex;
  align-items: center;
}
.form-label {
  width: 160rpx;
  font-size: 26rpx;
  color: #6b7280;
}
.form-input {
  flex: 1;
  background-color: #f9fafb;
  border-radius: 12rpx;
  padding: 12rpx 16rpx;
  font-size: 26rpx;
  color: #1a1f36;
}
.picker-input {
  padding: 16rpx 12rpx;
}
.form-actions {
  margin-top: 24rpx;
  display: flex;
  justify-content: flex-end;
  gap: 24rpx;
}
.btn {
  padding: 12rpx 20rpx;
  border-radius: 12rpx;
  font-size: 26rpx;
}
.btn.cancel {
  color: #6b7280;
  background-color: #eef2ff;
}
.btn.ok {
  color: #ffffff;
  background-color: #1f64ff;
}

/* ===== 删除弹窗 ===== */
.del-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.36);
  z-index: 1200;
}
.del-modal {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 70%;
  background-color: #ffffff;
  border-radius: 16rpx;
  box-shadow: 0 12rpx 28rpx rgba(18, 57, 112, 0.12);
  padding: 24rpx;
  z-index: 1300;
}
.del-title {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 600;
}
.del-content {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: #6b7280;
}
.del-actions {
  margin-top: 24rpx;
  display: flex;
  justify-content: flex-end;
  gap: 24rpx;
}

/* ===== 蓝牙日志弹窗 ===== */
.ble-log-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.55);
  z-index: 1200;
}
.ble-log-modal {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 86%;
  max-height: 70%;
  background-color: #ffffff;
  border-radius: 20rpx;
  box-shadow: 0 16rpx 36rpx rgba(18, 57, 112, 0.18);
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  z-index: 1300;
}
.ble-log-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16rpx;
}
.ble-log-title {
  font-size: 30rpx;
  color: #1a1f36;
  font-weight: 600;
}
.ble-log-close {
  font-size: 26rpx;
  color: #1f64ff;
}
.ble-log-body {
  flex: 1;
  max-height: 520rpx;
}
.ble-log-line {
  font-size: 26rpx;
  color: #4b5563;
  padding: 12rpx 0;
  border-bottom: 1rpx solid #f1f5f9;
  word-break: break-all;
}
.ble-log-line:last-child {
  border-bottom: none;
}

/* ===== OTA 进度条（底部可折叠） ===== */
.ota-bar {
  position: fixed;
  left: 24rpx;
  right: 24rpx;
  bottom: 24rpx;
  background-color: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 16rpx 36rpx rgba(18, 57, 112, 0.18);
  padding: 20rpx 24rpx;
  z-index: 99;
}
.ota-bar.collapsed {
  padding-bottom: 16rpx;
}
.ota-bar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}
.ota-bar-title-wrap {
  display: flex;
  flex-direction: column;
  max-width: 65%;
}
.ota-bar-title {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 600;
}
.ota-bar-sub {
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #6b7280;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.ota-bar-actions {
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.ota-bar-percent {
  font-size: 28rpx;
  color: #1f64ff;
  font-weight: 600;
}
.ota-bar-toggle {
  font-size: 24rpx;
  color: #1f64ff;
}
.ota-bar-body {
  margin-top: 16rpx;
}
.ota-progress-track {
  height: 16rpx;
  border-radius: 999rpx;
  background-color: #eff2f6;
  overflow: hidden;
}
.ota-progress-fill {
  height: 100%;
  width: 0;
  background: linear-gradient(90deg, #1f64ff 0%, #3f88ff 100%);
  transition: width 0.2s ease;
}
.ota-bar.completed .ota-progress-fill {
  background: linear-gradient(90deg, #16a34a 0%, #22c55e 100%);
}
.ota-bar.failed .ota-progress-fill {
  background: linear-gradient(90deg, #ef4444 0%, #f97316 100%);
}
.ota-progress-meta {
  margin-top: 12rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
}
.ota-progress-step {
  font-size: 24rpx;
  color: #6b7280;
}
.ota-progress-pack {
  font-size: 24rpx;
  color: #6b7280;
}
.ota-progress-status {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #6b7280;
}
.ota-bar.completed .ota-progress-status {
  color: #16a34a;
}
.ota-bar.failed .ota-progress-status {
  color: #ef4444;
}
</style>
