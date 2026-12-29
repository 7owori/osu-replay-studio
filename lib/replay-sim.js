const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { decompressLzma } = require("./lzma");
const { parseOsrHeader } = require("./osr");

// ============================================================
// FULL .OSR FRAME PARSER (Cursor + Exact K1/K2 Key Events)
// ============================================================
function parseOsrFull(filePath) {
  const header = parseOsrHeader(filePath);
  const buf = fs.readFileSync(filePath);
  let pos = 0;
  function ruleb() {
    let res = 0, shift = 0;
    while (pos < buf.length) {
      const b = buf[pos++];
      res |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return res;
      shift += 7;
    }
    return res;
  }
  function skipStr() {
    const flag = buf[pos++];
    if (flag === 0x0b) {
      const len = ruleb();
      pos += len;
    }
  }

  pos += 1 + 4; // mode + version
  skipStr(); // beatmapMd5
  skipStr(); // player
  skipStr(); // replayMd5
  pos += 2 * 6 + 4 + 2 + 1 + 4; // counts + score + combo + perfect + mods
  skipStr(); // lifebar
  pos += 8; // ticks
  const compLen = buf.readInt32LE(pos);
  pos += 4;

  const frames = [];
  if (compLen > 0 && pos + compLen <= buf.length) {
    const raw = decompressLzma(buf.subarray(pos, pos + compLen)).toString("utf8");
    let t = 0;
    const parts = raw.split(",");
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p) continue;
      const seg = p.split("|");
      if (seg.length < 4) continue;
      const dt = parseFloat(seg[0]);
      if (!Number.isFinite(dt)) continue;
      if (dt === -12345) continue; // RNG seed marker
      t += dt;
      const x = parseFloat(seg[1]);
      const y = parseFloat(seg[2]);
      const k = parseInt(seg[3], 10) || 0;
      if (t >= -2000 && Number.isFinite(x) && Number.isFinite(y)) {
        frames.push({ t, x, y, k });
      }
    }
  }
  return { header, frames };
}

// ============================================================
// BEATMAP LOOKUP VIA danser.db + .OSU PARSER
// ============================================================
let cachedDb = null;
let cachedDbPath = null;

function getDb(danserDir) {
  const dbPath = path.join(danserDir, "danser.db");
  if (!fs.existsSync(dbPath)) return null;
  if (!cachedDb || cachedDbPath !== dbPath) {
    if (cachedDb) { try { cachedDb.close(); } catch {} }
    cachedDb = new DatabaseSync(dbPath, { readOnly: true });
    cachedDbPath = dbPath;
  }
  return cachedDb;
}

function lookupBeatmapInDb(danserDir, osuSongsDir, md5) {
  if (!md5) return null;
  try {
    const db = getDb(danserDir);
    if (!db) return null;
    const row = db.prepare("SELECT * FROM beatmaps WHERE LOWER(md5) = LOWER(?) LIMIT 1").get(md5);
    if (!row) return null;
    const folder = path.join(osuSongsDir, row.dir);
    const osuPath = path.join(folder, row.file);
    const bgPath = row.bg ? path.join(folder, row.bg) : null;
    const audioPath = row.audioFile ? path.join(folder, row.audioFile) : null;
    return {
      ...row,
      folder,
      osuPath: fs.existsSync(osuPath) ? osuPath : null,
      bgPath: bgPath && fs.existsSync(bgPath) ? bgPath : null,
      audioPath: audioPath && fs.existsSync(audioPath) ? audioPath : null,
    };
  } catch {
    return null;
  }
}

function lookupBeatmapMetaMap(danserDir, md5List) {
  const out = new Map();
  if (!md5List || !md5List.length) return out;
  try {
    const db = getDb(danserDir);
    if (!db) return out;
    const stmt = db.prepare("SELECT md5, artist, title, creator, version FROM beatmaps WHERE LOWER(md5) = LOWER(?) LIMIT 1");
    for (const m of md5List) {
      const k = String(m || "").toLowerCase();
      if (!k || out.has(k)) continue;
      const r = stmt.get(k);
      if (r) {
        const label = `${r.artist} - ${r.title}${r.creator ? ` (${r.creator})` : ""}${r.version ? ` [${r.version}]` : ""}`;
        out.set(k, label);
      }
    }
  } catch {}
  return out;
}

function searchBeatmapMd5Set(danserDir, query) {
  const set = new Set();
  if (!query) return set;
  try {
    const db = getDb(danserDir);
    if (!db) return set;
    const like = `%${query.trim()}%`;
    const rows = db.prepare(
      "SELECT LOWER(md5) as md5 FROM beatmaps WHERE artist LIKE ? OR title LIKE ? OR version LIKE ? OR creator LIKE ? LIMIT 800"
    ).all(like, like, like, like);
    for (const r of rows) if (r.md5) set.add(r.md5);
  } catch {}
  return set;
}

