/**
 * Layout Fixer Script
 * 目的: 在应用 CSS Transform 缩放前，将关键容器的 vh/vw 转换为固定的 px 值。
 * 这防止了在修改容器 width/height 进行反向补偿时，子元素产生二次缩放。
 */
export const layoutFixerScript = `
(function() {
  // 1. 获取当前视口的真实像素尺寸（在缩放发生前）
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  // 2. 定义需要锁定的样式属性
  const propertiesToFix = ['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'font-size'];

  /**
   * 辅助函数：将 vh/vw 值转换为 px
   */
  function convertUnits(value) {
    if (!value) return value;
    if (value.includes('vw')) {
      const vw = parseFloat(value);
      return (vw * viewportWidth / 100) + 'px';
    }
    if (value.includes('vh')) {
      const vh = parseFloat(value);
      return (vh * viewportHeight / 100) + 'px';
    }
    return value;
  }

  // 3. 针对根元素和 body 进行锁定
  // 很多网页直接在 body 或 #app, #root 上使用 100vw/100vh
  const targets = [document.documentElement, document.body];

  // 尝试查找常见的前端框架根节点 (React, Vue)
  const appRoot = document.getElementById('app') || document.getElementById('root');
  if (appRoot) targets.push(appRoot);

  targets.forEach(el => {
    if (!el) return;
    const computed = window.getComputedStyle(el);

    propertiesToFix.forEach(prop => {
      const val = el.style[prop] || computed[prop];
      // 如果计算值已经是 px，getComputedStyle 通常会返回 px，
      // 但如果是内联样式写的 vw，我们需要手动处理
      if (el.style[prop] && (el.style[prop].includes('vw') || el.style[prop].includes('vh'))) {
         el.style[prop] = convertUnits(el.style[prop]);
      }
    });

    // 强制锁定容器尺寸为当前计算出的像素值
    // 这确保了后续 body transform scale 时，布局容器不会因为父级宽度的变化而流体变化
    if (el === document.body) {
        el.style.width = viewportWidth + 'px';
        el.style.height = viewportHeight + 'px';
        // 标记已处理，避免重复
        el.dataset.adaptiveViewerFixed = 'true';
    }
  });

  console.log('[AdaptiveViewer] Layout units fixed to pixels.');
})();
`;