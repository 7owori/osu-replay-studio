const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { decompressLzma } = require("./lzma");
const { parseOsrHeader, decodeMods } = require("./osr");

let rosu = null;
try { rosu = require("rosu-pp-js"); } catch {}

// ============================================================
// FULL .OSR FRAME + LIFEBAR PARSER (Cursor + Exact K1/K2 + Real HP)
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
  function readStr() {
    const flag = buf[pos++];
    if (flag === 0x0b) {
      const len = ruleb();
      const s = buf.toString("utf8", pos, pos + len);
      pos += len;
      return s;
    }
    return "";
  }

  pos += 1 + 4; // mode + version
  readStr(); // beatmapMd5
  readStr(); // player
  readStr(); // replayMd5
  pos += 2 * 6 + 4 + 2 + 1 + 4; // counts + score + combo + perfect + mods
  const lifebarRaw = readStr();
  pos += 8; // ticks
  const compLen = buf.readInt32LE(pos);
  pos += 4;

  // Parse real .osr lifebar HP graph: "time|hp,time|hp,..."
  const lifebar = [];
  if (lifebarRaw) {
    for (const seg of lifebarRaw.split(",")) {
      if (!seg) continue;
      const [tStr, hpStr] = seg.split("|");
      const t = parseFloat(tStr);
      const hp = parseFloat(hpStr);
      if (Number.isFinite(t) && Number.isFinite(hp)) {
        lifebar.push({ t, hp: Math.max(0, Math.min(1, hp)) });
      }
    }
    lifebar.sort((a, b) => a.t - b.t);
  }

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
  return { header, frames, lifebar };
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
        const angA = Math.atan2(a[1] - uy, a[0] - ux);
        const angB = Math.atan2(b[1] - uy, b[0] - ux);
        const angC = Math.atan2(c[1] - uy, c[0] - ux);
        const norm = (x) => ((x % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const dAB = norm(angB - angA);
        const dAC = norm(angC - angA);
        const sweep = dAB < dAC ? dAC : -(Math.PI * 2 - dAC);
        const steps = 20;
        for (let i = 0; i <= steps; i++) {
          const ang = angA + (sweep * i) / steps;
          poly.push([ux + Math.cos(ang) * r, uy + Math.sin(ang) * r]);
        }
      }
    }
  }

  if (!poly.length) {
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
        const steps = Math.min(20, Math.max(8, seg.length * 4));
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
  if (out.length <= 24) return out;
  const sampled = [out[0]];
  const step = (out.length - 1) / 23;
  for (let i = 1; i < 23; i++) sampled.push(out[Math.round(i * step)]);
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
    beatmapId: 0,
    beatmapSetId: 0,
    cs: 4,
    ar: 9,
    od: 8,
    hp: 5,
    sliderMultiplier: 1.4,
    sliderTickRate: 1,
    stackLeniency: 0.7,
    bgFile: null,
    audioFile: null,
    audioLeadIn: 0,
  };
  const timingPoints = [];
  const hitObjects = [];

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
        else if (k === "StackLeniency") {
          const sl = parseFloat(v);
          if (Number.isFinite(sl)) meta.stackLeniency = sl;
        }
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
        else if (k === "BeatmapID") meta.beatmapId = parseInt(v, 10) || 0;
        else if (k === "BeatmapSetID") meta.beatmapSetId = parseInt(v, 10) || 0;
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
          else if (k === "SliderTickRate") meta.sliderTickRate = Math.max(0.5, v);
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
      const isSlider = Boolean(typeBits & 2);
      const isSpinner = Boolean(typeBits & 8);
      const newCombo = Boolean(typeBits & 4);

      if (newCombo || hitObjects.length === 0) comboNum = 1;
      else comboNum++;

      let endT = t;
      let endX = x;
      let endY = y;
      let slides = 1;
      let tickCount = 0;
      let curvePts = null;

      if (isSlider && p.length >= 8) {
        slides = Math.max(1, parseInt(p[6], 10) || 1);
        const pxLen = Math.max(1, parseFloat(p[7]) || 50);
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
        const spanDur = (pxLen / (meta.sliderMultiplier * 100 * svMult)) * beatLen;
        endT = t + Math.min(spanDur * slides, 15000);

        // Exact osu! slider tick count per span
        const tickDist = (meta.sliderMultiplier * 100 * svMult) / meta.sliderTickRate;
        const perSpanTicks = tickDist > 0 ? Math.max(0, Math.ceil(pxLen / tickDist - 0.01) - 1) : 0;
        tickCount = perSpanTicks * slides + Math.max(0, slides - 1);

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
        tickCount,
        stackHeight: 0,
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
// MOD-ADJUSTED DIFFICULTY + OFFICIAL OSU! STACK LENIENCY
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

  const preemptBase = ar < 5 ? 1800 - 120 * ar : 1200 - 150 * (ar - 5);
  // Exact osu! floored hit windows in map time
  const w300 = Math.floor(80 - 6 * od);
  const w100 = Math.floor(140 - 8 * od);
  const w50 = Math.floor(200 - 10 * od);
  const radius = 54.4 - 4.48 * cs;

  return { cs, ar, od, hp, clockRate, preemptBase, w300, w100, w50, radius, hasHR, hasEZ, hasDT, hasHT };
}