function sampleSliderCurve(curveType, ctrlPts, pxLen) {
  if (!ctrlPts || ctrlPts.length < 2) return ctrlPts || [];
  let poly = [];

  if (curveType === "P" && ctrlPts.length === 3) {
    // Perfect circle through 3 points
    const [a, b, c] = ctrlPts;
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) > 0.001) {
      const a2 = a[0] * a[0] + a[1] * a[1];
      const b2 = b[0] * b[0] + b[1] * b[1];
      const c2 = c[0] * c[0] + c[1] * c[1];
      const ux = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
      const uy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
      const r = Math.hypot(a[0] - ux, a[1] - uy);
      if (r > 1 && r < 4000) {
        let angA = Math.atan2(a[1] - uy, a[0] - ux);
        let angB = Math.atan2(b[1] - uy, b[0] - ux);
        let angC = Math.atan2(c[1] - uy, c[0] - ux);
        const norm = (x) => ((x % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const dAB = norm(angB - angA);
        const dAC = norm(angC - angA);
        let sweep = dAB < dAC ? dAC : -(Math.PI * 2 - dAC);
        const steps = 18;
        for (let i = 0; i <= steps; i++) {
          const ang = angA + (sweep * i) / steps;
          poly.push([ux + Math.cos(ang) * r, uy + Math.sin(ang) * r]);
        }
      }
    }
  }

  if (!poly.length) {
    // Split on red anchors (consecutive duplicate control points) and evaluate De Casteljau Bezier
    const segments = [];
    let cur = [ctrlPts[0]];
    for (let i = 1; i < ctrlPts.length; i++) {
      const p = ctrlPts[i];
      const prev = ctrlPts[i - 1];
      if (p[0] === prev[0] && p[1] === prev[1]) {
        if (cur.length >= 2) segments.push(cur);
        cur = [p];
      } else {
        cur.push(p);
      }
    }
    if (cur.length >= 2) segments.push(cur);

    for (const seg of segments) {
      if (seg.length === 2 || curveType === "L") {
        if (!poly.length) poly.push(seg[0]);
        for (let i = 1; i < seg.length; i++) poly.push(seg[i]);
      } else {
        const steps = Math.min(18, Math.max(8, seg.length * 4));
        for (let s = 0; s <= steps; s++) {
          if (s === 0 && poly.length) continue;
          const t = s / steps;
          let pts = seg;
          while (pts.length > 1) {
            const nxt = [];
            for (let k = 0; k < pts.length - 1; k++) {
              nxt.push([
                pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t,
                pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t,
              ]);
            }
            pts = nxt;
          }
          poly.push(pts[0]);
        }
      }
    }
  }

  if (poly.length < 2) return ctrlPts;

  // Trim / resample polyline to exact pxLen (max 22 smooth points)
  const out = [poly[0]];
  let accLen = 0;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.01) continue;
    if (accLen + segLen >= pxLen) {
      const frac = Math.max(0, Math.min(1, (pxLen - accLen) / segLen));
      out.push([a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac]);
      break;
    }
    out.push(b);
    accLen += segLen;
  }
  if (out.length <= 22) return out;
  const sampled = [out[0]];
  const step = (out.length - 1) / 21;
  for (let i = 1; i < 21; i++) sampled.push(out[Math.round(i * step)]);
  sampled.push(out[out.length - 1]);
  return sampled;
}

