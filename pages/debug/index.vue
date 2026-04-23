<template>
  <scroll-view class="debug-page" scroll-y>
    <!-- 头部 -->
    <view class="debug-header">
      <text class="debug-title">调试工具</text>
      <text class="debug-subtitle">开发者调试功能集合</text>
    </view>

    <!-- 蓝牙调试 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">📡 蓝牙调试</text>
      </view>

      <view class="debug-btn primary" @tap="printBleStatus">
        <text class="btn-text">打印连接状态</text>
        <text class="btn-desc">查看蓝牙连接、MTU、设备信息等</text>
      </view>

      <view class="debug-btn primary" @tap="printCollectedLogs">
        <text class="btn-text">打印蓝牙日志</text>
        <text class="btn-desc">查看缓存的蓝牙通信日志</text>
      </view>
    </view>

    <!-- BLE设备原子操作 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">🔧 BLE设备原子操作</text>
      </view>

      <!-- 扫描设备 -->
      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">扫描设备</text>
          <text :class="bleScanStatus.scanning ? 'status-badge scanning' : 'status-badge idle'">
            {{ bleScanStatus.scanning ? '扫描中...' : '空闲' }}
          </text>
        </view>
        <view class="info-row" style="margin-bottom: 8rpx;">
          <text class="info-label">已发现设备</text>
          <text class="info-value">{{ bleScanStatus.discoveredCount }} 个</text>
        </view>
      </view>

      <view class="debug-btn success" @tap="bleStartScan" :class="{ disabled: bleScanStatus.scanning }">
        <text class="btn-text">开始扫描</text>
        <text class="btn-desc">扫描附近的BLE设备（10秒超时）</text>
      </view>

      <view class="debug-btn warning" @tap="bleStopScan" :class="{ disabled: !bleScanStatus.scanning }">
        <text class="btn-text">停止扫描</text>
        <text class="btn-desc">手动停止设备扫描</text>
      </view>

      <!-- 设备列表 -->
      <view class="info-card" style="margin-bottom: 16rpx; margin-top: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">发现的设备列表</text>
          <text class="info-value">{{ bleDeviceList.length }} 个</text>
        </view>
        <view v-if="bleDeviceList.length === 0" class="empty-state">
          <text class="empty-text">暂无设备，请先扫描</text>
        </view>
        <view v-for="(device, index) in bleDeviceList" :key="index" class="device-item">
          <view class="device-info-row">
            <text class="device-name">{{ device.name || device.localName || '未命名设备' }}</text>
            <text class="device-signal" :class="getSignalClass(device.RSSI)">📶 {{ device.RSSI }} dBm</text>
          </view>
          <view class="device-info-row">
            <text class="device-id">{{ device.deviceId }}</text>
          </view>
          <view class="device-actions">
            <view class="device-btn primary" @tap="bleConnectDevice(device)">
              <text class="device-btn-text">连接</text>
            </view>
            <view class="device-btn info" @tap="bleShowDeviceDetails(device)">
              <text class="device-btn-text">详情</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 连接管理 -->
      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">连接状态</text>
          <text :class="bleConnectionStatus.connected ? 'status-badge connected' : 'status-badge disconnected'">
            {{ bleConnectionStatus.connected ? '已连接' : '未连接' }}
          </text>
        </view>
        <view v-if="bleConnectionStatus.connected" class="info-row" style="margin-bottom: 8rpx;">
          <text class="info-label">设备名称</text>
          <text class="info-value">{{ bleConnectionStatus.deviceName }}</text>
        </view>
        <view v-if="bleConnectionStatus.connected" class="info-row" style="margin-bottom: 8rpx;">
          <text class="info-label">设备地址</text>
          <text class="info-value">{{ bleConnectionStatus.deviceId }}</text>
        </view>
        <view v-if="bleConnectionStatus.connected" class="info-row">
          <text class="info-label">MTU大小</text>
          <text class="info-value">{{ bleConnectionStatus.mtu }} bytes</text>
        </view>
      </view>

      <view v-if="bleConnectionStatus.connected" class="debug-btn error" @tap="bleDisconnectDevice">
        <text class="btn-text">断开连接</text>
        <text class="btn-desc">断开当前BLE设备连接</text>
      </view>
    </view>

    <!-- 固件升级调试 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">🔄 固件升级</text>
      </view>

      <view class="debug-btn success" @tap="triggerReportInfo">
        <text class="btn-text">手动比较版本</text>
        <text class="btn-desc">获取本地版本并对比云端版本</text>
      </view>

      <view class="debug-btn success" @tap="debugFetchCloudVersion">
        <text class="btn-text">获取云端版本号</text>
        <text class="btn-desc">查询云端最新固件版本</text>
      </view>

      <view class="debug-btn success" @tap="debugToastCloudFilePath">
        <text class="btn-text">显示固件下载地址</text>
        <text class="btn-desc">获取云端固件的 filePath 地址</text>
      </view>

      <view class="debug-btn success" @tap="debugDownloadFirmware">
        <text class="btn-text">手动下载固件</text>
        <text class="btn-desc">调用固件下载接口（不升级）</text>
      </view>
    </view>

    <!-- 数据上报调试 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">📊 数据上报</text>
      </view>

      <!-- 上报用户信息配置 -->
      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">上报用户信息</text>
          <text style="font-size: 24rpx; color: #999;">请填写用于上报的用户信息</text>
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">用户ID</text>
          <input class="info-input" v-model="deviceUserInfo.id" placeholder="请输入用户ID" style="flex: 1; text-align: right;" />
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">用户名</text>
          <input class="info-input" v-model="deviceUserInfo.name" placeholder="请输入用户名" style="flex: 1; text-align: right;" />
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">手机号</text>
          <input class="info-input" v-model="deviceUserInfo.phone" placeholder="请输入手机号" type="number" style="flex: 1; text-align: right;" />
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">性别</text>
          <picker mode="selector" :range="['男', '女']" :value="deviceUserInfo.sex === 1 ? 0 : deviceUserInfo.sex === 2 ? 1 : -1" @change="onSexChange" style="flex: 1; text-align: right;">
            <view class="picker-value">{{ deviceUserInfo.sex === 1 ? '男' : deviceUserInfo.sex === 2 ? '女' : '请选择性别' }}</view>
          </picker>
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">生日</text>
          <picker mode="date" :value="deviceUserInfo.birthDate" @change="onBirthDateChange" style="flex: 1; text-align: right;">
            <view class="picker-value">{{ deviceUserInfo.birthDate || '请选择日期' }}</view>
          </picker>
        </view>
        <view class="info-row" style="margin-bottom: 12rpx;">
          <text class="info-label" style="width: 140rpx;">出生时间</text>
          <picker mode="time" :value="deviceUserInfo.birthTime" @change="onBirthTimeChange" style="flex: 1; text-align: right;">
            <view class="picker-value">{{ deviceUserInfo.birthTime || '请选择时间' }}</view>
          </picker>
        </view>
        <view class="info-row">
          <text class="info-label" style="width: 140rpx;">民族</text>
          <input class="info-input" v-model="deviceUserInfo.nation" placeholder="如：汉族" style="flex: 1; text-align: right;" />
        </view>
      </view>

      <view class="debug-btn warning" @tap="debugReportUserInfo">
        <text class="btn-text">上报用户信息（表单）</text>
        <text class="btn-desc">使用上方表单填写的用户信息上报到云端</text>
      </view>

      <view class="debug-btn success" @tap="debugReportUserInfoFromStore">
        <text class="btn-text">上报用户信息（登录）</text>
        <text class="btn-desc">使用当前登录用户的真实信息上报到云端</text>
      </view>

      <view class="debug-btn warning" @tap="debugSimulateReport">
        <text class="btn-text">模拟单条上报</text>
        <text class="btn-desc">使用固定设备ID模拟单条数据上报</text>
      </view>

      <view class="debug-btn warning" @tap="debugBatchReport">
        <text class="btn-text">模拟批量上报（自定义条数）</text>
        <text class="btn-desc">模拟设备采集后批量上报，每条数据有波动，可输入1-1000条</text>
      </view>

      <view class="debug-btn warning" @tap="debugShowCalculatedMetrics">
        <text class="btn-text">查看本地指标</text>
        <text class="btn-desc">显示本地计算的步数/心率/光照等</text>
      </view>
    </view>

    <!-- 系统功能调试 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">⚙️ 系统功能</text>
      </view>

      <view class="debug-btn info" @tap="debugStartKeepAlive">
        <text class="btn-text">申请常驻通知</text>
        <text class="btn-desc">测试后台保活通知权限</text>
      </view>

      <view class="debug-btn info" @tap="debugTriggerReminder">
        <text class="btn-text">触发连接提醒</text>
        <text class="btn-desc">测试24小时未连接提醒</text>
      </view>

      <view class="debug-btn info" @tap="handleClearCache">
        <text class="btn-text">清除缓存</text>
        <text class="btn-desc">清除本地缓存数据</text>
      </view>
    </view>

    <!-- 本地存储查看 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">📦 本地存储查看 (uni.storage)</text>
      </view>

      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">存储统计</text>
          <text class="info-value">{{ storageStats.totalKeys }} 个键</text>
        </view>
        <view class="info-row">
          <text class="info-label">占用空间</text>
          <text class="info-value">{{ storageStats.currentSize }} KB</text>
        </view>
      </view>

      <view class="debug-btn primary" @tap="viewAllStorage">
        <text class="btn-text">查看所有存储</text>
        <text class="btn-desc">显示所有本地存储的键值对</text>
      </view>

      <view class="debug-btn success" @tap="viewStorageByPrefix">
        <text class="btn-text">按前缀查看</text>
        <text class="btn-desc">输入前缀过滤显示存储键（如：BLE_, DEBUG）</text>
      </view>

      <view class="debug-btn warning" @tap="searchStorage">
        <text class="btn-text">搜索存储</text>
        <text class="btn-desc">按关键词搜索存储的键或值</text>
      </view>
    </view>

    <!-- SQLite 待上报数据统计 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">🗄️ SQLite 待上报数据统计</text>
      </view>

      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label" style="font-weight: 600;">总数据量</text>
          <text class="info-value">{{ sqliteStats.total }} 条</text>
        </view>
        <view class="info-row" style="padding-bottom: 12rpx; margin-bottom: 12rpx; border-bottom: 1rpx solid #f0f0f0;">
          <text class="info-label">批次数量</text>
          <text class="info-value">{{ sqliteStats.batchCount }} 个</text>
        </view>
        <view class="info-row">
          <text class="info-label">最早数据</text>
          <text class="info-value">{{ sqliteStats.earliestTime || '无' }}</text>
        </view>
      </view>

      <view class="debug-btn primary" @tap="viewSqliteStats">
        <text class="btn-text">刷新统计</text>
        <text class="btn-desc">重新查询 SQLite 统计信息</text>
      </view>

      <view class="debug-btn warning" @tap="viewSqliteByBatch">
        <text class="btn-text">按批次查看</text>
        <text class="btn-desc">显示每个批次的数据详情</text>
      </view>

      <view class="debug-btn error" @tap="clearSqliteData">
        <text class="btn-text">清空数据</text>
        <text class="btn-desc">清空所有待上报数据（谨慎操作）</text>
      </view>
    </view>

    <!-- 今日页调试 -->
    <view class="debug-section">
      <view class="section-title">
        <text class="title-text">📅 今日页调试</text>
      </view>

      <view class="info-card" style="margin-bottom: 16rpx;">
        <view class="info-row" style="margin-bottom: 8rpx;">
          <text class="info-label">当前设备</text>
          <text class="info-value">{{ todayDebug.deviceName || '未连接' }}</text>
        </view>
        <view class="info-row" style="margin-bottom: 8rpx;">
          <text class="info-label">ProductID</text>
          <text class="info-value">{{ todayDebug.productID || '-' }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">状态</text>
          <text class="info-value">{{ todayDebug.status }}</text>
        </view>
      </view>

      <view class="debug-btn primary" @tap="todayRefreshCloud">
        <text class="btn-text">🔄 刷新云端数据</text>
        <text class="btn-desc">从云端获取今日最新数据</text>
      </view>

      <view class="debug-btn success" @tap="todayCheckSqlite">
        <text class="btn-text">📊 检查SQLite</text>
        <text class="btn-desc">查看本地待上报数据量</text>
      </view>

      <view class="debug-btn warning" @tap="todayForceSync">
        <text class="btn-text">⚡ 强制上报SQLite</text>
        <text class="btn-desc">立即上报所有本地数据到云端</text>
      </view>

      <view class="debug-btn info" @tap="todayQueryCloud">
        <text class="btn-text">🌐 查询云端原始数据</text>
        <text class="btn-desc">查看云端存储的所有今日数据</text>
      </view>
    </view>

    <!-- 测试结果 -->
    <view class="debug-section" v-if="testResult">
      <view class="section-title">
        <text class="title-text">📋 操作结果</text>
      </view>
      <view class="result-card" :class="testResult.success ? 'success' : 'error'">
        <text class="result-icon">{{ testResult.success ? '✅' : '❌' }}</text>
        <text class="result-message">{{ testResult.message }}</text>
        <view class="result-details" v-if="testResult.details">
          <text class="details-text">{{ testResult.details }}</text>
        </view>
      </view>
    </view>

    <!-- 底部说明 -->
    <view class="debug-footer">
      <text class="footer-text">调试功能仅供开发测试使用</text>
    </view>

    <!-- 存储查看弹窗 -->
    <view v-if="storageModalVisible" class="storage-modal-mask" @tap="closeStorageModal">
      <view class="storage-modal" @tap.stop>
        <view class="storage-modal-header">
          <text class="storage-modal-title">{{ storageModalTitle }}</text>
          <text class="storage-modal-close" @tap="closeStorageModal">✕</text>
        </view>
        <scroll-view class="storage-modal-content" scroll-y>
          <view v-if="storageData.length === 0" class="storage-empty">
            <text class="storage-empty-text">暂无数据</text>
          </view>
          <view v-for="(item, index) in storageData" :key="index" class="storage-item">
            <view class="storage-item-header">
              <text class="storage-key">{{ item.key }}</text>
              <text class="storage-copy-btn" @tap="copyStorageValue(item.value)">复制</text>
            </view>
            <text class="storage-value">{{ formatStorageValue(item.value) }}</text>
          </view>
        </scroll-view>
        <view class="storage-modal-footer">
          <text class="storage-count">共 {{ storageData.length }} 条</text>
          <text class="storage-close-btn" @tap="closeStorageModal">关闭</text>
        </view>
      </view>
    </view>

    <!-- SQLite 详情弹窗 -->
    <view v-if="sqliteModalVisible" class="storage-modal-mask" @tap="closeSqliteModal">
      <view class="storage-modal" @tap.stop>
        <view class="storage-modal-header">
          <text class="storage-modal-title">{{ sqliteModalTitle }}</text>
          <text class="storage-modal-close" @tap="closeSqliteModal">✕</text>
        </view>
        <scroll-view class="storage-modal-content" scroll-y>
          <view v-if="sqliteStats.batches.length === 0" class="storage-empty">
            <text class="storage-empty-text">暂无数据</text>
          </view>
          <view v-else>
            <view v-for="(batch, index) in sqliteStats.batches" :key="index" class="sqlite-batch-item">
              <view class="batch-header">
                <text class="batch-title">批次 {{ index + 1 }}</text>
                <text class="batch-count">{{ batch.count }} 条</text>
              </view>
              <view class="batch-info">
                <text class="batch-label">批次ID:</text>
                <text class="batch-value">{{ batch.batchId }}</text>
              </view>
              <view class="batch-info">
                <text class="batch-label">设备名:</text>
                <text class="batch-value">{{ batch.deviceName }}</text>
              </view>
              <view class="batch-info">
                <text class="batch-label">最早时间:</text>
                <text class="batch-value">{{ batch.earliest }}</text>
              </view>
            </view>
          </view>
        </scroll-view>
        <view class="storage-modal-footer">
          <text class="storage-count">共 {{ sqliteStats.batchCount }} 个批次</text>
          <text class="storage-close-btn" @tap="closeSqliteModal">关闭</text>
        </view>
      </view>
    </view>
  </scroll-view>
</template>

<script>
import { getStoredUserInfo } from '@/services/session.ts'
import bluetoothCurd from '@/utils/bluetoothCurd'
import { otaUpgrade } from '@/apis/module/device'
import { ensureFirmwareUrl } from '@/utils/firmware.ts'
import { ensurePostNotificationsPermission } from '@/utils/androidKeepAlive'
import { debugTriggerBleReminder } from '@/utils/bleConnectReminder'
import { propertySend, devicePropertyLog, devicePropertyLogMultiIndex } from '@/apis/module/device'
import { buildDailyReportPayload, flushPendingUploads, getSleepDayRange } from '@/services/bleData'
import { sqliteGetCount, sqliteDeleteAllPendingUploads } from '@/services/bleSqlite'
import store from '@/store'

const PRODUCT_ID = 'watch'

export default {
  data() {
    return {
      userInfo: {},
      testResult: null,
      deviceUserInfo: {  // 用于上报的用户信息
        id: '',
        name: '',
        phone: '',
        sex: 1,         // 性别：1=男，2=女
        birthDate: '',  // 生日日期部分，格式：YYYY-MM-DD
        birthTime: '',  // 出生时间部分，格式：HH:mm
        birthday: '',   // 完整生日（合并后），格式：YYYY-MM-DD HH:mm:ss
        nation: ''      // 民族
      },
      storageStats: {
        totalKeys: 0,
        currentSize: 0
      },
      storageModalVisible: false,
      storageModalTitle: '本地存储',
      storageData: [],
      sqliteStats: {
        total: 0,
        batchCount: 0,
        earliestTime: '',
        batches: []
      },
      sqliteModalVisible: false,
      sqliteModalTitle: 'SQLite 数据详情',
      // BLE原子操作相关状态
      bleScanStatus: {
        scanning: false,
        discoveredCount: 0
      },
      bleDeviceList: [],
      bleConnectionStatus: {
        connected: false,
        deviceName: '',
        deviceId: '',
        mtu: 0
      },
      // 今日页调试状态
      todayDebug: {
        deviceName: '',
        productID: '',
        status: '空闲'
      }
    }
  },

  onShow() {
    this.loadUserInfo()
    // 加载保存的用户信息
    this.loadDeviceUserInfo()
    // 刷新存储统计
    this.refreshStorageStats()
    // 刷新 SQLite 统计
    this.viewSqliteStats()
    // 更新BLE连接状态
    this.bleUpdateConnectionStatus()
    // 更新今日页调试状态
    const { deviceName, productID } = this.getTodayBleIdentity()
    this.todayDebug.deviceName = deviceName
    this.todayDebug.productID = productID
    this.todayDebug.status = '就绪'
  },

  methods: {
    // 检查登录状态，未登录则跳转登录页
    checkLoginAndRedirect() {
      const token = store.state.ithingsToken
      if (!token) {
        uni.showModal({
          title: '提示',
          content: '请先登录后再进行批量上报',
          showCancel: false,
          success: () => {
            uni.reLaunch({
              url: '/pages/login/login'
            })
          }
        })
        return false
      }
      return true
    },

    // 获取用于上报的用户信息（优先使用登录用户信息）
    getReportUserInfo() {
      // 如果已登录，使用登录用户信息
      const token = store.state.ithingsToken
      if (token && this.userInfo && (this.userInfo.phone || this.userInfo.nickName)) {
        return {
          id: this.userInfo.id || this.userInfo.userID || this.userInfo.userId || '',
          name: this.userInfo.nickName || this.userInfo.realname || this.userInfo.userName || '',
          phone: this.userInfo.phone || ''
        }
      }
      // 否则使用手动输入的信息
      return this.deviceUserInfo
    },

    loadUserInfo() {
      try {
        const user = getStoredUserInfo() || {}
        this.userInfo = user
        console.log('[DEBUG] 当前用户信息:', user)
      } catch (e) {
        console.log('[DEBUG] 获取用户信息失败:', e)
        this.userInfo = {}
      }
    },

    // 加载保存的设备用户信息
    loadDeviceUserInfo() {
      try {
        const saved = uni.getStorageSync('DEBUG_DEVICE_USER_INFO') || {}
        if (saved.id || saved.name || saved.phone) {
          // 从完整的 birthday 中拆分出日期和时间
          let birthDate = saved.birthDate || ''
          let birthTime = saved.birthTime || ''
          let birthday = saved.birthday || ''

          // 如果有完整的 birthday 但没有拆分的字段，进行拆分
          if (birthday && !birthDate) {
            const parts = birthday.split(' ')
            birthDate = parts[0] || ''
            birthTime = parts[1] || '00:00:00'
            // 只保留时分部分
            if (birthTime.includes(':')) {
              birthTime = birthTime.substring(0, 5)
            }
          }

          this.deviceUserInfo = {
            id: saved.id || '',
            name: saved.name || '',
            phone: saved.phone || '',
            sex: saved.sex ?? 1,
            birthDate,
            birthTime,
            birthday,
            nation: saved.nation || ''
          }
        }
      } catch (e) {
        console.log('[DEBUG] 加载设备用户信息失败:', e)
      }
    },

    // 保存设备用户信息
    saveDeviceUserInfo() {
      try {
        uni.setStorageSync('DEBUG_DEVICE_USER_INFO', this.deviceUserInfo)
      } catch (e) {
        console.log('[DEBUG] 保存设备用户信息失败:', e)
      }
    },

    // 性别选择回调
    onSexChange(e) {
      const index = e.detail.value
      // 0=男(1)，1=女(2)
      this.deviceUserInfo.sex = index === 0 ? 1 : 2
      this.saveDeviceUserInfo()
    },

    // 生日日期选择回调
    onBirthDateChange(e) {
      this.deviceUserInfo.birthDate = e.detail.value
      this.updateFullBirthday()
      this.saveDeviceUserInfo()
    },

    // 出生时间选择回调
    onBirthTimeChange(e) {
      this.deviceUserInfo.birthTime = e.detail.value
      this.updateFullBirthday()
      this.saveDeviceUserInfo()
    },

    // 合并日期和时间为完整的生日字段
    updateFullBirthday() {
      if (this.deviceUserInfo.birthDate) {
        const time = this.deviceUserInfo.birthTime || '00:00'
        this.deviceUserInfo.birthday = `${this.deviceUserInfo.birthDate} ${time}:00`
      } else {
        this.deviceUserInfo.birthday = ''
      }
    },

    // 使用手动输入的用户信息调用接口
    async callWithDeviceInfo(apiCall) {
      // 临时保存当前用户信息
      const originalUserInfo = store.state.userInfo
      const originalToken = store.state.ithingsToken

      try {
        // 临时设置为手动输入的用户信息
        // 字段映射参考 device/index.vue 的实际上报逻辑
        const deviceUser = {
          id: this.deviceUserInfo.id,
          userId: this.deviceUserInfo.id,
          name: this.deviceUserInfo.name,
          username: this.deviceUserInfo.name,
          nickName: this.deviceUserInfo.name,
          realname: this.deviceUserInfo.name,
          phone: this.deviceUserInfo.phone,
          mobile: this.deviceUserInfo.phone,
          phoneNumber: this.deviceUserInfo.phone,
          // 性别字段：1=男，2=女（上报代码从 user.sex 读取）
          sex: this.deviceUserInfo.sex,
          // 生日字段（上报代码从 user.birthday 和 pubTags.birthday 读取）- 保留原始格式
          birthday: this.deviceUserInfo.birthday || '',
          // pubTags 对象（上报代码会从 pubTags 读取备用字段）
          pubTags: {
            sex: this.deviceUserInfo.sex,
            birthday: this.deviceUserInfo.birthday || '',
            nation: this.deviceUserInfo.nation || ''
          },
          // 民族字段
          nation: this.deviceUserInfo.nation || ''
        }
        store.commit('$uStore', { name: 'userInfo', value: deviceUser })

        // 调用接口
        return await apiCall()
      } finally {
        // 恢复原始用户信息
        if (originalUserInfo) {
          store.commit('$uStore', { name: 'userInfo', value: originalUserInfo })
        }
        if (originalToken) {
          store.commit('$uStore', { name: 'ithingsToken', value: originalToken })
        }
      }
    },

    // ============ 蓝牙调试 ============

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
          deviceName: config.deviceName || '',
          notifyId: (config.notifyId || config.bleConnectDevInfo?.[2] || '').toUpperCase(),
          writeId: (config.writeId || config.bleConnectDevInfo?.[3] || '').toUpperCase(),
          serviceId: (config.serviceId || config.bleStaticWorkId || '').toUpperCase(),
          mtu: config.MTU || 0
        }
        console.log('[BLE STATUS] 蓝牙连接状态:', status)
        uni.showModal({
          title: '蓝牙连接状态',
          content: JSON.stringify(status, null, 2),
          showCancel: false
        })
        this.testResult = { success: true, message: '已打印到控制台' }
      } catch (e) {
        this.testResult = { success: false, message: '获取失败', details: String(e) }
      }
    },

    printCollectedLogs() {
      try {
        const logs = this.getStoredBleLogs()
        console.log('[BLE LOGS] 蓝牙日志:', logs)
        uni.showModal({
          title: '蓝牙日志',
          content: logs.length ? `共 ${logs.length} 条日志，已打印到控制台` : '暂无日志',
          showCancel: false
        })
        this.testResult = { success: true, message: `已输出 ${logs.length} 条日志` }
      } catch (e) {
        this.testResult = { success: false, message: '获取失败', details: String(e) }
      }
    },

    getStoredBleLogs() {
      try {
        const logs = uni.getStorageSync('BLE_TEXT_LOGS') || []
        return Array.isArray(logs) ? logs : []
      } catch (e) {
        return []
      }
    },

    // ============ 固件升级调试 ============

    getDeviceNameForRequest() {
      try {
        const dn = bluetoothCurd?.blueConfig?.deviceName || ''
        if (!dn) {
          try {
            const last = uni.getStorageSync('LAST_BLE_DEVICE')
            if (last && last.name) return String(last.name)
          } catch (e) {}
        }
        return dn
      } catch (e) {
        return ''
      }
    },

    getVersionForRequest(dn) {
      try {
        return this.currentVersion || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[4] || ''
      } catch (e) {
        return ''
      }
    },

    async fetchCloudLatestVersion(productID) {
      try {
        const deviceName = this.getDeviceNameForRequest()
        const localVer = this.getVersionForRequest(deviceName)
        if (!productID || !deviceName || !localVer) {
          throw new Error('missing device info')
        }
        const resp = await otaUpgrade({
          productID,
          deviceName,
          version: localVer,
          startUpdate: false,
          hideLoading: true
        })
        const root = resp?.data?.data || resp?.data || resp || {}
        const fw = root?.firmware || {}
        return fw?.versions || ''
      } catch (e) {
        console.log('[OTA] fetchCloudLatestVersion failed', e)
        return ''
      }
    },

    async triggerReportInfo() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        if (!dn) {
          this.testResult = { success: false, message: '请先连接设备' }
          uni.showToast({ title: '请先连接设备', icon: 'none' })
          return
        }
        const localVer = this.getVersionForRequest(dn)
        const cloudVer = await this.fetchCloudLatestVersion(pid)
        const msg = `本地版本: ${localVer || '未知'}\n云端版本: ${cloudVer || '未知'}`
        uni.showModal({ title: '版本比较', content: msg, showCancel: false })
        this.testResult = { success: true, message: '版本比较完成', details: msg }
      } catch (e) {
        this.testResult = { success: false, message: '版本比较失败', details: String(e) }
      }
    },

    async debugFetchCloudVersion() {
      try {
        const pid = PRODUCT_ID
        const latest = await this.fetchCloudLatestVersion(pid)
        if (latest) {
          uni.showModal({ title: '云端最新版本', content: String(latest), showCancel: false })
          this.testResult = { success: true, message: '云端版本: ' + latest }
        } else {
          this.testResult = { success: false, message: '云端暂无版本' }
          uni.showToast({ title: '云端暂无版本', icon: 'none' })
        }
      } catch (e) {
        this.testResult = { success: false, message: '获取失败', details: String(e) }
        uni.showToast({ title: '获取失败', icon: 'none' })
      }
    },

    async debugToastCloudFilePath() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        const localVer = this.getVersionForRequest(dn)
        if (!pid || !dn || !localVer) {
          this.testResult = { success: false, message: '请先连接设备' }
          uni.showToast({ title: '请先连接设备', icon: 'none' })
          return
        }
        const resp = await otaUpgrade({ productID: pid, deviceName: dn, version: localVer, startUpdate: false, hideLoading: true })
        const root = resp?.data?.data || resp?.data || resp || {}
        const fw = root?.firmware || {}
        const files = Array.isArray(fw?.files) ? fw.files : []
        if (!files.length) {
          this.testResult = { success: false, message: '云端暂无版本' }
          uni.showToast({ title: '云端暂无版本', icon: 'none' })
          return
        }
        const rawUrl = files[0]?.fileUrl || files[0]?.filePath || ''
        const fullUrl = ensureFirmwareUrl(String(rawUrl || ''))
        if (!fullUrl) {
          this.testResult = { success: false, message: '云端暂无下载地址' }
          uni.showToast({ title: '云端暂无下载地址', icon: 'none' })
          return
        }
        uni.showToast({ title: fullUrl, icon: 'none', duration: 3500 })
        this.testResult = { success: true, message: '固件地址已显示' }
      } catch (e) {
        this.testResult = { success: false, message: '获取失败', details: String(e) }
        uni.showToast({ title: '获取失败', icon: 'none' })
      }
    },

    async debugDownloadFirmware() {
      try {
        const pid = PRODUCT_ID
        const dn = this.getDeviceNameForRequest()
        const localVer = this.getVersionForRequest(dn)
        if (!pid || !dn || !localVer) {
          this.testResult = { success: false, message: '参数不完整' }
          uni.showToast({ title: '参数不完整', icon: 'none' })
          return
        }
        uni.showLoading({ title: '请求中...' })
        const resp = await otaUpgrade({ productID: pid, deviceName: dn, version: localVer, startUpdate: false, hideLoading: true })
        uni.hideLoading()
        const msg = resp?.data?.msg || resp?.msg || '已调用接口'
        uni.showToast({ title: String(msg), icon: 'none' })
        this.testResult = { success: true, message: '下载请求已发送' }
      } catch (e) {
        uni.hideLoading()
        this.testResult = { success: false, message: '请求失败', details: String(e) }
        uni.showToast({ title: '请求失败', icon: 'none' })
      }
    },

    // ============ 数据上报调试 ============

    async debugReportUserInfo() {
      try {
        // 检查登录状态
        if (!this.checkLoginAndRedirect()) {
          return
        }

        const dn = this.getDeviceNameForRequest()
        if (!dn) {
          this.testResult = { success: false, message: '请先连接设备' }
          uni.showModal({ title: '提示', content: '请先连接设备后再测试', showCancel: false })
          return
        }

        // 打印当前 deviceUserInfo 的值用于调试
        console.log('[DEBUG] 当前 deviceUserInfo:', this.deviceUserInfo)
        console.log('[DEBUG] 字段检查:', {
          'name': this.deviceUserInfo.name,
          'name 类型': typeof this.deviceUserInfo.name,
          'sex': this.deviceUserInfo.sex,
          'sex 类型': typeof this.deviceUserInfo.sex,
          'birthday': this.deviceUserInfo.birthday,
          'nation': this.deviceUserInfo.nation
        })

        // 使用手动输入的用户信息进行上报
        await this.callWithDeviceInfo(async () => {
          const now = Date.now()
          const payload = {
            registration_date: now,
            device_id: bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] || ''
          }

          // 添加用户信息字段 - 打印每个字段的判断结果
          console.log('[DEBUG] 添加字段判断:', {
            'name 存在?': !!this.deviceUserInfo.name,
            'sex 是数字?': typeof this.deviceUserInfo.sex === 'number',
            'birthday 存在?': !!this.deviceUserInfo.birthday,
            'nation 存在?': !!this.deviceUserInfo.nation
          })

          if (this.deviceUserInfo.name) {
            payload.user_name = this.deviceUserInfo.name
            console.log('[DEBUG] 添加 user_name:', this.deviceUserInfo.name)
          }
          if (typeof this.deviceUserInfo.sex === 'number') {
            payload.gender = this.deviceUserInfo.sex
            console.log('[DEBUG] 添加 gender:', this.deviceUserInfo.sex)
          }
          if (this.deviceUserInfo.birthday) {
            const formattedBirthday = this.deviceUserInfo.birthday.replace(/-/g, '').replace(/:/g, '').replace(/\s/g, '')
            payload.birthday = formattedBirthday
            console.log('[DEBUG] 添加 birthday:', this.deviceUserInfo.birthday, '->', formattedBirthday)
          }
          if (this.deviceUserInfo.nation) {
            payload.nation = this.deviceUserInfo.nation
            console.log('[DEBUG] 添加 nation:', this.deviceUserInfo.nation)
          }

          console.log('[DEBUG] 准备上报用户信息:', { deviceName: dn, payload })

          await propertySend({
            productID: PRODUCT_ID,
            deviceName: dn,
            data: JSON.stringify(payload),
            shadowControl: 4,
            self: true,
            hideLoading: true,
            hideToast: true
          })

          console.log('[DEBUG] 用户信息上报成功')
        })

        this.testResult = { success: true, message: '用户信息上报成功' }
        uni.showToast({ title: '上报成功', icon: 'success' })
      } catch (e) {
        console.log('[DEBUG] 用户信息上报失败:', e)
        this.testResult = { success: false, message: '上报失败', details: String(e) }
        uni.showToast({ title: '上报失败', icon: 'none' })
      }
    },

    async debugReportUserInfoFromStore() {
      try {
        // 检查登录状态
        if (!this.checkLoginAndRedirect()) {
          return
        }

        const dn = this.getDeviceNameForRequest()
        if (!dn) {
          this.testResult = { success: false, message: '请先连接设备' }
          uni.showModal({ title: '提示', content: '请先连接设备后再测试', showCancel: false })
          return
        }

        // 打印当前登录用户信息
        console.log('[DEBUG] 当前登录用户信息:', this.userInfo)
        const user = this.userInfo
        const pubTags = user?.pubTags || {}

        // 构建上报数据
        const now = Date.now()
        const payload = {
          registration_date: now,
          device_id: bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] || ''
        }

        // 从登录用户信息中提取字段
        const userName = user?.nickName || user?.realname || user?.userName || ''
        console.log('[DEBUG] 提取 userName:', userName)

        let genderVal
        if (typeof user?.sex === 'number') {
          genderVal = user.sex === 1 ? 1 : user.sex === 2 ? 0 : undefined
        } else if (typeof pubTags?.sex === 'number') {
          genderVal = pubTags.sex === 1 ? 1 : pubTags.sex === 2 ? 0 : undefined
        }
        console.log('[DEBUG] 提取 genderVal:', genderVal)

        const birthday = user?.birthday || pubTags?.birthday || ''
        console.log('[DEBUG] 提取 birthday:', birthday)

        const nation = user?.nation || pubTags?.nation || user?.info?.nation || ''
        console.log('[DEBUG] 提取 nation:', nation)

        // 添加到 payload
        if (userName) {
          payload.user_name = userName
          console.log('[DEBUG] 添加 user_name:', userName)
        }
        if (typeof genderVal === 'number') {
          payload.gender = genderVal
          console.log('[DEBUG] 添加 gender:', genderVal)
        }
        if (birthday) {
          // 生日格式处理：如果是 YYYY-MM-DD HH:mm:ss，转换为 YYYYMMDDHHmmss
          let formattedBirthday = String(birthday).trim()
          formattedBirthday = formattedBirthday.replace(/-/g, '').replace(/:/g, '').replace(/\s/g, '')
          payload.birthday = formattedBirthday
          console.log('[DEBUG] 添加 birthday:', birthday, '->', formattedBirthday)
        }
        if (nation) {
          payload.nation = nation
          console.log('[DEBUG] 添加 nation:', nation)
        }

        console.log('[DEBUG] 准备上报用户信息（来自登录）:', { deviceName: dn, payload })

        await propertySend({
          productID: PRODUCT_ID,
          deviceName: dn,
          data: JSON.stringify(payload),
          shadowControl: 4,
          self: true,
          hideLoading: true,
          hideToast: true
        })

        console.log('[DEBUG] 用户信息上报成功')
        this.testResult = { success: true, message: '用户信息上报成功', details: `已上报: ${JSON.stringify(payload)}` }
        uni.showToast({ title: '上报成功', icon: 'success' })
      } catch (e) {
        console.log('[DEBUG] 用户信息上报失败:', e)
        this.testResult = { success: false, message: '上报失败', details: String(e) }
        uni.showToast({ title: '上报失败', icon: 'none' })
      }
    },

    async debugSimulateReport() {
      // 检查登录状态
      if (!this.checkLoginAndRedirect()) {
        return
      }

      // 获取用于上报的用户信息（优先使用登录用户）
      const reportUser = this.getReportUserInfo()

      // 验证用户信息
      if (!reportUser.name || !reportUser.phone) {
        uni.showModal({
          title: '提示',
          content: '用户信息不完整，请先登录或完善个人信息',
          showCancel: false
        })
        return
      }

      const startTime = Date.now()
      try {
        const deviceName = 'hx-A10251026019'
        const now = Date.now()
        const payload = {
          heart_rate: { value: 90, timestamp: now },
          lux: { value: 500, timestamp: now }
        }

        // 使用登录用户信息上报
        await this.callWithDeviceInfo(async () => {
          await propertySend({
            productID: PRODUCT_ID,
            deviceName,
            data: JSON.stringify(payload),
            shadowControl: 4,
            hideLoading: true,
            hideToast: true
          })
        })

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2)

        this.testResult = { success: true, message: '模拟上报成功', details: `耗时: ${elapsed}秒` }

        uni.showModal({
          title: '模拟上报成功',
          content: `上报成功！\n耗时: ${elapsed} 秒\n用户: ${reportUser.name} (${reportUser.phone})`,
          showCancel: false
        })
      } catch (e) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2)
        this.testResult = { success: false, message: '模拟失败', details: `${String(e)} (耗时: ${elapsed}秒)` }
        uni.showToast({ title: '模拟失败', icon: 'none' })
      }
    },

    async debugBatchReport() {
      // 检查登录状态
      if (!this.checkLoginAndRedirect()) {
        return
      }

      // 获取用于上报的用户信息（优先使用登录用户）
      const reportUser = this.getReportUserInfo()

      // 验证用户信息
      if (!reportUser.name || !reportUser.phone) {
        uni.showModal({
          title: '提示',
          content: '用户信息不完整，请先登录或完善个人信息',
          showCancel: false
        })
        return
      }

      // 获取真实设备名称（优先使用已连接的设备）
      let deviceName = 'hx-A10251026019'  // 默认设备
      try {
        const connectedDevice = bluetoothCurd?.blueConfig?.deviceName
        if (connectedDevice) {
          deviceName = connectedDevice
        }
      } catch (e) {
        console.log('[DEBUG] 获取设备名称失败，使用默认设备')
      }

      const intervalMs = 5 * 60 * 1000  // 每5分钟一条数据

      uni.showModal({
        title: '批量上报',
        content: '',
        editable: true,
        placeholderText: '请输入上报条数，默认20',
        success: (res) => {
          if (res.confirm) {
            let batchSize = 20
            if (res.content && res.content.trim()) {
              const inputNum = parseInt(res.content.trim())
              if (!isNaN(inputNum) && inputNum > 0 && inputNum <= 1000) {
                batchSize = inputNum
              } else {
                uni.showToast({ title: '条数范围为1-1000', icon: 'none' })
                return
              }
            }
            uni.showModal({
              title: '批量上报确认',
              content: `将上报 ${batchSize} 条健康数据（心率+光照），模拟设备采集后批量上报场景。是否继续？`,
              success: (confirmRes) => {
                if (confirmRes.confirm) {
                  this.doBatchReport(deviceName, batchSize, intervalMs, reportUser)
                }
              }
            })
          }
        }
      })
    },

    async doBatchReport(deviceName, batchSize, intervalMs, reportUser) {
      const startTime = Date.now()
      const now = Date.now()
      const baseTime = now - (batchSize * intervalMs)

      let successCount = 0
      let failCount = 0

      console.log(`\n========== 批量上报开始 ==========`)
      console.log(`设备: ${deviceName}`)
      console.log(`用户: ${reportUser.name} (${reportUser.phone})`)
      console.log(`数据量: ${batchSize} 条`)
      console.log(`时间间隔: ${intervalMs / 60000} 分钟`)

      for (let i = 0; i < batchSize; i++) {
        const timestamp = baseTime + (i * intervalMs)

        // 生成带波动的数据
        const heartRateBase = 80
        const heartRateFluctuation = Math.floor(Math.random() * 40) - 20
        const heartRate = Math.max(60, Math.min(100, heartRateBase + heartRateFluctuation))

        const luxBase = 500
        const luxFluctuation = Math.floor(Math.random() * 600) - 300
        const lux = Math.max(200, Math.min(800, luxBase + luxFluctuation))

        const stepsBase = (i + 1) * 300
        const stepsFluctuation = Math.floor(Math.random() * 400)
        const steps = stepsBase + stepsFluctuation

        let sleepPayload = null
        if (i >= 0 && i < 5) {
          const sleepMinutesBase = 480
          const sleepFluctuation = Math.floor(Math.random() * 60) - 30
          const sleepMinutes = Math.max(420, Math.min(540, sleepMinutesBase + sleepFluctuation))
          const startTime = timestamp - (sleepMinutes * 60 * 1000)
          sleepPayload = {
            sleep_time: sleepMinutes,
            start_time: startTime,
            stop_time: timestamp
          }
        }

        const payload = {
          heart_rate: { value: heartRate, timestamp },
          lux: { value: lux, timestamp },
          day_steps: { value: steps, day: timestamp }
        }

        if (sleepPayload) {
          payload.sleep_time = sleepPayload
        }

        try {
          await new Promise(resolve => setTimeout(resolve, 50))

          // 使用手动输入的用户信息上报
          await this.callWithDeviceInfo(async () => {
            await propertySend({
              productID: PRODUCT_ID,
              deviceName,
              data: JSON.stringify(payload),
              shadowControl: 4,
              hideLoading: true,
              hideToast: true
            })
          })

          successCount++
          const sleepInfo = sleepPayload ? ` 睡眠:${sleepPayload.sleep_time}分` : ''
          console.log(`[${i + 1}/${batchSize}] ✓ [用户:${reportUser.name}] 心率:${heartRate} 光照:${lux} 步数:${steps}${sleepInfo}`)

        } catch (e) {
          failCount++
          console.log(`[${i + 1}/${batchSize}] ✗ 失败:`, e?.message || e)
        }
      }

      console.log(`========== 批量上报完成 ==========`)
      console.log(`成功: ${successCount}, 失败: ${failCount}\n`)

      const endTime = Date.now()
      const elapsed = ((endTime - startTime) / 1000).toFixed(2)

      const resultMsg = `总数量: ${batchSize}\n成功: ${successCount}\n失败: ${failCount}\n耗时: ${elapsed} 秒\n\n用户: ${reportUser.name} (${reportUser.phone})\n包含: 心率+光照+步数+睡眠(前5条)`

      uni.showModal({
        title: '批量上报完成',
        content: resultMsg,
        showCancel: false
      })

      this.testResult = {
        success: failCount === 0,
        message: `批量上报完成`,
        details: `成功: ${successCount}, 失败: ${failCount}, 耗时: ${elapsed}秒`
      }
    },

    async debugShowCalculatedMetrics() {
      try {
        const payload = await buildDailyReportPayload()
        if (!payload) {
          this.testResult = { success: false, message: '暂无本地数据' }
          uni.showToast({ title: '暂无本地数据', icon: 'none' })
          return
        }
        uni.showModal({
          title: '本地指标',
          content: JSON.stringify(payload, null, 2),
          showCancel: false
        })
        this.testResult = { success: true, message: '本地数据已显示' }
      } catch (e) {
        this.testResult = { success: false, message: '获取失败', details: String(e) }
        uni.showToast({ title: '获取失败', icon: 'none' })
      }
    },

    // ============ 系统功能调试 ============

    async debugStartKeepAlive() {
      try {
        await ensurePostNotificationsPermission({ force: true })
        this.testResult = { success: true, message: '常驻通知权限已申请' }
        uni.showToast({ title: '已申请常驻通知', icon: 'success' })
      } catch (e) {
        this.testResult = { success: false, message: '申请失败', details: String(e) }
        uni.showToast({ title: '申请失败', icon: 'none' })
      }
    },

    debugTriggerReminder() {
      try {
        debugTriggerBleReminder()
        this.testResult = { success: true, message: '连接提醒已触发' }
        uni.showToast({ title: '提醒已触发', icon: 'success' })
      } catch (e) {
        this.testResult = { success: false, message: '触发失败', details: String(e) }
      }
    },

    handleClearCache() {
      uni.showModal({
        title: '清除缓存',
        content: '仅清除非登录相关缓存，不影响登录状态。是否继续？',
        success: (res) => {
          if (!res.confirm) return
          uni.showLoading({ title: '清理中...' })
          try {
            const info = uni.getStorageInfoSync() || {}
            const keys = Array.isArray(info.keys) ? info.keys : []
            const keep = new Set(['mingData'])
            keys.forEach((k) => {
              if (!keep.has(k)) {
                try { uni.removeStorageSync(k) } catch (e) {}
              }
            })
          } catch (e) {}
          uni.hideLoading()
          uni.showToast({ title: '清理完成', icon: 'success' })
          this.testResult = { success: true, message: '缓存已清除' }
        }
      })
    },

    // ============ 本地存储查看 ============

    refreshStorageStats() {
      try {
        const info = uni.getStorageInfoSync() || {}
        this.storageStats = {
          totalKeys: (info.keys || []).length,
          currentSize: info.currentSize || 0  // 单位已经是 KB
        }
      } catch (e) {
        console.log('[DEBUG] 获取存储统计失败:', e)
      }
    },

    viewAllStorage() {
      try {
        const info = uni.getStorageInfoSync()
        const keys = info.keys || []
        const data = []
        keys.forEach(key => {
          try {
            const value = uni.getStorageSync(key)
            data.push({ key, value })
          } catch (e) {
            data.push({ key, value: '[读取失败]' })
          }
        })
        this.storageData = data.sort((a, b) => a.key.localeCompare(b.key))
        this.storageModalTitle = '所有本地存储'
        this.storageModalVisible = true
        this.testResult = { success: true, message: `共 ${data.length} 个存储项` }
      } catch (e) {
        this.testResult = { success: false, message: '获取存储失败', details: String(e) }
        uni.showToast({ title: '获取存储失败', icon: 'none' })
      }
    },

    viewStorageByPrefix() {
      uni.showModal({
        title: '按前缀查看',
        content: '请输入存储键前缀',
        editable: true,
        placeholderText: '如: BLE_, DEBUG, MY_',
        success: (res) => {
          if (res.confirm && res.content) {
            const prefix = String(res.content).trim().toUpperCase()
            try {
              const info = uni.getStorageInfoSync()
              const keys = info.keys || []
              const data = []
              keys.forEach(key => {
                if (key.toUpperCase().startsWith(prefix)) {
                  try {
                    const value = uni.getStorageSync(key)
                    data.push({ key, value })
                  } catch (e) {
                    data.push({ key, value: '[读取失败]' })
                  }
                }
              })
              this.storageData = data.sort((a, b) => a.key.localeCompare(b.key))
              this.storageModalTitle = `存储键前缀: ${prefix}`
              this.storageModalVisible = true
              this.testResult = { success: true, message: `找到 ${data.length} 个匹配项` }
            } catch (e) {
              this.testResult = { success: false, message: '获取存储失败', details: String(e) }
              uni.showToast({ title: '获取存储失败', icon: 'none' })
            }
          }
        }
      })
    },

    searchStorage() {
      uni.showModal({
        title: '搜索存储',
        content: '请输入关键词',
        editable: true,
        placeholderText: '搜索键名或值内容',
        success: (res) => {
          if (res.confirm && res.content) {
            const keyword = String(res.content).trim().toLowerCase()
            try {
              const info = uni.getStorageInfoSync()
              const keys = info.keys || []
              const data = []
              keys.forEach(key => {
                try {
                  const value = uni.getStorageSync(key)
                  const valueStr = typeof value === 'object' ? JSON.stringify(value) : String(value)
                  if (key.toLowerCase().includes(keyword) || valueStr.toLowerCase().includes(keyword)) {
                    data.push({ key, value })
                  }
                } catch (e) {
                  // 忽略读取失败的项
                }
              })
              this.storageData = data.sort((a, b) => a.key.localeCompare(b.key))
              this.storageModalTitle = `搜索: ${keyword}`
              this.storageModalVisible = true
              this.testResult = { success: true, message: `找到 ${data.length} 个匹配项` }
            } catch (e) {
              this.testResult = { success: false, message: '搜索失败', details: String(e) }
              uni.showToast({ title: '搜索失败', icon: 'none' })
            }
          }
        }
      })
    },

    closeStorageModal() {
      this.storageModalVisible = false
    },

    copyStorageValue(value) {
      try {
        const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
        uni.setClipboardData({
          data: text,
          success: () => {
            uni.showToast({ title: '已复制', icon: 'success' })
          },
          fail: () => {
            uni.showToast({ title: '复制失败', icon: 'none' })
          }
        })
      } catch (e) {
        uni.showToast({ title: '复制失败', icon: 'none' })
      }
    },

    formatStorageValue(value) {
      if (value === null || value === undefined) {
        return '[空]'
      }
      if (typeof value === 'object') {
        try {
          return JSON.stringify(value)
        } catch (e) {
          return '[对象无法序列化]'
        }
      }
      if (typeof value === 'string' && value.length > 200) {
        return value.substring(0, 200) + '...'
      }
      return String(value)
    },

    // ============ SQLite 统计 ============
    async viewSqliteStats() {
      try {
        const total = await sqliteGetCount()

        // 直接查询包含 batch_id 的原始数据
        const rawData = await this.querySqliteData()

        // 按批次分组统计
        const batchMap = new Map()
        let earliestTimestamp = Infinity

        rawData.forEach(row => {
          const batchId = row.batch_id || '未分类'
          const deviceName = row.device_name || ''
          const createdAt = Number(row.created_at) || 0

          if (!batchMap.has(batchId)) {
            batchMap.set(batchId, { count: 0, deviceName, earliest: Infinity })
          }
          const batch = batchMap.get(batchId)
          batch.count++
          if (createdAt < batch.earliest) {
            batch.earliest = createdAt
          }
          if (createdAt < earliestTimestamp && createdAt > 0) {
            earliestTimestamp = createdAt
          }
        })

        // 转换为数组并格式化
        const batches = Array.from(batchMap.entries()).map(([batchId, info]) => ({
          batchId,
          count: info.count,
          deviceName: info.deviceName,
          earliest: this.formatTimestamp(info.earliest)
        }))

        this.sqliteStats = {
          total,
          batchCount: batchMap.size,
          earliestTime: earliestTimestamp === Infinity ? '无' : this.formatTimestamp(earliestTimestamp),
          batches
        }

        this.testResult = {
          success: true,
          message: `共 ${total} 条数据，${batchMap.size} 个批次`
        }
      } catch (e) {
        this.testResult = {
          success: false,
          message: '获取 SQLite 统计失败',
          details: String(e)
        }
      }
    },

    async querySqliteData() {
      return new Promise((resolve, reject) => {
        plus.sqlite.selectSql({
          name: 'ble-pending-uploads',
          sql: 'SELECT id, device_name, product_id, batch_id, created_at FROM pending_uploads ORDER BY created_at ASC',
          success: (data) => {
            resolve(data || [])
          },
          fail: (err) => {
            reject(err)
          }
        })
      })
    },

    async viewSqliteByBatch() {
      await this.viewSqliteStats()
      if (this.sqliteStats.total === 0) {
        uni.showToast({ title: '暂无数据', icon: 'none' })
        return
      }
      this.sqliteModalTitle = 'SQLite 批次详情'
      this.sqliteModalVisible = true
    },

    closeSqliteModal() {
      this.sqliteModalVisible = false
    },

    async clearSqliteData() {
      uni.showModal({
        title: '确认清空',
        content: '确定要清空所有待上报数据吗？此操作不可恢复！',
        confirmColor: '#FF4D4F',
        success: async (res) => {
          if (res.confirm) {
            try {
              const count = await sqliteDeleteAllPendingUploads()
              this.sqliteStats = {
                total: 0,
                batchCount: 0,
                earliestTime: '',
                batches: []
              }
              this.testResult = {
                success: true,
                message: `已清空 ${count} 条数据`
              }
              uni.showToast({ title: '清空成功', icon: 'success' })
            } catch (e) {
              this.testResult = {
                success: false,
                message: '清空失败',
                details: String(e)
              }
            }
          }
        }
      })
    },

    // ============ BLE设备原子操作 ============

    // 开始扫描BLE设备
    bleStartScan() {
      if (this.bleScanStatus.scanning) {
        uni.showToast({ title: '正在扫描中', icon: 'none' })
        return
      }

      this.bleScanStatus.scanning = true
      this.bleDeviceList = []
      this.bleScanStatus.discoveredCount = 0

      uni.showLoading({ title: '开始扫描...' })

      try {
        // 监听蓝牙设备发现事件
        uni.onBluetoothDeviceFound((res) => {
          res.devices.forEach(device => {
            // 避免重复添加
            const exists = this.bleDeviceList.some(d => d.deviceId === device.deviceId)
            if (!exists && device.deviceId) {
              this.bleDeviceList.push(device)
              this.bleScanStatus.discoveredCount = this.bleDeviceList.length
            }
          })
        })

        // 开始扫描
        bluetoothCurd.startBluetoothDevicesDiscovery()
        bluetoothCurd.getBlueDevices()

        // 10秒后自动停止扫描
        setTimeout(() => {
          if (this.bleScanStatus.scanning) {
            this.bleStopScan()
          }
        }, 10000)

        this.testResult = {
          success: true,
          message: '开始扫描BLE设备',
          details: '10秒后自动停止'
        }
      } catch (e) {
        this.bleScanStatus.scanning = false
        this.testResult = {
          success: false,
          message: '启动扫描失败',
          details: String(e)
        }
        uni.hideLoading()
      }
    },

    // 停止扫描BLE设备
    bleStopScan() {
      if (!this.bleScanStatus.scanning) {
        return
      }

      try {
        bluetoothCurd.stopBluetoothDevicesDiscovery()
        this.bleScanStatus.scanning = false

        uni.hideLoading()
        uni.showToast({
          title: `扫描完成，发现${this.bleDeviceList.length}个设备`,
          icon: 'none'
        })

        this.testResult = {
          success: true,
          message: '扫描已停止',
          details: `发现 ${this.bleDeviceList.length} 个设备`
        }
      } catch (e) {
        this.testResult = {
          success: false,
          message: '停止扫描失败',
          details: String(e)
        }
      }
    },

    // 连接BLE设备
    bleConnectDevice(device) {
      uni.showLoading({ title: '连接中...' })

      try {
        // 使用bluetoothCurd连接设备
        bluetoothCurd.createBLEConnection(device.deviceId)

        // 监听连接状态
        const connectionTimer = setTimeout(() => {
          uni.hideLoading()

          // 检查连接状态
          const isConnected = bluetoothCurd?.blueConfig?.isConnect
          if (isConnected) {
            this.bleConnectionStatus = {
              connected: true,
              deviceName: device.name || device.localName || '未命名设备',
              deviceId: device.deviceId,
              mtu: bluetoothCurd?.blueConfig?.mtu || 0
            }

            this.testResult = {
              success: true,
              message: '设备连接成功',
              details: `${device.name || device.localName || '未命名设备'} (${device.deviceId})`
            }

            uni.showToast({ title: '连接成功', icon: 'success' })
          } else {
            this.testResult = {
              success: false,
              message: '连接超时',
              details: '请确保设备已开启且在附近'
            }

            uni.showToast({ title: '连接超时', icon: 'none' })
          }
        }, 10000) // 10秒超时

        this.testResult = {
          success: true,
          message: '开始连接设备',
          details: device.deviceId
        }
      } catch (e) {
        uni.hideLoading()
        this.testResult = {
          success: false,
          message: '连接失败',
          details: String(e)
        }
      }
    },

    // 断开BLE设备连接
    bleDisconnectDevice() {
      if (!this.bleConnectionStatus.connected) {
        uni.showToast({ title: '当前未连接设备', icon: 'none' })
        return
      }

      try {
        const deviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress
        if (deviceId) {
          bluetoothCurd.closeBLEConnection(deviceId)
        }

        this.bleConnectionStatus = {
          connected: false,
          deviceName: '',
          deviceId: '',
          mtu: 0
        }

        this.testResult = {
          success: true,
          message: '设备已断开连接',
          details: ''
        }

        uni.showToast({ title: '已断开连接', icon: 'success' })
      } catch (e) {
        this.testResult = {
          success: false,
          message: '断开连接失败',
          details: String(e)
        }
      }
    },

    // 显示设备详情
    bleShowDeviceDetails(device) {
      const details = `
设备名称: ${device.name || device.localName || '未命名'}
设备ID: ${device.deviceId}
信号强度: ${device.RSSI} dBm
RSSI: ${device.RSSI}
广告数据: ${JSON.stringify(device.advertisData || {})}
        `.trim()

      uni.showModal({
        title: '设备详情',
        content: details,
        showCancel: false
      })
    },

    // 获取信号强度样式类
    getSignalClass(rssi) {
      if (rssi >= -50) return 'signal-excellent'
      if (rssi >= -60) return 'signal-good'
      if (rssi >= -70) return 'signal-fair'
      return 'signal-weak'
    },

    // 更新连接状态
    bleUpdateConnectionStatus() {
      const isConnect = bluetoothCurd?.blueConfig?.isConnect || false
      const deviceName = bluetoothCurd?.blueConfig?.deviceName || ''
      const deviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress || ''
      const mtu = bluetoothCurd?.blueConfig?.mtu || 0

      this.bleConnectionStatus = {
        connected: isConnect,
        deviceName,
        deviceId,
        mtu
      }
    },

    formatTimestamp(ms) {
      if (!ms) return '未知'
      const date = new Date(Number(ms))
      const now = new Date()
      const diff = now.getTime() - date.getTime()

      if (diff < 60000) return '刚刚'
      if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前'
      if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前'

      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      const hour = String(date.getHours()).padStart(2, '0')
      const minute = String(date.getMinutes()).padStart(2, '0')

      return `${month}-${day} ${hour}:${minute}`
    },

    // ========== 今日页调试相关方法 ==========
    getTodayBleIdentity() {
      try {
        const cfg = bluetoothCurd?.blueConfig || {}
        const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
        const deviceName = String(active.deviceName || cfg.deviceName || '').trim()
        const productID = String(active.productID || '').trim()
        return { deviceName, productID }
      } catch (e) {
        console.error('[DEBUG] 获取今日页设备信息失败:', e)
        return { deviceName: '', productID: '' }
      }
    },

    async todayRefreshCloud() {
      console.log('[DEBUG] ========== 今日页刷新云端数据 ==========')
      this.todayDebug.status = '刷新中...'

      try {
        const { productID, deviceName } = this.getTodayBleIdentity()
        if (!productID || !deviceName) {
          throw new Error('未连接设备')
        }

        this.todayDebug.deviceName = deviceName
        this.todayDebug.productID = productID

        // 获取今天的时间范围
        const now = new Date()
        const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
        const endMs = now.getTime()

        console.log('[DEBUG] 查询时间范围:', {
          start: new Date(startMs).toLocaleString(),
          end: new Date(endMs).toLocaleString()
        })

        // 批量查询
        const multiReq = {
          reqs: [
            { productID, deviceName, dataID: 'day_steps', timeStart: String(startMs), timeEnd: String(endMs) },
            { productID, deviceName, dataID: 'heart_rate', timeStart: String(startMs), timeEnd: String(endMs) },
            { productID, deviceName, dataID: 'lux', timeStart: String(startMs), timeEnd: String(endMs) },
            { productID, deviceName, dataID: 'punch_card_flg', timeStart: String(startMs), timeEnd: String(endMs) }
          ],
          _t: Date.now()
        }

        const multiResp = await devicePropertyLogMultiIndex({
          ...multiReq,
          self: true,
          hideLoading: true
        })

        console.log('[DEBUG] API响应:', multiResp)

        const lists = multiResp?.data?.data?.lists || multiResp?.data?.lists || []
        let totalData = 0
        const results = []

        for (let i = 0; i < lists.length; i++) {
          const item = lists[i]
          const dataTypes = ['day_steps', 'heart_rate', 'lux', 'punch_card_flg']
          const count = Array.isArray(item) ? item.length : 0
          totalData += count
          if (count > 0) {
            results.push(`${dataTypes[i]}: ${count}条`)
          }
        }

        this.todayDebug.status = `完成 (${totalData}条)`
        uni.showModal({
          title: '刷新完成',
          content: `${results.join('\n') || '无数据'}\n\n总计: ${totalData}条`,
          showCancel: false
        })

        console.log('[DEBUG] =======================================')
      } catch (e) {
        console.error('[DEBUG] 刷新失败:', e)
        this.todayDebug.status = '刷新失败'
        uni.showToast({
          title: '刷新失败: ' + (e.message || e),
          icon: 'none'
        })
      }
    },

    async todayCheckSqlite() {
      console.log('[DEBUG] ========== 今日页检查SQLite ==========')
      this.todayDebug.status = '检查中...'

      try {
        const count = await sqliteGetCount()
        const { deviceName, productID } = this.getTodayBleIdentity()

        console.log('[DEBUG] SQLite数据量:', count, '条')
        console.log('[DEBUG] 当前设备:', { deviceName, productID })

        this.todayDebug.status = `待上报: ${count}条`

        if (count > 0) {
          uni.showModal({
            title: 'SQLite数据检查',
            content: `发现 ${count} 条待上报数据\n设备: ${deviceName}\n请点击"强制上报SQLite"同步到云端`,
            showCancel: false
          })
        } else {
          uni.showToast({
            title: 'SQLite无待上报数据',
            icon: 'none'
          })
        }

        console.log('[DEBUG] =====================================')
      } catch (e) {
        console.error('[DEBUG] 检查SQLite失败:', e)
        this.todayDebug.status = '检查失败'
        uni.showToast({
          title: '检查失败: ' + (e.message || e),
          icon: 'none'
        })
      }
    },

    async todayForceSync() {
      console.log('[DEBUG] ========== 今日页强制上报SQLite ==========')
      this.todayDebug.status = '上报中...'

      try {
        uni.showLoading({ title: '正在上报...', mask: true })

        const beforeCount = await sqliteGetCount()
        console.log('[DEBUG] 上报前数据量:', beforeCount, '条')

        await flushPendingUploads()

        const afterCount = await sqliteGetCount()
        console.log('[DEBUG] 上报后数据量:', afterCount, '条')

        uni.hideLoading()

        const synced = beforeCount - afterCount
        this.todayDebug.status = `已上报: ${synced}条`

        uni.showModal({
          title: '上报完成',
          content: `已上报 ${synced} 条数据\n剩余 ${afterCount} 条待上报`,
          showCancel: false
        })

        console.log('[DEBUG] =======================================')
      } catch (e) {
        console.error('[DEBUG] 强制上报失败:', e)
        uni.hideLoading()
        this.todayDebug.status = '上报失败'
        uni.showToast({
          title: '上报失败: ' + (e.message || e),
          icon: 'none'
        })
      }
    },

    async todayQueryCloud() {
      console.log('[DEBUG] ========== 今日页查询云端原始数据 ==========')
      this.todayDebug.status = '查询中...'

      try {
        const { productID, deviceName } = this.getTodayBleIdentity()
        if (!productID || !deviceName) {
          throw new Error('未连接设备')
        }

        console.log('[DEBUG] 查询设备:', { productID, deviceName })

        const now = new Date()
        const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
        const endMs = now.getTime()
        const todayKey = now.toISOString().split('T')[0]

        console.log('[DEBUG] 查询时间范围:', {
          start: new Date(startMs).toLocaleString(),
          end: new Date(endMs).toLocaleString()
        })

        const dataTypes = [
          { id: 'day_steps', name: '运动' },
          { id: 'heart_rate', name: '心率' },
          { id: 'lux', name: '光照' },
          { id: 'sleep_time', name: '睡眠' }
        ]

        let totalFound = 0
        const results = []

        for (const type of dataTypes) {
          console.log(`[DEBUG] ========== 查询${type.name}数据 ==========`)

          let timeEnd = endMs
          if (type.id === 'sleep_time') {
            const { apiEndMs } = getSleepDayRange(todayKey)
            timeEnd = apiEndMs
          }

          const resp = await devicePropertyLog({
            productID,
            deviceName,
            dataID: type.id,
            timeStart: String(startMs),
            timeEnd: String(timeEnd),
            self: true,
            hideLoading: true,
            _t: Date.now()
          })

          console.log(`[DEBUG] ${type.name}响应:`, JSON.stringify(resp, null, 2))

          const list = Array.isArray(resp?.data?.list) ? resp.data.list : []
          console.log(`[DEBUG] ${type.name}数据条数:`, list.length)

          if (list.length > 0) {
            totalFound += list.length
            results.push(`${type.name}: ${list.length}条`)

            console.log(`[DEBUG] ========== ${type.name}数据详情 ==========`)
            list.forEach((item, idx) => {
              console.log(`[DEBUG] ${type.name}[${idx}]:`, {
                设备名: item.deviceName,
                值: item.value,
                时间戳: item.timestamp
              })
            })
          } else {
            results.push(`${type.name}: 0条`)
          }
        }

        console.log('[DEBUG] ========== 查询汇总 ==========')
        console.log('[DEBUG] 总数据条数:', totalFound)
        console.log('[DEBUG] 各类型数据:', results.join(', '))

        this.todayDebug.status = `查询完成 (${totalFound}条)`

        uni.showModal({
          title: '云端数据查询',
          content: `${results.join('\n')}\n\n总计: ${totalFound}条\n详情请查看控制台`,
          showCancel: false
        })

        console.log('[DEBUG] =======================================')
      } catch (e) {
        console.error('[DEBUG] 查询失败:', e)
        this.todayDebug.status = '查询失败'
        uni.showToast({
          title: '查询失败: ' + (e.message || e),
          icon: 'none'
        })
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.debug-page {
  min-height: 100vh;
  background: #F5F7FB;
  padding: 20rpx;
  padding-bottom: 100rpx;
}

.debug-header {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 16rpx;
  padding: 32rpx;
  margin-bottom: 20rpx;
}

.debug-title {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  color: #FFFFFF;
  margin-bottom: 8rpx;
}

.debug-subtitle {
  display: block;
  font-size: 24rpx;
  color: rgba(255,255,255,0.8);
}

.debug-section {
  margin-bottom: 20rpx;
}

.section-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #1A1F36;
  margin-bottom: 16rpx;
  padding-left: 8rpx;
}

.title-text {
  font-size: 28rpx;
  font-weight: 600;
  color: #1A1F36;
}

.debug-btn {
  background: #FFFFFF;
  border-radius: 12rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border-left: 4rpx solid;
  box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.06);
}