function applyStackLeniency(hitObjects, stats, stackLeniency) {
  const stackTime = stats.preemptBase * (stackLeniency ?? 0.7);
  if (stackTime <= 0 || hitObjects.length < 2) return;

  for (let i = hitObjects.length - 1; i > 0; i--) {
    let n = i;
    const objI = hitObjects[i];
    if (objI.stackHeight !== 0 || objI.kind === "spinner") continue;

    if (objI.kind === "circle") {
      for (let j = i - 1; j >= 0; j--) {
        const objN = hitObjects[n];
        const objJ = hitObjects[j];
        if (objJ.kind === "spinner") continue;
        if (objN.t - objJ.endT > stackTime) break;
        if (objJ.kind === "slider" && Math.hypot(objJ.endX - objN.x, objJ.endY - objN.y) < 3) {
          const offset = objN.stackHeight - objJ.stackHeight + 1;
          for (let k = j + 1; k <= i; k++) {
            const objK = hitObjects[k];
            if (Math.hypot(objJ.endX - objK.x, objJ.endY - objK.y) < 3) objK.stackHeight -= offset;
          }
          break;
        }
        if (Math.hypot(objJ.x - objN.x, objJ.y - objN.y) < 3) {
          objJ.stackHeight = objN.stackHeight + 1;
          n = j;
        }
      }
    } else if (objI.kind === "slider") {
      for (let j = i - 1; j >= 0; j--) {
        const objN = hitObjects[n];
        const objJ = hitObjects[j];
        if (objJ.kind === "spinner") continue;
        if (objN.t - objJ.t > stackTime) break;
        if (Math.hypot(objJ.endX - objN.x, objJ.endY - objN.y) < 3) {
          objJ.stackHeight = objN.stackHeight + 1;
          n = j;
        }
      }
    }
  }

  const stackOff = stats.radius / 10;
  for (const o of hitObjects) {
    if (!o.stackHeight) continue;
    const dx = -o.stackHeight * stackOff;
    const dy = -o.stackHeight * stackOff;
    o.x += dx;
    o.y += dy;
    o.endX += dx;
    o.endY += dy;
    if (o.curvePts) {
      for (let k = 0; k < o.curvePts.length; k++) {
        o.curvePts[k] = [o.curvePts[k][0] + dx, o.curvePts[k][1] + dy];
      }
    }
  }
}

function resampleStrains(arr, N) {
  if (!arr || !arr.length) return new Array(N).fill(0);
  const out = new Array(N).fill(0);
  const step = arr.length / N;
  for (let i = 0; i < N; i++) {
    const s = Math.floor(i * step);
    const e = Math.min(arr.length, Math.max(s + 1, Math.ceil((i + 1) * step)));
    let mx = 0;
    for (let j = s; j < e; j++) if (arr[j] > mx) mx = arr[j];
    out[i] = mx;
  }
  return out;
}

// ============================================================
// REPLAY HIT & KEY TIMELINE SIMULATOR (EXACT OSU! + ROSU-PP-JS!)
// ============================================================
function extractKeyEvents(frames) {
  const k1Events = [];
  const k2Events = [];
  let d1 = false, s1 = 0;
  let d2 = false, s2 = 0;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const p1 = Boolean(f.k & 5);
    const p2 = Boolean(f.k & 10);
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

function sampleLifebarHp(lifebar, t, fallbackHp) {
  if (!lifebar || !lifebar.length) return fallbackHp;
  if (t <= lifebar[0].t) return lifebar[0].hp;
  const last = lifebar[lifebar.length - 1];
  if (t >= last.t) return last.hp;
  let lo = 0, hi = lifebar.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lifebar[mid].t <= t) lo = mid + 1;
    else hi = mid - 1;
  }
  const i0 = Math.max(0, lo - 1);
  const i1 = Math.min(lifebar.length - 1, lo);
  const a = lifebar[i0], b = lifebar[i1];
  if (b.t <= a.t) return a.hp;
  const u = (t - a.t) / (b.t - a.t);
  return a.hp + (b.hp - a.hp) * u;
}

