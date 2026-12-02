import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const INSTALLER_DIR = path.resolve('resources', 'installer');
const DOCS_IMAGES_DIR = path.resolve('docs', 'images');
const APP_VERSION = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')).version;

function encodeBmp24(rgbBuffer, width, height) {
  const rowBytes = width * 3;
  const stride = Math.ceil(rowBytes / 4) * 4;
  const pixelDataSize = stride * height;
  const headerSize = 54;
  const out = Buffer.alloc(headerSize + pixelDataSize);

  // BITMAPFILEHEADER (14 bytes)
  out.write('BM', 0, 'ascii');
  out.writeUInt32LE(headerSize + pixelDataSize, 2);
  out.writeUInt32LE(0, 6);
  out.writeUInt32LE(headerSize, 10);

  // BITMAPINFOHEADER (40 bytes)
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(0, 30);
  out.writeUInt32LE(pixelDataSize, 34);
  out.writeInt32LE(2835, 38);
  out.writeInt32LE(2835, 42);
  out.writeUInt32LE(0, 46);
  out.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const dstRowOffset = headerSize + y * stride;
    const srcRowOffset = srcY * width * 3;
    for (let x = 0; x < width; x++) {
      const s = srcRowOffset + x * 3;
      const d = dstRowOffset + x * 3;
      out[d] = rgbBuffer[s + 2]; // B
      out[d + 1] = rgbBuffer[s + 1]; // G
      out[d + 2] = rgbBuffer[s]; // R
    }
  }

  return out;
}

const SIDEBAR_INSTALL_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="#0B1320"/>
      <stop offset="55%" stop-color="#14263D"/>
      <stop offset="100%" stop-color="#0D192B"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F0D7A7"/>
      <stop offset="100%" stop-color="#C89F5D"/>
    </linearGradient>
  </defs>
  <rect width="164" height="314" fill="url(#bg)"/>
  <circle cx="148" cy="24" r="62" fill="#1D3759" fill-opacity="0.35"/>
  <circle cx="16" cy="286" r="72" fill="#1D3759" fill-opacity="0.28"/>
  <rect x="160" y="0" width="4" height="314" fill="url(#gold)"/>

  <!-- Brasão JurisFlow -->
  <g transform="translate(42, 34)">
    <rect x="2" y="2" width="76" height="76" rx="18" fill="#102035" stroke="url(#gold)" stroke-width="2.5"/>
    <path d="M40 14 L62 23 V42 C62 56 52 67 40 72 C28 67 18 56 18 42 V23 Z"
          fill="#19304C" stroke="url(#gold)" stroke-width="2"/>
    <path d="M40 24 V54 M28 36 H52 M28 36 L23 46 H33 Z M52 36 L47 46 H57 Z M32 55 H48"
          fill="none" stroke="url(#gold)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <text x="82" y="138" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="1.2">JURISFLOW</text>
  <text x="82" y="156" text-anchor="middle" fill="#D6B47A" font-family="Segoe UI, Arial, sans-serif" font-size="9.5" font-weight="600">Intelligent Legal Workspace</text>

  <line x1="28" y1="172" x2="136" y2="172" stroke="#D6B47A" stroke-opacity="0.35" stroke-width="1"/>

  <rect x="22" y="186" width="120" height="22" rx="11" fill="#1B324E" stroke="#D6B47A" stroke-opacity="0.6" stroke-width="1"/>
  <text x="82" y="200.5" text-anchor="middle" fill="#F0D7A7" font-family="Segoe UI, Arial, sans-serif" font-size="9" font-weight="700">v${APP_VERSION} • WINDOWS x64</text>

  <g font-family="Segoe UI, Arial, sans-serif" font-size="9.2" fill="#CBD5E1" text-anchor="middle">
    <text x="82" y="232">Gestão Jurídica Local-First</text>
    <text x="82" y="248">Cofre AES-256 &amp; SQLCipher</text>
    <text x="82" y="264">IA Opcional • OCR Offline</text>
  </g>

  <line x1="28" y1="282" x2="136" y2="282" stroke="#D6B47A" stroke-opacity="0.25" stroke-width="1"/>
  <text x="82" y="298" text-anchor="middle" fill="#94A3B8" font-family="Segoe UI, Arial, sans-serif" font-size="8.2">100% Offline • Privacidade LGPD</text>