.debug-btn.primary {
  border-left-color: #667eea;
}

.debug-btn.success {
  border-left-color: #A3D977;
}

.debug-btn.warning {
  border-left-color: #FFB946;
}

.debug-btn.info {
  border-left-color: #4A90E2;
}

.btn-text {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #1A1F36;
  margin-bottom: 8rpx;
}

.btn-desc {
  display: block;
  font-size: 24rpx;
  color: #7784A0;
  line-height: 36rpx;
}

.info-card {
  background: #FFFFFF;
  border-radius: 12rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.06);
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16rpx 0;
  border-bottom: 1rpx solid #F0F2F8;
}

.info-row:last-child {
  border-bottom: none;
}

.info-label {
  font-size: 28rpx;
  color: #4A5162;
}

.info-value {
  font-size: 28rpx;
  color: #1A1F36;
  font-weight: 500;
}

.result-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  background: #FFFFFF;
  border-radius: 12rpx;
  padding: 24rpx;
  box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.06);
}

.result-card.success {
  background: #F0F9FF;
  border: 1rpx solid #A3D977;
}

.result-card.error {
  background: #FFF5F5;
  border: 1rpx solid #FF6B6B;
}

.result-icon {
  font-size: 48rpx;
  align-self: center;
}

.result-message {
  font-size: 30rpx;
  font-weight: 600;
  color: #1A1F36;
  text-align: center;
}