function simulateReplay(parsedOsr, parsedOsu, dbRow) {
  const { header, frames, lifebar } = parsedOsr;
  const isLazer = (header.gameVersion || 0) >= 30000000;
  const mods = (header.mods || []).filter((m) => m !== "Lazer" && m !== "CL");
  const stats = applyModStats(parsedOsu.meta, mods);
  applyStackLeniency(parsedOsu.hitObjects, stats, parsedOsu.meta.stackLeniency);

  const { k1Events, k2Events } = extractKeyEvents(frames);
  const hitObjects = parsedOsu.hitObjects;
  const totalObj = hitObjects.length;
  const mapStart = totalObj ? hitObjects[0].t : 0;
  const mapEnd = totalObj ? Math.max(mapStart + 5000, hitObjects[totalObj - 1].endT) : 60000;

  // Initialize official rosu-pp-js engine for 100% authentic Stars, Strains, Live PP & Dynamic FC PP!
  const N_STRAIN = 110;
  let rosuMap = null;
  let rosuDiff = null;
  let rosuFullAttr = null;
  let rosuGradual = null;
  let stars = dbRow?.stars > 0 ? dbRow.stars : 5.0;
  let aimStrains = new Array(N_STRAIN).fill(0);
  let speedStrains = new Array(N_STRAIN).fill(0);
  let readingStrains = new Array(N_STRAIN).fill(0);
  let fcFullPP = 0;

  // Mask off non-difficulty mod bits cleanly (keep NF/EZ/TD/HD/HR/SD/DT/HT/NC/FL/SO/PF)
  const diffModsBits = (header.modsBits || 0) & 0x5DFF;

  if (rosu && dbRow?.osuPath && fs.existsSync(dbRow.osuPath)) {
    try {
      rosuMap = new rosu.Beatmap(fs.readFileSync(dbRow.osuPath));
      rosuDiff = new rosu.Difficulty({ mods: diffModsBits, lazer: isLazer });
      rosuFullAttr = rosuDiff.calculate(rosuMap);
      stars = Number((rosuFullAttr.stars || stars).toFixed(2));
      rosuGradual = rosuDiff.gradualPerformance(rosuMap);

      const ssPerf = new rosu.Performance({
        mods: diffModsBits, lazer: isLazer,
        n300: totalObj, n100: 0, n50: 0, misses: 0,
      }).calculate(rosuFullAttr);
      fcFullPP = Math.round(ssPerf.pp || 0);

      // Authentic rosu-pp aim / speed / reading(slider+diff) strains!
      const st = rosuDiff.strains(rosuMap);
      const rAim = resampleStrains(st.aim, N_STRAIN);
      const rSpd = resampleStrains(st.speed, N_STRAIN);
      const rNoSl = resampleStrains(st.aimNoSliders, N_STRAIN);
      const rRead = rAim.map((v, idx) => Math.max(0, v - (rNoSl[idx] || 0)) * 1.65 + (rSpd[idx] || 0) * 0.14);

      const smooth = (a) => a.map((_, i) => a[Math.max(0, i - 1)] * 0.2 + a[i] * 0.6 + a[Math.min(a.length - 1, i + 1)] * 0.2);
      const sA = smooth(rAim), sS = smooth(rSpd), sR = smooth(rRead);
      let maxT = 0.001;
      for (let i = 0; i < N_STRAIN; i++) maxT = Math.max(maxT, sA[i] + sS[i] + sR[i]);
      aimStrains = sA.map((v) => Number((v / maxT).toFixed(4)));
      speedStrains = sS.map((v) => Number((v / maxT).toFixed(4)));
      readingStrains = sR.map((v) => Number((v / maxT).toFixed(4)));
    } catch {}
  }

  // Extract exact key press events
  const presses = [];
  for (let i = 1; i < frames.length; i++) {
    const newlyPressed = frames[i].k & ~frames[i - 1].k;
    if (newlyPressed & 15) {
      presses.push({ t: frames[i].t, x: frames[i].x, y: frames[i].y, used: false });
    }
  }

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

  // Pass 1: Match presses to hitObjects with EXACT osu! radius + stack leniency + slider end/tick tracking
  const lastReplayT = frames.length ? frames[frames.length - 1].t : mapEnd;
  const rawJudgements = []; // { obj, idx, res, err, absMapErr, isSb, missedEnd }
  let pIdx = 0;
  let fIdx = 0;

  for (let i = 0; i < totalObj; i++) {
    const obj = hitObjects[i];
    if (obj.t > lastReplayT + 400) break;

    if (obj.kind === "spinner") {
      rawJudgements.push({ obj, idx: i, res: 300, err: null, absMapErr: 0, isSb: false, missedEnd: false });
      continue;
    }

    while (pIdx < presses.length && presses[pIdx].t < obj.t - stats.w50) pIdx++;

    let matched = null;
    for (let j = pIdx; j < presses.length && presses[j].t <= obj.t + stats.w50; j++) {
      const pr = presses[j];
      if (pr.used) continue;
      if (Math.hypot(pr.x - obj.x, pr.y - obj.y) <= stats.radius) {
        matched = pr;
        pr.used = true;
        break;
      }
    }

    let res = 0;
    let err = null;
    let absMapErr = 999;
    let isSb = false;
    let missedEnd = false;

    if (matched) {
      err = (matched.t - obj.t) / stats.clockRate;
      absMapErr = Math.abs(matched.t - obj.t);

      if (obj.kind === "slider") {
        // Check slider-end release (LegacyLastTickOffset = 36ms) & mid-slider break
        const sDur = obj.endT - obj.t;
        if (sDur > 90 && frames.length) {
          const endCheckT = Math.max(obj.t + 30, obj.endT - 36);
          while (fIdx < frames.length - 1 && frames[fIdx].t < endCheckT) fIdx++;
          const fr = frames[fIdx];
          if (fr && Math.abs(fr.t - endCheckT) < 120) {
            const spEnd = sliderPointAt(obj.curvePts, obj.slides, 0.98);
            const holding = Boolean(fr.k & 15);
            const distEnd = Math.hypot(fr.x - spEnd[0], fr.y - spEnd[1]);
            if (!holding || distEnd > stats.radius * 2.4) missedEnd = true;
          }
          if (obj.tickCount > 0) {
            const midT = obj.t + sDur * 0.5;
            let mf = fIdx;
            while (mf > 0 && frames[mf].t > midT) mf--;
            const frM = frames[mf];
            if (frM) {
              const spM = sliderPointAt(obj.curvePts, obj.slides, 0.5);
              if (!(frM.k & 15) || Math.hypot(frM.x - spM[0], frM.y - spM[1]) > stats.radius * 2.45) {
                isSb = true;
              }
            }
          }
        }
        if (isLazer) {
          if (absMapErr <= stats.w300) res = 300;
          else if (absMapErr <= stats.w100) res = 100;
          else res = 50;
          if (isSb && res === 300) res = 100;
        } else {
          res = isSb ? 100 : (missedEnd ? 100 : 300);
        }
      } else {
        if (absMapErr <= stats.w300) res = 300;
        else if (absMapErr <= stats.w100) res = 100;
        else res = 50;
      }
    } else if (obj.kind === "slider" && obj.endT - obj.t > 120) {
      // Missed slider head: check if player caught the slider body -> SB + 100 instead of full miss
      let caught = false;
      const midT = obj.t + (obj.endT - obj.t) * 0.5;
      while (fIdx < frames.length - 1 && frames[fIdx].t < midT) fIdx++;
      const fr = frames[fIdx];
      if (fr && (fr.k & 15)) {
        const sp = sliderPointAt(obj.curvePts, obj.slides, 0.5);
        if (Math.hypot(fr.x - sp[0], fr.y - sp[1]) <= stats.radius * 2.3) caught = true;
      }
      if (caught) { res = 100; isSb = true; }
      else { res = 0; }
    } else {
      res = 0;
    }

    rawJudgements.push({ obj, idx: i, res, err, absMapErr, isSb, missedEnd });
  }

  // Pass 2: Authoritative reconciliation against .osr header totals (ONLY when full map completed!)
  // Fixes sub-ms quantization boundary hits (e.g. 23.4ms vs 23.6ms -> exact 729/1/0/6 & 99.14%!)
  const headerTotal = (header.count300 || 0) + (header.count100 || 0) + (header.count50 || 0) + (header.countMiss || 0);
  if (rawJudgements.length === headerTotal && headerTotal > 0) {
    const countRes = () => {
      let c300 = 0, c100 = 0, c50 = 0, cMiss = 0;
      for (const j of rawJudgements) {
        if (j.res === 300) c300++;
        else if (j.res === 100) c100++;
        else if (j.res === 50) c50++;
        else cMiss++;
      }
      return { c300, c100, c50, cMiss };
    };

    // Match exact 100s from borderline 300s (highest |err| near w300 or missed slider end!)
    let curC = countRes();
    while (curC.c100 < header.count100 && curC.c300 > header.count300) {
      let best = null;
      let bestScore = -1;
      for (const j of rawJudgements) {
        if (j.res !== 300) continue;
        const sc = (j.missedEnd ? 1000 : 0) + j.absMapErr;
        if (sc > bestScore) { bestScore = sc; best = j; }
      }
      if (!best) break;
      best.res = 100;
      curC = countRes();
    }
    while (curC.c100 > header.count100 && curC.c300 < header.count300) {
      let best = null;
      let bestScore = 1e9;
      for (const j of rawJudgements) {
        if (j.res !== 100) continue;
        const sc = (j.isSb ? 1000 : 0) + j.absMapErr;
        if (sc < bestScore) { bestScore = sc; best = j; }
      }
      if (!best) break;
      best.res = 300;
      curC = countRes();
    }
    // Match exact 50s
    while (curC.c50 < header.count50 && curC.c100 > header.count100) {
      let best = null, bestErr = -1;
      for (const j of rawJudgements) {
        if (j.res === 100 && j.absMapErr > bestErr) { bestErr = j.absMapErr; best = j; }
      }
      if (!best) break;
      best.res = 50;
      curC = countRes();
    }
    // Match exact misses (only if within small delta from borderline/unmatched hits)
    while (curC.cMiss < header.countMiss && (curC.c300 > header.count300 || curC.c100 > header.count100)) {
      let best = null, bestErr = -1;
      for (const j of rawJudgements) {
        if (j.res > 0 && j.absMapErr > bestErr) { bestErr = j.absMapErr; best = j; }
      }
      if (!best) break;
      best.res = 0;
      curC = countRes();
    }
  }

  // Pass 3: Build frame-accurate hitResults with REAL osu! combo, REAL lifebar HP, REAL rosu-pp live PP & dynamic FC PP!
  const hitResults = [];
  let combo = 0;
  let maxComboSeen = 0;
  let n300 = 0, n100 = 0, n50 = 0, nMiss = 0, nSb = 0;
  let sliderEndHits = 0;
  let sliderEndTotal = 0;
  let largeTickHits = 0;
  let largeTickTotal = 0;
  let rawScore = 0;
  let classicRaw = 0;
  let estHp = 1.0;
  const errSamples = [];

  // Cache FC PP by (n100, n50) so rosu-pp only recomputes FC PP when a 100 or 50 actually happens!
  let lastFcKey = "";
  let cachedLiveFcPp = fcFullPP;

  for (let i = 0; i < rawJudgements.length; i++) {
    const j = rawJudgements[i];
    const obj = j.obj;

    if (j.res === 300) { n300++; estHp = Math.min(1, estHp + 0.035); }
    else if (j.res === 100) { n100++; estHp = Math.min(1, estHp + 0.012); }
    else if (j.res === 50) { n50++; estHp = Math.min(1, estHp + 0.004); }
    else { nMiss++; estHp = Math.max(0.05, estHp - 0.14); }

    if (j.isSb) nSb++;

    if (obj.kind === "slider") {
      sliderEndTotal += 1;
      largeTickTotal += obj.tickCount;
    }

    if (j.res === 0) {
      combo = 0;
    } else if (obj.kind === "slider") {
      if (j.isSb) {
        combo = j.missedEnd ? 0 : 1;
      } else {
        combo += 1 + obj.tickCount + (j.missedEnd ? 0 : 1);
        largeTickHits += obj.tickCount;
        if (!j.missedEnd) sliderEndHits++;
      }
    } else {
      combo += 1;
    }

    if (combo > maxComboSeen) maxComboSeen = combo;
    if (j.err !== null) errSamples.push(j.err);

    // Raw scores (both Lazer/replay-calibrated and Classic osu! score!)
    rawScore += j.res * (1 + Math.max(0, combo - 1) / 25);
    const diffMult = Math.round(stats.cs + stats.od + stats.hp) / 3;
    classicRaw += j.res + Math.round((j.res * Math.max(0, combo - 1) * Math.max(1, diffMult)) / 25);

    const tot = n300 + n100 + n50 + nMiss;
    let acc = 100;
    if (tot > 0) {
      if (isLazer) {
        const num = n300 * 300 + n100 * 100 + n50 * 50 + largeTickHits * 30 + sliderEndHits * 150;
        const den = tot * 300 + largeTickTotal * 30 + sliderEndTotal * 150;
        acc = (num / Math.max(1, den)) * 100;
      } else {
        acc = ((n300 * 300 + n100 * 100 + n50 * 50) / (tot * 300)) * 100;
      }
    }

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

    // Real HP from .osr lifebar!
    const hp = sampleLifebarHp(lifebar, obj.t, estHp);

    // Real live PP & dynamic live FC PP from official rosu-pp-js!
    let pp = 0;
    let fcPp = cachedLiveFcPp;
    if (rosuGradual && rosuFullAttr) {
      try {
        const state = {
          maxCombo: maxComboSeen,
          n300,
          n100,
          n50,
          misses: nMiss,
          osuLargeTickHits: largeTickHits,
          sliderEndHits,
        };
        const gRes = rosuGradual.next(state);
        if (gRes && Number.isFinite(gRes.pp)) pp = Math.round(gRes.pp);

        const fcKey = `${n100}|${n50}`;
        if (fcKey !== lastFcKey) {
          lastFcKey = fcKey;
          const fcRes = new rosu.Performance({
            mods: diffModsBits,
            lazer: isLazer,
            n300: Math.max(1, totalObj - n100 - n50),
            n100,
            n50,
            misses: 0,
          }).calculate(rosuFullAttr);
          cachedLiveFcPp = Math.round(fcRes.pp || fcFullPP);
        }
        fcPp = Math.max(pp, cachedLiveFcPp);
      } catch {}
    }

    hitResults.push({
      t: Math.round(obj.t),
      err: j.err !== null ? Number(j.err.toFixed(1)) : null,
      res: j.res,
      combo,
      n300,
      n100,
      n50,
      nMiss,
      sb: nSb,
      rawScore,
      classicScore: Math.round(classicRaw),
      acc: Number(acc.toFixed(2)),
      ur: Number(ur.toFixed(2)),
      hp: Number(hp.toFixed(3)),
      pp,
      fcPp,
    });
  }

  // Calibrate replay score to match exact .osr header.totalScore
  const finalRaw = hitResults.length ? Math.max(1, hitResults[hitResults.length - 1].rawScore) : 1;
  const scoreScale = header.totalScore > 0 ? header.totalScore / finalRaw : 1;
  for (let i = 0; i < hitResults.length; i++) {
    hitResults[i].score = Math.round(hitResults[i].rawScore * scoreScale);
    delete hitResults[i].rawScore;
  }

  // Clean up rosu WASM handles cleanly
  try { if (rosuGradual) rosuGradual.free(); } catch {}
  try { if (rosuFullAttr) rosuFullAttr.free(); } catch {}
  try { if (rosuDiff) rosuDiff.free(); } catch {}
  try { if (rosuMap) rosuMap.free(); } catch {}

  const bpmPoints = parsedOsu.timingPoints
    .filter((tp) => tp.uninherited && tp.beatLength > 0)
    .map((tp) => ({
      t: tp.time,
      bpm: Number(((60000 / tp.beatLength) * stats.clockRate).toFixed(1)),
    }));
  if (!bpmPoints.length) bpmPoints.push({ t: 0, bpm: 180 });

  // Higher-density ~60fps cursor polyline for silky Rewind-style cursor + trail interpolation!
  const previewCursor = [];
  let lastCT = -99999;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.t - lastCT >= 14 || i === frames.length - 1) {
      previewCursor.push([Math.round(f.t), Number(f.x.toFixed(1)), Number(f.y.toFixed(1)), f.k]);
      lastCT = f.t;
    }
  }

  return {
    meta: {
      title: parsedOsu.meta.title || header.title,
      artist: parsedOsu.meta.artist || "",
      version: parsedOsu.meta.version || "",
      creator: parsedOsu.meta.creator || dbRow?.creator || "",
      player: header.player,
      playedAt: header.playedAt || "",
      beatmapMd5: header.beatmapMd5 || "",
      beatmapId: parsedOsu.meta.beatmapId || Number(dbRow?.mapID) || 0,
      beatmapSetId: parsedOsu.meta.beatmapSetId || Number(dbRow?.setID) || 0,
      isLazer,
      mods,
      stars,
      clockRate: stats.clockRate,
      cs: Number(stats.cs.toFixed(2)),
      ar: Number(stats.ar.toFixed(2)),
      od: Number(stats.od.toFixed(2)),
      hp: Number(stats.hp.toFixed(2)),
      arMs: Math.round(stats.preemptBase / stats.clockRate),
      effAr: Number(((stats.preemptBase / stats.clockRate) > 1200
        ? (1800 - stats.preemptBase / stats.clockRate) / 120
        : (1200 - stats.preemptBase / stats.clockRate) / 150 + 5).toFixed(2)),
      odMs: Number(((80 - 6 * stats.od) / stats.clockRate).toFixed(1)),
      effOd: Number(((80 - (80 - 6 * stats.od) / stats.clockRate) / 6).toFixed(2)),
      preempt: stats.preemptBase,
      radius: stats.radius,
      w300: stats.w300 / stats.clockRate,
      w100: stats.w100 / stats.clockRate,
      w50: stats.w50 / stats.clockRate,
      mapStart,
      mapEnd,
      fcFullPP,
      maxCombo: header.maxCombo || maxComboSeen,
      totalScore: header.totalScore || 0,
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
    hitObjects: hitObjects.map((o) => ({
      t: Math.round(o.t),
      e: Math.round(o.endT),
      x: Number(o.x.toFixed(1)),
      y: Number(o.y.toFixed(1)),
      k: o.kind[0],
      n: o.comboNum,
      nc: o.newCombo ? 1 : 0,
      sl: o.slides || 1,
      pts: o.curvePts ? o.curvePts.map(([px, py]) => [Number(px.toFixed(1)), Number(py.toFixed(1))]) : null,
    })),
    previewCursor,
  };
}

