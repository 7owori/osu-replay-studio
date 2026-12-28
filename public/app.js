const $ = (id) => document.getElementById(id);

let allReplays = [];
let allSkins = [];
let selectedReplay = null;
let currentVideoPath = null;
let isRendering = false;
let pvMode = "gameplay"; // "gameplay" | "results"
let hoverTempResults = false;

function showToast(msg, ms = 3200) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), ms);
}

function fmtSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function fmtDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function modBadgesHtml(mods) {
  if (!mods || !mods.length) return `<span class="mod-pill">NM</span>`;
  return mods.map((m) => `<span class="mod-pill ${m.toLowerCase()}">${m}</span>`).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ============================================================
// LIVE INTERACTIVE 16:9 PREVIEW ENGINE
// ============================================================
const PV_LABELS = {
  specs: "Параметры видео и кодировщика",
  motionBlur: "Motion Blur (след движения)",
  results: "Экран результатов в конце видео",
  bg: "Фон карты (затемнение и размытие)",
  storyboard: "Сториборд карты",
  videoBg: "Фоновое видео карты",
  boundaries: "Рамка игрового поля (4:3)",
  objects: "Цвета кругов и слайдеров",
  slider: "Snaking Sliders (анимация слайдера)",
  hitLighting: "Hit Lighting (свечение при клике)",
  cursor: "Курсор и его размер",
  ripples: "Cursor Ripples (круги от кликов)",
  hud: "Весь HUD поверх геймплея",
  hp: "Полоса HP (и режим Ignore Fails)",
  score: "Счёт, точность и прогресс карты",
  mods: "Иконки активных модов",
  pp: "Живой PP-счётчик",
  hitCounter: "Счётчик 100 / 50 / Miss",
  sliderBreaks: "Счётчик SliderBreaks (SB)",
  scoreboard: "Локальная таблица очков",
  strain: "График сложности (Strain Graph)",
  combo: "Счётчик комбо",
  keys: "Нажатия клавиш (K1 / K2)",
  aimError: "Aim Error Meter (разброс аима)",
  hitError: "Hit Error Bar (точность тайминга)",
  ur: "Unstable Rate (UR)",
  audio: "Баланс громкости аудио",
  timeline: "Таймлайн клипа и пропуск интро",
};

const PV_TARGET_MAP = {
  motionBlur: ["pvSlider", "pvCursorWrap"],
  storyboard: ["pvStoryboard"],
  videoBg: ["pvVideoBg"],
  boundaries: ["pvBoundaries"],
  objects: ["pvCircle1", "pvSlider"],
  slider: ["pvSlider"],
  hitLighting: ["pvHitLighting"],
  cursor: ["pvCursorWrap"],
  ripples: ["pvRipples"],
  hp: ["pvHp"],
  score: ["pvScore"],
  mods: ["pvMods"],
  pp: ["pvPP"],
  hitCounter: ["pvHitCounter"],
  sliderBreaks: ["pvSB"],
  scoreboard: ["pvScoreboard"],
  strain: ["pvStrain"],
  combo: ["pvCombo"],
  keys: ["pvKeys"],
  aimError: ["pvAimError"],
  hitError: ["pvHitError"],
  ur: ["pvUR"],
  audio: ["pvAudioBox"],
  timeline: ["pvTimelineBox"],
};

function updatePreview() {
  const o = collectOptions();

  // Spec pills
  const encLabel = o.encoder === "h264_nvenc" ? "NVENC H.264" : o.encoder === "hevc_nvenc" ? "NVENC HEVC" : "CPU x264";
  const mbChip = o.motionBlur ? `<span class="pv-spec-chip accent">MB ${o.mbMultiplier}x</span>` : "";
  $("pvSpecPills").innerHTML = `
    <span class="pv-spec-chip">${o.width}&times;${o.height}</span>
    <span class="pv-spec-chip">${o.fps} FPS</span>
    <span class="pv-spec-chip accent">${encLabel} CQ${o.quality}</span>
    ${mbChip}
  `;

  // Background Dim & Blur
  $("pvDim").style.opacity = (o.bgDim / 100).toFixed(2);
  const blurPx = (o.bgBlur / 100) * 10;
  $("pvBgLayer").style.filter = blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : "none";

  // Storyboard & Video BG
  $("pvStoryboard").classList.toggle("pv-off", !o.showStoryboard);
  $("pvVideoBg").classList.toggle("pv-off", !o.showVideo);

  // Motion Blur visual effect
  $("pvStage").classList.toggle("pv-stage-mb", o.motionBlur);

  // Boundaries
  $("pvBoundaries").classList.toggle("pv-off", !o.showPlayfieldBorder);

  // Playfield Colors
  const pf = $("pvPlayfield");
  pf.classList.remove("colors-beatmap", "colors-danser");
  if (o.useBeatmapColors) pf.classList.add("colors-beatmap");
  else if (!o.useSkinColors) pf.classList.add("colors-danser");

  // Snaking Sliders & Hit Lighting
  $("pvSlider").classList.toggle("snaking", o.snakingIn);
  $("pvHitLighting").classList.toggle("pv-off", !o.showHitLighting);

  // Cursor Scale, Style & Ripples
  const cw = $("pvCursorWrap");
  cw.style.transform = `translate(-50%, -50%) scale(${o.cursorScale})`;
  cw.classList.toggle("danser-cursor", !o.useSkinCursor);
  $("pvRipples").classList.toggle("pv-off", !o.cursorRipples);

  // Master HUD
  const hudOn = o.showHud;
  $("pvHud").classList.toggle("hud-off", !hudOn);

  $("pvHp").classList.toggle("pv-off", !hudOn || !o.showHpBar);
  $("pvNoFailBadge").classList.toggle("hidden", !o.ignoreFails);
  $("pvScore").classList.toggle("pv-off", !hudOn || !o.showScore);
  $("pvScoreNum").textContent = o.classicScore ? "18452100" : "00948210";
  $("pvMods").classList.toggle("pv-off", !hudOn || !o.showMods);
  $("pvPP").classList.toggle("pv-off", !hudOn || !o.showPP);
  $("pvHitCounter").classList.toggle("pv-off", !hudOn || !o.showHitCounter);
  $("pvSB").classList.toggle("pv-off", !o.showSliderBreaks);
  $("pvScoreboard").classList.toggle("pv-off", !hudOn || !o.showScoreboard);
  $("pvStrain").classList.toggle("pv-off", !hudOn || !o.showStrainGraph);
  $("pvCombo").classList.toggle("pv-off", !hudOn || !o.showCombo);
  $("pvKeys").classList.toggle("pv-off", !hudOn || !o.showKeyOverlay);
  $("pvAimError").classList.toggle("pv-off", !hudOn || !o.showAimError);
  $("pvHitError").classList.toggle("pv-off", !hudOn || !o.showHitError);
  $("pvUR").classList.toggle("pv-off", !hudOn || !o.showUR);

  // Sync selected replay stats into preview
  if (selectedReplay) {
    $("pvAccNum").textContent = `${selectedReplay.accuracy.toFixed(2)}%`;
    $("pvCombo").textContent = `${selectedReplay.maxCombo}x`;
    $("pvMods").innerHTML = selectedReplay.mods && selectedReplay.mods.length
      ? modBadgesHtml(selectedReplay.mods)
      : `<span class="mod-pill hr">HR</span><span class="mod-pill hd">HD</span>`;
    const hc100 = $("pvHitCounter").querySelector(".hc-100");
    const hc50 = $("pvHitCounter").querySelector(".hc-50");
    const hcMiss = $("pvHitCounter").querySelector(".hc-miss");
    if (hc100) hc100.textContent = String(selectedReplay.count100);
    if (hc50) hc50.textContent = String(selectedReplay.count50);
    if (hcMiss) hcMiss.textContent = String(selectedReplay.countMiss);

    $("pvResTitle").textContent = selectedReplay.title;
    $("pvResStats").textContent = `300: ${selectedReplay.count300} · 100: ${selectedReplay.count100} · 50: ${selectedReplay.count50} · Miss: ${selectedReplay.countMiss}`;
    $("pvResAcc").textContent = `${selectedReplay.accuracy.toFixed(2)}% · ${selectedReplay.maxCombo}x`;
    $("pvResGrade").textContent = selectedReplay.countMiss === 0 ? "S" : "A";
  } else {
    $("pvMods").innerHTML = `<span class="mod-pill hr">HR</span><span class="mod-pill hd">HD</span>`;
  }

  // Results Screen preview mode
  const showResOverlay = pvMode === "results" || hoverTempResults;
  $("pvResults").classList.toggle("hidden", !showResOverlay);
  $("pvResDisabled").classList.toggle("hidden", o.showResultsScreen);
  $("btnPvGameplay").classList.toggle("active", !showResOverlay);
  $("btnPvResults").classList.toggle("active", showResOverlay);

  // Audio meters
  $("pvMeterGlobal").style.width = `${o.volumeGlobal}%`;
  $("pvMeterMusic").style.width = `${Math.round((o.volumeMusic * o.volumeGlobal) / 100)}%`;
  $("pvMeterHit").style.width = `${Math.round((o.volumeHitsound * o.volumeGlobal) / 100)}%`;
  $("pvNoBmHit").classList.toggle("hidden", !o.ignoreBeatmapHitsounds);

  // Clip timeline (assume 180s visual reference)
  const totalRef = 180;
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

function clearHighlights() {
  document.querySelectorAll(".pv-highlight").forEach((el) => el.classList.remove("pv-highlight"));
  $("pvHoverHint").textContent = "Наведи на опцию — покажу на экране";
  $("pvHoverHint").classList.remove("active");
  if (hoverTempResults) {
    hoverTempResults = false;
    updatePreview();
  }
}

function bindPreviewInteractions() {
  // Mode buttons
  $("btnPvGameplay").addEventListener("click", () => { pvMode = "gameplay"; hoverTempResults = false; updatePreview(); });
  $("btnPvResults").addEventListener("click", () => { pvMode = "results"; hoverTempResults = false; updatePreview(); });

  // Live update on ANY control change
  document.querySelectorAll(".settings-body input, .settings-body select").forEach((el) => {
    el.addEventListener("input", updatePreview);
    el.addEventListener("change", updatePreview);
  });

  // Hover highlight on every [data-pv] option
  document.querySelectorAll("[data-pv]").forEach((ctrl) => {
    ctrl.addEventListener("mouseenter", () => {
      const key = ctrl.dataset.pv;
      clearHighlights();
      if (PV_LABELS[key]) {
        $("pvHoverHint").textContent = PV_LABELS[key];
        $("pvHoverHint").classList.add("active");
      }
      if (key === "results") {
        hoverTempResults = true;
        updatePreview();
        return;
      }
      if (key === "bg") {
        $("pvStage").style.borderColor = "var(--pink)";
      }
      if (key === "hud") {
        $("pvStage").style.boxShadow = "0 0 0 2px var(--pink)";
      }
      const targets = PV_TARGET_MAP[key] || [];
      for (const tid of targets) {
        const node = $(tid);
        if (node) node.classList.add("pv-highlight");
      }
    });
    ctrl.addEventListener("mouseleave", () => {
      $("pvStage").style.borderColor = "";
      $("pvStage").style.boxShadow = "";
      clearHighlights();
    });
  });
}

function loadBeatmapBgForPreview(replay) {
  const img = $("pvBgImg");
  if (!replay) {
    img.classList.add("hidden");
    return;
  }
  const url = `/api/beatmap-bg?title=${encodeURIComponent(replay.title)}&md5=${encodeURIComponent(replay.beatmapMd5 || "")}`;
  img.onload = () => img.classList.remove("hidden");
  img.onerror = () => img.classList.add("hidden");
  img.src = url;
}

// ============================================================
// TABS & FORM CONTROLS
// ============================================================
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
    if (btn.dataset.tab !== "video" && pvMode === "results") {
      pvMode = "gameplay";
      updatePreview();
    }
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
  $("mbSettings").classList.toggle("hidden", !$("optMotionBlur").checked);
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
    bgDim: Number($("optBgDim").value),
    bgBlur: Number($("optBgBlur").value),
    cursorScale: Number($("optCursorScale").value),
    useSkinCursor: $("optUseSkinCursor").checked,
    useSkinColors: $("optUseSkinColors").checked,
    useBeatmapColors: $("optUseBeatmapColors").checked,
    snakingIn: $("optSnakingIn").checked,
    showStoryboard: $("optShowStoryboard").checked,
    showVideo: $("optShowVideo").checked,
    cursorRipples: $("optCursorRipples").checked,
    showHitLighting: $("optShowHitLighting").checked,

    showHud: $("optShowHud").checked,
    showPP: $("optShowPP").checked,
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
    showSliderBreaks: $("optShowSliderBreaks").checked,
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
  $("mbSettings").classList.toggle("hidden", !$("optMotionBlur").checked);
  setVal("optMbMult", p.mbMultiplier);
  setVal("optMbBlend", p.mbBlendFrames);
  setChk("optSkipIntro", p.skipIntro);
  setChk("optShowResults", p.showResultsScreen);
  setChk("optIgnoreFails", p.ignoreFails);

  if (p.skin) setVal("optSkin", p.skin);
  setVal("optBgDim", p.bgDim);
  setVal("optBgBlur", p.bgBlur);
  setVal("optCursorScale", p.cursorScale);
  setChk("optUseSkinCursor", p.useSkinCursor);
  setChk("optUseSkinColors", p.useSkinColors);
  setChk("optUseBeatmapColors", p.useBeatmapColors);
  setChk("optSnakingIn", p.snakingIn);
  setChk("optShowStoryboard", p.showStoryboard);
  setChk("optShowVideo", p.showVideo);
  setChk("optCursorRipples", p.cursorRipples);
  setChk("optShowHitLighting", p.showHitLighting);

  setChk("optShowHud", p.showHud);
  setChk("optShowPP", p.showPP);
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
  setChk("optShowSliderBreaks", p.showSliderBreaks);
  setChk("optClassicScore", p.classicScore);

  setVal("optVolGlobal", p.volumeGlobal);
  setVal("optVolMusic", p.volumeMusic);
  setVal("optVolHit", p.volumeHitsound);
  setChk("optIgnoreBeatmapHitsounds", p.ignoreBeatmapHitsounds);

  for (const [inpId, lblId, fn] of rangeMap) {
    $(lblId).textContent = fn($(inpId).value);
  }
  updatePreview();
}

// ============================================================
// REPLAYS, SKINS, VIDEOS, RENDERING
// ============================================================
function renderReplayList() {
  const q = $("replaySearch").value.trim().toLowerCase();
  const filtered = allReplays.filter((r) => {
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.player.toLowerCase().includes(q) ||
      (r.mods || []).join("").toLowerCase().includes(q)
    );
  });

  const el = $("replayList");
  if (!filtered.length) {
    el.innerHTML = `<div class="empty-state">Реплеи не найдены</div>`;
    return;
  }

  el.innerHTML = filtered
    .map((r) => {
      const sel = selectedReplay && selectedReplay.filePath === r.filePath ? "selected" : "";
      const missStr = r.countMiss > 0 ? `<span class="miss-bad">${r.countMiss}X</span>` : `<span class="acc-good">FC</span>`;
      return `
        <div class="replay-card ${sel}" data-path="${escapeHtml(r.filePath)}">
          <div class="replay-title">${escapeHtml(r.title)}</div>
          <div class="replay-meta">
            <div class="replay-stats">
              ${modBadgesHtml(r.mods)}
              <span class="acc-good">${r.accuracy.toFixed(2)}%</span>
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
      const p = card.dataset.path;
      const found = allReplays.find((x) => x.filePath === p);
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
      <span>Игрок: <strong>${escapeHtml(r.player)}</strong></span>
      ${modBadgesHtml(r.mods)}
      <span class="acc-good">${r.accuracy.toFixed(2)}%</span>
      <span>${r.count300}/${r.count100}/${r.count50}/${r.countMiss}</span>
      <span>Макс. комбо: ${r.maxCombo}x</span>
    </div>
  `;
  $("btnRender").disabled = isRendering;
  loadBeatmapBgForPreview(r);
  updatePreview();
}

function renderSkinSelect(preferredName) {
  const q = $("skinSearch").value.trim().toLowerCase();
  const prev = preferredName || $("optSkin").value;
  const sel = $("optSkin");
  const list = allSkins.filter((s) => !q || s.name.toLowerCase().includes(q));
  sel.innerHTML = `<option value="default">default (стандартный)</option>` +
    list.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");

  if (prev && [...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
  } else if ([...sel.options].some((o) => o.value === "rektygon editnov")) {
    sel.value = "rektygon editnov";
  }
}

async function loadReplays() {
  const res = await fetch("/api/replays").then((r) => r.json());
  allReplays = res.replays || [];
  renderReplayList();
  if (!selectedReplay && allReplays.length) selectReplay(allReplays[0]);
}

async function loadSkins(preferredName) {
  const res = await fetch("/api/skins").then((r) => r.json());
  allSkins = res.skins || [];
  renderSkinSelect(preferredName);

  const skinNamesLower = new Set(allSkins.map((s) => s.name.toLowerCase()));
  const unimported = (res.oskFiles || []).filter((o) => !skinNamesLower.has(o.name.toLowerCase()));
  const bar = $("lazerOskBar");
  if (unimported.length) {
    bar.classList.remove("hidden");
    bar.innerHTML = `<span>Найдены .osk из lazer:</span>` +
      unimported.map((o) => `<button class="btn btn-sm btn-secondary" data-osk="${escapeHtml(o.filePath)}">+ ${escapeHtml(o.name)}</button>`).join("");
    bar.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "Импорт...";
        const resp = await fetch("/api/import-osk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath: b.dataset.osk }),
        }).then((r) => r.json());
        if (resp.skinName) {
          showToast(`Скин «${resp.skinName}» импортирован!`);
          await loadSkins(resp.skinName);
        }
      });
    });
  } else {
    bar.classList.add("hidden");
  }
}

