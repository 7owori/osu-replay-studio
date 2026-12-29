const $ = (id) => document.getElementById(id);

let allReplays = [];
let replaySource = "all";
let replaySearchTimer = null;
let allSkins = [];
let selectedReplay = null;
let lastOutputPath = null;
let isRendering = false;
let hudStyle = "cpol";
let leaderboardMode = "global";

// Live Instant 60 FPS Rewind-style Preview State + Independent Volume + Real Skin Hitsounds!
let simData = null;
let osuOnlineData = null;
const osuAvatarCache = new Map();
let bgImage = null;
let skinInfo = {
  colors: [[255, 192, 0], [0, 202, 0], [18, 124, 255], [242, 24, 57]],
  sliderBorder: [255, 255, 255],
  sliderTrackOverride: null,
  hasSkinBorder: false,
  sprites: {},
};
let skinImages = {};
let tintedHitCircles = [];
let tintedApproachCircles = [];
let pvPlaying = false;
let pvCurMapMs = 30000;
let pvSpeed = 1.0;
let pvMuted = false;
let pvVolume = 0.55;
let pvLastRaf = 0;
let pvRafId = null;
let pvLastSoundHitIdx = -1;

// WebAudio real skin hitsounds for Rewind-style feel
let audioCtx = null;
let skinHitBuf = null;
let skinMissBuf = null;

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
  full:       { left: "0.5%", top: "0.5%", width: "99%",  height: "99%",  label: "Весь экран" },
  playfield:  { left: "16%",  top: "5%",   width: "68%",  height: "89%",  label: "Игровое поле / Рамка скина" },
  topBar:     { left: "26%",  top: "0.8%", width: "48%",  height: "4.8%", label: "Верхняя панель (★ / BPM / счёт)" },
  hpBar:      { left: "41%",  top: "0.9%", width: "18%",  height: "3.6%", label: "Полоса HP (симметричная по центру)" },
  strain:     { left: "0.6%", top: "23%",  width: "16.2%",height: "10.5%",label: "График (aim / speed / reading)" },
  hitCounter: { left: "0.6%", top: "34.5%",width: "16.2%",height: "4.8%", label: "Счётчик 100 / 50 / Miss / SB" },
  records:    { left: "0.3%", top: "39.8%",width: "21%",  height: "38%",  label: "Лидерборд (глобальный / локальный)" },
  mods:       { left: "92%",  top: "13%",  width: "7%",   height: "11%",  label: "Иконки модов (без Lazer)" },
  keys:       { left: "81%",  top: "43.5%",width: "18%",  height: "11%",  label: "Клавиши K1/K2 + BPM" },
  combo:      { left: "34%",  top: "93.5%",width: "7%",   height: "5.5%", label: "Комбо (прыжок на 100x)" },
  ur:         { left: "47%",  top: "91.8%",width: "6%",   height: "4.5%", label: "Unstable Rate (UR)" },
  hitError:   { left: "41.5%",top: "95.8%",width: "17%",  height: "3.5%", label: "Шкала точности" },
  pp:         { left: "59.5%",top: "93.5%",width: "11.5%",height: "5.5%", label: "PP (+ FC PP после мисса)" },
  aimError:   { left: "86%",  top: "74%",  width: "13%",  height: "22%",  label: "Aim Error Meter" },
};

const ZONES_CLASSIC = {
  full:       { left: "0.5%", top: "1%",   width: "99%",  height: "98%",  label: "Весь экран" },
  playfield:  { left: "16%",  top: "4%",   width: "68%",  height: "92%",  label: "Игровое поле" },
  topBar:     { left: "75%",  top: "0.5%", width: "24%",  height: "14%",  label: "Счёт, точность" },
  hpBar:      { left: "0.5%", top: "0.5%", width: "42%",  height: "7%",   label: "Полоса HP" },
  strain:     { left: "0.5%", top: "30%",  width: "14%",  height: "13%",  label: "График сложности" },
  records:    { left: "0.5%", top: "42%",  width: "16%",  height: "24%",  label: "Локальные рекорды" },
  mods:       { left: "84%",  top: "14%",  width: "15%",  height: "13%",  label: "Иконки модов" },
  keys:       { left: "86%",  top: "38%",  width: "13.5%",height: "28%",  label: "Клавиши K1/K2 + BPM" },
  combo:      { left: "0.5%", top: "84%",  width: "15%",  height: "15%",  label: "Комбо" },
  ur:         { left: "44%",  top: "89%",  width: "12%",  height: "5%",   label: "Unstable Rate (UR)" },
  hitCounter: { left: "0.5%", top: "23%",  width: "17%",  height: "7%",   label: "100 / 50 / Miss / SB" },
  hitError:   { left: "38%",  top: "94%",  width: "24%",  height: "5.5%", label: "Шкала точности" },
  pp:         { left: "0.5%", top: "16%",  width: "21%",  height: "8%",   label: "PP / FC PP" },
  aimError:   { left: "86%",  top: "74%",  width: "13%",  height: "22%",  label: "Aim Error Meter" },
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

function makeTintedSprite(img, rgb) {
  if (!img) return null;
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width || 128;
  c.height = img.naturalHeight || img.height || 128;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function ensureAudioCtx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

async function loadAudioBuffer(url) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const arr = await resp.arrayBuffer();
    const ac = ensureAudioCtx();
    if (!ac) return null;
    return await ac.decodeAudioData(arr);
  } catch {
    return null;
  }
}

function playSkinSound(buf, volMul = 0.7) {
  if (!buf || pvMuted || pvVolume <= 0.01) return;
  try {
    const ac = ensureAudioCtx();
    if (!ac) return;
    const src = ac.createBufferSource();
    const gain = ac.createGain();
    src.buffer = buf;
    gain.gain.value = Math.max(0, Math.min(1, pvVolume * volMul));
    src.connect(gain);
    gain.connect(ac.destination);
    src.start();
  } catch {}
}

async function loadSkinSprites() {
  const skin = $("optSkin").value || "default";
  try {
    const info = await fetch(`/api/skin-info?skin=${encodeURIComponent(skin)}`).then((r) => r.json());
    skinInfo = info;
    const hint = $("skinBorderHint");
    if (hint) hint.textContent = info.hasSkinBorder ? "(найдена)" : "(нет в скине)";
    const loaded = {};
    await Promise.all(
      Object.entries(info.sprites || {}).map(async ([k, url]) => {
        loaded[k] = await loadImg(url);
      })
    );
    skinImages = loaded;

    // Pre-tint hitcircle & approachcircle per combo color (exact osu! / Rewind look!)
    const cols = info.colors && info.colors.length ? info.colors : [[255, 192, 0]];
    tintedHitCircles = loaded.hitcircle ? cols.map((c) => makeTintedSprite(loaded.hitcircle, c)) : [];
    tintedApproachCircles = loaded.approachcircle ? cols.map((c) => makeTintedSprite(loaded.approachcircle, c)) : [];

    // Load real skin hitsounds in background
    skinHitBuf = info.hasHitAudio ? await loadAudioBuffer(`/api/skin-audio?skin=${encodeURIComponent(skin)}&kind=hit`) : null;
    skinMissBuf = info.hasMissAudio ? await loadAudioBuffer(`/api/skin-audio?skin=${encodeURIComponent(skin)}&kind=miss`) : null;

    drawPreviewFrame();
  } catch {}
}

function syncAudioParams() {
  const aud = $("pvAudio");
  if (!aud) return;
  aud.volume = pvMuted ? 0 : Math.max(0, Math.min(1, pvVolume));
  const rate = (simData?.meta?.clockRate || 1.0) * pvSpeed;
  try { aud.playbackRate = Math.max(0.25, Math.min(4.0, rate)); } catch {}
}

function renderScrubMarkers() {
  const box = $("pvScrubMarkers");
  if (!box) return;
  if (!simData || !simData.hitResults?.length) { box.innerHTML = ""; return; }
  const start = simData.meta?.mapStart || 0;
  const end = Math.max(start + 5000, simData.meta?.mapEnd || 60000);
  const span = Math.max(1, end - start);
  const html = [];
  for (const hr of simData.hitResults) {
    if (hr.res === 300) continue;
    const pct = Math.max(0, Math.min(100, ((hr.t - start) / span) * 100));
    const cls = hr.res === 0 ? "m-miss" : hr.res === 100 ? "m-100" : "m-50";
    html.push(`<i class="${cls}" style="left:${pct.toFixed(2)}%"></i>`);
  }
  box.innerHTML = html.join("");
}

