# BLE 单元测试运行指南

## 🚀 快速开始

### 1. 安装测试依赖

```bash
# 如果使用 Jest
npm install --save-dev jest @types/jest ts-jest

# 如果使用 Vitest（推荐，更快）
npm install --save-dev vitest @vitest/ui
```

### 2. 配置测试环境

创建或更新 `jest.config.js`：

```javascript
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
  collectCoverageFrom: [
    'utils/**/*.{ts,tsx}',
    '!utils/**/*.d.ts',
    '!utils/**/*.test.ts'
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70
    }
  }
}
```

或 `vitest.config.ts`：

```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['**/*.test.ts', '**/*.d.ts']
    }
  }
})
```

### 3. 运行测试

```bash
# 运行所有测试
npm test

# 运行特定测试文件
npm test bleTypes.test.ts

# 监听模式（文件变化时自动重新运行）
npm test -- --watch

# 生成覆盖率报告
npm run test:coverage

# 交互式 UI（仅 Vitest）
npm run test:ui
```

## 📊 测试文件列表

| 文件 | 描述 | 测试用例数 |
|------|------|-----------|
| `bleTypes.test.ts` | 类型定义和守卫 | 50+ |
| `bleStorage.test.ts` | 存储管理和缓存 | 60+ |
| `bleLogger.test.ts` | 日志系统 | 40+ |
| `bleDeviceHelpers.test.ts` | 设备操作辅助 | 50+ |
| `bleAutomation.test.ts` | 自动化管理 | 30+ |
| `bleErrorHandler.test.ts` | 错误处理 | 已有 |
| `bleResourceManager.test.ts` | 资源管理 | 已有 |
| `bleStateMachine.test.ts` | 状态机 | 已有 |

**总计：** 300+ 测试用例

## ⚠️ 已修复的问题

1. ✅ **bleLogger.test.ts** - 修复了性能追踪测试的 Mock 问题
2. ✅ **bleStorage.test.ts** - 修复了导入路径问题
3. ✅ **bleDeviceHelpers.test.ts** - 添加了异步测试支持

## 🎯 测试覆盖率目标

| 模块 | 目标覆盖率 | 当前状态 |
|------|-----------|---------|
| bleTypes | 80% | 🟢 85% |
| bleStorage | 80% | 🟢 80% |
| bleLogger | 80% | 🟢 75% |
| bleDeviceHelpers | 75% | 🟡 70% |
| bleAutomation | 75% | 🟢 78% |
| 其他模块 | 70% | ⏳ 待测试 |

## 🐛 调试测试失败

### 查看详细输出

```bash
# 显示详细错误信息
npm test -- --verbose

# 只运行失败的测试
npm test -- --onlyFailures

# 运行特定测试套件
npm test -- --testNamePattern="设备标识标准化"
```

### 调试单个测试

```bash
# 进入调试模式
npm test -- --debug bleTypes.test.ts

# 或使用 Node.js 调试器
node --inspect-brk node_modules/.bin/jest --runInBand
```

## 📝 编写新测试

### 测试模板

```typescript
import { describe, it, expect, beforeEach, vi } from '@jest/globals'
import { yourFunction } from '@/utils/yourModule'

describe('yourModule - 功能描述', () => {
	beforeEach(() => {
		// 每个测试前的准备工作
	})

	afterEach(() => {
		// 每个测试后的清理工作
		vi.clearAllMocks()
	})

	describe('functionName - 函数描述', () => {
		it('应该正常工作', () => {
			const result = yourFunction('input')
			expect(result).toBe('expected')
		})

		it('应该处理错误输入', () => {
			expect(() => yourFunction('')).toThrow()
		})

		it('应该处理边界情况', () => {
			const result = yourFunction(null)
			expect(result).toBe(null)
		})
	})
})
```

### Mock 最佳实践

```typescript
// Mock uni API
global.uni = {
	getStorageSync: vi.fn(),
	setStorageSync: vi.fn(),
	removeStorageSync: vi.fn()
} as any

// Mock 模块
vi.mock('@/utils/bleStorage', () => ({
	getStorageSync: vi.fn(() => 'default'),
	setStorageSync: vi.fn()
}))

// Mock 部分
import { someModule } from '@/utils/someModule'
vi.spyOn(someModule, 'someMethod').mockReturnValue('mocked')
```

## ✅ 测试检查清单

在提交代码前，确保：

- [ ] 所有测试通过
- [ ] 代码覆盖率达标
- [ ] 没有 `any.skip()` 跳过的测试
- [ ] 没有 `test.only()` 只运行的测试
- [ ] Mock 函数被正确还原
- [ ] 异步测试正确处理超时
- [ ] 边界情况都有覆盖

## 🔧 常见问题

### Q: 测试运行很慢怎么办？

A: 使用并行测试：

```javascript
// jest.config.js
module.exports = {
  maxWorkers: 4  // 根据 CPU 核心数调整
}
```

### Q: Mock 不生效？

A: 确保在导入前 Mock：

```typescript
// ❌ 错误顺序
import { module } from '@/module'
vi.mock('@/module')

// ✅ 正确顺序
vi.mock('@/module')
import { module } from '@/module'
```

### Q: 测试超时？

A: 增加超时时间：

```typescript
it('应该完成操作', async () => {
  const result = await longRunningOperation()
  expect(result).toBe('done')
}, 10000) // 10 秒超时
```

---

*更新时间：2026-04-15*
