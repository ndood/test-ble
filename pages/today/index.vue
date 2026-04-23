<template>
  <scroll-view class="today-page" scroll-y>
    <view class="today-header">
      <view class="header-left">
        <text class="today-title">今日</text>
        <view class="name-switch" @tap="toggleNameDropdown">
          <text class="active-name">{{ activeProfileName || '选择姓名' }}</text>
          <view class="caret"></view>
          <!-- 内嵌下拉：锚定在姓名区域下方，更贴近截图效果 -->
          <view class="name-dropdown" v-if="showNameDropdown">
            <view
              class="name-option"
              v-for="(opt, idx) in nameOptions"
              :key="opt.deviceId || ('name_'+idx)"
              @tap.stop="selectName(opt, idx)"
            >
              <text class="option-name">{{ opt.profileName || opt.deviceName || '未命名' }}</text>
              <text class="option-device">（我的设备{{ idx + 1 }}）</text>
            </view>
            <!-- 没有设备时的提示 -->
            <view v-if="nameOptions.length === 0" class="name-option" style="color: #999;">
              <text>暂无设备</text>
            </view>
          </view>
        </view>
      </view>
      <view class="checkin-btn" :class="{ checked: checkedToday }" @tap="handleCheckin">{{ checkedToday ? '已打卡' : '打卡' }}</view>
    </view>

    <!-- 遮罩：点击空白处关闭下拉 -->
    <view class="dropdown-mask" v-if="showNameDropdown" @tap="toggleNameDropdown"></view>

    <view class="step-ring">
      <image
        class="ring-graphic"
        src="/static/ui/home/ring-activity.png"
        mode="widthFix"
      ></image>
      <view class="ring-center">
        <text class="steps">{{ stepCount }}</text>
        <text class="goal">/{{ stepGoal }}步</text>
      </view>
      <!-- Overlay icons positioned around the ring -->
      <view class="ring-overlay" aria-hidden="true">
        <view class="ring-icons-frame">
          <image class="ring-icon ring-icon-steps" src="/static/ui/home/icon-steps.png" mode="aspectFit"></image>
          <image class="ring-icon ring-icon-sleep" src="/static/ui/home/card-sleep-icon.png" mode="aspectFit"></image>
          <image class="ring-icon ring-icon-heart" src="/static/ui/home/card-heart-green.png" mode="aspectFit"></image>
          <image class="ring-icon ring-icon-sun" src="/static/ui/home/icon-sun.svg" mode="aspectFit"></image>
        </view>
      </view>
    </view>

    <view class="music-card">
      <view class="music-left">
        <image
          class="music-icon"
          src="/static/ui/home/card-music.png"
          mode="aspectFit"
        ></image>
        <text class="music-text">更多助眠音乐</text>
      </view>
      <text class="music-arrow">›</text>
    </view>

    <view class="section">
      <view class="section-header">
        <text class="section-title">今日数据</text>
      </view>
      <view class="metrics-grid">
        <view
          class="metric-card"
          v-for="metric in metrics"
          :key="metric.title"
          @tap="handleMetricTap(metric)"
        >
          <view class="top-box">
            <image
              class="simple-icon"
              :src="metric.icon"
              mode="aspectFit"
            ></image>
            <text class="simple-label"
              >{{ metric.title }}： {{ formatMetric(metric) }}</text
            >
          </view>
          <view class="bottom-box">
            <image
              class="simple-icon"
              :src="metric.img"
              mode="aspectFit"
            ></image>
          </view>
        </view>
      </view>
    </view>

    <view class="section" v-if="false">
      <view class="section-header">
        <text class="section-title">今日安排</text>
        <view class="section-action">
          <image
            src="/static/ui/common/icon-calendar.png"
            class="section-icon"
            mode="aspectFit"
          ></image>
          <text class="section-link">同步日历</text>
        </view>
      </view>
      <scroll-view scroll-x class="plan-scroll" show-scrollbar="false">
        <view class="plan-list">
          <view class="plan-card" v-for="plan in plans" :key="plan.title">
            <image class="plan-icon" :src="plan.icon" mode="aspectFit"></image>
            <text class="plan-tag">{{ plan.tag }}</text>
            <text class="plan-title">{{ plan.title }}</text>
            <text class="plan-time">{{ plan.time }}</text>
            <text class="plan-desc">{{ plan.description }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <view class="section" v-if="false">
      <view class="section-header">
        <text class="section-title">智能服务</text>
        <text class="section-link">全部服务</text>
      </view>
      <view class="service-grid">
        <view
          class="service-card"
          v-for="service in services"
          :key="service.title"
        >
          <image
            class="service-icon"
            :src="service.icon"
            mode="aspectFit"
          ></image>
          <view class="service-text">
            <text class="service-title">{{ service.title }}</text>
            <text class="service-desc">{{ service.description }}</text>
          </view>
          <image
            class="service-arrow"
            src="/static/ui/common/icon-symbol.png"
            mode="aspectFit"
          ></image>
        </view>
      </view>
    </view>
  </scroll-view>
</template>

<script>
import { fetchDailySummary, getMetrics, getSleepDayRange, sumSleepMinutesByDay, isDeviceDeleted, flushPendingUploads } from '../../services/bleData'
import { propertySend, getDeviceSchemaDetail, devicePropertyLog, devicePropertyLogMultiIndex, getDevice } from '@/apis/module/device'
// #ifdef APP-PLUS
import { sqliteGetCount } from '@/services/bleSqlite'
// #endif
import bluetoothCurd from '@/utils/bluetoothCurd'
import { ensureProjectId } from '@/services/session.ts'
import store from '@/store'
import { triggerAutoConnectIfNeeded } from '@/utils/bleAutoConnect.ts'
import { safeUniOn } from '@/utils/safeUni.ts'
import { getBleDeviceAddrByName } from '@/utils/bleDeviceMap.ts'

export default {
  data() {
    return {
      stepCount: 0,
      stepGoal: 10000,
      checkedToday: false,  // 初始为 false
      // 记录上次加载打卡状态时使用的 key，用于检测设备切换
      lastCheckinStorageKey: '',
      // 姓名展示与切换
      activeProfileName: '',
      showNameDropdown: false,
      myDevices: [],
      nameOptions: [],
      checkinSending: false,
      streakDays: 0,
      totalDays: 0,
      metricsDate: '',
      dayChangeTimer: null,
      loadingMetrics: false,
      // 设备切换标志位，防止竞态条件
      switchingDevice: false,
      // 调试信息
      currentDeviceInfo: {
        deviceName: '',
        productID: '',
        dataSource: ''
      },
      metrics: [
        {
          title: '运动',
          value: 0,
          unit: '步',
          icon: '/static/ui/home/icon-steps.png',
          img: '/static/ui/home/card-exercise.png',
          target: '/pages/charts/exercise/index'
        },
        {
          title: '睡眠',
          value: 0,
          unit: '分钟',
          icon: '/static/ui/home/card-sleep-icon.png',
          img: '/static/ui/home/card-sleep.png',
          target: '/pages/charts/sleep/index'
        },
        {
          title: '光照',
          value: 0,
          unit: 'lux',
          icon: '/static/ui/home/icon-sun.svg',
          img: '/static/ui/home/card-light.png',
          target: '/pages/charts/light/index'
        },
        {
          title: '心率',
          value: 0,
          unit: 'Bpm',
          icon: '/static/ui/home/card-heart-green.png',
          img: '/static/ui/home/card-heart-rate.png',
          target: '/pages/charts/heart/index'
        }
      ],
      plans: [
        {
          title: '晨间拉伸',
          time: '07:30 - 07:50',
          description: '舒展身体唤醒肌肉群',
          tag: '运动',
          icon: '/static/ui/home/card-exercise.png'
        },
        {
          title: '午间光照',
          time: '12:10 - 12:40',
          description: '户外散步补充自然光照',
          tag: '光照',
          icon: '/static/ui/home/card-light.png'
        },
        {
          title: '夜间助眠',
          time: '22:30',
          description: '开启 Alpha 波助眠音乐',
          tag: '睡眠',
          icon: '/static/ui/home/card-music.png'
        }
      ],
      services: [
        {
          title: '助眠音乐',
          description: '夜间放松 · Alpha 波',
          icon: '/static/ui/home/card-music.png'
        },
        {
          title: '睡眠分析',
          description: '查看 7 日睡眠趋势',
          icon: '/static/ui/home/card-sleep.png'
        },
        {
          title: '健康档案',
          description: '血压、体重数据同步',
          icon: '/static/ui/common/icon-profile.png'
        }
      ]
    }
  },
  created() {
    this.metricsDate = this.formatDate(new Date())
    // 立即从持久化加载打卡状态（不等待设备信息，使用任何可用的key）
    this.loadCheckinStateFromStorage()
    // 加载”我的设备”与姓名选项，并设定默认选中项
    this.refreshDevicesForToday()
    // 监听 BLE 日数据更新事件，实时刷新今日页
    safeUniOn('bleDailyMetricsUpdated', this.handleBleMetricsEvent)
  },
  onShow() {
    // 每次展示时刷新”今日”日期，避免跨天后仍沿用旧日期
    this.metricsDate = this.formatDate(new Date())
    // 启动日期变更监听
    this.startDayChangeWatcher()
    // 立即从持久化加载打卡状态（快速显示）
    this.loadCheckinStateFromStorage()
    // 刷新设备列表并加载数据（会在设备准备好后重新加载持久化状态并查询后端）
    this.refreshDevicesForToday().catch((err) => {
      console.log('[TODAY] onShow refreshDevicesForToday failed', err)
    })
  },
  onHide() {
    this.stopDayChangeWatcher()
  },
  beforeDestroy() {
    if (this.simulator) {
      this.simulator.destroy()
    }
    this.stopDayChangeWatcher()
    try {
      uni.$off('bleDailyMetricsUpdated', this.handleBleMetricsEvent)
    } catch {}
  },
  methods: {
    startDayChangeWatcher() {
      this.stopDayChangeWatcher()
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0)
      let delay = next.getTime() - now.getTime()
      if (!Number.isFinite(delay) || delay <= 0) delay = 60 * 1000
      this.dayChangeTimer = setTimeout(() => {
        this.handleDayChange()
      }, delay)
    },
    stopDayChangeWatcher() {
      if (this.dayChangeTimer) {
        clearTimeout(this.dayChangeTimer)
        this.dayChangeTimer = null
      }
    },
    handleDayChange() {
      const todayKey = this.formatDate(new Date())
      if (todayKey !== this.metricsDate) {
        this.metricsDate = todayKey
        this.clearTodayMetrics()
        this.loadTodayFromCloud().catch((err) => {
          console.log('[TODAY] loadTodayFromCloud after day change failed', err)
        })
      }
      this.startDayChangeWatcher()
    },
    getTodayRangeMs() {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
      return { start, end }
    },
    getBleIdentity() {
      // 复用上报时使用的 resolveCloudIdentity 逻辑，确保 productID 一致
      try {
        const config = bluetoothCurd?.blueConfig || {}
        let productID = config?.productID || ''
        let deviceName = config?.deviceName || ''
        try {
          const nameFromDevInfo = String(config?.bleConnectDevInfo?.[0] || '')
          if (!deviceName && nameFromDevInfo) deviceName = nameFromDevInfo
        } catch (_) {}
        if (!deviceName && typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
          try {
            const last = uni.getStorageSync('LAST_BLE_DEVICE')
            if (last && last.name) deviceName = String(last.name)
          } catch (_) {}
        }
        if (!productID) productID = 'watch'
        if (!productID || !deviceName) {
          console.warn('[TODAY] getBleIdentity: 缺少设备标识', { productID, deviceName, config })
          return { productID: 'watch', deviceName: '' }
        }
        const result = { productID: String(productID), deviceName: String(deviceName) }
        console.log('[TODAY] getBleIdentity: 返回', result)
        return result
      } catch (error) {
        console.warn('[TODAY] getBleIdentity failed', error)
        return { productID: 'watch', deviceName: '' }
      }
    },
    getCheckinTimestamp() {
      // 使用实际打卡时间（秒级时间戳）
      return Math.floor(Date.now() / 1000)
    },
    isToday(tsSec) {
      if (!Number.isFinite(Number(tsSec))) return false
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
      const t = Number(tsSec) * 1000
      return t >= start.getTime() && t <= end.getTime()
    },
    // 判断时间戳是否为今天（支持毫秒和秒级时间戳）
    isTodayTimestamp(ts) {
      if (!ts || !Number.isFinite(Number(ts))) return false
      let tsMs = Number(ts)
      // 如果是秒级时间戳（小于 10^12），转换为毫秒
      if (tsMs < 1e12) tsMs *= 1000
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
      return tsMs >= start && tsMs <= end
    },
    // ========== 打卡状态持久化 ==========
    getCheckinStorageKey() {
      // 优先使用 ACTIVE_DEVICE_FOR_TODAY 中的设备名（用户在今日页选择的设备）
      // 其次使用当前连接的设备名
      let deviceName = ''
      try {
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
        if (active && active.deviceName) {
          deviceName = String(active.deviceName).trim()
        }
      } catch (e) {}

      // 如果没有，使用当前连接的设备名
      if (!deviceName) {
        const identity = this.getBleIdentity()
        deviceName = identity.deviceName || ''
      }

      const todayKey = this.formatDate(new Date())

      // 如果仍然没有设备名，使用通用key（所有设备共享状态）
      // 这样可以确保在设备信息准备好之前也能读取/保存状态
      if (!deviceName) {
        deviceName = '_default'
      }

      return `TODAY_CHECKIN_${deviceName}_${todayKey}`
    },
    loadCheckinStateFromStorage() {
      try {
        const key = this.getCheckinStorageKey()

        // 只有当 key 改变时才重新加载（检测设备切换）
        if (this.lastCheckinStorageKey === key) {
          console.log('[TODAY] 📦 key 未改变，跳过加载:', key)
          return
        }

        console.log('[TODAY] 📦 key 已改变，重新加载:', { oldKey: this.lastCheckinStorageKey, newKey: key })

        // 【修复】设备切换时，先重置为 false，避免显示旧设备的打卡状态
        if (this.lastCheckinStorageKey && this.checkedToday !== false) {
          console.log('[TODAY] 📦 设备切换，重置打卡状态为 false')
          this.checkedToday = false
        }

        const stored = uni.getStorageSync(key)

        if (stored !== null && stored !== undefined && stored !== '') {
          const isChecked = Boolean(stored)
          // 只在状态真正改变时才更新，避免闪烁
          if (this.checkedToday !== isChecked) {
            this.checkedToday = isChecked
            console.log('[TODAY] 📦 从持久化加载打卡状态:', isChecked, 'key:', key, '(状态已改变)')
          } else {
            console.log('[TODAY] 📦 从持久化加载打卡状态:', isChecked, 'key:', key, '(状态未改变)')
          }
        } else {
          console.log('[TODAY] 📦 无持久化打卡状态，key:', key)
        }

        // 更新 key 记录
        this.lastCheckinStorageKey = key
      } catch (e) {
        console.log('[TODAY] 📦 加载持久化打卡状态失败:', e)
      }
    },
    saveCheckinStateToStorage(isChecked) {
      try {
        const key = this.getCheckinStorageKey()
        uni.setStorageSync(key, isChecked ? '1' : '0')
        console.log('[TODAY] 💾 保存打卡状态到持久化:', isChecked)
      } catch (e) {
        console.log('[TODAY] 💾 保存持久化打卡状态失败:', e)
      }
    },
    // ========== 打卡相关 ==========
    async sendCheckinToCloud() {
      if (this.checkinSending) {
        throw new Error('打卡请求正在进行中')
      }
      this.checkinSending = true
      try {
        // 【修复】优先使用 ACTIVE_DEVICE_FOR_TODAY 中的设备信息，确保打卡记录到正确的设备
        let productID = ''
        let deviceName = ''

        try {
          const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
          deviceName = String(active.deviceName || '').trim()
          productID = String(active.productID || '').trim()
          console.log('[TODAY] 📤 从 ACTIVE_DEVICE_FOR_TODAY 获取设备信息:', { deviceName, productID })
        } catch (e) {
          console.log('[TODAY] 获取 ACTIVE_DEVICE_FOR_TODAY 失败，使用 getBleIdentity:', e)
        }

        // 备用：从 BLE 身份获取
        if (!deviceName || !productID) {
          const identity = this.getBleIdentity()
          deviceName = deviceName || identity.deviceName
          productID = productID || identity.productID
        }

        if (!productID || !deviceName) {
          throw new Error('设备信息不完整')
        }

        const punchTimestamp = Date.now()
        const payload = JSON.stringify({ punch_card_flg: punchTimestamp })
        console.log('[TODAY] 📤 准备上报打卡数据:', { productID, deviceName, payload, timestamp: punchTimestamp })
        const result = await propertySend({
          productID,
          deviceName,
          data: payload,
          shadowControl: 4,
          hideLoading: true,
          hideToast: true,
          self: true
        })
        console.log('[TODAY] ✅ 打卡上报成功，响应:', result)
        // 上报成功，立即更新本地状态和持久化
        this.checkedToday = true
        this.saveCheckinStateToStorage(true)
        // 上报成功
        return result
      } catch (e) {
        console.log('[TODAY] ❌ sendCheckinToCloud error:', e)
        throw e
      } finally {
        this.checkinSending = false
      }
    },
    parseValueSafe(str) {
      try {
        if (str && typeof str === 'string') return JSON.parse(str)
        return typeof str === 'object' ? str : null
      } catch (_) {
        return null
      }
    },
    formatMetric(metric) {
      if (!metric) return ''
      if (metric.title !== '睡眠') {
        return `${metric.value}${metric.unit || ''}`
      }
      const minutes = Number(metric.value || 0)
      if (!Number.isFinite(minutes)) {
        return `${metric.value}${metric.unit || ''}`
      }
      const maxMinutes = 15 * 60
      const displayMinutes = minutes >= maxMinutes ? maxMinutes : minutes
      return `${Math.round(displayMinutes)}分钟`
    },
    async loadTodayFromCloud(showLoading = true) {
      console.log('[TODAY] ============== loadTodayFromCloud 开始 ==============')
      // 优先使用用户选择的设备（ACTIVE_DEVICE_FOR_TODAY），确保切换设备时查询正确的设备
      let productID = ''
      let deviceName = ''
      let dataSource = ''

      // 优先使用用户选择的设备（ACTIVE_DEVICE_FOR_TODAY）
      try {
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const selectedDeviceName = String(active.deviceName || '').trim()
        const selectedProductID = String(active.productID || '').trim()
        console.log('[TODAY] 📱 ACTIVE_DEVICE_FOR_TODAY 原始数据:', JSON.stringify(active))
        if (selectedDeviceName) {
          deviceName = selectedDeviceName
          dataSource = 'ACTIVE_DEVICE_FOR_TODAY (优先)'
          if (selectedProductID) {
            productID = selectedProductID
            console.log('[TODAY] 使用存储的 productID:', productID)
          } else {
            // 从 myDevices 中获取 productID
            const selectedDevice = (this.myDevices || []).find((d) => {
              const dName = String(d?.name || d?.deviceName || '').trim()
              return dName === deviceName
            })
            console.log('[TODAY] 找到选择的设备:', selectedDevice)
            if (selectedDevice?.productID) {
              productID = String(selectedDevice.productID)
            }
          }
          console.log('[TODAY] 使用用户选择的设备:', { deviceName, productID })
        }
      } catch (e) {
        console.log('[TODAY] 获取 ACTIVE_DEVICE_FOR_TODAY 失败', e)
      }

      // 如果没有用户选择的设备，则使用当前连接的设备
      if (!deviceName || !productID) {
        const bleIdentity = this.getBleIdentity()
        console.log('[TODAY] 使用 BLE 身份:', bleIdentity)
        if (!deviceName) deviceName = bleIdentity.deviceName
        if (!productID) productID = bleIdentity.productID
        dataSource = 'BLE Identity'
      }

      console.log('[TODAY] 最终使用的设备标识:', { productID, deviceName, dataSource })

      // 更新调试信息
      this.currentDeviceInfo = {
        deviceName,
        productID,
        dataSource
      }

      // 不再重置 checkedToday，保持当前状态，避免闪烁
      // 稍后会从持久化和后端加载最新状态

      const todayKey = this.formatDate(new Date())
      if (!productID || !deviceName) {
        console.log('[TODAY] 设备标识不完整，清空数据')
        this.clearTodayMetrics()
        return
      }
      // 只有在人工刷新时才显示 loading，静默刷新不显示
      if (showLoading) {
        this.loadingMetrics = true
      }
      try {
        // 获取今天的时间范围（从00:00:00到当前时间）
        // 确保查询的是今天的实时数据，不使用任何缓存
        const now = new Date()
        const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
        const endMs = now.getTime()

        console.log('[TODAY] 查询时间范围（今天的实时数据）:', {
          start: new Date(startMs).toLocaleString(),
          end: new Date(endMs).toLocaleString(),
          current: now.toLocaleString()
        })

        // 第一步：先加载持久化状态（快速显示）
        console.log('[TODAY] ================= 第一步：加载持久化打卡状态 =================')
        this.loadCheckinStateFromStorage()

        // 第二步：统一查询所有数据（步数、心率、光照、睡眠、打卡状态）
        console.log('[TODAY] ================= 第二步：查询所有数据（包含打卡状态） =================')
        // 构建批量查询请求，查询今日最新1条数据（从00:00:00到当前时间）
        // 使用 devicePropertyLogMultiIndex API，限制时间范围 + 每次只返回1条记录
        const multiReq = {
          reqs: [
            { productID, deviceName, dataID: 'day_steps', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } },
            { productID, deviceName, dataID: 'heart_rate', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } },
            { productID, deviceName, dataID: 'lux', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } },
            { productID, deviceName, dataID: 'punch_card_flg', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } }
          ],
          // 添加时间戳参数防止后端缓存
          _t: Date.now(),
          timestamp: Date.now()
        }
        console.log('[TODAY] 📊 API 调用参数（今日最新1条）:', multiReq)

        // 使用批量查询API，禁用loading显示，添加self参数
        let multiResp
        try {
          console.log('[TODAY] 开始调用 devicePropertyLogMultiIndex')
          multiResp = await devicePropertyLogMultiIndex({
            ...multiReq,
            self: true,
            hideLoading: true
          })
          console.log('[TODAY] devicePropertyLogMultiIndex 返回成功')
        } catch (e) {
          console.log('[TODAY] devicePropertyLogMultiIndex 请求失败:', e)
          // 【P0 修复】API 请求失败时，重置打卡状态为 false
          if (this.checkedToday !== false) {
            console.log('[TODAY] ❌ API 请求失败，从', this.checkedToday, '重置为 false')
            this.checkedToday = false
          }
          this.saveCheckinStateToStorage(false)
          throw e
        }
        console.log('[TODAY] 📊 API 响应:', multiResp)

        // 合并所有查询结果
        // API 返回结构: { code: 200, data: { data: { lists: [...] } } }
        // lists 中每个元素对应一个 dataID，可能是 null（无数据）或数组（有数据）
        let latestList = []
        const lists = multiResp?.data?.data?.lists || multiResp?.data?.lists || []
        console.log('[TODAY] 📊 API 返回的 lists:', lists)
        console.log('[TODAY] 📊 lists 类型:', typeof lists, '是否为数组:', Array.isArray(lists))

        if (Array.isArray(lists)) {
          for (const item of lists) {
            console.log('[TODAY] 处理 item:', item)
            // lists 中的每个元素可能是：
            // 1. null - 没有数据
            // 2. 数组 - 直接的数据数组 [ { dataID, value, ... }, ... ]
            // 3. { list: [...] } - 包含 list 属性的对象
            if (Array.isArray(item)) {
              console.log('[TODAY] item 是数组，长度:', item.length)
              latestList = latestList.concat(item)
            } else if (item && Array.isArray(item?.list)) {
              console.log('[TODAY] item.list 是数组，长度:', item.list.length)
              latestList = latestList.concat(item.list)
            } else {
              console.log('[TODAY] item 类型未知:', typeof item)
            }
          }
        }
        console.log('[TODAY] 📊 最新数据列表数量:', latestList.length)
        console.log('[TODAY] 📊 最新数据列表详情:', JSON.stringify(latestList))

        // 【修复】从 MultiIndex 返回的数据中处理打卡状态
        // 云端数据是权威来源，获取成功后无条件同步到本地状态和存储
        const punchItem = latestList.find(item => item?.dataID === 'punch_card_flg')
        console.log('[TODAY] 打卡状态数据项:', punchItem)
        if (punchItem) {
          try {
            const punchValue = punchItem?.value ?? punchItem?.data ?? '0'
            const isChecked = punchValue && punchValue !== '0' && punchValue !== 0
            console.log('[TODAY] 解析后的打卡状态:', isChecked, '原始值:', punchValue)
            // 【P0 修复】云端数据是权威来源，无条件同步到本地状态
            this.checkedToday = isChecked
            console.log('[TODAY] ✅ 同步云端打卡状态:', isChecked)
            // 同步更新持久化
            this.saveCheckinStateToStorage(isChecked)
          } catch (e) {
            console.log('[TODAY] 解析打卡状态失败:', e)
          }
        } else {
          // 【P0 修复】后端没有打卡数据时，重置为 false
          console.log('[TODAY] ❌ 后端无打卡数据，重置为 false')
          this.checkedToday = false
          // 更新持久化
          this.saveCheckinStateToStorage(false)
        }

        // 步数：从 latest API 获取最新值
        let stepLatest = 0
        const stepsItem = latestList.find(item => item?.dataID === 'day_steps')
        console.log('[TODAY] 步数数据项:', stepsItem)
        if (stepsItem) {
          try {
            const parsed = this.parseValueSafe(stepsItem.value)
            console.log('[TODAY] 解析后的步数:', parsed)
            const valNum = Number(parsed?.value || parsed?.day_steps || parsed?.steps || stepsItem.value || 0)
            if (Number.isFinite(valNum)) {
              stepLatest = Math.round(valNum)
              console.log('[TODAY] 步数:', stepLatest)
            }
          } catch (e) {
            console.log('[TODAY] 解析步数失败:', e)
          }
        }
        console.log('[TODAY] 最终步数:', stepLatest)

        // 心率：取最新值
        let heartDisplay = 0
        const heartItem = latestList.find(item => item?.dataID === 'heart_rate')
        console.log('[TODAY] 心率数据项:', heartItem)
        if (heartItem) {
          try {
            const parsed = this.parseValueSafe(heartItem.value)
            console.log('[TODAY] 解析后的心率值:', parsed)
            const hr = Number(parsed?.value || parsed?.heart_rate || heartItem.value || 0)
            if (Number.isFinite(hr)) heartDisplay = Math.round(hr)
          } catch (e) {
            console.log('[TODAY] 解析心率失败:', e)
          }
        }
        console.log('[TODAY] 最终心率:', heartDisplay)

        // 光照：取最新值
        let luxDisplay = 0
        const luxItem = latestList.find(item => item?.dataID === 'lux')
        console.log('[TODAY] 光照数据项:', luxItem)
        if (luxItem) {
          try {
            const rawValue = luxItem.value
            console.log('[TODAY] 光照原始值:', rawValue, '类型:', typeof rawValue)
            const parsed = this.parseValueSafe(rawValue)
            console.log('[TODAY] 解析后的光照值:', parsed)
            const lx = Number(parsed?.value || parsed?.lux || luxItem.value || 0)
            console.log('[TODAY] 转换后的光照值:', lx)
            if (Number.isFinite(lx)) {
              luxDisplay = Number(lx.toFixed ? lx.toFixed(1) : lx)
              console.log('[TODAY] 最终光照显示值:', luxDisplay)
            }
          } catch (e) {
            console.log('[TODAY] 解析光照失败:', e)
          }
        }
        console.log('[TODAY] 最终光照:', luxDisplay)

        // 睡眠（按配置的睡眠日开始小时归属次日）
        let sleepTotal = null
        try {
          const { startMs, endMs, apiEndMs } = getSleepDayRange(todayKey)
          console.log('[TODAY] 睡眠时间范围:', {
            startMs: new Date(startMs).toLocaleString(),
            endMs: new Date(endMs).toLocaleString(),
            apiEndMs: new Date(apiEndMs).toLocaleString()
          })
          const sleepResp = await devicePropertyLog({
            productID,
            deviceName,
            dataID: 'sleep_time',
            timeStart: String(startMs),
            timeEnd: String(apiEndMs),
            self: true,
            hideLoading: true,
            // 添加时间戳参数防止后端缓存
            _t: Date.now(),
            timestamp: Date.now()
          })
          console.log('[TODAY] 睡眠数据响应:', sleepResp)
          const sleepList = Array.isArray(sleepResp?.data?.list) ? sleepResp.data.list : []
          console.log('[TODAY] 睡眠数据列表长度:', sleepList.length)
          // 过滤：只处理选定设备的数据
          const filtered = sleepList.filter(item => {
            const itemDeviceName = item.deviceName || item.device_name || item.deviceId || item.device_id || ''
            return itemDeviceName === deviceName
          })
          console.log('[TODAY] 过滤后的睡眠数据长度:', filtered.length)
          const totals = sumSleepMinutesByDay(filtered, startMs, endMs)
          console.log('[TODAY] 每日睡眠分钟数:', totals)
          const mins = Number(totals[todayKey] || 0)
          sleepTotal = Number.isFinite(mins) ? Math.round(mins) : 0
        } catch (err) {
          console.warn('[TODAY] sleep log fetch failed', err)
        }
        console.log('[TODAY] 处理后的睡眠:', sleepTotal)

        console.log('[TODAY] 最终指标:', { stepLatest, heartDisplay, luxDisplay, sleepTotal })

        this.stepCount = stepLatest
        this.updateMetricValue('运动', stepLatest)
        this.updateMetricValue('光照', luxDisplay)
        this.updateMetricValue('心率', heartDisplay)
        if (sleepTotal !== null) {
          this.updateMetricValue('睡眠', sleepTotal)
        }

        // 强制触发 Vue 响应式更新
        this.$forceUpdate()

        console.log('[TODAY] UI更新完成，当前步数:', this.stepCount)
      } finally {
        this.loadingMetrics = false
      }
    },
    clearTodayMetrics() {
      this.stepCount = 0
      this.updateMetricValue('运动', 0)
      this.updateMetricValue('睡眠', 0)
      this.updateMetricValue('光照', 0)
      this.updateMetricValue('心率', 0)
      // 只在状态改变时才更新，避免闪烁
      if (this.checkedToday !== false) {
        this.checkedToday = false
        console.log('[TODAY] clearTodayMetrics: 重置打卡状态为 false')
      }
    },
    formatDate(date) {
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const d = String(date.getDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    },
    async loadDailyMetrics(dateKey) {
      const target = dateKey || this.formatDate(new Date())
      this.loadingMetrics = true
      try {
        // 先让服务层完成数据序列化（含内存中的最新原始数据）
        await fetchDailySummary({ startDate: target, endDate: target })
        let summary = getMetrics(target)

        // 如果当天没有数据或都是 0，尝试回退到最近一次有数据的日期（解决设备时间与手机时区不一致导致的日期错位）
        this.applyDailyMetrics(summary, this.metricsDate)
      } catch (error) {
        console.log('[TODAY] loadDailyMetrics failed', error)
        const cached = getMetrics(target)
        if (cached) {
          this.applyDailyMetrics(cached, target)
        }
        uni.showToast({ title: '刷新健康数据失败', icon: 'none' })
      } finally {
        this.loadingMetrics = false
      }
    },
    handleBleMetricsEvent(payload) {
      try {
        console.log('[TODAY] 🔄 handleBleMetricsEvent 被调用:', payload)
        // 如果正在切换设备，忽略 BLE 事件，防止数据被覆盖
        if (this.switchingDevice) {
          console.log('[TODAY] 🔄 正在切换设备，忽略 BLE 事件')
          return
        }
        if (!payload || payload.source !== 'cloud') {
          console.log('[TODAY] 🔄 事件来源不是 cloud，忽略')
          return
        }
        const date = payload.date || ''
        const todayKey = this.formatDate(new Date())
        const matchesDisplay = !date || date === todayKey || date === this.metricsDate
        console.log('[TODAY] 🔄 日期匹配检查:', { date, todayKey, metricsDate: this.metricsDate, matchesDisplay })
        if (!matchesDisplay) {
          console.log('[TODAY] 🔄 日期不匹配，忽略')
          return
        }
        console.log('[TODAY] 🔄 开始刷新数据...')
        // 根据 trigger 类型决定是否显示 loading，默认静默刷新
        const isManual = payload.trigger === 'manual'
        this.loadTodayFromCloud(!isManual).catch((err) => {
          console.log('[TODAY] loadTodayFromCloud after ble event failed', err)
        })
      } catch (err) {
        console.log('[TODAY] handleBleMetricsEvent error', err)
      }
    },
    applyDailyMetrics(summary, dateKey) {
      const metrics = summary || {}
      const summarySteps = Math.round(metrics.step_total || 0)
      const sleepTotal = Math.round(metrics.sleep_total || 0)
      // 光照/心率：优先使用“最新值”，不可用时回退到日均
      const luxLatest = Number.isFinite(metrics.lux_latest_day) ? Number(metrics.lux_latest_day) : null
      const luxDisplay = luxLatest !== null ? Number(luxLatest).toFixed(1) : (metrics.lux_avg_day ? Number(metrics.lux_avg_day).toFixed(1) : 0)
      const hrLatest = Number.isFinite(metrics.hr_latest_day) ? Number(metrics.hr_latest_day) : null
      const heartDisplay = hrLatest !== null ? Math.round(hrLatest) : Math.round(metrics.hr_avg_day || 0)
      this.stepCount = summarySteps
      this.metricsDate = dateKey
      this.updateMetricValue('运动', summarySteps)
      this.updateMetricValue('睡眠', sleepTotal)
      this.updateMetricValue('光照', luxDisplay)
      this.updateMetricValue('心率', heartDisplay)
    },
    updateMetricValue(title, value) {
      // 保证在 Vue/uniapp 下数组元素属性更新触发视图刷新
      this.metrics = this.metrics.map((item) =>
        item.title === title ? { ...item, value } : item
      )
    },
    // —— 设备/姓名切换逻辑 ——
    async refreshDevicesForToday() {
      // 先加载设备列表，确保有设备信息后再加载数据
      console.log('[TODAY] refreshDevicesForToday: 开始加载设备列表')
      try {
        await this.loadMyDevices()
        console.log('[TODAY] refreshDevicesForToday: 设备列表加载完成')
        // 初始化活跃设备（保存到 ACTIVE_DEVICE_FOR_TODAY）
        this.initActiveDeviceForToday()
        // 此时设备信息已准备好，优先从持久化加载打卡状态
        this.loadCheckinStateFromStorage()
        // 现在加载今日数据（此时 ACTIVE_DEVICE_FOR_TODAY 已有正确的 productID）
        await this.loadTodayFromCloud()
        console.log('[TODAY] refreshDevicesForToday: 今日数据加载完成')
      } catch (err) {
        console.log('[TODAY] refreshDevicesForToday failed', err)
      }
    },
    async loadMyDevices() {
      console.log('[TODAY] loadMyDevices 开始')
      try {
        // 确保有项目ID
        if (!store.state['ithingsProjectId']) {
          try { await ensureProjectId({ force: true }) } catch (_) {}
        }
        if (!store.state['ithingsProjectId']) {
          console.log('[TODAY] 没有项目ID，跳过云端获取')
          this.myDevices = []
        } else {
          const resp = await getDevice({})
          const payload = resp?.data || resp
          const list = Array.isArray(payload?.list)
            ? payload.list
            : Array.isArray(payload?.items)
              ? payload.items
              : Array.isArray(payload)
                ? payload
                : []

          console.log('[TODAY] 从云端获取到设备列表:', list.length)

          this.myDevices = list.map((d) => {
            const name = d.name || d.deviceName || ''
            if (!name) return null
            // 过滤已删除的设备
            try {
              if (isDeviceDeleted(name)) {
                console.log('[TODAY] 跳过已删除设备:', name)
                return null
              }
            } catch (e) {}
            return {
              ...d,
              id: name,
              // 【关键修复】显式设置 name 字段，确保 d.name 可用
              name: name,
              deviceId: d.deviceId || getBleDeviceAddrByName(name)
            }
          }).filter(Boolean)
        }

        console.log('[TODAY] 📱 myDevices 详情 (前3个):', JSON.stringify(this.myDevices.slice(0, 3)))

        // 构建姓名选项
        this.nameOptions = (this.myDevices || []).map((x) => ({
          deviceId: x.deviceId,
          deviceName: x.name || x.deviceName,
          productID: x.productID,
          profileName: String(x.deviceAlias || x.productName || x.name || x.deviceName)
        }))

        console.log('[TODAY] 📱 nameOptions 详情:', JSON.stringify(this.nameOptions))

        console.log('[TODAY] loadMyDevices 完成:', {
          myDevicesCount: this.myDevices.length,
          nameOptionsCount: this.nameOptions.length,
          nameOptions: this.nameOptions
        })
      } catch (e) {
        console.log('[TODAY] loadMyDevices 失败:', e)
        this.myDevices = []
        this.nameOptions = []
      }
    },
    initActiveDeviceForToday() {
      console.log('[TODAY] initActiveDeviceForToday: 开始, myDevices数量:', this.myDevices.length)
      // 优先使用已选择存储，其次使用当前连接对应设备，再次使用列表第一个
      let activeName = ''
      let activeDev = null

      // 【修复】清除无效的存储（deviceName 为空的情况）
      try {
        const stored = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
        console.log('[TODAY] initActiveDeviceForToday: 当前存储的设备信息:', stored)
        if (stored && stored.deviceName && String(stored.deviceName).trim()) {
          // 只有当 deviceName 非空时才尝试匹配
          const trimmedName = String(stored.deviceName).trim()
          activeDev = this.myDevices.find(d => d.name === trimmedName) || null
          if (activeDev) {
            console.log('[TODAY] initActiveDeviceForToday: 使用存储的设备:', trimmedName)
          } else {
            console.log('[TODAY] initActiveDeviceForToday: 存储的设备不在列表中:', trimmedName)
          }
        } else {
          console.log('[TODAY] initActiveDeviceForToday: 存储的设备信息无效或为空，将选择第一个设备')
        }
      } catch (e) {
        console.log('[TODAY] initActiveDeviceForToday: 读取存储失败', e)
      }

      if (!activeDev && bluetoothCurd?.blueConfig?.deviceName) {
        // 【修复】同时检查 name 和 deviceName 字段
        activeDev = this.myDevices.find(d =>
          (d.name && d.name === bluetoothCurd.blueConfig.deviceName) ||
          (d.deviceName && d.deviceName === bluetoothCurd.blueConfig.deviceName)
        ) || null
        if (activeDev) {
          console.log('[TODAY] initActiveDeviceForToday: 使用当前连接的设备:', bluetoothCurd.blueConfig.deviceName)
        }
      }

      if (!activeDev && this.myDevices.length) {
        activeDev = this.myDevices[0]
        console.log('[TODAY] initActiveDeviceForToday: 使用列表第一个设备:', activeDev.name || activeDev.deviceName)
      }
      if (activeDev) {
        // 【修复】优先使用 name，回退到 deviceName
        const devName = activeDev.name || activeDev.deviceName || ''
        activeName = String(activeDev.deviceAlias || activeDev.productName || devName)
        this.activeProfileName = activeName
        try {
          // 【修复】使用 devName 变量，确保 deviceName 有正确的值
          const mappedId = activeDev.deviceId || getBleDeviceAddrByName(devName)
          // 确保所有字段都有值，避免 undefined 导致属性丢失
          const storageData = {
            deviceId: String(mappedId || ''),
            deviceName: String(devName || ''),  // 使用 devName 而不是 activeDev.name
            productID: String(activeDev.productID || 'watch'),
            profileName: String(activeName || '')
          }
          // 重要：必须保存 productID，否则 loadTodayFromCloud 无法正确查询数据
          uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', storageData)
          console.log('[TODAY] initActiveDeviceForToday: 保存设备信息', storageData)
        } catch (_) {}
        this.requestAutoConnectForToday()
        // 通知图表页面刷新（保持数据同步）
        try {
          uni.$emit('bleDailyMetricsUpdated', {
            date: this.formatDate(new Date()),
            source: 'cloud',  // 图表页面只处理 source === 'cloud' 的事件
            trigger: 'auto'
          })
        } catch (_) {}
      } else {
        this.activeProfileName = ''
        try { uni.removeStorageSync('ACTIVE_DEVICE_FOR_TODAY') } catch (_) {}
        this.clearTodayMetrics()
      }
    },
    toggleNameDropdown() {
      this.showNameDropdown = !this.showNameDropdown
    },
    async selectName(opt, idx) {
      console.log('========== [TODAY] selectName 被调用 ==========')
      console.log('📝 参数 opt:', JSON.stringify(opt))
      console.log('📝 参数 idx:', idx)
      console.log('📝 nameOptions 长度:', this.nameOptions.length)
      console.log('📝 所有 nameOptions:', JSON.stringify(this.nameOptions))

      const profileName = opt?.profileName || ''
      const newDeviceName = String(opt?.deviceName || '').trim()
      const newProductId = String(opt?.productID || '').trim()

      console.log('[TODAY] 解析后的设备信息:', { profileName, newDeviceName, newProductId })

      // 检查是否是当前设备，如果是则不执行切换
      try {
        const currentActive = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const currentDeviceName = String(currentActive.deviceName || '').trim()
        const currentProductId = String(currentActive.productID || '').trim()

        const isSameDevice = newDeviceName === currentDeviceName && newProductId === currentProductId

        console.log('[TODAY] 检查是否是当前设备:', { isSameDevice, currentDeviceName, currentProductId, newDeviceName, newProductId })

        if (isSameDevice && newDeviceName && newProductId) {
          console.log('[TODAY] ⏭️ 选择的是当前设备，跳过切换操作')
          // 只关闭下拉菜单，不执行其他操作
          this.showNameDropdown = false
          return
        }
      } catch (e) {
        console.log('[TODAY] 检查当前设备失败，继续执行切换:', e)
      }

      // 设置切换设备标志位，防止 BLE 事件干扰
      this.switchingDevice = true
      console.log('[TODAY] 🔄 设置 switchingDevice = true')

      this.activeProfileName = profileName
      this.showNameDropdown = false

      const deviceName = newDeviceName
      const mappedId = String(opt?.deviceId || '').trim() || (deviceName ? getBleDeviceAddrByName(deviceName) : '')
      // 不要使用默认值 'watch'，让空值保持为空字符串
      const rawProductID = opt?.productID
      const productID = newProductId

      console.log('[TODAY] 🔍 解析前的 productID:', rawProductID, '类型:', typeof rawProductID)
      console.log('[TODAY] 🔍 解析后的设备信息:', { deviceName, deviceId: mappedId, productID, profileName })

      try {
        const storageData = {
          deviceId: mappedId || '',
          deviceName,
          profileName,
          productID
        }
        uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', storageData)
        console.log('[TODAY] ✅ 已保存 ACTIVE_DEVICE_FOR_TODAY:', storageData)
      } catch (e) {
        console.log('[TODAY] ❌ 保存 ACTIVE_DEVICE_FOR_TODAY 失败:', e)
      }

      // 【P0 修复】切换设备时，先重置打卡状态为 false，避免显示旧设备的本地缓存
      // 等云端数据查询完成后，再更新为正确的状态
      console.log('[TODAY] 🔄 切换设备，重置打卡状态为 false')
      this.checkedToday = false
      // 清空旧设备的本地缓存，避免混淆
      try {
        const oldKey = this.lastCheckinStorageKey
        if (oldKey && oldKey !== this.getCheckinStorageKey()) {
          uni.removeStorageSync(oldKey)
          console.log('[TODAY] 🗑️ 已清除旧设备的打卡缓存:', oldKey)
        }
      } catch (e) {
        console.log('[TODAY] 清除旧缓存失败:', e)
      }
      // 更新 key 记录
      this.lastCheckinStorageKey = this.getCheckinStorageKey()
      console.log('[TODAY] 🔄 设备切换，等待云端数据刷新打卡状态')

      // 立即更新调试信息
      this.currentDeviceInfo = {
        deviceName,
        productID,
        dataSource: 'selectName'
      }
      console.log('[TODAY] 已更新调试信息:', this.currentDeviceInfo)

      this.requestAutoConnectForToday(true)

      console.log('[TODAY] 开始刷新今日数据...')
      console.log('[TODAY] 调用 loadTodayFromCloud 前，设备信息:', { deviceName, productID })
      // 使用 await 确保数据加载完成后再继续
      try {
        const result = await this.loadTodayFromCloud()
        console.log('[TODAY] ✅ loadTodayFromCloud 返回:', result)
      } catch (err) {
        console.log('[TODAY] ❌ loadTodayFromCloud failed after select:', err)
      }
      console.log('[TODAY] ✅ 设备切换完成，清除 switchingDevice 标志')
      this.switchingDevice = false

      console.log('========== [TODAY] selectName 完成 ==========')
    },
    requestAutoConnectForToday(force = false) {
      try {
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const targetName = String(active.deviceName || '').trim()
        const targetId = String(active.deviceId || '').trim() || (targetName ? getBleDeviceAddrByName(targetName) : '')
        if (!targetId && !targetName) {
          return
        }
        const cfg = bluetoothCurd?.blueConfig || {}
        const currentId = String(cfg.connectDeviceAddress || '').trim()
        const currentName = String(cfg.deviceName || '').trim()
        const alreadySame = ((targetId && currentId && targetId === currentId) || (targetName && currentName && targetName === currentName))
        if (alreadySame && cfg.isConnect && !force) {
          return
        }
        triggerAutoConnectIfNeeded({ force: true })
      } catch (error) {
        console.log('[TODAY] requestAutoConnectForToday failed', error)
      }
    },
    handleMetricTap(metric) {
      if (!metric || !metric.target) {
        return
      }
      uni.navigateTo({
        url: metric.target
      })
    },
    handleCheckin() {
      // 以云端数据为准，如果云端显示已打卡则不允许重复打卡
      if (this.checkedToday) {
        uni.showToast({
          title: '今天已打卡',
          icon: 'none'
        })
        return
      }
      // 未连接设备则不允许打卡
      try {
        const { productID, deviceName } = this.getBleIdentity()
        if (!productID || !deviceName) {
          uni.showToast({ title: '请先连接设备后再尝试', icon: 'none' })
          return
        }
      } catch (_) {}

      // 上报到云端，成功后从后端实时刷新数据
      uni.showLoading({ title: '打卡中...', mask: true })
      this.sendCheckinToCloud().then(async () => {
        console.log('[TODAY] 打卡上报成功，等待1500ms后刷新数据（确保后端已处理并写入数据库）...')
        // 等待更长时间，确保后端已处理打卡数据并写入数据库
        await new Promise(resolve => setTimeout(resolve, 1500))
        // 从后端实时获取最新数据（包括打卡状态）
        await this.loadTodayFromCloud()
        console.log('[TODAY] 刷新后打卡状态:', this.checkedToday)
        uni.showToast({ title: '打卡成功', icon: 'success' })
      }).catch((err) => {
        console.log('[TODAY] sendCheckinToCloud failed', err)
        uni.showToast({ title: '打卡失败，请重试', icon: 'none' })
      }).finally(() => {
        uni.hideLoading()
      })
    }
  }
}
</script>