async function loadVideos(autoPlayName) {
  const res = await fetch("/api/videos").then((r) => r.json());
  const videos = res.videos || [];
  $("videoCount").textContent = String(videos.length);
  const el = $("videoList");

  if (!videos.length) {
    el.innerHTML = `<div class="empty-state">Пока нет отрендеренных видео</div>`;
    return;
  }

  el.innerHTML = videos
    .map((v) => {
      const act = currentVideoPath === v.filePath ? "active" : "";
      return `
        <div class="video-card ${act}" data-url="${escapeHtml(v.url)}" data-path="${escapeHtml(v.filePath)}" data-name="${escapeHtml(v.name)}">
          <div class="video-name">${escapeHtml(v.name)}</div>
          <div class="video-foot">
            <span>${fmtSize(v.sizeBytes)} &middot; ${fmtDate(v.createdAt)}</span>
            <div class="video-btns">
              <button class="btn btn-ghost btn-sm btn-reveal" data-path="${escapeHtml(v.filePath)}" title="Показать в папке">&#128193;</button>
              <button class="btn btn-ghost btn-sm btn-del" data-name="${escapeHtml(v.name)}" title="Удалить">&#128465;</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  el.querySelectorAll(".video-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      playVideo(card.dataset.url, card.dataset.path, card.dataset.name);
    });
  });

  el.querySelectorAll(".btn-reveal").forEach((btn) => {
    btn.addEventListener("click", () => {
      fetch("/api/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: btn.dataset.path }),
      });
    });
  });

  el.querySelectorAll(".btn-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Удалить ${btn.dataset.name}?`)) return;
      await fetch(`/api/videos/${encodeURIComponent(btn.dataset.name)}`, { method: "DELETE" });
      if (currentVideoPath && currentVideoPath.endsWith(btn.dataset.name)) {
        $("playerWrap").classList.add("hidden");
        $("videoPlayer").pause();
        currentVideoPath = null;
      }
      await loadVideos();
    });
  });

  if (autoPlayName) {
    const target = videos.find((v) => v.name === autoPlayName);
    if (target) playVideo(target.url, target.filePath, target.name);
  }
}