</svg>
`;

const SIDEBAR_UNINSTALL_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">
  <defs>
    <linearGradient id="bgU" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="#0B1320"/>
      <stop offset="55%" stop-color="#14263D"/>
      <stop offset="100%" stop-color="#0D192B"/>
    </linearGradient>
    <linearGradient id="goldU" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F0D7A7"/>
      <stop offset="100%" stop-color="#C89F5D"/>
    </linearGradient>
  </defs>
  <rect width="164" height="314" fill="url(#bgU)"/>
  <rect x="160" y="0" width="4" height="314" fill="url(#goldU)"/>

  <g transform="translate(42, 34)">
    <rect x="2" y="2" width="76" height="76" rx="18" fill="#102035" stroke="url(#goldU)" stroke-width="2.5"/>
    <path d="M40 14 L62 23 V42 C62 56 52 67 40 72 C28 67 18 56 18 42 V23 Z"
          fill="#19304C" stroke="url(#goldU)" stroke-width="2"/>
    <path d="M40 24 V54 M28 36 H52 M28 36 L23 46 H33 Z M52 36 L47 46 H57 Z M32 55 H48"
          fill="none" stroke="url(#goldU)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <text x="82" y="138" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="1.2">JURISFLOW</text>
  <text x="82" y="156" text-anchor="middle" fill="#D6B47A" font-family="Segoe UI, Arial, sans-serif" font-size="9.5" font-weight="600">Desinstalação Segura</text>

  <rect x="16" y="182" width="132" height="78" rx="10" fill="#112A27" stroke="#22C55E" stroke-opacity="0.55" stroke-width="1.2"/>
  <text x="82" y="206" text-anchor="middle" fill="#86EFAC" font-family="Segoe UI, Arial, sans-serif" font-size="10" font-weight="700">Dados Preservados</text>
  <text x="82" y="224" text-anchor="middle" fill="#E2E8F0" font-family="Segoe UI, Arial, sans-serif" font-size="8.8">Seu banco SQLCipher</text>
  <text x="82" y="238" text-anchor="middle" fill="#E2E8F0" font-family="Segoe UI, Arial, sans-serif" font-size="8.8">e cofre criptografado</text>
  <text x="82" y="252" text-anchor="middle" fill="#E2E8F0" font-family="Segoe UI, Arial, sans-serif" font-size="8.8">não serão removidos.</text>

  <text x="82" y="294" text-anchor="middle" fill="#94A3B8" font-family="Segoe UI, Arial, sans-serif" font-size="8.2">JurisFlow • Windows x64</text>
</svg>
`;

const HEADER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="57" viewBox="0 0 150 57">
  <defs>
    <linearGradient id="bgH" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0E1726"/>
      <stop offset="100%" stop-color="#14263D"/>
    </linearGradient>
    <linearGradient id="goldH" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F0D7A7"/>
      <stop offset="100%" stop-color="#C89F5D"/>
    </linearGradient>
  </defs>
  <rect width="150" height="57" fill="url(#bgH)"/>
  <rect x="0" y="54" width="150" height="3" fill="url(#goldH)"/>
  <g transform="translate(12, 10)">
    <rect x="1" y="1" width="35" height="35" rx="9" fill="#102035" stroke="url(#goldH)" stroke-width="1.6"/>
    <path d="M18.5 7 L29 11 V20 C29 26 24 31 18.5 33 C13 31 8 26 8 20 V11 Z"
          fill="#19304C" stroke="url(#goldH)" stroke-width="1.2"/>
    <path d="M18.5 11.5 V25 M13 17 H24 M13 17 L10.5 21.5 H15.5 Z M24 17 L21.5 21.5 H26.5 Z M14.5 25.5 H22.5"
          fill="none" stroke="url(#goldH)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <text x="56" y="26" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700">JurisFlow</text>
  <text x="56" y="40" fill="#D6B47A" font-family="Segoe UI, Arial, sans-serif" font-size="8.5" font-weight="600">Setup v${APP_VERSION} x64</text>
