/* ES5 + XMLHttpRequest para maximizar compatibilidad con navegadores de Smart TV. */
(function () {
    var playlistUrl = (document.body && document.body.dataset.playlistUrl) || '';
    var versionUrl = (document.body && document.body.dataset.versionUrl) || '';
    var items = [];
    var index = 0;
    var timer = null;
    var watchDog = null;
    var lastSignature = "";
    var lastVersion = "";
    var isPlaying = false;

    // Control de reproducción y triggers de composición
    var playGen = 0;

    var debugEnabled = /[?&]debug=1(?:&|$)/.test(window.location.search);
    var hardReload = /[?&]hardreload=1(?:&|$)/.test(window.location.search);
    var debugBox = document.getElementById("debug");
    var fsBtn = document.getElementById("fsBtn");

    function debug(text) {
        if (!debugEnabled || !debugBox) {
            return;
        }

        debugBox.className = "active";
        debugBox.textContent = text;
    }

    debug("URL: " + window.location.href + "\nPlaylist: " + playlistUrl + "\nEstado: cargando...");

    // ---------------------------------------------------------------------
    // Anti-bloqueo: reanudar al despertar, wake lock, audio silencioso y un
    // watchdog global con jitter para que las 4 TVs no recarguen a la vez.
    // Todo es optional: si el TV no lo soporta, se ignora con try/catch.
    // ---------------------------------------------------------------------
    var GLOBAL_STALL_MS = 5 * 60 * 1000;
    var RELOAD_WINDOW_MS = 15 * 60 * 1000;
    var RELOAD_KEY = "tvwise.reload.state";
    var lastProgressAt = Date.now();
    var reloadTimer = null;
    var wakeLock = null;
    var keepAliveAudio = null;
    var lastResumeAt = 0;
    var videoAdvancing = false;
    var globalWatchDog = null;

    function markProgress() {
        lastProgressAt = Date.now();
        if (reloadTimer) {
            clearTimeout(reloadTimer);
            reloadTimer = null;
        }
    }

    function releaseVideo() {
        videoAdvancing = false;
        var stage = document.getElementById("stage");
        if (!stage || !stage.querySelector) {
            return;
        }
        var video = stage.querySelector("video");
        if (!video) {
            return;
        }
        try { video.pause(); } catch (e) {}
        try { video.removeAttribute("src"); video.load(); } catch (e) {}
    }

    function requestWakeLock() {
        try {
            if (!navigator.wakeLock || !navigator.wakeLock.request || wakeLock) {
                return;
            }
            var result = navigator.wakeLock.request("screen");
            if (!result || !result.then) {
                return;
            }
            result.then(function (lock) {
                wakeLock = lock;
                if (lock.addEventListener) {
                    lock.addEventListener("release", function () { wakeLock = null; });
                }
            }).catch(function () {});
        } catch (e) {}
    }

    function buildSilentWavUri() {
        try {
            var rate = 8000;
            var samples = 2000; // 0,25 s de silencio, loop continuo
            var bytes = new Array(44 + samples);

            function ascii(offset, text) {
                for (var i = 0; i < text.length; i++) {
                    bytes[offset + i] = text.charCodeAt(i);
                }
            }
            function put16(offset, value) {
                bytes[offset] = value & 255;
                bytes[offset + 1] = (value >> 8) & 255;
            }
            function put32(offset, value) {
                put16(offset, value & 65535);
                put16(offset + 2, (value >> 16) & 65535);
            }

            ascii(0, "RIFF");
            put32(4, 36 + samples);
            ascii(8, "WAVE");
            ascii(12, "fmt ");
            put32(16, 16);
            put16(20, 1);       // PCM
            put16(22, 1);       // mono
            put32(24, rate);
            put32(28, rate);    // byte rate (1 canal * 8 bits / 8)
            put16(32, 1);       // block align
            put16(34, 8);       // bits por muestra
            ascii(36, "data");
            put32(40, samples);
            for (var n = 0; n < samples; n++) {
                bytes[44 + n] = 128; // silencio en PCM de 8 bits sin signo
            }

            var binary = "";
            for (var j = 0; j < bytes.length; j++) {
                binary += String.fromCharCode(bytes[j]);
            }
            return "data:audio/wav;base64," + btoa(binary);
        } catch (e) {
            return "";
        }
    }

    function startKeepAliveAudio() {
        try {
            if (!keepAliveAudio) {
                var uri = buildSilentWavUri();
                if (!uri) {
                    return;
                }
                keepAliveAudio = document.createElement("audio");
                keepAliveAudio.id = "tvwise-keepalive";
                keepAliveAudio.muted = true;
                keepAliveAudio.defaultMuted = true;
                keepAliveAudio.loop = true;
                keepAliveAudio.preload = "auto";
                keepAliveAudio.setAttribute("muted", "");
                keepAliveAudio.setAttribute("loop", "");
                keepAliveAudio.src = uri;
                document.body.appendChild(keepAliveAudio);
            }
            var promise = keepAliveAudio.play();
            if (promise && promise.catch) {
                promise.catch(function () {});
            }
        } catch (e) {}
    }

    function resumeAfterWake() {
        var now = Date.now();
        if (now - lastResumeAt < 3000) {
            return;
        }
        lastResumeAt = now;
        markProgress();
        requestWakeLock();
        startKeepAliveAudio();

        var stage = document.getElementById("stage");
        if (stage && stage.querySelector) {
            var video = stage.querySelector("video");
            if (video && video.paused && !video.ended) {
                try {
                    var promise = video.play();
                    if (promise && promise.catch) {
                        promise.catch(function () {});
                    }
                } catch (e) {}
            }
        }
        checkVersion();
    }

    document.addEventListener("visibilitychange", function () {
        if (!document.hidden) {
            resumeAfterWake();
        }
    });
    window.addEventListener("focus", resumeAfterWake);
    window.addEventListener("online", resumeAfterWake);

    function scheduleReload(reason) {
        if (reloadTimer) {
            return;
        }
        var now = Date.now();
        var state = null;
        try {
            state = JSON.parse(sessionStorage.getItem(RELOAD_KEY) || "null");
        } catch (e) {}
        if (!state || typeof state.count !== "number" ||
                typeof state.first !== "number" || now - state.first > RELOAD_WINDOW_MS) {
            state = { count: 0, first: now };
        }
        if (state.count >= 3) {
            debug("Watchdog global: se agotaron los 3 reinicios (" + reason + ")");
            return;
        }
        state.count += 1;
        try {
            sessionStorage.setItem(RELOAD_KEY, JSON.stringify(state));
        } catch (e) {}

        var jitter = 4000 + Math.floor(Math.random() * 8000);
        debug("Watchdog global: recargando en " + Math.round(jitter / 1000) + "s (" + reason + ")");
        reloadTimer = setTimeout(function () {
            window.location.reload();
        }, jitter);
    }

    function globalWatchDogTick() {
        if (document.hidden || reloadTimer) {
            return;
        }
        if (videoAdvancing) {
            markProgress();
            return;
        }
        var stalled = Date.now() - lastProgressAt;
        if (stalled < GLOBAL_STALL_MS) {
            return;
        }
        scheduleReload("sin progreso " + Math.round(stalled / 1000) + "s");
    }

    function isFullscreen() {
        return !!(
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.mozFullScreenElement ||
            document.msFullscreenElement
        );
    }

    function requestFullscreen() {
        var el = document.documentElement;
        var result = null;

        try {
            if (el.requestFullscreen) {
                result = el.requestFullscreen();
            } else if (el.webkitRequestFullscreen) {
                result = el.webkitRequestFullscreen();
            } else if (el.webkitRequestFullScreen) {
                result = el.webkitRequestFullScreen();
            } else if (el.mozRequestFullScreen) {
                result = el.mozRequestFullScreen();
            } else if (el.msRequestFullscreen) {
                result = el.msRequestFullscreen();
            }
        } catch (error) {}

        if (result && result.catch) {
            result.catch(function () {});
        }
    }

    function updateFullscreenButton() {
        if (!fsBtn) {
            return;
        }

        fsBtn.className = isFullscreen() ? "" : "visible";
    }

    if (fsBtn) {
        fsBtn.onclick = function () {
            requestFullscreen();
        };
    }

    document.addEventListener("fullscreenchange", updateFullscreenButton);
    document.addEventListener("webkitfullscreenchange", updateFullscreenButton);
    document.addEventListener("mozfullscreenchange", updateFullscreenButton);

    // No solicitar fullscreen autom?tico: los navegadores lo bloquean sin gesto del usuario.
    // Se solicita al tocar el bot?n o con la primera interacci?n.
    function tryFullscreenOnce() {
        if (isFullscreen()) return;
        requestFullscreen();
    }
    document.addEventListener("click", tryFullscreenOnce, { once: false });
    document.addEventListener("touchend", tryFullscreenOnce, { once: false });
    document.addEventListener("keydown", tryFullscreenOnce, { once: false });

    setTimeout(updateFullscreenButton, 1500);

    function withCacheBust(url) {
        var sep = url.indexOf("?") >= 0 ? "&" : "?";
        return url + sep + "_=" + new Date().getTime();
    }

    var versionTimer = null;

    function scheduleVersionCheck(seconds) {
        if (versionTimer) {
            clearTimeout(versionTimer);
        }
        var ms = Math.max(1, parseInt(seconds, 10) || 5) * 1000;
        versionTimer = setTimeout(function () { checkVersion(); }, ms);
    }

    function checkVersion() {
        var xhr = new XMLHttpRequest();

        xhr.open("GET", withCacheBust(versionUrl), true);

        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4 || xhr.status < 200 || xhr.status >= 300) {
                return;
            }

            try {
                var data = JSON.parse(xhr.responseText);
                markProgress();

                if (!lastVersion) {
                    lastVersion = data.version;
                    return;
                }

                if (data.version !== lastVersion) {
                    lastVersion = data.version;

                    if (hardReload) {
                        debug("Cambio detectado: " + data.version +
                              "\nRecargando la página...");
                        window.location.reload();
                    } else {
                        debug("Cambio detectado: " + data.version +
                              "\nActualizando playlist sin recargar...");
                        loadPlaylist();
                    }
                }
                scheduleVersionCheck(data.poll_seconds);
            } catch (error) {
                scheduleVersionCheck(5);
            }
        };

        xhr.send();
    }

    function requestPlaylist(onSuccess, onError) {
        var xhr = new XMLHttpRequest();

        xhr.open("GET", withCacheBust(playlistUrl), true);

        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) {
                return;
            }

            if (xhr.status >= 200 && xhr.status < 300) {
                try {
                    onSuccess(JSON.parse(xhr.responseText));
                } catch (error) {
                    onError("respuesta inválida");
                }
            } else {
                onError("HTTP " + xhr.status);
            }
        };

        xhr.onerror = function () {
            onError("sin conexión");
        };

        xhr.send();
    }

    function buildSignature(list) {
        var signature = "";

        for (var i = 0; i < list.length; i++) {
            var item = list[i];

            signature += [
                item.id,
                item.updated_at,
                item.duration_seconds,
                item.order,
                item.animation,
                item.url
            ].join("-") + "|";
        }

        return signature;
    }

    var compositionState = {
        key: '',
        trigger: '',
        active: false,
        data: null,
        schedule: null,
        serverAtFetch: 0,
        fetchLocal: 0,
        phase: '',
        blockType: '',
        manualTimer: null,
        scheduleTimer: null,
        skippedKey: ''
    };

    window.TVWisePlayback = { phase: 'content', blockType: '' };

    function stopPlayback(stopStage) {
        playGen += 1;
        releaseVideo();
        clearTimeout(timer);
        if (watchDog) {
            clearInterval(watchDog);
            watchDog = null;
        }
        timer = null;
        isPlaying = false;
        if (stopStage) {
            var stage = document.getElementById('stage');
            if (stage) stage.innerHTML = '';
        }
    }

    function compositionDomKey(comp) {
        if (!comp) return '';
        return [comp.composition_id || comp.id || '', comp.name || '', comp.mode || '', comp.background_color || '',
                comp.background_url || '', comp.started_at_ms || '', comp.ends_at_ms || '', comp.trigger || '',
                (comp.items || []).map(function (it) {
                    return [it.asset_id || it.media_id, it.slot, it.x_pct, it.y_pct, it.w_pct, it.h_pct, it.fit, it.opacity,
                            it.animation, it.animation_duration_ms || 0, it.updated_at || '', it.order, it.url].join('~');
                }).join('|')].join('||');
    }

    function hideCompositionDom() {
        var layer = document.getElementById('composition-layer');
        if (!layer) return;
        layer.innerHTML = '';
        layer.style.backgroundColor = 'transparent';
        layer.style.backgroundImage = 'none';
        layer.style.opacity = '0';
        layer.classList.remove('active');
        layer.style.display = 'none';
        layer.querySelectorAll('video').forEach(function (v) {
            try { v.pause(); } catch (e) {}
            try { v.removeAttribute('src'); v.load(); } catch (e) {}
        });
        compositionState.key = '';
        compositionState.active = false;
    }

    function applyCompositionMediaStyle(el, it) {
        el.style.position = 'absolute';
        el.style.left = (it.x_pct || 0) + '%';
        el.style.top = (it.y_pct || 0) + '%';
        el.style.width = (it.w_pct || 100) + '%';
        el.style.height = (it.h_pct || 100) + '%';
        el.style.objectFit = it.fit || 'cover';
        el.style.objectPosition = 'center center';
        el.style.opacity = String((typeof it.opacity === 'number' ? it.opacity : 100) / 100);
        el.style.background = it.bg_color || 'transparent';
        var bf = 'brightness(' + (it.brightness == null ? 100 : it.brightness) + '%) ' +
            'contrast(' + (it.contrast == null ? 100 : it.contrast) + '%) ' +
            'saturate(' + (it.saturation == null ? 100 : it.saturation) + '%) ' +
            'grayscale(' + (it.grayscale == null ? 0 : it.grayscale) + '%) ' +
            'blur(' + (it.blur == null ? 0 : it.blur) + 'px)';
        el.style.filter = bf;
        el.style.webkitFilter = bf;
        var anim = (it.animation || 'none');
        if (anim !== 'none') {
            var dur = Math.max(300, it.animation_duration_ms || 12000);
            var name = anim === 'fade' ? 'compFade' : anim === 'zoom' ? 'compZoom' : anim === 'pan' ? 'compPan' : anim === 'pulse' ? 'compPulse' : 'none';
            if (name !== 'none') {
                el.style.animation = name + ' ' + dur + 'ms ease-in-out infinite alternate';
            }
        }
    }

    function renderCompositionDom(data) {
        var comp = data && data.composition;
        var layer = document.getElementById('composition-layer');
        if (!comp || !comp.active || !layer) {
            hideCompositionDom();
            return false;
        }
        var key = compositionDomKey(comp);
        if (compositionState.active && compositionState.key === key) return true;
        hideCompositionDom();
        compositionState.key = key;
        compositionState.active = true;
        layer.style.backgroundColor = comp.background_color || '#000000';
        if (comp.background_url) {
            layer.style.backgroundImage = "url('" + String(comp.background_url).replace(/'/g, '%27') + "')";
            layer.style.backgroundSize = 'cover';
            layer.style.backgroundPosition = 'center';
            layer.style.backgroundRepeat = 'no-repeat';
        }
        var groupIndex = Math.max(0, parseInt(comp.group_index || 0, 10) || 0);
        var groupSize = Math.max(1, parseInt(comp.group_size || 1, 10) || 1);
        function groupInfoForSlot(slot) {
            if (slot === 'all_1234') return { start: 0, count: 4 };
            if (slot === 'pair_12') return { start: 0, count: 2 };
            if (slot === 'pair_34') return { start: 2, count: 2 };
            if (slot === 'screen_5') return { start: 4, count: 1 };
            var m = /^screen_(\d+)$/.exec(slot || '');
            if (m) return { start: Math.max(0, parseInt(m[1], 10) - 1), count: 1 };
            return { start: 0, count: 1 };
        }
        var items = comp.items || [];
        var pending = 0;
        var shown = false;
        var matchedItems = 0;
        function showLayer() {
            if (shown) return;
            shown = true;
            compositionState.active = true;
            layer.classList.add('active');
            layer.style.display = 'block';
            layer.style.opacity = '1';
        }
        function doneOne() {
            pending -= 1;
            if (pending <= 0) showLayer();
        }
        for (var i = 0; i < items.length; i++) {
            var raw = items[i];
            if (!raw || !raw.url) continue;
            var info = groupInfoForSlot(raw.slot || '');
            var localIndex = groupIndex - info.start;
            if (localIndex < 0 || localIndex >= info.count) continue;
            matchedItems += 1;
            // El servidor ya env?a coords recortadas al % de esta pantalla.
            var it = Object.assign({}, raw);
            it.x_pct = parseFloat(raw.x_pct) || 0;
            it.y_pct = parseFloat(raw.y_pct) || 0;
            it.w_pct = parseFloat(raw.w_pct) || 100;
            it.h_pct = parseFloat(raw.h_pct) || 100;
            var mediaType = it.media_type || it.type || 'image';
            if (mediaType === 'video') {
                pending += 1;
                var v = document.createElement('video');
                applyCompositionMediaStyle(v, it);
                v.autoplay = true;
                v.muted = true;
                v.defaultMuted = true;
                v.loop = true;
                v.preload = 'auto';
                v.playsInline = true;
                v.setAttribute('autoplay', '');
                v.setAttribute('muted', '');
                v.setAttribute('playsinline', '');
                v.setAttribute('webkit-playsinline', '');
                v.setAttribute('preload', 'auto');
                var onReady = (function (vv) {
                    var fired = false;
                    return function () {
                        if (fired) return;
                        fired = true;
                        vv.removeEventListener('loadeddata', onReady);
                        vv.removeEventListener('canplay', onReady);
                        vv.removeEventListener('error', onReady);
                        doneOne();
                    };
                })(v);
                v.addEventListener('loadeddata', onReady);
                v.addEventListener('canplay', onReady);
                v.addEventListener('error', onReady);
                setTimeout(onReady, 2500);
                v.src = it.url;
                layer.appendChild(v);
                try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
            } else {
                pending += 1;
                var img = document.createElement('img');
                applyCompositionMediaStyle(img, it);
                var onImgReady = (function (im) {
                    var fired = false;
                    return function () {
                        if (fired) return;
                        fired = true;
                        im.removeEventListener('load', onImgReady);
                        im.removeEventListener('error', onImgReady);
                        doneOne();
                    };
                })(img);
                img.addEventListener('load', onImgReady);
                img.addEventListener('error', onImgReady);
                setTimeout(onImgReady, 2000);
                img.src = it.url;
                img.alt = it.title || '';
                layer.appendChild(img);
            }
        }
        // Si esta pantalla no tiene items para esta composici?n, no tapar el contenido.
        if (matchedItems === 0) {
            hideCompositionDom();
            return false;
        }
        // Mostrar de inmediato (el guard de key evita reconstrucciones/parpadeo).
        showLayer();
        return true;
    }

    function stopManualTimer() {
        if (compositionState.manualTimer) {
            clearTimeout(compositionState.manualTimer);
            compositionState.manualTimer = null;
        }
    }

    function stopScheduleTimer() {
        if (compositionState.scheduleTimer) {
            clearInterval(compositionState.scheduleTimer);
            compositionState.scheduleTimer = null;
        }
    }

    function schedulePosition() {
        var sch = compositionState.schedule;
        if (!sch || !sch.cycle_ms) return 0;
        var now = (compositionState.serverAtFetch || 0) + (Date.now() - compositionState.fetchLocal);
        var pos = (now - (sch.origin_ms || 0)) % sch.cycle_ms;
        return pos < 0 ? pos + sch.cycle_ms : pos;
    }

    function currentSequenceBlock() {
        var sch = compositionState.schedule;
        if (!sch || !sch.cycle_ms) return null;
        var pos = schedulePosition();
        var blocks = sch.sequence_blocks || [];
        for (var i = 0; i < blocks.length; i++) {
            var b = blocks[i];
            var start = b.start_ms || 0;
            var dur = b.duration_ms || 0;
            if (dur <= 0) continue;
            if (pos >= start && pos < (start + dur)) return b;
        }
        // composición por rango (compatibilidad)
        if (sch.comp_duration_ms > 0) {
            var cStart = sch.comp_start_ms || 0;
            var cDur = sch.comp_duration_ms || 0;
            if (pos >= cStart && pos < (cStart + cDur)) {
                return { type: 'composition', start_ms: cStart, duration_ms: cDur };
            }
        }
        return null;
    }

    function currentSchedulePhase() {
        var block = currentSequenceBlock();
        if (block) return block.type; // composition | wall_start | wall_end
        return 'content';
    }

    function setPlaybackPhase(phase, blockType) {
        compositionState.phase = phase;
        compositionState.blockType = blockType || '';
        window.TVWisePlayback.phase = phase;
        window.TVWisePlayback.blockType = blockType || '';
    }

    function setSchedulePhase(phase) {
        var prev = compositionState.phase;
        if (prev === phase && phase !== 'content') {
            setPlaybackPhase(phase, phase === 'content' ? '' : phase);
            return;
        }
        setPlaybackPhase(phase, phase === 'content' ? '' : phase);

        if (phase === 'content') {
            compositionState.skippedKey = '';
            hideCompositionDom();
            stopPlayback(false);
            index = 0;
            showItem();
            return;
        }

        if (phase === 'composition') {
            var block = currentSequenceBlock();
            var blockKey = block ? ('comp:' + (block.start_ms || 0) + ':' + (block.duration_ms || 0)) : 'comp:manual';
            if (compositionState.skippedKey === blockKey) {
                // Esta pantalla ya determin? que no tiene items para este bloque.
                setPlaybackPhase('content', '');
                return;
            }
            stopPlayback(true);
            var rendered = renderCompositionDom(compositionState.data);
            if (!rendered) {
                // Esta pantalla no tiene items en la composici?n: seguir con contenido.
                compositionState.skippedKey = blockKey;
                setPlaybackPhase('content', '');
                stopPlayback(false);
                index = 0;
                showItem();
            }
            return;
        }

        // wall_start / wall_end: secundarios secuenciales (pausan primario)
        stopPlayback(true);
        hideCompositionDom();
    }

    function scheduleTick() {
        if (!compositionState.schedule) return;
        var phase = currentSchedulePhase();
        if (phase !== compositionState.phase) {
            setSchedulePhase(phase);
            return;
        }
        if (phase === 'composition') {
            var rendered = renderCompositionDom(compositionState.data);
            if (!rendered) {
                setSchedulePhase('content');
            }
        }
    }

    function startScheduleTimer() {
        stopScheduleTimer();
        compositionState.scheduleTimer = setInterval(scheduleTick, 200);
        scheduleTick();
    }

    function buildMasterSchedule(data) {
        var playback = data && data.playback;
        var comp = data && data.composition;
        if (!playback || !playback.cycle_ms) return null;
        return {
            origin_ms: playback.origin_ms || 0,
            cycle_ms: playback.cycle_ms || 0,
            comp_start_ms: (comp && comp.schedule && comp.schedule.comp_start_ms) || 0,
            comp_duration_ms: (comp && comp.schedule && comp.schedule.comp_duration_ms) || 0,
            content_start_ms: playback.content_start_ms || 0,
            content_duration_ms: playback.content_duration_ms || playback.content_ms || 0,
            sequence_blocks: playback.sequence_blocks || []
        };
    }

    // Devuelve true si un bloque secuencial ocupa la pantalla (bloquea el playlist).
    function applyComposition(data) {
        var comp = data && data.composition;
        compositionState.data = data;

        var master = buildMasterSchedule(data);
        compositionState.schedule = master;
        compositionState.fetchLocal = Date.now();
        compositionState.serverAtFetch = (data.wall && data.wall.server_time_ms) || (comp && comp.server_time_ms) || (data.playback && data.playback.server_time_ms) || 0;

        // Composici?n manual legacy (one-shot): mantener compatibilidad.
        if (comp && comp.active && comp.trigger === 'manual') {
            stopScheduleTimer();
            compositionState.schedule = null;
            compositionState.phase = 'composition';
            setPlaybackPhase('composition', 'composition');
            stopManualTimer();
            stopPlayback(false);
            var renderedManual = renderCompositionDom(data);
            if (!renderedManual) {
                // Esta pantalla no tiene items en la composici?n: no bloquear.
                setPlaybackPhase('content', '');
                stopPlayback(false);
                return false;
            }
            var serverNow = comp.server_time_ms || 0;
            var endsAt = comp.ends_at_ms || 0;
            var localEnds = Date.now() + Math.max(0, endsAt - serverNow);
            var waitMs = Math.max(500, localEnds - Date.now() + 250);
            compositionState.manualTimer = setTimeout(function () { loadPlaylist(); }, waitMs);
            return true;
        }

        stopManualTimer();

        // Sin schedule maestro no bloqueamos; la playlist corre como primario.
        if (!master || !master.cycle_ms) {
            stopScheduleTimer();
            setPlaybackPhase('content', '');
            var wasActive = compositionState.active;
            hideCompositionDom();
            if (wasActive) stopPlayback(false);
            return false;
        }

        startScheduleTimer();
        var phase = currentSchedulePhase();
        return phase !== 'content';
    }

    function notifyChrome(data) {
        try {
            if (window.TVWiseWall) {
                window.TVWiseWall.update(data);
            }
        } catch (error) {}
    }

    function loadPlaylist() {
        requestPlaylist(function (data) {
            markProgress();
            notifyChrome(data);

            var wasCompActive = compositionState.active;
            var compBlocking = applyComposition(data);
            if (compBlocking) {
                items = data.items || [];
                lastSignature = buildSignature(items);
                return;
            }
            if (wasCompActive) {
                stopPlayback(false);
                index = 0;
            }

            var newItems = data.items || [];
            var newSignature = buildSignature(newItems);

            debug("URL: " + window.location.href +
                  "\nPlaylist: " + playlistUrl +
                  "\nEstado: OK - " + newItems.length + " item(s)" +
                  "\nCambio: " + (newSignature !== lastSignature ? "sí" : "no"));

            if (!newItems.length) {
                items = [];
                lastSignature = newSignature;
                showMessage("Sin publicidad activa");
                return;
            }

            if (newSignature !== lastSignature) {
                var currentId = items[index] ? items[index].id : null;
                var currentUrl = items[index] ? items[index].url : null;
                var newIndex = -1;

                if (currentId !== null) {
                    for (var i = 0; i < newItems.length; i++) {
                        if (newItems[i].id === currentId) {
                            newIndex = i;
                            break;
                        }
                    }
                }

                if (newIndex < 0 && currentUrl !== null) {
                    for (var j = 0; j < newItems.length; j++) {
                        if (newItems[j].url === currentUrl) {
                            newIndex = j;
                            break;
                        }
                    }
                }

                var shouldRestart =
                    !isPlaying ||
                    newIndex < 0 ||
                    !items[index] ||
                    items[index].updated_at !== newItems[newIndex].updated_at ||
                    items[index].url !== newItems[newIndex].url;

                items = newItems;
                index = newIndex >= 0 ? newIndex : 0;
                lastSignature = newSignature;

                if (shouldRestart) {
                    showItem();
                }
                return;
            }

            if (!isPlaying) {
                items = newItems;
                index = 0;
                showItem();
            }
        }, function (error) {
            debug("URL: " + window.location.href +
                  "\nPlaylist: " + playlistUrl +
                  "\nEstado: ERROR - " + error);
            showMessage("Error de conexión: " + error);
        });
    }

    function showMessage(text) {
        clearTimeout(timer);
        if (watchDog) {
            clearInterval(watchDog);
            watchDog = null;
        }
        isPlaying = false;
        releaseVideo();

        var stage = document.getElementById("stage");
        var message = document.createElement("div");

        message.id = "message";
        message.textContent = text;

        stage.innerHTML = "";
        stage.appendChild(message);
    }

    function getAnimationClass(animation) {
        var animations = {
            "none": "anim-none",
            "fade": "anim-fade",
            "zoom": "anim-zoom",
            "slide_right": "anim-slide-right",
            "slide_left": "anim-slide-left",
            "slide_up": "anim-slide-up"
        };

        return animations[animation] || "anim-fade";
    }

    function showItem() {
        clearTimeout(timer);
        if (watchDog) {
            clearInterval(watchDog);
            watchDog = null;
        }

        if (!items.length) {
            showMessage("Sin publicidad activa");
            return;
        }

        isPlaying = true;

        var item = items[index];
        var stage = document.getElementById("stage");
        var animationClass = getAnimationClass(item.animation);
        var itemKey = item.id + "|" + item.updated_at + "|" + index;
        var playVersion = playGen;
        var advanced = false;

        function advance(reason) {
            if (advanced || playVersion !== playGen) {
                return;
            }

            var currentKey = items[index] ? (items[index].id + "|" + items[index].updated_at + "|" + index) : "";
            if (itemKey !== currentKey) {
                return;
            }

            advanced = true;
            markProgress();
            releaseVideo();
            clearTimeout(timer);
            if (watchDog) {
                clearInterval(watchDog);
            }
            debug("Avanzando desde " + (item.title || "") + ": " + (reason || "fin"));
            nextItem();
        }

        debug("Reproduciendo " + (index + 1) + "/" + items.length +
              " - " + (item.title || "") +
              "\nArchivo: " + item.url +
              "\nTipo: " + item.type +
              "\nDuración cfg: " + (item.duration_seconds || 0) + "s");

        stage.innerHTML = "";

        if (item.type === "video") {
            var video = document.createElement("video");
            var lastTime = -1;
            var stagnantTicks = 0;
            var started = false;
            var fallbackMs = Math.max(item.duration_seconds || 180, 30) * 1000;

            video.className = animationClass;
            video.autoplay = true;
            video.muted = true;
            video.defaultMuted = true;
            video.loop = false;
            video.preload = "auto";
            video.setAttribute("autoplay", "");
            video.setAttribute("muted", "");
            video.setAttribute("playsinline", "");
            video.setAttribute("webkit-playsinline", "");
            video.setAttribute("preload", "auto");
            video.src = item.url;

            video.onloadedmetadata = function () {
                if (video.duration && isFinite(video.duration) && video.duration > 0) {
                    // Fallback al doble de la duración real + margen; evita cortar
                    // antes de que termine y también evita quedar negro si falla.
                    fallbackMs = Math.max(Math.ceil((video.duration + 8) * 1000), fallbackMs);
                    clearTimeout(timer);
                    timer = setTimeout(function () {
                        advance("fallback duración real");
                    }, fallbackMs);
                }
            };

            video.onplaying = function () {
                started = true;
                stagnantTicks = 0;
            };

            video.onwaiting = function () {
                debug("Video esperando datos: " + (item.title || ""));
            };

            video.onstalled = function () {
                debug("Video stalled: " + (item.title || ""));
            };

            video.onended = function () {
                advance("ended");
            };

            video.onerror = function () {
                advance("error de video");
            };

            stage.appendChild(video);

            try {
                video.load();
            } catch (error) {}

            try {
                var playResult = video.play();
                if (playResult && playResult.catch) {
                    playResult.catch(function () {
                        debug("Autoplay bloqueado o falló; se reintentará: " + (item.title || ""));
                    });
                }
            } catch (error) {}

            timer = setTimeout(function () {
                advance("fallback configurado");
            }, fallbackMs);

            watchDog = setInterval(function () {
                if (advanced) {
                    return;
                }

                var ct = video.currentTime || 0;

                if (!started && !video.paused && ct > 0) {
                    started = true;
                }

                if (started) {
                    if (Math.abs(ct - lastTime) < 0.05 && !video.paused && !video.ended) {
                        stagnantTicks += 1;
                    } else {
                        stagnantTicks = 0;
                    }

                    // Si se queda congelado/negro sin progreso por bastante tiempo,
                    // avanzamos para no clavar la pantalla.
                    if (stagnantTicks >= 12) {
                        advance("sin progreso");
                        return;
                    }

                    if (video.ended) {
                        advance("ended watchdog");
                        return;
                    }
                } else {
                    stagnantTicks += 1;
                    if (stagnantTicks === 8) {
                        try { video.play(); } catch (e) {}
                    }
                    if (stagnantTicks >= 20) {
                        advance("no inició");
                        return;
                    }
                }

                videoAdvancing = !!(started && stagnantTicks === 0 && !video.paused && !video.ended);
                lastTime = ct;
            }, 1000);

        } else {
            var img = document.createElement("img");

            img.className = animationClass;
            img.alt = item.title || "Publicidad";
            img.src = item.url;

            img.onerror = function () {
                advance("error de imagen");
            };

            stage.appendChild(img);

            timer = setTimeout(function () {
                advance("duración imagen");
            }, Math.max(item.duration_seconds || 10, 3) * 1000);
        }
    }

    function nextItem() {
        if (!items.length) {
            showMessage("Sin publicidad activa");
            return;
        }

        var wasLast = (index === items.length - 1);
        index = (index + 1) % items.length;

        // Detectar fin de ciclo de playlist
        if (wasLast && index === 0) {
            debug("Ciclo de playlist completado");
        }

        showItem();
    }

    checkVersion();

    loadPlaylist();
    setInterval(loadPlaylist, 60000);

    requestWakeLock();
    startKeepAliveAudio();
    globalWatchDog = setInterval(globalWatchDogTick, 15000);
})();
