import environments from '@/config/env.config'

/**
 * 将相对路径转换为完整 URL，依据 env.config.ts 的 staticUrl/uploadUrl/baseUrl
 * 规则：
 * - 绝对 URL (http/https) 原样返回
 * - 包含 "static/" 的路径优先使用 staticUrl，否则使用 uploadUrl
 * - 若二者缺失则回退到 baseUrl
 * - 规范化斜杠：移除 host 末尾斜杠，确保 pathname 前有斜杠
 */
export function ensureFullUrl(path: string): string {
  const s = String(path || '').trim()
  if (!s) return ''
  // 已是绝对地址
  if (/^https?:\/\//i.test(s)) return s
  // 根据 env.config.ts 选择合适的域名
  const isStatic = /(^|\/)static\//i.test(s)
  const preferHost = isStatic
    ? (environments.staticUrl || environments.baseUrl)
    : (environments.uploadUrl || environments.baseUrl)
  const host = String(preferHost || '').replace(/\/$/, '')
  const pathname = s.startsWith('/') ? s : '/' + s
  return host ? (host + pathname) : pathname
}

/**
 * 头像专用的 URL 构造，当前与 ensureFullUrl 行为一致，预留扩展点
 */
export function ensureAvatarUrl(path: string): string {
  return ensureFullUrl(path)
}
