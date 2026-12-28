import { describe, it, expect } from 'vitest';
import {
  computeEffectiveScale,
  computeBodyWidth,
  buildLayoutCSS,
  clampUserZoom,
  toZoomPercent,
  BASE_DESIGN_WIDTH,
} from '../src/main/utils/zoom';

describe('zoom 计算', () => {
  it('自适应模式：1920 窗口宽 → scale 约 0.999', () => {
    const s = computeEffectiveScale(1920, 1, 'adaptive');
    expect(s).toBeCloseTo(0.999, 3);
  });

  it('自适应模式：960 窗口宽 → scale 约 0.4995', () => {
    const s = computeEffectiveScale(960, 1, 'adaptive');
    expect(s).toBeCloseTo((960 / BASE_DESIGN_WIDTH) * 0.999, 5);
  });

  it('用户手动缩放叠加在自适应倍率上', () => {
    const base = computeEffectiveScale(1200, 1, 'adaptive');
    const zoomed = computeEffectiveScale(1200, 1.5, 'adaptive');
    expect(zoomed).toBeCloseTo(base * 1.5, 5);
  });

  it('原始大小模式：忽略窗口宽度，仅应用用户缩放', () => {
    expect(computeEffectiveScale(1200, 1, 'original')).toBe(1);
    expect(computeEffectiveScale(800, 1.25, 'original')).toBe(1.25);
  });

  it('effectiveScale 被钳制在 [0.25, 5.0]', () => {
    expect(computeEffectiveScale(100, 0.5, 'adaptive')).toBe(0.25);
    expect(computeEffectiveScale(5000, 3, 'adaptive')).toBe(5.0);
  });

  it('bodyWidth = round(winW / scale)，保证页面填满窗口', () => {
    const winW = 1200;
    const scale = computeEffectiveScale(winW, 1, 'adaptive');
    const bodyW = computeBodyWidth(winW, scale);
    expect(bodyW).toBe(Math.round(winW / scale));
    // 缩放后虚拟宽度 ≈ bodyWidth
    expect(bodyW * scale).toBeCloseTo(winW, 0);
  });

  it('缩放倍率钳制到 [0.5, 3.0]', () => {
    expect(clampUserZoom(0.1)).toBe(0.5);
    expect(clampUserZoom(10)).toBe(3.0);
    expect(clampUserZoom(1.3)).toBe(1.3);
  });

  it('百分比显示四舍五入', () => {
    expect(toZoomPercent(0.999)).toBe(100);
    expect(toZoomPercent(1.466)).toBe(147);
  });

  it('布局 CSS 锁定 body 宽度并保留可见滚动条', () => {
    const css = buildLayoutCSS(1440);
    expect(css).toContain('width:1440px!important');
    expect(css).toContain('min-width:1440px!important');
    expect(css).toContain('max-width:1440px!important');
    // 仅 html 层阻止横向滚动；body 不得再设 overflow-x，
    // 否则 html+body 同时 overflow-x:hidden 且 body 定宽时 Chromium 滚轮滚动失效（B 站复现）
    expect(css).toContain('html{overflow-x:hidden!important}');
    expect(css).not.toMatch(/body\{[^}]*overflow-x/);
    // 不再隐藏滚动条
    expect(css).not.toContain('::-webkit-scrollbar{display:none');
    expect(css).toContain('::-webkit-scrollbar{width:8px');
  });

  it('自定义设计宽度生效', () => {
    const s = computeEffectiveScale(1280, 1, 'adaptive', 1280);
    expect(s).toBeCloseTo(0.999, 3);
  });

  it('窗口宽为 0 时返回 1（防御）', () => {
    expect(computeEffectiveScale(0, 1, 'adaptive')).toBe(1);
  });
});