function parseOsuFile(osuPath, isHR = false) {
  const txt = fs.readFileSync(osuPath, "utf8");
  const lines = txt.split(/\r?\n/);
  let section = "";

  const meta = {
    title: "",
    artist: "",
    version: "",
    creator: "",
    cs: 4,
    ar: 9,
    od: 8,
    hp: 5,
    sliderMultiplier: 1.4,
    bgFile: null,
    audioFile: null,
    audioLeadIn: 0,
  };
  const timingPoints = []; // { time, beatLength, uninherited }
  const hitObjects = [];   // { t, endT, x, y, endX, endY, type, newCombo, comboNum, slides, length }

  let comboNum = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1);
      continue;
    }

    if (section === "General") {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === "AudioFilename") meta.audioFile = v;
        else if (k === "AudioLeadIn") meta.audioLeadIn = parseInt(v, 10) || 0;
      }
    } else if (section === "Metadata") {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === "Title") meta.title = v;
        else if (k === "Artist") meta.artist = v;
        else if (k === "Version") meta.version = v;
        else if (k === "Creator") meta.creator = v;
      }
    } else if (section === "Difficulty") {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = parseFloat(line.slice(idx + 1).trim());
        if (Number.isFinite(v)) {
          if (k === "CircleSize") meta.cs = v;
          else if (k === "ApproachRate") meta.ar = v;
          else if (k === "OverallDifficulty") meta.od = v;
          else if (k === "HPDrainRate") meta.hp = v;
          else if (k === "SliderMultiplier") meta.sliderMultiplier = v;
        }
      }
    } else if (section === "Events") {
      if (!meta.bgFile) {
        const m = line.match(/^0,0,"([^"]+\.(?:jpg|jpeg|png|webp))"/i);
        if (m) meta.bgFile = m[1];
      }
    } else if (section === "TimingPoints") {
      const p = line.split(",");
      if (p.length >= 2) {
        const time = parseFloat(p[0]);
        const beatLength = parseFloat(p[1]);
        const uninherited = p.length >= 7 ? parseInt(p[6], 10) === 1 : beatLength > 0;
        if (Number.isFinite(time) && Number.isFinite(beatLength)) {
          timingPoints.push({ time, beatLength, uninherited });
        }
      }
    } else if (section === "HitObjects") {
      const p = line.split(",");
      if (p.length < 5) continue;
      const x = parseFloat(p[0]);
      let y = parseFloat(p[1]);
      if (isHR) y = 384 - y;
      const t = parseFloat(p[2]);
      const typeBits = parseInt(p[3], 10);
      const isCircle = Boolean(typeBits & 1);
      const isSlider = Boolean(typeBits & 2);
      const isSpinner = Boolean(typeBits & 8);
      const newCombo = Boolean(typeBits & 4);

      if (newCombo || hitObjects.length === 0) comboNum = 1;
      else comboNum++;

      let endT = t;
      let endX = x;
      let endY = y;
      let slides = 1;
      let curvePts = null;

      if (isSlider && p.length >= 8) {
        slides = Math.max(1, parseInt(p[6], 10) || 1);
        const pxLen = Math.max(1, parseFloat(p[7]) || 50);
        // Find active timing point & SV
        let beatLen = 500;
        let svMult = 1.0;
        for (let i = 0; i < timingPoints.length; i++) {
          const tp = timingPoints[i];
          if (tp.time > t + 1) break;
          if (tp.uninherited && tp.beatLength > 0) {
            beatLen = tp.beatLength;
            svMult = 1.0;
          } else if (!tp.uninherited && tp.beatLength < 0) {
            svMult = Math.max(0.1, Math.min(10, -100 / tp.beatLength));
          }
        }
        const dur = (pxLen / (meta.sliderMultiplier * 100 * svMult)) * beatLen * slides;
        endT = t + Math.min(dur, 15000);

        // Parse & sample true Bezier / Perfect-circle slider curve for Rewind-style preview
        const curveSpec = p[5] || "";
        const rawSegs = curveSpec.split("|");
        const curveType = (rawSegs[0] || "B").trim().toUpperCase();
        const ctrlPts = [[x, y]];
        for (let sIdx = 1; sIdx < rawSegs.length; sIdx++) {
          const [cxStr, cyStr] = rawSegs[sIdx].split(":");
          const cx = parseFloat(cxStr);
          let cy = parseFloat(cyStr);
          if (Number.isFinite(cx) && Number.isFinite(cy)) {
            if (isHR) cy = 384 - cy;
            ctrlPts.push([cx, cy]);
          }
        }
        curvePts = sampleSliderCurve(curveType, ctrlPts, pxLen);
        if (curvePts.length > 1) {
          const last = slides % 2 === 1 ? curvePts[curvePts.length - 1] : curvePts[0];
          endX = last[0];
          endY = last[1];
        }
      } else if (isSpinner && p.length >= 6) {
        endT = Math.max(t + 100, parseFloat(p[5]) || t + 1000);
      }

      hitObjects.push({
        t,
        endT,
        x,
        y,
        endX,
        endY,
        slides,
        kind: isSlider ? "slider" : isSpinner ? "spinner" : "circle",
        newCombo,
        comboNum,
        curvePts,
      });
    }
  }

  return { meta, timingPoints, hitObjects };
}

// ============================================================
// MOD-ADJUSTED DIFFICULTY + 3-CHANNEL STRAIN (AIM / SPEED / READING)
// ============================================================
function applyModStats(meta, mods) {
  const hasHR = mods.includes("HR");
  const hasEZ = mods.includes("EZ");
  const hasDT = mods.includes("DT") || mods.includes("NC");
  const hasHT = mods.includes("HT");
  const clockRate = hasDT ? 1.5 : hasHT ? 0.75 : 1.0;

  let cs = meta.cs;
  let ar = meta.ar;
  let od = meta.od;
  let hp = meta.hp;

  if (hasHR) {
    cs = Math.min(10, cs * 1.3);
    ar = Math.min(10, ar * 1.4);
    od = Math.min(10, od * 1.4);
    hp = Math.min(10, hp * 1.4);
  } else if (hasEZ) {
    cs *= 0.5;
    ar *= 0.5;
    od *= 0.5;
    hp *= 0.5;
  }

  // Preempt (ms in map time)
  const preemptBase = ar < 5 ? 1800 - 120 * ar : 1200 - 150 * (ar - 5);
  const preemptReal = preemptBase / clockRate;
  const effAR = preemptReal > 1200 ? (1800 - preemptReal) / 120 : 5 + (1200 - preemptReal) / 150;

  // Hit windows (in map time, since .osr frame timestamps are in map time!)
  const w300 = 80 - 6 * od;
  const w100 = 140 - 8 * od;
  const w50 = 200 - 10 * od;
  const radius = 54.4 - 4.48 * cs;

  return { cs, ar, od, hp, effAR, clockRate, preemptBase, w300, w100, w50, radius, hasHR, hasEZ, hasDT, hasHT };
}

