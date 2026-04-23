/**
 * BLE 页面生命周期协调器
 *
 * 解决页面快速切换导致的资源泄漏问题
 * 实现页面切换同步点和资源清理确认机制
 */

import { logger } from './bleLogger'

/**
 * 页面状态
 */
export enum PageState {
	ACTIVE = 'active',
	HIDING = 'hiding',
	HIDDEN = 'hidden',
	SHOWING = 'showing',
	UNLOADING = 'unloading',
	UNLOADED = 'unloaded'
}

/**
 * 生命周期事件
 */
export enum LifecycleEvent {
	SHOW = 'show',
	HIDE = 'hide',
	READY = 'ready',
	UNLOAD = 'unload'
}

/**
 * 页面条目
 */
interface PageEntry {
	route: string
	state: PageState
	enteredAt: number
	exitedAt: number
	resourceCount: number
	cleanupHandlers: Set<() => Promise<void>>
	isTransitioning: boolean
}

/**
 * 同步点
 */
export interface SyncPoint {
	id: string
	pageRoute: string
	event: LifecycleEvent
	resolved: boolean
	waitFor: Set<string>
	createdAt: number
	resolvedAt: number
}

/**
 * 页面生命周期协调器
 */
export class PageLifecycleCoordinator {
	private pages = new Map<string, PageEntry>()
	private currentPage: string | null = null
	private transitionLock = false
	private syncPoints = new Map<string, SyncPoint>()

	/**
	 * 进入页面
	 */
	enterPage(route: string): void {
		const now = Date.now()

		logger.state.debug('进入页面', { route, currentPage: this.currentPage })

		// 标记旧页面为隐藏状态
		if (this.currentPage && this.currentPage !== route) {
			const oldPage = this.pages.get(this.currentPage)
			if (oldPage && oldPage.state === PageState.ACTIVE) {
				oldPage.state = PageState.HIDDEN
				oldPage.exitedAt = now
			}
		}

		// 创建或更新页面条目
		let page = this.pages.get(route)

		if (!page) {
			page = {
				route,
				state: PageState.SHOWING,
				enteredAt: now,
				exitedAt: 0,
				resourceCount: 0,
				cleanupHandlers: new Set(),
				isTransitioning: false
			}

			this.pages.set(route, page)
		} else {
			page.state = PageState.SHOWING
			page.enteredAt = now
		}

		// 等待过渡完成
		this.waitForTransition(route).then(() => {
			page.state = PageState.ACTIVE
			this.currentPage = route

			logger.state.debug('页面激活', { route })
		})
	}

	/**
	 * 离开页面
	 */
	async leavePage(route: string): Promise<void> {
		logger.state.debug('离开页面', { route })

		const page = this.pages.get(route)

		if (!page) {
			return
		}

		// 检查是否有正在进行的过渡
		if (this.transitionLock) {
			logger.state.warn('页面过渡锁已激活，等待过渡完成')
			await this.waitForTransitionComplete()
		}

		// 设置过渡锁
		this.transitionLock = true
		page.isTransitioning = true

		try {
			// 创建同步点
			const syncPoint = this.createSyncPoint(route, LifecycleEvent.UNLOAD)

			// 执行清理处理器
			await this.executeCleanupHandlers(page)

			// 解析同步点
			this.resolveSyncPoint(syncPoint.id)

			// 更新状态
			page.state = PageState.UNLOADED
			page.exitedAt = Date.now()

			// 清理资源
			this.cleanupPageResources(page)

			logger.state.info('页面卸载完成', { route })
		} catch (error) {
			logger.state.error('页面卸载失败', { route, error })
		} finally {
			page.isTransitioning = false
			this.transitionLock = false
		}
	}

	/**
	 * 等待过渡完成
	 */
	private async waitForTransition(route: string): Promise<void> {
		return new Promise(resolve => {
			// 模拟过渡延迟
			setTimeout(() => {
				resolve()
			}, 100)
		})
	}

	/**
	 * 等待所有过渡完成
	 */
	private async waitForTransitionComplete(): Promise<void> {
		while (this.transitionLock) {
			await new Promise(resolve => setTimeout(resolve, 50))
		}
	}

	/**
	 * 注册清理处理器
	 */
	registerCleanupHandler(route: string, handler: () => Promise<void>): () => void {
		const page = this.pages.get(route)

		if (!page) {
			logger.state.warn('尝试为不存在的页面注册清理处理器', { route })
			return () => {}
		}

		page.cleanupHandlers.add(handler)
		page.resourceCount++

		logger.state.debug('注册清理处理器', { route, handlersCount: page.cleanupHandlers.size })

		// 返回取消注册函数
		return () => {
			page.cleanupHandlers.delete(handler)
			page.resourceCount--
		}
	}

	/**
	 * 执行清理处理器
	 */
	private async executeCleanupHandlers(page: PageEntry): Promise<void> {
		logger.state.debug('执行清理处理器', {
			route: page.route,
			count: page.cleanupHandlers.size
		})

		const handlers = Array.from(page.cleanupHandlers)

		for (const handler of handlers) {
			try {
				await handler()
			} catch (error) {
				logger.state.error('清理处理器执行失败', {
					route: page.route,
					error
				})
			}
		}

		page.cleanupHandlers.clear()
		page.resourceCount = 0
	}

