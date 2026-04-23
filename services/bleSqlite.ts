// #ifdef APP-PLUS
/**
 * SQLite 数据库管理模块
 * 用于存储待上报的蓝牙数据
 */

// ========== 常量配置 ==========
const DB_NAME = 'ble-pending-uploads'
const DB_PATH = '_doc/ble-pending-uploads.db'
const TABLE_PENDING_UPLOADS = 'pending_uploads'

// SQLite 操作常量
const SQLITE_TIMEOUT_MS = 3000
const SQLITE_BATCH_SIZE = 100
const SQLITE_MAX_RECORDS = 50000

// 数据验证常量
const MIN_DEVICE_NAME_LENGTH = 1
const MAX_DEVICE_NAME_LENGTH = 256
const MIN_PAYLOAD_SIZE = 1

// SQL 语句
const SQL_CREATE_TABLE = `
	CREATE TABLE IF NOT EXISTS ${TABLE_PENDING_UPLOADS} (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		device_name TEXT NOT NULL,
		product_id TEXT,
		payload TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		batch_id TEXT
	)
`

const SQL_CREATE_INDEX = `
	CREATE INDEX IF NOT EXISTS idx_device_name ON ${TABLE_PENDING_UPLOADS}(device_name)
`

const SQL_CREATE_INDEX_BATCH = `
	CREATE INDEX IF NOT EXISTS idx_batch_id ON ${TABLE_PENDING_UPLOADS}(batch_id)
`

const SQL_INSERT = `
	INSERT INTO ${TABLE_PENDING_UPLOADS} (device_name, product_id, payload, created_at)
	VALUES (?, ?, ?, ?)
`

const SQL_SELECT_ALL = `
	SELECT id, device_name, product_id, payload, created_at
	FROM ${TABLE_PENDING_UPLOADS}
	ORDER BY created_at ASC
`

const SQL_DELETE_BY_DEVICE = `
	DELETE FROM ${TABLE_PENDING_UPLOADS} WHERE device_name = ?
`

const SQL_DELETE_ALL = `
	DELETE FROM ${TABLE_PENDING_UPLOADS}
`

const SQL_DELETE_BY_IDS = `
	DELETE FROM ${TABLE_PENDING_UPLOADS}
	WHERE id IN (${Array(100).fill('?').join(',')})
`

const SQL_SELECT_COUNT = `
	SELECT COUNT(*) as count FROM ${TABLE_PENDING_UPLOADS}
`

const SQL_DELETE_OLD = `
	DELETE FROM ${TABLE_PENDING_UPLOADS}
	WHERE id IN (
		SELECT id FROM ${TABLE_PENDING_UPLOADS}
		ORDER BY created_at DESC
		LIMIT -1 OFFSET ${SQLITE_MAX_RECORDS}
	)
`

type PendingUploadRow = {
	id: number
	device_name: string
	product_id: string | null
	payload: string
	created_at: number
}

type PendingUploadData = {
	id: number
	deviceName: string
	productId: string
	payload: Record<string, any>
}

/**
 * 打开数据库（如果已打开则直接返回成功）
 */
function openDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		plus.sqlite.openDatabase({
			name: DB_NAME,
			path: DB_PATH,
			success: () => {
				console.log('[SQLite] 数据库打开成功')
				resolve()
			},
			fail: (err: any) => {
				// 如果数据库已经打开（-1402），视为成功
				if (err?.code === -1402) {
					console.log('[SQLite] 数据库已打开，跳过')
					resolve()
				} else {
					console.error('[SQLite] 数据库打开失败', err)
					reject(err)
				}
			}
		})
	})
}

/**
 * 关闭数据库
 */
function closeDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		plus.sqlite.closeDatabase({
			name: DB_NAME,
			success: () => {
				console.log('[SQLite] 数据库关闭成功')
				resolve()
			},
			fail: (err: any) => {
				console.error('[SQLite] 数据库关闭失败', err)
				reject(err)
			}
		})
	})
}

/**
 * 转义 SQL 值
 * HTML5+ SQLite API 不支持参数化查询，需要手动替换 ? 占位符
 */
function escapeSqlValue(value: any): string {
	if (value === null || value === undefined) {
		return 'NULL'
	}
	if (typeof value === 'number') {
		return String(value)
	}
	if (typeof value === 'boolean') {
		return value ? '1' : '0'
	}
	// 字符串类型：转义单引号并包裹单引号
	const stringValue = String(value)
	return `'${stringValue.replace(/'/g, "''")}'`
}

/**
 * 手动替换 SQL 中的 ? 占位符
 * HTML5+ SQLite API 不支持参数化查询，需要手动替换
 */
function replacePlaceholders(sql: string, data?: any[]): string {
	if (!data || data.length === 0) {
		return sql
	}

	let result = sql
	let index = 0
	// 使用正则表达式逐个替换 ? 占位符
	result = result.replace(/\?/g, () => {
		if (index < data.length) {
			const escaped = escapeSqlValue(data[index])
			index++
			return escaped
		}
		return '?'
	})

	return result
}