function playVideo(url, filePath, name) {
  currentVideoPath = filePath;
  $("playerWrap").classList.remove("hidden");
  $("playerTitle").textContent = name;
  const vp = $("videoPlayer");
  vp.src = url;
  vp.load();
  vp.play().catch(() => {});
  document.querySelectorAll(".video-card").forEach((c) => {
    c.classList.toggle("active", c.dataset.path === filePath);
  });
}

async function uploadOsrFile(file) {
  if (!file) return;
  showToast(`Загрузка ${file.name}...`);
  const resp = await fetch("/api/upload-osr", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.replay) {
    await loadReplays();
    selectReplay(resp.replay);
    showToast("Реплей загружен!");
  } else {
    showToast(`Ошибка: ${resp.error || "не удалось прочитать .osr"}`);
  }
}

const dz = $("dropZone");
dz.addEventListener("click", () => $("fileInputOsr").click());
$("fileInputOsr").addEventListener("change", (e) => uploadOsrFile(e.target.files[0]));
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file) uploadOsrFile(file);
});

$("btnImportOsk").addEventListener("click", () => $("fileInputOsk").click());
$("fileInputOsk").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showToast(`Импорт скина ${file.name}...`);
  const resp = await fetch("/api/import-osk", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.skinName) {
    showToast(`Скин «${resp.skinName}» готов!`);
    await loadSkins(resp.skinName);
  }
});