.result-details {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid rgba(0,0,0,0.1);
}

.details-text {
  font-size: 24rpx;
  color: #4A5162;
  line-height: 36rpx;
  white-space: pre-wrap;
}

.debug-footer {
  text-align: center;
  padding: 32rpx;
  margin-top: 20rpx;
}

.footer-text {
  font-size: 24rpx;
  color: #999;
}

.info-input {
  font-size: 28rpx;
  color: #1A1F36;
  padding: 8rpx 12rpx;
  border: 1rpx solid #e0e0e0;
  border-radius: 8rpx;
  background: #f8f8f8;
}

.picker-value {
  font-size: 28rpx;
  color: #1A1F36;
  padding: 8rpx 12rpx;
  border: 1rpx solid #e0e0e0;
  border-radius: 8rpx;
  background: #f8f8f8;
  text-align: right;
  min-width: 200rpx;
}

/* 存储弹窗样式 */
.storage-modal-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

.storage-modal {
  width: 680rpx;
  max-height: 80vh;
  background: #FFFFFF;
  border-radius: 24rpx;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.storage-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 32rpx;
  border-bottom: 1rpx solid #F0F2F8;
}

.storage-modal-title {
  font-size: 32rpx;
  font-weight: 600;
  color: #1A1F36;
}

.storage-modal-close {
  font-size: 36rpx;
  color: #999;
  padding: 8rpx;
}

