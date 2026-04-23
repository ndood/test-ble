<template>
  <view class="chart-page">
    <view class="card">
      <text class="card-title">{{ titleText }}</text>
      <canvas canvas-id="sleepChart" class="chart-canvas"></canvas>
    </view>
  </view>
</template>

<script>
import UChartsLite from '../../../libs/ucharts/u-charts-lite.js'
import { devicePropertyLog } from '@/apis/module/device'
import { getSleepRangeForDays, sumSleepMinutesByDay } from '../../../services/bleData'
import bluetoothCurd from '@/utils/bluetoothCurd'
import { safeUniOn } from '@/utils/safeUni.ts'
import { isDeviceDeleted } from '@/services/bleData'

export default {
  data() {
    return {
      cWidth: uni.upx2px(650),
      cHeight: uni.upx2px(600),
      selectedDate: ''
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
    const categories = this.weekCategories()
    this.drawChart(categories, new Array(7).fill(0), this.highlightWeekdayIndex(this.selectedDate))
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
      console.log('[CHART][sleep] detach bleDailyMetricsUpdated failed', err)
    }
  },
  methods: {
    formatDate(d) {
      const y = d.getFullYear()
      const m = ('0' + (d.getMonth() + 1)).slice(-2)
      const day = ('0' + d.getDate()).slice(-2)
      return `${y}-${m}-${day}`
    },
    getBleIdentity() {
      try {
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
        if (active && active.deviceName) {
          return { productID: 'watch', deviceName: String(active.deviceName) }
        }
      } catch (_) {}
      let pid = bluetoothCurd?.blueConfig?.productID || ''
      let dn = bluetoothCurd?.blueConfig?.deviceName || ''
      if (!dn) {
        try {
          const last = uni.getStorageSync('LAST_BLE_DEVICE')
          if (last && last.name) dn = String(last.name)
        } catch (e) {}
      }
      if (!pid) pid = 'watch'
      return { productID: String(pid || ''), deviceName: String(dn || '') }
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
    // —— 改成一周视图（周一到周日） ——
    weekCategories() {
      return ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
    },
    // 获取所选日期所在周的起止日期（周一为一周的开始）
    getWeekRange(dateStr) {
      const d = new Date(dateStr)
      const day = d.getDay() === 0 ? 7 : d.getDay()
      const start = new Date(d)
      start.setDate(d.getDate() - (day - 1))
      const end = new Date(start)
      end.setDate(start.getDate() + 6)
      const fmt = (dd) => this.formatDate(dd)
      return { start: fmt(start), end: fmt(end), startDate: start, endDate: end }
    },
    // 高亮索引：周一为0
    highlightWeekdayIndex(dateKey) {
      const d = new Date(dateKey)
      const day = d.getDay()
      return day === 0 ? 6 : day - 1
    },
    handleBleMetricsEvent(payload) {
      try {
        if (!payload || payload.source !== 'cloud') {
          return
        }
        const date = payload.date || ''
        if (!date) return
        // 当前视图为”周”，若更新日期在所选周内则刷新
        const { start, end } = this.getWeekRange(this.selectedDate || date)
        if (date >= start && date <= end) {
          // 检查页面是否在前台
          const pages = getCurrentPages()
          const currentPage = pages[pages.length - 1]
          const isCurrentPage = currentPage && currentPage.route.includes('charts/sleep')

          if (isCurrentPage) {
            // 根据触发类型决定是否显示 loading
            const isManual = payload.trigger === 'manual'
            this.refreshChart(this.selectedDate || date, { showLoading: isManual })
          } else {
            console.log('[CHART][sleep] 页面不在前台，跳过自动刷新')
          }
        }
      } catch (err) {
        console.log('[CHART][sleep] handleBleMetricsEvent error', err)
      }
    },
    async refreshChart(dateKey, options = {}) {
      const target = dateKey || this.selectedDate
      const showLoading = options.showLoading !== false // 默认显示 loading
      if (showLoading) {
        uni.showLoading({ title: '加载中...', mask: true })
      }
      try {
        // 云端属性日志：一周睡眠分钟（按配置的睡眠日开始小时累加），转换成小时
        const { start, end, startDate } = this.getWeekRange(target)
        const { startMs, endMs, apiEndMs } = getSleepRangeForDays(start, end)
        const { productID, deviceName } = this.getBleIdentity()
        const categories = this.weekCategories()
        const valuesMinutes = new Array(7).fill(0)
        if (productID && deviceName) {
          // 检查设备是否已删除
          if (isDeviceDeleted(deviceName)) {
            console.log('[CHART][sleep] 设备已删除，跳过数据获取:', deviceName)
          } else {
          try {
            const resp = await devicePropertyLog({
              productID,
              deviceName,
              dataID: 'sleep_time',
              timeStart: String(startMs),
              timeEnd: String(apiEndMs),
              self: true,
              hideLoading: true
            })
            const list = Array.isArray(resp?.data?.list) ? resp.data.list : []
            const totals = sumSleepMinutesByDay(list, startMs, endMs)
            const cur = new Date(startDate)
            for (let i = 0; i < 7; i++) {
              const key = this.formatDate(cur)
              valuesMinutes[i] = Math.max(0, Math.round(Number(totals[key] || 0)))
              cur.setDate(cur.getDate() + 1)
            }
          } catch (err) {
            console.warn('[CHART][sleep] cloud fetch failed', err)
          }
          }
        }
        const valuesHours = valuesMinutes.map((m) => {
          const hours = Number(((m || 0) / 60).toFixed(1))
          if (!Number.isFinite(hours)) return 0
          return Math.min(15, hours)
        })
        this.drawChart(categories, valuesHours, this.highlightWeekdayIndex(target))
      } catch (error) {
        console.log('[CHART][sleep] refreshChart failed', error)
        const categories = this.weekCategories()
        this.drawChart(categories, new Array(7).fill(0), this.highlightWeekdayIndex(target))
      } finally {
        if (showLoading) {
          uni.hideLoading()
        }
      }
    },
    drawChart(categories, values, highlightIndex) {
      const ctx = uni.createCanvasContext('sleepChart', this)
      const displayCategories = categories
      const todayKey = this.formatDate(new Date())
      const { start, end } = this.getWeekRange(this.selectedDate || todayKey)
      const todayInRange = todayKey >= start && todayKey <= end
      const todayIdx = todayInRange ? this.highlightWeekdayIndex(todayKey) : -1
      const numericOrNull = (Array.isArray(values) ? values : []).map(v => (typeof v === 'number' && isFinite(v) ? v : null))
      const maskedValues = numericOrNull.map((v, i) => (todayInRange && i > todayIdx ? null : v))
      const barColors = categories.map((_, i) => {
        if (todayInRange && i > todayIdx) return 'transparent'
        return i === highlightIndex ? '#3B82F6' : '#4C9AFF'
      })
      const finiteVals = maskedValues.filter(v => typeof v === 'number' && isFinite(v))
      const dataMax = Math.max(...finiteVals, 0)
      const yMaxBase = 12
      const yMaxCap = 15
      const yMax = dataMax > 0 ? Math.max(Math.min(Math.ceil(dataMax * 1.2), yMaxCap), yMaxBase) : yMaxBase
      const splits = 6
      const yAxisConf = { min: 0, max: yMax, splitNumber: splits, format: v => `${Math.round(v)}h` }

      const chart = new UChartsLite({
        context: ctx,
        width: this.cWidth,
        height: this.cHeight,
        type: 'column',
        categories: displayCategories,
        series: [{
          data: maskedValues,
          color: '#4C9AFF',
          barColors
        }],
        yAxis: yAxisConf,
        xAxis: { disableGrid: false },
        padding: [40, 30, 60, 70]
      })
      chart.render()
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
.card-title { font-size: 50rpx; font-weight: 800; color: #111827; text-align: center; display: block; margin-bottom: 12rpx; }
.chart-canvas { width: 650rpx; height: 600rpx; display: block; margin: 8rpx auto 0; }
</style>
    