function computeStrainsAndStars(hitObjects, stats, dbStars) {
  const N = 110;
  if (!hitObjects.length) {
    return {
      stars: dbStars > 0 ? dbStars : 4.5,
      aimStrains: new Array(N).fill(0),
      speedStrains: new Array(N).fill(0),
      readingStrains: new Array(N).fill(0),
      mapStart: 0,
      mapEnd: 60000,
    };
  }

  const mapStart = hitObjects[0].t;
  const mapEnd = Math.max(mapStart + 5000, hitObjects[hitObjects.length - 1].endT);
  const span = mapEnd - mapStart;

  const aimRaw = new Array(N).fill(0);
  const speedRaw = new Array(N).fill(0);
  const readRaw = new Array(N).fill(0);

  let aimPeak = 0;
  let speedPeak = 0;
  let aimCur = 0;
  let speedCur = 0;
  const aimPeaks = [];
  const speedPeaks = [];

  for (let i = 1; i < hitObjects.length; i++) {
    const prev = hitObjects[i - 1];
    const cur = hitObjects[i];
    const dtReal = Math.max(25, (cur.t - prev.t) / stats.clockRate);
    const dist = Math.hypot(cur.x - prev.endX, cur.y - prev.endY);
    const normDist = dist / Math.max(14, stats.radius * 2);

    // Decay & accumulate strain (osu!-inspired exponential decay)
    const dtSec = dtReal / 1000;
    aimCur *= Math.pow(0.15, dtSec);
    speedCur *= Math.pow(0.3, dtSec);

    const aimInc = Math.pow(normDist, 0.99) / Math.pow(Math.max(0.05, dtSec), 0.78) * 1.1;
    const speedInc = (dtReal < 280 ? (1.1 + Math.min(1.8, normDist * 0.25)) / Math.pow(Math.max(0.045, dtSec), 0.92) : 0.28 / dtSec) * 0.95;
    const readingInc = (stats.effAR < 9.0 ? 1.5 : 0.85) * (cur.kind === "slider" ? 1.45 : 1.0) / Math.pow(Math.max(0.06, dtSec), 0.55) * 0.85;

    aimCur += aimInc;
    speedCur += speedInc;

    aimPeaks.push(aimCur);
    speedPeaks.push(speedCur);

    const b = Math.min(N - 1, Math.max(0, Math.floor(((cur.t - mapStart) / span) * N)));
    aimRaw[b] = Math.max(aimRaw[b], aimCur);
    speedRaw[b] = Math.max(speedRaw[b], speedCur);
    readRaw[b] = Math.max(readRaw[b], readingInc);
    if (aimCur > aimPeak) aimPeak = aimCur;
    if (speedCur > speedPeak) speedPeak = speedCur;
  }

  // Smooth buckets gently so graph matches cpol's crisp organic silhouette
  function smooth(arr) {
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[Math.max(0, i - 1)];
      const b = arr[i];
      const c = arr[Math.min(arr.length - 1, i + 1)];
      out[i] = a * 0.22 + b * 0.56 + c * 0.22;
    }
    return out;
  }

  const sAim = smooth(aimRaw);
  const sSpeed = smooth(speedRaw);
  const sRead = smooth(readRaw);

  let maxTotal = 0.001;
  for (let i = 0; i < N; i++) {
    const tot = sAim[i] + sSpeed[i] + sRead[i];
    if (tot > maxTotal) maxTotal = tot;
  }

  // Normalize to 0..1 stacked heights
  const aimStrains = sAim.map((v) => Number((v / maxTotal).toFixed(4)));
  const speedStrains = sSpeed.map((v) => Number((v / maxTotal).toFixed(4)));
  const readingStrains = sRead.map((v) => Number((v / maxTotal).toFixed(4)));

  // Compute star rating estimate (or scale dbStars by mod factor if available)
  let stars;
  if (dbStars && dbStars > 0 && !stats.hasHR && !stats.hasDT && !stats.hasHT && !stats.hasEZ) {
    stars = dbStars;
  } else if (dbStars && dbStars > 0) {
    let mult = 1.0;
    if (stats.hasDT) mult *= 1.38;
    if (stats.hasHT) mult *= 0.72;
    if (stats.hasHR) mult *= 1.08;
    if (stats.hasEZ) mult *= 0.85;
    stars = dbStars * mult;
  } else {
    // 400ms section peak SR calculation (standard osu! star rating scale: ~3★..10★)
    const secDur = 400 * stats.clockRate;
    const secAim = new Map();
    const secSpd = new Map();
    let aStr = 0, sStr = 0;
    for (let i = 1; i < hitObjects.length; i++) {
      const prev = hitObjects[i - 1];
      const cur = hitObjects[i];
      const dtSec = Math.max(0.035, (cur.t - prev.t) / (1000 * stats.clockRate));
      const dist = Math.hypot(cur.x - prev.endX, cur.y - prev.endY);
      const normDist = dist / Math.max(18, stats.radius * 2);
      aStr = aStr * Math.pow(0.15, dtSec) + (Math.pow(normDist, 0.99) / Math.pow(dtSec, 0.82)) * 26.25 * 0.085;
      sStr = sStr * Math.pow(0.30, dtSec) + ((dtSec < 0.28 ? (1.0 + Math.min(1.5, normDist * 0.3)) / Math.pow(dtSec, 0.9) : 0.25 / dtSec)) * 0.65;
      const b = Math.floor((cur.t - mapStart) / secDur);
      secAim.set(b, Math.max(secAim.get(b) || 0, aStr));
      secSpd.set(b, Math.max(secSpd.get(b) || 0, sStr));
    }
    const wPeak = (vals) => {
      vals.sort((a, b) => b - a);
      let s = 0, w = 1;
      for (let i = 0; i < vals.length; i++) { s += vals[i] * w; w *= 0.9; if (w < 0.001) break; }
      return s;
    };
    const aimSr = Math.sqrt(wPeak([...secAim.values()])) * 0.095;
    const spdSr = Math.sqrt(wPeak([...secSpd.values()])) * 0.084;
    stars = Math.max(1.0, Math.min(11.5, aimSr + spdSr + Math.abs(aimSr - spdSr) * 0.35));
  }

  return {
    stars: Number(stars.toFixed(2)),
    aimStrains,
    speedStrains,
    readingStrains,
    mapStart,
    mapEnd,
  };
}

