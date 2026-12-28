// Minimal zero-dependency LZMA1 decoder for osu! .osr replay streams (standard 13-byte header)

function initProbs(n) {
  const p = new Uint16Array(n);
  p.fill(1024);
  return p;
}

class RangeDecoder {
  constructor(buf, offset) {
    this.buf = buf;
    this.pos = offset;
    this.range = 0xffffffff;
    this.code = 0;
    // Skip first byte (must be 0x00), read 4 bytes big-endian
    this.pos++;
    for (let i = 0; i < 4; i++) {
      this.code = ((this.code << 8) | (this.buf[this.pos++] || 0)) >>> 0;
    }
  }

  normalize() {
    if (this.range < 0x01000000) {
      this.range = (this.range << 8) >>> 0;
      this.code = ((this.code << 8) | (this.buf[this.pos++] || 0)) >>> 0;
    }
  }

  decodeBit(probs, idx) {
    const prob = probs[idx];
    const bound = ((this.range >>> 11) * prob) >>> 0;
    if (this.code < bound) {
      this.range = bound;
      probs[idx] = prob + ((2048 - prob) >>> 5);
      this.normalize();
      return 0;
    } else {
      this.range = (this.range - bound) >>> 0;
      this.code = (this.code - bound) >>> 0;
      probs[idx] = prob - (prob >>> 5);
      this.normalize();
      return 1;
    }
  }

  decodeDirectBits(numBits) {
    let res = 0;
    for (let i = numBits; i > 0; i--) {
      this.range >>>= 1;
      const t = ((this.code - this.range) >>> 31) ^ 1; // 1 if code >= range
      if (t) this.code = (this.code - this.range) >>> 0;
      res = (res << 1) | t;
      this.normalize();
    }
    return res >>> 0;
  }

  decodeBitTree(probs, numBits) {
    let m = 1;
    for (let i = 0; i < numBits; i++) {
      m = (m << 1) | this.decodeBit(probs, m);
    }
    return m - (1 << numBits);
  }

  decodeReverseBitTree(probs, offset, numBits) {
    let m = 1;
    let symbol = 0;
    for (let i = 0; i < numBits; i++) {
      const bit = this.decodeBit(probs, offset + m);
      m = (m << 1) | bit;
      symbol |= bit << i;
    }
    return symbol;
  }
}

class LenDecoder {
  constructor() {
    this.choice = initProbs(2);
    this.low = Array.from({ length: 16 }, () => initProbs(8));
    this.mid = Array.from({ length: 16 }, () => initProbs(8));
    this.high = initProbs(256);
  }

  decode(rd, posState) {
    if (rd.decodeBit(this.choice, 0) === 0) {
      return rd.decodeBitTree(this.low[posState], 3);
    }
    if (rd.decodeBit(this.choice, 1) === 0) {
      return 8 + rd.decodeBitTree(this.mid[posState], 3);
    }
    return 16 + rd.decodeBitTree(this.high, 8);
  }
}