$("replaySearch").addEventListener("input", renderReplayList);
$("skinSearch").addEventListener("input", () => renderSkinSelect());
$("btnRefreshReplays").addEventListener("click", loadReplays);
$("btnOpenRenders").addEventListener("click", () => {
  fetch("/api/open-folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
});
$("btnPlayerReveal").addEventListener("click", () => {
  if (!currentVideoPath) return;
  fetch("/api/open-folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filePath: currentVideoPath }),
  });
});
$("btnReindex").addEventListener("click", async () => {
  showToast("Обновляю базу карт danser-go в фоне...");
  await fetch("/api/reindex-db", { method: "POST" });
});

// Auto-updater UI
function applyUpdateState(st, showFeedback = false) {
  if (!st) return;
  if (st.currentVersion) $("appVersion").textContent = `v${st.currentVersion}`;
  const btnUp = $("btnUpdateNow");
  const btnChk = $("btnCheckUpdate");

  if (st.status === "available") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = false;
    btnUp.textContent = `⬇ Обновить до v${st.latestVersion}`;
    if (showFeedback) showToast(`Доступна новая версия v${st.latestVersion}!`, 4500);
  } else if (st.status === "downloading") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = true;
    btnUp.textContent = `Скачивание ${st.progress || 0}%...`;
  } else if (st.status === "ready") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = true;
    btnUp.textContent = "Запуск установщика...";
    showToast("Обновление скачано! Запускаю установщик...", 4000);
  } else {
    btnUp.classList.add("hidden");
    if (showFeedback && st.status === "up-to-date") {
      showToast(`Установлена последняя версия (v${st.currentVersion})`);
    } else if (showFeedback && st.status === "error") {
      showToast(`Не удалось проверить обновления: ${st.error}`, 4500);
    }
  }
  btnChk.disabled = st.status === "checking" || st.status === "downloading";
}

