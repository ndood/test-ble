<template>
  <scroll-view class="achievement-page" scroll-y>
    <view class="page-header">
      <text class="page-title">我的成就</text>
      <text class="today-text">今日 {{ todayText }}</text>
    </view>

    <view class="stats-row">
      <view class="stat-item">
        <image class="stat-icon" src="/static/ui/home/card-exercise.png" mode="aspectFit"></image>
        <view class="stat-info">
          <text class="stat-number">{{ totalDays }}</text>
          <text class="stat-label">累计打卡/天</text>
        </view>
      </view>
      <view class="stat-item">
        <image class="stat-icon" src="/static/ui/common/icon-achievement.png" mode="aspectFit"></image>
        <view class="stat-info">
          <text class="stat-number">{{ streakDays }}</text>
          <text class="stat-label">连续打卡/天</text>
        </view>
      </view>
    </view>

    <view class="calendar-card">
      <view class="calendar-header">
        <text class="nav-arrow" @tap="prevMonth">‹</text>
        <text class="month-title">{{ year }}年{{ month }}月</text>
        <text class="nav-arrow" @tap="nextMonth">›</text>
      </view>

      <view class="weekday-row">
        <text v-for="w in weekdays" :key="w" class="weekday">{{ w }}</text>
      </view>

      <view class="days-grid">
        <view v-for="d in gridDays" :key="d.key" class="day-cell" :class="dayClass(d)">
          <view class="day-content">
            <text class="day-num">{{ d.day > 0 ? d.day : '' }}</text>
            <text v-if="d.day>0 && d.isPast" class="mark" :class="{ pass: d.isChecked, miss: !d.isChecked }">{{ d.isChecked ? '✓' : '✗' }}</text>
          </view>
        </view>
      </view>
    </view>

    <view class="share-row">
      <view class="share-btn" @tap="shareNow">立即分享</view>
    </view>
    <!-- 用于生成分享图片的隐藏画布 -->
    <canvas canvas-id="shareCanvas" id="shareCanvas" class="share-canvas" :width="canvasW" :height="canvasH"></canvas>
  </scroll-view>
</template>

