<template>
  <scroll-view class="profile-page" scroll-y>
    <view class="user-card" @tap="goUserPage">
      <view class="user-avatar">
        <image
          class="avatar-icon"
          :src="displayAvatar"
          mode="aspectFill"
        ></image>
      </view>
      <view class="user-info">
        <text class="user-name">{{ displayName }}</text>
        <text class="user-id">{{ displayPhone }}</text>
      </view>
    </view>

    <view class="menu-card">
      <view class="menu-item" @tap="goProfileInfo">
        <view class="menu-left">
          <image
            class="menu-icon"
            src="/static/ui/common/icon-profile.png"
            mode="aspectFit"
          ></image>
          <text class="menu-text">个人资料</text>
        </view>
        <text class="arrow">›</text>
      </view>
      <view class="divider"></view>
      <view class="menu-item" @tap="showAchievement">
        <view class="menu-left">
          <image
            class="menu-icon"
            src="/static/ui/common/icon-achievement.png"
            mode="aspectFit"
          ></image>
          <text class="menu-text">我的成就</text>
        </view>
        <view class="menu-right">
          <text class="highlight-text">{{ achievementDays }}天</text>
          <text class="arrow">›</text>
        </view>
      </view>
      <view class="divider"></view>
      <view class="menu-item" @tap="goSettings">
        <view class="menu-left">
          <image
            class="menu-icon"
            src="/static/ui/common/icon-settings.png"
            mode="aspectFit"
          ></image>
          <text class="menu-text">设置</text>
        </view>
        <text class="arrow">›</text>
      </view>
      <view class="divider"></view>
      <view class="menu-item" @tap="contactSupport">
        <view class="menu-left">
          <image
            class="menu-icon"
            src="/static/ui/common/icon-help.png"
            mode="aspectFit"
          ></image>
          <text class="menu-text">帮助与客服</text>
        </view>
        <text class="arrow">›</text>
      </view>
      <template v-if="debug">
        <view class="divider"></view>
        <view class="menu-item" @tap="goDebugPage">
          <view class="menu-left">
            <image
              class="menu-icon"
              src="/static/ui/common/icon-settings.png"
              mode="aspectFit"
            ></image>
            <text class="menu-text">调试工具</text>
          </view>
          <text class="arrow">›</text>
        </view>
        <view class="divider"></view>
        <view class="menu-item" @tap="handleClearCache">
          <view class="menu-left">
            <image
              class="menu-icon"
              src="/static/ui/common/icon-settings.png"
              mode="aspectFit"
            ></image>
            <text class="menu-text">清除缓存</text>
          </view>
          <text class="arrow">›</text>
        </view>
      </template>
    </view>
  </scroll-view>
</template>

