const fs = require("fs");
const path = require("path");

const MOD_FLAGS = [
  [1 << 0, "NF"],
  [1 << 1, "EZ"],
  [1 << 2, "TD"],
  [1 << 3, "HD"],
  [1 << 4, "HR"],
  [1 << 5, "SD"],
  [1 << 6, "DT"],
  [1 << 7, "RX"],
  [1 << 8, "HT"],
  [1 << 9, "NC"],
  [1 << 10, "FL"],
  [1 << 11, "AT"],
  [1 << 12, "SO"],
  [1 << 13, "AP"],
  [1 << 14, "PF"],
  [1 << 29, "V2"],
];

function decodeMods(bits) {
  const mods = [];
  for (const [flag, name] of MOD_FLAGS) {
    if (bits & flag) mods.push(name);
  }
  // NC implies DT, PF implies SD — keep cleaner representation
  if (mods.includes("NC")) {
    const idx = mods.indexOf("DT");
    if (idx !== -1) mods.splice(idx, 1);
  }
  if (mods.includes("PF")) {
    const idx = mods.indexOf("SD");
    if (idx !== -1) mods.splice(idx, 1);
  }
  return mods;
}

function parseOsrHeader(filePath) {
  const stat = fs.statSync(filePath);
  // Read first 4KB — more than enough for header (before LZMA frames)
  const fd = fs.openSync(filePath, "r");
  const buf = Buffer.alloc(Math.min(stat.size, 8192));
  fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);

  let pos = 0;
  function rb() { return buf[pos++]; }
  function r16() { const v = buf.readUInt16LE(pos); pos += 2; return v; }
  function r32() { const v = buf.readInt32LE(pos); pos += 4; return v; }
  function r64() { const v = buf.readBigInt64LE(pos); pos += 8; return v; }
  function ruleb() {
    let res = 0, shift = 0;
    while (true) {
      const b = buf[pos++];
      res |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return res;
      shift += 7;
    }
  }
  function rstr() {
    const flag = buf[pos++];
    if (flag === 0x00) return "";
    if (flag !== 0x0b) throw new Error(`Invalid osu string flag 0x${flag.toString(16)}`);
    const len = ruleb();
    const s = buf.toString("utf8", pos, pos + len);
    pos += len;
    return s;
  }

  const mode = rb();
  const gameVersion = r32();
  const beatmapMd5 = rstr().toLowerCase();
  const player = rstr();
  const replayMd5 = rstr();
  const count300 = r16();
  const count100 = r16();
  const count50 = r16();
  const countGeki = r16();
  const countKatu = r16();
  const countMiss = r16();
  const totalScore = r32();
  const maxCombo = r16();
  const perfect = rb() === 1;
  const modsBits = r32();
  rstr(); // life bar graph
  const ticks = r64();

  // .NET ticks (100ns since 0001-01-01) -> JS ms since 1970-01-01
  let playedAt = stat.mtime.toISOString();
  try {
    const epochTicks = 621355968000000000n;
    if (ticks > epochTicks) {
      const ms = Number((ticks - epochTicks) / 10000n);
      if (ms > 946684800000 && ms < 4102444800000) {
        playedAt = new Date(ms).toISOString();
      }
    }
  } catch {}

  const totalHits = count300 + count100 + count50 + countMiss;
  const accuracy = totalHits > 0
    ? ((count300 * 300 + count100 * 100 + count50 * 50) / (totalHits * 300)) * 100
    : 0;

  // Parse friendly beatmap title from filename if standard format: "<player> playing <beatmap> (date).osr"
  const baseName = path.basename(filePath, ".osr");
  let title = baseName;
  const m = baseName.match(/^.+?\s+playing\s+(.+?)(?:\s+\(\d{4}-\d{2}-\d{2}[_\s][^)]*\))?$/i);
  if (m) {
    title = m[1].trim();
  } else {
    const m2 = baseName.match(/^.+?\s+-\s+(.+?)\s+\(\d{4}-\d{2}-\d{2}\)/);
    if (m2) title = m2[1].trim();
  }

  return {
    filePath,
    fileName: path.basename(filePath),
    title,
    mode,
    gameVersion,
    beatmapMd5,
    player,
    count300,
    count100,
    count50,
    countMiss,
    totalScore,
    maxCombo,
    perfect,
    modsBits,
    mods: decodeMods(modsBits),
    accuracy: Number(accuracy.toFixed(2)),
    playedAt,
    mtimeMs: stat.mtimeMs,
    sizeBytes: stat.size,
  };
}

module.exports = { parseOsrHeader, decodeMods };
