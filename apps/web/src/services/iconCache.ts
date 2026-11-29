import { faviconUrl, hostnameOf, type FaviconProvider } from '@guiye/shared'

/** 已成功加载 / 已失败的图标地址（本次会话），切换分类时可直接显示，避免闪字 */
const loaded = new Set<string>()
const failed = new Set<string>()
const pending = new Map<string, Promise<boolean>>()
const FAIL_KEY = 'gy-icon-failed'

try {
  for (const u of JSON.parse(sessionStorage.getItem(FAIL_KEY) || '[]') as string[]) failed.add(u)
} catch {
  /* ignore */
}

const persistFailed = () => {
  try {
    sessionStorage.setItem(FAIL_KEY, JSON.stringify([...failed].slice(-300)))
  } catch {
    /* ignore */
  }
}

export const isIconLoaded = (url: string) => loaded.has(url)
export const isIconFailed = (url: string) => failed.has(url)
export const markIconLoaded = (url: string) => {
  loaded.add(url)
  failed.delete(url)
}
export const markIconFailed = (url: string) => {
  failed.add(url)
  persistFailed()
}

/** 预加载一张图标；超时视为失败（仅本次，不写入失败缓存） */
export function preloadIcon(url: string, timeout = 6000): Promise<boolean> {
  if (!url || loaded.has(url)) return Promise.resolve(true)
  if (failed.has(url)) return Promise.resolve(false)
  const p0 = pending.get(url)
  if (p0) return p0
  const p = new Promise<boolean>((resolve) => {
    const img = new Image()
    img.referrerPolicy = 'no-referrer'
    img.decoding = 'async'
    const t = setTimeout(() => resolve(false), timeout)
    img.onload = () => {
      clearTimeout(t)
      markIconLoaded(url)
      resolve(true)
    }
    img.onerror = () => {
      clearTimeout(t)
      markIconFailed(url)
      resolve(false)
    }
    img.src = url
  }).finally(() => pending.delete(url))
  pending.set(url, p)
  return p
}

const CHAIN: FaviconProvider[] = ['iconhorse', 'google', 'duckduckgo']

/** 首选来源失败时依次尝试的备用地址（扩展内 _favicon 永远可用，不需要备用） */
export function faviconCandidates(siteUrl: string, provider: FaviconProvider, extensionBase?: string): string[] {
  if (!hostnameOf(siteUrl)) return []
  const first = faviconUrl(siteUrl, provider, extensionBase)
  if (provider === 'browser' && extensionBase) return [first]
  const rest = CHAIN.filter((p) => p !== provider).map((p) => faviconUrl(siteUrl, p))
  return [...new Set([first, ...rest])]
}

/** 空闲时预加载一批图标（每次最多并发 6 个），让切换分类时图标已在缓存里 */
export function warmIcons(urls: string[]) {
  const queue = [...new Set(urls.filter((u) => u && !loaded.has(u) && !failed.has(u)))]
  if (!queue.length) return
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 3000 }) : setTimeout(cb, 300))
  let active = 0
  const next = () => {
    while (active < 6 && queue.length) {
      const u = queue.shift()!
      active++
      preloadIcon(u).finally(() => {
        active--
        next()
      })
    }
  }
  idle(next)
}
