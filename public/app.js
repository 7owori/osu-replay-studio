const $ = (id) => document.getElementById(id);

let allReplays = [];
let allSkins = [];
let defaultFallbackSkin = "default";
let selectedReplay = null;
let lastOutputPath = null;
let isRendering = false;
let previewDebounce = null;
let previewSeq = 0;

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
    if (!document.startViewTransition) {
      applyTheme(next);
      return;
    }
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
// COLLAPSIBLE REPLAY SIDEBAR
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

// ============================================================
// EGG BOUNCE & TOAST
// ============================================================
function bounceEgg() {
  const el = $("brandEgg");
  el.classList.remove("jump");
  void el.offsetWidth;
  el.classList.add("jump");
}
$("brandEgg").addEventListener("click", bounceEgg);

function showToast(msg, ms = 3200) {
  const t = $("toast");
  $("toastText").textContent = msg;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, ms);
}

function fmtDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function modBadgesHtml(mods) {
  if (!mods || !mods.length) return `<span class="mod-pill">NM</span>`;
  return mods.map((m) => `<span class="mod-pill">${escapeHtml(m)}</span>`).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ============================================================
// REAL DANSER-GO 16:9 FRAME PREVIEW ENGINE
// ============================================================
const ZONES = {
  full:       { left: "1%",  top: "2%",  width: "98%", height: "96%", label: "Весь экран" },
  playfield:  { left: "15%", top: "3%",  width: "70%", height: "94%", label: "Игровое поле" },
  hp:         { left: "0%",  top: "0%",  width: "35%", height: "11%", label: "Полоса HP" },
  score:      { left: "75%", top: "0%",  width: "24%", height: "15%", label: "Счёт и точность" },
  mods:       { left: "82%", top: "14%", width: "17%", height: "14%", label: "Иконки модов" },
  pp:         { left: "0%",  top: "17%", width: "22%", height: "10%", label: "PP / FC PP" },
  hitCounter: { left: "0%",  top: "24%", width: "18%", height: "8%",  label: "100 / 50 / Miss / SB" },
  strain:     { left: "0%",  top: "31%", width: "13%", height: "12%", label: "График сложности" },
  scoreboard: { left: "0%",  top: "41%", width: "16%", height: "28%", label: "Таблица очков" },
  combo:      { left: "0%",  top: "84%", width: "16%", height: "15%", label: "Комбо" },
  keys:       { left: "93%", top: "36%", width: "7%",  height: "32%", label: "Клавиши K1/K2" },
  bpm:        { left: "82%", top: "44%", width: "13%", height: "12%", label: "BPM нажатий" },
  aimError:   { left: "86%", top: "74%", width: "13%", height: "22%", label: "Aim Error Meter" },
  hitError:   { left: "38%", top: "93%", width: "24%", height: "7%",  label: "Hit Error Bar" },
  ur:         { left: "43%", top: "89%", width: "14%", height: "7%",  label: "Unstable Rate (UR)" },
};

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

function schedulePreviewRender(delayMs = 550) {
  updateStaticIndicators();
  if (!selectedReplay || isRendering) return;
  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(fetchRealPreviewFrame, delayMs);
}

async function fetchRealPreviewFrame() {
  if (!selectedReplay || isRendering) return;
  const mySeq = ++previewSeq;
  const timeSec = Math.max(1, Number($("pvTimeSec").value) || 45);

  $("pvDot").classList.add("busy");
  $("pvLoadingBadge").hidden = false;
  $("pvPlaceholderText").textContent = "Снимаю реальный кадр из danser-go (~2–3с)…";

  try {
    const resp = await fetch("/api/preview-frame", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        replayPath: selectedReplay.filePath,
        options: collectOptions(),
        timeSec,
      }),
    }).then((r) => r.json());

    if (mySeq !== previewSeq) return;

    if (resp.ok && resp.url) {
      const img = $("pvRealImg");
      img.onload = () => {
        img.hidden = false;
        $("pvPlaceholder").hidden = true;
        $("pvLoadingBadge").hidden = true;
        $("pvDot").classList.remove("busy");
      };
      img.onerror = () => {
        $("pvLoadingBadge").hidden = true;
        $("pvDot").classList.remove("busy");
      };
      img.src = resp.url;
    } else {
      $("pvLoadingBadge").hidden = true;
      $("pvDot").classList.remove("busy");
      if ($("pvRealImg").hidden) {
        $("pvPlaceholderText").textContent = resp.error || "Не удалось снять кадр";
      }
    }
  } catch {
    if (mySeq === previewSeq) {
      $("pvLoadingBadge").hidden = true;
      $("pvDot").classList.remove("busy");
    }
  }
}