<script>
import { getStats } from '@/utils/checkin'
import { devicePropertyLog, devicePropertyLogMultiIndex } from '@/apis/module/device'
import bluetoothCurd from '@/utils/bluetoothCurd'
export default {
  data() {
    return {
      totalDays: 0,
      streakDays: 0,
      todayText: '',
      year: 0,
      month: 0,
      weekdays: ['日','一','二','三','四','五','六'],
      gridDays: [],
      historySet: new Set(),
      canvasW: 0,
      canvasH: 0,
      shareImagePath: ''
    }
  },
  created() {
    this.initCanvasSize()
    this.refresh()
  },
  onShow() {
    this.refresh()
  },

  methods: {
    initCanvasSize() {
      try {
        const w = uni.upx2px(750)
        const h = uni.upx2px(1100)
        this.canvasW = Math.round(w)
        this.canvasH = Math.round(h)
      } catch (e) {
        this.canvasW = 750
        this.canvasH = 1100
      }
    },
    async createSharePoster() {
       return new Promise((resolve, reject) => {
         try {
           const w = this.canvasW
           const h = this.canvasH
           const s = w / 750
           const ctx = uni.createCanvasContext('shareCanvas', this)
 
           // 背景
           ctx.setFillStyle('#EAF1FF')
           ctx.fillRect(0, 0, w, h)
 
           // 白色卡片区域
           const cardX = 20 * s
           const cardY = 20 * s
           const cardW = w - 40 * s
           const cardH = h - 40 * s
           ctx.setFillStyle('#FFFFFF')
           ctx.fillRect(cardX, cardY, cardW, cardH)
 
           // 标题与日期
           ctx.setFillStyle('#1A1F36')
           ctx.setFontSize(32 * s)
           ctx.fillText('我的成就', cardX + 24 * s, cardY + 48 * s)
           ctx.setFillStyle('#6F7D92')
           ctx.setFontSize(24 * s)
           ctx.fillText(`今日 ${this.todayText}`, cardX + cardW - 260 * s, cardY + 48 * s)
 
           // 统计
           ctx.setFillStyle('#1A1F36')
           ctx.setFontSize(28 * s)
           ctx.fillText(`累计打卡/天`, cardX + 24 * s, cardY + 96 * s)
           ctx.setFontSize(48 * s)
           ctx.fillText(String(this.totalDays), cardX + 24 * s, cardY + 148 * s)
 
           ctx.setFillStyle('#1A1F36')
           ctx.setFontSize(28 * s)
           ctx.fillText(`连续打卡/天`, cardX + cardW/2 + 24 * s, cardY + 96 * s)
           ctx.setFontSize(48 * s)
           ctx.fillText(String(this.streakDays), cardX + cardW/2 + 24 * s, cardY + 148 * s)
 
           // 日历标题
           ctx.setFillStyle('#1A1F36')
           ctx.setFontSize(28 * s)
           ctx.fillText(`${this.year}年${this.month}月`, cardX + 24 * s, cardY + 200 * s)
 
           // 星期标题
           const weekY = cardY + 240 * s
           const colW = (cardW - 24 * s) / 7
           const rowH = 80 * s
           ctx.setFillStyle('#6F7D92')
           ctx.setFontSize(22 * s)
           ;['日','一','二','三','四','五','六'].forEach((wname, i) => {
             ctx.fillText(wname, cardX + 24 * s + i * colW + 10 * s, weekY)
           })
 
           // 网格
           let startY = weekY + 16 * s
           this.gridDays.forEach((d, idx) => {
             const r = Math.floor(idx / 7)
             const c = idx % 7
             const x = cardX + 24 * s + c * colW
             const y = startY + r * rowH
             // 背景
             ctx.setFillStyle('#F7F9FD')
             ctx.fillRect(x + 2 * s, y + 6 * s, colW - 8 * s, rowH - 12 * s)
             if (d.day > 0) {
               ctx.setFillStyle('#1A1F36')
               ctx.setFontSize(26 * s)
               ctx.fillText(String(d.day), x + 10 * s, y + 36 * s)
               if (d.isPast) {
                 ctx.setFontSize(26 * s)
                 ctx.setFillStyle(d.isChecked ? '#30C997' : '#FF5C41')
                 ctx.fillText(d.isChecked ? '✓' : '✗', x + colW - 26 * s, y + rowH - 22 * s)
               }
               if (d.isToday) {
                 // 当天加描边
                 ctx.setStrokeStyle('#1F64FF')
                 ctx.setLineWidth(2 * s)
                 ctx.strokeRect(x + 2 * s, y + 6 * s, colW - 8 * s, rowH - 12 * s)
               }
             } else {
               // 非本月空格，降低透明度
               ctx.setGlobalAlpha(0.4)
               ctx.fillRect(x + 2 * s, y + 6 * s, colW - 8 * s, rowH - 12 * s)
               ctx.setGlobalAlpha(1)
             }
           })
 
           ctx.draw(false, () => {
             uni.canvasToTempFilePath({
               canvasId: 'shareCanvas',
               width: w,
               height: h,
               destWidth: w,
               destHeight: h,
               success: (res) => { resolve(res.tempFilePath) },
               fail: (err) => { reject(err) }
             }, this)
           })
         } catch (e) {
           reject(e)
         }
       })
     },

     async captureScreenshot() {
       return new Promise((resolve, reject) => {
         try {
           let webview
           const pages = (typeof getCurrentPages === 'function') ? getCurrentPages() : []
           if (pages && pages.length) {
             const last = pages[pages.length - 1]
             if (last && typeof last.$getAppWebview === 'function') {
               webview = last.$getAppWebview()
             }
           }
           if (!webview) {
             webview = (this.$scope && typeof this.$scope.$getAppWebview === 'function') ? this.$scope.$getAppWebview() : plus.webview.currentWebview()
           }
           const bitmap = new plus.nativeObj.Bitmap('achieveShot')
           webview.draw(bitmap, () => {
             const path = `_doc/achieve_share_${Date.now()}.jpg`
             bitmap.save(path, { overwrite: true, quality: 90 }, () => {
               try { bitmap.clear(); bitmap.dispose && bitmap.dispose() } catch(e) {}
               resolve(path)
             }, (err) => {
               try { bitmap.clear(); bitmap.dispose && bitmap.dispose() } catch(e) {}
               reject(err)
             })
           }, (err) => {
             try { bitmap.clear(); bitmap.dispose && bitmap.dispose() } catch(e) {}
             reject(err)
           })
         } catch (e) {
           reject(e)
         }
       })
     },
    refresh() {
      this.refreshFromCloud().catch(() => {
        const stats = getStats()
        this.totalDays = stats.totalDays
        this.streakDays = stats.streakDays

        const today = new Date()
        this.todayText = `${today.getFullYear()}年${String(today.getMonth()+1).padStart(2,'0')}月${String(today.getDate()).padStart(2,'0')}日`
        this.year = today.getFullYear()
        this.month = today.getMonth() + 1
        this.historySet = new Set(stats.history || [])
        this.computeGrid()
      })
    },
    getBleIdentity() {
      let pid = bluetoothCurd?.blueConfig?.productID || ''
      let dn = bluetoothCurd?.blueConfig?.deviceName || ''
      if (!dn) {
        try {
          const last = uni.getStorageSync('LAST_BLE_DEVICE')
          if (last && last.name) dn = String(last.name)
        } catch (e) {}
      }
      if (!pid) {
        pid = 'watch'
      }
      return { productID: String(pid || ''), deviceName: String(dn || '') }
    },
    formatYmd(ms) {
      const d = new Date(Number(ms))
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    },
    getRangeMs(days) {
      const end = Date.now()
      const start = end - Math.max(1, Number(days || 365)) * 24 * 60 * 60 * 1000
      return { start, end }
    },
    computeStreak(historySet) {
      let streak = 0
      let cur = new Date()
      while (true) {
        const ymd = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
        if (!historySet.has(ymd)) break
        streak += 1
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - 1)
      }
      return streak
    },
    async refreshFromCloud() {
      // 获取所有用户设备，使用批量查询API汇总打卡天数
      const allDevices = this.getAllDevices()
      console.log('[ACHIEVEMENT] 查询所有设备的打卡数据:', allDevices)

      if (allDevices.length === 0) {
        // 如果没有设备，尝试使用当前连接的设备
        const bleIdentity = this.getBleIdentity()
        if (bleIdentity.deviceName && bleIdentity.productID) {
          allDevices.push({
            deviceName: bleIdentity.deviceName,
            productID: bleIdentity.productID
          })
        }
      }

      if (allDevices.length === 0) throw new Error('no-device')

      const { start, end } = this.getRangeMs(365)

      // 构建批量查询请求，一次性查询所有设备的打卡数据
      const multiReq = {
        reqs: allDevices.map((device) => ({
          productID: device.productID,
          deviceName: device.deviceName,
          dataID: 'punch_card_flg',
          timeStart: String(start),
          timeEnd: String(end)
        })),
        self: true,
        hideLoading: true
      }

      console.log('[ACHIEVEMENT] 批量查询设备数:', allDevices.length)

      const aggregatedSet = new Set()

      try {
        const multiResp = await devicePropertyLogMultiIndex(multiReq)
        const lists = multiResp?.data?.data?.lists || multiResp?.data?.lists || []

        console.log('[ACHIEVEMENT] 批量查询返回结果数:', lists.length)

        // 汇总所有设备的打卡日期
        for (const list of lists) {
          if (Array.isArray(list)) {
            for (const it of list) {
              const ymd = this.formatYmd(it?.timestamp)
              if (ymd) aggregatedSet.add(ymd)
            }
          }
        }

        console.log('[ACHIEVEMENT] 汇总打卡日期数:', aggregatedSet.size)
      } catch (e) {
        console.log('[ACHIEVEMENT] 批量查询失败，回退到单个设备查询:', e)
        // 如果批量查询失败，回退到单个设备查询
        for (const device of allDevices) {
          try {
            const resp = await devicePropertyLog({
              productID: device.productID,
              deviceName: device.deviceName,
              dataID: 'punch_card_flg',
              timeStart: String(start),
              timeEnd: String(end),
              self: true,
              hideLoading: true
            })
            const list = resp?.data?.data?.list || resp?.data?.list || []
            for (const it of list) {
              const ymd = this.formatYmd(it?.timestamp)
              if (ymd) aggregatedSet.add(ymd)
            }
          } catch (e2) {
            console.log('[ACHIEVEMENT] 查询设备失败:', device.deviceName, e2)
          }
        }
      }

      const today = new Date()
      this.todayText = `${today.getFullYear()}年${String(today.getMonth()+1).padStart(2,'0')}月${String(today.getDate()).padStart(2,'0')}日`
      this.year = today.getFullYear()
      this.month = today.getMonth() + 1
      this.historySet = aggregatedSet
      this.totalDays = aggregatedSet.size
      this.streakDays = this.computeStreak(aggregatedSet)
      this.computeGrid()
      console.log('[ACHIEVEMENT] 汇总结果 - 总天数:', this.totalDays, '连续天数:', this.streakDays)
    },
    getAllDevices() {
      // 从存储获取所有用户设备
      try {
        // 优先使用新键名 MY_DEVICES_CACHED（兼容旧键名 MY_DEVICES）
        let myDevices = uni.getStorageSync('MY_DEVICES_CACHED') || []
        if (!Array.isArray(myDevices) || myDevices.length === 0) {
          myDevices = uni.getStorageSync('MY_DEVICES') || []
        }
        console.log('[ACHIEVEMENT] 设备列表原始数据:', JSON.stringify(myDevices))
        if (Array.isArray(myDevices) && myDevices.length > 0) {
          const mapped = myDevices.map((d) => ({
            deviceName: String(d?.name || d?.deviceName || '').trim(),
            productID: String(d?.productID || '').trim()
          })).filter((d) => d.deviceName && d.productID)
          console.log('[ACHIEVEMENT] 处理后的设备列表:', JSON.stringify(mapped))
          return mapped
        }
      } catch (e) {
        console.log('[ACHIEVEMENT] 获取设备列表失败', e)
      }
      return []
    },
    prevMonth() {
      const dt = new Date(this.year, this.month - 2, 1)
      this.year = dt.getFullYear()
      this.month = dt.getMonth() + 1
      this.computeGrid()
    },
    nextMonth() {
      const dt = new Date(this.year, this.month, 1)
      this.year = dt.getFullYear()
      this.month = dt.getMonth() + 1
      this.computeGrid()
    },
    computeGrid() {
      const y = this.year, m = this.month
      const firstDay = new Date(y, m - 1, 1)
      const startWeek = firstDay.getDay()
      const days = new Date(y, m, 0).getDate()
      const rows = 6, cols = 7
      const grid = []
      const now = new Date()

      for (let i = 0; i < rows * cols; i++) {
        const dayNum = i - startWeek + 1
        if (dayNum < 1 || dayNum > days) {
          grid.push({ key: `e-${i}`, day: -1, isPast: false, isToday: false, isChecked: false, inMonth: false })
        } else {
          const key = `${y}-${String(m).padStart(2,'0')}-${String(dayNum).padStart(2,'0')}`
          const cellDate = new Date(y, m - 1, dayNum)
          const isToday = now.getFullYear() === y && (now.getMonth() + 1) === m && now.getDate() === dayNum
          const isPast = cellDate <= now
          const isChecked = this.historySet.has(key)
          grid.push({ key, day: dayNum, isPast, isToday, isChecked, inMonth: true })
        }
      }
      this.gridDays = grid
    },
    dayClass(d) {
      const list = []
      if (d.inMonth) list.push('in-month')
      else list.push('out-month')
      if (d.isToday) list.push('today')
      if (d.isPast && d.day > 0) list.push('past')
      return list.join(' ')
    },
    async shareNow() {
      const text = `今日 ${this.todayText}\n累计打卡 ${this.totalDays} 天\n连续打卡 ${this.streakDays} 天`
      // #ifdef APP-PLUS
      try {
        if (plus && plus.share && typeof plus.share.sendWithSystem === 'function') {
          const path = await this.captureScreenshot()
          plus.share.sendWithSystem({
            type: 'image',
            pictures: [path]
          }, () => {
            // uni.showToast({ title: '已打开系统分享面板', icon: 'none' })
          }, (err) => {
            uni.showToast({ title: '分享失败，请稍后重试', icon: 'none' })
          })
          return
        }
      } catch (e) {}
      // #endif

      // #ifdef H5
      try {
        const path = await this.createSharePoster()
        if (path) {
          // H5 中打开新窗口预览图片
          window.open(path)
          uni.showToast({ title: '已生成分享图片', icon: 'success' })
          return
        }
      } catch (e) {}
      // #endif

      // 其它平台或不支持分享时，降级为复制文案
      try {
        uni.setClipboardData({
          data: text,
          success: () => { uni.showToast({ title: '已复制分享文案', icon: 'success' }) }
        })
      } catch (e) {
        uni.showToast({ title: '分享功能暂不可用', icon: 'none' })
      }
    }
  }
}
</script>

