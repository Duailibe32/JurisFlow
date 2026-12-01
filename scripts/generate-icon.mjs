import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ICONS_DIR = path.resolve('resources', 'icons');
const SIZES = [16, 32, 48, 64, 128, 256];

const ICON_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#14263D"/>
      <stop offset="100%" stop-color="#0E1726"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E5C891"/>
      <stop offset="100%" stop-color="#D6B47A"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="44" fill="url(#bg)" stroke="url(#gold)" stroke-width="8"/>
  <path d="M128 38 L194 64 V122 C194 167 166 202 128 218 C90 202 62 167 62 122 V64 Z"
        fill="#1B324E" stroke="url(#gold)" stroke-width="6"/>
  <path d="M128 68 V164 M92 104 H164 M92 104 L78 134 H106 Z M164 104 L150 134 H178 Z M104 168 H152"
        fill="none" stroke="url(#gold)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

function packPngsIntoIco(images) {
  const count = images.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const chunks = [header];

  images.forEach((img, idx) => {
    const entryOffset = 6 + idx * 16;
    const dim = img.size >= 256 ? 0 : img.size;
    header.writeUInt8(dim, entryOffset);
    header.writeUInt8(dim, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2); // color palette
    header.writeUInt8(0, entryOffset + 3); // reserved
    header.writeUInt16LE(1, entryOffset + 4); // planes
    header.writeUInt16LE(32, entryOffset + 6); // bpp
    header.writeUInt32LE(img.png.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);
    offset += img.png.length;
    chunks.push(img.png);
  });

  return Buffer.concat(chunks);
}

async function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  const svgBuf = Buffer.from(ICON_SVG);

  const rendered = [];
  for (const size of SIZES) {
    const png = await sharp(svgBuf).resize(size, size).png().toBuffer();
    rendered.push({ size, png });
    if (size === 256) {
      fs.writeFileSync(path.join(ICONS_DIR, 'jurisflow-256.png'), png);
    }
  }

  const icoBuffer = packPngsIntoIco(rendered);
  fs.writeFileSync(path.join(ICONS_DIR, 'jurisflow.ico'), icoBuffer);
  console.log(`Ícones gerados com sucesso em ${ICONS_DIR} (${icoBuffer.length} bytes).`);
}

void main();
