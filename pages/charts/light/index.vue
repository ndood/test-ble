<template>
  <view class="chart-page">
    <view class="card">
      <view class="card-header">
        <text class="card-title">{{ titleText }}</text>
        <text v-if="currentValue !== null" class="current-value">当前: {{ currentValue }} lux</text>
      </view>
      <canvas canvas-id="lightChart" class="chart-canvas"></canvas>
    </view>
  </view>
</template>

<script>
import UChartsLite from '../../../libs/ucharts/u-charts-lite.js'
import { loadChartPayload } from '../../../services/bleData'
import { safeUniOn } from '@/utils/safeUni.ts'
import bluetoothCurd from '@/utils/bluetoothCurd'
import { getDeviceSchemaDetail } from '@/apis/module/device'

export default {
  data() {
    return {
      cWidth: uni.upx2px(650),
      cHeight: uni.upx2px(600),
      selectedDate: '',
      currentValue: null
    }
  },
  computed: {
    titleText() {
      const today = this.formatDate(new Date())
      return this.selectedDate === today ? '当日' : this.selectedDate
    }
  },
  onLoad() {
    this.pickInitialDate()
  },
  created() {
    // 监听 BLE 日数据更新事件，实时刷新图表
    safeUniOn('bleDailyMetricsUpdated', this.handleBleMetricsEvent)
  },
  onReady() {
    // 先绘制空图表，避免空白
    const categories = this.defaultCategories()
    this.drawChart(categories, new Array(categories.length).fill(0))
    // 再异步加载数据
    this.refreshChart(this.selectedDate)
  },
  onNavigationBarButtonTap() {
    this.openDatePicker()
  },
  beforeDestroy() {
    try {
      uni.$off('bleDailyMetricsUpdated', this.handleBleMetricsEvent)
    } catch (err) {
      console.log('[CHART][light] detach bleDailyMetricsUpdated failed', err)
    }
  },
  methods: {
    formatDate(d) {
      const y = d.getFullYear()
      const m = ('0' + (d.getMonth() + 1)).slice(-2)
      const day = ('0' + d.getDate()).slice(-2)
      return `${y}-${m}-${day}`
    },
    // 将 YYYY-MM-DD 解析为本地时区的 Date，避免直接 new Date('YYYY-MM-DD') 的时区偏差
    parseLocalDate(str) {
      try {
        if (typeof str !== 'string') return new Date()
        const m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/)
        if (!m) return new Date()
        const y = Number(m[1])
        const mo = Number(m[2]) - 1
        const d = Number(m[3])
        return new Date(y, mo, d)
      } catch (_) {
        return new Date()
      }
    },
    pickInitialDate() {
      this.selectedDate = this.formatDate(new Date())
    },
    defaultCategories() {
      return Array.from({ length: 24 }, (_, idx) => `${String(idx).padStart(2, '0')}:00`)
    },
    sparsifyCategories(categories) {
      if (!Array.isArray(categories)) {
        return []
      }
      const length = categories.length
      if (!length) {
        return []
      }
      if (length !== 24) {
        const lastIdx = length - 1
        return categories.map((label, idx) => (idx === 0 || idx === lastIdx ? label : ''))
      }
      const marks = new Set([0, 6, 12, 18])
      const lastIdx = length - 1
      return categories.map((_, idx) => {
        if (idx === lastIdx) {
          return '24:00'
        }
        if (marks.has(idx)) {
          const markLabel = `${String(idx).padStart(2, '0')}:00`
          return markLabel
        }
        return ''
      })
    },
    normalizeHourlyValues(values, targetLength) {
      const baseLength = typeof targetLength === 'number' ? targetLength : (Array.isArray(values) ? values.length : 0)
      const now = new Date()
      const todayKey = this.formatDate(now)
      const selectedKey = this.selectedDate || todayKey
      const cutoffHour = selectedKey === todayKey ? now.getHours() : null
      const result = []
      for (let i = 0; i < baseLength; i++) {
        if (cutoffHour !== null && i > cutoffHour) {
          result.push(null)
          continue
        }
        const raw = Array.isArray(values) ? values[i] : undefined
        const num = Number(raw)
        result.push(Number.isFinite(num) ? num : null)
      }
      return result
    },
    handleBleMetricsEvent(payload) {
      try {
        if (!payload || payload.source !== 'cloud') {
          return
        }
        const date = payload.date || ''
        if (!date) return
        // 仅在当前选中日期更新时刷新图表
        const target = this.selectedDate || date
        if (date === target) {
          // 检查页面是否在前台，避免后台自动刷新导致 loading 一闪而逝
          const pages = getCurrentPages()
          const currentPage = pages[pages.length - 1]
          const isCurrentPage = currentPage && currentPage.route.includes('charts/light')

          if (isCurrentPage) {
            // 根据触发类型决定是否显示 loading
            const isManual = payload.trigger === 'manual'
            this.refreshChart(target, { showLoading: isManual })
          } else {
            console.log('[CHART][light] 页面不在前台，跳过自动刷新')
          }
        }
      } catch (err) {
        console.log('[CHART][light] handleBleMetricsEvent error', err)
      }
    },
    async refreshChart(dateKey, options = {}) {
      const target = dateKey || this.selectedDate
      const showLoading = options.showLoading !== false // 默认显示 loading
      console.log('[CHART][light] ========== 开始加载光照图表数据 ==========')
      console.log('[CHART][light] 目标日期:', target)
      console.log('[CHART][light] 是否显示 loading:', showLoading)

      // 检查设备标识
      try {
        const activeDevice = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
        console.log('[CHART][light] ACTIVE_DEVICE_FOR_TODAY:', activeDevice)
      } catch (e) {
        console.log('[CHART][light] 读取 ACTIVE_DEVICE_FOR_TODAY 失败:', e)
      }

      if (showLoading) {
        uni.showLoading({ title: '加载中...', mask: true })
      }
      try {
        console.log('[CHART][light] 调用 loadChartPayload...')
        const payload = await loadChartPayload(target, ['light'])
        console.log('[CHART][light] loadChartPayload 返回:', JSON.stringify(payload))

        const light = payload?.light
        console.log('[CHART][light] 解析后的 light 数据:', light)

        const categories = light?.categories?.length ? light.categories : this.defaultCategories()
        const values = Array.isArray(light?.values) && light.values.length
          ? light.values
          : new Array(categories.length).fill(0)

        console.log('[CHART][light] categories:', categories)
        console.log('[CHART][light] values:', values)
        console.log('[CHART][light] values 长度:', values.length)
        console.log('[CHART][light] values 是否全为0:', values.every(v => v === 0))

        console.log('[CHART][light] 开始绘制图表...')
        this.drawChart(categories, values)
        console.log('[CHART][light] 图表绘制完成')
      } catch (error) {
        console.log('[CHART][light] refreshChart failed', error)
        console.log('[CHART][light] 错误详情:', error?.message || error)
        const categories = this.defaultCategories()
        this.drawChart(categories, new Array(categories.length).fill(0))
        uni.showToast({ title: '无法获取光照数据', icon: 'none' })
      } finally {
        if (showLoading) {
          uni.hideLoading()
        }
      }
      console.log('[CHART][light] =======================================')
    },
    async drawChart(categories, values) {
      const ctx = uni.createCanvasContext('lightChart', this)
      const baseCategories = Array.isArray(categories) && categories.length
        ? categories
        : this.defaultCategories()
      const displayCategories = this.sparsifyCategories(baseCategories)
      const numericValues = this.normalizeHourlyValues(values, baseCategories.length)
      const validNumbers = numericValues.filter((v) => typeof v === 'number' && isFinite(v) && v !== null)
      const maxVal = validNumbers.length ? Math.max(...validNumbers) : 0
      const yMax = maxVal > 0 ? Math.ceil(maxVal * 1.2) : 10

      // 获取当前值：从设备最新状态获取（和今日面板一致）
      await this.fetchCurrentValue()

      const chart = new UChartsLite({
        context: ctx,
        width: this.cWidth,
        height: this.cHeight,
        type: 'line',
        categories: displayCategories,
        series: [{
          data: numericValues,
          color: '#E57952',
          pointColor: '#E57952',
          pointRadius: 3,
          showPoint: true
        }],
        yAxis: { min: 0, max: yMax, splitNumber: 5, format: v => Math.round(v) + ' lux' },
        xAxis: { disableGrid: false },
        padding: [40, 30, 60, 70]
      })
      chart.render()
    },
    async fetchCurrentValue() {
      try {
        // 获取当前连接的设备信息
        let productID = ''
        let deviceName = ''

        try {
          const activeDevice = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
          if (activeDevice && activeDevice.deviceName) {
            deviceName = String(activeDevice.deviceName || '').trim()
            productID = String(activeDevice.productID || 'watch').trim()
          }
        } catch (e) {}

        if (!deviceName || !productID) {
          const config = bluetoothCurd?.blueConfig || {}
          productID = config?.productID || ''
          deviceName = config?.deviceName || ''
          if (!productID) productID = 'watch'
        }

        if (!deviceName || !productID) {
          this.currentValue = null
          return
        }

        // 获取最新状态
        const resp = await getDeviceSchemaDetail({
          productID,
          deviceName,
          dataIDs: ['lux']
        })

        const latestList = Array.isArray(resp?.data?.list) ? resp.data.list : []
        const luxItem = latestList.find(item => item?.dataID === 'lux')

        if (luxItem) {
          const parsed = this.parseValueSafe(luxItem.value)
          const lx = Number(parsed?.value || parsed?.lux || luxItem.value || 0)
          // 光照值 0 是有效的（夜间或室内），过滤无效值 65535
          if (Number.isFinite(lx) && lx !== 65535 && lx >= 0) {
            this.currentValue = lx.toFixed(1)
          } else {
            this.currentValue = null
          }
        } else {
          this.currentValue = null
        }
      } catch (e) {
        console.log('[CHART][light] fetchCurrentValue error:', e)
        this.currentValue = null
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
    openDatePicker() {
      // 默认选中已选日期；若无则为今天
      const defaultDate = this.selectedDate ? this.parseLocalDate(this.selectedDate) : new Date()
      // #ifdef APP-PLUS
      plus.nativeUI.pickDate(
        (e) => {
          this.selectedDate = this.formatDate(e.date)
          this.refreshChart(this.selectedDate)
          uni.showToast({ title: `已切换到 ${this.selectedDate}`, icon: 'none' })
        },
        () => {},
        { title: '选择日期', date: defaultDate }
      )
      // #endif
      // #ifndef APP-PLUS
      uni.showToast({ title: '请在App端使用日期选择', icon: 'none' })
      // #endif
    }
  }
}
</script>

<style scoped>
.chart-page { padding: 40rpx 32rpx 120rpx; background-color: #F5F7FB; min-height: 100vh; }
.card { background: #fff; border-radius: 28rpx; box-shadow: 0 14rpx 36rpx rgba(18,57,112,0.09); padding: 28rpx; }
.card-header { display: flex; align-items: center; justify-content: center; gap: 16rpx; margin-bottom: 12rpx; }
.card-title { font-size: 50rpx; font-weight: 800; color: #111827; }
.current-value { font-size: 28rpx; font-weight: 500; color: #E57952; background: rgba(229, 121, 82, 0.1); padding: 8rpx 16rpx; border-radius: 16rpx; }
.chart-canvas { width: 650rpx; height: 600rpx; display: block; margin: 8rpx auto 0; }
</style>