<style lang="scss">
.today-page {
  padding: 48rpx 32rpx 120rpx;
  background: linear-gradient(180deg, #f5f7fb 0%, #ffffff 100%);
  min-height: 100vh;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 36rpx;
}

.header-text {
  display: flex;
  flex-direction: column;
}


.date-text {
  margin-top: 8rpx;
  font-size: 26rpx;
  color: #6f7d92;
}

.header-icon {
  width: 96rpx;
  height: 96rpx;
  border-radius: 48rpx;
  background: rgba(255, 255, 255, 0.65);
}

.ring-card {
  display: flex;
  align-items: center;
  padding: 32rpx;
  border-radius: 36rpx;
  background: linear-gradient(180deg, #3f88ff 0%, #1f64ff 100%);
  color: #ffffff;
  box-shadow: 0 28rpx 50rpx rgba(31, 100, 255, 0.25);
  margin-bottom: 40rpx;
}

.ring-image {
  width: 200rpx;
  margin-right: 32rpx;
}

.ring-info {
  display: flex;
  flex-direction: column;
}

.ring-score {
  font-size: 48rpx;
  font-weight: 600;
}

.ring-label {
  font-size: 26rpx;
  margin-bottom: 20rpx;
  opacity: 0.8;
}

.ring-detail {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  font-size: 26rpx;
}

.ring-detail-primary {
  font-weight: 500;
}

.ring-steps {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.steps-icon {
  width: 48rpx;
  height: 48rpx;
}

.ring-footnote {
  font-size: 24rpx;
  opacity: 0.8;
}

.section {
  margin-bottom: 48rpx;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24rpx;
}

.section-title {
  font-size: 32rpx;
  font-weight: 600;
  color: #1a1f36;
}

.section-link {
  font-size: 26rpx;
  color: #1f64ff;
}

.section-action {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.section-icon {
  width: 36rpx;
  height: 36rpx;
}

.metrics-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 20rpx;
}

.metric-card {
  width: calc(50% - 12rpx);
  border-radius: 28rpx;
  padding: 28rpx;
  background: #ffffff;
  box-shadow: 0 18rpx 40rpx rgba(18, 57, 112, 0.08);
  display: flex;
  gap: 16rpx;
  flex-direction: column;

  .top-box {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 10px;;
    .simple-icon {
      height: 40rpx;
      width: 40rpx;
    }
  }
  .bottom-box {
    display: flex;
    justify-content: center;
    .simple-icon{
      height: 100rpx;
      width: 100rpx;
    }
  }
}

.metric-green {
  background: linear-gradient(
    180deg,
    rgba(57, 216, 171, 0.12) 0%,
    #ffffff 100%
  );
}

.metric-purple {
  background: linear-gradient(
    180deg,
    rgba(121, 106, 255, 0.12) 0%,
    #ffffff 100%
  );
}

.metric-amber {
  background: linear-gradient(
    180deg,
    rgba(255, 200, 104, 0.14) 0%,
    #ffffff 100%
  );
}

.metric-blue {
  background: linear-gradient(
    180deg,
    rgba(85, 173, 255, 0.14) 0%,
    #ffffff 100%
  );
}

.metric-header {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.metric-icon {
  width: 48rpx;
  height: 48rpx;
}

.metric-title {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 500;
}

.metric-value {
  display: flex;
  align-items: baseline;
  gap: 8rpx;
}

.value {
  font-size: 46rpx;
  font-weight: 600;
  color: #1a1f36;
}

.unit {
  font-size: 24rpx;
  color: #6f7d92;
}

.metric-trend {
  font-size: 24rpx;
  color: #6f7d92;
}

.metric-chart {
  width: 100%;
  height: 140rpx;
  border-radius: 20rpx;
}

.plan-scroll {
  width: 100%;
}

.plan-list {
  display: flex;
  gap: 24rpx;
}

.plan-card {
  flex-shrink: 0;
  width: 320rpx;
  padding: 28rpx;
  border-radius: 32rpx;
  background: linear-gradient(180deg, #ffffff 0%, #f4f7ff 100%);
  box-shadow: 0 20rpx 40rpx rgba(18, 57, 112, 0.08);
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.plan-icon {
  width: 64rpx;
  height: 64rpx;
}

.plan-tag {
  font-size: 22rpx;
  color: #1f64ff;
  background: rgba(31, 100, 255, 0.08);
  border-radius: 30rpx;
  padding: 8rpx 20rpx;
  align-self: flex-start;
}

.plan-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1a1f36;
}

.plan-time {
  font-size: 24rpx;
  color: #6f7d92;
}

.plan-desc {
  font-size: 24rpx;
  color: #44566c;
  line-height: 36rpx;
}

.service-grid {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.service-card {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 26rpx 28rpx;
  border-radius: 28rpx;
  background: #ffffff;
  box-shadow: 0 18rpx 40rpx rgba(18, 57, 112, 0.08);
}

.service-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
}

.service-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.service-title {
  font-size: 30rpx;
  color: #1a1f36;
  font-weight: 600;
}

.service-desc {
  font-size: 24rpx;
  color: #6f7d92;
}

.service-arrow {
  width: 32rpx;
  height: 32rpx;
  opacity: 0.5;
}
</style>

<style>
.step-ring {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 24rpx 0;
  margin-bottom: 24rpx;
}

.ring-graphic {
  width: 360rpx;
}

.ring-center {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.steps {
  font-size: 56rpx;
  font-weight: 700;
  color: #1a1f36;
}

.goal {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #6f7d92;
}

.music-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx;
  border-radius: 28rpx;
  background: #ffffff;
  box-shadow: 0 18rpx 40rpx rgba(18, 57, 112, 0.08);
  margin-bottom: 24rpx;
}

.music-left {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.music-icon {
  width: 48rpx;
  height: 48rpx;
}

.music-text {
  font-size: 28rpx;
  color: #1a1f36;
}

.music-arrow {
  font-size: 36rpx;
  color: rgba(26, 31, 54, 0.4);
}

.simple-icon {
  width: 72rpx;
  height: 72rpx;
}

.simple-label {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 500;
}

/* Ring overlay icons around the colored segments (outside the ring) */
.ring-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  pointer-events: none;
}

.ring-icons-frame {
  position: relative;
  width: 360rpx; /* match ring image size */
  height: 360rpx;
  overflow: visible; /* allow icons to extend outside */
}

.ring-icon {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 40rpx;
  height: 40rpx;
  opacity: 0.96;
}

/* Radial positions to place icons just outside the ring */
/* distance is slightly larger than ring radius (180rpx) */
.ring-icon-steps { /* 左上：运动 */
   transform: translate(-50%, -50%) rotate(210deg) translate(215rpx) rotate(-210deg);
 }
 .ring-icon-sleep { /* 右上：睡眠 */
   transform: translate(-50%, -50%) rotate(330deg) translate(215rpx) rotate(-330deg);
 }
 .ring-icon-heart { /* 左下：心率 */
   transform: translate(-50%, -50%) rotate(150deg) translate(215rpx) rotate(-150deg);
 }
 .ring-icon-sun { /* 右下：光照 */
   transform: translate(-50%, -50%) rotate(30deg) translate(215rpx) rotate(-30deg);
 }
</style>

<style>
.today-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 30rpx;
  margin-bottom: 24rpx;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 24rpx;
}
.today-title {
  font-size: 38rpx;
  font-weight: 600;
  color: #1a1f36;
}
.today-actions {
  display: flex;
  align-items: center;
  gap: 24rpx;
}
.name-switch {
  display: flex;
  align-items: center;
  position: relative;
  padding: 0;
  gap: 12rpx;
}
.active-name {
  font-size: 36rpx;
  font-weight: 600;
  color: #1a1f36;
  line-height: 36rpx; /* 保持与箭头高度一致，垂直居中 */
}
.caret {
  display: inline-flex;
  align-items: center;
  height: 36rpx; /* 与文本同高，确保垂直居中 */
  margin-left: 12rpx;
}
.caret::before {
  content: '';
  width: 0;
  height: 0;
  border-left: 10rpx solid transparent;
  border-right: 10rpx solid transparent;
  border-top: 12rpx solid #6f7d92; /* 下拉三角形 */
}
.checkin-btn {
  /* min-width: 140rpx; */
  width: fit-content;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 24rpx;
  background: #a3d977;
  color: #ffffff;
  font-size: 28rpx;
  padding: 0 24rpx;
}
.checkin-btn.checked {
  background: #98a1b2; /* muted gray-green when checked */
}
.checkin-btn::after {
  border: none;
}
.dropdown-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.05);
  z-index: 999;
}
.name-dropdown {
  position: absolute;
  left: 0;
  top: 100%;
  margin-top: 12rpx;
  /* 宽度自适应内容 */
  width: auto;
  display: inline-block;
  background: #fff;
  border: 1px solid #eee;
  border-radius: 18rpx;
  box-shadow: 0 12rpx 34rpx rgba(18,57,112,0.09);
  z-index: 1000;
}
.name-option {
  display: flex;
  align-items: center;
  flex-wrap: nowrap; /* 强制单行 */
  /* 内容靠左，不再左右拉开 */
  justify-content: flex-start;
  gap: 16rpx;
  white-space: nowrap; /* 避免换行，保证下拉宽度按最长项自适应 */
  padding: 22rpx 24rpx;
}
.name-option + .name-option {
  border-top: 1px solid #f2f2f2;
}
.option-name {
  font-size: 34rpx;
  color: #1a1f36;
  display: inline-block;
  white-space: nowrap;
  word-break: keep-all;
}
.option-device {
  font-size: 28rpx;
  color: #6f7d92;
  margin-left: 8rpx; /* 与姓名间距 */
  display: inline-block;
  white-space: nowrap;
  word-break: keep-all;
}
</style>