/**
 * 执行 SQL 语句
 */
function executeSql(sql: string, data?: any[]): Promise<void> {
	return new Promise((resolve, reject) => {
		// 手动替换 ? 占位符
		const finalSql = replacePlaceholders(sql, data)
		// const sqlShort = finalSql.length > 100 ? finalSql.substring(0, 100) + '...' : finalSql
		// console.log('[SQLite] executeSql 开始:', sqlShort)

		// 添加超时保护
		let completed = false
		const timeoutId = setTimeout(() => {
			if (!completed) {
				completed = true
				console.error('[SQLite] executeSql 超时:', SQLITE_TIMEOUT_MS, 'ms')
				reject(new Error('SQLite executeSql timeout'))
			}
		}, SQLITE_TIMEOUT_MS)

		plus.sqlite.executeSql({
			name: DB_NAME,
			sql: finalSql as any,
			success: () => {
				if (!completed) {
					completed = true
					clearTimeout(timeoutId)
					// console.log('[SQLite] executeSql 完成:', sqlShort)
					resolve()
				}
			},
			fail: (err: any) => {
				if (!completed) {
					completed = true
					clearTimeout(timeoutId)
					console.error('[SQLite] 执行失败', finalSql, err)
					reject(err)
				}
			}
		})
	})
}

/**
 * 查询 SQL 语句
 */
function selectSql(sql: string, data?: any[]): Promise<any[]> {
	return new Promise((resolve, reject) => {
		// 手动替换 ? 占位符
		const finalSql = replacePlaceholders(sql, data)

		plus.sqlite.selectSql({
			name: DB_NAME,
			sql: finalSql,
			success: (data: any) => {
				resolve(data)
			},
			fail: (err: any) => {
				console.error('[SQLite] 查询失败', finalSql, err)
				reject(err)
			}
		})
	})
}

/**
 * 初始化数据库（创建表和索引）
 */
export async function initBleSqlite(): Promise<void> {
	try {
		await openDatabase()
		await executeSql(SQL_CREATE_TABLE)
		await executeSql(SQL_CREATE_INDEX)
		await executeSql(SQL_CREATE_INDEX_BATCH)
		console.log('[SQLite] 数据库初始化完成')
	} catch (e) {
		console.error('[SQLite] 初始化失败', e)
		throw e
	}
}

/**
 * 插入待上报数据（使用事务批量插入，性能优化）
 *
 * 优化策略：
 * 1. 如果数据量过大（>5000条），分批插入，避免大事务超时
 * 2. 每批最多 1000 条，平衡性能和事务大小
 * 3. 提供进度回调，便于跟踪大批量插入进度
 */
export async function sqliteInsertPendingUploads(
	items: Array<{
		deviceName: string
		productId: string
		payload: Record<string, any>
	}>,
	batchId?: string,
	options?: {
		onProgress?: (inserted: number, total: number, currentBatch: number, totalBatches: number) => void
	}
): Promise<number> {
	try {
		if (!Array.isArray(items) || items.length === 0) {
			console.warn('[SQLite] sqliteInsertPendingUploads: 无效输入')
			return 0
		}
		// console.log('[SQLite] sqliteInsertPendingUploads: 开始, 数量:', items.length)

		const { onProgress } = options || {}
		const now = Date.now()
		const batch = batchId || `${now}`

		// 大数据量分批处理（每批最多 1000 条）
		const BATCH_SIZE = 1000
		const totalItems = items.length
		const totalBatches = Math.ceil(totalItems / BATCH_SIZE)

		if (totalItems <= BATCH_SIZE) {
			// 小数据量：一次性插入
			return await insertInBatch(items, batch, 0, totalBatches, onProgress)
		} else {
			// 大数据量：分批插入
			// console.log(`[SQLite] 数据量较大(${totalItems}条)，分 ${totalBatches} 批插入`)
			let totalInserted = 0

			for (let i = 0; i < totalItems; i += BATCH_SIZE) {
				const batchItems = items.slice(i, i + BATCH_SIZE)
				const currentBatch = Math.floor(i / BATCH_SIZE) + 1
				const inserted = await insertInBatch(batchItems, `${batch}_${currentBatch}`, currentBatch, totalBatches, onProgress)
				totalInserted += inserted
			}

			console.log(`[SQLite] 分批插入完成，共插入 ${totalInserted}/${totalItems} 条`)
			return totalInserted
		}
	} catch (e) {
		console.error('[SQLite] 插入失败', e)
		throw e
	}
}

/**
 * 单批插入（使用事务）
 */