</svg>
`;

const HERO_BANNER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="420" viewBox="0 0 1280 420">
  <defs>
    <linearGradient id="heroBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#09111E"/>
      <stop offset="52%" stop-color="#14263D"/>
      <stop offset="100%" stop-color="#0D192B"/>
    </linearGradient>
    <linearGradient id="heroGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F2DBA9"/>
      <stop offset="100%" stop-color="#C89F5D"/>
    </linearGradient>
  </defs>

  <rect width="1280" height="420" rx="20" fill="url(#heroBg)"/>
  <circle cx="1140" cy="70" r="190" fill="#1D385B" fill-opacity="0.32"/>
  <circle cx="150" cy="390" r="220" fill="#19304E" fill-opacity="0.28"/>
  <rect x="0" y="412" width="1280" height="8" fill="url(#heroGold)"/>

  <!-- Subtle architectural grid lines -->
  <g stroke="#D6B47A" stroke-opacity="0.08" stroke-width="1">
    <line x1="80" y1="0" x2="80" y2="420"/>
    <line x1="1200" y1="0" x2="1200" y2="420"/>
    <line x1="0" y1="72" x2="1280" y2="72"/>
    <line x1="0" y1="348" x2="1280" y2="348"/>
  </g>

  <!-- Brasão esquerdo -->
  <g transform="translate(88, 96)">
    <rect x="4" y="4" width="176" height="176" rx="36" fill="#0F1D30" stroke="url(#heroGold)" stroke-width="4.5"/>
    <path d="M92 28 L142 48 V92 C142 126 121 151 92 163 C63 151 42 126 42 92 V48 Z"
          fill="#19304C" stroke="url(#heroGold)" stroke-width="4"/>
    <path d="M92 52 V122 M64 78 H120 M64 78 L53 101 H75 Z M120 78 L109 101 H131 Z M74 125 H110"
          fill="none" stroke="url(#heroGold)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <!-- Título e subtítulo -->
  <text x="308" y="138" fill="#D6B47A" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="3">WINDOWS 10 &amp; 11 (x64) • VERSÃO ${APP_VERSION}</text>
  <text x="308" y="202" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="60" font-weight="800" letter-spacing="1">JurisFlow</text>
  <text x="615" y="202" fill="#D6B47A" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="600">Intelligent Legal Workspace</text>
  <text x="308" y="246" fill="#CBD5E1" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="400">Seu escritório. Seus processos. Tudo sob controle — 100% local-first e offline.</text>

  <!-- Pills de recursos -->
  <g font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="600">
    <rect x="308" y="282" width="168" height="36" rx="18" fill="#172D49" stroke="#D6B47A" stroke-opacity="0.6"/>
    <text x="392" y="305" text-anchor="middle" fill="#F2DBA9">Local-First Offline</text>

    <rect x="488" y="282" width="194" height="36" rx="18" fill="#172D49" stroke="#D6B47A" stroke-opacity="0.6"/>
    <text x="585" y="305" text-anchor="middle" fill="#F2DBA9">SQLCipher AES-256-GCM</text>

    <rect x="694" y="282" width="164" height="36" rx="18" fill="#172D49" stroke="#D6B47A" stroke-opacity="0.6"/>
    <text x="776" y="305" text-anchor="middle" fill="#F2DBA9">OCR Offline PT-BR</text>

    <rect x="870" y="282" width="174" height="36" rx="18" fill="#172D49" stroke="#D6B47A" stroke-opacity="0.6"/>
    <text x="957" y="305" text-anchor="middle" fill="#F2DBA9">24 Módulos Jurídicos</text>

    <rect x="1056" y="282" width="144" height="36" rx="18" fill="#12312B" stroke="#34D399" stroke-opacity="0.6"/>
    <text x="1128" y="305" text-anchor="middle" fill="#A7F3D0">Privacidade LGPD</text>
  </g>
</svg>
`;

async function renderBmp(svg, width, height, targetPath) {
  const { data } = await sharp(Buffer.from(svg))
    .resize(width, height)
    .flatten({ background: '#0E1726' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bmp = encodeBmp24(data, width, height);
  fs.writeFileSync(targetPath, bmp);
  console.log(`BMP gerado: ${targetPath} (${width}x${height}, ${bmp.length} bytes)`);
}

async function main() {
  fs.mkdirSync(INSTALLER_DIR, { recursive: true });
  fs.mkdirSync(DOCS_IMAGES_DIR, { recursive: true });

  await renderBmp(SIDEBAR_INSTALL_SVG, 164, 314, path.join(INSTALLER_DIR, 'sidebar.bmp'));
  await renderBmp(
    SIDEBAR_UNINSTALL_SVG,
    164,
    314,
    path.join(INSTALLER_DIR, 'uninstaller-sidebar.bmp'),
  );
  await renderBmp(HEADER_SVG, 150, 57, path.join(INSTALLER_DIR, 'header.bmp'));

  const heroPng = await sharp(Buffer.from(HERO_BANNER_SVG)).resize(1280, 420).png().toBuffer();
  const heroPath = path.join(DOCS_IMAGES_DIR, 'hero-banner.png');
  fs.writeFileSync(heroPath, heroPng);
  console.log(`PNG gerado: ${heroPath} (1280x420, ${heroPng.length} bytes)`);
}

void main();
