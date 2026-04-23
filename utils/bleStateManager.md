# BLE 状态管理器 - 使用指南

## 概述

将分散的全局变量按功能分组管理，提供统一的状态访问接口。

## 状态分组

### 1. BleConnectionState - 连接状态
```typescript
bleState.connection.isConnected          // 是否已连接
bleState.connection.connectedDeviceName // 当前连接的设备名
bleState.connection.deviceIdForSync      // 设备ID（用于同步）
bleState.connection.helloAcknowledged   // 是否完成握手

// 便捷方法
bleState.connection.setConnected(name, id)
bleState.connection.setDisconnected()
bleState.connection.isDeviceConnected(name)
bleState.connection.displayName
```

### 2. BleScanState - 扫描状态
```typescript
bleState.scan.scanning      // 是否正在扫描
bleState.scan.showAvailable  // 是否显示可用设备列表
bleState.scan.devices        // 可用设备列表

// 便捷方法
bleState.scan.startScan()
bleState.scan.stopScan()
bleState.scan.reset()
```

### 3. BleReconnectState - 重连状态
```typescript
bleState.reconnect.resolveByNameTarget  // 按名称查找的目标
bleState.reconnect.reconnectLoadingKey  // 重连 loading 标识
bleState.reconnect.resolveByNameTimer   // 超时定时器
bleState.reconnect.switchingDevice      // 切换设备标志

// 便捷方法
bleState.reconnect.clear()
bleState.reconnect.clearTimer()
bleState.reconnect.isReconnecting()
bleState.reconnect.isLoading()
```

### 4. BleOperationFlags - 操作标志
```typescript
bleState.flags.manualDisconnecting  // 用户手动断开标志
bleState.flags.autoConnectLock       // 自动连接锁
```

### 5. BleLoadingState - Loading 状态
```typescript
bleState.loading.currentTitle   // 当前 loading 标题
bleState.loading.clear()         // 清空标题
bleState.loading.isLoading(title)
```

### 6. BleTimerManager - 定时器管理
```typescript
bleState.timers.connectTimer        // 连接超时定时器
bleState.timers.idleDisconnectTimer // 空闲断开定时器

// 便捷方法
bleState.timers.clearConnectTimer()
bleState.timers.clearIdleTimer()
bleState.timers.clearAll()
```

### 7. BleEventHandler - 事件处理
```typescript
bleState.events.tempHandler   // 临时事件处理器
bleState.events.setTempHandler(handler)
bleState.events.clearTempHandler()
```

### 8. BleSecurityConfig - 安全配置
```typescript
bleState.security.bleSecretKey    // 当前密钥
bleState.security.bleFallbackKey  // 备用密钥
bleState.security.currentKey
```

## 迁移示例

### 旧代码（分散变量）
```typescript
// 检查连接状态
if (this.isConnected && this.connectedDeviceName === deviceName) {
  // ...
}

// 设置连接
this.isConnected = true
this.connectedDeviceName = name
this.deviceIdForSync = id

// 清理重连状态
this.resolveByNameTarget = null
this.reconnectLoadingKey = ''
if (this.resolveByNameTimer) {
  clearTimeout(this.resolveByNameTimer)
  this.resolveByNameTimer = null
}
```

### 新代码（统一管理）
```typescript
// 检查连接状态
if (bleState.connection.isDeviceConnected(deviceName)) {
  // ...
}

// 设置连接
bleState.connection.setConnected(name, id)

// 清理重连状态
bleState.reconnect.clear()
```

## 便捷方法

### 获取设备信息
```typescript
const info = bleState.getDeviceInfo()
// { name: string, id: string, connected: boolean }
```

### 获取当前状态描述
```typescript
const state = bleState.getStateDescription()
// 'Idle' | 'Scanning' | 'Connecting' | 'Connected (Waiting Hello)' | 'Connected (Ready)' | 'Reconnecting'
```

### 完全重置
```typescript
bleState.resetAll()
```

## 优势

1. **类型安全**：每个状态类都有明确的类型定义
2. **封装性**：相关状态集中管理
3. **可维护性**：添加/修改状态更容易
4. **可测试性**：可以独立测试每个状态类
5. **代码清晰**：语义化的方法名，代码意图更明确