	/**
	 * 清理页面资源
	 */
	private cleanupPageResources(page: PageEntry): void {
		// 这里可以添加额外的资源清理逻辑
		// 例如：取消定时器、移除事件监听器等

		logger.state.debug('清理页面资源', {
			route: page.route
		})
	}

	/**
	 * 创建同步点
	 */
	private createSyncPoint(route: string, event: LifecycleEvent): SyncPoint {
		const id = `sync_${route}_${event}_${Date.now()}`

		const syncPoint: SyncPoint = {
			id,
			pageRoute: route,
			event,
			resolved: false,
			waitFor: new Set(),
			createdAt: Date.now(),
			resolvedAt: 0
		}

		this.syncPoints.set(id, syncPoint)

		logger.state.debug('创建同步点', { id, route, event })

		return syncPoint
	}

	/**
	 * 解析同步点
	 */
	private resolveSyncPoint(id: string): void {
		const syncPoint = this.syncPoints.get(id)

		if (!syncPoint) {
			return
		}

		syncPoint.resolved = true
		syncPoint.resolvedAt = Date.now()

		logger.state.debug('解析同步点', { id })

		// 清理已解析的同步点
		this.cleanupSyncPoints()
	}

	/**
	 * 清理同步点
	 */
	private cleanupSyncPoints(): void {
		const now = Date.now()
		const expiredIds: string[] = []

		for (const [id, syncPoint] of this.syncPoints.entries()) {
			// 清理超过5分钟的同步点
			if (now - syncPoint.createdAt > 300000) {
				expiredIds.push(id)
			}
			// 清理已解析超过1分钟的同步点
			else if (syncPoint.resolved && now - syncPoint.resolvedAt > 60000) {
				expiredIds.push(id)
			}
		}

		for (const id of expiredIds) {
			this.syncPoints.delete(id)
		}
	}

	/**
	 * 获取页面状态
	 */
	getPageState(route: string): PageState | null {
		const page = this.pages.get(route)
		return page?.state || null
	}

	/**
	 * 获取当前页面
	 */
	getCurrentPage(): string | null {
		return this.currentPage
	}

	/**
	 * 获取所有页面状态
	 */
	getAllPageStates(): Record<string, PageState> {
		const states: Record<string, PageState> = {}

		for (const [route, page] of this.pages.entries()) {
			states[route] = page.state
		}

		return states
	}

	/**
	 * 获取统计信息
	 */
	getStats(): {
		totalPages: number
		currentPage: string | null
		activePages: number
		totalResources: number
		syncPointsCount: number
	} {
		let activePages = 0
		let totalResources = 0

		for (const page of this.pages.values()) {
			if (page.state === PageState.ACTIVE) {
				activePages++
			}
			totalResources += page.resourceCount
		}

		return {
			totalPages: this.pages.size,
			currentPage: this.currentPage,
			activePages,
			totalResources,
			syncPointsCount: this.syncPoints.size
		}
	}

	/**
	 * 清理旧页面
	 */
	cleanupOldPages(maxAge = 3600000): number {
		const now = Date.now()
		const removedRoutes: string[] = []

		for (const [route, page] of this.pages.entries()) {
			// 清理超过指定时间且非活动的页面
			if (
				page.state !== PageState.ACTIVE &&
				page.exitedAt > 0 &&
				now - page.exitedAt > maxAge
			) {
				removedRoutes.push(route)
			}
		}

		for (const route of removedRoutes) {
			this.pages.delete(route)
		}

		if (removedRoutes.length > 0) {
			logger.state.info('清理旧页面', { count: removedRoutes.length })
		}

		return removedRoutes.length
	}

	/**
	 * 销毁协调器
	 */
	destroy(): void {
		// 清理所有页面
		for (const [route, page] of this.pages.entries()) {
			this.cleanupPageResources(page)
		}

		this.pages.clear()
		this.syncPoints.clear()
		this.currentPage = null

		logger.state.info('销毁页面生命周期协调器')
	}
}

/**
 * 全局页面生命周期协调器实例
 */
export const pageLifecycleCoordinator = new PageLifecycleCoordinator()

/**
 * 便捷函数：进入页面
 */
export function enterPage(route: string): void {
	pageLifecycleCoordinator.enterPage(route)
}

/**
 * 便捷函数：离开页面
 */
export async function leavePage(route: string): Promise<void> {
	return pageLifecycleCoordinator.leavePage(route)
}

/**
 * 便捷函数：注册清理处理器
 */
export function registerPageCleanup(
	route: string,
	handler: () => Promise<void>
): () => void {
	return pageLifecycleCoordinator.registerCleanupHandler(route, handler)
}

/**
 * 便捷函数：获取页面状态
 */
export function getPageState(route: string): PageState | null {
	return pageLifecycleCoordinator.getPageState(route)
}