.storage-modal-content {
  flex: 1;
  padding: 24rpx;
  max-height: 60vh;
}

.storage-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 80rpx 0;
}

.storage-empty-text {
  font-size: 28rpx;
  color: #999;
}

.storage-item {
  background: #F5F7FB;
  border-radius: 12rpx;
  padding: 20rpx;
  margin-bottom: 16rpx;
}

.storage-item-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.storage-key {
  font-size: 26rpx;
  font-weight: 600;
  color: #667eea;
  word-break: break-all;
}

.storage-copy-btn {
  font-size: 24rpx;
  color: #4A90E2;
  padding: 4rpx 12rpx;
  background: #E3F2FD;
  border-radius: 8rpx;
}

.storage-value {
  font-size: 24rpx;
  color: #4A5162;
  line-height: 36rpx;
  word-break: break-all;
  font-family: monospace;
}

.storage-modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx 32rpx;
  border-top: 1rpx solid #F0F2F8;
}

.storage-count {
  font-size: 26rpx;
  color: #7784A0;
}

.storage-close-btn {
  font-size: 28rpx;
  color: #667eea;
  font-weight: 600;
}

.sqlite-batch-item {
  background: #F8F9FB;
  border-radius: 12rpx;
  padding: 20rpx;
  margin-bottom: 16rpx;
  border: 1rpx solid #E9ECF4;
}