async function insertInBatch(
	items: Array<{
		deviceName: string
		productId: string
		payload: Record<string, any>
	}>,
	batchId: string,
	currentBatch: number,
	totalBatches: number,
	onProgress?: (inserted: number, total: number, currentBatch: number, totalBatches: number) => void
): Promise<number> {
	try {
		// console.log(`[SQLite] 批次 ${currentBatch}/${totalBatches} 开始插入, 数量:`, items.length)

		// 开始事务
		await executeSql('BEGIN TRANSACTION')

		try {
			// 批量插入（在事务中循环）
			let inserted = 0
			for (const item of items) {
				// 数据验证
				const deviceName = String(item.deviceName || '').trim()
				if (!deviceName || deviceName.length < MIN_DEVICE_NAME_LENGTH) {
					console.warn('[SQLite] 跳过无效设备名:', item.deviceName)
					continue
				}
				if (!item.payload || typeof item.payload !== 'object') {
					console.warn('[SQLite] 跳过无效 payload')
					continue
				}

				const payloadJson = JSON.stringify(item.payload)
				const now = Date.now()
				await executeSql(SQL_INSERT, [
					deviceName,
					item.productId || null,
					payloadJson,
					now
				])
				inserted++
			}

			// 提交事务
			await executeSql('COMMIT')

			// 进度回调
			if (onProgress) {
				onProgress(inserted, items.length, currentBatch, totalBatches)
			}

			// console.log(`[SQLite] 批次 ${currentBatch}/${totalBatches} 插入完成: ${inserted}/${items.length}`)
			return inserted
		} catch (e) {
			// 回滚事务
			await executeSql('ROLLBACK')
			throw e
		}
	} catch (e) {
		console.error('[SQLite] 批次插入失败', e)
		throw e
	}
}

/**
 * 查询所有待上报数据
 */
export async function sqliteSelectAllPendingUploads(): Promise<PendingUploadData[]> {
	try {
		const rows = await selectSql(SQL_SELECT_ALL)
		const result: PendingUploadData[] = []

		for (const row of rows) {
			try {
				const payload = JSON.parse(row.payload)
				result.push({
					id: row.id,
					deviceName: row.device_name,
					productId: row.product_id || '',
					payload
				})
			} catch (e) {
				console.warn('[SQLite] 解析 payload 失败', row)
			}
		}

		console.log(`[SQLite] 查询到 ${result.length} 条待上报数据`)
		return result
	} catch (e) {
		console.error('[SQLite] 查询失败', e)
		throw e
	}
}

/**
 * 删除指定设备的待上报数据
 */
export async function sqliteDeleteByDevice(deviceName: string): Promise<number> {
	try {
		// 先查询数量
		const countRows = await selectSql(
			`SELECT COUNT(*) as count FROM ${TABLE_PENDING_UPLOADS} WHERE device_name = ?`,
			[deviceName]
		)
		const beforeCount = countRows[0]?.count || 0

		await executeSql(SQL_DELETE_BY_DEVICE, [deviceName])

		console.log(`[SQLite] 删除设备 ${deviceName} 的 ${beforeCount} 条待上报数据`)
		return beforeCount
	} catch (e) {
		console.error('[SQLite] 删除失败', e)
		throw e
	}
}

/**
 * 删除所有待上报数据
 */
export async function sqliteDeleteAllPendingUploads(): Promise<number> {
	try {
		const countRows = await selectSql(SQL_SELECT_COUNT)
		const count = countRows[0]?.count || 0

		if (count > 0) {
			await executeSql(SQL_DELETE_ALL)
			console.log(`[SQLite] 清空 ${count} 条待上报数据`)
		}

		return count
	} catch (e) {
		console.error('[SQLite] 清空失败', e)
		throw e
	}
}

/**
 * 根据_id 删除已上报的数据
 */
export async function sqliteDeleteByIds(ids: number[]): Promise<number> {
	if (!ids || ids.length === 0) return 0

	try {
		// 分批删除，每次最多 100 个 id
		const batchSize = 100
		let deletedCount = 0

		for (let i = 0; i < ids.length; i += batchSize) {
			const batch = ids.slice(i, i + batchSize)
			const placeholders = Array(batch.length).fill('?').join(',')
			const sql = `DELETE FROM ${TABLE_PENDING_UPLOADS} WHERE id IN (${placeholders})`

			await executeSql(sql, batch)
			deletedCount += batch.length
		}

		console.log(`[SQLite] 删除已上报数据 ${deletedCount} 条`)
		return deletedCount
	} catch (e) {
		console.error('[SQLite] 按 id 删除失败', e)
		throw e
	}
}

/**
 * 获取待上报数据数量
 */
export async function sqliteGetCount(): Promise<number> {
	try {
		const rows = await selectSql(SQL_SELECT_COUNT)
		return rows[0]?.count || 0
	} catch (e) {
		console.error('[SQLite] 查询数量失败', e)
		return 0
	}
}

/**
 * 清理旧数据（保留最新 50000 条）
 */
export async function sqliteCleanupOldData(): Promise<number> {
	try {
		const count = await sqliteGetCount()

		if (count > SQLITE_MAX_RECORDS) {
			await executeSql(SQL_DELETE_OLD)
			const newCount = await sqliteGetCount()
			console.log(`[SQLite] 清理旧数据: ${count} → ${newCount}`)
			return count - newCount
		}

		return 0
	} catch (e) {
		console.error('[SQLite] 清理旧数据失败', e)
		return 0
	}
}


// #endif