function seekPreviewTo(ms) {
  if (!simData) return;
  const start = simData.meta?.mapStart || 0;
  const end = Math.max(start + 5000, simData.meta?.mapEnd || 60000);
  pvCurMapMs = Math.max(0, Math.min(end, ms));
  pvLastSoundHitIdx = findHitIndex(simData.hitResults || [], pvCurMapMs);
  $("pvScrub").value = String((pvCurMapMs / 1000).toFixed(2));
  $("pvCurTime").textContent = fmtClock(pvCurMapMs);
  const aud = $("pvAudio");
  if (aud && simData.meta?.hasAudio && aud.readyState >= 1) {
    try { aud.currentTime = pvCurMapMs / 1000; } catch {}
  }
  resetPvAnim();
  drawPreviewFrame();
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

    const aud = $("pvAudio");
    if (aud) {
      aud.pause();
      if (data.meta?.hasAudio) {
        aud.src = `/api/replay-audio?path=${encodeURIComponent(replay.filePath)}`;
        aud.load();
        syncAudioParams();
      } else {
        aud.removeAttribute("src");
      }
    }

    bgImage = data.meta?.hasBg
      ? await loadImg(`/api/replay-bg?path=${encodeURIComponent(replay.filePath)}`)
      : null;

    const start = data.meta?.mapStart || 0;
    const end = Math.max(start + 5000, data.meta?.mapEnd || 60000);
    const scrub = $("pvScrub");
    scrub.min = String(Math.floor(start / 1000));
    scrub.max = String(Math.ceil(end / 1000));
    pvCurMapMs = start + (end - start) * 0.30;
    pvLastSoundHitIdx = findHitIndex(data.hitResults || [], pvCurMapMs);
    scrub.value = String((pvCurMapMs / 1000).toFixed(2));
    $("pvDurTime").textContent = fmtClock(end);
    $("pvCurTime").textContent = fmtClock(pvCurMapMs);
    renderScrubMarkers();

    $("pvPlaceholder").hidden = true;
    $("pvDot").classList.remove("busy");
    resetPvAnim();
    drawPreviewFrame();

    // Background exact 2026-07-06 osu.ppy.sh Stars & PP calibration (cached after first probe!)
    const targetPath = replay.filePath;
    if (!data.meta?.exactCalibrated) {
      fetch(`/api/replay-exact-pp?path=${encodeURIComponent(targetPath)}`)
        .then((r) => r.json())
        .then((exact) => {
          if (!exact || !selectedReplay || selectedReplay.filePath !== targetPath || !simData) return;
          if (exact.stars) simData.meta.stars = Number(exact.stars.toFixed(2));
          if (exact.ssPp && simData.meta.fcFullPP > 0) {
            const sc = exact.ssPp / simData.meta.fcFullPP;
            simData.meta.fcFullPP = Math.round(exact.ssPp);
            for (const hr of simData.hitResults || []) {
              hr.pp = Math.round(hr.pp * sc);
              hr.fcPp = Math.round(hr.fcPp * sc);
            }
          }
          drawPreviewFrame();
        })
        .catch(() => {});
    }

    // Background public osu.ppy.sh profile, beatmap & online Top-50 leaderboard fetch!
    osuOnlineData = null;
    fetch(`/api/osu-online?path=${encodeURIComponent(targetPath)}`)
      .then((r) => r.json())
      .then(async (online) => {
        if (!online || !selectedReplay || selectedReplay.filePath !== targetPath) return;
        osuOnlineData = online;
        const urls = [];
        if (online.player?.avatarUrl) urls.push(online.player.avatarUrl);
        for (const s of (online.onlineScores || []).slice(0, 50)) {
          if (s.avatarUrl) urls.push(s.avatarUrl);
        }
        await Promise.all(
          urls.map(async (u) => {
            if (!osuAvatarCache.has(u)) {
              const im = await loadImg(u);
              if (im) osuAvatarCache.set(u, im);
            }
          })
        );
        if (selectedReplay && selectedReplay.filePath === targetPath) drawPreviewFrame();
      })
      .catch(() => {});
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
  const aud = $("pvAudio");
  if (pvPlaying) {
    ensureAudioCtx();
    pvLastSoundHitIdx = findHitIndex(simData.hitResults || [], pvCurMapMs);
    if (aud && simData.meta?.hasAudio) {
      syncAudioParams();
      try { aud.currentTime = Math.max(0, pvCurMapMs / 1000); } catch {}
      aud.play().catch(() => {});
    }
    pvLastRaf = performance.now();
    pvRafId = requestAnimationFrame(previewTick);
  } else {
    cancelAnimationFrame(pvRafId);
    if (aud) aud.pause();
  }
}

function stopPreviewPlayback() {
  pvPlaying = false;
  cancelAnimationFrame(pvRafId);
  const aud = $("pvAudio");
  if (aud) aud.pause();
  $("btnPvPlay").innerHTML = "&#9654; Плей";
}