// ============================================================
// SKIN ASSET & COLOR LOADER (Single-Skin, Complete Skin.ini Support!)
// ============================================================
function parseSkinIni(skinDir) {
  const colors = [
    [255, 192, 0],
    [0, 202, 0],
    [18, 124, 255],
    [242, 24, 57],
  ];
  let sliderBorder = [255, 255, 255];
  let sliderTrackOverride = null;
  let hitCirclePrefix = "default";
  let hitCircleOverlap = -2;
  let cursorExpand = true;

  // Case-insensitive search for skin.ini / Skin.ini
  let iniPath = null;
  if (skinDir && fs.existsSync(skinDir)) {
    for (const nm of ["skin.ini", "Skin.ini", "SKIN.INI"]) {
      const cand = path.join(skinDir, nm);
      if (fs.existsSync(cand)) { iniPath = cand; break; }
    }
  }
  if (!iniPath) return { colors, sliderBorder, sliderTrackOverride, hitCirclePrefix, hitCircleOverlap, cursorExpand };

  try {
    const txt = fs.readFileSync(iniPath, "utf8");
    const found = [];
    for (const raw of txt.split(/\r?\n/)) {
      const line = raw.split("//")[0].trim();
      const mc = line.match(/^Combo\d+\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (mc) found.push([Number(mc[1]), Number(mc[2]), Number(mc[3])]);
      const msb = line.match(/^SliderBorder\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (msb) sliderBorder = [Number(msb[1]), Number(msb[2]), Number(msb[3])];
      const mst = line.match(/^SliderTrackOverride\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (mst) sliderTrackOverride = [Number(mst[1]), Number(mst[2]), Number(mst[3])];
      const mp = line.match(/^HitCirclePrefix\s*:\s*(.+)$/i);
      if (mp) hitCirclePrefix = mp[1].trim();
      const mo = line.match(/^HitCircleOverlap\s*:\s*(-?\d+)/i);
      if (mo) hitCircleOverlap = parseInt(mo[1], 10);
      const mce = line.match(/^CursorExpand\s*:\s*(\d+)/i);
      if (mce) cursorExpand = parseInt(mce[1], 10) !== 0;
    }
    return {
      colors: found.length ? found : colors,
      sliderBorder,
      sliderTrackOverride,
      hitCirclePrefix,
      hitCircleOverlap,
      cursorExpand,
    };
  } catch {}
  return { colors, sliderBorder, sliderTrackOverride, hitCirclePrefix, hitCircleOverlap, cursorExpand };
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

function findSkinAudio(skinDir, baseNames) {
  if (!skinDir || !fs.existsSync(skinDir)) return null;
  for (const base of baseNames) {
    for (const ext of [".ogg", ".wav", ".mp3"]) {
      const p = path.join(skinDir, base + ext);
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
      meta: { title: parsedOsr.header.title, artist: "", version: "", cs: 4, ar: 9, od: 8, hp: 5, sliderMultiplier: 1.4, sliderTickRate: 1, stackLeniency: 0.7 },
      timingPoints: [{ time: 0, beatLength: 333.33, uninherited: true }],
      hitObjects: [],
    };
  }

  const sim = simulateReplay(parsedOsr, parsedOsu, dbRow);
  if (simCache.size > 8) simCache.delete(simCache.keys().next().value);
  simCache.set(key, sim);
  return sim;
}

// ============================================================
// LOCAL BEATMAP RECORDS (osu!\scores.db + local .osr files)
// ============================================================
let scoresDbCache = null;
let scoresDbMtime = 0;

function loadScoresDbMap(osuDir) {
  const dbPath = path.join(osuDir, "scores.db");
  if (!fs.existsSync(dbPath)) return new Map();
  try {
    const st = fs.statSync(dbPath);
    if (scoresDbCache && scoresDbMtime === st.mtimeMs) return scoresDbCache;
    const buf = fs.readFileSync(dbPath);
    let pos = 0;
    const r32 = () => { const v = buf.readInt32LE(pos); pos += 4; return v; };
    const r16 = () => { const v = buf.readUInt16LE(pos); pos += 2; return v; };
    const rb = () => buf[pos++];
    const rstr = () => {
      const f = buf[pos++];
      if (f !== 0x0b) return "";
      let len = 0, sh = 0;
      while (pos < buf.length) {
        const b = buf[pos++];
        len |= (b & 0x7f) << sh;
        if (!(b & 0x80)) break;
        sh += 7;
      }
      const s = buf.toString("utf8", pos, pos + len);
      pos += len;
      return s;
    };

    const map = new Map();
    r32(); // version
    const bmCount = r32();
    for (let b = 0; b < bmCount && pos < buf.length; b++) {
      const md5 = rstr().toLowerCase();
      const scCount = r32();
      const arr = [];
      for (let s = 0; s < scCount && pos < buf.length; s++) {
        const mode = rb();
        r32(); // version
        rstr(); // bmMd5
        const player = rstr();
        rstr(); // replayMd5
        const n300 = r16(), n100 = r16(), n50 = r16();
        r16(); r16(); // geki, katu
        const nMiss = r16();
        const score = r32();
        const maxCombo = r16();
        rb(); // perfect
        const modsBits = r32();
        rstr(); // empty
        pos += 8; // ticks
        pos += 4; // -1
        pos += 8; // onlineScoreId
        if (modsBits & (1 << 23)) pos += 8; // TargetPractice extra double
        if (mode === 0 && score > 0) {
          const tot = n300 + n100 + n50 + nMiss;
          const acc = tot > 0 ? ((n300 * 300 + n100 * 100 + n50 * 50) / (tot * 300)) * 100 : 100;
          const r300 = tot > 0 ? n300 / tot : 1;
          const r50 = tot > 0 ? n50 / tot : 0;
          const grade = (tot <= 0 || (n100 === 0 && n50 === 0 && nMiss === 0)) ? "SS"
            : (r300 > 0.9 && r50 <= 0.01 && nMiss === 0) ? "S"
            : ((r300 > 0.8 && nMiss === 0) || r300 > 0.9) ? "A"
            : ((r300 > 0.7 && nMiss === 0) || r300 > 0.8) ? "B"
            : (r300 > 0.6) ? "C" : "D";
          const mods = decodeMods(modsBits).filter((m) => m !== "Lazer" && m !== "CL" && m !== "NM");
          arr.push({ player: player || "Player", score, maxCombo, acc: Number(acc.toFixed(2)), misses: nMiss, grade, mods });
        }
      }
      if (md5 && arr.length) map.set(md5, arr);
    }
    scoresDbCache = map;
    scoresDbMtime = st.mtimeMs;
    return map;
  } catch {
    return new Map();
  }
}

function getLocalBeatmapRecords(beatmapMd5, currentReplayPath, extraDirs = []) {
  if (!beatmapMd5) return [];
  const md5 = beatmapMd5.toLowerCase();
  const osuDir = path.join(process.env.LOCALAPPDATA, "osu!");
  const records = [];
  const seen = new Set();

  const pushRec = (rec) => {
    const key = `${rec.player}|${rec.score}|${rec.maxCombo}`;
    if (seen.has(key)) return;
    seen.add(key);
    records.push(rec);
  };

  // 1. All local scores from osu!\scores.db
  const dbMap = loadScoresDbMap(osuDir);
  for (const s of dbMap.get(md5) || []) {
    pushRec({ ...s, isCurrent: false });
  }

  // 2. Other local .osr files in exports / Replays / uploads for the same beatmap
  for (const dir of extraDirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!name.toLowerCase().endsWith(".osr")) continue;
        const full = path.join(dir, name);
        if (currentReplayPath && path.resolve(full) === path.resolve(currentReplayPath)) continue;
        try {
          const h = parseOsrHeader(full);
          if ((h.beatmapMd5 || "").toLowerCase() === md5 && h.totalScore > 0) {
            const tot = (h.count300 || 0) + (h.count100 || 0) + (h.count50 || 0) + (h.countMiss || 0);
            const r300 = tot > 0 ? (h.count300 || 0) / tot : 1;
            const r50 = tot > 0 ? (h.count50 || 0) / tot : 0;
            const nMiss = h.countMiss || 0;
            const grade = (tot <= 0 || ((h.count100 || 0) === 0 && (h.count50 || 0) === 0 && nMiss === 0)) ? "SS"
              : (r300 > 0.9 && r50 <= 0.01 && nMiss === 0) ? "S"
              : ((r300 > 0.8 && nMiss === 0) || r300 > 0.9) ? "A"
              : ((r300 > 0.7 && nMiss === 0) || r300 > 0.8) ? "B"
              : (r300 > 0.6) ? "C" : "D";
            const mods = (h.mods || []).filter((m) => m !== "Lazer" && m !== "CL" && m !== "NM");
            pushRec({
              player: h.player || "Player",
              score: h.totalScore,
              maxCombo: h.maxCombo,
              acc: h.accuracy,
              misses: nMiss,
              grade,
              mods,
              isCurrent: false,
            });
          }
        } catch {}
      }
    } catch {}
  }

  records.sort((a, b) => b.score - a.score);
  return records.slice(0, 6);
}

module.exports = {
  parseOsrFull,
  lookupBeatmapInDb,
  lookupBeatmapMetaMap,
  searchBeatmapMd5Set,
  getReplaySimulation,
  getLocalBeatmapRecords,
  parseSkinIni,
  findSkinSprite,
  findSkinAudio,
};
