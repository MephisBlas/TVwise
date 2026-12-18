(function() {
  'use strict';

  // ============================================
  // ESTADO
  // ============================================
  const state = {
    passes: [],
    currentPass: null,
    basePass: null,
    draftActive: false,
    paused: true,
    playStartTime: 0,
    cycleDuration: 13000,
    animating: false,
    _pausedByVisibility: false,
    _savedElapsed: 0,
    fxSignature: '',
  };

  let draftImageUrl = '';
  let draftImageFile = null;
  let draftOption = null;

  // ============================================
  // DATOS
  // ============================================
  try {
    const raw = document.getElementById('passesData');
    if (raw) state.passes = JSON.parse(raw.textContent) || [];
  } catch (e) {
    console.warn('No se pudo leer passes_json:', e);
  }

  const tvWall = document.getElementById('tvWall');
  const tvFrames = tvWall ? Array.from(tvWall.querySelectorAll('.tv')) : [];
  const routePicker = document.getElementById('routePicker');
  const btnPlay = document.getElementById('btnPlay');
  const heroStatus = document.getElementById('heroStatusText');
  const heroPreview = document.getElementById('heroPreview');
  const formPanel = document.getElementById('editForm');
  const passForm = document.getElementById('wallPassForm');
  const formTitle = document.getElementById('formTitle');
  const fieldsContainer = document.getElementById('wallPassFields');
  const btnNewRoute = document.getElementById('btnNewRoute');
  const btnNewRouteTop = document.getElementById('btnNewRouteTop');
  const btnNewRouteEmpty = document.getElementById('btnNewRouteEmpty');
  const btnCloseForm = document.getElementById('btnCloseForm');
  const btnCancelForm = document.getElementById('btnCancelForm');
  const btnEditHero = document.getElementById('btnEditHero');
  const cfgNode = document.getElementById('wallConfig');
  const wallConfig = cfgNode ? JSON.parse(cfgNode.textContent || '{}') : {};
  const wallBaseUrl = wallConfig.wallBaseUrl || '';

  // Efectos (confeti / polvo): generación para cancelar piezas pendientes al cambiar de estilo.
  let fxGeneration = 0;
  const fxTimers = [];

  // ============================================
  // UI: ICONOS DE ESTILO + SLIDERS + COLORES
  // ============================================
    const STYLE_ICONS = {
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="16" rx="2"/><path d="M4 11h16M12 3v8"/></svg>',
    flash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h9l-1 8 10-12h-9z"/></svg>',
    explosion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 2 2.4 4.9L20 8l-4 3.9.9 5.6-4.9-2.6L7.1 17.5 8 11.9 4 8l5.6-1.1L12 2Z"/></svg>',
    confetti: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 2v4M2 8h4M16 2l2 2M20 14l2 2M14 10l-8 8 4 4 8-8-4-4Z"/></svg>',
    neon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/></svg>',
    cinta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8h18M3 16h18"/><circle cx="7" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="17" cy="12" r="1.5"/></svg>'
  };

  function decorateStyleOptions() {
    if (!passForm) return;
    passForm.querySelectorAll('input[name="style"]').forEach(input => {
      const label = input.closest('label');
      if (!label || label.dataset.iconized === '1') return;
      const text = (label.textContent || '').trim();
      const icon = document.createElement('span');
      icon.className = 'style-icon';
      icon.innerHTML = STYLE_ICONS[input.value] || STYLE_ICONS.train;
      const txt = document.createElement('span');
      txt.className = 'style-label-text';
      txt.textContent = text;
      // preserve input, replace text nodes
      label.textContent = '';
      label.appendChild(input);
      label.appendChild(icon);
      label.appendChild(txt);
      label.dataset.iconized = '1';
    });
  }

  function syncRangeUI(input) {
    if (!input) return;
    const min = parseFloat(input.min || '0');
    const max = parseFloat(input.max || '100');
    const val = parseFloat(input.value || min);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--range-pct', pct + '%');
    if (input.id === 'id_speed_ms') {
      const out = document.getElementById('speedValue');
      if (out) out.textContent = (val / 1000).toFixed(1).replace(/\.0$/, '') + ' s';
    }
    if (input.id === 'passEffectIntensity') {
      const out = document.getElementById('fxIntensityValue');
      if (out) out.textContent = Math.round(val) + '%';
    }
  }

  function syncAllRanges() {
    const sp = document.getElementById('id_speed_ms');
    const fx = document.getElementById('passEffectIntensity');
    syncRangeUI(sp);
    syncRangeUI(fx);
  }

  // Colores de efecto: pickers <-> texto
  function readFxColorPickers() {
    return Array.from(document.querySelectorAll('[data-fx-color]'))
      .map(i => (i.value || '').trim())
      .filter(Boolean);
  }
  function writeFxColorPickersFromText(raw) {
    const picks = Array.from(document.querySelectorAll('[data-fx-color]'));
    const parts = String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
    picks.forEach((p, i) => { if (parts[i]) p.value = parts[i]; });
  }
  function syncFxColorsToText() {
    const hidden = document.getElementById('passEffectColors');
    if (!hidden) return;
    hidden.value = readFxColorPickers().join(', ');
  }
  function setupFxColorPickers() {
    const hidden = document.getElementById('passEffectColors');
    const picks = Array.from(document.querySelectorAll('[data-fx-color]'));
    if (!picks.length) return;
    if (hidden && hidden.value.trim()) writeFxColorPickersFromText(hidden.value);
    picks.forEach(p => {
      p.addEventListener('input', () => { syncFxColorsToText(); updateDraftPreview(); });
      p.addEventListener('change', () => { syncFxColorsToText(); updateDraftPreview(); });
    });
    const reset = document.getElementById('btnFxColorsReset');
    if (reset) {
      reset.addEventListener('click', () => {
        if (hidden) hidden.value = '';
        // keep picker positions but mark as auto by clearing text (server treats empty as auto)
        updateDraftPreview();
      });
    }
    if (hidden) {
      hidden.addEventListener('input', () => { writeFxColorPickersFromText(hidden.value); updateDraftPreview(); });
    }
  }

  function normalizeHexColor(v) {
    const raw = (v || '').trim().toLowerCase();
    if (!raw) return '';
    const m3 = raw.match(/^#([0-9a-f]{3})$/i);
    if (m3) return '#' + m3[1].split('').map(ch => ch + ch).join('').toLowerCase();
    const m6 = raw.match(/^#([0-9a-f]{6})$/i);
    if (m6) return '#' + m6[1].toLowerCase();
    return '';
  }

  function paintSwatch(swatch, color, isAuto) {
    if (!swatch) return;
    swatch.classList.toggle('is-auto', !!isAuto);
    if (isAuto) {
      swatch.style.background = '';
    } else {
      swatch.style.background = color || '#000000';
    }
  }

  function setupColorPickers() {
    // 1) Swatches con input de color + input de texto (frase/recuadro)
    const swatches = Array.from(document.querySelectorAll('[data-sync-color]'));
    swatches.forEach(swatchInput => {
      const targetId = swatchInput.getAttribute('data-sync-color');
      const textInput = targetId ? document.getElementById(targetId) : null;
      const swatch = swatchInput.closest('.color-swatch');
      if (!textInput || !swatch) return;

      const syncFromText = () => {
        const hex = normalizeHexColor(textInput.value);
        if (hex) {
          swatchInput.value = hex;
          paintSwatch(swatch, hex, false);
        } else {
          const empty = textInput.value.trim() === '';
          if (!swatchInput.value) swatchInput.value = '#ffffff';
          paintSwatch(swatch, swatchInput.value, empty);
        }
      };

      textInput.addEventListener('input', () => { syncFromText(); updateDraftPreview(); });
      textInput.addEventListener('change', () => {
        const hex = normalizeHexColor(textInput.value);
        if (hex) textInput.value = hex;
        syncFromText();
        updateDraftPreview();
      });

      swatchInput.addEventListener('input', () => {
        const hex = normalizeHexColor(swatchInput.value);
        if (!hex) return;
        textInput.value = hex;
        paintSwatch(swatch, hex, false);
        textInput.dispatchEvent(new Event('input', { bubbles: true }));
        textInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      swatchInput.addEventListener('change', () => {
        const hex = normalizeHexColor(swatchInput.value);
        if (!hex) return;
        textInput.value = hex;
        paintSwatch(swatch, hex, false);
        textInput.dispatchEvent(new Event('input', { bubbles: true }));
        textInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const clearBtn = document.querySelector('[data-clear-color="' + CSS.escape(targetId) + '"]');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          textInput.value = '';
          paintSwatch(swatch, swatchInput.value || '#ffffff', true);
          textInput.dispatchEvent(new Event('input', { bubbles: true }));
          textInput.dispatchEvent(new Event('change', { bubbles: true }));
          updateDraftPreview();
        });
      }

      syncFromText();
      if (!textInput.value.trim()) paintSwatch(swatch, swatchInput.value || '#ffffff', true);
    });

    // 2) Swatch directo (ej: fondo de ubicación usa el input real dentro del círculo)
    document.querySelectorAll('.color-swatch input[type="color"]:not([data-sync-color])').forEach(input => {
      const swatch = input.closest('.color-swatch');
      if (!swatch) return;
      const sync = () => paintSwatch(swatch, input.value || '#0a0a0a', false);
      input.addEventListener('input', sync);
      input.addEventListener('change', sync);
      sync();
    });

    // 3) Círculos de partículas (fx)
    document.querySelectorAll('.color-pick input[type="color"]').forEach(input => {
      const pick = input.closest('.color-pick');
      if (!pick) return;
      const sync = () => { pick.style.background = input.value || '#ffffff'; };
      input.addEventListener('input', sync);
      input.addEventListener('change', sync);
      sync();
    });
  }

  decorateStyleOptions();
  setupFxColorPickers();
  setupColorPickers();
  syncAllRanges();
  if (passForm) {
    const sp = document.getElementById('id_speed_ms');
    const fx = document.getElementById('passEffectIntensity');
    [sp, fx].forEach(inp => {
      if (!inp) return;
      inp.addEventListener('input', () => { syncRangeUI(inp); });
      inp.addEventListener('change', () => { syncRangeUI(inp); });
    });
  }

  // ============================================
  // POBLAR SELECTOR DE RECORRIDOS
  // ============================================
  if (routePicker && state.passes.length) {
    state.passes.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      const label = p.kind === 'text' ? (p.text || `Recorrido #${p.id}`) : `Imagen #${p.id}`;
      opt.textContent = `${label.slice(0, 40)}${p.active ? '' : ' (inactivo)'}`;
      routePicker.appendChild(opt);
    });
  }

  // ============================================
  // LANE (posición vertical)
  // ============================================
  const LANE_MAP = {
    top: '12%',
    upper: '30%',
    center: '50%',
    lower: '70%',
    bottom: '88%',
  };

  // ============================================
  // HELPERS
  // ============================================
  function cssColorValue(v) {
    const value = (v || '').trim();
    if (!value) return '';
    if (window.CSS && CSS.supports) {
      try { return CSS.supports('color', value) ? value : ''; } catch (e) { return ''; }
    }
    return value;
  }

  function escapeAttr(v) {
    return String(v || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ============================================
  // APLICAR RECORRIDO A LOS TVs (sin animar)
  // ============================================
  function applyPassToTVs(pass, opts) {
    if (!pass) return;
    const isDraft = !!(opts && opts.draft) || !!pass.isDraft;

    // Si cambia el estilo o la configuración del efecto, se limpia todo lo anterior.
    const fxSig = [pass.style || '', pass.effect_enabled ? '1' : '0', pass.effect_colors || '', String(pass.effect_intensity || 70)].join('|');
    if (fxSig !== state.fxSignature) {
      state.fxSignature = fxSig;
      clearAllFx();
    }

    tvFrames.forEach(tv => {
      const item = tv.querySelector('[data-item]');
      if (!item) return;
      item._w = 0;
      item.style.left = '0';

      // Contenido
      const text = (pass.text || '').trim();
      if (pass.kind === 'text') {
        item.textContent = text || (isDraft ? 'Escribe tu frase…' : 'PROMO');
      } else if (pass.kind === 'image') {
        if (pass.url) {
          item.innerHTML = `<img src="${escapeAttr(pass.url)}" alt="">`;
          const img = item.querySelector('img');
          if (img) {
            img.addEventListener('load', () => { item._w = 0; });
            if (img.complete) item._w = 0;
          }
        } else {
          item.textContent = isDraft ? 'Elige una imagen…' : 'PROMO';
        }
      } else {
        item.textContent = 'PROMO';
      }

      // Estilo (clase)
      item.className = 'tv-item';
      if (pass.style) item.classList.add('style-' + pass.style);

      // Intensidad de brillo (para estilos luminosos)
      const fxPower = Math.max(10, Math.min(100, parseInt(pass.effect_intensity || 70, 10) || 70)) / 70;
      const glowOn = pass.effect_enabled && (pass.style === 'neon' || pass.style === 'explosion' || pass.style === 'wave');
      item.style.filter = glowOn ? ('drop-shadow(0 0 ' + Math.round(10 * fxPower) + 'px rgba(225,29,72,' + (0.35 * fxPower).toFixed(2) + '))') : '';

      // Lane
      const lane = LANE_MAP[pass.lane] || '50%';
      item.style.top = lane;

      // Color de texto (por defecto blanco en todas las animaciones)
      const textColor = pass.kind === 'text' ? (cssColorValue(pass.text_color) || '#ffffff') : '';
      item.style.color = textColor;

      // Sin recuadro por defecto (frases e imágenes)
      if (pass.kind === 'text') {
        item.style.borderRadius = '';
        if (pass.text_container) {
          const bg = cssColorValue(pass.container_bg_color);
          const border = cssColorValue(pass.container_border_color);
          item.style.background = bg || 'rgba(0,0,0,0.72)';
          item.style.border = border ? `2px solid ${border}` : '1px solid rgba(255,255,255,0.18)';
          item.style.boxShadow = '';
          item.style.padding = '';
        } else {
          // Frase sin recuadro por defecto
          item.style.background = 'transparent';
          item.style.border = 'none';
          item.style.boxShadow = 'none';
          item.style.padding = '0';
        }
      } else {
        // Imagen/GIF: sin fondo ni contorno
        item.style.background = 'transparent';
        item.style.border = 'none';
        item.style.boxShadow = 'none';
        item.style.padding = '0';
        item.style.borderRadius = '0';
      }
    });

    // Actualizar estado en el hero
    const activeTvs = tvFrames.length;
    if (heroStatus) {
      const label = pass.kind === 'text'
        ? `"${(pass.text || '').trim().slice(0, 40) || 'sin frase'}"`
        : (pass.url ? 'Imagen seleccionada' : 'Sin imagen');
      if (isDraft) {
        const inactive = pass.active === false ? ' · <span class="route-badge">Inactivo</span>' : '';
        heroStatus.innerHTML = `Viendo tu borrador: <strong>${escapeHtml(label)}</strong> · <span class="route-badge">Cambios en vivo</span>${inactive}`;
      } else {
        heroStatus.innerHTML = `Mostrando: <strong>${escapeHtml(label)}</strong> · <span class="route-badge">${activeTvs} TV${activeTvs === 1 ? '' : 's'}</span>`;
      }
    }
  }

  // ============================================
  // ANIMACIÓN DE FLUJO (TV → TV)
  // ============================================
  function startFlow() {
    if (!state.currentPass || tvFrames.length === 0) return;

    state.paused = false;
    state.animating = true;
    state.playStartTime = performance.now();

    const baseDuration = state.currentPass.speed_ms || 13000;
    state.cycleDuration = Math.max(3000, baseDuration);

    if (btnPlay) {
      btnPlay.classList.add('playing');
      btnPlay.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
        <span>Detener</span>
      `;
    }

    tvFrames.forEach(tv => {
      const item = tv.querySelector('[data-item]');
      if (item) {
        item.style.animation = '';
        item.style.opacity = '';
        item.style.left = '0';
        item.style.transform = '';
        item._w = 0;
      }
    });

    requestAnimationFrame(animateLoop);
  }

  function stopFlow() {
    state.paused = true;
    state.animating = false;
    clearAllFx();

    tvFrames.forEach(tv => {
      const item = tv.querySelector('[data-item]');
      if (item) {
        item.style.opacity = '0';
        item.style.left = '0';
        item.style.transform = 'translate3d(-200%, -50%, 0)';
      }
      const fr = tv.querySelector('.tv-frame');
      if (fr) { fr.classList.remove('active'); fr.dataset.fxOn = '0'; fr.dataset.fxSig = ''; }
    });

    if (btnPlay) {
      btnPlay.classList.remove('playing');
      btnPlay.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        <span>Probar</span>
      `;
    }
  }

  // ============================================
  // EFECTOS: CONFETI Y POLVO
  // ============================================
  function fxRand(min, max) { return Math.random() * (max - min) + min; }
  function fxChoice(list) { return list[Math.floor(Math.random() * list.length)]; }
  function parseFxColors(raw, fallback) {
    if (!raw) return fallback;
    const parts = String(raw).split(',');
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const c = parts[i].trim();
      if (c) out.push(c);
    }
    return out.length ? out : fallback;
  }

  function scheduleFx(fn, delay) {
    const gen = fxGeneration;
    const id = window.setTimeout(function () {
      const idx = fxTimers.indexOf(id);
      if (idx !== -1) fxTimers.splice(idx, 1);
      if (gen !== fxGeneration) return;
      fn();
    }, delay);
    fxTimers.push(id);
    return id;
  }

  function clearAllFx() {
    fxGeneration++;
    while (fxTimers.length) {
      window.clearTimeout(fxTimers.pop());
    }
    tvFrames.forEach(tv => {
      const frame = tv.querySelector('.tv-frame');
      if (!frame) return;
      frame.querySelectorAll('.wp-confetti-piece, .wp-powder-piece').forEach(el => {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
      frame.dataset.fxOn = '0';
      frame.dataset.fxSig = '';
    });
  }

  function spawnConfettiInFrame(frame, colors, intensity) {
    if (!frame) return;
    const palette = (colors && colors.length) ? colors : ['#e11d48', '#ffffff', '#111111', '#f43f5e', '#fecdd3'];
    const h = frame.clientHeight || 180;
    const fall = Math.round(h * 1.15 + 20);
    const power = Math.max(10, Math.min(100, parseInt(intensity || 70, 10) || 70)) / 70;
    const pieces = Math.max(20, Math.round(30 * power));
    for (let i = 0; i < pieces; i++) {
      scheduleFx(function () {
        const el = document.createElement('span');
        const size = fxRand(5, 9);
        const duration = fxRand(1.8, 3.0);
        const ribbon = Math.random() > 0.5;
        el.className = 'wp-confetti-piece ' + (ribbon ? 'is-ribbon' : 'is-round');
        el.style.left = fxRand(2, 96) + '%';
        el.style.width = size.toFixed(1) + 'px';
        el.style.height = (size * (ribbon ? 2.1 : 1)).toFixed(1) + 'px';
        el.style.background = fxChoice(palette);
        el.style.setProperty('--drift', fxRand(-24, 24).toFixed(1) + 'px');
        el.style.setProperty('--rot', fxRand(-540, 540).toFixed(0) + 'deg');
        el.style.setProperty('--fall', fall + 'px');
        el.style.animationDuration = duration.toFixed(2) + 's';
        frame.appendChild(el);
        window.setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, duration * 1000 + 200);
      }, i * 90);
    }
  }

  function spawnPowderInFrame(frame, colors, intensity) {
    if (!frame) return;
    const palette = (colors && colors.length) ? colors : ['rgba(225,29,72,.75)', 'rgba(255,255,255,.55)', 'rgba(17,17,17,.55)', 'rgba(190,18,60,.70)', 'rgba(254,205,211,.65)'];
    const h = frame.clientHeight || 180;
    const rise = Math.round(h * 1.05 + 20);
    const power = Math.max(10, Math.min(100, parseInt(intensity || 70, 10) || 70)) / 70;
    const pieces = Math.max(12, Math.round(20 * power));
    for (let i = 0; i < pieces; i++) {
      scheduleFx(function () {
        const el = document.createElement('span');
        const size = fxRand(26, 58);
        const duration = fxRand(1.7, 2.6);
        el.className = 'wp-powder-piece';
        el.style.left = fxRand(5, 88) + '%';
        el.style.width = size.toFixed(0) + 'px';
        el.style.height = size.toFixed(0) + 'px';
        el.style.background = fxChoice(palette);
        el.style.setProperty('--drift', fxRand(-30, 30).toFixed(0) + 'px');
        el.style.setProperty('--rise', rise + 'px');
        el.style.animationDuration = duration.toFixed(2) + 's';
        frame.appendChild(el);
        window.setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, duration * 1000 + 200);
      }, i * 130);
    }
  }

  function spawnFxInFrame(frame, pass) {
    if (!frame || !pass || !pass.effect_enabled) return;
    const style = pass.style || '';
    const intensity = pass.effect_intensity;
    if (style === 'confetti') {
      spawnConfettiInFrame(frame, parseFxColors(pass.effect_colors, null), intensity);
    } else if (style === 'explosion') {
      spawnPowderInFrame(frame, parseFxColors(pass.effect_colors, null), intensity);
    }
  }

  function animateLoop(now) {
    if (state.paused || !state.animating) return;

    const elapsed = ((now - state.playStartTime) % state.cycleDuration + state.cycleDuration) % state.cycleDuration;
    const total = tvFrames.length;
    if (!total) return;
    const pass = state.currentPass;
    const isRtl = pass && pass.direction === 'rtl';
    const fxSig = state.fxSignature;

    // Recorrido continuo: el mensaje cruza todas las pantallas como una sola tira.
    // Orden de viaje: LTR = TV1..TVn, RTL = TVn..TV1.
    const order = [];
    for (let i = 0; i < total; i++) order.push(isRtl ? (total - 1 - i) : i);

    // Medir anchos y posición acumulada en el orden de viaje.
    const widths = new Array(total).fill(220);
    let refItemW = 120;
    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      const tv = tvFrames[idx];
      const frame = tv ? tv.querySelector('.tv-frame') : null;
      const item = tv ? tv.querySelector('[data-item]') : null;
      widths[idx] = frame ? (frame.clientWidth || 220) : 220;
      if (item) {
        if (!item._w) item._w = item.offsetWidth || 120;
        if (item._w > refItemW) refItemW = item._w;
      }
    }
    let totalW = 0;
    const offsets = new Array(total).fill(0);
    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      offsets[idx] = totalW;
      totalW += widths[idx];
    }

    const itemW = refItemW;
    const travel = totalW + itemW;
    const globalX = -itemW + (elapsed / state.cycleDuration) * travel;

    tvFrames.forEach((tv, i) => {
      const item = tv.querySelector('[data-item]');
      const frame = tv.querySelector('.tv-frame');
      if (!item) return;

      const frameW = widths[i];
      const localX = globalX - offsets[i];
      const visible = localX > -itemW && localX < frameW;

      if (visible) {
        const x = isRtl ? (frameW - itemW - localX) : localX;
        item.style.left = '0';
        item.style.transform = `translate3d(${x.toFixed(1)}px, -50%, 0)`;
        item.style.opacity = '1';
        if (frame) {
          frame.classList.add('active');
          if (frame.dataset.fxOn !== '1' || frame.dataset.fxSig !== fxSig) {
            frame.dataset.fxOn = '1';
            frame.dataset.fxSig = fxSig;
            spawnFxInFrame(frame, pass);
          }
        }
      } else {
        item.style.opacity = '0';
        item.style.left = '0';
        item.style.transform = isRtl
          ? 'translate3d(200%, -50%, 0)'
          : 'translate3d(-200%, -50%, 0)';
        if (frame) {
          frame.classList.remove('active');
          frame.dataset.fxOn = '0';
          frame.dataset.fxSig = '';
        }
      }
    });

    requestAnimationFrame(animateLoop);
  }

  function setDraftPicker(label) {
    if (!routePicker) return;
    if (!draftOption) {
      draftOption = document.createElement('option');
      draftOption.value = '__draft__';
      routePicker.insertBefore(draftOption, routePicker.firstChild);
    }
    draftOption.textContent = 'Borrador: ' + (label || 'sin contenido');
    routePicker.value = '__draft__';
  }

  function removeDraftPicker() {
    if (draftOption && draftOption.parentNode) draftOption.parentNode.removeChild(draftOption);
    draftOption = null;
  }

  function revokeDraftImage() {
    if (draftImageUrl) {
      try { URL.revokeObjectURL(draftImageUrl); } catch (e) {}
      draftImageUrl = '';
      draftImageFile = null;
    }
  }

  function checkedValue(name) {
    const el = document.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : '';
  }

  function getField(name) {
    return fieldsContainer ? fieldsContainer.querySelector(`[data-field-name="${name}"]`) : null;
  }

  function setFieldVisible(name, visible) {
    const field = getField(name);
    if (field) field.style.display = visible ? '' : 'none';
  }

  function toggleDependents() {
    const kind = checkedValue('kind') || 'text';
    const isText = kind === 'text';
    const isImage = kind === 'image';

    setFieldVisible('text', isText);
    setFieldVisible('image', isImage);
    setFieldVisible('remove_background', isImage);
    setFieldVisible('bg_tolerance', isImage);
    setFieldVisible('text_color', isText);
    setFieldVisible('text_container', isText);

    const containerEl = document.getElementById('passTextContainer') || document.getElementById('id_text_container');
    const containerOn = !!(containerEl && containerEl.checked);
    setFieldVisible('container_bg_color', isText && containerOn);
    setFieldVisible('container_border_color', isText && containerOn);

    const style = checkedValue('style');
    const effectEl = document.getElementById('passEffectEnabled');
    const effectOn = !!(effectEl && effectEl.checked);
    const fxByStyle = (style === 'confetti' || style === 'explosion');
    setFieldVisible('effect_enabled', fxByStyle);
    setFieldVisible('effect_colors', fxByStyle && effectOn);
  }

  function readFormPass() {
    if (!passForm) return null;
    const kindEl = passForm.querySelector('input[name="kind"]:checked');
    const styleEl = passForm.querySelector('input[name="style"]:checked');
    const timingEl = passForm.querySelector('input[name="timing"]:checked');
    const dirEl = passForm.querySelector('input[name="direction"]:checked');
    const laneEl = passForm.querySelector('input[name="lane"]:checked');
    const textEl = document.getElementById('id_text');
    const speedEl = document.getElementById('id_speed_ms');
    const colorEl = document.getElementById('passTextColor');
    const containerEl = document.getElementById('passTextContainer');
    const containerBgEl = document.getElementById('passContainerBgColor');
    const containerBorderEl = document.getElementById('passContainerBorderColor');
    const effectEl = document.getElementById('passEffectEnabled');
    const effectColorsEl = document.getElementById('passEffectColors');
    const activeEl = document.getElementById('id_active');
    const fileEl = document.getElementById('id_image');

    const kind = kindEl ? kindEl.value : 'text';
    let imageUrl = '';
    const file = fileEl && fileEl.files && fileEl.files[0];
    if (file) {
      if (!draftImageUrl || draftImageFile !== file) {
        revokeDraftImage();
        draftImageUrl = URL.createObjectURL(file);
        draftImageFile = file;
      }
      imageUrl = draftImageUrl;
    } else {
      revokeDraftImage();
      imageUrl = (kind === 'image') ? (passForm.dataset.existingImage || '') : '';
    }

    const speed = parseInt(speedEl ? speedEl.value : '', 10);
    return {
      id: passForm.dataset.editingId ? parseInt(passForm.dataset.editingId, 10) : 'draft',
      isDraft: true,
      kind: kind,
      text: textEl ? textEl.value : '',
      url: imageUrl,
      style: styleEl ? styleEl.value : 'train',
      speed_ms: (!isNaN(speed) && speed > 0) ? speed : 13000,
      timing: timingEl ? timingEl.value : 'end',
      direction: dirEl ? dirEl.value : 'ltr',
      lane: laneEl ? laneEl.value : 'center',
      active: activeEl ? activeEl.checked : true,
      text_color: colorEl ? colorEl.value.trim() : '',
      text_container: containerEl ? containerEl.checked : false,
      container_bg_color: containerBgEl ? containerBgEl.value.trim() : '',
      container_border_color: containerBorderEl ? containerBorderEl.value.trim() : '',
      effect_enabled: effectEl ? effectEl.checked : false,
      effect_colors: effectColorsEl ? effectColorsEl.value.trim() : '',
      effect_intensity: (function(){ var el=document.getElementById('passEffectIntensity'); var v=el?parseInt(el.value,10):70; return (isFinite(v)?Math.max(10,Math.min(100,v)):70); })(),
    };
  }

  function updateDraftPreview() {
    if (!formPanel || !passForm) return;
    if (!formPanel.classList.contains('open')) return;
    toggleDependents();
    const draft = readFormPass();
    if (!draft) return;
    if (!state.draftActive) {
      if (state.currentPass && !state.currentPass.isDraft) state.basePass = state.currentPass;
      state.draftActive = true;
    }
    if (btnEditHero) btnEditHero.classList.add('is-hidden');
    state.currentPass = draft;
    state.cycleDuration = Math.max(3000, draft.speed_ms || 13000);
    applyPassToTVs(draft, { draft: true });
    const draftLabel = draft.kind === 'text'
      ? ((draft.text || '').trim() || 'sin frase')
      : (draft.url ? 'imagen' : 'sin imagen');
    setDraftPicker(draftLabel);
    if (tvFrames.length && (!state.animating || (state.paused && !state._pausedByVisibility))) {
      startFlow();
    }
  }

  function setHeroEditLink(pass) {
    if (!btnEditHero) return;
    if (!pass || pass.isDraft || !pass.id) {
      btnEditHero.classList.add('is-hidden');
      return;
    }
    btnEditHero.href = wallBaseUrl + '?editar=' + pass.id + '#editorRecorrido';
    btnEditHero.classList.remove('is-hidden');
  }

  function restorePreviewAfterForm() {
    if (btnEditHero) btnEditHero.classList.add('is-hidden');
    if (!state.draftActive) {
      if (state.currentPass && !state.currentPass.isDraft) setHeroEditLink(state.currentPass);
      return;
    }
    state.draftActive = false;
    revokeDraftImage();
    removeDraftPicker();
    const back = state.basePass || state.passes.find(p => p.active) || state.passes[0] || null;
    if (back) {
      state.currentPass = back;
      if (routePicker) routePicker.value = back.id;
      setHeroEditLink(back);
      state.cycleDuration = Math.max(3000, back.speed_ms || 13000);
      applyPassToTVs(back);
      if (tvFrames.length && (!state.animating || (state.paused && !state._pausedByVisibility))) {
        startFlow();
      }
    } else {
      state.currentPass = null;
      stopFlow();
      tvFrames.forEach(tv => {
        const item = tv.querySelector('[data-item]');
        if (item) item.textContent = '';
      });
    }
  }

  function discardFormSilently() {
    if (formPanel) formPanel.classList.remove('open');
    state.draftActive = false;
    revokeDraftImage();
    removeDraftPicker();
    if (window.location.search.includes('nuevo=1') || window.location.search.includes('editar=')) {
      window.history.replaceState(null, '', wallBaseUrl);
    }
  }

  function openForm(editingMode) {
    if (!formPanel) return;
    if (!state.draftActive && state.currentPass && !state.currentPass.isDraft) {
      state.basePass = state.currentPass;
    }
    if (!editingMode && passForm) {
      // Si la página viene en modo edición, recargamos limpio para "Nuevo recorrido"
      if (passForm.querySelector('input[name="pass_id"]')) {
        window.location.href = wallBaseUrl + '?nuevo=1#editorRecorrido';
        return;
      }
      passForm.reset();
      passForm.dataset.existingImage = '';
      passForm.dataset.editingId = '';
      revokeDraftImage();
    }
    if (btnEditHero) btnEditHero.classList.add('is-hidden');
    formPanel.classList.add('open');
    if (formTitle) formTitle.textContent = editingMode ? 'Editar recorrido' : 'Nuevo recorrido';
    toggleDependents();
    updateDraftPreview();
    if (heroPreview) heroPreview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      if (!formPanel) return;
      const preferred = formPanel.querySelector('[data-field-name="text"] input, [data-field-name="image"] input[type="file"]');
      const firstInput = formPanel.querySelector('#wallPassFields input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea');
      const target = (preferred && preferred.offsetParent !== null) ? preferred : firstInput;
      if (target) target.focus({ preventScroll: true });
    }, 250);
  }

  function closeForm() {
    if (!formPanel) return;
    const wasOpen = formPanel.classList.contains('open');
    formPanel.classList.remove('open');
    if (window.location.search.includes('nuevo=1') || window.location.search.includes('editar=')) {
      window.history.replaceState(null, '', wallBaseUrl);
    }
    if (wasOpen) restorePreviewAfterForm();
  }

  function selectPass(pass, opts) {
    if (!pass) return;
    if (formPanel && formPanel.classList.contains('open')) discardFormSilently();
    state.draftActive = false;
    state.basePass = pass;
    state.currentPass = pass;
    removeDraftPicker();
    if (routePicker) routePicker.value = pass.id;
    setHeroEditLink(pass);
    applyPassToTVs(pass);
    stopFlow();
    setTimeout(startFlow, 100);
    if (opts && opts.scroll && heroPreview) {
      heroPreview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ============================================
  // EVENTOS
  // ============================================
  if (routePicker) {
    routePicker.addEventListener('change', () => {
      if (routePicker.value === '__draft__') return;
      if (routePicker.value === '') {
        if (formPanel && formPanel.classList.contains('open')) discardFormSilently();
        state.currentPass = null;
        removeDraftPicker();
        stopFlow();
        setHeroEditLink(null);
        if (heroStatus) heroStatus.innerHTML = 'Elige un recorrido y presiona <strong>Probar</strong> para verlo viajar por las pantallas.';
        return;
      }
      const id = parseInt(routePicker.value, 10);
      const pass = state.passes.find(p => p.id === id);
      if (pass) selectPass(pass);
    });
  }

  if (btnPlay) {
    btnPlay.addEventListener('click', () => {
      if (state.animating && !state.paused) {
        stopFlow();
      } else if (state.currentPass) {
        startFlow();
      } else if (state.passes.length) {
        const first = state.passes.find(p => p.active) || state.passes[0];
        selectPass(first);
      } else if (heroStatus) {
        heroStatus.textContent = 'Primero crea un recorrido';
      }
    });
  }

  document.querySelectorAll('.route-card').forEach(card => {
    const playBtn = card.querySelector('[data-action="play"]');
    if (!playBtn) return;
    playBtn.addEventListener('click', () => {
      const id = parseInt(card.dataset.routeId, 10);
      const pass = state.passes.find(p => p.id === id);
      if (pass) selectPass(pass, { scroll: true });
    });
  });

  [btnNewRoute, btnNewRouteTop, btnNewRouteEmpty].forEach(btn => {
    if (btn) btn.addEventListener('click', () => openForm(false));
  });
  if (btnCloseForm) btnCloseForm.addEventListener('click', closeForm);
  if (btnCancelForm) btnCancelForm.addEventListener('click', closeForm);

  if (passForm) {
    passForm.addEventListener('input', (e) => { if (e.target && e.target.classList && e.target.classList.contains('range-input')) syncRangeUI(e.target); updateDraftPreview(); });
    passForm.addEventListener('change', (e) => { if (e.target && e.target.classList && e.target.classList.contains('range-input')) syncRangeUI(e.target); updateDraftPreview(); });
  }

  // Re-medir el texto/imagen si cambia el tamaño de la vista o se cargan fuentes.
  function resetItemWidths() {
    tvFrames.forEach(tv => {
      const item = tv.querySelector('[data-item]');
      if (item) item._w = 0;
    });
  }
  window.addEventListener('resize', resetItemWidths);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(resetItemWidths).catch(function () {});
  }

  // ============================================
  // INICIO
  // ============================================
  const params = new URLSearchParams(window.location.search);
  const wantsNew = params.get('nuevo') === '1';
  const firstActive = state.passes.find(p => p.active) || state.passes[0] || null;
  const editingId = passForm && passForm.dataset.editingId ? parseInt(passForm.dataset.editingId, 10) : NaN;
  const editingPass = !isNaN(editingId) ? state.passes.find(p => p.id === editingId) : null;

  if (wantsNew) {
    if (firstActive) {
      state.basePass = firstActive;
      state.currentPass = firstActive;
      if (routePicker) routePicker.value = firstActive.id;
    }
    openForm(false);
  } else if (formPanel && formPanel.classList.contains('open')) {
    const startPass = editingPass || firstActive;
    state.basePass = startPass;
    state.currentPass = startPass;
    if (routePicker && startPass) routePicker.value = startPass.id;
    toggleDependents();
    updateDraftPreview();
    setTimeout(() => {
      if (heroPreview) heroPreview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  } else if (firstActive) {
    state.currentPass = firstActive;
    state.basePass = firstActive;
    if (routePicker) routePicker.value = firstActive.id;
    setHeroEditLink(firstActive);
    // Sin auto-reproducción: pantallas en negro hasta que el usuario presione Probar.
    tvFrames.forEach(tv => {
      const item = tv.querySelector('[data-item]');
      if (item) {
        item.style.opacity = '0';
        item.style.transform = 'translate3d(-200%, -50%, 0)';
        item.textContent = '';
        item.innerHTML = '';
      }
      const fr = tv.querySelector('.tv-frame');
      if (fr) fr.classList.remove('active');
    });
    if (heroStatus) heroStatus.innerHTML = 'Elige un recorrido y presiona <strong>Probar</strong> para verlo viajar por las pantallas.';
  }

  // ============================================
  // PAUSAR ANIMACIÓN SI EL HERO SALE DE VISTA
  // ============================================
  if (heroPreview && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      const isVisible = entries[0].isIntersecting;
      if (!isVisible && state.animating && !state.paused) {
        state._pausedByVisibility = true;
        state._savedElapsed = (performance.now() - state.playStartTime) % state.cycleDuration;
        state.paused = true;
        tvFrames.forEach(tv => {
          const item = tv.querySelector('[data-item]');
          if (item) item.style.opacity = '0';
          const fr = tv.querySelector('.tv-frame');
          if (fr) fr.classList.remove('active');
        });
      } else if (isVisible && state._pausedByVisibility) {
        state._pausedByVisibility = false;
        state.paused = false;
        state.playStartTime = performance.now() - (state._savedElapsed || 0);
        requestAnimationFrame(animateLoop);
      }
    }, { threshold: 0.15 });
    observer.observe(heroPreview);
  }

  // ============================================
  // PREVIEW EN VIVO DEL FONDO
  // ============================================
  const bgPreview = document.getElementById('bgPreview');
  const bgFileInput = document.getElementById('id_bg_image');
  const bgColorInput = document.getElementById('bgColorInput');
  const bgRemoveInput = document.getElementById('bgRemoveInput');
  // Iniciar siempre en negro sólido.
  if (bgColorInput) {
    bgColorInput.value = '#0a0a0a';
    const bgSwatch = bgColorInput.closest('.color-swatch');
    if (bgSwatch) {
      bgSwatch.classList.remove('is-auto');
      bgSwatch.style.background = '#0a0a0a';
    }
  }

  const bgState = {
    color: '#0a0a0a', // iniciar en negro sólido
    savedImage: '', // sin imagen predeterminada: solo color sólido
    pendingImage: '',
    objectUrl: '',
  }

  function paintBackground() {
    if (!bgPreview) return;
    const remove = !!(bgRemoveInput && bgRemoveInput.checked);
    const imageUrl = remove ? '' : (bgState.pendingImage || bgState.savedImage);
    const color = bgState.color || '#0a0a0a';

    bgPreview.style.backgroundColor = color;
    bgPreview.style.backgroundImage = imageUrl ? `url("${imageUrl}")` : 'none';
    bgPreview.style.backgroundSize = 'cover';
    bgPreview.style.backgroundPosition = 'center';
    if (!imageUrl && !bgPreview.querySelector('span')) {
      bgPreview.innerHTML = '<span>Vista previa</span>';
    } else if (imageUrl && bgPreview.querySelector('span')) {
      bgPreview.innerHTML = '';
    }

    // Reflejar el fondo de inmediato detrás de la frase/imagen en las TVs.
    tvFrames.forEach(tv => {
      const fr = tv.querySelector('.tv-frame');
      if (!fr) return;
      fr.style.backgroundColor = color;
      fr.style.backgroundImage = imageUrl ? `url("${imageUrl}")` : 'none';
      fr.style.backgroundSize = 'cover';
      fr.style.backgroundPosition = 'center';
    });
  }

  if (bgColorInput && bgPreview) {
    const onColor = e => {
      bgState.color = e.target.value || '#0a0a0a';
      paintBackground();
    };
    bgColorInput.addEventListener('input', onColor);
    bgColorInput.addEventListener('change', onColor);
  }
  if (bgFileInput && bgPreview) {
    bgFileInput.addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (bgState.objectUrl) {
        try { URL.revokeObjectURL(bgState.objectUrl); } catch (err) {}
      }
      bgState.objectUrl = URL.createObjectURL(f);
      bgState.pendingImage = bgState.objectUrl;
      if (bgRemoveInput) bgRemoveInput.checked = false;
      paintBackground();
    });
  }
  if (bgRemoveInput && bgPreview) {
    bgRemoveInput.addEventListener('change', () => { paintBackground(); });
  }
  paintBackground();

})();
