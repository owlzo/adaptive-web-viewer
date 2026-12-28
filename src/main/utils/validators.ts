import { URL } from 'url';

/** 支持的搜索引擎 */
export type SearchEngine = 'bing' | 'google' | 'duckduckgo';

export const SEARCH_ENGINES: Record<SearchEngine, { name: string; url: string }> = {
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
};

/**
 * 验证目标 URL 是否合法且符合安全协议
 * 仅允许 http / https，严格禁止 file:// 等本地协议
 */
export function isValidTargetUrl(input: string): boolean {
  try {
    const parsed = new URL(input);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch (e) {
    return false;
  }
}

/**
 * 将用户输入（地址或搜索词）规范化为可导航的 URL。
 * - 空输入返回 null
 * - 已有 http/https 协议：校验后返回
 * - 形如域名 / localhost / IP：补全 https://
 * - 其他：按所选搜索引擎拼接查询 URL
 */
export function normalizeUrl(input: string, engine: SearchEngine = 'bing'): string | null {
  const text = (input ?? '').trim();
  if (!text) return null;

  // 已带协议
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text)) {
    return isValidTargetUrl(text) ? text : null;
  }

  // 形如 scheme: 的非 URL 协议（javascript: / data: / file: 等）一律拒绝
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text) && !/^[a-zA-Z0-9.-]+:\d+/.test(text)) {
    return null;
  }

  // 域名 / IP / localhost 判断：无空格，且包含点号或为 localhost / IPv6 / 端口
  const looksLikeHost =
    !/\s/.test(text) &&
    (text === 'localhost' ||
      /^localhost[:/]/.test(text) ||
      /^\[[0-9a-fA-F:]+\]/.test(text) ||
      /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(text) ||
      /^[^\s/]+\.[^\s/]{2,}(:\d+)?(\/.*)?$/.test(text));

  if (looksLikeHost) {
    const candidate = `https://${text}`;
    return isValidTargetUrl(candidate) ? candidate : null;
  }

  const base = SEARCH_ENGINES[engine]?.url ?? SEARCH_ENGINES.bing.url;
  return base + encodeURIComponent(text);
}

/**
 * 提取 URL 的 origin（用于按站点记忆缩放），失败返回空串
 */
export function getOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch (e) {
    return '';
  }
}

/**
 * 防抖函数，用于窗口 Resize 事件
 */
export function debounce<T extends (...args: any[]) => void>(func: T, wait: number): T {
  let timeout: NodeJS.Timeout;
  return ((...args: any[]) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  }) as T;
}
