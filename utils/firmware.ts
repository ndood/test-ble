import environments from '@/config/env.config'

/**
 * 固件下载地址 URL 构造：直接 domain + '/oss/' + url
 * 这里的 domain 取 environments.baseUrl
 */
export function ensureFirmwareUrl(path: string): string {
  return ensureFirmwareUrlLegacy(path)
}

/**
 * 原 URL 构造逻辑（保留供后续回滚）
 */
export function ensureFirmwareUrlLegacy(path: string): string {
  const s = String(path || '').trim()
  if (!s) return ''
  // 已是完整 URL，则直接返回
  if (/^https?:\/\//i.test(s)) return s
  const domain = String(environments.baseUrl || '').replace(/\/$/, '')
  // 去除开头多余的斜杠
  const urlPart = s.replace(/^\/+/, '')
  // 若已经以 oss/ 开头，则不再重复拼接 oss 前缀
  if (/^oss\//i.test(urlPart)) {
    return domain ? `${domain}/${urlPart}` : `/${urlPart}`
  }
  return domain ? `${domain}/oss/${urlPart}` : `/oss/${urlPart}`
}
