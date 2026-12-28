/**
 * 生成原创应用图标：
 *   resources/icon.svg  （矢量源文件，可直接编辑）
 *   resources/icon.png  （1024x1024，用于打包 / 窗口图标）
 *   resources/icon.ico  （多尺寸，用于 Windows 任务栏 / 托盘）
 *
 * 运行：npm run icon
 * 依赖：Electron（离屏渲染 SVG → PNG），无第三方图像库
 *
 * 设计说明（原创）：
 *   - macOS Big Sur 圆角矩形底盘 + systemBlue 渐变，贴合应用自身的 macOS HIG 界面
 *   - 白色浏览器窗口卡片（左上红黄绿窗口控制点，呼应应用内交通灯）
 *   - 取景框四角 + 对角双向箭头 = “自适应缩放 / 适配视野”
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'resources');

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0.12" y1="0" x2="0.88" y2="1">
      <stop offset="0" stop-color="#5CB8FF"/>
      <stop offset="0.45" stop-color="#1577FF"/>
      <stop offset="1" stop-color="#0A3FD6"/>
    </linearGradient>
    <radialGradient id="gloss" cx="0.26" cy="0.1" r="0.85">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.45" stop-color="#001B5E" stop-opacity="0"/>
      <stop offset="1" stop-color="#001B5E" stop-opacity="0.30"/>
    </linearGradient>
    <linearGradient id="accent" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="#3FA4FF"/>
      <stop offset="1" stop-color="#0B4FE4"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#EDF4FF"/>
    </linearGradient>
    <filter id="outerShadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#001A4D" flood-opacity="0.26"/>
    </filter>
    <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="170%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#07286B" flood-opacity="0.30"/>
    </filter>
    <clipPath id="squircle"><rect x="100" y="100" width="824" height="824" rx="186"/></clipPath>
  </defs>

  <!-- 圆角底盘（macOS 风格） -->
  <g filter="url(#outerShadow)">
    <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#bg)"/>
  </g>
  <g clip-path="url(#squircle)">
    <rect x="100" y="100" width="824" height="824" fill="url(#gloss)"/>
    <rect x="100" y="100" width="824" height="824" fill="url(#shade)"/>
    <rect x="100.75" y="100.75" width="822.5" height="822.5" rx="185.25" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="1.5"/>
  </g>

  <!-- 白色浏览器窗口卡片 -->
  <g filter="url(#cardShadow)">
    <rect x="246" y="250" width="532" height="544" rx="64" fill="url(#card)"/>
  </g>
  <rect x="247" y="251" width="530" height="542" rx="63" fill="none" stroke="#FFFFFF" stroke-width="2"/>

  <!-- 交通灯 -->
  <circle cx="314" cy="314" r="14" fill="#FF5F57"/>
  <circle cx="358" cy="314" r="14" fill="#FEBC2E"/>
  <circle cx="402" cy="314" r="14" fill="#28C840"/>

  <!-- 取景框四角 -->
  <g fill="none" stroke="url(#accent)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round">
    <path d="M326 502 V448 Q326 404 370 404 H424"/>
    <path d="M600 404 H654 Q698 404 698 448 V502"/>
    <path d="M326 620 V674 Q326 718 370 718 H424"/>
    <path d="M600 718 H654 Q698 718 698 674 V620"/>
  </g>

  <!-- 对角双向箭头（自适应缩放） -->
  <g fill="none" stroke="url(#accent)" stroke-width="42" stroke-linecap="round" stroke-linejoin="round">
    <path d="M430 643 L594 479"/>
    <path d="M530 479 H594 V543"/>
    <path d="M494 643 H430 V579"/>
  </g>
</svg>
`;

function pad(n, len) { return String(n).padStart(len, '0'); }

/** 用 PNG 载荷拼装多尺寸 ICO（Windows Vista+ 支持 PNG-in-ICO） */
function buildIco(pngBuffers) {
  // pngBuffers: [{ size, buf }]
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = icon
  header.writeUInt16LE(count, 4);

  const entries = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngBuffers.forEach(({ size, buf }, i) => {
    const e = i * 16;
    entries.writeUInt8(size >= 256 ? 0 : size, e);
    entries.writeUInt8(size >= 256 ? 0 : size, e + 1);
    entries.writeUInt8(0, e + 2);
    entries.writeUInt8(0, e + 3);
    entries.writeUInt16LE(1, e + 4);
    entries.writeUInt16LE(32, e + 6);
    entries.writeUInt32LE(buf.length, e + 8);
    entries.writeUInt32LE(offset, e + 12);
    offset += buf.length;
  });

  return Buffer.concat([header, entries, ...pngBuffers.map((p) => p.buf)]);
}

app.whenReady().then(async () => {
  fs.mkdirSync(RES, { recursive: true });
  fs.writeFileSync(path.join(RES, 'icon.svg'), SVG, 'utf8');

  const win = new BrowserWindow({
    width: 200,
    height: 200,
    show: false,
    frame: false,
    webPreferences: {
      offscreen: true,
      contextIsolation: false,
      nodeIntegration: false,
    },
  });

  const html = `<!DOCTYPE html><html><body></body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  // 用 canvas 精确栅格化 SVG（避免窗口被屏幕尺寸约束）
  const size = 1024;
  const svgUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(SVG);
  const dataUrl = await win.webContents.executeJavaScript(`new Promise(function(resolve, reject){
    var img = new Image();
    img.onload = function(){
      var c = document.createElement('canvas');
      c.width = ${size}; c.height = ${size};
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, ${size}, ${size});
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = function(e){ reject(new Error('svg load failed')); };
    img.src = ${JSON.stringify(svgUri)};
  })`);

  const pngData = Buffer.from(String(dataUrl).split(',')[1], 'base64');
  const { nativeImage } = require('electron');
  const image = nativeImage.createFromBuffer(pngData);
  console.log('rendered:', image.getSize().width + 'x' + image.getSize().height);

  fs.writeFileSync(path.join(RES, 'icon.png'), pngData);
  console.log('wrote resources/icon.png');

  const icoSizes = [256, 128, 64, 48, 40, 32, 24, 20, 16];
  const pngBuffers = icoSizes.map((s) => ({
    size: s,
    buf: image.resize({ width: s, height: s, quality: 'best' }).toPNG(),
  }));
  fs.writeFileSync(path.join(RES, 'icon.ico'), buildIco(pngBuffers));
  console.log('wrote resources/icon.ico (' + icoSizes.join(',') + ')');

  win.destroy();
  app.quit();
});