<style>
.achievement-page {
  padding: 40rpx 32rpx 120rpx;
  background-color: #F5F7FB;
  min-height: 100vh;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 16rpx;
}
.page-title {
  font-size: 36rpx;
  font-weight: 600;
  color: #1A1F36;
}
.today-text {
  font-size: 26rpx;
  color: #6F7D92;
}

.stats-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24rpx;
  border-radius: 24rpx;
  background: #FFFFFF;
  box-shadow: 0 16rpx 34rpx rgba(18, 57, 112, 0.08);
  margin-bottom: 24rpx;
}
.stat-item { display: flex; align-items: center; gap: 16rpx; }
.stat-icon { width: 44rpx; height: 44rpx; }
.stat-info { display: flex; flex-direction: column; }
.stat-number { font-size: 40rpx; font-weight: 700; color: #1A1F36; }
.stat-label { font-size: 22rpx; color: #6F7D92; }

.calendar-card {
  border-radius: 24rpx;
  background: #FFFFFF;
  box-shadow: 0 16rpx 34rpx rgba(18, 57, 112, 0.08);
  padding: 12rpx 16rpx 20rpx;
}
.calendar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 8rpx;
}
.month-title { font-size: 28rpx; color: #1A1F36; font-weight: 600; }
.nav-arrow { font-size: 36rpx; color: rgba(26,31,54,0.5); }

.weekday-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 8rpx;
  padding: 8rpx 0 12rpx;
}
.weekday { text-align: center; font-size: 22rpx; color: #6F7D92; }

.days-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6rpx;
}
.day-cell {
  position: relative;
  height: 80rpx;
  border-radius: 16rpx;
  background: #F7F9FD;
  display: flex;
  align-items: center;
  justify-content: center;
}
.day-cell.today { border: 2rpx solid #1F64FF; background: #EAF1FF; }
.day-cell.out-month { opacity: 0.4; }
.day-num { font-size: 26rpx; color: #1A1F36; }
/* 新增：包裹日期与标记的容器，纵向排列并居中 */
.day-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}
.mark {
  position: static;
  display: block;
  font-size: 24rpx;
  line-height: 1;
  margin-top: 8rpx;
  text-align: center;
}
.mark.pass { color: #30C997; }
.mark.miss { color: #FF5C41; }

.share-row {
  margin-top: 24rpx;
  display: flex;
  justify-content: flex-end;
  width: 100%;
  align-items: center;
}
.share-btn {
  width: 220rpx;
  height: 72rpx;
  line-height: 72rpx;
  border-radius: 24rpx;
  background: #A3D977;
  color: #FFFFFF;
  font-size: 28rpx;
  text-align: center;
  margin-left: auto; /* 强制按钮靠右 */
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* 隐藏用于生成分享图的画布 */
.share-canvas {
  position: absolute;
  left: -9999px;
  top: -9999px;
  width: 750rpx;
  height: 1100rpx;
  z-index: -1;
}
</style>