const $ = (id) => document.getElementById(id);

let allReplays = [];
let replaySource = "all";
let replaySearchTimer = null;
let allSkins = [];
let defaultFallbackSkin = "default";
let selectedReplay = null;
let lastOutputPath = null;
let isRendering = false;
let hudStyle = "cpol";

// Live Instant 60 FPS Preview State
let simData = null;
let bgImage = null;
let skinInfo = { colors: [[255, 192, 0], [0, 202, 0], [18, 124, 255], [242, 24, 57]], sprites: {} };
let skinImages = {};
let pvPlaying = false;
let pvCurMapMs = 30000;
let pvLastRaf = 0;
let pvRafId = null;

// ============================================================
// THEME (Monochrome Dark / Light + Circular ViewTransition)
// ============================================================
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isLight = theme === "light";
  $("icoMoon").hidden = isLight;
  $("icoSun").hidden = !isLight;
  try { localStorage.setItem("ors.theme", theme); } catch {}
}

function initTheme() {
  let saved = "dark";
  try { saved = localStorage.getItem("ors.theme") || "dark"; } catch {}
  applyTheme(saved === "light" ? "light" : "dark");

  $("btnTheme").addEventListener("click", (e) => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    if (!document.startViewTransition) { applyTheme(next); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const maxR = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const tr = document.startViewTransition(() => applyTheme(next));
    tr.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxR}px at ${x}px ${y}px)`] },
        { duration: 380, easing: "cubic-bezier(.22, 1, .36, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    }).catch(() => {});
  });
}

// ============================================================
// COLLAPSIBLE SIDEBAR & LOGO BOUNCE & TOAST
// ============================================================
function setSidebarCollapsed(collapsed) {
  $("replaySidebar").classList.toggle("collapsed", collapsed);
  $("btnToggleSidebar").setAttribute("aria-pressed", String(!collapsed));
  try { localStorage.setItem("ors.sidebarCollapsed", collapsed ? "1" : "0"); } catch {}
}

function initSidebar() {
  let collapsed = false;
  try { collapsed = localStorage.getItem("ors.sidebarCollapsed") === "1"; } catch {}
  setSidebarCollapsed(collapsed);
  $("btnToggleSidebar").addEventListener("click", () => {
    setSidebarCollapsed(!$("replaySidebar").classList.contains("collapsed"));
  });
  $("btnCollapseSidebar").addEventListener("click", () => setSidebarCollapsed(true));
}

function bounceLogo() {
  const el = $("brandLogo");
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}
$("brandLogo").addEventListener("click", bounceLogo);

function showToast(msg, ms = 3200) {
  const t = $("toast");
  $("toastText").textContent = msg;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, ms);
}

function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function fmtClock(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtScore(n) {
  return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function cleanMods(mods) {
  return (mods || []).filter((m) => m !== "Lazer" && m !== "CL");
}

function modBadgesHtml(mods) {
  const list = cleanMods(mods);
  if (!list.length) return `<span class="mod-pill">NM</span>`;
  return list.map((m) => `<span class="mod-pill">${escapeHtml(m)}</span>`).join("");
}

// ============================================================
// PIXEL-EXACT HOVER ZONES (Strict 16:9 aligned for BOTH cpol & classic HUD!)
// ============================================================
const ZONES_CPOL = {
  full:       { left: "0.5%", top: "1%",   width: "99%",  height: "98%",  label: "Весь экран" },
  playfield:  { left: "16%",  top: "7%",   width: "68%",  height: "86%",  label: "Игровое поле" },
  topBar:     { left: "27%",  top: "0.8%", width: "46%",  height: "6.2%", label: "Верхняя панель (★ / BPM / счёт)" },
  strain:     { left: "0.8%", top: "9.4%", width: "16.5%",height: "15%",  label: "График (aim / speed / reading)" },
  mods:       { left: "92%",  top: "13%",  width: "7%",   height: "11%",  label: "Иконки модов (без Lazer)" },
  keys:       { left: "80%",  top: "43%",  width: "19%",  height: "13%",  label: "Клавиши K1/K2 + BPM" },
  combo:      { left: "31.5%",top: "92%",  width: "8%",   height: "6.5%", label: "Комбо" },
  ur:         { left: "46%",  top: "91%",  width: "4.5%", height: "4.5%", label: "Unstable Rate (UR)" },
  hitCounter: { left: "50.5%",top: "91%",  width: "6.5%", height: "4.5%", label: "Счётчик Ok / Meh / Miss" },
  hitError:   { left: "41%",  top: "95.5%",width: "18%",  height: "3.5%", label: "Шкала точности (прозрачная)" },
  pp:         { left: "60%",  top: "92%",  width: "12.5%",height: "6.5%", label: "PP / FC PP" },
  aimError:   { left: "86%",  top: "74%",  width: "13%",  height: "22%",  label: "Aim Error Meter" },
  scoreboard: { left: "0.8%", top: "26%",  width: "16.5%",height: "42%",  label: "Таблица очков" },
};

const ZONES_CLASSIC = {
  full:       { left: "0.5%", top: "1%",   width: "99%",  height: "98%",  label: "Весь экран" },
  playfield:  { left: "16%",  top: "4%",   width: "68%",  height: "92%",  label: "Игровое поле" },
  topBar:     { left: "75%",  top: "0.5%", width: "24%",  height: "14%",  label: "Счёт, точность, HP" },
  strain:     { left: "0.5%", top: "30%",  width: "14%",  height: "13%",  label: "График сложности" },
  mods:       { left: "84%",  top: "14%",  width: "15%",  height: "13%",  label: "Иконки модов" },
  keys:       { left: "86%",  top: "38%",  width: "13.5%",height: "28%",  label: "Клавиши K1/K2 + BPM" },
  combo:      { left: "0.5%", top: "84%",  width: "15%",  height: "15%",  label: "Комбо" },
  ur:         { left: "44%",  top: "89%",  width: "12%",  height: "5%",   label: "Unstable Rate (UR)" },
  hitCounter: { left: "0.5%", top: "23%",  width: "17%",  height: "7%",   label: "100 / 50 / Miss" },
  hitError:   { left: "38%",  top: "94%",  width: "24%",  height: "5.5%", label: "Шкала точности" },
  pp:         { left: "0.5%", top: "16%",  width: "21%",  height: "8%",   label: "PP / FC PP" },
  aimError:   { left: "86%",  top: "74%",  width: "13%",  height: "22%",  label: "Aim Error Meter" },
  scoreboard: { left: "0.5%", top: "42%",  width: "16%",  height: "28%",  label: "Таблица очков" },
};

// ============================================================
// INSTANT 60 FPS REAL-SKIN + REAL-MAP + EXACT CPOL HUD PREVIEW
// ============================================================
function loadImg(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function loadSkinSprites() {
  const skin = $("optSkin").value || "default";
  const fb = $("optFallbackSkin").value || "";
  try {
    const info = await fetch(`/api/skin-info?skin=${encodeURIComponent(skin)}&fallback=${encodeURIComponent(fb)}`).then((r) => r.json());
    skinInfo = info;
    const loaded = {};
    await Promise.all(
      Object.entries(info.sprites || {}).map(async ([k, url]) => {
        loaded[k] = await loadImg(url);
      })
    );
    skinImages = loaded;
    drawPreviewFrame();
  } catch {}
}

async function loadReplayPreviewData(replay) {
  if (!replay) return;
  stopPreviewPlayback();
  $("pvEngineImg").hidden = true;
  $("pvDot").classList.add("busy");
  $("pvPlaceholder").hidden = false;
  $("pvPlaceholderText").textContent = "Загрузка реплея…";

  try {
    const data = await fetch(`/api/replay-data?path=${encodeURIComponent(replay.filePath)}`).then((r) => r.json());
    simData = data;

    // Load beatmap background in parallel
    bgImage = data.meta?.hasBg
      ? await loadImg(`/api/replay-bg?path=${encodeURIComponent(replay.filePath)}`)
      : null;

    const start = data.meta?.mapStart || 0;
    const end = Math.max(start + 5000, data.meta?.mapEnd || 60000);
    const scrub = $("pvScrub");
    scrub.min = String(Math.floor(start / 1000));
    scrub.max = String(Math.ceil(end / 1000));
    // Jump straight into active gameplay (~30% of map)
    pvCurMapMs = start + (end - start) * 0.30;
    scrub.value = String((pvCurMapMs / 1000).toFixed(1));
    $("pvDurTime").textContent = fmtClock(end);
    $("pvCurTime").textContent = fmtClock(pvCurMapMs);

    $("pvPlaceholder").hidden = true;
    $("pvDot").classList.remove("busy");
    drawPreviewFrame();
  } catch {
    $("pvDot").classList.remove("busy");
    $("pvPlaceholderText").textContent = "Не удалось прочитать реплей";
  }
}

function togglePreviewPlayback() {
  if (!simData) return;
  $("pvEngineImg").hidden = true;
  pvPlaying = !pvPlaying;
  $("btnPvPlay").innerHTML = pvPlaying ? "&#9208; Пауза" : "&#9654; Плей";
  if (pvPlaying) {
    pvLastRaf = performance.now();
    pvRafId = requestAnimationFrame(previewTick);
  } else {
    cancelAnimationFrame(pvRafId);
  }
}

function stopPreviewPlayback() {
  pvPlaying = false;
  cancelAnimationFrame(pvRafId);
  $("btnPvPlay").innerHTML = "&#9654; Плей";
}

function previewTick(now) {
  if (!pvPlaying || !simData) return;
  const dt = Math.min(50, now - pvLastRaf);
  pvLastRaf = now;
  const clockRate = simData.meta?.clockRate || 1.0;
  pvCurMapMs += dt * clockRate;
  const end = simData.meta?.mapEnd || 60000;
  const start = simData.meta?.mapStart || 0;
  if (pvCurMapMs > end) pvCurMapMs = start;

  $("pvScrub").value = String((pvCurMapMs / 1000).toFixed(1));
  $("pvCurTime").textContent = fmtClock(pvCurMapMs);
  drawPreviewFrame();
  pvRafId = requestAnimationFrame(previewTick);
}

// Helper: roundRect path on 2D canvas
function rrect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function findHitIndex(hits, mapMs) {
  if (!hits || !hits.length) return -1;
  let lo = 0, hi = hits.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid].t <= mapMs) { ans = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return ans;
}

function computeKeyBpm(evs, mapMs, clockRate) {
  if (!evs || !evs.length) return { count: 0, held: false, bpm: 0, lastIdx: -1 };
  let lo = 0, hi = evs.length - 1, last = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (evs[mid].s <= mapMs) { last = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (last < 0) return { count: 0, held: false, bpm: 0, lastIdx: -1 };
  const held = evs[last].e >= mapMs;
  const sinceReal = (mapMs - evs[last].s) / clockRate;
  if (sinceReal > 1200) return { count: last + 1, held, bpm: 0, lastIdx: last };
  let first = last;
  while (first > 0 && last - first < 7 && (evs[last].s - evs[first - 1].s) / clockRate < 1100) first--;
  const intervals = last - first;
  if (intervals <= 0) return { count: last + 1, held, bpm: 0, lastIdx: last };
  const spanReal = (evs[last].s - evs[first].s) / clockRate;
  if (spanReal < 25) return { count: last + 1, held, bpm: 0, lastIdx: last };
  const bpm = Math.min(420, 30000 / (spanReal / intervals));
  return { count: last + 1, held, bpm, lastIdx: last };
}

function computeGrade(n300, n100, n50, nMiss) {
  const tot = n300 + n100 + n50 + nMiss;
  if (tot <= 0 || (n100 === 0 && n50 === 0 && nMiss === 0)) return "SS";
  const r300 = n300 / tot, r50 = n50 / tot;
  if (r300 > 0.9 && r50 <= 0.01 && nMiss === 0) return "S";
  if ((r300 > 0.8 && nMiss === 0) || r300 > 0.9) return "A";
  if ((r300 > 0.7 && nMiss === 0) || r300 > 0.8) return "B";
  if (r300 > 0.6) return "C";
  return "D";
}

function gradeColor(g) {
  return { SS: "#FFE066", S: "#FFD44D", A: "#6CE082", B: "#66B3FF", C: "#C084FC", D: "#F06A63" }[g] || "#EDEDED";
}

function drawPreviewFrame() {
  const canvas = $("pvCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;  // 1280
  const H = canvas.height; // 720
  const S = W / 1920;      // Exact same 1920x1080 coordinate scale as OverlayRender.cs!
  const o = collectOptions();

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#0A0A0A";
  ctx.fillRect(0, 0, W, H);

  if (!simData) return;

  const meta = simData.meta;
  const mapMs = pvCurMapMs;
  const clockRate = meta.clockRate || 1.0;

  // 1. Beatmap background + Dim + Blur
  if (bgImage) {
    ctx.save();
    if (o.bgBlur > 0) ctx.filter = `blur(${(o.bgBlur / 100) * 14}px)`;
    const imgRatio = bgImage.width / Math.max(1, bgImage.height);
    const canRatio = W / H;
    let dw = W, dh = H, dx = 0, dy = 0;
    if (imgRatio > canRatio) { dw = H * imgRatio; dx = (W - dw) / 2; }
    else { dh = W / imgRatio; dy = (H - dh) / 2; }
    ctx.drawImage(bgImage, dx, dy, dw, dh);
    ctx.restore();
  }
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0, Math.min(1, o.bgDim / 100))})`;
  ctx.fillRect(0, 0, W, H);

  // 2. osu! Playfield Transform (512x384 mapped cleanly inside 1280x720)
  const pfH = H * 0.80;
  const pfW = pfH * (512 / 384);
  const pfX = (W - pfW) / 2;
  const pfY = (H - pfH) / 2 + H * 0.015;
  const pfScale = pfW / 512;

  if (o.showPlayfieldBorder) {
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pfX - 8, pfY - 8, pfW + 16, pfH + 16);
  }

  // 3. Real .osu HitObjects with Real Skin Sprites & Colors
  const preempt = meta.preempt || 600;
  const radiusPx = (meta.radius || 36) * pfScale;
  const colors = skinInfo.colors && skinInfo.colors.length ? skinInfo.colors : [[255, 192, 0]];
  const objs = simData.hitObjects || [];
  let comboColorIdx = 0;

  // Collect visible objects (drawn in reverse so earliest is on top!)
  const visible = [];
  for (let i = 0; i < objs.length; i++) {
    const ob = objs[i];
    if (ob.nc) comboColorIdx = (comboColorIdx + 1) % colors.length;
    if (ob.t > mapMs + preempt) break;
    if (ob.e + 180 >= mapMs) {
      visible.push({ ob, col: colors[comboColorIdx] });
    }
  }

  for (let i = visible.length - 1; i >= 0; i--) {
    const { ob, col } = visible[i];
    const cx = pfX + ob.x * pfScale;
    const cy = pfY + ob.y * pfScale;
    const dt = ob.t - mapMs;
    let alpha = 1;
    if (dt > 0) alpha = Math.min(1, 1 - dt / preempt + 0.35);
    else if (mapMs > ob.e) alpha = Math.max(0, 1 - (mapMs - ob.e) / 180);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Slider body
    if (ob.k === "s" && ob.pts && ob.pts.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pfX + ob.pts[0][0] * pfScale, pfY + ob.pts[0][1] * pfScale);
      for (let j = 1; j < ob.pts.length; j++) {
        ctx.lineTo(pfX + ob.pts[j][0] * pfScale, pfY + ob.pts[j][1] * pfScale);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.72)";
      ctx.lineWidth = radiusPx * 1.92;
      ctx.stroke();
      ctx.strokeStyle = "rgba(18,18,22,0.82)";
      ctx.lineWidth = radiusPx * 1.66;
      ctx.stroke();
    }

    // Hitcircle (real skin sprite if loaded, else crisp shaded osu! circle)
    const drawSize = radiusPx * 2.15;
    if (skinImages.hitcircle) {
      ctx.drawImage(skinImages.hitcircle, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.78)`;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();
    }
    if (skinImages.hitcircleoverlay) {
      ctx.drawImage(skinImages.hitcircleoverlay, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
    }

    // Combo number
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 ${Math.round(radiusPx * 0.78)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(ob.n || 1), cx, cy + 1);

    // Approach circle
    if (dt > 0 && dt <= preempt) {
      const apScale = 1 + (dt / preempt) * 2.2;
      const apR = radiusPx * apScale;
      ctx.strokeStyle = o.useSkinColors ? `rgba(${col[0]},${col[1]},${col[2]},0.78)` : "rgba(255,255,255,0.72)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, apR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Real .osr Cursor + Trail
  const curFrames = simData.previewCursor || [];
  if (curFrames.length) {
    let lo = 0, hi = curFrames.length - 1, ci = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (curFrames[mid][0] <= mapMs) { ci = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    const curSize = 44 * o.cursorScale * S * 1.45;
    // Soft trail
    for (let k = Math.max(0, ci - 6); k < ci; k++) {
      const f = curFrames[k];
      if (mapMs - f[0] > 160 * clockRate) continue;
      const frac = 1 - (ci - k) / 7;
      ctx.save();
      ctx.globalAlpha = frac * 0.42;
      const tx = pfX + f[1] * pfScale;
      const ty = pfY + f[2] * pfScale;
      if (o.useSkinCursor && skinImages.cursortrail) {
        ctx.drawImage(skinImages.cursortrail, tx - curSize * 0.45, ty - curSize * 0.45, curSize * 0.9, curSize * 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(tx, ty, curSize * 0.25 * frac, 0, Math.PI * 2);
        ctx.fillStyle = "#FFD84D";
        ctx.fill();
      }
      ctx.restore();
    }
    const cf = curFrames[ci];
    const kx = pfX + cf[1] * pfScale;
    const ky = pfY + cf[2] * pfScale;
    if (o.useSkinCursor && skinImages.cursor) {
      ctx.drawImage(skinImages.cursor, kx - curSize / 2, ky - curSize / 2, curSize, curSize);
    } else {
      ctx.beginPath();
      ctx.arc(kx, ky, curSize * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = "#FFE047";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();
    }
  }

  // 5. HUD Overlay (cpol or classic)
  if (!o.showHud) return;

  const hits = simData.hitResults || [];
  const hitIdx = findHitIndex(hits, mapMs);
  const cur = hitIdx >= 0 ? hits[hitIdx] : null;
  const hp = cur ? cur.hp : 1;
  const score = cur ? cur.score : 0;
  const acc = cur ? cur.acc : 100;
  const combo = cur ? cur.combo : 0;
  const ur = cur ? cur.ur : 0;
  const n300 = cur ? cur.n300 : 0;
  const n100 = cur ? cur.n100 : 0;
  const n50 = cur ? cur.n50 : 0;
  const nMiss = cur ? cur.nMiss : 0;
  const pp = cur ? cur.pp : 0;
  const fcPp = cur ? cur.fcPp : (meta.fcFullPP || 0);
  const grade = computeGrade(n300, n100, n50, nMiss);

  let curBpm = simData.bpmPoints?.[0]?.bpm || 180;
  for (const bp of simData.bpmPoints || []) {
    if (bp.t <= mapMs) curBpm = bp.bpm;
    else break;
  }

  const progress = Math.max(0, Math.min(1, (mapMs - meta.mapStart) / Math.max(1, meta.mapEnd - meta.mapStart)));

  // Mods badge (top-right, ZERO Lazer icon!)
  if (o.showMods && meta.mods && meta.mods.length) {
    let mx = W - 26 * S;
    const my = 152 * S;
    for (let i = meta.mods.length - 1; i >= 0; i--) {
      const m = meta.mods[i];
      const mw = 54 * S, mh = 54 * S;
      mx -= mw;
      rrect(ctx, mx, my, mw, mh, 7 * S);
      ctx.fillStyle = "rgba(38, 35, 39, 0.88)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "#EDEDED";
      ctx.font = `700 ${Math.round(20 * S)}px "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m, mx + mw / 2, my + mh / 2 + 1);
      mx -= 8 * S;
    }
  }

  if (hudStyle === "cpol") {
    drawCpolHudCanvas(ctx, W, H, S, o, {
      mapMs, clockRate, progress, curBpm, stars: meta.stars,
      hp, score, acc, grade, combo, ur, n100, n50, nMiss, pp, fcPp, hitIdx,
    });
  } else {
    drawClassicHudCanvas(ctx, W, H, S, o, { score, acc, combo, ur, n100, n50, nMiss, pp, fcPp });
  }
}

