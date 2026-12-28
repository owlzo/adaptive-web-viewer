/**
 * Layout Fixer Script
 * 目的: 在应用缩放前，将根元素/body 上显式的 vh/vw 内联样式转换为固定 px 值，
 * 防止 body 宽度锁定后子元素产生二次缩放。
 *
 * 注意：不再强制覆盖 body 宽高，仅处理显式使用 vw/vh 的内联样式；
 * body 尺寸由 ViewManager 注入的布局样式统一控制。
 */
export const layoutFixerScript = `
(function() {
  if (window.__awvLayoutFixed) return;
  window.__awvLayoutFixed = true;

  var viewportWidth = window.innerWidth;
  var viewportHeight = window.innerHeight;
  var propertiesToFix = ['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'font-size'];

  function convertUnits(value) {
    if (!value) return value;
    if (value.indexOf('vw') >= 0) {
      var vw = parseFloat(value);
      if (!isNaN(vw)) return (vw * viewportWidth / 100) + 'px';
    }
    if (value.indexOf('vh') >= 0) {
      var vh = parseFloat(value);
      if (!isNaN(vh)) return (vh * viewportHeight / 100) + 'px';
    }
    return value;
  }

  var targets = [document.documentElement, document.body];
  var appRoot = document.getElementById('app') || document.getElementById('root');
  if (appRoot) targets.push(appRoot);

  targets.forEach(function(el) {
    if (!el) return;
    propertiesToFix.forEach(function(prop) {
      var v = el.style[prop];
      if (v && (v.indexOf('vw') >= 0 || v.indexOf('vh') >= 0)) {
        el.style[prop] = convertUnits(v);
      }
    });
  });
})();
`;
