// qr.js — 외부 API 없이 오프라인으로 만드는 QR 코드 (Byte 모드, ECC M, 버전 1~10) → SVG
// 표준 ISO/IEC 18004 알고리즘 구현. 외부 이미지/서비스 호출 없음.

const ECC_M = [
  null,
  { ec: 10, groups: [1, 16] },      // v1
  { ec: 16, groups: [1, 28] },      // v2
  { ec: 26, groups: [1, 44] },      // v3
  { ec: 18, groups: [2, 32] },      // v4
  { ec: 24, groups: [2, 43] },      // v5
  { ec: 16, groups: [4, 27] },      // v6
  { ec: 18, groups: [4, 31] },      // v7
  { ec: 22, groups: [2, 38, 2, 39] }, // v8
  { ec: 22, groups: [3, 36, 2, 37] }, // v9
  { ec: 26, groups: [4, 43, 1, 44] }, // v10
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x >= 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsDivisor(degree) {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gmul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gmul(root, 0x02);
  }
  return result;
}
function rsRemainder(data, divisor) {
  const result = new Uint8Array(divisor.length);
  for (let k = 0; k < data.length; k++) {
    const factor = data[k] ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < result.length; i++) result[i] ^= gmul(divisor[i], factor);
  }
  return result;
}

function utf8(str) {
  return Array.from(new TextEncoder().encode(str));
}

function dataCodewordCount(v) {
  const t = ECC_M[v];
  let n = 0;
  for (let i = 0; i < t.groups.length; i += 2) n += t.groups[i] * t.groups[i + 1];
  return n;
}

function buildCodewords(bytes, v) {
  const dataCap = dataCodewordCount(v);
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4);                         // byte mode
  push(bytes.length, v <= 9 ? 8 : 16);     // character count
  for (const b of bytes) push(b, 8);
  // terminator
  push(0, Math.min(4, dataCap * 8 - bits.length));
  // pad to byte
  while (bits.length % 8 !== 0) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    out.push(b);
  }
  let pad = 0xec;
  while (out.length < dataCap) { out.push(pad); pad ^= 0xec ^ 0x11; }

  // blocks
  const t = ECC_M[v];
  const blocks = [];
  let k = 0;
  for (let i = 0; i < t.groups.length; i += 2) {
    for (let n = 0; n < t.groups[i]; n++) { blocks.push(out.slice(k, k + t.groups[i + 1])); k += t.groups[i + 1]; }
  }
  const div = rsDivisor(t.ec);
  const eccs = blocks.map((b) => rsRemainder(b, div));
  const res = [];
  const maxLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.length) res.push(b[i]);
  for (let i = 0; i < t.ec; i++) for (const e of eccs) res.push(e[i]);
  return res;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function buildMatrix(codewords, v, mask) {
  const size = 17 + 4 * v;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFn = (r, c, dark) => { mod[r][c] = dark; fn[r][c] = true; };

  // finder + separator
  const finder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const inRing = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
      const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFn(r, c, inRing || inCore);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);

  // timing
  for (let i = 8; i < size - 8; i++) {
    if (!fn[6][i]) setFn(6, i, i % 2 === 0);
    if (!fn[i][6]) setFn(i, 6, i % 2 === 0);
  }

  // alignment
  const pos = ALIGN[v];
  for (const r of pos) for (const c of pos) {
    if ((r === 6 && c === 6) || (r === 6 && c === pos[pos.length - 1]) || (r === pos[pos.length - 1] && c === 6)) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const d = Math.max(Math.abs(dr), Math.abs(dc));
      setFn(r + dr, c + dc, d !== 1);
    }
  }

  // dark module + format reserved
  setFn(size - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!fn[8][i]) setFn(8, i, false);
    if (!fn[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!fn[8][size - 1 - i]) setFn(8, size - 1 - i, false);
    if (!fn[size - 1 - i][8]) setFn(size - 1 - i, 8, false);
  }

  // version info
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // data placement
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (let j = 0; j < 2; j++) {
        const c = col - j;
        if (fn[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        if (MASKS[mask](r, c)) dark = !dark;
        mod[r][c] = dark;
      }
    }
    up = !up;
  }

  // format info (ECC M = 00)
  let data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const fbits = ((data << 10) | rem) ^ 0x5412;
  const bit = (i) => ((fbits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) mod[i][8] = bit(i);
  mod[7][8] = bit(6);
  mod[8][8] = bit(7);
  mod[8][7] = bit(8);
  for (let i = 9; i < 15; i++) mod[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) mod[size - 15 + i][8] = bit(i);
  mod[size - 8][8] = true;

  return mod;
}

function penalty(mod) {
  const n = mod.length;
  let score = 0;
  // N1 runs
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (mod[r][c] === mod[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; } else run = 1;
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (mod[r][c] === mod[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; } else run = 1;
    }
  }
  // N2 blocks
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const v = mod[r][c];
    if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
  }
  // N3 finder-like patterns (simplified horizontal+vertical)
  const pat1 = [true, false, true, true, true, false, true, false, false, false, false];
  const pat2 = [false, false, false, false, true, false, true, true, true, false, true];
  const match = (arr, p, i) => { for (let k = 0; k < 11; k++) if (arr[i + k] !== p[k]) return false; return true; };
  for (let r = 0; r < n; r++) {
    const row = mod[r];
    for (let c = 0; c <= n - 11; c++) { if (match(row, pat1, c) || match(row, pat2, c)) score += 40; }
  }
  for (let c = 0; c < n; c++) {
    const col = mod.map((row) => row[c]);
    for (let r = 0; r <= n - 11; r++) { if (match(col, pat1, r) || match(col, pat2, r)) score += 40; }
  }
  // N4 dark ratio
  let dark = 0;
  for (const row of mod) for (const v of row) if (v) dark++;
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function qrMatrix(text) {
  const bytes = utf8(String(text));
  let v = 1;
  for (; v <= 10; v++) {
    const dataCap = dataCodewordCount(v);
    const overhead = v <= 9 ? 12 : 20;
    if (dataCap * 8 - overhead >= bytes.length * 8) break;
  }
  if (v > 10) throw new Error('QR data too long');
  const cw = buildCodewords(bytes, v);
  let best = null, bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const mat = buildMatrix(cw, v, m);
    const sc = penalty(mat);
    if (sc < bestScore) { bestScore = sc; best = { mat, mask: m, version: v }; }
  }
  return best;
}

export function qrSVG(text, opts = {}) {
  const { mat, version, mask } = qrMatrix(text);
  const quiet = opts.quiet ?? 3;
  const n = mat.length;
  const dim = n + quiet * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (mat[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  }
  const dark = opts.dark || '#3E3229';
  const light = opts.light || '#FFFFFF';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" class="qrsvg" role="img" aria-label="초대 QR 코드" data-qr-version="${version}" data-qr-mask="${mask}"><rect width="${dim}" height="${dim}" rx="1.5" fill="${light}"/><path d="${d}" fill="${dark}" shape-rendering="crispEdges"/></svg>`;
}
