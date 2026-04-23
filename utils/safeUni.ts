type EventHandler = (...args: any[]) => void

type EventBus = {
  $on?: (event: string, handler: EventHandler) => void
  $off?: (event: string, handler?: EventHandler) => void
}

type SafeUniOnOptions = {
  target?: EventBus | null
}

/**
 * 幂等绑定 uni 事件：在调用 $on 之前先尝试 $off，避免热更新或重复进入页面导致事件堆叠。
 * 返回的函数可用于后续解除绑定，保持调用方逻辑清晰。
 */
export const safeUniOn = (
  eventName: string,
  handler: EventHandler,
  options: SafeUniOnOptions = {}
) => {
  if (!eventName || typeof handler !== 'function') {
    return () => {}
  }
  const bus: EventBus | undefined = options.target || (typeof uni !== 'undefined' ? (uni as unknown as EventBus) : undefined)
  const on = bus && typeof bus.$on === 'function' ? bus.$on.bind(bus) : null
  const off = bus && typeof bus.$off === 'function' ? bus.$off.bind(bus) : null
  if (!on) {
    console.warn('[safeUniOn] $on 不可用', { eventName })
    return () => {}
  }
  if (off) {
    try {
      off(eventName, handler)
    } catch (err) {
      console.warn('[safeUniOn] 预解绑失败', { eventName, err })
    }
  }
  try {
    on(eventName, handler)
  } catch (err) {
    console.warn('[safeUniOn] 绑定失败', { eventName, err })
  }
  return () => {
    if (!off) return
    try {
      off(eventName, handler)
    } catch (err) {
      console.warn('[safeUniOn] 解绑失败', { eventName, err })
    }
  }
}

export default safeUniOn