.batch-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
  padding-bottom: 12rpx;
  border-bottom: 1rpx solid #E0E4ED;
}

.batch-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #1A1F36;
}

.batch-count {
  font-size: 24rpx;
  color: #667eea;
  background: #E8EEFF;
  padding: 4rpx 12rpx;
  border-radius: 12rpx;
  font-weight: 600;
}

.batch-info {
  display: flex;
  align-items: center;
  margin-bottom: 8rpx;
}

.batch-label {
  font-size: 24rpx;
  color: #7784A0;
  width: 140rpx;
  flex-shrink: 0;
}

.batch-value {
  font-size: 24rpx;
  color: #1A1F36;
  word-break: break-all;
}

// BLE设备原子操作样式
.status-badge {
  font-size: 24rpx;
  padding: 4rpx 12rpx;
  border-radius: 12rpx;
  font-weight: 600;
}

.status-badge.idle {
  background: #F0F2F8;
  color: #7784A0;
}

.status-badge.scanning {
  background: #FFF4E6;
  color: #FFB946;
}

.status-badge.connected {
  background: #E8F5E9;
  color: #A3D977;
}

.status-badge.disconnected {
  background: #FFEBEE;
  color: #EF5350;
}

.disabled {
  opacity: 0.5;
  pointer-events: none;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 60rpx 0;
}