$("btnCheckUpdate").addEventListener("click", async () => {
  $("btnCheckUpdate").disabled = true;
  showToast("Проверяю обновления на GitHub...");
  const st = await fetch("/api/update/check", { method: "POST" }).then((r) => r.json());
  applyUpdateState(st, true);
});

$("btnUpdateNow").addEventListener("click", async () => {
  $("btnUpdateNow").disabled = true;
  showToast("Скачиваю обновление с GitHub...");
  await fetch("/api/update/install", { method: "POST" });
});
$("btnToggleLog").addEventListener("click", () => {
  const log = $("renderLog");
  const hidden = log.classList.toggle("hidden");
  $("btnToggleLog").textContent = hidden ? "Показать лог" : "Скрыть лог";
});

function setRenderUI(status) {
  isRendering = status.state === "running";
  $("btnRender").disabled = isRendering || !selectedReplay;
  $("btnRender").classList.toggle("hidden", isRendering);
  $("btnCancel").classList.toggle("hidden", !isRendering);

  if (status.state === "idle") {
    $("progressBox").classList.add("hidden");
    return;
  }

  $("progressBox").classList.remove("hidden");
  $("progressStage").textContent = status.stage || status.state;
  $("progressPct").textContent = `${status.progress || 0}%`;
  $("progressBar").style.width = `${status.progress || 0}%`;
  $("progressSpeed").textContent = status.speed ? `Скорость: ${status.speed}` : "";

  if (status.logs && status.logs.length) {
    $("renderLog").textContent = status.logs.join("\n");
    $("renderLog").scrollTop = $("renderLog").scrollHeight;
  }
}

