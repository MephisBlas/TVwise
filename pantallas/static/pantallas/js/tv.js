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

    requestFullscreen();
    setTimeout(updateFullscreenButton, 1500);

    function withCacheBust(url) {
        var sep = url.indexOf("?") >= 0 ? "&" : "?";
        return url + sep + "_=" + new Date().getTime();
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
            } catch (error) {}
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
        trigger: 'manual',
        active: false,
        data: null,
        schedule: null,
        phase: '',
        fetchLocal: 0,
        serverAtFetch: 0,
        scheduleTimer: null,
        manualTimer: null
    };

    function stopPlayback(stopStage) {
        playGen += 1;
        clearTimeout(timer);
        if (watchDog) {
            clearInterval(watchDog);
            watchDog = null;
        }
        isPlaying = false;
        if (stopStage) {
            var stageEl = document.getElementById('stage');
            if (stageEl) stageEl.innerHTML = '';
        }
    }

    function compositionDomKey(comp) {
        return [comp.id, comp.mode, comp.background_color, comp.background_image,
            comp.started_at_ms, comp.ends_at_ms, comp.trigger, comp.duration_seconds,
            (comp.items || []).map(function(i) {
                return [i.url, i.x_pct, i.y_pct, i.w_pct, i.h_pct, i.fit, i.bg_color, i.opacity,
                        i.brightness, i.contrast, i.saturation, i.grayscale, i.blur,
                        i.animation, i.animation_duration_ms].join(':');
            }).join('|')].join('||');
    }

    function hideCompositionDom() {
        var layer = document.getElementById('composition-layer');
        if (layer) {
            layer.className = '';
            layer.innerHTML = '';
            layer.style.backgroundColor = '';
            layer.style.backgroundImage = '';
            layer.style.backgroundSize = '';
            layer.style.backgroundPosition = '';
            layer.style.backgroundRepeat = '';
        }
        var stage = document.getElementById('stage');
        if (stage) stage.style.visibility = '';
        compositionState.key = '';
        compositionState.active = false;
    }

    function applyCompositionMediaStyle(el, it) {
        var fit = it.fit === 'contain' ? 'contain' : (it.fit === 'fill' ? 'fill' : 'cover');
        el.style.objectFit = fit;
        var opacity = (it.opacity == null ? 100 : it.opacity);
        el.style.setProperty('--comp-opacity', String(Math.max(0, Math.min(100, opacity)) / 100));
        el.style.setProperty('--comp-dur', Math.max(300, it.animation_duration_ms || 12000) + 'ms');
        var filters = [];
        var brightness = (it.brightness == null ? 100 : it.brightness);
        var contrast = (it.contrast == null ? 100 : it.contrast);
        var saturation = (it.saturation == null ? 100 : it.saturation);
        var grayscale = (it.grayscale == null ? 0 : it.grayscale);
        var blur = (it.blur == null ? 0 : it.blur);
        if (brightness !== 100) filters.push('brightness(' + (brightness / 100) + ')');
        if (contrast !== 100) filters.push('contrast(' + (contrast / 100) + ')');
        if (saturation !== 100) filters.push('saturate(' + (saturation / 100) + ')');
        if (grayscale > 0) filters.push('grayscale(' + grayscale + '%)');
        if (blur > 0) filters.push('blur(' + blur + 'px)');
        el.style.filter = filters.join(' ');
    }

    function renderCompositionDom(data) {
        var comp = data && data.composition;
        var layer = document.getElementById('composition-layer');
        var stage = document.getElementById('stage');
        if (!layer || !comp || !comp.active) return false;

        var key = compositionDomKey(comp);
        if (compositionState.active && compositionState.key === key) return true;
        compositionState.key = key;

        layer.innerHTML = '';
        layer.className = 'active';
        layer.style.backgroundColor = comp.background_color || '#000000';
        if (comp.background_image) {
            layer.style.backgroundImage = 'url("' + String(comp.background_image).replace(/"/g, '\\"') + '")';
            layer.style.backgroundSize = 'cover';
            layer.style.backgroundPosition = 'center';
            layer.style.backgroundRepeat = 'no-repeat';
        } else {
            layer.style.backgroundImage = 'none';
        }
        if (stage) stage.style.visibility = 'hidden';

        (comp.items || []).forEach(function(it) {
            var wrap = document.createElement('div');
            wrap.className = 'comp-item';
            wrap.style.left = (it.x_pct || 0) + '%';
            wrap.style.top = (it.y_pct || 0) + '%';
            wrap.style.width = (it.w_pct || 100) + '%';
            wrap.style.height = (it.h_pct || 100) + '%';
            if (it.bg_color) wrap.style.background = it.bg_color;

            var anim = (it.animation && it.animation !== 'none') ? (' anim-' + it.animation) : '';

            if (it.type === 'video') {
                var v = document.createElement('video');
                v.className = 'comp-media' + anim;
                v.src = it.url;
                v.autoplay = true; v.muted = true; v.loop = true; v.playsInline = true;
                v.setAttribute('autoplay',''); v.setAttribute('muted',''); v.setAttribute('playsinline',''); v.setAttribute('webkit-playsinline','');
                applyCompositionMediaStyle(v, it);
                wrap.appendChild(v);
                try { var p = v.play(); if (p && p.catch) p.catch(function(){}); } catch(e){}
            } else {
                var img = document.createElement('img');
                img.className = 'comp-media' + anim;
                img.src = it.url;
                img.alt = it.title || '';
                applyCompositionMediaStyle(img, it);
                wrap.appendChild(img);
            }
            layer.appendChild(wrap);
        });
        compositionState.active = true;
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

    function currentSchedulePhase() {
        var sch = compositionState.schedule;
        if (!sch || !sch.cycle_ms) return '';
        var pos = schedulePosition();
        var compStart = sch.comp_start_ms || 0;
        if (pos >= compStart && pos < compStart + (sch.comp_duration_ms || 0)) {
            return 'comp';
        }
        var contentStart = sch.content_start_ms || 0;
        var contentDur = (typeof sch.content_duration_ms === 'number')
            ? sch.content_duration_ms
            : Math.max(0, sch.cycle_ms - (sch.comp_duration_ms || 0));
        if (contentDur > 0 && pos >= contentStart && pos < contentStart + contentDur) {
            return 'content';
        }
        return 'pass';
    }

    function setSchedulePhase(phase) {
        var prev = compositionState.phase;
        if (prev === phase) return;
        compositionState.phase = phase;
        if (phase === 'content') {
            // Turno del bucle original: la composición se oculta y el playlist
            // arranca desde el primer elemento.
            hideCompositionDom();
            stopPlayback(true);
            index = 0;
            if (items.length) showItem();
        } else if (phase === 'comp') {
            // Turno de la composición: se detiene el playlist y ella ocupa la pantalla.
            stopPlayback(false);
        } else {
            // Turno de los recorridos: sin playlist de fondo.
            hideCompositionDom();
            stopPlayback(true);
        }
    }

    function scheduleTick() {
        if (compositionState.trigger === 'manual' || !compositionState.schedule || !compositionState.data) return;
        var phase = currentSchedulePhase();
        if (phase !== compositionState.phase) {
            setSchedulePhase(phase);
        }
        if (phase === 'comp') {
            renderCompositionDom(compositionState.data);
        }
    }

    function startScheduleTimer() {
        stopScheduleTimer();
        compositionState.scheduleTimer = setInterval(scheduleTick, 200);
        scheduleTick();
    }

    // Devuelve true si la composición ocupa la pantalla (bloquea el playlist).
    function applyComposition(data) {
        var comp = data && data.composition;

        if (!comp || !comp.active) {
            stopScheduleTimer();
            stopManualTimer();
            var wasActive = compositionState.active;
            hideCompositionDom();
            compositionState.data = null;
            compositionState.trigger = '';
            compositionState.schedule = null;
            compositionState.phase = '';
            if (wasActive) stopPlayback(false);
            return false;
        }

        compositionState.data = data;
        compositionState.trigger = comp.trigger || 'manual';

        if (compositionState.trigger === 'manual') {
            stopScheduleTimer();
            compositionState.schedule = null;
            compositionState.phase = '';
            var serverNow = comp.server_time_ms || 0;
            var endsAt = comp.ends_at_ms || 0;
            var localEnds = Date.now() + Math.max(0, endsAt - serverNow);
            var now = Date.now();
            if (endsAt && serverNow && now >= localEnds) {
                hideCompositionDom();
                stopPlayback(false);
                stopManualTimer();
                compositionState.manualTimer = setTimeout(loadPlaylist, 600);
                return true;
            }
            stopPlayback(false);
            renderCompositionDom(data);
            stopManualTimer();
            var waitMs = Math.max(500, localEnds - now + 250);
            compositionState.manualTimer = setTimeout(function () {
                loadPlaylist();
            }, waitMs);
            return true;
        }

        stopManualTimer();
        compositionState.schedule = comp.schedule || null;
        compositionState.fetchLocal = Date.now();
        compositionState.serverAtFetch = (data.wall && data.wall.server_time_ms) || comp.server_time_ms || 0;
        if (!compositionState.schedule) {
            stopScheduleTimer();
            hideCompositionDom();
            compositionState.phase = '';
            return false;
        }
        startScheduleTimer();
        // El playlist solo debe arrancar por su cuenta cuando la fase actual
        // es la del bucle original; en composición o recorridos queda bloqueado.
        return compositionState.phase !== 'content';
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
    setInterval(checkVersion, 5000);

    loadPlaylist();
    setInterval(loadPlaylist, 60000);
})();
