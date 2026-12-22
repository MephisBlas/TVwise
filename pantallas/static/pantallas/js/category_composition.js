(function () {
  'use strict';

  const cfgNode = document.getElementById('compositionConfig');
  const cfg = cfgNode ? JSON.parse(cfgNode.textContent || '{}') : {};
  const mediaNode = document.getElementById('compositionMediaData');
  const currentNode = document.getElementById('compositionCurrentData');
  const SAVE_URL = cfg.saveUrl || '';
  const LAUNCH_URL = cfg.launchUrl || '';
  const STOP_URL = cfg.stopUrl || '';
  const DELETE_URL = cfg.deleteUrl || '';
  const UPLOAD_URL = cfg.uploadUrl || '';
  const ASSET_DELETE_URL = cfg.assetDeleteUrl || '';
  const ASSETS_DELETE_URL = cfg.assetsDeleteUrl || '';
  const CSRF = cfg.csrf || '';
  let MEDIA = [];
  let current = null;
  try {
    MEDIA = mediaNode ? JSON.parse(mediaNode.textContent || '[]') : (Array.isArray(cfg.media) ? cfg.media : []);
    if (typeof MEDIA === 'string') { try { MEDIA = JSON.parse(MEDIA); } catch (e2) { MEDIA = []; } }
    if (!Array.isArray(MEDIA)) MEDIA = [];
  } catch (e) { MEDIA = Array.isArray(cfg.media) ? cfg.media : []; }
  try {
    const rawCurrent = currentNode ? (currentNode.textContent || 'null').trim() : 'null';
    current = rawCurrent && rawCurrent !== 'null' ? JSON.parse(rawCurrent) : (cfg.current || null);
    if (typeof current === 'string') { try { current = JSON.parse(current); } catch (e2) { current = null; } }
  } catch (e) { current = cfg.current || null; }

  const MODE_LABELS = {
    panoramic_1234: 'Panorámico (1-4)',
    pairs_12_34: 'Dos pares (1-2 / 3-4)',
    single: 'Individual'
  };
  const SLOT_LABELS = {
    all_1234: 'Grupo 1-4',
    pair_12: 'Par 1-2',
    pair_34: 'Par 3-4',
    screen_1: 'Pantalla 1',
    screen_2: 'Pantalla 2',
    screen_3: 'Pantalla 3',
    screen_4: 'Pantalla 4',
    screen_5: 'Pantalla 5 (sala)'
  };
  const FIT_LABELS = { cover: 'Rellenar y recortar', contain: 'Ver completa', fill: 'Estirar al área' };
  const ANIM_LABELS = {
    none: 'Sin animación', fade: 'Fundido de entrada', zoom: 'Zoom suave',
    pan: 'Desplazamiento', pulse: 'Latido suave'
  };
  const TRIGGER_LABELS = {
    manual: 'Manual',
    start_loop: 'Al inicio del bucle original',
    before_wall_pass: 'Antes de los recorridos',
    after_loop: 'Al final del bucle original',
    after_wall_pass: 'Después de los recorridos'
  };
  const TRIGGER_HINTS = {
    manual: 'Se muestra al instante en las pantallas durante la duración indicada.',
    start_loop: 'Se muestra al empezar cada vuelta del bucle original, antes que el contenido.',
    before_wall_pass: 'Se muestra justo antes de que empiecen los recorridos de la ubicación.',
    after_loop: 'Se muestra al terminar el contenido de cada vuelta del bucle original.',
    after_wall_pass: 'Se muestra cuando terminan los recorridos de la ubicación.'
  };

  const state = {
    id: current ? current.id : null,
    name: current ? current.name : 'Composición nueva',
    mode: current ? current.mode : 'single',
    duration: current ? current.duration_seconds : 10,
    background: (current && current.background_color) ? current.background_color : '#000000',
    backgroundAssetId: (current && current.background_asset_id) ? current.background_asset_id : null,
    backgroundUrl: (current && current.background_url) ? current.background_url : '',
    items: (current && current.items ? current.items : []).map(normalizeItem),
    selectedMediaId: null,
    selectedItemId: null,
    selectedAssetIds: [],
    selectMode: false,
    filter: 'all',
    targetSlot: 'all_1234',
    previewPlay: true,
    defaultFit: 'contain',
    pickUploadedAsBackground: false
  };

  const cpRoot = document.querySelector('.cp');
  const mediaList = document.getElementById('mediaList');
  const itemsList = document.getElementById('itemsList');
  const grid = document.getElementById('screensGrid');
  const statusEl = document.getElementById('status');
  const nameEl = document.getElementById('compName');
  const modeEl = document.getElementById('compMode');
  const durEl = document.getElementById('compDuration');
  const slotEl = document.getElementById('targetSlot');
  const triggerEl = document.getElementById('compTrigger');
  const triggerHint = document.getElementById('compTriggerHint');
  const galleryCount = document.getElementById('galleryCount');
  const groupChip = document.getElementById('groupModeChip');
  const btnBg = document.getElementById('btnBg');
  const bgModal = document.getElementById('bgModal');
  const bgModalClose = document.getElementById('bgModalClose');
  const bgDoneBtn = document.getElementById('bgDoneBtn');
  const bgColorPick = document.getElementById('bgColorPick');
  const bgColorValue = document.getElementById('bgColorValue');
  const bgGrid = document.getElementById('bgGrid');
  const bgUploadBtn = document.getElementById('bgUploadBtn');
  const bgClearBtn = document.getElementById('bgClearBtn');
  const bgModalStatus = document.getElementById('bgModalStatus');
  const bgCurrentDot = document.getElementById('bgCurrentDot');
  const bgCurrentLabel = document.getElementById('bgCurrentLabel');
  const savedCompEl = document.getElementById('savedComp');
  const btnDelete = null; // eliminado del editor; se usan botones por fila
  const previewPlayEl = document.getElementById('previewPlay');
  const defaultFitEl = document.getElementById('defaultFit');
  const assetUpload = document.getElementById('assetUpload');
  const btnUpload = document.getElementById('btnUpload');
  const btnSelectAssets = document.getElementById('btnSelectAssets');
  const btnDeleteAssets = document.getElementById('btnDeleteAssets');
  const compBarNote = document.getElementById('compBarNote');

  const inspName = document.getElementById('inspName');
  const inspSub = document.getElementById('inspSub');
  const inspQuick = document.getElementById('inspQuick');
  const inspEmpty = document.getElementById('inspEmpty');
  const inspBody = document.getElementById('inspBody');
  const inspSlot = document.getElementById('inspSlot');
  const inspFit = document.getElementById('inspFit');
  const inspX = document.getElementById('inspX');
  const inspY = document.getElementById('inspY');
  const inspW = document.getElementById('inspW');
  const inspH = document.getElementById('inspH');
  const inspOpacity = document.getElementById('inspOpacity');
  const inspOpacityOut = document.getElementById('inspOpacityOut');
  const inspBg = document.getElementById('inspBg');
  const inspBgTransparent = document.getElementById('inspBgTransparent');
  const inspBrightness = document.getElementById('inspBrightness');
  const inspBrightnessOut = document.getElementById('inspBrightnessOut');
  const inspContrast = document.getElementById('inspContrast');
  const inspContrastOut = document.getElementById('inspContrastOut');
  const inspSaturation = document.getElementById('inspSaturation');
  const inspSaturationOut = document.getElementById('inspSaturationOut');
  const inspGrayscale = document.getElementById('inspGrayscale');
  const inspGrayscaleOut = document.getElementById('inspGrayscaleOut');
  const inspBlur = document.getElementById('inspBlur');
  const inspBlurOut = document.getElementById('inspBlurOut');
  const inspAnimation = document.getElementById('inspAnimation');
  const inspAnimDur = document.getElementById('inspAnimDur');
  const inspResolution = document.getElementById('inspResolution');
  const inspFitFull = document.getElementById('inspFitFull');
  const inspFillFull = document.getElementById('inspFillFull');

  function uid() { return 'i' + Math.random().toString(36).slice(2, 9); }
  function num(v, d) { const n = parseFloat(v); return isFinite(n) ? n : d; }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function setStatus(msg, kind) {
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    statusEl.className = 'cp-status' + (kind ? ' ' + kind : '');
  }

  var _saveMetaIso = (current && current.updated_at) ? current.updated_at : null;
  var _saveMetaTimer = null;
  function formatAgo(iso) {
    if (!iso) return 'Sin guardar';
    var t = Date.parse(iso);
    if (!isFinite(t)) return 'Sin guardar';
    var sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 10) return 'Guardado hace unos segundos';
    if (sec < 60) return 'Guardado hace ' + sec + ' s';
    var min = Math.floor(sec / 60);
    if (min < 60) return 'Guardado hace ' + min + ' min';
    var hr = Math.floor(min / 60);
    if (hr < 24) return 'Guardado hace ' + hr + ' h';
    var d = Math.floor(hr / 24);
    return 'Guardado hace ' + d + ' d';
  }
  function updateSaveMeta(iso) {
    if (iso !== undefined) _saveMetaIso = iso;
    var el = document.getElementById('saveMeta');
    if (el) el.textContent = formatAgo(_saveMetaIso);
  }
  function startSaveMetaTicker() {
    updateSaveMeta();
    if (_saveMetaTimer) clearInterval(_saveMetaTimer);
    _saveMetaTimer = setInterval(function () { updateSaveMeta(); }, 15000);
  }

  function setBusy(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.originalLabel) btn.dataset.originalLabel = btn.innerHTML;
      btn.disabled = true;
      btn.classList.add('is-busy');
      btn.setAttribute('aria-busy', 'true');
      if (busyLabel) btn.innerHTML = '<span class="btn-spinner"></span>' + busyLabel;
    } else {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-busy');
      if (btn.dataset.originalLabel) {
        btn.innerHTML = btn.dataset.originalLabel;
        delete btn.dataset.originalLabel;
      }
    }
  }

  function syncActiveBadges(isActive) {
    ['compActiveBadge', 'editorActiveBadge'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.style.display = isActive ? '' : 'none';
      el.classList.toggle('is-active', !!isActive);
    });
  }

  function showConfirm(title, message, okLabel) {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'confirm-modal';
      overlay.innerHTML =
        '<div class="confirm-card" role="dialog" aria-modal="true">' +
          '<div class="confirm-head">' +
            '<div class="confirm-icon">!</div>' +
            '<div><strong class="confirm-title"></strong><p class="confirm-msg"></p></div>' +
          '</div>' +
          '<div class="confirm-actions">' +
            '<button type="button" class="btn sm confirm-cancel">Cancelar</button>' +
            '<button type="button" class="btn sm danger confirm-ok"></button>' +
          '</div>' +
        '</div>';
      overlay.querySelector('.confirm-title').textContent = title || 'Confirmar';
      overlay.querySelector('.confirm-msg').textContent = message || '';
      overlay.querySelector('.confirm-ok').textContent = okLabel || 'Eliminar';
      function close(val) {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.removeEventListener('keydown', onKey);
        resolve(val);
      }
      function onKey(e) { if (e.key === 'Escape') close(false); }
      overlay.addEventListener('click', function (e) { if (e.target === overlay) close(false); });
      overlay.querySelector('.confirm-cancel').addEventListener('click', function () { close(false); });
      overlay.querySelector('.confirm-ok').addEventListener('click', function () { close(true); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      var ok = overlay.querySelector('.confirm-ok');
      if (ok && ok.focus) ok.focus();
    });
  }
  function defaultSlotForMode(mode) {
    if (mode === 'panoramic_1234') return 'all_1234';
    if (mode === 'pairs_12_34') return 'pair_12';
    return 'screen_1';
  }
  function slotFitsMode(slot, mode) {
    if (mode === 'panoramic_1234') return slot === 'all_1234';
    if (mode === 'pairs_12_34') return slot === 'pair_12' || slot === 'pair_34';
    return slot.indexOf('screen_') === 0;
  }

  function normalizeItem(it) {
    it = it || {};
    const fit = it.fit === 'cover' || it.fit === 'fill' ? it.fit : 'contain';
    const anim = ANIM_LABELS[it.animation] ? it.animation : 'none';
    return {
      localId: it.localId || uid(),
      asset_id: it.asset_id || null,
      media_id: it.media_id || null,
      url: it.url || '',
      media_type: it.media_type || 'image',
      title: it.title || '',
      slot: it.slot || 'all_1234',
      x_pct: num(it.x_pct, 0),
      y_pct: num(it.y_pct, 0),
      w_pct: num(it.w_pct, 100),
      h_pct: num(it.h_pct, 100),
      fit: fit,
      bg_color: it.bg_color || '',
      opacity: num(it.opacity, 100),
      brightness: num(it.brightness, 100),
      contrast: num(it.contrast, 100),
      saturation: num(it.saturation, 100),
      grayscale: num(it.grayscale, 0),
      blur: num(it.blur, 0),
      animation: anim,
      animation_duration_ms: num(it.animation_duration_ms, 12000),
      duration_seconds: num(it.duration_seconds, 10),
      width_px: num(it.width_px, 0),
      height_px: num(it.height_px, 0),
      order: num(it.order, 0)
    };
  }

  function groupInfoForSlot(slot) {
    if (slot === 'all_1234') return { start: 0, count: 4 };
    if (slot === 'pair_12') return { start: 0, count: 2 };
    if (slot === 'pair_34') return { start: 2, count: 2 };
    if (slot === 'screen_5') return { start: 4, count: 1 };
    const m = /^screen_(\d+)$/.exec(slot || '');
    if (m) return { start: Math.max(0, parseInt(m[1], 10) - 1), count: 1 };
    return { start: 0, count: 1 };
  }

  /* Calcula, para cada pantalla que ocupa el item, el rectángulo visible
     (clip) y el rectángulo del media dentro de ese clip. */
    /* Calcula, para cada pantalla que ocupa el item, el rectangulo visible
     (clip) y el rectangulo del media dentro de ese clip.
     Las coords del item (x/y/w/h_pct) estan en % del canvas completo (4 pantallas).
     Se convierten a coords del grupo antes de partir por pantalla. */
    /* Calcula, para cada pantalla que ocupa el item, el rectangulo visible
     (clip) y el rectangulo del media dentro de ese clip.
     Coords del item en % del GRUPO (0-100 = todo el slot/pair/panoramico). */
  function screenFramesForItem(it) {
    const info = groupInfoForSlot(it.slot);
    if (!info.count) return [];
    const share = 100 / info.count;
    const x = clamp(num(it.x_pct, 0), 0, 100);
    const y = clamp(num(it.y_pct, 0), 0, 100);
    const w = clamp(num(it.w_pct, 100), 0, 100);
    const h = clamp(num(it.h_pct, 100), 0, 100);
    const res = [];

    for (let p = 0; p < info.count; p++) {
      const gx0 = p * share;
      const gx1 = gx0 + share;
      const ix0 = Math.max(x, gx0);
      const ix1 = Math.min(x + w, gx1);
      const iy0 = Math.max(y, 0);
      const iy1 = Math.min(y + h, 100);
      if (ix1 <= ix0 || iy1 <= iy0) continue;

      const clipLeft = (ix0 - gx0) / share * 100;
      const clipWidth = (ix1 - ix0) / share * 100;
      const clipTop = iy0;
      const clipHeight = iy1 - iy0;

      const localLeft = (x - gx0) / share * 100;
      const localWidth = w / share * 100;

      res.push({
        screenIndex: info.start + p,
        left: clipLeft,
        top: clipTop,
        width: clipWidth,
        height: clipHeight,
        mediaLeft: (localLeft - clipLeft) / clipWidth * 100,
        mediaTop: (y - clipTop) / clipHeight * 100,
        mediaWidth: localWidth / clipWidth * 100,
        mediaHeight: h / clipHeight * 100
      });
    }
    res.forEach(function (f, idx) {
      f.isFirst = idx === 0;
      f.isLast = idx === res.length - 1;
    });
    return res;
  }

  function mediaFilter(it) {
    const f = [];
    const brightness = num(it.brightness, 100);
    const contrast = num(it.contrast, 100);
    const saturation = num(it.saturation, 100);
    const grayscale = num(it.grayscale, 0);
    const blur = num(it.blur, 0);
    if (brightness !== 100) f.push('brightness(' + (brightness / 100) + ')');
    if (contrast !== 100) f.push('contrast(' + (contrast / 100) + ')');
    if (saturation !== 100) f.push('saturate(' + (saturation / 100) + ')');
    if (grayscale > 0) f.push('grayscale(' + grayscale + '%)');
    if (blur > 0) f.push('blur(' + blur + 'px)');
    return f.join(' ');
  }

  function mediaTag(it, extraStyle) {
    const fit = it.fit === 'contain' ? 'contain' : (it.fit === 'fill' ? 'fill' : 'cover');
    const cls = 'comp-media' + (it.animation && it.animation !== 'none' ? ' anim-' + it.animation : '');
    const styles = [
      'object-fit:' + fit,
      '--comp-opacity:' + (clamp(num(it.opacity, 100), 0, 100) / 100),
      '--comp-dur:' + Math.max(300, num(it.animation_duration_ms, 12000)) + 'ms'
    ];
    const filter = mediaFilter(it);
    if (filter) styles.push('filter:' + filter);
    if (extraStyle) styles.push(extraStyle);
    const style = styles.join(';');
    if (it.media_type === 'video') {
      const autoplay = state.previewPlay ? ' autoplay loop' : '';
      return '<video class="' + cls + '" src="' + esc(it.url) + '" muted playsinline draggable="false"' + autoplay + ' style="' + style + '"></video>';
    }
    return '<img class="' + cls + '" src="' + esc(it.url) + '" alt="' + esc(it.title || '') + '" draggable="false" style="' + style + '">';
  }

  /* Construye un "frame" (contenedor con clip + media interno).
     Se usa igual para el canvas y para los previews de los tiles. */
  function buildFrame(it, t, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = (opts.cls || 'placed') + (opts.selected ? ' selected' : '');
    el.style.left = t.left + '%';
    el.style.top = t.top + '%';
    el.style.width = t.width + '%';
    el.style.height = t.height + '%';
    if (it.bg_color) el.style.background = it.bg_color;

    const mediaStyle =
      'left:' + t.mediaLeft + '%;top:' + t.mediaTop + '%;' +
      'width:' + t.mediaWidth + '%;height:' + t.mediaHeight + '%';

    let html = mediaTag(it, mediaStyle);
    if (opts.showTag && t.isFirst) {
      html += '<span class="tag">' + esc(SLOT_LABELS[it.slot] || it.slot) + '</span>';
    }
    if (opts.showHandle && t.isLast) {
      html += '<span class="handle" data-handle="1"></span>';
    }
    el.innerHTML = html;
    return el;
  }

  function renderCanvas() {
    clearPlaced();

    const slotByIndex = {};
    Array.from(grid.querySelectorAll('.screen[data-screen-index]')).forEach(function (screen) {
      const inner = screen.querySelector('[data-slot-inner]');
      if (inner) slotByIndex[parseInt(screen.dataset.screenIndex, 10)] = inner;
    });

    const previews = Array.from(document.querySelectorAll('[data-tv-preview]'));
    const previewByIndex = {};
    previews.forEach(function (p) {
      previewByIndex[parseInt(p.dataset.tvPreview, 10)] = p;
    });

    state.items.forEach(function (it) {
      screenFramesForItem(it).forEach(function (t) {
        const slot = slotByIndex[t.screenIndex];
        if (slot) {
          const el = buildFrame(it, t, {
            cls: 'placed',
            selected: state.selectedItemId === it.localId,
            showTag: true,
            showHandle: true
          });
          el.dataset.localId = it.localId;
          el.addEventListener('pointerdown', function (e) { startDrag(e, it, slot); });
          el.addEventListener('click', function (e) {
            e.stopPropagation();
            if (state.selectedItemId !== it.localId) {
              state.selectedItemId = it.localId;
              renderCanvas();
              renderItemsList();
              syncInspector();
            }
          });
          slot.appendChild(el);
        }

        const pv = previewByIndex[t.screenIndex];
        if (pv) {
          const mirror = buildFrame(it, t, {
            cls: 'pv-item',
            selected: false,
            showTag: false,
            showHandle: false
          });
          pv.appendChild(mirror);
        }
      });
    });

    previews.forEach(function (pv) {
      if (!pv.children.length) {
        pv.innerHTML = '<span class="tv-empty">Sin contenido</span>';
      }
    });
  }

  function clearPlaced() {
    grid.querySelectorAll('.placed').forEach(function (n) { n.remove(); });
    document.querySelectorAll('[data-tv-preview]').forEach(function (n) { n.innerHTML = ''; });
  }

  function renderItemsList() {
    itemsList.innerHTML = '';
    if (!state.items.length) {
      itemsList.innerHTML = '<div class="empty">Sin capas asignadas. Arrastra un archivo de la galería a una pantalla o haz doble clic sobre él para agregarlo.</div>';
      return;
    }
    state.items.forEach(function (it, idx) {
      const row = document.createElement('div');
      row.className = 'item' + (state.selectedItemId === it.localId ? ' selected' : '');
      const thumb = it.media_type === 'video'
        ? '<video src="' + esc(it.url) + '" muted></video>'
        : '<img src="' + esc(it.url) + '" alt="">';
      row.innerHTML =
        '<div class="item-thumb">' + thumb + '</div>' +
        '<div class="item-info"><strong>' + esc(it.title || 'Archivo') + '</strong>' +
        '<small>' + esc(itemSummary(it)) + ' · ' + Math.round(it.w_pct) + '% × ' + Math.round(it.h_pct) + '%</small></div>' +
        '<div class="item-actions">' +
        '<button type="button" data-edit>Editar</button>' +
        '<button type="button" data-dup>Duplicar</button>' +
        '<button type="button" data-up' + (idx === 0 ? ' disabled' : '') + '>Subir</button>' +
        '<button type="button" data-down' + (idx === state.items.length - 1 ? ' disabled' : '') + '>Bajar</button>' +
        '<button type="button" class="danger" data-del>Quitar</button>' +
        '</div>';
      row.querySelector('[data-del]').onclick = function () { removeItem(it.localId); };
      row.querySelector('[data-edit]').onclick = function () { selectItem(it.localId); };
      row.querySelector('[data-dup]').onclick = function () { duplicateItem(it.localId); };
      row.querySelector('[data-up]').onclick = function () { moveItem(it.localId, -1); };
      row.querySelector('[data-down]').onclick = function () { moveItem(it.localId, 1); };
      itemsList.appendChild(row);
    });
  }

  function itemSummary(it) {
    const bits = [SLOT_LABELS[it.slot] || it.slot];
    const dims = itemDims(it);
    const res = dims ? resolutionShort(dims.width, dims.height) : '';
    if (res) bits.push(res);
    const fitLabel = FIT_LABELS[it.fit] || it.fit;
    if (fitLabel) bits.push(fitLabel);
    if (it.opacity < 100) bits.push('Opacidad ' + it.opacity + '%');
    if (it.animation && it.animation !== 'none') bits.push(ANIM_LABELS[it.animation] || it.animation);
    if (it.grayscale > 0) bits.push('Grises');
    if (it.blur > 0) bits.push('Desenfoque');
    return bits.join(' · ');
  }

  function itemDims(it) {
    if (it.width_px && it.height_px) return { width: it.width_px, height: it.height_px };
    if (it.asset_id) {
      const a = MEDIA.find(function (m) { return String(m.id) === String(it.asset_id); });
      if (a && a.width && a.height) return { width: a.width, height: a.height };
    }
    return null;
  }

  function resolutionShort(w, h) {
    if (!w || !h) return '';
    const g = gcd(w, h);
    return (w / g) + ':' + (h / g) + ' · ' + w + '×' + h;
  }

  function gcd(a, b) { while (b) { const t = b; b = a % b; a = t; } return a; }

  function mediaResolutionShort(m) {
    if (!m.width || !m.height) return '';
    return m.width + '×' + m.height;
  }

  function startDrag(e, it, slot) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    state.selectedItemId = it.localId;
    const isHandle = e.target && e.target.dataset && e.target.dataset.handle;

    const info = groupInfoForSlot(it.slot);
    const screenEls = [];
    for (let p = 0; p < info.count; p++) {
      const sc = grid.querySelector('.screen[data-screen-index="' + (info.start + p) + '"] [data-slot-inner]');
      if (sc) screenEls.push(sc);
    }
    let groupRect;
    if (screenEls.length) {
      const first = screenEls[0].getBoundingClientRect();
      const last = screenEls[screenEls.length - 1].getBoundingClientRect();
      groupRect = { left: first.left, top: first.top, width: Math.max(1, last.right - first.left), height: Math.max(1, first.height) };
    } else {
      const r = slot.getBoundingClientRect();
      groupRect = { left: r.left, top: r.top, width: Math.max(1, r.width), height: Math.max(1, r.height) };
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const start = { x: it.x_pct, y: it.y_pct, w: it.w_pct, h: it.h_pct };
    const mode = isHandle ? 'resize' : 'move';
    const dragged = e.currentTarget;
    const slotScreen = slot.closest ? slot.closest('.screen[data-screen-index]') : null;
    const slotIdx = slotScreen ? parseInt(slotScreen.dataset.screenIndex, 10) : null;
    let raf = null;

    document.body.classList.add('dragging-active');

    function applyVisual() {
      raf = null;
      if (!dragged) return;
      const frames = screenFramesForItem(it);
      if (!frames.length) return;
      const t = (slotIdx != null ? frames.find(function (f) { return f.screenIndex === slotIdx; }) : null) || frames[0];
      dragged.style.left = t.left + '%';
      dragged.style.top = t.top + '%';
      dragged.style.width = t.width + '%';
      dragged.style.height = t.height + '%';
      const media = dragged.querySelector('.comp-media');
      if (media) {
        media.style.left = t.mediaLeft + '%';
        media.style.top = t.mediaTop + '%';
        media.style.width = t.mediaWidth + '%';
        media.style.height = t.mediaHeight + '%';
      }
    }

    function schedule() {
      if (raf == null) raf = window.requestAnimationFrame(applyVisual);
    }

    function onMove(ev) {
      if (e.pointerId !== undefined && ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      ev.preventDefault();
      const dxPct = ((ev.clientX - startX) / groupRect.width) * 100;
      const dyPct = ((ev.clientY - startY) / groupRect.height) * 100;
      if (mode === 'move') {
        it.x_pct = clamp(start.x + dxPct, 0, Math.max(0, 100 - start.w));
        it.y_pct = clamp(start.y + dyPct, 0, Math.max(0, 100 - start.h));
      } else {
        it.w_pct = clamp(start.w + dxPct, 5, 100 - start.x);
        it.h_pct = clamp(start.h + dyPct, 5, 100 - start.y);
      }
      try {
        var els = document.elementsFromPoint(ev.clientX, ev.clientY) || [];
        var zone = null;
        for (var i = 0; i < els.length; i++) {
          var z = els[i].closest ? els[i].closest('.screen[data-screen-index], .tv-tile[data-screen-index]') : null;
          if (z) { zone = z; break; }
        }
        clearDropHighlights();
        if (zone) zone.classList.add('drag-over');
      } catch (err) {}
      schedule();
    }

    function onUp(ev) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('dragging-active');
      if (raf != null) { window.cancelAnimationFrame(raf); raf = null; }

      try {
        var cx = ev && ev.clientX;
        var cy = ev && ev.clientY;
        if (typeof cx === 'number' && typeof cy === 'number') {
          var els = document.elementsFromPoint(cx, cy) || [];
          var zone = null;
          for (var i = 0; i < els.length; i++) {
            var z = els[i].closest ? els[i].closest('.screen[data-screen-index], .tv-tile[data-screen-index]') : null;
            if (z) { zone = z; break; }
          }
          if (zone) {
            var idx = parseInt(zone.dataset.screenIndex, 10);
            if (isFinite(idx)) {
              var newSlot = dropSlotForScreen(idx);
              if (newSlot && newSlot !== it.slot) {
                // Al mover a otro grupo, ajustar la capa al grupo destino para evitar desfases.
                it.slot = newSlot;
                it.x_pct = 0;
                it.y_pct = 0;
                it.w_pct = 100;
                it.h_pct = 100;
                state.targetSlot = newSlot;
                setStatus('Capa movida a ' + (SLOT_LABELS[newSlot] || newSlot) + '.', 'ok');
              }
            }
          }
        }
      } catch (err) {}

      clearDropHighlights();
      renderCanvas();
      renderItemsList();
      syncInspector();
      syncTargetSlotUI();
    }

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function getSelected() {
    return state.items.find(function (x) { return x.localId === state.selectedItemId; }) || null;
  }

  function selectItem(localId) {
    state.selectedItemId = localId;
    renderCanvas();
    renderItemsList();
    syncInspector();
  }

  function removeItem(localId) {
    state.items = state.items.filter(function (x) { return x.localId !== localId; });
    if (state.selectedItemId === localId) state.selectedItemId = null;
    renderCanvas();
    renderItemsList();
    syncInspector();
  }

  function duplicateItem(localId) {
    const idx = state.items.findIndex(function (x) { return x.localId === localId; });
    if (idx < 0) return;
    const copy = Object.assign({}, state.items[idx], { localId: uid() });
    state.items.splice(idx + 1, 0, copy);
    state.selectedItemId = copy.localId;
    setStatus('Capa duplicada.', 'ok');
    renderCanvas();
    renderItemsList();
    syncInspector();
  }

  function moveItem(localId, dir) {
    const idx = state.items.findIndex(function (x) { return x.localId === localId; });
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= state.items.length) return;
    const tmp = state.items[idx];
    state.items[idx] = state.items[to];
    state.items[to] = tmp;
    renderCanvas();
    renderItemsList();
  }

  function moveSelectedTo(edge) {
    const selected = getSelected();
    if (!selected) return;
    const idx = state.items.findIndex(function (x) { return x.localId === selected.localId; });
    if (idx < 0) return;
    state.items.splice(idx, 1);
    if (edge === 'front') state.items.push(selected);
    else state.items.unshift(selected);
    renderCanvas();
    renderItemsList();
    syncInspector();
  }

  function setOut(el, value) {
    if (el) el.textContent = value;
  }

  function syncInspector() {
    if (!inspBody) return;
    const it = getSelected();
    if (!it) {
      inspName.textContent = 'Propiedades de la capa';
      inspSub.textContent = 'Selecciona una capa en el lienzo o en la lista.';
      inspQuick.hidden = true;
      inspEmpty.hidden = false;
      inspBody.hidden = true;
      return;
    }
    inspName.textContent = (it.title || 'Capa') + ' · ' + (SLOT_LABELS[it.slot] || it.slot);
    inspSub.textContent = 'Personaliza cómo se ve esta capa en las pantallas.';
    inspQuick.hidden = false;
    inspEmpty.hidden = true;
    inspBody.hidden = false;

    inspSlot.value = it.slot;
    inspFit.value = it.fit;
    inspX.value = Math.round(it.x_pct);
    inspY.value = Math.round(it.y_pct);
    inspW.value = Math.round(it.w_pct);
    inspH.value = Math.round(it.h_pct);
    inspOpacity.value = it.opacity;
    setOut(inspOpacityOut, it.opacity + '%');
    const hasBg = !!it.bg_color;
    inspBgTransparent.checked = !hasBg;
    inspBg.disabled = !hasBg;
    inspBg.value = /^#[0-9a-fA-F]{6}$/.test(it.bg_color || '') ? it.bg_color : '#000000';
    inspBrightness.value = it.brightness;
    setOut(inspBrightnessOut, it.brightness + '%');
    inspContrast.value = it.contrast;
    setOut(inspContrastOut, it.contrast + '%');
    inspSaturation.value = it.saturation;
    setOut(inspSaturationOut, it.saturation + '%');
    inspGrayscale.value = it.grayscale;
    setOut(inspGrayscaleOut, it.grayscale + '%');
    inspBlur.value = it.blur;
    setOut(inspBlurOut, it.blur + ' px');
    inspAnimation.value = it.animation;
    inspAnimDur.value = (it.animation_duration_ms / 1000).toFixed(1).replace(/\.0$/, '');
    inspAnimDur.disabled = it.animation === 'none';
    if (inspResolution) inspResolution.textContent = itemResolutionLabel(it);
  }

  function itemResolutionLabel(it) {
    const dims = itemDims(it);
    if (!dims) return 'Por detectar';
    return dims.width + ' × ' + dims.height + ' px (' + resolutionShort(dims.width, dims.height).split(' · ')[0] + ')';
  }

  function bindInspector() {
    if (!inspBody) return;

    inspSlot.addEventListener('change', function () {
      const it = getSelected(); if (!it) return;
      it.slot = inspSlot.value;
      renderCanvas();
      renderItemsList();
      syncInspector();
      paintGrouping();
    });
    inspFit.addEventListener('change', function () {
      const it = getSelected(); if (!it) return;
      it.fit = inspFit.value;
      renderCanvas();
      renderItemsList();
    });

    function bindGeometry(input, key, min, max) {
      if (!input) return;
      input.addEventListener('input', function () {
        const it = getSelected(); if (!it) return;
        const raw = parseFloat(input.value);
        if (!isFinite(raw)) return;
        it[key] = clamp(raw, min, max);
        renderCanvas();
        renderItemsList();
      });
      input.addEventListener('change', function () {
        const it = getSelected(); if (!it) return;
        input.value = Math.round(it[key]);
      });
    }
    bindGeometry(inspX, 'x_pct', 0, 100);
    bindGeometry(inspY, 'y_pct', 0, 100);
    bindGeometry(inspW, 'w_pct', 5, 100);
    bindGeometry(inspH, 'h_pct', 5, 100);

    function bindSlider(input, out, key, suffix, min, max) {
      if (!input) return;
      input.addEventListener('input', function () {
        const it = getSelected(); if (!it) return;
        const raw = parseFloat(input.value);
        if (!isFinite(raw)) return;
        it[key] = Math.round(clamp(raw, min, max));
        setOut(out, it[key] + suffix);
        renderCanvas();
        renderItemsList();
      });
    }
    bindSlider(inspOpacity, inspOpacityOut, 'opacity', '%', 0, 100);
    bindSlider(inspBrightness, inspBrightnessOut, 'brightness', '%', 0, 200);
    bindSlider(inspContrast, inspContrastOut, 'contrast', '%', 0, 200);
    bindSlider(inspSaturation, inspSaturationOut, 'saturation', '%', 0, 200);
    bindSlider(inspGrayscale, inspGrayscaleOut, 'grayscale', '%', 0, 100);
    bindSlider(inspBlur, inspBlurOut, 'blur', ' px', 0, 20);

    inspBgTransparent.addEventListener('change', function () {
      const it = getSelected(); if (!it) return;
      if (inspBgTransparent.checked) {
        it.bg_color = '';
      } else {
        it.bg_color = /^#[0-9a-fA-F]{6}$/.test(inspBg.value) ? inspBg.value : '#000000';
      }
      inspBg.disabled = inspBgTransparent.checked;
      renderCanvas();
      renderItemsList();
    });
    inspBg.addEventListener('input', function () {
      const it = getSelected(); if (!it) return;
      if (inspBgTransparent.checked) {
        inspBgTransparent.checked = false;
        inspBg.disabled = false;
      }
      it.bg_color = inspBg.value;
      renderCanvas();
      renderItemsList();
    });

    inspAnimation.addEventListener('change', function () {
      const it = getSelected(); if (!it) return;
      it.animation = inspAnimation.value;
      inspAnimDur.disabled = it.animation === 'none';
      renderCanvas();
      renderItemsList();
    });
    inspAnimDur.addEventListener('input', function () {
      const it = getSelected(); if (!it) return;
      const secs = parseFloat(inspAnimDur.value);
      if (!isFinite(secs)) return;
      it.animation_duration_ms = Math.round(clamp(secs, 0.5, 120) * 1000);
      renderCanvas();
    });
    inspAnimDur.addEventListener('change', function () {
      const it = getSelected(); if (!it) return;
      const secs = parseFloat(inspAnimDur.value);
      if (!isFinite(secs)) {
        inspAnimDur.value = (it.animation_duration_ms / 1000).toFixed(1).replace(/\.0$/, '');
      }
    });

    const resetBtn = document.getElementById('inspResetEffects');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        const it = getSelected(); if (!it) return;
        it.opacity = 100;
        it.brightness = 100;
        it.contrast = 100;
        it.saturation = 100;
        it.grayscale = 0;
        it.blur = 0;
        it.bg_color = '';
        it.animation = 'none';
        it.animation_duration_ms = 12000;
        renderCanvas();
        renderItemsList();
        syncInspector();
      });
    }
    const dupBtn = document.getElementById('inspDup');
    if (dupBtn) dupBtn.addEventListener('click', function () {
      const it = getSelected(); if (!it) return;
      duplicateItem(it.localId);
    });
    const frontBtn = document.getElementById('inspFront');
    if (frontBtn) frontBtn.addEventListener('click', function () { moveSelectedTo('front'); });
    const backBtn = document.getElementById('inspBack');
    if (backBtn) backBtn.addEventListener('click', function () { moveSelectedTo('back'); });
    const delBtn = document.getElementById('inspDel');
    if (delBtn) delBtn.addEventListener('click', function () {
      const it = getSelected(); if (!it) return;
      removeItem(it.localId);
    });

    function applyFull(fit) {
      const it = getSelected(); if (!it) return;
      it.x_pct = 0; it.y_pct = 0; it.w_pct = 100; it.h_pct = 100; it.fit = fit;
      renderCanvas();
      renderItemsList();
      syncInspector();
    }
    if (inspFitFull) inspFitFull.addEventListener('click', function () { applyFull('contain'); });
    if (inspFillFull) inspFillFull.addEventListener('click', function () { applyFull('cover'); });
  }

  /* ------------------ Destino / modo ------------------ */

  function paintGrouping() {
    const tiles = Array.from(document.querySelectorAll('.tv-tile[data-screen-index]'));
    tiles.forEach(function (tile) {
      const idx = parseInt(tile.dataset.screenIndex, 10);
      tile.classList.remove('selected', 'in-pair', 'in-pan');
      const badge = tile.querySelector('[data-badge]');
      let label = 'Individual';

      if (state.mode === 'pairs_12_34') {
        tile.classList.add('in-pair');
        label = idx < 2 ? 'Par 1-2' : 'Par 3-4';
      } else if (state.mode === 'panoramic_1234') {
        tile.classList.add('in-pan');
        label = 'Grupo 1-4';
      }

      if (state.targetSlot === 'all_1234' && idx < 4) {
        tile.classList.add('selected');
        label = 'Grupo 1-4';
      }
      if (state.targetSlot === 'pair_12' && (idx === 0 || idx === 1)) {
        tile.classList.add('selected');
        label = 'Par 1-2';
      }
      if (state.targetSlot === 'pair_34' && (idx === 2 || idx === 3)) {
        tile.classList.add('selected');
        label = 'Par 3-4';
      }
      if (state.targetSlot === 'screen_' + (idx + 1)) {
        tile.classList.add('selected');
        label = 'Pantalla ' + (idx + 1);
      }
      if (badge) badge.textContent = label;
    });
  }

  function syncTargetSlotUI() {
    if (slotEl && slotEl.value !== state.targetSlot) {
      slotEl.value = state.targetSlot;
    }
    paintGrouping();
  }

  function setTargetSlot(slot) {
    if (!slot) return;
    state.targetSlot = slot;
    syncTargetSlotUI();
  }

  function remapItemsToMode(mode) {
    state.items.forEach(function (it) {
      if (slotFitsMode(it.slot, mode)) return;
      var info = groupInfoForSlot(it.slot);
      if (mode === 'panoramic_1234') {
        it.slot = 'all_1234';
      } else if (mode === 'pairs_12_34') {
        it.slot = info.start < 2 ? 'pair_12' : 'pair_34';
      } else {
        it.slot = 'screen_' + (Math.min(3, info.start) + 1);
      }
      it.x_pct = 0; it.y_pct = 0; it.w_pct = 100; it.h_pct = 100;
    });
  }

  function setMode(mode, keepSlot) {
    var changed = state.mode !== mode;
    state.mode = mode;
    if (modeEl) modeEl.value = mode;
    var modeSelect = document.getElementById('compModeSelect');
    if (modeSelect && modeSelect.value !== mode) modeSelect.value = mode;
    if (groupChip) groupChip.textContent = MODE_LABELS[mode] || mode;
    document.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    if (!keepSlot || !slotFitsMode(state.targetSlot, mode)) {
      setTargetSlot(defaultSlotForMode(mode));
    } else {
      syncTargetSlotUI();
    }
    if (changed) remapItemsToMode(mode);
    renderCanvas();
    renderItemsList();
    syncInspector();
  }

  function dropSlotForScreen(idx) {
    if (state.mode === 'panoramic_1234') return 'all_1234';
    if (state.mode === 'pairs_12_34') return idx < 2 ? 'pair_12' : 'pair_34';
    return 'screen_' + (idx + 1);
  }

  /* ------------------ Agregar contenido ------------------ */

  function applyVideoDurationFromUrl(url) {
    if (!url) return;
    try {
      var v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = function () {
        var secs = Math.max(3, Math.min(300, Math.round(v.duration || 0)));
        if (!secs || !isFinite(secs)) return;
        if (durEl) durEl.value = String(secs);
        state.duration = secs;
        var hint = document.getElementById('durVideoHint');
        if (hint) {
          hint.style.display = '';
          hint.textContent = 'Duraci\u00f3n del video: ' + secs + 's. Pod\u00e9s bajarla si quer\u00e9s acortarlo.';
        }
      };
      v.src = url;
    } catch (e) {}
  }

  function addMediaToSlot(mediaId, slot) {
    const media = MEDIA.find(function (m) { return String(m.id) === String(mediaId); });
    if (!media) {
      setStatus('Selecciona un archivo de la galer\u00eda.', 'err');
      return null;
    }
    slot = slot || state.targetSlot || defaultSlotForMode(state.mode);
    const fit = (state.defaultFit === 'cover' || state.defaultFit === 'fill') ? state.defaultFit : 'contain';
    const item = normalizeItem({
      asset_id: media.id,
      url: media.url,
      media_type: media.type,
      title: media.title,
      slot: slot,
      x_pct: 0,
      y_pct: 0,
      w_pct: 100,
      h_pct: 100,
      fit: fit,
      width_px: media.width || 0,
      height_px: media.height || 0,
      duration_seconds: parseInt(durEl.value || '10', 10) || 10,
      order: state.items.length
    });
    state.items.push(item);
    state.selectedItemId = item.localId;
    if (media.type === 'video') {
      applyVideoDurationFromUrl(media.url);
    }
    const res = mediaResolutionShort(media);
    setStatus('Contenido agregado a ' + (SLOT_LABELS[slot] || slot) + (res ? ' - ' + res + ' px' : '') + '.', 'ok');
    renderCanvas();
    renderItemsList();
    syncInspector();
    return item;
  }

  function addItem() {
    addMediaToSlot(state.selectedMediaId, state.targetSlot);
  }

  /* ------------------ Drop zones ------------------ */

  function clearDropHighlights() {
    document.querySelectorAll('.drag-over').forEach(function (n) {
      n.classList.remove('drag-over');
    });
  }

  function droppedMediaRaw(e) {
    if (!e.dataTransfer) return '';
    try {
      return e.dataTransfer.getData('application/x-composition-media') || e.dataTransfer.getData('text/plain') || '';
    } catch (err) {
      return '';
    }
  }

  function bindDropZones() {
    const zones = document.querySelectorAll('.screen[data-screen-index], .tv-tile[data-screen-index]');
    zones.forEach(function (zone) {
      zone.addEventListener('dragenter', function (e) {
        e.preventDefault();
        clearDropHighlights();
        zone.classList.add('drag-over');
      });
      zone.addEventListener('dragover', function (e) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        zone.classList.add('drag-over');
      });
      zone.addEventListener('dragleave', function (e) {
        if (e.relatedTarget && zone.contains(e.relatedTarget)) return;
        zone.classList.remove('drag-over');
      });
      zone.addEventListener('drop', function (e) {
        e.preventDefault();
        const raw = droppedMediaRaw(e);
        const idx = parseInt(zone.dataset.screenIndex, 10);
        clearDropHighlights();
        if (!raw || !isFinite(idx)) return;
        const media = MEDIA.find(function (m) { return String(m.id) === String(raw); });
        if (!media) {
          setStatus('No se reconoció el archivo arrastrado.', 'err');
          return;
        }
        const slot = dropSlotForScreen(idx);
        state.selectedMediaId = media.id;
        setTargetSlot(slot);
        addMediaToSlot(media.id, slot);
      });
    });
  }

  /* ------------------ Guardar / lanzar / detener ------------------ */

  function buildPayload() {
    return {
      id: state.id,
      name: (nameEl.value || '').trim() || 'Composición',
      mode: modeEl.value,
      duration_seconds: parseInt(durEl.value || '10', 10) || 10,
      playback_trigger: triggerEl ? triggerEl.value : 'manual',
      background_color: state.background || '#000000',
      background_asset_id: state.backgroundAssetId || null,
      items: state.items.map(function (it, idx) {
        return {
          asset_id: it.asset_id,
          media_id: it.media_id,
          slot: it.slot,
          x_pct: it.x_pct,
          y_pct: it.y_pct,
          w_pct: it.w_pct,
          h_pct: it.h_pct,
          fit: it.fit,
          bg_color: it.bg_color,
          opacity: it.opacity,
          brightness: it.brightness,
          contrast: it.contrast,
          saturation: it.saturation,
          grayscale: it.grayscale,
          blur: it.blur,
          animation: it.animation,
          animation_duration_ms: it.animation_duration_ms,
          duration_seconds: it.duration_seconds || 10,
          order: idx
        };
      })
    };
  }

  function syncDeleteButton() {
    // btnDelete por fila en composiciones guardadas
  }

  async function saveComposition() {
    setStatus('Guardando...', '');
    try {
      const res = await fetch(SAVE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: JSON.stringify(buildPayload())
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudo guardar la composición.', 'err');
        return null;
      }
      state.id = data.id;
      state.name = data.name || state.name;
      if (savedCompEl) {
        Array.from(savedCompEl.options).forEach(function (opt) {
          if (!opt.value) opt.remove();
        });
        let opt = savedCompEl.querySelector('option[value="' + data.id + '"]');
        if (!opt) {
          opt = document.createElement('option');
          opt.value = data.id;
          savedCompEl.appendChild(opt);
        }
        opt.textContent = state.name || 'Composición';
        savedCompEl.value = String(data.id);
      }
      syncDeleteButton();
      updateSaveMeta(data.updated_at || new Date().toISOString());
      if (typeof data.is_active === 'boolean') syncActiveBadges(data.is_active);
      try { history.replaceState(null, '', window.location.pathname + '?comp=' + data.id); } catch (e) {}
      const trig = data.trigger || (triggerEl ? triggerEl.value : 'manual');
      if (data.activated === false) {
        setStatus('Composici\u00f3n guardada. Agrega al menos una capa para reproducirla en pantallas.', 'warn');
        if (compBarNote) compBarNote.textContent = 'Composici\u00f3n guardada (sin capas): ' + (state.name || '');
      } else if (trig === 'manual' && data.started_at_ms) {
        setStatus('Composici\u00f3n guardada y reproduci\u00e9ndose en pantallas (' + (data.seconds || 10) + ' s).', 'ok');
        if (compBarNote) compBarNote.textContent = 'Composici\u00f3n activa: ' + (state.name || '');
      } else if (data.trigger) {
        const tlabel = (typeof TRIGGER_LABELS !== 'undefined' && TRIGGER_LABELS[trig]) ? TRIGGER_LABELS[trig] : trig;
        setStatus('Composici\u00f3n guardada y activada: ' + tlabel + '.', 'ok');
        if (compBarNote) compBarNote.textContent = 'Composici\u00f3n activa: ' + (state.name || '');
      } else {
        setStatus('Composici\u00f3n guardada.', 'ok');
        if (compBarNote) compBarNote.textContent = 'Composici\u00f3n guardada: ' + (state.name || '');
      }
      return data;
    } catch (err) {
      setStatus('Error de conexión al guardar.', 'err');
      return null;
    }
  }

  async function launch() {
    const saved = await saveComposition();
    if (!saved || !state.id) return;
    const trigger = triggerEl ? triggerEl.value : 'manual';
    const triggerLabel = TRIGGER_LABELS[trigger] || trigger;
    setStatus(trigger === 'manual' ? 'Reproduciendo composición...' : 'Programando reproducción...', '');
    try {
      const seconds = parseInt((durEl && durEl.value) || '10', 10) || 10;
      const res = await fetch(LAUNCH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: JSON.stringify({
          composition_id: state.id,
          seconds: seconds,
          trigger: trigger
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudo reproducir.', 'err');
        return;
      }
      syncActiveBadges(true);
      if (trigger === 'manual') {
        setStatus('Reproduciendo en las pantallas durante ' + data.seconds + ' segundos.', 'ok');
      } else {
        setStatus('Reproducción programada: ' + triggerLabel + '.', 'ok');
      }
    } catch (err) {
      setStatus('Error de conexión al reproducir.', 'err');
    }
  }

  async function stopLive() {
    try {
      const res = await fetch(STOP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: '{}'
      });
      const data = await res.json();
      if (data.ok) {
        setStatus('Composici\u00f3n desactivada. Las pantallas vuelven al bucle.', 'ok');
        window.location.reload();
      }
    } catch (err) {
      setStatus('Error de conexi\u00f3n al desactivar.', 'err');
    }
  }

  async function activateComposition(compId) {
    const id = parseInt(compId, 10);
    if (!id) return;
    setStatus('Activando composici\u00f3n...', '');
    try {
      const res = await fetch(LAUNCH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: JSON.stringify({ composition_id: id })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudo activar la composici\u00f3n.', 'err');
        return;
      }
      setStatus('Composici\u00f3n activada.', 'ok');
      window.location.reload();
    } catch (err) {
      setStatus('Error de conexi\u00f3n al activar.', 'err');
    }
  }

  async function deleteComposition(idArg) {
    const raw = (idArg && typeof idArg === 'object' && ('preventDefault' in idArg)) ? null : idArg;
    const id = parseInt(raw || state.id, 10);
    if (!id) return;
    if (!(await showConfirm('Eliminar composici\u00f3n', '\u00bfEliminar esta composici\u00f3n guardada? Esta acci\u00f3n no se puede deshacer.', 'Eliminar'))) return;
    setStatus('Eliminando composici\u00f3n...', '');
    try {
      const res = await fetch(DELETE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: JSON.stringify({ id: id })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudo eliminar la composici\u00f3n.', 'err');
        return;
      }
      setStatus('Composici\u00f3n eliminada.', 'ok');
      if (state.id && id === state.id) {
        window.location.href = window.location.pathname + '?nueva=1';
      } else {
        window.location.reload();
      }
    } catch (err) {
      setStatus('Error de conexi\u00f3n al eliminar.', 'err');
    }
  }

/* ------------------ Fondo ------------------ */

  function bgCssUrl(url) {
    return 'url("' + String(url || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '")';
  }

  function applyBackground() {
    const color = state.background || '#000000';
    if (cpRoot) {
      cpRoot.style.setProperty('--comp-bg', color);
      cpRoot.style.setProperty('--comp-bg-image', state.backgroundUrl ? bgCssUrl(state.backgroundUrl) : 'none');
    }
    if (bgColorPick) bgColorPick.value = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#000000';
    if (bgColorValue) bgColorValue.textContent = color.toUpperCase();
    if (bgCurrentDot) {
      bgCurrentDot.style.backgroundColor = color;
      bgCurrentDot.style.backgroundImage = state.backgroundUrl ? bgCssUrl(state.backgroundUrl) : 'none';
    }
    if (bgCurrentLabel) {
      bgCurrentLabel.textContent = state.backgroundUrl ? 'Fondo con imagen' : ('Color ' + color.toUpperCase());
    }
  }

  function setBgModalStatus(msg, kind) {
    if (!bgModalStatus) return;
    bgModalStatus.textContent = msg || '';
    bgModalStatus.className = 'bg-modal-status' + (kind ? ' ' + kind : '');
  }

  function renderBgGrid() {
    if (!bgGrid) return;
    bgGrid.innerHTML = '';
    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'bg-option none' + (!state.backgroundAssetId ? ' selected' : '');
    const noneThumb = document.createElement('span');
    noneThumb.className = 'bg-option-thumb';
    noneThumb.textContent = 'Sin imagen';
    const noneName = document.createElement('span');
    noneName.className = 'bg-option-name';
    noneName.textContent = 'Solo color';
    none.appendChild(noneThumb);
    none.appendChild(noneName);
    none.onclick = function () {
      state.backgroundAssetId = null;
      state.backgroundUrl = '';
      applyBackground();
      renderBgGrid();
      setBgModalStatus('Fondo con color ' + (state.background || '#000000').toUpperCase() + '.');
    };
    bgGrid.appendChild(none);

    const images = MEDIA.filter(function (m) { return m.type !== 'video'; });
    if (!images.length) {
      const empty = document.createElement('div');
      empty.className = 'bg-empty';
      empty.textContent = 'Sube una imagen para usarla como fondo.';
      bgGrid.appendChild(empty);
      return;
    }
    images.forEach(function (m) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bg-option' + (String(state.backgroundAssetId) === String(m.id) ? ' selected' : '');
      const thumb = document.createElement('span');
      thumb.className = 'bg-option-thumb';
      thumb.style.backgroundImage = bgCssUrl(m.url);
      const name = document.createElement('span');
      name.className = 'bg-option-name';
      name.textContent = m.title || 'Imagen';
      btn.appendChild(thumb);
      btn.appendChild(name);
      btn.onclick = function () {
        state.backgroundAssetId = m.id;
        state.backgroundUrl = m.url;
        applyBackground();
        renderBgGrid();
        setBgModalStatus('Imagen de fondo seleccionada.');
      };
      bgGrid.appendChild(btn);
    });
  }

  function openBgModal() {
    if (!bgModal) return;
    applyBackground();
    renderBgGrid();
    setBgModalStatus('');
    bgModal.hidden = false;
  }

  function closeBgModal() {
    if (!bgModal) return;
    bgModal.hidden = true;
    state.pickUploadedAsBackground = false;
  }

  /* ------------------ Galería ------------------ */

  function assetDeleteUrl(id) {
    return ASSET_DELETE_URL.replace('/archivo/0/', '/archivo/' + encodeURIComponent(id) + '/');
  }

  async function deleteAsset(media) {
    if (!media) return;
    if (!(await showConfirm('Eliminar archivo', '\u00bfEliminar "' + (media.title || 'este archivo') + '" de la galer\u00eda? Tambi\u00e9n se quitar\u00e1 de las capas y fondos que lo usen.', 'Eliminar'))) return;
    setStatus('Eliminando archivo...', '');
    try {
      const res = await fetch(assetDeleteUrl(media.id), {
        method: 'POST',
        headers: { 'X-CSRFToken': CSRF },
        body: '{}'
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudo eliminar el archivo.', 'err');
        return;
      }
      const mid = String(media.id);
      const idx = MEDIA.findIndex(function (m) { return String(m.id) === mid; });
      if (idx >= 0) MEDIA.splice(idx, 1);
      state.items = state.items.filter(function (it) { return String(it.asset_id) !== mid; });
      if (state.selectedItemId && !state.items.some(function (it) { return it.localId === state.selectedItemId; })) {
        state.selectedItemId = null;
      }
      if (state.selectedMediaId != null && String(state.selectedMediaId) === mid) {
        state.selectedMediaId = null;
      }
      let bgChanged = false;
      if (state.backgroundAssetId != null && String(state.backgroundAssetId) === mid) {
        state.backgroundAssetId = null;
        state.backgroundUrl = '';
        applyBackground();
        bgChanged = true;
      }
      renderAll();
      syncInspector();
      if (bgModal && !bgModal.hidden) {
        renderBgGrid();
        if (bgChanged) setBgModalStatus('La imagen de fondo fue eliminada.');
      }
      setStatus('Archivo eliminado de la galería.', 'ok');
    } catch (err) {
      setStatus('Error de conexión al eliminar.', 'err');
    }
  }

  function refreshResolutionUI() {
    const spans = document.querySelectorAll('[data-res-id]');
    spans.forEach(function (span) {
      const id = span.dataset.resId;
      const m = MEDIA.find(function (x) { return String(x.id) === String(id); });
      if (!m) return;
      const resShort = mediaResolutionShort(m);
      if (resShort) {
        span.textContent = resShort;
        span.hidden = false;
      } else {
        span.hidden = true;
      }
    });
    const it = getSelected();
    if (it && inspResolution) inspResolution.textContent = itemResolutionLabel(it);
  }

  function isAssetSelected(id) {
    return (state.selectedAssetIds || []).some(function (x) { return String(x) === String(id); });
  }

  function syncAssetSelectionUi() {
    const count = (state.selectedAssetIds || []).length;
    if (btnSelectAssets) {
      btnSelectAssets.textContent = state.selectMode ? 'Cancelar selecci?n' : 'Seleccionar';
      btnSelectAssets.classList.toggle('active', !!state.selectMode);
    }
    if (btnDeleteAssets) {
      btnDeleteAssets.style.display = (state.selectMode && count > 0) ? '' : 'none';
      btnDeleteAssets.textContent = count > 0 ? ('Eliminar seleccionados (' + count + ')') : 'Eliminar seleccionados';
    }
  }

  function toggleAssetSelection(id) {
    const sid = String(id);
    const list = Array.isArray(state.selectedAssetIds) ? state.selectedAssetIds.slice() : [];
    const idx = list.findIndex(function (x) { return String(x) === sid; });
    if (idx >= 0) list.splice(idx, 1); else list.push(id);
    state.selectedAssetIds = list;
    syncAssetSelectionUi();
  }

  function clearAssetSelection() {
    state.selectedAssetIds = [];
    syncAssetSelectionUi();
  }

  async function deleteSelectedAssets() {
    const ids = (state.selectedAssetIds || []).slice();
    if (!ids.length) return;
    if (!(await showConfirm('Eliminar archivos', '\u00bfEliminar ' + ids.length + ' archivo(s) seleccionado(s)? Tambi?n se quitar?n de las capas y fondos que los usen.', 'Eliminar'))) return;
    setStatus('Eliminando archivos...', '');
    try {
      const res = await fetch(ASSETS_DELETE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
        body: JSON.stringify({ ids: ids })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudieron eliminar los archivos.', 'err');
        return;
      }
      const idSet = {};
      ids.forEach(function (id) { idSet[String(id)] = true; });
      MEDIA = MEDIA.filter(function (m) { return !idSet[String(m.id)]; });
      state.items = state.items.filter(function (it) { return !idSet[String(it.asset_id)]; });
      if (state.selectedItemId && !state.items.some(function (it) { return it.localId === state.selectedItemId; })) {
        state.selectedItemId = null;
      }
      if (state.selectedMediaId != null && idSet[String(state.selectedMediaId)]) {
        state.selectedMediaId = null;
      }
      let bgChanged = false;
      if (state.backgroundAssetId != null && idSet[String(state.backgroundAssetId)]) {
        state.backgroundAssetId = null;
        state.backgroundUrl = '';
        applyBackground();
        bgChanged = true;
      }
      clearAssetSelection();
      renderAll();
      syncInspector();
      if (bgModal && !bgModal.hidden) {
        renderBgGrid();
        if (bgChanged) setBgModalStatus('La imagen de fondo fue eliminada.');
      }
      setStatus((data.deleted || ids.length) + ' archivo(s) eliminado(s).', 'ok');
    } catch (err) {
      setStatus('Error de conexi\u00f3n al eliminar.', 'err');
    }
  }

  function renderMedia() {
    const list = MEDIA.filter(function (m) {
      return state.filter === 'all' ? true : m.type === state.filter;
    });
    galleryCount.textContent = list.length + ' archivo' + (list.length === 1 ? '' : 's');
    mediaList.innerHTML = '';
    if (!list.length) {
      mediaList.innerHTML = '<div class="empty">No hay archivos todavía. Sube una imagen o un video para comenzar.</div>';
      return;
    }
    list.forEach(function (m) {
      const el = document.createElement('div');
      el.className = 'gcard' + (String(state.selectedMediaId) === String(m.id) ? ' selected' : '');
      el.title = 'Arrastra este archivo a una pantalla o haz doble clic para agregarlo';
      el.draggable = true;
      const thumb = m.type === 'video'
        ? '<video src="' + esc(m.url) + '" muted preload="none" draggable="false"></video>'
        : '<img src="' + esc(m.url) + '" alt="' + esc(m.title) + '" loading="lazy" draggable="false">';
      const resShort = mediaResolutionShort(m);
            const selectedForDelete = isAssetSelected(m.id);
      if (selectedForDelete) el.classList.add('is-selected-delete');
      el.innerHTML =
        '<div class="gthumb">' + thumb +
          '<span class="gtype">' + (m.type === 'video' ? 'VIDEO' : 'IMAGEN') + '</span>' +
          '<span class="gres" data-res-id="' + m.id + '"' + (resShort ? '' : ' hidden') + '>' + esc(resShort) + '</span>' +
          '<label class="gselect" title="Seleccionar para eliminar"' + (state.selectMode ? '' : ' style="display:none;"') + '><input type="checkbox" data-gsel' + (selectedForDelete ? ' checked' : '') + '></label>' +
          '<button type="button" class="gdel" data-gdel title="Eliminar de la galer\u00eda" aria-label="Eliminar archivo" draggable="false">&times;</button>' +
        '</div>' +
        '<div class="gname" title="' + esc(m.title) + '">' + esc(m.title) + '</div>';
      const delBtn = el.querySelector('[data-gdel]');
      if (delBtn) {
        delBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        delBtn.addEventListener('dragstart', function (e) { e.preventDefault(); e.stopPropagation(); });
        delBtn.addEventListener('dblclick', function (e) { e.stopPropagation(); });
        delBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          deleteAsset(m);
        });
      }
      const selCb = el.querySelector('[data-gsel]');
      if (selCb) {
        selCb.addEventListener('click', function (e) { e.stopPropagation(); });
        selCb.addEventListener('change', function (e) {
          e.stopPropagation();
          toggleAssetSelection(m.id);
          el.classList.toggle('is-selected-delete', isAssetSelected(m.id));
        });
      }
      el.onclick = function () {
        if (state.selectMode) {
          toggleAssetSelection(m.id);
          const cb = el.querySelector('[data-gsel]');
          if (cb) cb.checked = isAssetSelected(m.id);
          el.classList.toggle('is-selected-delete', isAssetSelected(m.id));
          return;
        }
        state.selectedMediaId = m.id;
        Array.from(mediaList.children).forEach(function (child) {
          child.classList.toggle('selected', child === el);
        });
      };
      el.ondblclick = function () {
        if (state.selectMode) return;
        state.selectedMediaId = m.id;
        Array.from(mediaList.children).forEach(function (child) {
          child.classList.toggle('selected', child === el);
        });
        addItem();
      };
      el.addEventListener('dragstart', function (e) {
        state.selectedMediaId = m.id;
        Array.from(mediaList.children).forEach(function (child) {
          child.classList.toggle('selected', child === el);
        });
        el.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'copy';
          try { e.dataTransfer.setData('application/x-composition-media', String(m.id)); } catch (err) {}
          try { e.dataTransfer.setData('text/plain', String(m.id)); } catch (err) {}
        }
      });
      el.addEventListener('dragend', function () {
        el.classList.remove('dragging');
        clearDropHighlights();
      });
      mediaList.appendChild(el);
      const mediaEl = el.querySelector('img, video');
      if (mediaEl) attachMediaDimDetection(mediaEl, m);
    });
    refreshResolutionUI();
    syncAssetSelectionUi();
  }

  function attachMediaDimDetection(el, m) {
    if (el.tagName === 'IMG') {
      if (el.naturalWidth && el.naturalHeight) {
        m.width = el.naturalWidth;
        m.height = el.naturalHeight;
        refreshResolutionUI();
      } else {
        el.addEventListener('load', function () {
          if (el.naturalWidth && el.naturalHeight) {
            m.width = el.naturalWidth;
            m.height = el.naturalHeight;
            refreshResolutionUI();
          }
        }, { once: true });
      }
    } else if (el.tagName === 'VIDEO') {
      const apply = function () {
        if (el.videoWidth && el.videoHeight) {
          m.width = el.videoWidth;
          m.height = el.videoHeight;
          refreshResolutionUI();
        }
      };
      if (el.readyState >= 1) apply();
      else el.addEventListener('loadedmetadata', apply, { once: true });
    }
  }

  function readFileDimensions(file) {
    return new Promise(function (resolve) {
      let done = false;
      const finish = function (width, height) {
        if (done) return;
        done = true;
        resolve({ width: Math.round(num(width, 0)), height: Math.round(num(height, 0)) });
      };
      const url = URL.createObjectURL(file);
      const timer = setTimeout(function () {
        finish(0, 0);
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 4000);
      const doneWith = function (width, height) {
        clearTimeout(timer);
        try { URL.revokeObjectURL(url); } catch (e) {}
        finish(width, height);
      };
      const type = (file.type || '').toLowerCase();
      const isVideo = type.indexOf('video/') === 0 || /\.(mp4|webm|mov|m4v)$/i.test(file.name || '');
      if (isVideo) {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.muted = true;
        v.addEventListener('loadedmetadata', function () { doneWith(v.videoWidth, v.videoHeight); }, { once: true });
        v.addEventListener('error', function () { doneWith(0, 0); }, { once: true });
        v.src = url;
      } else {
        const img = new Image();
        img.addEventListener('load', function () { doneWith(img.naturalWidth, img.naturalHeight); }, { once: true });
        img.addEventListener('error', function () { doneWith(0, 0); }, { once: true });
        img.src = url;
      }
    });
  }

  let _uploading = false;
  async function uploadFiles(files) {
    if (_uploading) return;
    if (!files || !files.length) return;
    const list = Array.from(files);
    if (!list.length) return;
    _uploading = true;
    const fd = new FormData();
    list.forEach(function (f) { fd.append('files', f, f.name); });
    setStatus('Subiendo archivos...', '');
    try {
      const res = await fetch(UPLOAD_URL, {
        method: 'POST',
        headers: { 'X-CSRFToken': CSRF },
        body: fd
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(data.error || 'No se pudieron subir los archivos.', 'err');
        return;
      }
      const added = data.items || data.media || [];
      added.forEach(function (m) {
        if (!MEDIA.some(function (x) { return String(x.id) === String(m.id); })) {
          MEDIA.push(m);
        }
      });
      renderMedia();
      if (state.pickUploadedAsBackground && added.length) {
        const firstImage = added.find(function (m) { return m.type !== 'video'; });
        if (firstImage) {
          state.backgroundAssetId = firstImage.id;
          state.backgroundUrl = firstImage.url;
          applyBackground();
          if (bgModal && !bgModal.hidden) {
            renderBgGrid();
            setBgModalStatus('Imagen de fondo actualizada.');
          }
        } else {
          setBgModalStatus('El archivo subido no es una imagen.', 'err');
        }
        state.pickUploadedAsBackground = false;
      }
      setStatus(added.length + ' archivo' + (added.length === 1 ? '' : 's') + ' subido' + (added.length === 1 ? '' : 's') + '.', 'ok');
    } catch (err) {
      setStatus('Error de conexi?n al subir.', 'err');
    } finally {
      _uploading = false;
    }
  }

  /* ------------------ Render global ------------------ */

  function renderAll() {
    renderMedia();
    renderItemsList();
    renderCanvas();
    syncTargetSlotUI();
    applyBackground();
  }

  /* ------------------ Bindings ------------------ */

  function syncTriggerHint() {
    if (!triggerHint) return;
    const value = triggerEl ? triggerEl.value : 'manual';
    triggerHint.textContent = TRIGGER_HINTS[value] || TRIGGER_HINTS.manual;
  }

  function bindUi() {
    bindInspector();
    bindDropZones();

    const btnSaveEl = document.getElementById('btnSave');
    const btnLaunchEl = document.getElementById('btnLaunch');
    if (btnSaveEl) btnSaveEl.onclick = async function () {
      setBusy(btnSaveEl, true, 'Guardando...');
      setBusy(btnLaunchEl, true);
      try {
        const data = await saveComposition();
        if (data && data.id) {
          window.location.href = window.location.pathname + '?comp=' + encodeURIComponent(data.id);
          return;
        }
      } finally {
        setBusy(btnSaveEl, false);
        setBusy(btnLaunchEl, false);
      }
    };
    if (btnLaunchEl) btnLaunchEl.onclick = async function () {
      setBusy(btnLaunchEl, true, 'Probando...');
      setBusy(btnSaveEl, true);
      try {
        await launch();
      } finally {
        setBusy(btnLaunchEl, false);
        setBusy(btnSaveEl, false);
      }
    };
    // Acciones por fila en "Composici?n guardada"
    document.addEventListener('click', function (ev) {
      var delBtn = ev.target.closest ? ev.target.closest('[data-delete-comp]') : null;
      if (delBtn) {
        ev.preventDefault();
        deleteComposition(delBtn.getAttribute('data-delete-comp'));
        return;
      }
      var stopBtn = ev.target.closest ? ev.target.closest('[data-stop-comp]') : null;
      if (stopBtn) {
        ev.preventDefault();
        stopLive();
        return;
      }
      var actBtn = ev.target.closest ? ev.target.closest('[data-activate-comp]') : null;
      if (actBtn) {
        ev.preventDefault();
        activateComposition(actBtn.getAttribute('data-activate-comp'));
      }
    });
    if (triggerEl) {
      triggerEl.addEventListener('change', syncTriggerHint);
      syncTriggerHint();
    }

    if (previewPlayEl) {
      previewPlayEl.addEventListener('change', function () {
        state.previewPlay = !!previewPlayEl.checked;
        renderCanvas();
      });
    }
    if (defaultFitEl) {
      defaultFitEl.value = state.defaultFit;
      defaultFitEl.addEventListener('change', function () {
        state.defaultFit = defaultFitEl.value;
        const it = getSelected();
        if (it) {
          it.fit = state.defaultFit;
          renderCanvas();
          renderItemsList();
          syncInspector();
          setStatus('Ajuste aplicado: ' + (FIT_LABELS[state.defaultFit] || state.defaultFit) + '.', 'ok');
        }
      });
    }

    if (btnBg) btnBg.addEventListener('click', openBgModal);
    if (bgModalClose) bgModalClose.addEventListener('click', closeBgModal);
    if (bgDoneBtn) bgDoneBtn.addEventListener('click', closeBgModal);
    if (bgModal) {
      bgModal.addEventListener('click', function (e) {
        if (e.target === bgModal) closeBgModal();
      });
    }
    if (bgColorPick) {
      bgColorPick.addEventListener('input', function () {
        state.background = bgColorPick.value || '#000000';
        if (bgColorValue) bgColorValue.textContent = state.background.toUpperCase();
        applyBackground();
      });
    }
    if (bgClearBtn) {
      bgClearBtn.addEventListener('click', function () {
        state.backgroundAssetId = null;
        state.backgroundUrl = '';
        applyBackground();
        renderBgGrid();
        setBgModalStatus('Imagen de fondo quitada.');
      });
    }
    if (bgUploadBtn) {
      bgUploadBtn.addEventListener('click', function () {
        state.pickUploadedAsBackground = true;
        if (assetUpload) assetUpload.click();
      });
    }

    if (btnUpload && assetUpload) {
      btnUpload.addEventListener('click', function () { assetUpload.click(); });
      assetUpload.addEventListener('change', function () {
        const files = assetUpload.files;
        if (!files || !files.length) return;
        uploadFiles(files).finally(function () {
          assetUpload.value = '';
        });
      });
    }
    if (btnSelectAssets) {
      btnSelectAssets.addEventListener('click', function () {
        state.selectMode = !state.selectMode;
        if (!state.selectMode) clearAssetSelection();
        renderMedia();
        syncAssetSelectionUi();
      });
    }
    if (btnDeleteAssets) {
      btnDeleteAssets.addEventListener('click', function () { deleteSelectedAssets(); });
    }

    document.querySelectorAll('[data-filter]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.filter = chip.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach(function (c) {
          c.classList.toggle('active', c === chip);
        });
        renderMedia();
      });
    });

    document.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setMode(btn.dataset.mode, false);
      });
    });

    const qSingle = document.getElementById('btnSingle');
    if (qSingle) qSingle.addEventListener('click', function () { setMode('single', false); setTargetSlot('screen_1'); });
    const qPair12 = document.getElementById('btnPair12');
    if (qPair12) qPair12.addEventListener('click', function () { setMode('pairs_12_34', false); setTargetSlot('pair_12'); });
    const qPair34 = document.getElementById('btnPair34');
    if (qPair34) qPair34.addEventListener('click', function () { setMode('pairs_12_34', false); setTargetSlot('pair_34'); });
    const qAll4 = document.getElementById('btnAll4');
    if (qAll4) qAll4.addEventListener('click', function () { setMode('panoramic_1234', false); setTargetSlot('all_1234'); });
    const modeSelect = document.getElementById('compModeSelect');
    if (modeSelect) {
      modeSelect.addEventListener('change', function () {
        const m = modeSelect.value;
        setMode(m, false);
        setTargetSlot(defaultSlotForMode(m));
      });
      // sync initial
      modeSelect.value = state.mode || 'single';
    }

    if (slotEl) {
      slotEl.addEventListener('change', function () {
        setTargetSlot(slotEl.value);
      });
    }

    document.querySelectorAll('.tv-tile[data-screen-index]').forEach(function (tile) {
      tile.addEventListener('click', function () {
        const idx = parseInt(tile.dataset.screenIndex, 10);
        if (!isFinite(idx)) return;
        setTargetSlot(dropSlotForScreen(idx));
      });
    });

    if (savedCompEl) {
      savedCompEl.addEventListener('change', function () {
        const val = savedCompEl.value;
        if (!val) {
          window.location.href = window.location.pathname + '?nueva=1';
        } else {
          window.location.href = window.location.pathname + '?comp=' + encodeURIComponent(val);
        }
      });
    }

    if (nameEl) {
      nameEl.addEventListener('input', function () {
        state.name = nameEl.value;
      });
    }
    if (durEl) {
      durEl.addEventListener('input', function () {
        const v = parseInt(durEl.value, 10);
        if (isFinite(v)) state.duration = v;
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && bgModal && !bgModal.hidden) { closeBgModal(); return; }
      const tag = ((e.target && e.target.tagName) || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedItemId) {
        e.preventDefault();
        removeItem(state.selectedItemId);
      }
    });
  }

  /* ------------------ Init ------------------ */

    function init() {
    state.targetSlot = defaultSlotForMode(state.mode);
    if (modeEl) modeEl.value = state.mode;
    if (groupChip) groupChip.textContent = MODE_LABELS[state.mode] || state.mode;
    document.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.mode === state.mode);
    });
    syncTargetSlotUI();
    applyBackground();
    renderMedia();
    renderItemsList();
    renderCanvas();
    syncInspector();
    syncDeleteButton();
    bindUi();
    startSaveMetaTicker();
    syncActiveBadges(!!(current && current.is_active));
    if (compBarNote) {
      compBarNote.textContent = state.id
        ? 'Editando composici\u00f3n guardada.'
        : 'Elige una composici\u00f3n guardada o crea una nueva.';
    }

    // Apertura autom?tica: al crear nueva (?nueva=1) o sin composici\u00f3n activa.
    try {
      var params = new URLSearchParams(window.location.search || '');
      var wantsNew = params.get('nueva') === '1';
      var hasComp = !!params.get('comp');
      var editorPanel = document.getElementById('editorPanel');
      var editorVisible = editorPanel && !editorPanel.classList.contains('is-hidden') && editorPanel.style.display !== 'none' && getComputedStyle(editorPanel).display !== 'none';
      if (editorVisible && (wantsNew || hasComp || !state.id)) {
        setTimeout(function () {
          if (editorPanel && editorPanel.scrollIntoView) {
            editorPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          if (nameEl && typeof nameEl.focus === 'function') {
            nameEl.focus({ preventScroll: true });
            if (nameEl.select) try { nameEl.select(); } catch (e) {}
          }
        }, 120);
      }
    } catch (e) {}
  }

  init();

  window.addEventListener('load', function () {
    syncTargetSlotUI();
  });
})();