$("btnRender").addEventListener("click", async () => {
  if (!selectedReplay || isRendering) return;
  const options = collectOptions();
  options.outputName = selectedReplay.title;
  $("renderLog").textContent = "";
  const resp = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ replayPath: selectedReplay.filePath, options }),
  }).then((r) => r.json());
  if (resp.error) {
    showToast(`Ошибка: ${resp.error}`, 5000);
  } else {
    setRenderUI(resp);
  }
});

$("btnCancel").addEventListener("click", async () => {
  await fetch("/api/render/cancel", { method: "POST" });
  showToast("Отмена рендера...");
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
    if (d.speed) $("progressSpeed").textContent = `Скорость: ${d.speed}`;
    if (d.log) {
      const logEl = $("renderLog");
      logEl.textContent += (logEl.textContent ? "\n" : "") + d.log;
      logEl.scrollTop = logEl.scrollHeight;
    }
  });
  es.addEventListener("done", async (e) => {
    const d = JSON.parse(e.data);
    setRenderUI(d);
    if (d.state === "done") {
      showToast(`Видео готово за ${d.elapsedSec || "?"}с!`, 4500);
      await loadVideos(d.outputFile);
    } else if (d.state === "error") {
      showToast("Ошибка рендера — открой лог для деталей", 5000);
      $("renderLog").classList.remove("hidden");
      $("btnToggleLog").textContent = "Скрыть лог";
    }
  });
  es.addEventListener("db_reindexed", () => showToast("База карт обновлена!"));
  es.addEventListener("update", (e) => applyUpdateState(JSON.parse(e.data), false));
}

// Init
(async function init() {
  bindPreviewInteractions();
  const info = await fetch("/api/info").then((r) => r.json());
  if (info.version) $("appVersion").textContent = `v${info.version}`;
  if (info.update) applyUpdateState(info.update, false);
  await loadSkins(info.preset?.skin);
  if (info.preset) applyPreset(info.preset);
  await loadReplays();
  await loadVideos();
  if (info.status) setRenderUI(info.status);
  updatePreview();
  connectSSE();
})();
