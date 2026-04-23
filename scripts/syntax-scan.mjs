#!/usr/bin/env node

/**
 * BLE 语法问题扫描工具
 *
 * 扫描项目中潜在的语法问题
 */

import fs from 'fs'
import path from 'path'
import { globSync } from 'glob'

// 扫描结果
const issues = []

// 颜色输出
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  cyan: '\x1b[36m'
}

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`)
}

function addIssue(file, line, type, message, severity = 'error') {
  issues.push({ file, line, type, message, severity })
}

/**
 * 扫描Vue文件的methods对象中的TypeScript类型注解
 */
function scanVueMethodsForTSAnnotations(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8')
    const lines = content.split('\n')

    let inMethods = false
    let methodsIndent = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      // 检测 methods 对象开始
      if (trimmed.includes('methods:') || trimmed.includes('methods:')) {
        inMethods = true
        methodsIndent = line.search(/\S/)
      }

      // 检测 methods 对象结束
      if (inMethods && /^\}\s*[,\);]?$/.test(trimmed)) {
        inMethods = false
      }

      // 在 methods 中检查 TypeScript 类型注解
      if (inMethods && trimmed.includes('function')) {
        // 检查参数中是否有类型注解
        const tsParamPatterns = [
          /:\s*Function\s*[,\)]/,     // handler: Function
          /:\s*number\s*[,\)]/,      // delay: number
          /:\s*string\s*[,\)]/,      // name: string
          /:\s*boolean\s*[,\)]/,     // flag: boolean
          /:\s*object\s*[,\)]/,     // options: object
          /:\s*any\s*[,\)]/,        // data: any
        ]

        for (const pattern of tsParamPatterns) {
          if (pattern.test(trimmed)) {
            addIssue(
              filePath,
              i + 1,
              'Vue 2 Methods 类型注解',
              `发现 TypeScript 类型注解: ${trimmed.substring(0, 50)}...`,
              'error'
            )
          }
        }
      }

      // 检查箭头函数参数类型注解
      if (inMethods && trimmed.match(/\w+\s*:\s*(Function|number|string|boolean|object|any)\s*[,\)]/)) {
        addIssue(
          filePath,
          i + 1,
          '箭头函数类型注解',
          `发现类型注解: ${trimmed.substring(0, 50)}...`,
          'error'
        )
      }
    }
  } catch (error) {
    log(`无法读取文件: ${filePath}`, 'yellow')
  }
}

/**
 * 扫描 utils 目录下的 .ts 文件
 */
function scanUtilsFiles() {
  const utilsDir = '/Users/milang02/ble-app/utils'

  if (!fs.existsSync(utilsDir)) {
    log('utils 目录不存在', 'yellow')
    return
  }

  const files = fs.readdirSync(utilsDir)
    .filter(file => file.endsWith('.ts'))

  log(`扫描 ${files.length} 个 utils 文件...`, 'cyan')

  for (const file of files) {
    const filePath = path.join(utilsDir, file)

    try {
      const content = fs.readFileSync(filePath, 'utf8')

      // 检查是否有导入到不存在的模块
      const importMatches = content.matchAll(/from ['"]([^'"]+)['"]/g) || []
      for (const match of importMatches) {
        const importPath = match[1]

        // 检查是否是相对路径导入
        if (importPath.startsWith('@/')) {
          const fullPath = importPath.replace('@/', '/Users/milang02/ble-app/')
          if (!fs.existsSync(fullPath + '.ts') && !fs.existsSync(fullPath)) {
            addIssue(filePath, 0, '缺失的导入', `导入的模块不存在: ${importPath}`, 'warning')
          }
        }
      }

      // 检查是否有类型断言但没有导入类型
      if (content.includes('expect(') && !content.includes('@types/')) {
        addIssue(filePath, 0, 'Jest类型问题', '使用expect但可能缺少@types导入', 'warning')
      }

    } catch (error) {
      log(`无法读取文件: ${filePath}`, 'yellow')
    }
  }
}

/**
 * 扫描 pages 目录下的所有 Vue 文件
 */
function scanPagesFiles() {
  const pagesDir = '/Users/milang02/ble-app/pages'

  if (!fs.existsSync(pagesDir)) {
    log('pages 目录不存在', 'yellow')
    return
  }

  // 递归查找所有.vue文件
  function findVueFiles(dir, fileList = []) {
    const files = fs.readdirSync(dir, { withFileTypes: true })

    for (const file of files) {
      const fullPath = path.join(dir, file.name)

      if (file.isDirectory()) {
        findVueFiles(fullPath, fileList)
      } else if (file.name.endsWith('.vue')) {
        fileList.push(fullPath)
      }
    }

    return fileList
  }

  const vueFiles = findVueFiles(pagesDir)

  log(`扫描 ${vueFiles.length} 个 Vue 文件...`, 'cyan')

  for (const filePath of vueFiles) {
    scanVueFile(filePath)
  }
}

/**
 * 扫描单个Vue文件
 */
function scanVueFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8')
    const lines = content.split('\n')

    let inTemplate = false
    let inScript = false
    let scriptLine = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      // 检测 template 部分
      if (trimmed.includes('<template>') || trimmed.includes('<template ')) {
        inTemplate = true
        inScript = false
      }

      // 检测 script 部分
      if (trimmed.includes('<script>') || trimmed.includes('<script ')) {
        inTemplate = false
        inScript = true
        scriptLine = i + 1
      }

      // 只在 script 部分检查语法
      if (inScript) {
        // 检查 TypeScript 类型注解
        const patterns = [
          // 函数参数类型注解
          /:\s*(?:Function|number|string|boolean|object|any|void)\s*[,\)]/,
          // 箭头函数类型注解
          /\w+\s*:\s*(?:Function|number|string|boolean|object|any)\s*[,\)]/,
          // 对象方法类型注解
          /function\s*\w+\s*\([^)]*:\s*(?:Function|number|string)/,
          // async/await 中的类型注解
          /\bawait\s+[\w.]+\s*:\s*Promise/
        ]

        for (const pattern of patterns) {
          if (pattern.test(trimmed)) {
            addIssue(
              filePath,
              i + 1,
              'Vue Script 语法',
              `发现 TypeScript 类型注解: ${trimmed.substring(0, 50)}...`,
              'error'
            )
          }
        }
      }
    }
  } catch (error) {
    log(`无法扫描文件: ${filePath}`, 'yellow')
  }
}

/**
 * 扫描测试文件的语法问题
 */
function scanTestFiles() {
  const testsDir = '/Users/milang02/ble-app/tests'

  if (!fs.existsSync(testsDir)) {
    return
  }

  const testFiles = [
    ...globSync('**/*.test.ts', { cwd: testsDir }),
    ...globSync('integration/*.test.ts', { cwd: testsDir }),
    ...globSync('performance/*.test.ts', { cwd: testsDir }),
    ...globSync('e2e/*.test.ts', { cwd: testsDir })
  ]

  log(`扫描 ${testFiles.length} 个测试文件...`, 'cyan')

  for (const filePath of testFiles) {
    try {
      const content = fs.readFileSync(filePath, 'utf8')

      // 检查导入语句
      const importMatches = content.matchAll(/import\s+.*from\s+['"]([^'"]+)['"]/g) || []
      for (const match of importMatches) {
        const importPath = match[1]

        // 检查是否使用 @/ 路径别名
        if (importPath.startsWith('@/')) {
          const fullPath = importPath.replace('@/', '/Users/milang02/ble-app/')
          if (!fs.existsSync(fullPath + '.ts') && !fs.existsSync(fullPath)) {
            addIssue(
              filePath,
              0,
              '导入路径问题',
              `模块可能不存在: ${importPath}`,
              'warning'
            )
          }
        }
      }

      // 检查是否有未mock的uni API调用
      if (content.includes('uni.') && !content.includes('global.uni')) {
        addIssue(
          filePath,
          0,
          'Mock问题',
          '使用 uni. 但未设置 global.uni mock',
          'warning'
        )
      }

    } catch (error) {
      log(`无法扫描测试文件: ${filePath}`, 'yellow')
    }
  }
}

/**
 * 检查导入依赖问题
 */
function checkImportDependencies() {
  const packageJson = '/Users/milang02/ble-app/package.json'

  try {
    const pkg = JSON.parse(fs.readFileSync(packageJson, 'utf8'))

    // 检查是否有未安装的依赖
    if (pkg.dependencies) {
      for (const dep in pkg.dependencies) {
        // 检查 node_modules 是否存在
        const modulePath = `/Users/milang02/ble-app/node_modules/${dep}`
        if (!fs.existsSync(modulePath)) {
          addIssue(
            'package.json',
            0,
            '依赖未安装',
            `依赖包可能未安装: ${dep}`,
            'warning'
          )
        }
      }
    }

  } catch (error) {
    log('无法检查 package.json', 'yellow')
  }
}

/**
 * 主扫描函数
 */
function main() {
  log('🔍 BLE 项目语法问题扫描', 'cyan')
  log('========================================', 'cyan')
  log('')

  // 扫描 pages 目录
  scanPagesFiles()

  // 扫描 utils 目录
  scanUtilsFiles()

  // 扫描测试文件
  scanTestFiles()

  // 检查导入依赖
  checkImportDependencies()

  // 输出结果
  log('')
  log('========================================', 'cyan')
  log('📊 扫描结果统计', 'cyan')
  log('========================================', 'cyan')
  log('')

  const errorCount = issues.filter(i => i.severity === 'error').length
  const warningCount = issues.filter(i => i.severity === 'warning').length

  if (errorCount === 0 && warningCount === 0) {
    log('✅ 未发现语法问题！', 'green')
  } else {
    if (errorCount > 0) {
      log(`❌ 发现 ${errorCount} 个错误`, 'red')
    }
    if (warningCount > 0) {
      log(`⚠️  发现 ${warningCount} 个警告`, 'yellow')
    }

    log('')
    log('详细问题列表：', 'cyan')
    log('')

    // 按严重程度排序显示
    const sortedIssues = [...issues].sort((a, b) => {
      const severityOrder = { error: 0, warning: 1 }
      return severityOrder[a.severity] - severityOrder[b.severity]
    })

    for (const issue of sortedIssues) {
      const severity = issue.severity === 'error' ? '❌' : '⚠️'
      const color = issue.severity === 'error' ? 'red' : 'yellow'
      const fileName = path.relative('/Users/milang02/ble-app', issue.file)

      log(`${severity} ${fileName}:${issue.line}`, color)
      log(`   类型: ${issue.type}`, color)
      log(`   问题: ${issue.message}`, color)
      log('')
    }
  }

  // 保存扫描结果到文件
  const reportPath = '/Users/milang02/ble-app/docs/SYNTAX_SCAN_REPORT.json'
  const report = {
    timestamp: new Date().toISOString(),
    summary: {
      total: issues.length,
      errors: errorCount,
      warnings: warningCount
    },
    issues: issues
  }

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))

  log('========================================')
  log(`📄 扫描报告已保存: ${reportPath}`)
  log('========================================')
}

// 执行扫描
main()