function drawSlantedWing(ctx, x, y, w, h, slant, slantRight, rad) {
  const pts = slantRight
    ? [[x + slant * 0.45, y], [x + w, y], [x + w - slant, y + h], [x, y + h]]
    : [[x, y], [x + w - slant * 0.45, y], [x + w, y + h], [x + slant, y + h]];
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const prev = pts[(i + 3) % 4];
    const curr = pts[i];
    const next = pts[(i + 1) % 4];
    const d1x = prev[0] - curr[0], d1y = prev[1] - curr[1], l1 = Math.hypot(d1x, d1y) || 1;
    const d2x = next[0] - curr[0], d2y = next[1] - curr[1], l2 = Math.hypot(d2x, d2y) || 1;
    const p1x = curr[0] + (d1x / l1) * rad, p1y = curr[1] + (d1y / l1) * rad;
    const p2x = curr[0] + (d2x / l2) * rad, p2y = curr[1] + (d2y / l2) * rad;
    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  ctx.closePath();
}

function drawCpolHudCanvas(ctx, W, H, S, o, st) {
  const fontFam = `'Inter Tight', "Segoe UI", sans-serif`;

  // 1. Wide Airy Borderless Top Bar (NO dark box, NO nickname/avatar/ranks!)
  if (o.showTopBar) {
    const cx = W / 2;
    const scrim = ctx.createLinearGradient(0, 0, 0, 84 * S);
    scrim.addColorStop(0, "rgba(8,10,14,0.52)");
    scrim.addColorStop(1, "rgba(8,10,14,0)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, 84 * S);

    const halfRailW = 396 * S, centerGap = 24 * S, railH = 7 * S, railY = 16 * S;
    const leftEdge = cx - centerGap / 2 - halfRailW;
    const rightEdge = cx + centerGap / 2 + halfRailW;

    if (o.showHpBar) {
      const lx = leftEdge, rx = cx + centerGap / 2;
      // Tracks
      ctx.fillStyle = "rgba(200,214,232,0.25)";
      ctx.strokeStyle = "rgba(230,240,255,0.28)";
      ctx.lineWidth = 0.9;
      rrect(ctx, lx, railY, halfRailW, railH, railH / 2); ctx.fill(); ctx.stroke();
      rrect(ctx, rx, railY, halfRailW, railH, railH / 2); ctx.fill(); ctx.stroke();

      // Left HP fill (grows center -> left)
      const hpW = Math.max(railH, halfRailW * st.hp);
      const hpGr = ctx.createLinearGradient(lx, railY, lx + halfRailW, railY);
      hpGr.addColorStop(0, "rgba(148,198,255,0.94)");
      hpGr.addColorStop(1, "rgba(232,244,255,0.98)");
      rrect(ctx, lx + halfRailW - hpW, railY, hpW, railH, railH / 2);
      ctx.fillStyle = hpGr; ctx.fill();

      // Right Progress fill (grows center -> right)
      const prW = Math.max(railH, halfRailW * st.progress);
      const prGr = ctx.createLinearGradient(rx, railY, rx + halfRailW, railY);
      prGr.addColorStop(0, "rgba(232,244,255,0.98)");
      prGr.addColorStop(1, "rgba(148,198,255,0.94)");
      rrect(ctx, rx, railY, prW, railH, railH / 2);
      ctx.fillStyle = prGr; ctx.fill();

      // Center diamond accent
      const dy = railY + railH / 2, dr = 4.2 * S;
      ctx.beginPath();
      ctx.moveTo(cx, dy - dr); ctx.lineTo(cx + dr, dy); ctx.lineTo(cx, dy + dr); ctx.lineTo(cx - dr, dy);
      ctx.closePath();
      ctx.fillStyle = "rgba(235,244,255,0.85)";
      ctx.fill();
    }

    const ty = 45 * S;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#F8FAFF";
    ctx.font = `700 ${Math.round(21 * S)}px ${fontFam}`;
    ctx.textAlign = "left";
    ctx.fillText(`★ ${Number(st.stars || 0).toFixed(2)}`, leftEdge + 2 * S, ty);

    ctx.fillStyle = "rgba(242,246,252,0.94)";
    ctx.font = `700 ${Math.round(20.5 * S)}px ${fontFam}`;
    ctx.textAlign = "right";
    ctx.fillText(`${Math.round(st.curBpm)}bpm`, cx - centerGap / 2 - 14 * S, ty);

    if (o.showScore) {
      ctx.fillStyle = "#F8FAFF";
      ctx.font = `700 ${Math.round(21.5 * S)}px ${fontFam}`;
      ctx.textAlign = "left";
      ctx.fillText(fmtScore(st.score), cx + centerGap / 2 + 14 * S, ty);

      ctx.font = `700 ${Math.round(21 * S)}px ${fontFam}`;
      ctx.textAlign = "right";
      ctx.fillText(`${st.acc.toFixed(2)}%`, rightEdge - 38 * S, ty);

      ctx.fillStyle = gradeColor(st.grade);
      ctx.font = `700 ${Math.round(23 * S)}px ${fontFam}`;
      ctx.textAlign = "center";
      ctx.fillText(st.grade, rightEdge - 18 * S, ty);
    }
    ctx.restore();
  }

  // 2. Left Stacked Strain Graph (aim / speed / reading)
  if (o.showStrainGraph && simData.aimStrains && simData.aimStrains.length > 1) {
    const cx = 16 * S, cy = 104 * S, cw = 310 * S, ch = 156 * S;
    rrect(ctx, cx, cy, cw, ch, 12 * S);
    ctx.fillStyle = "rgba(12, 14, 18, 0.58)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const px = 24 * S, py = 114 * S, pw = 294 * S, ph = 116 * S;
    const n = simData.aimStrains.length;
    const step = pw / (n - 1);
    const usableH = ph - 6 * S;
    const splitX = px + pw * st.progress;

    const drawLayers = (lit) => {
      const fillBand = (getY, col) => {
        ctx.beginPath();
        ctx.moveTo(px, py + ph);
        for (let i = 0; i < n; i++) ctx.lineTo(px + i * step, py + ph - getY(i) * usableH);
        ctx.lineTo(px + pw, py + ph);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      };
      fillBand((i) => simData.readingStrains[i] + simData.speedStrains[i] + simData.aimStrains[i],
        lit ? "rgba(106,206,112,0.66)" : "rgba(106,206,112,0.19)");
      fillBand((i) => simData.readingStrains[i] + simData.speedStrains[i],
        lit ? "rgba(232,236,242,0.76)" : "rgba(232,236,242,0.20)");
      fillBand((i) => simData.readingStrains[i],
        lit ? "rgba(232,82,74,0.80)" : "rgba(232,82,74,0.20)");

      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const y = py + ph - (simData.readingStrains[i] + simData.speedStrains[i] + simData.aimStrains[i]) * usableH;
        if (i === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px + i * step, y);
      }
      ctx.strokeStyle = lit ? "rgba(148,240,152,0.94)" : "rgba(148,240,152,0.34)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };

    ctx.save();
    ctx.beginPath(); ctx.rect(splitX, py, pw - (splitX - px) + 2, ph + 2); ctx.clip();
    drawLayers(false);
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(px, py, splitX - px, ph + 2); ctx.clip();
    drawLayers(true);
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,0.78)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(splitX, py + 4 * S); ctx.lineTo(splitX, py + ph); ctx.stroke();

    const ly = py + ph + 15 * S;
    const legend = [[34, "#6ACE70", "aim"], [116, "#ECF0F6", "speed"], [214, "#E8524A", "reading"]];
    ctx.font = `400 ${Math.round(13 * S)}px ${fontFam}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const [lx, col, txt] of legend) {
      rrect(ctx, lx * S, ly - 3.2 * S, 16 * S, 6.4 * S, 3.2 * S);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.fillStyle = "rgba(232,236,244,0.9)";
      ctx.fillText(txt, (lx + 21) * S, ly);
    }
  }

  // 3. Right Scrolling Key Tap Visualizer + Live Per-Key BPM
  if (o.showKeyOverlay) {
    const laneW = 276 * S, laneH = 44 * S, gap = 12 * S;
    const rightEdge = W - 84 * S, laneX = rightEdge - laneW;
    const topY = H * 0.445;
    const winMs = 1350 * st.clockRate;

    const drawLane = (evs, ly, lbl) => {
      const kb = computeKeyBpm(evs, st.mapMs, st.clockRate);
      const minVis = st.mapMs - winMs;
      for (let i = kb.lastIdx; i >= 0; i--) {
        const ev = evs[i];
        if (ev.e < minVis) break;
        const ce = Math.min(st.mapMs, ev.e);
        const cs = Math.max(minVis, ev.s);
        const xR = laneX + laneW - ((st.mapMs - ce) / winMs) * laneW;
        let xL = laneX + laneW - ((st.mapMs - cs) / winMs) * laneW;
        let bw = Math.max(14 * S, xR - xL);
        xL = xR - bw;
        if (xL < laneX) { bw -= (laneX - xL); xL = laneX; }
        if (bw < 3) continue;
        const norm = Math.max(0, Math.min(1, (xR - laneX) / laneW));
        const tf = norm < 0.55 ? norm / 0.55 : 1;
        const a = tf * tf * (3 - 2 * tf) * 0.68;
        rrect(ctx, xL, ly + 3 * S, bw, laneH - 6 * S, 7 * S);
        ctx.fillStyle = `rgba(198,208,224,${a.toFixed(2)})`;
        ctx.fill();
      }

      const barX = laneX + laneW + 7 * S, barW = 6.5 * S;
      rrect(ctx, barX, ly + 3 * S, barW, laneH - 6 * S, barW / 2);
      ctx.fillStyle = kb.held ? "#FFFFFF" : "rgba(206,214,226,0.58)";
      ctx.fill();

      if (o.showTapBpm && kb.bpm >= 25) {
        ctx.font = `700 ${Math.round(17 * S)}px ${fontFam}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(0,0,0,0.68)";
        ctx.fillText(`${Math.round(kb.bpm)}bpm`, laneX + laneW - 9 * S, ly + laneH / 2 + 1);
        ctx.fillStyle = "#FCFEFF";
        ctx.fillText(`${Math.round(kb.bpm)}bpm`, laneX + laneW - 10 * S, ly + laneH / 2);
      }

      const tx = barX + barW + 10 * S;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${Math.round(15.5 * S)}px ${fontFam}`;
      ctx.fillStyle = "#F6F8FC";
      ctx.fillText(String(kb.count), tx, ly + 13 * S);
      ctx.font = `400 ${Math.round(14 * S)}px ${fontFam}`;
      ctx.fillStyle = "rgba(204,212,224,0.85)";
      ctx.fillText(lbl, tx, ly + 31 * S);
    };

    drawLane(simData.k1Events || [], topY, "k1");
    drawLane(simData.k2Events || [], topY + laneH + gap, "k2");
  }

  // 4. Bottom Center Assembly: Exact cpol Slanted Frosted Ice-Glass Wings + Wide Transparent Hit Error Bar!
  const cx = W / 2;
  const wingY = H - 62 * S;
  const wingH = 44 * S;
  const slant = 13 * S;

  const paintWing = (x, y, w, h, slantRight) => {
    const gr = ctx.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, "rgba(206,222,242,0.77)");
    gr.addColorStop(1, "rgba(148,168,196,0.64)");
    drawSlantedWing(ctx, x, y, w, h, slant, slantRight, 11 * S);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.strokeStyle = "rgba(240,248,255,0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  if (o.showCombo) {
    const cw = 138 * S, rx = cx - 344 * S;
    paintWing(rx, wingY, cw, wingH, true);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 ${Math.round(25 * S)}px ${fontFam}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${st.combo}x`, rx + (cw - slant * 0.35) / 2, wingY + wingH / 2 + 1);
  }

  if (o.showPP || o.showFcPP) {
    const both = o.showPP && o.showFcPP;
    const pw = both ? 228 * S : 140 * S, rx = cx + 206 * S;
    paintWing(rx, wingY, pw, wingH, false);
    const ix = rx + slant * 0.35, iw = pw - slant * 0.35;
    ctx.textBaseline = "middle";
    if (both) {
      const lStr = String(st.pp), rStr = ` / ${st.fcPp}pp`;
      ctx.font = `700 ${Math.round(24.5 * S)}px ${fontFam}`;
      const lw = ctx.measureText(lStr).width;
      ctx.font = `400 ${Math.round(21 * S)}px ${fontFam}`;
      const rw = ctx.measureText(rStr).width;
      const sx = ix + (iw - (lw + rw)) / 2;
      ctx.textAlign = "left";
      ctx.font = `700 ${Math.round(24.5 * S)}px ${fontFam}`;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(lStr, sx, wingY + wingH / 2 + 1);
      ctx.font = `400 ${Math.round(21 * S)}px ${fontFam}`;
      ctx.fillStyle = "rgba(242,248,255,0.92)";
      ctx.fillText(rStr, sx + lw, wingY + wingH / 2 + 1.5);
    } else {
      ctx.textAlign = "center";
      ctx.font = `700 ${Math.round(24 * S)}px ${fontFam}`;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(o.showPP ? `${st.pp}pp` : `${st.fcPp} FC`, ix + iw / 2, wingY + wingH / 2 + 1);
    }
  }

  if (o.showUR || o.showHitCounter) {
    const topY = wingY - 12 * S;
    const hasCounts = o.showHitCounter && (st.n100 > 0 || st.n50 > 0 || st.nMiss > 0);
    const cntItems = (st.n100 > 0 ? 1 : 0) + (st.n50 > 0 ? 1 : 0) + (st.nMiss > 0 ? 1 : 0);
    const totalW = (o.showUR ? 58 * S : 0) + (hasCounts ? cntItems * 46 * S : 0);
    let curX = cx - totalW / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (o.showUR) {
      ctx.fillStyle = "rgba(224,234,244,0.85)";
      ctx.font = `700 ${Math.round(12 * S)}px ${fontFam}`;
      ctx.fillText("UR", curX + 29 * S, topY + 6 * S);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${Math.round(21 * S)}px ${fontFam}`;
      ctx.fillText(String(Math.round(st.ur)), curX + 29 * S, topY + 25 * S);
      curX += 58 * S;
    }
    if (hasCounts) {
      const drawBadge = (lbl, val, col) => {
        ctx.fillStyle = col;
        ctx.font = `700 ${Math.round(12 * S)}px ${fontFam}`;
        ctx.fillText(lbl, curX + 23 * S, topY + 6 * S);
        ctx.font = `700 ${Math.round(19 * S)}px ${fontFam}`;
        ctx.fillText(String(val), curX + 23 * S, topY + 25 * S);
        curX += 46 * S;
      };
      if (st.n100 > 0) drawBadge("Ok", st.n100, "#76EC8A");
      if (st.n50 > 0) drawBadge("Meh", st.n50, "#F6C856");
      if (st.nMiss > 0) drawBadge("Miss", st.nMiss, "#F46C66");
    }
  }

  if (o.showHitError) {
    const barW = 316 * S, barH = 7 * S, bx = cx - barW / 2, by = wingY + 31 * S;
    const w50 = Math.max(40, simData.meta.w50 || 120);
    const w100 = Math.max(20, simData.meta.w100 || 80);
    const w300 = Math.max(10, simData.meta.w300 || 35);

    rrect(ctx, bx, by, barW, barH, barH / 2);
    ctx.fillStyle = "rgba(242,201,76,0.93)";
    ctx.fill();
    const w100Px = barW * Math.min(1, w100 / w50);
    ctx.fillStyle = "rgba(76,217,100,0.95)";
    ctx.fillRect(cx - w100Px / 2, by, w100Px, barH);
    const w300Px = barW * Math.min(1, w300 / w50);
    ctx.fillStyle = "rgba(50,184,255,0.97)";
    ctx.fillRect(cx - w300Px / 2, by, w300Px, barH);

    const hits = simData.hitResults || [];
    const fadeWin = 3500 * st.clockRate;
    let meanSum = 0, meanCnt = 0;
    for (let i = st.hitIdx; i >= 0 && i > st.hitIdx - 48; i--) {
      const hr = hits[i];
      if (st.mapMs - hr.t > fadeWin) break;
      if (hr.err === null || hr.err === undefined) continue;
      meanSum += hr.err; meanCnt++;
      const a = Math.max(0.05, 1 - (st.mapMs - hr.t) / fadeWin) * 0.85;
      const norm = Math.max(-1, Math.min(1, hr.err / w50));
      const tx = cx + norm * (barW / 2);
      ctx.fillStyle = Math.abs(hr.err) <= w300 ? `rgba(128,228,255,${a})`
        : Math.abs(hr.err) <= w100 ? `rgba(118,236,138,${a})` : `rgba(250,210,92,${a})`;
      ctx.fillRect(tx - 1.3 * S, by - 6 * S, 2.6 * S, barH + 12 * S);
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(cx - 1.3 * S, by - 6.5 * S, 2.6 * S, barH + 13 * S);

    const meanNorm = meanCnt > 0 ? Math.max(-1, Math.min(1, (meanSum / meanCnt) / w50)) : 0;
    const px = cx + meanNorm * (barW / 2);
    ctx.beginPath();
    ctx.moveTo(px, by + barH + 3 * S);
    ctx.lineTo(px - 6 * S, by + barH + 12 * S);
    ctx.lineTo(px + 6 * S, by + barH + 12 * S);
    ctx.closePath();
    ctx.fillStyle = "#FAFCFF";
    ctx.fill();
  }
}

function drawClassicHudCanvas(ctx, W, H, S, o, st) {
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "top";
  if (o.showScore) {
    ctx.textAlign = "right";
    ctx.font = `700 ${Math.round(36 * S)}px "Segoe UI", sans-serif`;
    ctx.fillText(fmtScore(st.score), W - 24 * S, 16 * S);
    ctx.font = `500 ${Math.round(22 * S)}px "Segoe UI", sans-serif`;
    ctx.fillText(`${st.acc.toFixed(2)}%`, W - 24 * S, 62 * S);
  }
  if (o.showPP || o.showFcPP) {
    ctx.textAlign = "left";
    ctx.font = `700 ${Math.round(24 * S)}px "Segoe UI", sans-serif`;
    ctx.fillText(o.showFcPP ? `${st.pp}pp (${st.fcPp} FC)` : `${st.pp}pp`, 18 * S, 180 * S);
  }
  if (o.showHitCounter) {
    ctx.textAlign = "left";
    ctx.font = `600 ${Math.round(20 * S)}px "Segoe UI", sans-serif`;
    ctx.fillText(`${st.n100}  ${st.n50}  ${st.nMiss}`, 18 * S, 224 * S);
  }
  if (o.showCombo) {
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.font = `700 ${Math.round(44 * S)}px "Segoe UI", sans-serif`;
    ctx.fillText(`${st.combo}x`, 22 * S, H - 18 * S);
  }
}

function updateStaticIndicators() {
  const o = collectOptions();
  const encLabel = o.encoder === "h264_nvenc" ? "NVENC H.264" : o.encoder === "hevc_nvenc" ? "NVENC HEVC" : "CPU x264";
  const mbChip = o.motionBlur ? `<span class="spec-pill hi">MB ${o.mbMultiplier}x</span>` : "";
  $("pvSpecPills").innerHTML = `
    <span class="spec-pill">${o.width}&times;${o.height}</span>
    <span class="spec-pill">${o.fps} FPS</span>
    <span class="spec-pill hi">${encLabel} CQ${o.quality}</span>
    ${mbChip}
  `;

  $("pvMeterGlobal").style.width = `${o.volumeGlobal}%`;
  $("pvMeterMusic").style.width = `${Math.round((o.volumeMusic * o.volumeGlobal) / 100)}%`;
  $("pvMeterHit").style.width = `${Math.round((o.volumeHitsound * o.volumeGlobal) / 100)}%`;
  $("pvNoBmHit").hidden = !o.ignoreBeatmapHitsounds;

  const totalRef = simData ? Math.max(30, (simData.meta.mapEnd || 180000) / 1000) : 180;
  const s = o.startSec !== "" ? Math.max(0, Number(o.startSec)) : null;
  const e = o.endSec !== "" ? Math.max(0, Number(o.endSec)) : null;
  $("pvSkipZone").style.width = o.skipIntro && s === null ? "10%" : "0%";
  if (s !== null || e !== null) {
    const startPct = s !== null ? Math.min(95, (s / totalRef) * 100) : (o.skipIntro ? 10 : 0);
    const endPct = e !== null ? Math.min(100, Math.max(startPct + 4, (e / totalRef) * 100)) : 100;
    $("pvClipRange").style.left = `${startPct}%`;
    $("pvClipRange").style.width = `${endPct - startPct}%`;
    $("pvClipLabel").textContent = `${s ?? 0}с — ${e ?? "конец"}с`;
  } else {
    $("pvClipRange").style.left = o.skipIntro ? "10%" : "0%";
    $("pvClipRange").style.width = o.skipIntro ? "90%" : "100%";
    $("pvClipLabel").textContent = o.skipIntro ? "Без интро" : "Вся карта";
  }
}

function bindPreviewInteractions() {
  document.querySelectorAll(".settings-body input, .settings-body select").forEach((el) => {
    const onChange = () => {
      $("pvEngineImg").hidden = true;
      updateStaticIndicators();
      if (el.id === "optSkin" || el.id === "optFallbackSkin") {
        loadSkinSprites();
      } else {
        drawPreviewFrame();
      }
    };
    el.addEventListener("input", onChange);
    el.addEventListener("change", onChange);
  });

  // HUD Style Pill (cpol / classic)
  $("hudStylePill").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      hudStyle = btn.dataset.style;
      $("hudStylePill").querySelectorAll("button").forEach((b) => {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      $("pvEngineImg").hidden = true;
      drawPreviewFrame();
    });
  });

  // Play/Pause & Scrub slider
  $("btnPvPlay").addEventListener("click", togglePreviewPlayback);
  $("pvScrub").addEventListener("input", () => {
    $("pvEngineImg").hidden = true;
    pvCurMapMs = Number($("pvScrub").value) * 1000;
    $("pvCurTime").textContent = fmtClock(pvCurMapMs);
    drawPreviewFrame();
  });

  // Optional on-demand engine snapshot
  $("btnPvSnapshot").addEventListener("click", async () => {
    if (!selectedReplay || isRendering) return;
    stopPreviewPlayback();
    $("pvDot").classList.add("busy");
    $("pvLoadingBadge").hidden = false;
    $("pvLoadingText").textContent = "Снимаю эталонный кадр…";
    try {
      const resp = await fetch("/api/preview-frame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          replayPath: selectedReplay.filePath,
          options: collectOptions(),
          timeSec: Math.max(1, Math.round(pvCurMapMs / 1000)),
        }),
      }).then((r) => r.json());
      if (resp.ok && resp.url) {
        const img = $("pvEngineImg");
        img.onload = () => {
          img.hidden = false;
          $("pvLoadingBadge").hidden = true;
          $("pvDot").classList.remove("busy");
        };
        img.src = resp.url;
      } else {
        throw new Error(resp.error || "Ошибка");
      }
    } catch (err) {
      $("pvLoadingBadge").hidden = true;
      $("pvDot").classList.remove("busy");
      showToast(err.message || "Не удалось снять кадр");
    }
  });

  // Hover zone highlight aligned to strict 16:9 stage
  const zoneBox = $("pvZoneBox");
  const zoneLbl = $("pvZoneLabel");
  document.querySelectorAll("[data-zone]").forEach((ctrl) => {
    ctrl.addEventListener("mouseenter", () => {
      const zKey = ctrl.dataset.zone;
      $("pvAudioBox").classList.toggle("pv-highlight", zKey === "audio");
      $("pvTimelineBox").classList.toggle("pv-highlight", zKey === "timeline");
      const map = hudStyle === "cpol" ? ZONES_CPOL : ZONES_CLASSIC;
      const z = map[zKey];
      if (z) {
        zoneBox.style.left = z.left;
        zoneBox.style.top = z.top;
        zoneBox.style.width = z.width;
        zoneBox.style.height = z.height;
        zoneLbl.textContent = z.label;
        zoneBox.hidden = false;
      } else {
        zoneBox.hidden = true;
      }
    });
    ctrl.addEventListener("mouseleave", () => {
      zoneBox.hidden = true;
      $("pvAudioBox").classList.remove("pv-highlight");
      $("pvTimelineBox").classList.remove("pv-highlight");
    });
  });
}

// ============================================================
// TABS & FORM CONTROLS
// ============================================================
document.querySelectorAll(".seg .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg .tab").forEach((b) => b.setAttribute("aria-pressed", "false"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    btn.setAttribute("aria-pressed", "true");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

const rangeMap = [
  ["optQuality", "valQuality", (v) => v],
  ["optBgDim", "valBgDim", (v) => v],
  ["optBgBlur", "valBgBlur", (v) => v],
  ["optCursorScale", "valCursorScale", (v) => Number(v).toFixed(2)],
  ["optVolGlobal", "valVolGlobal", (v) => v],
  ["optVolMusic", "valVolMusic", (v) => v],
  ["optVolHit", "valVolHit", (v) => v],
  ["optMbMult", "valMbMult", (v) => v],
  ["optMbBlend", "valMbBlend", (v) => v],
];
for (const [inpId, lblId, fn] of rangeMap) {
  $(inpId).addEventListener("input", () => { $(lblId).textContent = fn($(inpId).value); });
}
$("optMotionBlur").addEventListener("change", () => {
  $("mbSettings").hidden = !$("optMotionBlur").checked;
});

function collectOptions() {
  const [w, h] = $("optResolution").value.split("x").map(Number);
  return {
    width: w,
    height: h,
    fps: Number($("optFps").value),
    encoder: $("optEncoder").value,
    quality: Number($("optQuality").value),
    motionBlur: $("optMotionBlur").checked,
    mbMultiplier: Number($("optMbMult").value),
    mbBlendFrames: Number($("optMbBlend").value),
    skipIntro: $("optSkipIntro").checked,
    showResultsScreen: $("optShowResults").checked,
    ignoreFails: $("optIgnoreFails").checked,

    skin: $("optSkin").value,
    fallbackSkin: $("optFallbackSkin").value || "",
    bgDim: Number($("optBgDim").value),
    bgBlur: Number($("optBgBlur").value),
    bgParallax: $("optBgParallax").checked,
    cursorScale: Number($("optCursorScale").value),
    useSkinCursor: $("optUseSkinCursor").checked,
    useSkinColors: $("optUseSkinColors").checked,
    useBeatmapColors: $("optUseBeatmapColors").checked,
    snakingIn: $("optSnakingIn").checked,
    showStoryboard: $("optShowStoryboard").checked,
    showVideo: $("optShowVideo").checked,
    cursorRipples: $("optCursorRipples").checked,
    showHitLighting: $("optShowHitLighting").checked,

    hudStyle,
    showHud: $("optShowHud").checked,
    showTopBar: $("optShowTopBar").checked,
    showPP: $("optShowPP").checked,
    showFcPP: $("optShowFcPP").checked,
    showTapBpm: $("optShowTapBpm").checked,
    showHitCounter: $("optShowHitCounter").checked,
    showUR: $("optShowUR").checked,
    showHitError: $("optShowHitError").checked,
    showAimError: $("optShowAimError").checked,
    showStrainGraph: $("optShowStrainGraph").checked,
    showKeyOverlay: $("optShowKeyOverlay").checked,
    showScore: $("optShowScore").checked,
    showCombo: $("optShowCombo").checked,
    showHpBar: $("optShowHpBar").checked,
    showMods: $("optShowMods").checked,
    showPlayfieldBorder: $("optShowBoundaries").checked,
    showScoreboard: $("optShowScoreboard").checked,
    classicScore: $("optClassicScore").checked,

    volumeGlobal: Number($("optVolGlobal").value),
    volumeMusic: Number($("optVolMusic").value),
    volumeHitsound: Number($("optVolHit").value),
    ignoreBeatmapHitsounds: $("optIgnoreBeatmapHitsounds").checked,
    startSec: $("optStartSec").value.trim(),
    endSec: $("optEndSec").value.trim(),
  };
}

function applyPreset(p) {
  if (!p) return;
  if (p.width && p.height) {
    const val = `${p.width}x${p.height}`;
    if ([...$("optResolution").options].some((o) => o.value === val)) $("optResolution").value = val;
  }
  const setVal = (id, v) => { if (v !== undefined && v !== null) $(id).value = v; };
  const setChk = (id, v) => { if (typeof v === "boolean") $(id).checked = v; };

  setVal("optFps", p.fps);
  setVal("optEncoder", p.encoder);
  setVal("optQuality", p.quality);
  setChk("optMotionBlur", p.motionBlur);
  $("mbSettings").hidden = !$("optMotionBlur").checked;
  setVal("optMbMult", p.mbMultiplier);
  setVal("optMbBlend", p.mbBlendFrames);
  setChk("optSkipIntro", p.skipIntro);
  setChk("optShowResults", p.showResultsScreen);
  setChk("optIgnoreFails", p.ignoreFails);

  if (p.skin) setVal("optSkin", p.skin);
  if (p.fallbackSkin !== undefined) setVal("optFallbackSkin", p.fallbackSkin);
  setVal("optBgDim", p.bgDim);
  setVal("optBgBlur", p.bgBlur);
  setChk("optBgParallax", Boolean(p.bgParallax));
  setVal("optCursorScale", p.cursorScale);
  setChk("optUseSkinCursor", p.useSkinCursor);
  setChk("optUseSkinColors", p.useSkinColors);
  setChk("optUseBeatmapColors", p.useBeatmapColors);
  setChk("optSnakingIn", p.snakingIn);
  setChk("optShowStoryboard", p.showStoryboard);
  setChk("optShowVideo", p.showVideo);
  setChk("optCursorRipples", p.cursorRipples);
  setChk("optShowHitLighting", p.showHitLighting);

  if (p.hudStyle === "classic" || p.hudStyle === "cpol") {
    hudStyle = p.hudStyle;
    $("hudStylePill").querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.style === hudStyle));
    });
  }
  setChk("optShowHud", p.showHud);
  setChk("optShowTopBar", p.showTopBar);
  setChk("optShowPP", p.showPP);
  setChk("optShowFcPP", p.showFcPP);
  setChk("optShowTapBpm", p.showTapBpm);
  setChk("optShowHitCounter", p.showHitCounter);
  setChk("optShowUR", p.showUR);
  setChk("optShowHitError", p.showHitError);
  setChk("optShowAimError", p.showAimError);
  setChk("optShowStrainGraph", p.showStrainGraph);
  setChk("optShowKeyOverlay", p.showKeyOverlay);
  setChk("optShowScore", p.showScore);
  setChk("optShowCombo", p.showCombo);
  setChk("optShowHpBar", p.showHpBar);
  setChk("optShowMods", p.showMods);
  setChk("optShowBoundaries", p.showPlayfieldBorder);
  setChk("optShowScoreboard", p.showScoreboard);
  setChk("optClassicScore", p.classicScore);

  setVal("optVolGlobal", p.volumeGlobal);
  setVal("optVolMusic", p.volumeMusic);
  setVal("optVolHit", p.volumeHitsound);
  setChk("optIgnoreBeatmapHitsounds", p.ignoreBeatmapHitsounds);

  for (const [inpId, lblId, fn] of rangeMap) $(lblId).textContent = fn($(inpId).value);
  updateStaticIndicators();
}

// ============================================================
// REPLAYS & SKINS
// ============================================================
function renderReplayList() {
  const q = $("replaySearch").value.trim().toLowerCase();
  const filtered = allReplays.filter((r) => {
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.player.toLowerCase().includes(q) ||
      cleanMods(r.mods).join("").toLowerCase().includes(q)
    );
  });

  $("replayCount").textContent = String(allReplays.length);
  const el = $("replayList");
  if (!filtered.length) {
    el.innerHTML = `<div class="empty-state">Реплеи не найдены</div>`;
    return;
  }

  el.innerHTML = filtered
    .map((r) => {
      const sel = selectedReplay && selectedReplay.filePath === r.filePath ? "selected" : "";
      const missStr = r.countMiss > 0 ? `<span class="miss-txt">${r.countMiss}X</span>` : `<span class="acc-txt">FC</span>`;
      return `
        <div class="replay-card ${sel}" data-path="${escapeHtml(r.filePath)}">
          <div class="replay-title">${escapeHtml(r.title)}</div>
          <div class="replay-meta">
            <div class="replay-stats">
              ${modBadgesHtml(r.mods)}
              <span class="acc-txt">${r.accuracy.toFixed(2)}%</span>
              ${missStr}
              <span>${r.maxCombo}x</span>
            </div>
            <span class="src-tag">${escapeHtml(r.source)} &middot; ${fmtDate(r.playedAt)}</span>
          </div>
        </div>
      `;
    })
    .join("");

  el.querySelectorAll(".replay-card").forEach((card) => {
    card.addEventListener("click", () => {
      const found = allReplays.find((x) => x.filePath === card.dataset.path);
      if (found) selectReplay(found);
    });
  });
}

function selectReplay(r) {
  selectedReplay = r;
  renderReplayList();
  $("selectedBanner").innerHTML = `
    <div class="selected-title">${escapeHtml(r.title)}</div>
    <div class="selected-sub">
      <span><strong>${escapeHtml(r.player)}</strong></span>
      ${modBadgesHtml(r.mods)}
      <span class="acc-txt">${r.accuracy.toFixed(2)}%</span>
      <span>${r.count300}/${r.count100}/${r.count50}/${r.countMiss}</span>
      <span>${r.maxCombo}x</span>
    </div>
  `;
  $("btnRender").disabled = isRendering;
  loadReplayPreviewData(r);
}

function renderSkinSelect(preferredName, preferredFallback) {
  const q = $("skinSearch").value.trim().toLowerCase();
  const prev = preferredName || $("optSkin").value;
  const sel = $("optSkin");
  const list = allSkins.filter((s) => !q || s.name.toLowerCase().includes(q));
  sel.innerHTML = `<option value="default">default (стандартный)</option>` +
    list.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");

  if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else if ([...sel.options].some((o) => o.value === "rektygon editnov")) sel.value = "rektygon editnov";

  const fb = $("optFallbackSkin");
  const prevFb = preferredFallback !== undefined ? preferredFallback : fb.value;
  fb.innerHTML = `<option value="">Авто (${escapeHtml(defaultFallbackSkin)})</option>` +
    allSkins.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");
  if (prevFb && [...fb.options].some((o) => o.value === prevFb)) fb.value = prevFb;
  else fb.value = "";
}

async function loadReplays(forceRefresh = false) {
  const q = $("replaySearch").value.trim();
  const url = `/api/replays?source=${encodeURIComponent(replaySource)}&q=${encodeURIComponent(q)}${forceRefresh ? "&refresh=1" : ""}`;
  const res = await fetch(url).then((r) => r.json());
  allReplays = res.replays || [];
  renderReplayList();
  if (!selectedReplay && allReplays.length) selectReplay(allReplays[0]);
}

async function loadSkins(preferredName, preferredFallback) {
  const res = await fetch("/api/skins").then((r) => r.json());
  allSkins = res.skins || [];
  renderSkinSelect(preferredName, preferredFallback);
  await loadSkinSprites();

  const skinNamesLower = new Set(allSkins.map((s) => s.name.toLowerCase()));
  const unimported = (res.oskFiles || []).filter((o) => !skinNamesLower.has(o.name.toLowerCase()));
  const bar = $("lazerOskBar");
  if (unimported.length) {
    bar.hidden = false;
    bar.innerHTML = `<span>Из osu!lazer:</span>` +
      unimported.map((o) => `<button class="chip sm" type="button" data-osk="${escapeHtml(o.filePath)}">+ ${escapeHtml(o.name)}</button>`).join("");
    bar.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "Импорт…";
        const resp = await fetch("/api/import-osk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath: b.dataset.osk }),
        }).then((r) => r.json());
        if (resp.skinName) {
          showToast(`Скин «${resp.skinName}» импортирован`);
          await loadSkins(resp.skinName);
        }
      });
    });
  } else {
    bar.hidden = true;
  }
}

// ============================================================
// DRAG & DROP + FILE PICKERS + BUTTONS
// ============================================================
async function uploadOsrFile(file) {
  if (!file) return;
  showToast(`Загрузка ${file.name}…`);
  const resp = await fetch("/api/upload-osr", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.replay) {
    await loadReplays();
    selectReplay(resp.replay);
    showToast("Реплей загружен");
  } else {
    showToast(`Ошибка: ${resp.error || "не удалось прочитать .osr"}`, 4200);
  }
}

$("dropZone").addEventListener("click", () => $("fileInputOsr").click());
$("fileInputOsr").addEventListener("change", (e) => {
  if (e.target.files[0]) uploadOsrFile(e.target.files[0]);
  e.target.value = "";
});

let dragDepth = 0;
window.addEventListener("dragenter", (e) => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) {
    e.preventDefault(); dragDepth++; $("dropOverlay").classList.add("show");
  }
});
window.addEventListener("dragover", (e) => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault();
});
window.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) $("dropOverlay").classList.remove("show");
});
window.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; $("dropOverlay").classList.remove("show");
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (file.name.toLowerCase().endsWith(".osk")) importOskFile(file);
  else uploadOsrFile(file);
});

async function importOskFile(file) {
  showToast(`Импорт скина ${file.name}…`);
  const resp = await fetch("/api/import-osk", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.skinName) {
    showToast(`Скин «${resp.skinName}» готов`);
    await loadSkins(resp.skinName);
  }
}

$("btnImportOsk").addEventListener("click", () => $("fileInputOsk").click());
$("fileInputOsk").addEventListener("change", (e) => {
  if (e.target.files[0]) importOskFile(e.target.files[0]);
  e.target.value = "";
});

$("replaySourcePill").querySelectorAll("button").forEach((btn) => {
  btn.addEventListener("click", () => {
    replaySource = btn.dataset.src;
    $("replaySourcePill").querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    $("replayList").innerHTML = `<div class="empty-state">Загрузка реплеев…</div>`;
    loadReplays(false);
  });
});

$("replaySearch").addEventListener("input", () => {
  renderReplayList();
  clearTimeout(replaySearchTimer);
  // Server-side search scans all 15,000+ osu!stable Data\r scores cleanly
  replaySearchTimer = setTimeout(() => loadReplays(false), 260);
});
$("skinSearch").addEventListener("input", () => renderSkinSelect());
$("btnRefreshReplays").addEventListener("click", () => loadReplays(true));
$("btnOpenRenders").addEventListener("click", () => {
  fetch("/api/open-folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
});
$("btnReindex").addEventListener("click", async () => {
  showToast("Обновляю базу карт в фоне…");
  await fetch("/api/reindex-db", { method: "POST" });
});

// ============================================================
// AUTO-UPDATER UI
// ============================================================
function applyUpdateState(st, showFeedback = false) {
  if (!st) return;
  if (st.currentVersion) $("appVersion").textContent = `v${st.currentVersion}`;
  const btnUp = $("btnUpdateNow");
  const btnChk = $("btnCheckUpdate");
  const over = $("updOver");
  const overBar = $("updOverBar");

  btnChk.classList.toggle("busy", st.status === "check");
  btnChk.classList.toggle("new", st.status === "found");
  btnChk.disabled = st.status === "check" || st.status === "load" || st.status === "ready";

  if (st.status === "found") {
    btnUp.hidden = false;
    btnUp.disabled = false;
    btnUp.textContent = `Обновить до v${st.ver}`;
    over.hidden = true;
    if (showFeedback) showToast(`Доступна версия v${st.ver}`, 4200);
  } else if (st.status === "load" || st.status === "ready") {
    btnUp.hidden = true;
    over.hidden = false;
    $("updOverTitle").textContent = st.status === "ready"
      ? "Устанавливаю и перезапускаю…"
      : `Обновляю до v${st.ver}…`;
    if (st.status === "ready") {
      $("updOverSub").textContent = "Почти готово, программа сейчас откроется сама";
      overBar.classList.add("known");
      overBar.style.setProperty("--p", "100%");
    } else if (typeof st.progress === "number" && st.progress >= 0) {
      $("updOverSub").textContent = `Скачивание с GitHub — ${st.progress}%`;
      overBar.classList.add("known");
      overBar.style.setProperty("--p", `${st.progress}%`);
    } else {
      $("updOverSub").textContent = "Подготовка обновления…";
      overBar.classList.remove("known");
    }
  } else {
    btnUp.hidden = true;
    over.hidden = true;
    if (showFeedback && st.status === "fresh") {
      showToast(`Установлена последняя версия (v${st.currentVersion})`);
    } else if (showFeedback && st.status === "error") {
      showToast(`Ошибка проверки: ${st.error || "нет связи"}`, 4200);
    }
  }
}

$("btnCheckUpdate").addEventListener("click", async () => {
  $("btnCheckUpdate").classList.add("busy");
  $("btnCheckUpdate").disabled = true;
  const st = await fetch("/api/update/check", { method: "POST" }).then((r) => r.json());
  applyUpdateState(st, true);
});
$("btnUpdateNow").addEventListener("click", async () => {
  $("btnUpdateNow").disabled = true;
  await fetch("/api/update/install", { method: "POST" });
});

// ============================================================
// UNIFIED RENDER PROGRESS & RESULT ACTIONS (NO AUTOPLAY!)
// ============================================================
$("btnToggleLog").addEventListener("click", () => {
  const log = $("renderLog");
  log.hidden = !log.hidden;
  $("btnToggleLog").textContent = log.hidden ? "Показать лог" : "Скрыть лог";
});

$("btnRevealDoneFile").addEventListener("click", () => {
  if (!lastOutputPath) return;
  fetch("/api/open-folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filePath: lastOutputPath }),
  });
});

$("btnOpenDoneFile").addEventListener("click", () => {
  if (!lastOutputPath) return;
  fetch("/api/open-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filePath: lastOutputPath }),
  });
});

function setRenderUI(status) {
  isRendering = status.state === "running";
  $("btnRender").disabled = isRendering || !selectedReplay;
  $("btnRender").hidden = isRendering;
  $("btnCancel").hidden = !isRendering;

  const box = $("progressBox");
  box.classList.remove("done", "error");
  if (status.state === "idle") { box.hidden = true; return; }

  box.hidden = false;
  if (status.state === "done") box.classList.add("done");
  if (status.state === "error") box.classList.add("error");

  $("progressStage").textContent = status.stage || status.state;
  $("progressPct").textContent = `${status.progress || 0}%`;
  $("progressBar").style.width = `${status.progress || 0}%`;
  $("progressSpeed").textContent = status.speed ? `${status.speed}` : "";

  if (status.state === "done" && status.outputPath) {
    lastOutputPath = status.outputPath;
    $("doneFileName").textContent = status.outputFile || "video.mp4";
    $("doneActions").hidden = false;
  } else {
    $("doneActions").hidden = true;
  }

  if (status.logs && status.logs.length) {
    $("renderLog").textContent = status.logs.join("\n");
    $("renderLog").scrollTop = $("renderLog").scrollHeight;
  }
}

$("btnRender").addEventListener("click", async () => {
  if (!selectedReplay || isRendering) return;
  stopPreviewPlayback();
  const options = collectOptions();
  options.outputName = selectedReplay.title;
  $("renderLog").textContent = "";
  $("doneActions").hidden = true;
  const resp = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ replayPath: selectedReplay.filePath, options }),
  }).then((r) => r.json());
  if (resp.error) showToast(`Ошибка: ${resp.error}`, 4500);
  else setRenderUI(resp);
});

$("btnCancel").addEventListener("click", async () => {
  await fetch("/api/render/cancel", { method: "POST" });
  showToast("Отмена рендера…");
});

function connectSSE() {
  const es = new EventSource("/api/events");
  es.addEventListener("status", (e) => setRenderUI(JSON.parse(e.data)));
  es.addEventListener("started", (e) => setRenderUI(JSON.parse(e.data)));
  es.addEventListener("progress", (e) => {
    const d = JSON.parse(e.data);
    $("progressStage").textContent = d.stage;
    $("progressPct").textContent = `${d.progress}%`;
    $("progressBar").style.width = `${d.progress}%`;
    if (d.speed) $("progressSpeed").textContent = d.speed;
    if (d.log) {
      const logEl = $("renderLog");
      logEl.textContent += (logEl.textContent ? "\n" : "") + d.log;
      logEl.scrollTop = logEl.scrollHeight;
    }
  });
  es.addEventListener("done", (e) => {
    const d = JSON.parse(e.data);
    setRenderUI(d);
    if (d.state === "done") {
      bounceLogo();
      showToast(`Видео готово за ${d.elapsedSec || "?"}с`, 4500);
    } else if (d.state === "error") {
      showToast("Ошибка рендера — подробности в логе", 5000);
      $("renderLog").hidden = false;
      $("btnToggleLog").textContent = "Скрыть лог";
    }
  });
  es.addEventListener("db_reindexed", () => showToast("База карт обновлена"));
  es.addEventListener("update", (e) => applyUpdateState(JSON.parse(e.data), false));
}

// ============================================================
// INIT
// ============================================================
(async function init() {
  initTheme();
  initSidebar();
  bindPreviewInteractions();

  const info = await fetch("/api/info").then((r) => r.json());
  if (info.version) $("appVersion").textContent = `v${info.version}`;
  if (info.defaultFallbackSkin) defaultFallbackSkin = info.defaultFallbackSkin;
  if (info.update) {
    applyUpdateState(info.update, false);
    if (info.update.justUpdated) {
      bounceLogo();
      showToast(`Обновлено до v${info.version}`, 4500);
    }
  }
  await loadSkins(info.preset?.skin, info.preset?.fallbackSkin);
  if (info.preset) applyPreset(info.preset);
  await loadReplays();
  if (info.status) setRenderUI(info.status);
  updateStaticIndicators();
  connectSSE();
})();