// ============================================================
// LIVE PP ESTIMATE (Calibrated Standard osu! Performance Curve)
// ============================================================
function estimatePP(stars, od, totalObjects, n300, n100, n50, nMiss, maxCombo, mapMaxCombo, mods) {
  const hits = n300 + n100 + n50 + nMiss;
  if (hits <= 0) return 0;
  const acc = (n300 * 300 + n100 * 100 + n50 * 50) / (hits * 300);
  const progress = Math.min(1, hits / Math.max(1, totalObjects));
  const effStars = stars * (0.45 + 0.55 * Math.pow(progress, 0.35));

  // Aim + Speed base PP curve (calibrated to real osu! standard: 5* ~170pp, 6.5* ~375pp, 7* ~470pp, 8* ~740pp)
  const baseStarPP = Math.pow(Math.max(0, 5 * Math.max(1, effStars / 0.0675) - 4), 3) / 435000;
  const lengthBonus = 0.95 + 0.4 * Math.min(1, hits / 2000) + (hits > 2000 ? Math.log10(hits / 2000) * 0.5 : 0);
  const comboFactor = mapMaxCombo > 0 ? Math.min(1, Math.pow(maxCombo / Math.max(1, mapMaxCombo * progress), 0.8)) : 1;
  const missPenalty = nMiss > 0 ? 0.97 * Math.pow(1 - Math.pow(nMiss / Math.max(1, hits), 0.775), nMiss) : 1;
  const accScale = 0.5 + acc / 2;

  let modMult = 1.0;
  if (mods.includes("HD")) modMult *= 1.07;
  if (mods.includes("FL")) modMult *= 1.12;
  if (mods.includes("NF")) modMult *= 0.90;
  if (mods.includes("SO")) modMult *= 0.95;

  const aimSpdPP = baseStarPP * lengthBonus * Math.max(0.25, comboFactor) * missPenalty * accScale * modMult;
  const accPP = Math.pow(1.52163, od) * Math.pow(Math.max(0.5, acc), 24) * 2.83 * Math.min(1.15, Math.pow(hits / 1000, 0.3));
  const total = Math.pow(Math.pow(aimSpdPP, 1.1) + Math.pow(accPP, 1.1), 1 / 1.1) * 1.14;
  return Math.max(0, Math.round(total));
}

// ============================================================
// REPLAY HIT & KEY TIMELINE SIMULATOR
// ============================================================
function extractKeyEvents(frames) {
  // Determine which bits represent lane 1 (K1/M1) and lane 2 (K2/M2)
  // Bit 0 = M1 (1), Bit 1 = M2 (2), Bit 2 = K1 (4), Bit 3 = K2 (8)
  const k1Events = []; // { s, e }
  const k2Events = []; // { s, e }

  let d1 = false, s1 = 0;
  let d2 = false, s2 = 0;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const p1 = Boolean(f.k & 5);  // M1 or K1
    const p2 = Boolean(f.k & 10); // M2 or K2
    if (p1 && !d1) { d1 = true; s1 = f.t; }
    else if (!p1 && d1) { d1 = false; k1Events.push({ s: s1, e: Math.max(s1 + 12, f.t) }); }

    if (p2 && !d2) { d2 = true; s2 = f.t; }
    else if (!p2 && d2) { d2 = false; k2Events.push({ s: s2, e: Math.max(s2 + 12, f.t) }); }
  }
  const lastT = frames.length ? frames[frames.length - 1].t : 0;
  if (d1) k1Events.push({ s: s1, e: Math.max(s1 + 20, lastT) });
  if (d2) k2Events.push({ s: s2, e: Math.max(s2 + 20, lastT) });

  return { k1Events, k2Events };
}

