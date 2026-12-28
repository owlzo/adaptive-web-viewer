import { describe, it, expect } from 'vitest';
import { isValidTargetUrl, normalizeUrl, getOrigin, debounce } from '../src/main/utils/validators';

describe('isValidTargetUrl', () => {
  it('允许 http / https', () => {
    expect(isValidTargetUrl('https://example.com')).toBe(true);
    expect(isValidTargetUrl('http://example.com/path?q=1')).toBe(true);
  });

  it('拒绝 file:// 与其他危险协议', () => {
    expect(isValidTargetUrl('file:///C:/Windows/system32')).toBe(false);
    expect(isValidTargetUrl('javascript:alert(1)')).toBe(false);
    expect(isValidTargetUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isValidTargetUrl('')).toBe(false);
    expect(isValidTargetUrl('not a url')).toBe(false);
  });
});

describe('normalizeUrl', () => {
  it('保留合法 http(s) 地址', () => {
    expect(normalizeUrl('https://example.com/a')).toBe('https://example.com/a');
  });

  it('拒绝非法协议', () => {
    expect(normalizeUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
  });

  it('裸域名补全 https', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com');
    expect(normalizeUrl('sub.example.com/path')).toBe('https://sub.example.com/path');
  });

  it('localhost 与 IP 视为地址', () => {
    expect(normalizeUrl('localhost:3000')).toBe('https://localhost:3000');
    expect(normalizeUrl('192.168.1.10:8080/x')).toBe('https://192.168.1.10:8080/x');
  });

  it('普通文本走搜索引擎', () => {
    expect(normalizeUrl('hello world', 'bing')).toBe('https://www.bing.com/search?q=hello%20world');
    expect(normalizeUrl('hello world', 'google')).toBe('https://www.google.com/search?q=hello%20world');
    expect(normalizeUrl('hello world', 'duckduckgo')).toBe('https://duckduckgo.com/?q=hello%20world');
  });

  it('空输入返回 null', () => {
    expect(normalizeUrl('')).toBeNull();
    expect(normalizeUrl('   ')).toBeNull();
  });

  it('未知引擎回退到 bing', () => {
    expect(normalizeUrl('cats', 'unknown' as any)).toContain('bing.com');
  });
});

describe('getOrigin', () => {
  it('提取 origin', () => {
    expect(getOrigin('https://example.com:8443/a/b')).toBe('https://example.com:8443');
  });

  it('非法地址返回空串', () => {
    expect(getOrigin('not a url')).toBe('');
  });
});

describe('debounce', () => {
  it('连续调用只执行最后一次', async () => {
    let count = 0;
    const fn = debounce(() => { count++; }, 10);
    fn(); fn(); fn();
    await new Promise((r) => setTimeout(r, 30));
    expect(count).toBe(1);
  });
});