function decompressLzma(buf) {
  if (!buf || buf.length < 13) return Buffer.alloc(0);

  let prop = buf[0];
  if (prop >= 9 * 5 * 5) throw new Error("Invalid LZMA properties");
  const lc = prop % 9;
  prop = Math.floor(prop / 9);
  const lp = prop % 5;
  const pb = Math.floor(prop / 5);

  const dictSize = Math.max(4096, buf.readUInt32LE(1));
  const outSizeLo = buf.readUInt32LE(5);
  const outSizeHi = buf.readInt32LE(9);
  const knownSize = !(outSizeLo === 0xffffffff && outSizeHi === -1);
  const targetSize = knownSize ? (outSizeHi * 4294967296 + outSizeLo) : (16 * 1024 * 1024);

  const rd = new RangeDecoder(buf, 13);
  const posStateMask = (1 << pb) - 1;
  const literalPosMask = (1 << lp) - 1;

  const isMatch = initProbs(12 << 4);
  const isRep = initProbs(12);
  const isRepG0 = initProbs(12);
  const isRepG1 = initProbs(12);
  const isRepG2 = initProbs(12);
  const isRep0Long = initProbs(12 << 4);

  const posSlot = Array.from({ length: 4 }, () => initProbs(64));
  const posDecoders = initProbs(115);
  const alignDecoder = initProbs(16);

  const lenDecoder = new LenDecoder();
  const repLenDecoder = new LenDecoder();
  const litProbs = initProbs(0x300 << (lc + lp));

  let outCap = knownSize ? Math.min(targetSize, 32 * 1024 * 1024) : 65536;
  let out = Buffer.allocUnsafe(outCap);
  let outPos = 0;

  function ensureCap(extra) {
    if (outPos + extra <= out.length) return;
    let next = out.length * 2;
    while (next < outPos + extra) next *= 2;
    const grown = Buffer.allocUnsafe(next);
    out.copy(grown, 0, 0, outPos);
    out = grown;
  }

  let state = 0;
  let rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;

  while (outPos < targetSize && rd.pos <= buf.length + 4) {
    const posState = outPos & posStateMask;
    if (rd.decodeBit(isMatch, (state << 4) + posState) === 0) {
      // Literal
      const prevByte = outPos > 0 ? out[outPos - 1] : 0;
      const litIdx = (((outPos & literalPosMask) << lc) + (prevByte >>> (8 - lc))) * 0x300;
      let symbol = 1;
      if (state >= 7) {
        let matchByte = outPos > rep0 ? out[outPos - rep0 - 1] : 0;
        while (symbol < 0x100) {
          const matchBit = (matchByte >>> 7) & 1;
          matchByte = (matchByte << 1) & 0xff;
          const bit = rd.decodeBit(litProbs, litIdx + ((1 + matchBit) << 8) + symbol);
          symbol = (symbol << 1) | bit;
          if (matchBit !== bit) break;
        }
      }
      while (symbol < 0x100) {
        symbol = (symbol << 1) | rd.decodeBit(litProbs, litIdx + symbol);
      }
      ensureCap(1);
      out[outPos++] = symbol & 0xff;
      state = state < 4 ? 0 : (state < 10 ? state - 3 : state - 6);
    } else {
      let len;
      if (rd.decodeBit(isRep, state) === 1) {
        if (rd.decodeBit(isRepG0, state) === 0) {
          if (rd.decodeBit(isRep0Long, (state << 4) + posState) === 0) {
            // ShortRep
            state = state < 7 ? 9 : 11;
            ensureCap(1);
            out[outPos] = outPos > rep0 ? out[outPos - rep0 - 1] : 0;
            outPos++;
            continue;
          }
        } else {
          let dist;
          if (rd.decodeBit(isRepG1, state) === 0) {
            dist = rep1;
          } else {
            if (rd.decodeBit(isRepG2, state) === 0) {
              dist = rep2;
            } else {
              dist = rep3;
              rep3 = rep2;
            }
            rep2 = rep1;
          }
          rep1 = rep0;
          rep0 = dist;
        }
        len = repLenDecoder.decode(rd, posState) + 2;
        state = state < 7 ? 8 : 11;
      } else {
        rep3 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        len = lenDecoder.decode(rd, posState) + 2;
        state = state < 7 ? 7 : 10;
        const slot = rd.decodeBitTree(posSlot[Math.min(len - 2, 3)], 6);
        if (slot < 4) {
          rep0 = slot;
        } else {
          const numDirectBits = (slot >>> 1) - 1;
          rep0 = (2 | (slot & 1)) << numDirectBits;
          if (slot < 14) {
            rep0 += rd.decodeReverseBitTree(posDecoders, rep0 - slot, numDirectBits);
          } else {
            rep0 += rd.decodeDirectBits(numDirectBits - 4) << 4;
            rep0 += rd.decodeReverseBitTree(alignDecoder, 0, 4);
          }
        }
        if (rep0 === 0xffffffff) break; // End of stream marker
      }

      const copyLen = knownSize ? Math.min(len, targetSize - outPos) : len;
      ensureCap(copyLen);
      for (let i = 0; i < copyLen; i++) {
        out[outPos] = outPos > rep0 ? out[outPos - rep0 - 1] : 0;
        outPos++;
      }
    }
  }

  return out.subarray(0, outPos);
}

module.exports = { decompressLzma };
