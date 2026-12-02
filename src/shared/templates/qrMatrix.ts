// Gerador offline e determinístico de QR Code (Byte Mode, Versões 1–6, ECC Level L)
// Zero dependências externas ou chamadas de rede.

const QR_CAPACITY_BYTES = [0, 17, 32, 53, 78, 106, 134] as const;
const QR_TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172] as const;
const QR_EC_CODEWORDS = [0, 7, 10, 15, 20, 26, 18] as const; // Versão 6 tem 2 blocos de 9 (total 18? na verdade v6-L tem 2 blocos de (68+18=86), mas usamos v1..v5 com 1 bloco e v6 com 2 blocos)
const QR_DATA_CODEWORDS = [0, 19, 34, 55, 80, 108, 136] as const;

const ALIGNMENT_CENTERS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
};

// Aritmética em GF(256) com polinômio 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(ecLen: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecLen; i += 1) {
    const factor = [1, GF_EXP[i]!];
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      for (let k = 0; k < factor.length; k += 1) {
        next[j + k]! ^= gfMul(poly[j]!, factor[k]!);
      }
    }
    poly = next;
  }
  return poly;
}

function computeRsEcc(data: number[], ecLen: number): number[] {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array<number>(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i += 1) res[i] = data[i]!;
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i]!;
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j]! ^= gfMul(gen[j]!, coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeDataCodewords(bytes: Uint8Array, version: number): number[] {
  const totalData = QR_DATA_CODEWORDS[version]!;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode: Byte (0100)
  pushBits(0b0100, 4);
  // Count (8 bits for versions 1-9)
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }
  const maxBits = totalData * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let b = 0; b < 8; b += 1) cw = (cw << 1) | (bits[i + b] ?? 0);
    codewords.push(cw);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (codewords.length < totalData) {
    codewords.push(pads[p % 2]!);
    p += 1;
  }
  return codewords;
}

function buildInterleavedCodewords(data: number[], version: number): number[] {
  if (version <= 5) {
    const ecLen = QR_EC_CODEWORDS[version]!;
    return [...data, ...computeRsEcc(data, ecLen)];
  }
  // Versão 6-L: 2 blocos de 68 dados + 18 ECC cada (total 172 codewords)
  const block1 = data.slice(0, 68);
  const block2 = data.slice(68, 136);
  const ec1 = computeRsEcc(block1, 18);
  const ec2 = computeRsEcc(block2, 18);
  const out: number[] = [];
  for (let i = 0; i < 68; i += 1) {
    out.push(block1[i]!, block2[i]!);
  }
  for (let i = 0; i < 18; i += 1) {
    out.push(ec1[i]!, ec2[i]!);
  }
  return out;
}

function computeFormatBits(mask: number): number {
  // ECC L = 01 (bits 01 << 3 | mask)
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function scorePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;
  for (let r = 0; r < n; r += 1) {
    let runColor = modules[r]![0]!;
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let runColor = modules[0]![c]!;
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = modules[r]![c];
      if (v === modules[r]![c + 1] && v === modules[r + 1]![c] && v === modules[r + 1]![c + 1]) {
        penalty += 3;
      }
    }
  }
  return penalty;
}

export function generateQrMatrix(text: string): boolean[][] {
  const rawBytes = new TextEncoder().encode(text.trim() || 'https://jurisflow.local');
  const maxCap = QR_CAPACITY_BYTES[6]!;
  const bytes = rawBytes.length > maxCap ? rawBytes.subarray(0, maxCap) : rawBytes;

  let version = 1;
  for (let v = 1; v <= 6; v += 1) {
    if (bytes.length <= QR_CAPACITY_BYTES[v]!) {
      version = v;
      break;
    }
  }

  const size = version * 4 + 17;
  const dataCws = encodeDataCodewords(bytes, version);
  const allCws = buildInterleavedCodewords(dataCws, version);
  const totalBits = QR_TOTAL_CODEWORDS[version]! * 8;
  const bitStream: number[] = [];
  for (const cw of allCws) {
    for (let b = 7; b >= 0; b -= 1) bitStream.push((cw >> b) & 1);
  }
  while (bitStream.length < totalBits + 7) bitStream.push(0);

  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const baseModules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      baseModules[r]![c] = dark;
      isFunc[r]![c] = true;
    }
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const outside = r === -1 || r === 7 || c === -1 || c === 7;
        setFunc(rr, cc, !outside && (inBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    if (!isFunc[6]![i]) setFunc(6, i, dark);
    if (!isFunc[i]![6]) setFunc(i, 6, dark);
  }

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version] ?? [];
  for (const r0 of centers) {
    for (const c0 of centers) {
      if (isFunc[r0]![c0]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r0 + dr, c0 + dc, dark);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i += 1) {
    if (!isFunc[8]![i]) setFunc(8, i, false);
    if (!isFunc[i]![8]) setFunc(i, 8, false);
  }
  for (let i = size - 8; i < size; i += 1) {
    if (!isFunc[8]![i]) setFunc(8, i, false);
    if (!isFunc[i]![8]) setFunc(i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Place data bits in zig-zag
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (!isFunc[r]![c] && bitIdx < bitStream.length) {
          baseModules[r]![c] = bitStream[bitIdx] === 1;
          bitIdx += 1;
        }
      }
    }
  }

  // Test 8 masks and pick lowest penalty
  let bestMatrix = baseModules;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => {
        if (isFunc[r]![c]) return val;
        let invert = false;
        switch (mask) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2 + ((r * c) % 3)) === 0; break;
          case 6: invert = (((r * c) % 2 + ((r * c) % 3)) % 2) === 0; break;
          case 7: invert = (((r + c) % 2 + ((r * c) % 3)) % 2) === 0; break;
        }
        return invert ? !val : val;
      }),
    );

    const fmt = computeFormatBits(mask);
    // Cópia 1 (ao redor do finder superior esquerdo): bit 14 -> (8,0) ... bit 0 -> (0,8)
    for (let i = 0; i <= 5; i += 1) candidate[8]![i] = ((fmt >> (14 - i)) & 1) === 1;
    candidate[8]![7] = ((fmt >> 8) & 1) === 1;
    candidate[8]![8] = ((fmt >> 7) & 1) === 1;
    candidate[7]![8] = ((fmt >> 6) & 1) === 1;
    for (let r = 0; r <= 5; r += 1) candidate[r]![8] = ((fmt >> r) & 1) === 1;

    // Cópia 2 (inferior esquerdo + superior direito): bits 14..8 na coluna 8 inferior; bits 7..0 na linha 8 direita
    for (let i = 0; i <= 6; i += 1) candidate[size - 1 - i]![8] = ((fmt >> (14 - i)) & 1) === 1;
    for (let i = 0; i <= 7; i += 1) candidate[8]![size - 8 + i] = ((fmt >> (7 - i)) & 1) === 1;
    candidate[size - 8]![8] = true;

    const pen = scorePenalty(candidate);
    if (pen < bestPenalty) {
      bestPenalty = pen;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}
