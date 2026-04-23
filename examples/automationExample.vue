/**
 * 自动化使用示例
 *
 * 这个文件展示了如何使用自动化管理器，让所有优化自动生效
 */

<!-- 示例：在 App.vue 中初始化 -->
<template>
  <view>
    <!-- 你的应用内容 -->
  </view>
</template>

<script>
// 方式 1：在 App.vue 中全局初始化（推荐）
import { onLaunch } from '@dcloudio/uni-app'
import { initBleAutomation } from '@/utils/bleAutomation'

export default {
  onLaunch() {
    // 🚀 一行代码搞定！
    initBleAutomation()

    console.log('✅ BLE 自动化已启动')
    console.log('📝 所有优化自动生效，无需手动操作')
  }
}
</script>

<!-- 示例：在设备页面中使用 -->
<template>
  <view class="device-page">
    <view v-for="device in devices" :key="device.deviceId">
      {{ device.name }}
    </view>
  </view>
</template>

<script>
import { ref, onUnmounted } from 'vue'
import { getStorageSync, setStorageSync } from '@/utils/bleStorage'
import { logger } from '@/utils/bleLogger'

// 方式 2：Vue 3 Composition API
export default {
  setup() {
    const devices = ref([])

    // ✅ 加载设备（自动从缓存读取）
    const loadDevices = () => {
      devices.value = getStorageSync('MY_DEVICES_CACHED') || []
      logger.connection.info('设备已加载', { count: devices.value.length })
    }

    // ✅ 保存设备（自动失效缓存、自动批量写入）
    const saveDevices = () => {
      setStorageSync('MY_DEVICES_CACHED', devices.value)
      logger.connection.info('设备已保存')
    }

    // 页面加载时读取
    loadDevices()

    return {
      devices,
      loadDevices,
      saveDevices
    }
  }
}
</script>

<!-- 示例：Options API -->
<script>
import { getStorageSync, setStorageSync } from '@/utils/bleStorage'

export default {
  data() {
    return {
      devices: []
    }
  },

  onLoad() {
    // ✅ 加载设备
    this.devices = getStorageSync('MY_DEVICES_CACHED') || []
  },

  methods: {
    addDevice(device) {
      this.devices.push(device)

      // ✅ 保存设备（自动处理所有优化）
      setStorageSync('MY_DEVICES_CACHED', this.devices)

      // 就这样！无需手动：
      // ❌ invalidateCache()
      // ❌ batchStorage.flush()
      // ❌ 其他任何操作
    }
  },

  // ✅ 页面卸载（自动刷新批量存储）
  onUnload() {
    // 不需要写任何代码！
    // 自动化会在你执行完 onUnload 后自动刷新
  }
}
</script>

<!-- 示例：数据上报 -->
<script>
import { addPendingUpload } from '@/utils/bleDataUpload'
import { logger } from '@/utils/bleLogger'

export default {
  methods: {
    async handleDataReceived(data) {
      // ✅ 添加数据到上报队列
      // 自动批量、自动重试、自动溢出处理
      addPendingUpload(this.deviceName, this.productID, data)

      logger.data.info('数据已添加到队列')

      // 就这样！无需关心：
      // ❌ 队列满了吗？
      // ❌ 需要手动批量吗？
      // ❌ 失败了要重试吗？
      // ❌ 应用后台了怎么办？
    }
  }
}
</script>

<!-- 示例：混合使用 -->
<script>
import { ref, onMounted } from 'vue'
import {
  getStorageSync,
  setStorageSync,
  invalidateCache,
  batchStorage
} from '@/utils/bleStorage'
import { useBleAutomation } from '@/utils/bleAutomation'

export default {
  setup() {
    const { getStatus, flush, invalidate } = useBleAutomation()
    const data = ref(null)

    onMounted(() => {
      // ✅ 正常使用（自动化在后台工作）
      data.value = getStorageSync('MY_DATA')

      // ✅ 如果需要，也可以手动控制
      // invalidate('MY_DATA')  // 手动失效缓存
      // flush()                  // 手动刷新批量存储
    })

    // 查看自动化状态
    const checkAutomationStatus = () => {
      const status = getStatus()
      console.log('自动化状态:', status)
    }

    return {
      data,
      checkAutomationStatus
    }
  }
}
</script>