function previewTick(now) {
  if (!pvPlaying || !simData) return;
  const dt = Math.min(50, now - pvLastRaf);
  pvLastRaf = now;
  const clockRate = simData.meta?.clockRate || 1.0;
  const aud = $("pvAudio");
  if (aud && simData.meta?.hasAudio && !aud.paused && aud.readyState >= 2) {
    pvCurMapMs = aud.currentTime * 1000;
  } else {
    pvCurMapMs += dt * clockRate * pvSpeed;
  }

  // Trigger crisp low-latency skin hitsounds as objects are hit!
  const hits = simData.hitResults || [];
  const curIdx = findHitIndex(hits, pvCurMapMs);
  if (curIdx > pvLastSoundHitIdx && curIdx - pvLastSoundHitIdx <= 4) {
    for (let k = pvLastSoundHitIdx + 1; k <= curIdx; k++) {
      const hr = hits[k];
      if (hr.res > 0) playSkinSound(skinHitBuf, 0.58);
      else if (k > 0 && hits[k - 1].combo >= 15) playSkinSound(skinMissBuf, 0.72);
    }
  }
  pvLastSoundHitIdx = curIdx;

  const end = simData.meta?.mapEnd || 60000;
  const start = simData.meta?.mapStart || 0;
  if (pvCurMapMs > end + 800) {
    pvCurMapMs = start;
    pvLastSoundHitIdx = -1;
    if (aud && simData.meta?.hasAudio) {
      try { aud.currentTime = start / 1000; } catch {}
    }
    resetPvAnim();
  }

  $("pvScrub").value = String((pvCurMapMs / 1000).toFixed(2));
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

  // 2. Exact osu! Playfield Transform (512x384 with exact osu! vertical offset!)
  const pfScale = (H * 0.80) / 384;
  const pfW = 512 * pfScale;
  const pfH = 384 * pfScale;
  const pfX = (W - pfW) / 2;
  const pfY = (H - pfH) / 2 + 8 * pfScale;

  const hasSkinBorderDrawn = Boolean(o.showSkinBorder && skinImages["scorebar-bg"]);
  if (hasSkinBorderDrawn) {
    ctx.drawImage(skinImages["scorebar-bg"], 0, 0, W, H);
  }

  function evalSliderPos(pts, slides, u) {
    const total = Math.max(1, slides || 1);
    const raw = Math.max(0, Math.min(total, u * total));
    const idx = Math.min(total - 1, Math.floor(raw));
    let lu = raw - idx;
    if (idx % 2 === 1) lu = 1 - lu;
    const f = lu * (pts.length - 1);
    const i0 = Math.min(pts.length - 2, Math.max(0, Math.floor(f)));
    const fr = f - i0;
    return [
      pts[i0][0] + (pts[i0 + 1][0] - pts[i0][0]) * fr,
      pts[i0][1] + (pts[i0 + 1][1] - pts[i0][1]) * fr,
    ];
  }

  // 3. Authentic Rewind-style .osu Playfield: Tinted Skin HitCircles + Real ApproachCircle + Skin.ini Sliders + FollowPoints!
  const preempt = meta.preempt || 600;
  const fadeInMs = Math.min(400, preempt * 0.65);
  const radiusPx = (meta.radius || 36) * pfScale;
  const colors = skinInfo.colors && skinInfo.colors.length ? skinInfo.colors : [[255, 192, 0]];
  const sbCol = skinInfo.sliderBorder || [255, 255, 255];
  const stCol = skinInfo.sliderTrackOverride;
  const objs = simData.hitObjects || [];
  let comboColorIdx = 0;

  const visible = [];
  for (let i = 0; i < objs.length; i++) {
    const ob = objs[i];
    if (ob.nc && i > 0) comboColorIdx = (comboColorIdx + 1) % colors.length;
    if (ob.t > mapMs + preempt) break;
    if (ob.e + 220 >= mapMs) {
      visible.push({ ob, idx: i, colIdx: comboColorIdx, col: colors[comboColorIdx] });
    }
  }

  // 3a. Follow Points between consecutive same-combo objects (uses skin followpoint.png if present!)
  for (let i = 0; i < visible.length - 1; i++) {
    const a = visible[i].ob;
    const b = visible[i + 1].ob;
    if (b.nc || a.k === "p" || b.k === "p") continue;
    const ax = (a.k === "s" && a.pts?.length ? a.pts[a.pts.length - 1][0] : a.x);
    const ay = (a.k === "s" && a.pts?.length ? a.pts[a.pts.length - 1][1] : a.y);
    const dx = b.x - ax, dy = b.y - ay;
    const dist = Math.hypot(dx, dy);
    if (dist < 44) continue;
    const dtB = b.t - mapMs;
    if (dtB <= 0 || dtB > preempt) continue;
    const ang = Math.atan2(dy, dx);
    const fa = Math.min(0.62, (1 - dtB / preempt) * 0.72);
    ctx.save();
    ctx.globalAlpha = fa;
    const dots = Math.min(10, Math.max(2, Math.floor((dist - 64) / 32)));
    for (let d = 1; d <= dots; d++) {
      const u = 0.12 + (d / (dots + 1)) * 0.76;
      const fx = pfX + (ax + dx * u) * pfScale;
      const fy = pfY + (ay + dy * u) * pfScale;
      if (skinImages.followpoint) {
        const fw = 12 * pfScale;
        const fh = fw * (skinImages.followpoint.height / Math.max(1, skinImages.followpoint.width));
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(ang);
        ctx.drawImage(skinImages.followpoint, -fw / 2, -fh / 2, fw, fh);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(fx, fy, 2.2 * S, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3b. Draw visible hitobjects back-to-front with authentic osu! fade-in & hit-expand fade-out!
  for (let i = visible.length - 1; i >= 0; i--) {
    const { ob, colIdx, col } = visible[i];
    const cx = pfX + ob.x * pfScale;
    const cy = pfY + ob.y * pfScale;
    const dt = ob.t - mapMs;
    let alpha = 1;
    let expand = 1;
    if (dt > 0) {
      const elapsedIn = preempt - dt;
      alpha = Math.max(0, Math.min(1, elapsedIn / fadeInMs));
    } else if (mapMs > ob.e) {
      const after = (mapMs - ob.e) / 210;
      alpha = Math.max(0, 1 - after);
      if (ob.k === "c") expand = 1 + after * 0.36;
    }
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Smooth curved slider body using Skin.ini SliderBorder & SliderTrackOverride!
    if (ob.k === "s" && ob.pts && ob.pts.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pfX + ob.pts[0][0] * pfScale, pfY + ob.pts[0][1] * pfScale);
      for (let j = 1; j < ob.pts.length; j++) {
        ctx.lineTo(pfX + ob.pts[j][0] * pfScale, pfY + ob.pts[j][1] * pfScale);
      }
      ctx.strokeStyle = `rgba(${sbCol[0]},${sbCol[1]},${sbCol[2]},0.88)`;
      ctx.lineWidth = radiusPx * 1.92;
      ctx.stroke();
      if (stCol) {
        ctx.strokeStyle = `rgba(${stCol[0]},${stCol[1]},${stCol[2]},0.76)`;
      } else if (o.useSkinColors) {
        ctx.strokeStyle = `rgba(${Math.round(col[0] * 0.20)},${Math.round(col[1] * 0.20)},${Math.round(col[2] * 0.20)},0.78)`;
      } else {
        ctx.strokeStyle = "rgba(12,14,18,0.82)";
      }
      ctx.lineWidth = radiusPx * 1.66;
      ctx.stroke();

      // Reverse arrow on repeat sliders (uses skin reversearrow.png if present!)
      if ((ob.sl || 1) > 1) {
        const tail = ob.pts[ob.pts.length - 1];
        const prev = ob.pts[ob.pts.length - 2];
        const ang = Math.atan2(prev[1] - tail[1], prev[0] - tail[0]);
        ctx.save();
        ctx.translate(pfX + tail[0] * pfScale, pfY + tail[1] * pfScale);
        ctx.rotate(ang);
        if (skinImages.reversearrow) {
          const rs = radiusPx * 1.35;
          ctx.drawImage(skinImages.reversearrow, -rs / 2, -rs / 2, rs, rs);
        } else {
          ctx.strokeStyle = "rgba(255,255,255,0.88)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-radiusPx * 0.25, -radiusPx * 0.26);
          ctx.lineTo(radiusPx * 0.26, 0);
          ctx.lineTo(-radiusPx * 0.25, radiusPx * 0.26);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Hitcircle head with TINTED skin sprite!
    const showHead = ob.k !== "s" || mapMs <= ob.t + 65;
    if (showHead) {
      const drawSize = radiusPx * 2.08 * expand;
      const hcSprite = (o.useSkinColors && tintedHitCircles[colIdx]) ? tintedHitCircles[colIdx] : skinImages.hitcircle;
      if (hcSprite) {
        ctx.drawImage(hcSprite, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx * expand, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.78)`;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#FFFFFF";
        ctx.stroke();
      }
      if (skinImages.hitcircleoverlay) {
        ctx.drawImage(skinImages.hitcircleoverlay, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
      }

      // Real Skin Combo Digits (default-0..9.png)
      if (mapMs <= ob.t + 20) {
        const numStr = String(ob.n || 1);
        const hasSkinDigits = [...numStr].every((d) => Boolean(skinImages[`d${d}`]));
        if (hasSkinDigits) {
          const dh = radiusPx * 0.86;
          const widths = [...numStr].map((d) => {
            const im = skinImages[`d${d}`];
            return dh * (im.width / Math.max(1, im.height));
          });
          const overlap = (skinInfo.hitCircleOverlap || 0) * pfScale * 0.42;
          const totW = widths.reduce((a, b) => a + b, 0) - overlap * (numStr.length - 1);
          let dx = cx - totW / 2;
          for (let k = 0; k < numStr.length; k++) {
            const im = skinImages[`d${numStr[k]}`];
            ctx.drawImage(im, dx, cy - dh / 2, widths[k], dh);
            dx += widths[k] - overlap;
          }
        } else {
          ctx.fillStyle = "#FFFFFF";
          ctx.font = `700 ${Math.round(radiusPx * 0.76)}px "Segoe UI", sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(numStr, cx, cy + 1);
        }
      }
    }

    // Moving Slider Ball + Follow Circle while slider is active
    if (ob.k === "s" && ob.pts && ob.pts.length > 1 && mapMs >= ob.t && mapMs <= ob.e) {
      const u = (mapMs - ob.t) / Math.max(1, ob.e - ob.t);
      const [bx, by] = evalSliderPos(ob.pts, ob.sl, u);
      const sbx = pfX + bx * pfScale;
      const sby = pfY + by * pfScale;
      const fcSize = radiusPx * 3.8;
      if (skinImages.sliderfollowcircle) {
        ctx.drawImage(skinImages.sliderfollowcircle, sbx - fcSize / 2, sby - fcSize / 2, fcSize, fcSize);
      } else {
        ctx.beginPath();
        ctx.arc(sbx, sby, radiusPx * 1.65, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      const bSize = radiusPx * 1.95;
      if (skinImages.sliderb0) {
        ctx.drawImage(skinImages.sliderb0, sbx - bSize / 2, sby - bSize / 2, bSize, bSize);
      } else {
        ctx.beginPath();
        ctx.arc(sbx, sby, radiusPx * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3.2;
        ctx.stroke();
      }
    }

    // Real Tinted Skin ApproachCircle (identical to Rewind / osu!!)
    if (dt > 0 && dt <= preempt) {
      const apScale = 1 + (dt / preempt) * 2.8;
      const apSprite = (o.useSkinColors && tintedApproachCircles[colIdx]) ? tintedApproachCircles[colIdx] : skinImages.approachcircle;
      if (apSprite) {
        const apDraw = radiusPx * 2.08 * apScale;
        ctx.drawImage(apSprite, cx - apDraw / 2, cy - apDraw / 2, apDraw, apDraw);
      } else {
        ctx.strokeStyle = o.useSkinColors ? `rgba(${col[0]},${col[1]},${col[2]},0.84)` : "rgba(255,255,255,0.75)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx * apScale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3c. Rewind-style Hit Judgement Pops (100 / 50 / Miss)
  const hitsAll = simData.hitResults || [];
  const curHitIdx = findHitIndex(hitsAll, mapMs);
  for (let i = curHitIdx; i >= 0 && i > curHitIdx - 12; i--) {
    const hr = hitsAll[i];
    const age = mapMs - hr.t;
    if (age > 420 || age < 0) break;
    if (hr.res === 300) continue;
    const ob = objs[i];
    if (!ob) continue;
    const jx = pfX + ob.x * pfScale;
    const jy = pfY + ob.y * pfScale;
    const a = Math.max(0, 1 - age / 420);
    const sc = 0.85 + Math.min(1, age / 90) * 0.22;
    ctx.save();
    ctx.globalAlpha = a;
    const spKey = hr.res === 100 ? "hit100" : hr.res === 50 ? "hit50" : "hit0";
    const spImg = skinImages[spKey];
    if (spImg) {
      const jh = radiusPx * 1.12 * sc;
      const jw = jh * (spImg.width / Math.max(1, spImg.height));
      ctx.drawImage(spImg, jx - jw / 2, jy - jh / 2, jw, jh);
    } else {
      ctx.font = `700 ${Math.round(24 * S * sc)}px "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = hr.res === 100 ? "#6EE888" : hr.res === 50 ? "#F5C451" : "#F26B64";
      ctx.fillText(hr.res === 0 ? "✕" : String(hr.res), jx, jy);
    }
    ctx.restore();
  }

  // 4. Silky Linearly-Interpolated .osr Cursor + Dense 14-Step Smooth Trail!
  const curFrames = simData.previewCursor || [];
  function evalCursorAt(tMs) {
    if (!curFrames.length) return null;
    if (tMs <= curFrames[0][0]) return curFrames[0];
    const last = curFrames[curFrames.length - 1];
    if (tMs >= last[0]) return last;
    let lo = 0, hi = curFrames.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (curFrames[mid][0] <= tMs) lo = mid + 1;
      else hi = mid - 1;
    }
    const i0 = Math.max(0, lo - 1);
    const i1 = Math.min(curFrames.length - 1, lo);
    const a = curFrames[i0], b = curFrames[i1];
    if (b[0] <= a[0]) return a;
    const u = (tMs - a[0]) / (b[0] - a[0]);
    return [tMs, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3]];
  }

  if (curFrames.length) {
    const cf = evalCursorAt(mapMs);
    const pressed = Boolean(cf[3] & 15);
    const expandMul = (pressed && skinInfo.cursorExpand) ? 1.24 : 1.0;
    const baseCurSize = 44 * o.cursorScale * S * 1.38;

    // Dense 14-step smooth cursor trail (every 10ms backwards)
    for (let step = 14; step >= 1; step--) {
      const tf = evalCursorAt(mapMs - step * 9.5 * clockRate);
      if (!tf) continue;
      const frac = 1 - step / 15;
      const tx = pfX + tf[1] * pfScale;
      const ty = pfY + tf[2] * pfScale;
      ctx.save();
      ctx.globalAlpha = frac * frac * 0.55;
      if (o.useSkinCursor && skinImages.cursortrail) {
        const ts = baseCurSize * (0.62 + frac * 0.34);
        ctx.drawImage(skinImages.cursortrail, tx - ts / 2, ty - ts / 2, ts, ts);
      } else {
        ctx.beginPath();
        ctx.arc(tx, ty, baseCurSize * 0.26 * frac, 0, Math.PI * 2);
        ctx.fillStyle = "#FFD84D";
        ctx.fill();
      }
      ctx.restore();
    }

    const kx = pfX + cf[1] * pfScale;
    const ky = pfY + cf[2] * pfScale;
    const curSize = baseCurSize * expandMul;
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
  const score = cur ? (o.classicScore ? (cur.classicScore || cur.score) : cur.score) : 0;
  const acc = cur ? cur.acc : 100;
  const combo = cur ? cur.combo : 0;
  const ur = cur ? cur.ur : 0;
  const n300 = cur ? cur.n300 : 0;
  const n100 = cur ? cur.n100 : 0;
  const n50 = cur ? cur.n50 : 0;
  const nMiss = cur ? cur.nMiss : 0;
  const nSb = cur ? (cur.sb || 0) : 0;
  const pp = cur ? cur.pp : 0;
  const fcPp = cur ? cur.fcPp : (meta.fcFullPP || 0);
  const grade = computeGrade(n300, n100, n50, nMiss);

  let curBpm = simData.bpmPoints?.[0]?.bpm || 180;
  for (const bp of simData.bpmPoints || []) {
    if (bp.t <= mapMs) curBpm = bp.bpm;
    else break;
  }

  const progress = Math.max(0, Math.min(1, (mapMs - meta.mapStart) / Math.max(1, meta.mapEnd - meta.mapStart)));

  // Smooth fade-out after mapEnd (matches OverlayRender.cs Results Screen fade!)
  let hudFade = 1;
  if (o.showResultsScreen && meta.mapEnd > 0 && mapMs > meta.mapEnd + 220) {
    const u = Math.max(0, 1 - (mapMs - (meta.mapEnd + 220)) / 440);
    hudFade = u * u * (3 - 2 * u);
  }
  if (hudFade <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = hudFade;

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
      hp, score, acc, grade, combo, ur, n100, n50, nMiss, nSb, pp, fcPp, hitIdx,
    });
  } else {
    drawClassicHudCanvas(ctx, W, H, S, o, { score, acc, combo, ur, n100, n50, nMiss, pp, fcPp });
  }
  ctx.restore();
}

// Authentic cpol / odometer.js Per-Digit Vertical Rolling Drum for 60fps preview!
class OdometerCounter {
  constructor(decimals = 0, spaceGroups = false, rollDurSec = 0.20) {
    this.decimals = decimals;
    this.spaceGroups = spaceGroups;
    this.rollDurSec = rollDurSec;
    this.slots = new Map();
    this.lastScaled = null;
    this.placeCount = decimals + 1;
  }
  easeOut(t) {
    const u = 1 - Math.max(0, Math.min(1, t));
    return 1 - u * u * u;
  }
  update(val, dtSec, snap = false) {
    const mult = Math.pow(10, this.decimals);
    const scaled = Math.max(0, Math.round((val || 0) * mult));
    const minPlaces = this.decimals + 1;
    const digits = [];
    let tmp = scaled;
    do { digits.push(tmp % 10); tmp = Math.floor(tmp / 10); } while (tmp > 0 || digits.length < minPlaces);
    this.placeCount = digits.length;
    const first = this.lastScaled === null || snap;
    const dir = !first && scaled < this.lastScaled ? -1 : 1;
    this.lastScaled = scaled;
    for (let p = 0; p < digits.length; p++) {
      const nextD = digits[p];
      let sl = this.slots.get(p);
      if (!sl || first) {
        this.slots.set(p, { ribbon: [nextD], prog: 1, dir: 1, dur: this.rollDurSec });
      } else {
        const curT = sl.ribbon[sl.ribbon.length - 1];
        if (curT !== nextD) {
          const visIdx = sl.prog >= 1 ? sl.ribbon.length - 1 : Math.round(this.easeOut(sl.prog) * (sl.ribbon.length - 1));
          const startD = sl.ribbon[Math.max(0, Math.min(sl.ribbon.length - 1, visIdx))];
          if (startD === nextD) {
            sl.ribbon = [nextD]; sl.prog = 1;
          } else {
            const steps = dir > 0 ? (nextD - startD + 10) % 10 : (startD - nextD + 10) % 10;
            if (steps <= 3) {
              const r = [];
              for (let i = 0; i <= Math.max(1, steps); i++) r.push((startD + dir * i + 100) % 10);
              sl.ribbon = r;
            } else {
              sl.ribbon = [startD, (startD + dir * Math.floor(steps / 3) + 100) % 10, (startD + dir * Math.floor((steps * 2) / 3) + 100) % 10, nextD];
            }
            sl.dir = dir; sl.prog = 0; sl.dur = this.rollDurSec;
          }
        }
      }
    }
    if (!first) {
      for (const sl of this.slots.values()) {
        if (sl.prog < 1) sl.prog = Math.min(1, sl.prog + dtSec / Math.max(0.05, sl.dur));
      }
    }
  }
  digitAdv(ctx, d, px, baseAdv) {
    if (d === 1) return Math.max(ctx.measureText("1").width + px * 0.11, baseAdv * 0.72);
    return baseAdv;
  }
  slotAdv(ctx, sl, px, baseAdv) {
    if (!sl || !sl.ribbon || !sl.ribbon.length) return baseAdv;
    if (sl.prog >= 0.999 || sl.ribbon.length <= 1) return this.digitAdv(ctx, sl.ribbon[sl.ribbon.length - 1], px, baseAdv);
    const fIdx = this.easeOut(sl.prog) * (sl.ribbon.length - 1);
    const i0 = Math.max(0, Math.min(sl.ribbon.length - 1, Math.floor(fIdx)));
    const i1 = Math.min(sl.ribbon.length - 1, i0 + 1);
    const frac = fIdx - i0;
    const w0 = this.digitAdv(ctx, sl.ribbon[i0], px, baseAdv);
    const w1 = this.digitAdv(ctx, sl.ribbon[i1], px, baseAdv);
    return w0 + (w1 - w0) * frac;
  }
  draw(ctx, font, px, anchorX, cy, align, col, prefix = "", suffix = "") {
    ctx.save();
    ctx.font = font;
    ctx.textBaseline = "middle";
    const baseAdv = ctx.measureText("8").width + px * 0.05;
    const preW = prefix ? ctx.measureText(prefix).width + px * 0.14 : 0;
    const sufW = suffix ? ctx.measureText(suffix).width + px * 0.06 : 0;
    let totalW = preW + sufW;
    for (let p = this.placeCount - 1; p >= 0; p--) {
      totalW += this.slotAdv(ctx, this.slots.get(p), px, baseAdv);
      if (this.decimals > 0 && p === this.decimals) totalW += px * 0.25;
      else if (this.spaceGroups && p > this.decimals && (p - this.decimals) % 3 === 0) totalW += px * 0.25;
    }
    let x = align < 0 ? anchorX : (align > 0 ? anchorX - totalW : anchorX - totalW / 2);
    ctx.fillStyle = col;
    if (prefix) {
      ctx.textAlign = "left";
      ctx.fillText(prefix, x, cy);
      x += preW;
    }
    const clipH = px * 0.96, stepH = px * 1.10;
    ctx.textAlign = "center";
    for (let p = this.placeCount - 1; p >= 0; p--) {
      const sl = this.slots.get(p) || { ribbon: [0], prog: 1, dir: 1 };
      const digitW = this.slotAdv(ctx, sl, px, baseAdv);
      const cx = x + digitW / 2;
      if (sl.prog >= 0.999 || sl.ribbon.length <= 1) {
        ctx.fillText(String(sl.ribbon[sl.ribbon.length - 1]), cx, cy);
      } else {
        const fIdx = this.easeOut(sl.prog) * (sl.ribbon.length - 1);
        const i0 = Math.max(0, Math.min(sl.ribbon.length - 1, Math.floor(fIdx)));
        const i1 = Math.min(sl.ribbon.length - 1, i0 + 1);
        const frac = fIdx - i0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - px * 0.2, cy - clipH / 2, digitW + px * 0.4, clipH);
        ctx.clip();
        const prevA = ctx.globalAlpha;
        ctx.globalAlpha = prevA * (1 - frac * 0.35);
        ctx.fillText(String(sl.ribbon[i0]), cx, cy - sl.dir * frac * stepH);
        if (i1 !== i0) {
          ctx.globalAlpha = prevA * (0.65 + frac * 0.35);
          ctx.fillText(String(sl.ribbon[i1]), cx, cy + sl.dir * (1 - frac) * stepH);
        }
        ctx.restore();
      }
      x += digitW;
      if (this.decimals > 0 && p === this.decimals) {
        ctx.fillText(".", x + px * 0.125, cy);
        x += px * 0.25;
      } else if (this.spaceGroups && p > this.decimals && (p - this.decimals) % 3 === 0) {
        x += px * 0.25;
      }
    }
    if (suffix) {
      ctx.textAlign = "left";
      ctx.fillText(suffix, x + px * 0.06, cy);
    }
    ctx.restore();
    return totalW;
  }
}

function fmtCompactScore(sc) {
  if (sc >= 1000000) return (sc / 1000000).toFixed(1) + "M";
  if (sc >= 10000) return (sc / 1000).toFixed(1) + "K";
  return fmtScore(sc);
}

function modBadgeColor(m) {
  const u = String(m || "").toUpperCase();
  if (u === "HD") return [214, 174, 72];
  if (u === "HR") return [214, 92, 98];
  if (u === "DT") return [114, 128, 224];
  if (u === "NC") return [162, 108, 232];
  if (u === "EZ") return [96, 196, 120];
  if (u === "HT" || u === "NF") return [92, 168, 216];
  return [138, 146, 164];
}

let pvAnim = null;
let pvOdo = null;
let pvLbAnim = new Map();
function resetPvAnim() {
  pvAnim = null;
  pvOdo = {
    score: new OdometerCounter(0, true, 0.16),
    acc:   new OdometerCounter(2, false, 0.19),
    combo: new OdometerCounter(0, false, 0.14),
    ur:    new OdometerCounter(0, false, 0.22),
    pp:    new OdometerCounter(0, false, 0.21),
    fcPp:  new OdometerCounter(0, false, 0.21),
  };
  pvLbAnim = new Map();
}

function drawCpolHudCanvas(ctx, W, H, S, o, st) {
  const fontFam = `'Inter', "Segoe UI", sans-serif`;
  const dtSec = pvPlaying ? (1 / 60) : 0.016;
  const smooth = (c, t, spd) => {
    if (!pvPlaying) return t;
    const a = 1 - Math.exp(-dtSec * spd);
    return c + (t - c) * a;
  };
  const hasChoke = st.nMiss > 0 || (st.nSb || 0) > 0;
  const snap = !pvAnim || !pvPlaying;
  if (!pvOdo) resetPvAnim();
  if (snap) {
    pvAnim = {
      hp: st.hp, score: st.score, pp: st.pp, mean: 0,
      fcAlpha: hasChoke ? 1 : 0, lastCombo: st.combo, punch: 0,
    };
  } else {
    pvAnim.hp = smooth(pvAnim.hp, st.hp, 8.5);
    pvAnim.score = smooth(pvAnim.score, st.score, 8.5);
    pvAnim.pp = smooth(pvAnim.pp, st.pp, 8.5);
    pvAnim.fcAlpha = smooth(pvAnim.fcAlpha, hasChoke ? 1 : 0, 7.5);
    if (st.combo >= 100 && Math.floor(st.combo / 100) > Math.floor(pvAnim.lastCombo / 100)) pvAnim.punch = 1;
    else if (st.combo < pvAnim.lastCombo) pvAnim.punch = 0;
    pvAnim.lastCombo = st.combo;
    pvAnim.punch *= Math.exp(-dtSec * 9.5);
  }
  pvOdo.score.update(st.score, dtSec, snap);
  pvOdo.acc.update(st.acc, dtSec, snap);
  pvOdo.combo.update(st.combo, dtSec, snap);
  pvOdo.ur.update(Math.round(st.ur), dtSec, snap);
  pvOdo.pp.update(st.pp, dtSec, snap);
  pvOdo.fcPp.update(st.fcPp, dtSec, snap);

  // 0. Symmetrical Center-Shrinking Monochrome HP Bar right in the Top-Center space!
  const topCy = 28 * S;
  const hpHalf = 150 * S;
  const sideGap = 36 * S;
  if (o.showHpBar) {
    const cx0 = W / 2, bw = hpHalf * 2, bh = 7 * S, bx = cx0 - hpHalf, by = topCy - bh / 2;
    const hpCl = Math.max(0, Math.min(1, pvAnim.hp));
    ctx.save();
    ctx.strokeStyle = "rgba(224,232,244,0.36)";
    ctx.lineWidth = 1.4 * S;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx - 7 * S, topCy - 4.5 * S); ctx.lineTo(bx - 7 * S, topCy + 4.5 * S);
    ctx.moveTo(bx + bw + 7 * S, topCy - 4.5 * S); ctx.lineTo(bx + bw + 7 * S, topCy + 4.5 * S);
    ctx.stroke();

    rrect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = "rgba(8,9,13,0.58)";
    ctx.fill();

    if (hpCl > 0.008) {
      const fw = Math.max(bh, bw * hpCl);
      const fx = cx0 - fw / 2;
      const low = hpCl < 0.30;
      const lb = low ? Math.min(1, (0.30 - hpCl) / 0.22) : 0;
      const er = Math.round(206 + lb * 44), eg = Math.round(214 - lb * 108), eb = Math.round(228 - lb * 124);

      ctx.save();
      rrect(ctx, fx - 2 * S, by - 3 * S, fw + 4 * S, bh + 6 * S, (bh + 6 * S) / 2);
      ctx.fillStyle = `rgba(${er},${eg},${eb},${(0.18 + lb * 0.14).toFixed(2)})`;
      ctx.fill();
      ctx.restore();

      ctx.save();
      rrect(ctx, bx, by, bw, bh, bh / 2);
      ctx.clip();
      const gr = ctx.createLinearGradient(fx, 0, fx + fw, 0);
      gr.addColorStop(0, `rgba(${er},${eg},${eb},0.96)`);
      gr.addColorStop(0.5, "#FFFFFF");
      gr.addColorStop(1, `rgba(${er},${eg},${eb},0.96)`);
      rrect(ctx, fx, by, fw, bh, bh / 2);
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.restore();
    }
    rrect(ctx, bx, by, bw, bh, bh / 2);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const dr = 2.6 * S;
    ctx.fillStyle = "rgba(244,248,255,0.65)";
    ctx.beginPath();
    ctx.moveTo(cx0, by + bh + 2 * S);
    ctx.lineTo(cx0 + dr, by + bh + 2 * S + dr);
    ctx.lineTo(cx0, by + bh + 2 * S + dr * 2);
    ctx.lineTo(cx0 - dr, by + bh + 2 * S + dr);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 1. Minimal Ghost Top Telemetry: 100% symmetrically anchored OUTWARD from the centered HP bar!
  if (o.showTopBar || o.showScore) {
    const cx = W / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.2;
    ctx.textBaseline = "middle";

    if (o.showTopBar) {
      const leftAnchor = cx - hpHalf - sideGap;
      const bpmTxt = `${Math.round(st.curBpm)} bpm`;
      ctx.fillStyle = "rgba(232,238,248,0.85)";
      ctx.font = `500 ${Math.round(19 * S)}px ${fontFam}`;
      ctx.textAlign = "right";
      ctx.fillText(bpmTxt, leftAnchor, topCy);
      const bpmW = ctx.measureText(bpmTxt).width;

      ctx.fillStyle = "#F8FAFF";
      ctx.font = `700 ${Math.round(22 * S)}px ${fontFam}`;
      ctx.fillText(`★ ${Number(st.stars || 0).toFixed(2)}`, leftAnchor - bpmW - 22 * S, topCy);
    }

    if (o.showScore) {
      const rightAnchor = cx + hpHalf + sideGap;
      ctx.font = `700 ${Math.round(23 * S)}px ${fontFam}`;
      const maxScRef = Math.max(999999, simData.meta?.totalScore || 0);
      const scoreSlotW = Math.max(96 * S, ctx.measureText(fmtScore(maxScRef).replace(/1/g, "8")).width + 12 * S);
      ctx.font = `500 ${Math.round(19.5 * S)}px ${fontFam}`;
      const accSlotW = Math.max(78 * S, ctx.measureText("100.00%").width + 8 * S);

      pvOdo.score.draw(ctx, `700 ${Math.round(23 * S)}px ${fontFam}`, 23 * S, rightAnchor, topCy, -1, "#FAFCFF");
      const accL = rightAnchor + scoreSlotW + 20 * S;
      pvOdo.acc.draw(ctx, `500 ${Math.round(19.5 * S)}px ${fontFam}`, 19.5 * S, accL, topCy, -1, "rgba(236,242,250,0.92)", "", "%");
      ctx.fillStyle = gradeColor(st.grade);
      ctx.font = `700 ${Math.round(24 * S)}px ${fontFam}`;
      ctx.textAlign = "left";
      ctx.fillText(st.grade, accL + accSlotW + 16 * S, topCy);
    }
    ctx.restore();
  }

  // 2. Borderless Minimal Ghost Strain Graph (flush 18..312px right above Hit Counters & mid-left Leaderboard!)
  const colLeft = 18 * S, colRight = 312 * S, colW = colRight - colLeft;
  const lbTopY = H * 0.40;
  const hitBaseY = lbTopY - 54 * S;
  const strainH = 84 * S;
  const strainBottom = (o.showHitCounter ? hitBaseY : lbTopY) - 34 * S;
  const strainTop = strainBottom - strainH;
  const strainDrawn = Boolean(o.showStrainGraph && simData.aimStrains && simData.aimStrains.length > 1);
  if (strainDrawn) {
    const px = colLeft, py = strainTop, pw = colW, ph = strainH;
    const n = simData.aimStrains.length;
    const step = pw / (n - 1);
    const usableH = ph - 5 * S;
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
        lit ? "rgba(106,206,112,0.68)" : "rgba(106,206,112,0.20)");
      fillBand((i) => simData.readingStrains[i] + simData.speedStrains[i],
        lit ? "rgba(232,236,242,0.77)" : "rgba(232,236,242,0.21)");
      fillBand((i) => simData.readingStrains[i],
        lit ? "rgba(232,82,74,0.81)" : "rgba(232,82,74,0.21)");

      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const y = py + ph - (simData.readingStrains[i] + simData.speedStrains[i] + simData.aimStrains[i]) * usableH;
        if (i === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px + i * step, y);
      }
      ctx.strokeStyle = lit ? "rgba(152,245,156,0.94)" : "rgba(152,245,156,0.34)";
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

    ctx.strokeStyle = "rgba(255,255,255,0.84)";
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(splitX, py + 3 * S); ctx.lineTo(splitX, py + ph); ctx.stroke();

    const ly = py + ph + 13 * S;
    ctx.font = `500 ${Math.round(13 * S)}px ${fontFam}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const readW = 19 * S + ctx.measureText("reading").width;
    const legend = [
      [colLeft, "#6ACE70", "aim"],
      [colLeft + colW * 0.38, "#ECF0F6", "speed"],
      [colRight - readW, "#E8524A", "reading"],
    ];
    for (const [lx, col, txt] of legend) {
      rrect(ctx, lx, ly - 2.6 * S, 14 * S, 5.2 * S, 2.6 * S);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.fillStyle = "rgba(232,238,246,0.90)";
      ctx.fillText(txt, lx + 19 * S, ly);
    }
  }

  // 2b. Dedicated Hit Counter Row (100 / 50 / MISS / SB) — evenly aligned flush to 18..312px right above Leaderboard!
  if (o.showHitCounter) {
    const by = hitBaseY;
    const step = (colW - 36 * S) / 3;
    const cols = [
      ["100", st.n100, "#6EE888", colLeft + step * 0],
      ["50", st.n50, "#F5C451", colLeft + step * 1],
      ["MISS", st.nMiss, "#F26B64", colLeft + step * 2],
      ["SB", st.nSb || 0, "#D68CFF", colRight - 36 * S],
    ];
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.72)";
    ctx.shadowBlur = 3;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    cols.forEach(([lbl, val, col, cx0]) => {
      ctx.globalAlpha = val > 0 ? 0.96 : 0.54;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx0 + 2.8 * S, by + 4.5 * S, 2.8 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `600 ${Math.round(11.5 * S)}px ${fontFam}`;
      ctx.fillText(lbl, cx0 + 9 * S, by + 4.5 * S);
      ctx.fillStyle = "#F8FAFF";
      ctx.font = `700 ${Math.round(20 * S)}px ${fontFam}`;
      ctx.fillText(String(val), cx0, by + 24 * S);
    });
    ctx.restore();
  }

  // 2c. cpol-Style Animated Live Climbing Leaderboard (Separate Global vs Local modes!)
  const lbMode = o.leaderboardMode || (o.showRecords ? "global" : "off");
  if (lbMode !== "off") {
    const useLazerScale = Boolean(simData.meta?.isLazer) && !o.classicScore;
    const pNameLower = String(simData.meta?.player || "").toLowerCase();
    const pAvUrl = osuOnlineData?.player?.avatarUrl || "";
    const baseEntries = (lbMode === "global" && osuOnlineData?.onlineScores?.length)
      ? osuOnlineData.onlineScores.map((s) => ({
          id: s.id,
          player: s.player,
          score: useLazerScale ? s.score : s.classicScore,
          maxCombo: s.maxCombo,
          acc: s.acc,
          pp: s.pp,
          grade: s.grade,
          misses: s.misses,
          mods: s.mods || [],
          avatarUrl: s.avatarUrl || "",
          isCurrent: false,
        }))
      : (simData.localRecords || []).map((r, idx) => ({
          id: `loc_${idx}`,
          player: r.player,
          score: r.score,
          maxCombo: r.maxCombo,
          acc: r.acc,
          pp: 0,
          grade: r.grade || (r.acc >= 99.99 ? "SS" : r.acc >= 95 ? "S" : r.acc >= 88 ? "A" : "B"),
          misses: r.misses || 0,
          mods: Array.isArray(r.mods) ? r.mods : [],
          avatarUrl: String(r.player || "").toLowerCase() === pNameLower ? pAvUrl : "",
          isCurrent: false,
        }));

    if (baseEntries.length) {
      const curRow = {
        id: "__CURRENT__",
        player: simData.meta?.player || "You",
        score: Math.round(pvAnim.score),
        maxCombo: st.combo,
        acc: st.acc,
        pp: Math.round(pvAnim.pp),
        grade: st.grade,
        misses: st.nMiss,
        mods: cleanMods(simData.meta?.mods),
        avatarUrl: pAvUrl,
        isCurrent: true,
      };
      const all = [...baseEntries, curRow].sort((a, b) => (b.score - a.score) || ((b.isCurrent ? 1 : 0) - (a.isCurrent ? 1 : 0)));
      const curIdx = all.findIndex((x) => x.isCurrent);
      const maxVis = 7;
      let winStart = Math.max(0, curIdx - (maxVis - 1));
      const winEnd = Math.min(all.length - 1, winStart + maxVis - 1);
      if (winEnd - winStart + 1 < maxVis && winStart > 0) winStart = Math.max(0, winEnd - maxVis + 1);

      const topY = lbTopY;
      const rowH = 54 * S, rowStep = 58 * S, rowW = 312 * S;
      const drawList = [];
      for (let i = 0; i < all.length; i++) {
        const r = all[i];
        const inWin = i >= winStart && i <= winEnd;
        const slotRel = i - winStart;
        const targetY = topY + slotRel * rowStep;
        const targetA = inWin ? (r.isCurrent ? 1 : (slotRel === 0 && winStart > 0 ? 0.56 : 0.68)) : 0;
        let stAnim = pvLbAnim.get(r.id);
        if (!stAnim || snap) {
          stAnim = { y: targetY, a: targetA };
          pvLbAnim.set(r.id, stAnim);
        } else {
          stAnim.y = smooth(stAnim.y, targetY, 10.5);
          stAnim.a = smooth(stAnim.a, targetA, 9.5);
        }
        if (stAnim.a > 0.025) drawList.push({ r, rank: i + 1, y: stAnim.y, a: stAnim.a });
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, topY - 12 * S, 420 * S, maxVis * rowStep + 22 * S);
      ctx.clip();
      ctx.textBaseline = "middle";

      for (const pass of [0, 1]) {
        for (const item of drawList) {
          const { r, rank, y: ry, a } = item;
          if ((pass === 0 && r.isCurrent) || (pass === 1 && !r.isCurrent)) continue;
          ctx.save();
          ctx.globalAlpha *= a;

          if (r.isCurrent) {
            rrect(ctx, 0, ry + 2 * S, rowW + 8 * S, rowH - 4 * S, 8 * S);
            const gbg = ctx.createLinearGradient(0, 0, rowW + 10 * S, 0);
            gbg.addColorStop(0, "rgba(6,7,10,0.66)");
            gbg.addColorStop(1, "rgba(6,7,10,0.10)");
            ctx.fillStyle = gbg;
            ctx.fill();
            rrect(ctx, 0, ry + 10 * S, 4 * S, rowH - 20 * S, 2 * S);
            ctx.fillStyle = "#FCFDFD";
            ctx.fill();
          }

          ctx.fillStyle = r.isCurrent ? "#F8FAFF" : "#C6CCD6";
          ctx.textAlign = "center";
          ctx.font = `600 ${Math.round(14.5 * S)}px ${fontFam}`;
          ctx.fillText(String(rank), 22 * S, ry + rowH / 2);

          const avSz = 42 * S, avX = 42 * S, avY = ry + (rowH - avSz) / 2;
          const avImg = r.avatarUrl ? osuAvatarCache.get(r.avatarUrl) : null;
          ctx.save();
          rrect(ctx, avX, avY, avSz, avSz, 7 * S);
          ctx.clip();
          if (avImg) {
            ctx.globalAlpha *= r.isCurrent ? 1 : 0.78;
            ctx.drawImage(avImg, avX, avY, avSz, avSz);
          } else {
            ctx.fillStyle = "rgba(38,42,52,0.72)";
            ctx.fillRect(avX, avY, avSz, avSz);
          }
          ctx.restore();

          const rawGr = r.grade || "S";
          const gr = (rawGr === "X" || rawGr === "XH") ? "SS" : (rawGr === "SH" ? "S" : rawGr);
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.9)";
          ctx.shadowBlur = 4;
          ctx.fillStyle = (rawGr === "XH" || rawGr === "SH") ? "#E0E8F6" : gradeColor(gr);
          ctx.textAlign = "right";
          ctx.font = `700 ${Math.round((gr.length > 1 ? 13.5 : 16) * S)}px ${fontFam}`;
          ctx.fillText(gr, avX + avSz - 2.5 * S, avY + avSz - 6.5 * S);
          ctx.restore();

          const tx = avX + avSz + 10 * S, topY1 = ry + 15.5 * S, botY1 = ry + 37.5 * S, rEdge = rowW - 6 * S;
          ctx.fillStyle = r.isCurrent ? "#FFFFFF" : "#DAE0EA";
          ctx.textAlign = "left";
          ctx.font = `${r.isCurrent ? 600 : 500} ${Math.round(15.5 * S)}px ${fontFam}`;
          ctx.fillText((r.player || "Player").slice(0, 13), tx, topY1);

          ctx.fillStyle = r.isCurrent ? "#E0E6F0" : "#ACB2BE";
          ctx.font = `500 ${Math.round(14 * S)}px ${fontFam}`;
          ctx.fillText(fmtCompactScore(r.score), tx, botY1);

          const cbRight = rEdge - 72 * S;
          ctx.textAlign = "right";
          if (r.misses > 0) {
            ctx.fillStyle = "#E05C5C";
            ctx.font = `600 ${Math.round(13.5 * S)}px ${fontFam}`;
            const mStr = String(r.misses);
            ctx.fillText(mStr, cbRight, botY1);
            const mW = ctx.measureText(mStr).width;
            ctx.fillStyle = r.isCurrent ? "#E0E6F0" : "#ACB2BE";
            ctx.font = `500 ${Math.round(14 * S)}px ${fontFam}`;
            ctx.fillText(`${r.maxCombo}x`, cbRight - mW - 6 * S, botY1);
          } else {
            ctx.fillText(`${r.maxCombo}x`, cbRight, botY1);
          }

          if (r.pp > 0 || r.isCurrent) {
            ctx.fillStyle = r.isCurrent ? "#FFFFFF" : "#DAE0EA";
            ctx.font = `700 ${Math.round(16.5 * S)}px ${fontFam}`;
            ctx.fillText(`${fmtScore(r.pp)}pp`, rEdge, topY1);
          }
          ctx.fillStyle = r.isCurrent ? "#E0E6F0" : "#ACB2BE";
          ctx.font = `500 ${Math.round(13.5 * S)}px ${fontFam}`;
          ctx.fillText(`${Number(r.acc || 0).toFixed(2)}%`, rEdge, botY1);

          const modList = (r.mods || []).slice(0, 4);
          const mSz = 24 * S, mStep = mSz * 0.74, mRad = mSz * 0.24;
          const mTop = ry + (rowH - mSz) / 2;
          modList.forEach((m, mi) => {
            const [mr, mg, mb] = modBadgeColor(m);
            const mx = rowW + 10 * S + mi * mStep;
            const u = String(m || "").toUpperCase();
            if (mi > 0) {
              rrect(ctx, mx - mSz * 0.08, mTop + mSz * 0.06, mSz, mSz, mRad);
              ctx.fillStyle = "rgba(0,0,0,0.56)";
              ctx.fill();
            }
            rrect(ctx, mx, mTop, mSz, mSz, mRad);
            ctx.fillStyle = `rgba(${Math.round(mr * 0.36)},${Math.round(mg * 0.36)},${Math.round(mb * 0.36)},${r.isCurrent ? 0.90 : 0.80})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(${mr},${mg},${mb},${r.isCurrent ? 0.86 : 0.72})`;
            ctx.lineWidth = 1.1;
            ctx.stroke();

            const icx = mx + mSz / 2, icy = mTop + mSz / 2, r0 = mSz * 0.28;
            const fg = `rgb(${Math.min(255, mr + 95)},${Math.min(255, mg + 95)},${Math.min(255, mb + 95)})`;
            ctx.save();
            ctx.strokeStyle = fg; ctx.fillStyle = fg; ctx.lineWidth = Math.max(1.4, mSz * 0.085);
            ctx.lineCap = "round"; ctx.lineJoin = "round";
            if (u === "DT") {
              ctx.beginPath(); ctx.moveTo(icx - r0 * 0.95, icy - r0 * 0.72); ctx.lineTo(icx + r0 * 0.02, icy); ctx.lineTo(icx - r0 * 0.95, icy + r0 * 0.72); ctx.fill();
              ctx.beginPath(); ctx.moveTo(icx - r0 * 0.02, icy - r0 * 0.72); ctx.lineTo(icx + r0 * 0.95, icy); ctx.lineTo(icx - r0 * 0.02, icy + r0 * 0.72); ctx.fill();
            } else if (u === "HR") {
              ctx.beginPath();
              ctx.moveTo(icx - r0 * 0.72, icy + r0 * 0.45); ctx.lineTo(icx - r0 * 0.72, icy - r0 * 0.78);
              ctx.lineTo(icx - r0 * 0.18, icy - r0 * 0.12); ctx.lineTo(icx + r0 * 0.18, icy - r0 * 0.12);
              ctx.lineTo(icx + r0 * 0.72, icy - r0 * 0.78); ctx.lineTo(icx + r0 * 0.72, icy + r0 * 0.45);
              ctx.stroke();
              ctx.beginPath(); ctx.moveTo(icx - r0 * 0.58, icy + r0 * 0.65); ctx.lineTo(icx + r0 * 0.58, icy + r0 * 0.65); ctx.stroke();
            } else if (u === "HD") {
              ctx.beginPath(); ctx.ellipse(icx, icy, r0 * 0.9, r0 * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath(); ctx.arc(icx, icy, r0 * 0.24, 0, Math.PI * 2); ctx.fill();
              ctx.beginPath(); ctx.moveTo(icx - r0 * 0.72, icy + r0 * 0.72); ctx.lineTo(icx + r0 * 0.72, icy - r0 * 0.72); ctx.stroke();
            } else if (u === "NC") {
              ctx.beginPath();
              ctx.moveTo(icx - r0 * 0.45, icy + r0 * 0.45); ctx.lineTo(icx - r0 * 0.45, icy - r0 * 0.65);
              ctx.lineTo(icx + r0 * 0.55, icy - r0 * 0.80); ctx.lineTo(icx + r0 * 0.55, icy + r0 * 0.25);
              ctx.stroke();
              ctx.beginPath(); ctx.arc(icx - r0 * 0.55, icy + r0 * 0.42, r0 * 0.26, 0, Math.PI * 2); ctx.fill();
              ctx.beginPath(); ctx.arc(icx + r0 * 0.42, icy + r0 * 0.22, r0 * 0.26, 0, Math.PI * 2); ctx.fill();
            } else {
              ctx.beginPath(); ctx.arc(icx, icy, r0 * 0.58, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.restore();
          });
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  // 3. Snappy Right Key Tap Visualizer + Live BPM
  if (o.showKeyOverlay) {
    const laneW = 248 * S, laneH = 38 * S, gap = 10 * S;
    const rightEdge = W - 78 * S, laneX = rightEdge - laneW;
    const topY = H * 0.45;
    const winMs = 1050 * st.clockRate;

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
        let bw = Math.max(11 * S, xR - xL);
        xL = xR - bw;
        if (xL < laneX) { bw -= (laneX - xL); xL = laneX; }
        if (bw < 3) continue;
        const norm = Math.max(0, Math.min(1, (xR - laneX) / laneW));
        const tf = norm < 0.55 ? norm / 0.55 : 1;
        const a = tf * tf * (3 - 2 * tf) * 0.72;
        rrect(ctx, xL, ly + 3 * S, bw, laneH - 6 * S, 6 * S);
        ctx.fillStyle = `rgba(206,216,232,${a.toFixed(2)})`;
        ctx.fill();
      }

      const barX = laneX + laneW + 8 * S, barW = 6 * S;
      rrect(ctx, barX, ly + 3 * S, barW, laneH - 6 * S, barW / 2);
      ctx.fillStyle = kb.held ? "#FFFFFF" : "rgba(208,216,228,0.52)";
      ctx.fill();

      if (o.showTapBpm && kb.bpm >= 25) {
        ctx.font = `700 ${Math.round(16.5 * S)}px ${fontFam}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(0,0,0,0.72)";
        ctx.fillText(`${Math.round(kb.bpm)}bpm`, laneX + laneW - 7 * S, ly + laneH / 2 + 1);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(`${Math.round(kb.bpm)}bpm`, laneX + laneW - 8 * S, ly + laneH / 2);
      }

      const tx = barX + barW + 10 * S;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${Math.round(15.5 * S)}px ${fontFam}`;
      ctx.fillStyle = "#F6F8FC";
      ctx.fillText(String(kb.count), tx, ly + 11.5 * S);
      ctx.font = `400 ${Math.round(13.5 * S)}px ${fontFam}`;
      ctx.fillStyle = "rgba(200,208,220,0.82)";
      ctx.fillText(lbl, tx, ly + 28 * S);
    };

    drawLane(simData.k1Events || [], topY, "k1");
    drawLane(simData.k2Events || [], topY + laneH + gap, "k2");
  }

  // 4. Minimal Ghost Bottom Bar (FIXED position, FC PP shown ONLY after a miss or SB!)
  const cx = W / 2;
  const baseY = H - 36 * S;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.2;
  ctx.textBaseline = "middle";

  if (o.showCombo) {
    const cSz = 30 * S * (1 + pvAnim.punch * 0.14);
    pvOdo.combo.draw(ctx, `700 ${Math.round(cSz)}px ${fontFam}`, cSz, cx - 188 * S, baseY, 1, "#FAFCFF", "", "x");
  }

  if (o.showPP || o.showFcPP) {
    const px = cx + 188 * S;
    const showFcNow = o.showFcPP && pvAnim.fcAlpha > 0.02;
    if (o.showPP && showFcNow) {
      const ppW = pvOdo.pp.draw(ctx, `700 ${Math.round(28 * S)}px ${fontFam}`, 28 * S, px, baseY, -1, "#FAFCFF");
      pvOdo.fcPp.draw(ctx, `500 ${Math.round(18.5 * S)}px ${fontFam}`, 18.5 * S, px + ppW + 9 * S, baseY + 3 * S, -1,
        `rgba(212,220,234,${(0.77 * pvAnim.fcAlpha).toFixed(2)})`, "/", "pp");
    } else if (o.showPP) {
      pvOdo.pp.draw(ctx, `700 ${Math.round(28 * S)}px ${fontFam}`, 28 * S, px, baseY, -1, "#FAFCFF", "", "pp");
    } else if (showFcNow) {
      pvOdo.fcPp.draw(ctx, `700 ${Math.round(26 * S)}px ${fontFam}`, 26 * S, px, baseY, -1,
        `rgba(250,252,255,${pvAnim.fcAlpha.toFixed(2)})`, "", "pp");
    }
  }

  if (o.showUR) {
    const urTop = H - 72 * S;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(208,218,232,0.78)";
    ctx.font = `600 ${Math.round(11.5 * S)}px ${fontFam}`;
    ctx.fillText("UR", cx, urTop + 5 * S);
    pvOdo.ur.draw(ctx, `700 ${Math.round(19.5 * S)}px ${fontFam}`, 19.5 * S, cx, urTop + 23 * S, 0, "#FAFCFF");
  }
  ctx.restore();

  if (o.showHitError) {
    const barW = 300 * S, barH = 5.5 * S, bx = cx - barW / 2, by = H - 34 * S;
    const w50 = Math.max(40, simData.meta.w50 || 120);
    const w100 = Math.max(20, simData.meta.w100 || 80);
    const w300 = Math.max(10, simData.meta.w300 || 35);

    rrect(ctx, bx, by, barW, barH, barH / 2);
    ctx.fillStyle = "rgba(242,201,76,0.92)";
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
      ctx.fillRect(tx - 1.2 * S, by - 5.5 * S, 2.4 * S, barH + 11 * S);
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(cx - 1.2 * S, by - 6 * S, 2.4 * S, barH + 12 * S);

    const tMean = meanCnt > 0 ? Math.max(-1, Math.min(1, (meanSum / meanCnt) / w50)) : 0;
    pvAnim.mean = smooth(pvAnim.mean, tMean, 9);
    const px = cx + pvAnim.mean * (barW / 2);
    ctx.beginPath();
    ctx.moveTo(px, by + barH + 3 * S);
    ctx.lineTo(px - 5.5 * S, by + barH + 11 * S);
    ctx.lineTo(px + 5.5 * S, by + barH + 11 * S);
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
  const encLabel = o.encoder === "h264_nvenc" ? "NVENC" : o.encoder === "hevc_nvenc" ? "HEVC" : "x264";
  const mbTxt = o.motionBlur ? ` · MB ${o.mbMultiplier}x` : "";
  const el = $("pvSpecLine");
  if (el) el.textContent = `${o.width}×${o.height} · ${o.fps}fps · ${encLabel} CQ${o.quality}${mbTxt}`;
}

function bindPreviewInteractions() {
  document.querySelectorAll(".settings-body input, .settings-body select").forEach((el) => {
    const onChange = () => {
      $("pvEngineImg").hidden = true;
      updateStaticIndicators();
      if (el.id === "optSkin") {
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

  // Leaderboard Mode Pill (global / local / off)
  const lbModePill = $("leaderboardModePill");
  if (lbModePill) {
    lbModePill.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        leaderboardMode = btn.dataset.lb;
        lbModePill.querySelectorAll("button").forEach((b) => {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        pvLbAnim = new Map();
        $("pvEngineImg").hidden = true;
        drawPreviewFrame();
      });
    });
  }

  // Rewind-style transport: Play/Pause, -5s/+5s, Speed, Inline Preview Volume Slider, Mute, Scrub & Hotkeys!
  try {
    const savedV = Number(localStorage.getItem("ors.pvVol"));
    if (Number.isFinite(savedV) && savedV >= 0 && savedV <= 100) {
      pvVolume = savedV / 100;
      $("pvVolSlider").value = String(savedV);
      $("pvVolVal").textContent = `${savedV}%`;
    }
  } catch {}
  $("pvVolSlider").addEventListener("input", () => {
    const v = Number($("pvVolSlider").value);
    pvVolume = v / 100;
    pvMuted = v === 0;
    $("icoVolOn").hidden = pvMuted;
    $("icoVolOff").hidden = !pvMuted;
    $("pvVolVal").textContent = `${v}%`;
    try { localStorage.setItem("ors.pvVol", String(v)); } catch {}
    syncAudioParams();
  });

  $("btnPvPlay").addEventListener("click", (e) => { e.currentTarget.blur(); togglePreviewPlayback(); });
  $("btnPvBack5").addEventListener("click", (e) => { e.currentTarget.blur(); seekPreviewTo(pvCurMapMs - 5000); });
  $("btnPvFwd5").addEventListener("click", (e) => { e.currentTarget.blur(); seekPreviewTo(pvCurMapMs + 5000); });
  $("btnPvMute").addEventListener("click", (e) => {
    e.currentTarget.blur();
    pvMuted = !pvMuted;
    $("icoVolOn").hidden = pvMuted;
    $("icoVolOff").hidden = !pvMuted;
    syncAudioParams();
  });
  $("pvSpeedPill").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.blur();
      pvSpeed = Number(btn.dataset.spd) || 1.0;
      $("pvSpeedPill").querySelectorAll("button").forEach((b) => {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      syncAudioParams();
    });
  });
  $("pvScrub").addEventListener("input", () => {
    $("pvEngineImg").hidden = true;
    seekPreviewTo(Number($("pvScrub").value) * 1000);
  });
  $("pvScrub").addEventListener("change", (e) => e.currentTarget.blur());
  $("pvVolSlider").addEventListener("change", (e) => e.currentTarget.blur());

  // 100% reliable Space / Arrow hotkeys (blurs focused buttons so Space NEVER double-triggers click!)
  window.addEventListener("keydown", (e) => {
    const ae = document.activeElement;
    const tag = (ae && ae.tagName) || "";
    const isText = (tag === "INPUT" && ae.type !== "range" && ae.type !== "checkbox") || tag === "TEXTAREA" || tag === "SELECT";
    if (isText) return;
    if (e.code === "Space" && simData) {
      e.preventDefault();
      e.stopPropagation();
      if (ae && typeof ae.blur === "function") ae.blur();
      togglePreviewPlayback();
    } else if (e.code === "ArrowLeft" && simData) {
      e.preventDefault();
      seekPreviewTo(pvCurMapMs - 5000);
    } else if (e.code === "ArrowRight" && simData) {
      e.preventDefault();
      seekPreviewTo(pvCurMapMs + 5000);
    }
  }, true);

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
    showIntroCard: $("optShowIntroCard").checked,
    ignoreFails: $("optIgnoreFails").checked,

    skin: $("optSkin").value,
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
    leaderboardMode,
    showRecords: leaderboardMode !== "off",
    showMods: $("optShowMods").checked,
    showSkinBorder: $("optShowSkinBorder").checked,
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
  setChk("optShowIntroCard", p.showIntroCard);
  setChk("optIgnoreFails", p.ignoreFails);

  if (p.skin) setVal("optSkin", p.skin);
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
  if (p.leaderboardMode === "global" || p.leaderboardMode === "local" || p.leaderboardMode === "off") {
    leaderboardMode = p.leaderboardMode;
  } else if (typeof p.showRecords === "boolean") {
    leaderboardMode = p.showRecords ? "global" : "off";
  }
  const lbPill = $("leaderboardModePill");
  if (lbPill) {
    lbPill.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.lb === leaderboardMode));
    });
  }
  setChk("optShowMods", p.showMods);
  setChk("optShowSkinBorder", p.showSkinBorder);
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

function renderSkinSelect(preferredName) {
  const q = $("skinSearch").value.trim().toLowerCase();
  const prev = preferredName || $("optSkin").value;
  const sel = $("optSkin");
  const list = allSkins.filter((s) => !q || s.name.toLowerCase().includes(q));
  sel.innerHTML = `<option value="default">default (стандартный)</option>` +
    list.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");

  if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else if ([...sel.options].some((o) => o.value === "rektygon editnov (fixed border v2)")) sel.value = "rektygon editnov (fixed border v2)";
  else if ([...sel.options].some((o) => o.value === "rektygon editnov")) sel.value = "rektygon editnov";
}

async function loadReplays(forceRefresh = false) {
  const q = $("replaySearch").value.trim();
  const url = `/api/replays?source=${encodeURIComponent(replaySource)}&q=${encodeURIComponent(q)}${forceRefresh ? "&refresh=1" : ""}`;
  const res = await fetch(url).then((r) => r.json());
  allReplays = res.replays || [];
  renderReplayList();
  if (!selectedReplay && allReplays.length) selectReplay(allReplays[0]);
}

async function loadSkins(preferredName) {
  const res = await fetch("/api/skins").then((r) => r.json());
  allSkins = res.skins || [];
  renderSkinSelect(preferredName);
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
  if (info.update) {
    applyUpdateState(info.update, false);
    if (info.update.justUpdated) {
      bounceLogo();
      showToast(`Обновлено до v${info.version}`, 4500);
    }
  }
  await loadSkins(info.preset?.skin);
  if (info.preset) applyPreset(info.preset);
  await loadReplays();
  if (info.status) setRenderUI(info.status);
  updateStaticIndicators();
  connectSSE();
})();