function bindPreviewInteractions() {
  const visualIds = new Set([
    "optSkin", "optFallbackSkin", "optBgDim", "optBgBlur", "optBgParallax", "optCursorScale",
    "optUseSkinCursor", "optUseSkinColors", "optUseBeatmapColors",
    "optSnakingIn", "optShowStoryboard", "optShowVideo", "optCursorRipples", "optShowHitLighting",
    "optShowHud", "optShowPP", "optShowFcPP", "optShowTapBpm",
    "optShowHitCounter", "optShowSliderBreaks", "optShowUR", "optShowHitError",
    "optShowAimError", "optShowStrainGraph", "optShowKeyOverlay",
    "optShowScore", "optShowCombo", "optShowHpBar", "optShowMods",
    "optShowBoundaries", "optShowScoreboard", "optClassicScore",
  ]);

  document.querySelectorAll(".settings-body input, .settings-body select").forEach((el) => {
    el.addEventListener("input", () => {
      updateStaticIndicators();
      if (visualIds.has(el.id)) schedulePreviewRender(650);
    });
    el.addEventListener("change", () => {
      updateStaticIndicators();
      if (visualIds.has(el.id)) schedulePreviewRender(300);
    });
  });

  $("btnPvPrev").addEventListener("click", () => {
    $("pvTimeSec").value = Math.max(1, (Number($("pvTimeSec").value) || 45) - 15);
    schedulePreviewRender(100);
  });
  $("btnPvNext").addEventListener("click", () => {
    $("pvTimeSec").value = Math.min(999, (Number($("pvTimeSec").value) || 45) + 15);
    schedulePreviewRender(100);
  });
  $("pvTimeSec").addEventListener("change", () => schedulePreviewRender(200));
  $("btnPvRefresh").addEventListener("click", () => fetchRealPreviewFrame());

  const zoneBox = $("pvZoneBox");
  const zoneLbl = $("pvZoneLabel");
  document.querySelectorAll("[data-zone]").forEach((ctrl) => {
    ctrl.addEventListener("mouseenter", () => {
      const zKey = ctrl.dataset.zone;
      $("pvAudioBox").classList.toggle("pv-highlight", zKey === "audio");
      $("pvTimelineBox").classList.toggle("pv-highlight", zKey === "timeline");
      const z = ZONES[zKey];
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

    showHud: $("optShowHud").checked,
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

  setChk("optShowHud", p.showHud);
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
  setChk("optShowSliderBreaks", p.showSliderBreaks);
  setChk("optClassicScore", p.classicScore);

  setVal("optVolGlobal", p.volumeGlobal);
  setVal("optVolMusic", p.volumeMusic);
  setVal("optVolHit", p.volumeHitsound);
  setChk("optIgnoreBeatmapHitsounds", p.ignoreBeatmapHitsounds);

  for (const [inpId, lblId, fn] of rangeMap) {
    $(lblId).textContent = fn($(inpId).value);
  }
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
      (r.mods || []).join("").toLowerCase().includes(q)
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
  schedulePreviewRender(150);
}

function renderSkinSelect(preferredName, preferredFallback) {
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

  // Populate fallback skin selector (always shows all skins)
  const fb = $("optFallbackSkin");
  const prevFb = preferredFallback !== undefined ? preferredFallback : fb.value;
  fb.innerHTML = `<option value="">Авто (${escapeHtml(defaultFallbackSkin)})</option>` +
    allSkins.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");
  if (prevFb && [...fb.options].some((o) => o.value === prevFb)) {
    fb.value = prevFb;
  } else {
    fb.value = "";
  }
}

async function loadReplays() {
  const res = await fetch("/api/replays").then((r) => r.json());
  allReplays = res.replays || [];
  renderReplayList();
  if (!selectedReplay && allReplays.length) selectReplay(allReplays[0]);
}

async function loadSkins(preferredName, preferredFallback) {
  const res = await fetch("/api/skins").then((r) => r.json());
  allSkins = res.skins || [];
  renderSkinSelect(preferredName, preferredFallback);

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
          schedulePreviewRender(150);
        }
      });
    });
  } else {
    bar.hidden = true;
  }
}

// ============================================================
// DRAG & DROP ANYWHERE IN WINDOW + FILE PICKERS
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
    e.preventDefault();
    dragDepth++;
    $("dropOverlay").classList.add("show");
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
  e.preventDefault();
  dragDepth = 0;
  $("dropOverlay").classList.remove("show");
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (file.name.toLowerCase().endsWith(".osk")) {
    importOskFile(file);
  } else {
    uploadOsrFile(file);
  }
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
    schedulePreviewRender(150);
  }
}

$("btnImportOsk").addEventListener("click", () => $("fileInputOsk").click());
$("fileInputOsk").addEventListener("change", (e) => {
  if (e.target.files[0]) importOskFile(e.target.files[0]);
  e.target.value = "";
});

$("replaySearch").addEventListener("input", renderReplayList);
$("skinSearch").addEventListener("input", () => renderSkinSelect());
$("btnRefreshReplays").addEventListener("click", loadReplays);
$("btnOpenRenders").addEventListener("click", () => {
  fetch("/api/open-folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
});
$("btnReindex").addEventListener("click", async () => {
  showToast("Обновляю базу карт danser-go в фоне…");
  await fetch("/api/reindex-db", { method: "POST" });
});

// ============================================================
// YAYTSE-STYLE AUTO-UPDATER UI (Bouncing Egg Overlay!)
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
// SINGLE UNIFIED RENDER PROGRESS & RESULT ACTIONS (NO AUTOPLAY!)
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

  if (status.state === "idle") {
    box.hidden = true;
    return;
  }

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
  const options = collectOptions();
  options.outputName = selectedReplay.title;
  $("renderLog").textContent = "";
  $("doneActions").hidden = true;
  const resp = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ replayPath: selectedReplay.filePath, options }),
  }).then((r) => r.json());
  if (resp.error) {
    showToast(`Ошибка: ${resp.error}`, 4500);
  } else {
    setRenderUI(resp);
  }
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
      bounceEgg();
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
      bounceEgg();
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