function simulateReplay(parsedOsr, parsedOsu, dbRow) {
  const { header, frames } = parsedOsr;
  const mods = (header.mods || []).filter((m) => m !== "Lazer" && m !== "CL");
  const stats = applyModStats(parsedOsu.meta, mods);
  const { stars, aimStrains, speedStrains, readingStrains, mapStart, mapEnd } =
    computeStrainsAndStars(parsedOsu.hitObjects, stats, dbRow?.stars || -1);
  const { k1Events, k2Events } = extractKeyEvents(frames);

  // Extract individual key press moments (for hit matching)
  const presses = [];
  for (let i = 1; i < frames.length; i++) {
    const prevK = frames[i - 1].k;
    const curK = frames[i].k;
    const newlyPressed = curK & ~prevK;
    if (newlyPressed & 15) {
      presses.push({ t: frames[i].t, x: frames[i].x, y: frames[i].y, used: false });
    }
  }

  // Match presses to hitObjects to get per-object judgement, SB & hitErrorMs
  const hitResults = []; // { t, err, res: 300|100|50|0, combo, n300, n100, n50, nMiss, sb, score, acc, ur, hp, pp, fcPp }
  let pIdx = 0;
  let fIdx = 0;
  let combo = 0;
  let maxComboSeen = 0;
  let n300 = 0, n100 = 0, n50 = 0, nMiss = 0, nSb = 0;
  let rawScore = 0;
  let hp = 1.0;
  const errSamples = [];
  const totalObj = parsedOsu.hitObjects.length;
  const mapMaxCombo = Math.max(header.maxCombo || 1, Math.round(totalObj * 1.35));

  // Helper: evaluate point along slider polyline at progress u in [0, 1]
  function sliderPointAt(pts, slides, u) {
    if (!pts || pts.length < 2) return pts?.[0] || [0, 0];
    const totalSlides = Math.max(1, slides || 1);
    const rawSpan = Math.max(0, Math.min(totalSlides, u * totalSlides));
    const slideIdx = Math.min(totalSlides - 1, Math.floor(rawSpan));
    let localU = rawSpan - slideIdx;
    if (slideIdx % 2 === 1) localU = 1 - localU;
    const fPos = localU * (pts.length - 1);
    const i0 = Math.min(pts.length - 2, Math.max(0, Math.floor(fPos)));
    const frac = fPos - i0;
    return [
      pts[i0][0] + (pts[i0 + 1][0] - pts[i0][0]) * frac,
      pts[i0][1] + (pts[i0 + 1][1] - pts[i0][1]) * frac,
    ];
  }

  // SS FC PP at start of map (0 x 100, 0 x 50, 0 misses)
  const ssFullPP = estimatePP(
    stars, stats.od, totalObj,
    Math.max(1, totalObj), 0, 0, 0,
    mapMaxCombo, mapMaxCombo, mods
  );

  const lastReplayT = frames.length ? frames[frames.length - 1].t : mapEnd;

  for (let i = 0; i < parsedOsu.hitObjects.length; i++) {
    const obj = parsedOsu.hitObjects[i];
    if (obj.t > lastReplayT + 400) break; // Stop simulating if replay ended early (quit/fail)
    if (obj.kind === "spinner") {
      n300++; combo++;
      if (combo > maxComboSeen) maxComboSeen = combo;
      rawScore += 300 * (1 + combo / 25);
      const totSp = n300 + n100 + n50 + nMiss;
      const curPpSp = estimatePP(stars, stats.od, totalObj, n300, n100, n50, nMiss, maxComboSeen, mapMaxCombo, mods);
      const fcPpSp = estimatePP(stars, stats.od, totalObj, Math.max(1, totalObj - n100 - n50), n100, n50, 0, mapMaxCombo, mapMaxCombo, mods);
      hitResults.push({
        t: obj.endT, err: null, res: 300, combo, n300, n100, n50, nMiss, sb: nSb, rawScore, hp,
        acc: ((n300 * 300 + n100 * 100 + n50 * 50) / (totSp * 300)) * 100,
        ur: 0, pp: curPpSp, fcPp: Math.max(curPpSp, fcPpSp),
      });
      continue;
    }

    // Advance press pointer past out-of-window presses
    while (pIdx < presses.length && presses[pIdx].t < obj.t - stats.w50) pIdx++;

    let matched = null;
    for (let j = pIdx; j < presses.length && presses[j].t <= obj.t + stats.w50; j++) {
      const pr = presses[j];
      if (pr.used) continue;
      const dist = Math.hypot(pr.x - obj.x, pr.y - obj.y);
      if (dist <= stats.radius * 1.18) {
        matched = pr;
        pr.used = true;
        break;
      }
    }

    let res = 0;
    let err = null;
    let isSb = false;

    if (matched) {
      err = (matched.t - obj.t) / stats.clockRate; // Real-time ms error (for UR & HitErrorBar!)
      const absMapErr = Math.abs(matched.t - obj.t);
      if (obj.kind === "slider") {
        // Check if player broke mid-slider (released or left follow circle on long sliders)
        const sDur = obj.endT - obj.t;
        if (sDur > 190 && frames.length) {
          const checkT = obj.t + sDur * 0.55;
          while (fIdx < frames.length - 1 && frames[fIdx].t < checkT) fIdx++;
          const fr = frames[fIdx];
          if (fr && Math.abs(fr.t - checkT) < 180) {
            const sp = sliderPointAt(obj.curvePts, obj.slides, 0.55);
            const distS = Math.hypot(fr.x - sp[0], fr.y - sp[1]);
            const holding = Boolean(fr.k & 15);
            if (!holding || distS > stats.radius * 2.45) {
              isSb = true;
            }
          }
        }
        if (isSb) {
          res = 100; n100++; nSb++; combo = 0; hp = Math.max(0.08, hp - 0.08);
        } else {
          res = 300; n300++; combo++; hp = Math.min(1, hp + 0.035);
        }
      } else {
        if (absMapErr <= stats.w300) { res = 300; n300++; combo++; hp = Math.min(1, hp + 0.035); }
        else if (absMapErr <= stats.w100) { res = 100; n100++; combo++; hp = Math.min(1, hp + 0.015); }
        else { res = 50; n50++; combo++; hp = Math.min(1, hp + 0.005); }
      }
      errSamples.push(err);
    } else if (obj.kind === "slider" && obj.endT - obj.t > 120) {
      // Missed slider head: if cursor catches slider body, osu! counts 100/50 + SliderBreak (not full miss)
      let caught = false;
      const checkT = Math.min(obj.endT - 20, obj.t + (obj.endT - obj.t) * 0.5);
      while (fIdx < frames.length - 1 && frames[fIdx].t < checkT) fIdx++;
      const fr = frames[fIdx];
      if (fr && (fr.k & 15)) {
        const sp = sliderPointAt(obj.curvePts, obj.slides, 0.5);
        if (Math.hypot(fr.x - sp[0], fr.y - sp[1]) <= stats.radius * 2.2) caught = true;
      }
      if (caught) {
        res = 100; n100++; nSb++; combo = 0; hp = Math.max(0.08, hp - 0.09);
      } else {
        res = 0; nMiss++; combo = 0; hp = Math.max(0.08, hp - 0.14);
      }
    } else {
      res = 0;
      nMiss++;
      combo = 0;
      hp = Math.max(0.08, hp - 0.14);
    }

    if (combo > maxComboSeen) maxComboSeen = combo;
    rawScore += res * (1 + combo / 25);

    const tot = n300 + n100 + n50 + nMiss;
    const acc = tot > 0 ? ((n300 * 300 + n100 * 100 + n50 * 50) / (tot * 300)) * 100 : 100;

    // Live Unstable Rate (10 * stddev of hit errors)
    let ur = 0;
    if (errSamples.length >= 2) {
      let sum = 0;
      for (let k = 0; k < errSamples.length; k++) sum += errSamples[k];
      const mean = sum / errSamples.length;
      let vSum = 0;
      for (let k = 0; k < errSamples.length; k++) {
        const d = errSamples[k] - mean;
        vSum += d * d;
      }
      ur = Math.sqrt(vSum / errSamples.length) * 10;
    }

    const pp = estimatePP(stars, stats.od, totalObj, n300, n100, n50, nMiss, maxComboSeen, mapMaxCombo, mods);
    // True dynamic live FC PP: what the play is worth at full combo with your CURRENT live 100s/50s (zero misses)
    const liveFc300 = Math.max(1, totalObj - n100 - n50);
    const liveFcPp = estimatePP(stars, stats.od, totalObj, liveFc300, n100, n50, 0, mapMaxCombo, mapMaxCombo, mods);
    const fcPp = Math.max(pp, liveFcPp);

    hitResults.push({
      t: obj.t,
      err: err !== null ? Number(err.toFixed(1)) : null,
      res,
      combo,
      n300,
      n100,
      n50,
      nMiss,
      sb: nSb,
      rawScore,
      acc: Number(acc.toFixed(2)),
      ur: Number(ur.toFixed(1)),
      hp: Number(hp.toFixed(3)),
      pp,
      fcPp,
    });
  }

  const fcFullPP = ssFullPP;

  // Calibrate score smoothly to match exact .osr totalScore at the end
  const finalRaw = hitResults.length ? Math.max(1, hitResults[hitResults.length - 1].rawScore) : 1;
  const scoreScale = header.totalScore > 0 ? header.totalScore / finalRaw : 1;
  for (let i = 0; i < hitResults.length; i++) {
    hitResults[i].score = Math.round(hitResults[i].rawScore * scoreScale);
    delete hitResults[i].rawScore;
  }

  // Uninherited BPM timing points (scaled by clockRate for DT/HT!)
  const bpmPoints = parsedOsu.timingPoints
    .filter((tp) => tp.uninherited && tp.beatLength > 0)
    .map((tp) => ({
      t: tp.time,
      bpm: Number(((60000 / tp.beatLength) * stats.clockRate).toFixed(1)),
    }));
  if (!bpmPoints.length) bpmPoints.push({ t: 0, bpm: 180 });

  // Compact cursor polyline (downsampled to ~30fps for fast browser live preview, full frames not needed in browser JSON)
  const previewCursor = [];
  let lastCT = -99999;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.t - lastCT >= 20 || i === frames.length - 1) {
      previewCursor.push([Math.round(f.t), Math.round(f.x), Math.round(f.y), f.k]);
      lastCT = f.t;
    }
  }

  return {
    meta: {
      title: parsedOsu.meta.title || header.title,
      artist: parsedOsu.meta.artist || "",
      version: parsedOsu.meta.version || "",
      player: header.player,
      mods,
      stars,
      clockRate: stats.clockRate,
      cs: stats.cs,
      ar: stats.ar,
      od: stats.od,
      preempt: stats.preemptBase,
      radius: stats.radius,
      w300: stats.w300 / stats.clockRate,
      w100: stats.w100 / stats.clockRate,
      w50: stats.w50 / stats.clockRate,
      mapStart,
      mapEnd,
      fcFullPP,
      audioLeadIn: parsedOsu.meta.audioLeadIn || 0,
      hasBg: Boolean(dbRow?.bgPath),
      bgPath: dbRow?.bgPath || null,
      hasAudio: Boolean(dbRow?.audioPath),
      audioPath: dbRow?.audioPath || null,
    },
    bpmPoints,
    aimStrains,
    speedStrains,
    readingStrains,
    k1Events,
    k2Events,
    hitResults,
    hitObjects: parsedOsu.hitObjects.map((o) => ({
      t: Math.round(o.t),
      e: Math.round(o.endT),
      x: Math.round(o.x),
      y: Math.round(o.y),
      k: o.kind[0], // c / s / p
      n: o.comboNum,
      nc: o.newCombo ? 1 : 0,
      sl: o.slides || 1,
      pts: o.curvePts ? o.curvePts.map(([px, py]) => [Math.round(px), Math.round(py)]) : null,
    })),
    previewCursor,
  };
}