<script>
import { getStats } from '@/utils/checkin'
import { ensureUserInfo, getStoredUserInfo } from '@/services/session.ts'
import { ensureFullUrl } from '@/utils/image.ts'
import { devicePropertyLog, devicePropertyLogMultiIndex } from '@/apis/module/device'
import bluetoothCurd from '@/utils/bluetoothCurd'
export default {
  data() {
    return {
      user: {
        userName: '',
        nickName: '',
        phone: ''
      },
      achievementDays: 0,
      debug: true  // 启用调试模式，显示调试工具入口
    }
  },
  computed: {
    displayName() {
      const u = this.user || {}
      return u.nickName || u.nickname || u.realname || '未登录'
    },
    displayPhone() {
      const u = this.user || {}
      return u.phone || '未绑定手机号'
    },
    displayAvatar() {
      const u = this.user || {}
      const src = String(u.headImg || '').trim()
      if (!src) return '/static/ui/common/md-account.png'
      return ensureFullUrl(src)
    }
  },
  created() {
    this.loadUser()
    this.refreshAchievement()
  },
  onShow() {
    // 返回页面后确保数据刷新
    this.loadUser()
    this.refreshAchievement()
  },
  methods: {
    async loadUser() {
      let info = null
      try {
        info = await ensureUserInfo({ force: true })
      } catch (e) {}
      if (!info) {
        info = getStoredUserInfo()
      }
      if (
        !info &&
        this.$mixin &&
        this.$mixin.methods &&
        typeof this.$mixin.methods.getVuexData === 'function'
      ) {
        info = this.$mixin.methods.getVuexData('userInfo')
      }
      this.user = Object.assign({}, this.user, info || {})
    },
    refreshAchievement() {
      this.refreshAchievementFromCloud().catch(() => {
        const stats = getStats()
        this.achievementDays = stats.totalDays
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
        const ymd = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(cur.getDate()).padStart(2, '0')}`
        if (!historySet.has(ymd)) break
        streak += 1
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - 1)
      }
      return streak
    },
    async refreshAchievementFromCloud() {
      // 获取所有用户设备，使用批量查询API汇总打卡天数
      const allDevices = this.getAllDevices()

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

      const aggregatedSet = new Set()

      try {
        const multiResp = await devicePropertyLogMultiIndex(multiReq)
        const lists = multiResp?.data?.data?.lists || multiResp?.data?.lists || []

        // 汇总所有设备的打卡日期
        for (const list of lists) {
          if (Array.isArray(list)) {
            for (const it of list) {
              const ymd = this.formatYmd(it?.timestamp)
              if (ymd) aggregatedSet.add(ymd)
            }
          }
        }
      } catch (e) {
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
            console.log('[PROFILE] 查询设备失败:', device.deviceName, e2)
          }
        }
      }

      this.achievementDays = aggregatedSet.size
      return this.achievementDays
    },
    getAllDevices() {
      // 从存储获取所有用户设备
      try {
        // 优先使用新键名 MY_DEVICES_CACHED（兼容旧键名 MY_DEVICES）
        let myDevices = uni.getStorageSync('MY_DEVICES_CACHED') || []
        if (!Array.isArray(myDevices) || myDevices.length === 0) {
          myDevices = uni.getStorageSync('MY_DEVICES') || []
        }
        if (Array.isArray(myDevices) && myDevices.length > 0) {
          const mapped = myDevices.map((d) => ({
            deviceName: String(d?.name || d?.deviceName || '').trim(),
            productID: String(d?.productID || '').trim()
          })).filter((d) => d.deviceName && d.productID)
          return mapped
        }
      } catch (e) {
        console.log('[PROFILE] 获取设备列表失败', e)
      }
      return []
    },
    goUserPage() {
      uni.navigateTo({
        url: '/pages/profile/user/index'
      })
    },
    goProfileInfo() {
      uni.navigateTo({
        url: '/pages/profile/info/index'
      })
    },
    goSettings() {
      uni.navigateTo({
        url: '/pages/profile/settings/index'
      })
    },
    showAchievement() {
      uni.navigateTo({
        url: '/pages/profile/achievement/index'
      })
    },
    contactSupport() {
      uni.showToast({
        title: '稍后将为你接入客服',
        icon: 'none'
      })
    },
    goDebugPage() {
      uni.navigateTo({
        url: '/pages/debug/index'
      })
    },
    handleClearCache() {
      uni.showModal({
        title: '清除缓存',
        content: '仅清除非登录相关缓存，不影响登录状态。是否继续？',
        confirmText: '清除',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm) return
          uni.showLoading({ title: '清理中...', mask: true })
          try {
            const info = uni.getStorageInfoSync() || {}
            const keys = Array.isArray(info.keys) ? info.keys : []
            const keep = new Set(['mingData'])
            keys.forEach((k) => {
              if (!keep.has(k)) {
                try {
                  uni.removeStorageSync(k)
                } catch (e) {}
              }
            })
          } catch (e) {}
          // #ifdef APP-PLUS
          try {
            if (
              typeof plus !== 'undefined' &&
              plus.cache &&
              typeof plus.cache.clear === 'function'
            ) {
              plus.cache.clear()
            }
          } catch (e) {}
          // #endif
          uni.hideLoading()
          uni.showToast({ title: '清理完成', icon: 'success' })
        }
      })
    }
  }
}
</script>

<style>
.profile-page {
  padding: 40rpx 32rpx 120rpx;
  background-color: #f8f9fb;
  min-height: 100vh;
}

.page-title {
  font-size: 38rpx;
  font-weight: 600;
  color: #1a1f36;
  margin-bottom: 32rpx;
}

.user-card {
  display: flex;
  align-items: center;
  padding: 36rpx 32rpx;
  border-radius: 28rpx;
  background-color: #ffffff;
  box-shadow: 0 10rpx 26rpx rgba(18, 57, 112, 0.06);
  margin-bottom: 32rpx;
}

.user-avatar {
  border-radius: 48rpx;
  margin-right: 24rpx;
}

.avatar-icon {
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
}

.user-info {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  flex: 1;
}

.user-name {
  font-size: 32rpx;
  color: #1a1f36;
  font-weight: 600;
}

.user-id {
  font-size: 26rpx;
  color: #6f7d92;
}

.menu-card {
  border-radius: 28rpx;
  background-color: #ffffff;
  box-shadow: 0 10rpx 26rpx rgba(18, 57, 112, 0.06);
  padding-left: 32rpx;
}

.menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 32rpx 28rpx 0;
}

.menu-left {
  display: flex;
  align-items: center;
  gap: 24rpx;
}

.menu-icon {
  width: 44rpx;
  height: 44rpx;
}

.menu-text {
  font-size: 30rpx;
  color: #1a1f36;
}

.menu-right {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.highlight-text {
  font-size: 28rpx;
  color: #3478f6;
}

.divider {
  height: 2rpx;
  background: rgba(15, 35, 64, 0.06);
  margin-left: 0;
}

.arrow {
  font-size: 36rpx;
  color: rgba(26, 31, 54, 0.4);
  line-height: 1;
}
</style>
