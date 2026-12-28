/**
 * 缩放与布局计算 —— 纯函数，便于单元测试
 *
 * 自适应缩放模型：
 *   baseScale      = (窗口宽 / 设计宽) * 0.999
 *   effectiveScale = clamp(baseScale * userZoom, 0.25, 5.0)
 *   bodyWidth      = round(窗口宽 / effectiveScale)
 *
 * 说明：Chromium 的 setZoomFactor 会让 CSS 视口变为 winW / scale，
 * 因此把 body 宽度锁到 bodyWidth 即可让页面内容始终铺满窗口宽度，
 * 不出现水平滚动条；100vh 天然等于 winH / scale，无需再锁高度。
 */

export const BASE_DESIGN_WIDTH = 1920;
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 5.0;
export const MIN_USER_ZOOM = 0.5;
export const MAX_USER_ZOOM = 3.0;

export type ScaleMode = 'adaptive' | 'original';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 计算有效缩放倍率 */
export function computeEffectiveScale(
  winW: number,
  userZoom: number,
  mode: ScaleMode,
  designWidth: number = BASE_DESIGN_WIDTH
): number {
  if (winW <= 0) return 1;
  if (mode === 'original') {
    return clamp(userZoom, MIN_SCALE, MAX_SCALE);
  }
  const safeDesign = designWidth > 0 ? designWidth : BASE_DESIGN_WIDTH;
  const baseScale = (winW / safeDesign) * 0.999;
  return clamp(baseScale * userZoom, MIN_SCALE, MAX_SCALE);
}

/** 计算锁定后的 body 宽度（CSS 像素） */
export function computeBodyWidth(winW: number, effectiveScale: number): number {
  if (effectiveScale <= 0) return winW;
  return Math.round(winW / effectiveScale);
}

/** 生成注入到页面的布局 CSS（自适应模式使用） */
export function buildLayoutCSS(bodyWidth: number): string {
  return (
    `html{overflow-x:hidden!important}` +
    `body{width:${bodyWidth}px!important;min-width:${bodyWidth}px!important;max-width:${bodyWidth}px!important;` +
    `box-sizing:border-box!important;overflow-x:hidden!important}` +
    `::-webkit-scrollbar{width:8px;height:8px}` +
    `::-webkit-scrollbar-thumb{background:rgba(128,128,128,.45);border-radius:4px}` +
    `::-webkit-scrollbar-thumb:hover{background:rgba(128,128,128,.7)}` +
    `::-webkit-scrollbar-track{background:transparent}` +
    `video,.player-container{max-width:100%!important}`
  );
}

/** 把 userZoom 规范到合法区间 */
export function clampUserZoom(value: number): number {
  return clamp(value, MIN_USER_ZOOM, MAX_USER_ZOOM);
}

/** 缩放百分比（用于 HUD 显示） */
export function toZoomPercent(effectiveScale: number): number {
  return Math.round(effectiveScale * 100);
}