// ============================================================
// SKIN ASSET & COLOR LOADER (for Instant Real-Skin Canvas Preview)
// ============================================================
function parseSkinIni(skinDir) {
  const colors = [
    [255, 192, 0],
    [0, 202, 0],
    [18, 124, 255],
    [242, 24, 57],
  ];
  let hitCirclePrefix = "default";
  let hitCircleOverlap = -2;
  const iniPath = path.join(skinDir, "skin.ini");
  if (!fs.existsSync(iniPath)) return { colors, hitCirclePrefix, hitCircleOverlap };

  try {
    const txt = fs.readFileSync(iniPath, "utf8");
    const found = [];
    for (const raw of txt.split(/\r?\n/)) {
      const line = raw.split("//")[0].trim();
      const mc = line.match(/^Combo\d+\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (mc) found.push([Number(mc[1]), Number(mc[2]), Number(mc[3])]);
      const mp = line.match(/^HitCirclePrefix\s*:\s*(.+)$/i);
      if (mp) hitCirclePrefix = mp[1].trim();
      const mo = line.match(/^HitCircleOverlap\s*:\s*(-?\d+)/i);
      if (mo) hitCircleOverlap = parseInt(mo[1], 10);
    }
    if (found.length) return { colors: found, hitCirclePrefix, hitCircleOverlap };
  } catch {}
  return { colors, hitCirclePrefix, hitCircleOverlap };
}

function findSkinSprite(skinDir, fallbackDir, baseName) {
  const dirs = [skinDir, fallbackDir].filter((d) => d && fs.existsSync(d));
  for (const dir of dirs) {
    for (const suf of ["@2x.png", ".png"]) {
      const p = path.join(dir, baseName + suf);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const simCache = new Map();

function getReplaySimulation(replayPath, danserDir, osuSongsDir) {
  const st = fs.statSync(replayPath);
  const key = `${replayPath}|${st.mtimeMs}`;
  if (simCache.has(key)) return simCache.get(key);

  const parsedOsr = parseOsrFull(replayPath);
  const dbRow = lookupBeatmapInDb(danserDir, osuSongsDir, parsedOsr.header.beatmapMd5);
  let parsedOsu;
  if (dbRow && dbRow.osuPath) {
    const isHR = (parsedOsr.header.mods || []).includes("HR");
    parsedOsu = parseOsuFile(dbRow.osuPath, isHR);
    if (!dbRow.bgPath && parsedOsu.meta.bgFile) {
      const cand = path.join(dbRow.folder, parsedOsu.meta.bgFile);
      if (fs.existsSync(cand)) dbRow.bgPath = cand;
    }
    if (!dbRow.audioPath && parsedOsu.meta.audioFile) {
      const candA = path.join(dbRow.folder, parsedOsu.meta.audioFile);
      if (fs.existsSync(candA)) dbRow.audioPath = candA;
    }
  } else {
    parsedOsu = {
      meta: { title: parsedOsr.header.title, artist: "", version: "", cs: 4, ar: 9, od: 8, hp: 5, sliderMultiplier: 1.4 },
      timingPoints: [{ time: 0, beatLength: 333.33, uninherited: true }],
      hitObjects: [],
    };
  }

  const sim = simulateReplay(parsedOsr, parsedOsu, dbRow);
  if (simCache.size > 8) simCache.delete(simCache.keys().next().value);
  simCache.set(key, sim);
  return sim;
}

module.exports = {
  parseOsrFull,
  lookupBeatmapInDb,
  lookupBeatmapMetaMap,
  searchBeatmapMd5Set,
  getReplaySimulation,
  parseSkinIni,
  findSkinSprite,
};
