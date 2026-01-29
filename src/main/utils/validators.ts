import { URL } from 'url';

/**
 * 验证目标URL是否合法且符合安全协议
 * 对应 TC-003 安全测试用例
 */
export function isValidTargetUrl(input: string): boolean {
  try {
    const parsed = new URL(input);
    // 仅允许 http 和 https，严格禁止 file://
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch (e) {
    return false;
  }
}

/**
 * 防抖函数，用于窗口 Resize 事件
 * 对应 REQ-003 trigger 逻辑
 */
export function debounce<T extends (...args: any[]) => void>(func: T, wait: number): T {
  let timeout: NodeJS.Timeout;
  return ((...args: any[]) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  }) as T;
}