.empty-text {
  font-size: 28rpx;
  color: #999;
}

.device-item {
  background: #F8F9FB;
  border-radius: 12rpx;
  padding: 20rpx;
  margin-bottom: 12rpx;
  border: 1rpx solid #E9ECF4;
}

.device-info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.device-name {
  font-size: 28rpx;
  font-weight: 600;
  color: #1A1F36;
}

.device-signal {
  font-size: 24rpx;
  padding: 4rpx 12rpx;
  border-radius: 12rpx;
  background: #E8EEFF;
  color: #4A90E2;
}

.device-signal.signal-excellent {
  background: #E8F5E9;
  color: #A3D977;
}

.device-signal.signal-good {
  background: #E8EEFF;
  color: #4A90E2;
}

.device-signal.signal-fair {
  background: #FFF4E6;
  color: #FFB946;
}

.device-signal.signal-weak {
  background: #FFEBEE;
  color: #EF5350;
}

.device-id {
  font-size: 24rpx;
  color: #7784A0;
  font-family: monospace;
}

.device-actions {
  display: flex;
  gap: 12rpx;
  margin-top: 12rpx;
}

.device-btn {
  flex: 1;
  padding: 16rpx;
  border-radius: 8rpx;
  text-align: center;
}

.device-btn.primary {
  background: #667eea;
}

.device-btn.info {
  background: #4A90E2;
}

.device-btn-text {
  font-size: 26rpx;
  color: #FFFFFF;
  font-weight: 600;
}
</style>
