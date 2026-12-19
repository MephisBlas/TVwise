/* Capa de recorrido: fondo de ubicación + pasadas animadas sobre el contenido. */
(function () {
    'use strict';

    var LANES = { top: '14%', upper: '32%', center: '50%', lower: '68%', bottom: '86%' };
    var DEFAULT_CONFETTI = ['#e11d48', '#ffffff', '#111111', '#f43f5e', '#fecdd3'];
    var DEFAULT_POWDER = ['rgba(225, 29, 72, 0.75)', 'rgba(255, 255, 255, 0.55)', 'rgba(17, 17, 17, 0.55)', 'rgba(190, 18, 60, 0.70)', 'rgba(254, 205, 211, 0.65)'];

    var state = {
        signature: '',
        nodes: [],
        groupSize: 1,
        groupIndex: 0,
        cycleMs: 0,
        origin: 0,
        baseServer: 0,
        baseLocal: 0,
        loopStarted: false,
        fxGen: 0
    };

    function rand(min, max) { return Math.random() * (max - min) + min; }
    function choice(list) { return list[Math.floor(Math.random() * list.length)]; }

    function ensureNodes() {
        if (!state.layer) state.layer = document.getElementById('wall-layer');
        if (!state.bgEl) state.bgEl = document.getElementById('wall-bg');
    }

    function applyBackground(data) {
        ensureNodes();
        if (!state.bgEl) return;
        var bg = (data && data.background) || {};
        var color = bg.color || '#000000';
        var url = bg.image_url || '';
        state.bgEl.style.backgroundColor = color;
        if (url) {
            state.bgEl.style.backgroundImage = "url('" + String(url).replace(/'/g, '%27') + "')";
        } else {
            state.bgEl.style.backgroundImage = 'none';
        }
    }

    function parseColors(raw, fallback) {
        if (!raw) return fallback;
        var parts = String(raw).split(',');
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            var c = parts[i].replace(/^\s+|\s+$/g, '');
            if (c) out.push(c);
        }
        return out.length ? out : fallback;
    }

    function cancelFx() {
        state.fxGen = (state.fxGen || 0) + 1;
        ensureNodes();
        if (!state.layer) return;
        var pieces = state.layer.querySelectorAll('.wall-confetti-piece, .wall-powder-piece');
        for (var i = 0; i < pieces.length; i++) {
            if (pieces[i].parentNode) pieces[i].parentNode.removeChild(pieces[i]);
        }
    }

    function spawnConfetti(colors, intensity) {
        ensureNodes();
        if (!state.layer) return;
        var palette = (colors && colors.length) ? colors : DEFAULT_CONFETTI;
        var power = Math.max(10, Math.min(100, parseInt(intensity || 70, 10) || 70)) / 70;
        var pieces = Math.max(20, Math.round(30 * power));
        var gen = state.fxGen || 0;
        for (var i = 0; i < pieces; i++) {
            (function (index) {
                window.setTimeout(function () {
                    if (gen !== state.fxGen) return;
                    if (!state.layer) return;
                    var el = document.createElement('span');
                    var size = rand(7, 13) * (0.85 + power * 0.25);
                    var duration = rand(2.8, 4.4) / (0.85 + power * 0.15);
                    var drift = rand(-50, 50);
                    var rot = rand(-540, 540);
                    var ribbon = Math.random() > 0.5;
                    el.className = 'wall-confetti-piece ' + (ribbon ? 'is-ribbon' : 'is-round');
                    el.style.left = rand(2, 96) + '%';
                    el.style.width = size.toFixed(1) + 'px';
                    el.style.height = (size * (ribbon ? 2.2 : 1)).toFixed(1) + 'px';
                    el.style.background = choice(palette);
                    el.style.setProperty('--drift', drift.toFixed(1) + 'px');
                    el.style.setProperty('--rot', rot.toFixed(0) + 'deg');
                    el.style.animationDuration = duration.toFixed(2) + 's';
                    state.layer.appendChild(el);
                    window.setTimeout(function () {
                        if (el && el.parentNode) el.parentNode.removeChild(el);
                    }, (duration * 1000) + 250);
                }, index * 80);
            })(i);
        }
    }

    function spawnPowder(colors, intensity) {
        ensureNodes();
        if (!state.layer) return;
        var palette = (colors && colors.length) ? colors : DEFAULT_POWDER;
        var power = Math.max(10, Math.min(100, parseInt(intensity || 70, 10) || 70)) / 70;
        var pieces = Math.max(12, Math.round(20 * power));
        var gen = state.fxGen || 0;
        for (var i = 0; i < pieces; i++) {
            (function (index) {
                window.setTimeout(function () {
                    if (gen !== state.fxGen) return;
                    if (!state.layer) return;
                    var el = document.createElement('span');
                    var size = rand(55, 130) * (0.8 + power * 0.3);
                    var duration = rand(2.4, 3.6) / (0.85 + power * 0.15);
                    var drift = rand(-60, 60);
                    el.className = 'wall-powder-piece';
                    el.style.left = rand(4, 92) + '%';
                    el.style.width = size.toFixed(0) + 'px';
                    el.style.height = size.toFixed(0) + 'px';
                    el.style.background = choice(palette);
                    el.style.setProperty('--drift', drift.toFixed(0) + 'px');
                    el.style.animationDuration = duration.toFixed(2) + 's';
                    state.layer.appendChild(el);
                    window.setTimeout(function () {
                        if (el && el.parentNode) el.parentNode.removeChild(el);
                    }, (duration * 1000) + 250);
                }, index * 130);
            })(i);
        }
    }

    function triggerFx(pass) {
        if (!pass || !pass.effect_enabled) return;
        var style = pass.style || '';
        var intensity = pass.effect_intensity;
        if (style === 'confetti') {
            spawnConfetti(parseColors(pass.effect_colors, DEFAULT_CONFETTI), intensity);
        } else if (style === 'explosion') {
            spawnPowder(parseColors(pass.effect_colors, DEFAULT_POWDER), intensity);
        }
    }

    function passSignature(wall) {
        if (!wall || !wall.enabled) return '';
        var parts = [wall.group_size, wall.group_index, wall.cycle_ms, wall.origin_ms || 0];
        var list = wall.passes || [];
        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            parts.push([p.id, p.kind, p.text, p.url, p.style, p.direction, p.lane,
                p.speed_ms, p.timing, p.slot_start_ms, p.text_color, p.text_container,
                p.container_bg_color, p.container_border_color, p.effect_enabled,
                p.effect_colors, p.updated_at].join('~'));
        }
        return parts.join('|');
    }

    function buildPasses(wall) {
        ensureNodes();
        cancelFx();
        if (!state.layer) return;
        var old = state.layer.querySelectorAll('.wall-pass');
        for (var i = 0; i < old.length; i++) {
            if (old[i].parentNode) old[i].parentNode.removeChild(old[i]);
        }
        state.nodes = [];
        if (!wall || !wall.enabled) return;

        var list = wall.passes || [];
        for (var j = 0; j < list.length; j++) {
            var pass = list[j];
            var el = document.createElement('div');
            el.className = 'wall-pass style-' + (pass.style || 'train');
            el.style.top = LANES[pass.lane] || '50%';
            el.style.zIndex = '10';

            var nodeRef = null;
            if (pass.kind === 'image' && pass.url) {
                var img = document.createElement('img');
                img.className = 'wall-pass-img';
                img.src = pass.url;
                img.alt = pass.text || '';
                img.style.background = 'transparent';
                img.style.border = 'none';
                img.style.boxShadow = 'none';
                img.style.borderRadius = '0';
                img.onload = function() { if (nodeRef) { nodeRef.width = 0; } };
                el.appendChild(img);
            } else {
                var text = document.createElement('span');
                text.className = 'wall-pass-text';
                text.textContent = pass.text || 'PROMO';
                text.style.color = pass.text_color || '#ffffff';
                if (pass.text_container) {
                    text.style.background = pass.container_bg_color || 'rgba(0,0,0,0.72)';
                    text.style.border = pass.container_border_color ? ('3px solid ' + pass.container_border_color) : '1px solid rgba(255,255,255,0.18)';
                    text.style.boxShadow = '';
                    text.style.padding = '';
                } else {
                    // Frase sin recuadro por defecto
                    text.style.background = 'transparent';
                    text.style.border = 'none';
                    text.style.boxShadow = 'none';
                    text.style.padding = '0';
                }
                el.appendChild(text);
            }

            el.style.opacity = '0';
            state.layer.appendChild(el);
            nodeRef = {
                pass: pass,
                el: el,
                width: 0,
                visible: false,
                lastProgress: 0,
                lastFxAt: 0
            };
            state.nodes.push(nodeRef);
        }
    }

    function isSequentialPhase() {
        var pb = window.TVWisePlayback;
        if (!pb) return false;
        return pb.phase === 'composition' || pb.phase === 'wall_start' || pb.phase === 'wall_end';
    }

    function tick() {
        if (!state.nodes.length) return;
        var now = state.baseServer + (Date.now() - state.baseLocal) - (state.origin || 0);
        var cycle = state.cycleMs;
        var seqActive = isSequentialPhase();
        var groupSize = state.groupSize || 1;
        var groupIndex = Math.max(0, Math.min(state.groupIndex || 0, groupSize - 1));

        for (var i = 0; i < state.nodes.length; i++) {
            var node = state.nodes[i];
            var p = node.pass;
            if (!p) continue;
            var duration = Math.max(1000, p.speed_ms || 13000);
            var frameW = window.innerWidth || (state.layer && state.layer.clientWidth) || 800;
            var itemW = node.width || node.el.getBoundingClientRect().width || 120;
            if (!node.width && itemW > 0) node.width = itemW;

            // Recorrido continuo entre pantallas:
            // todas las TVs comparten el mismo progreso global y cada una muestra su parte.
            var k = (p.direction === 'rtl') ? (groupSize - 1 - groupIndex) : groupIndex;
            var scheduled = (p.slot_start_ms !== null && typeof p.slot_start_ms !== 'undefined');
            var globalProgress = -1;

            if (!scheduled) {
                /* Modo "Siempre": recorre todas las TVs en secuencia y luego repite. */
                var isAlwaysOverlay = (p.timing === 'always');
                if (isAlwaysOverlay && p.pause_during_sequence && seqActive) {
                    if (node.visible) {
                        node.el.style.opacity = '0';
                        node.visible = false;
                    }
                    node.lastProgress = 0;
                    continue;
                }
                var waitMs = Math.max(0, (p.interval_seconds || 0) * 1000);
                var period = duration + waitMs;
                var posAlways = ((now % period) + period) % period;
                if (posAlways < duration) {
                    globalProgress = posAlways / duration;
                }
            } else {
                var pos = ((now % cycle) + cycle) % cycle;
                var local = pos - p.slot_start_ms;
                if (local >= 0 && local < duration) {
                    globalProgress = local / duration;
                }
            }

            if (globalProgress < 0 || globalProgress > 1) {
                if (node.visible) {
                    node.el.style.opacity = '0';
                    node.visible = false;
                }
                node.lastProgress = 0;
                continue;
            }

            // Posición global sobre una tira virtual de N pantallas.
            var totalW = groupSize * frameW;
            var travel = totalW + itemW;
            var globalX = -itemW + globalProgress * travel;
            var localX = globalX - (k * frameW);
            var visible = localX > -itemW && localX < frameW;

            if (!visible) {
                if (node.visible) {
                    node.el.style.opacity = '0';
                    node.visible = false;
                }
                node.lastProgress = globalProgress;
                continue;
            }

            if (!node.visible) {
                node.el.style.opacity = '1';
                node.visible = true;
                node.lastFxAt = globalProgress;
                triggerFx(p);
            }
            node.lastProgress = globalProgress;

            var x = (p.direction === 'rtl')
                ? (frameW - itemW - localX)
                : localX;

            node.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px, -50%, 0)';
        }
    }

    function startLoop() {
        if (state.loopStarted) return;
        state.loopStarted = true;
        if (window.requestAnimationFrame) {
            var step = function () {
                tick();
                window.requestAnimationFrame(step);
            };
            window.requestAnimationFrame(step);
        } else {
            window.setInterval(tick, 66);
        }
    }

    function update(data) {
        if (!data) return;
        applyBackground(data);
        var wall = data.wall || {};
        var sig = passSignature(wall);
        if (sig !== state.signature) {
            state.signature = sig;
            buildPasses(wall);
        }
        state.groupSize = Math.max(1, wall.group_size || 1);
        state.groupIndex = Math.max(0, wall.group_index || 0);
        state.cycleMs = wall.cycle_ms || 0;
        state.origin = wall.origin_ms || 0;
        state.baseServer = wall.server_time_ms || 0;
        state.baseLocal = Date.now();
        startLoop();
    }

    window.TVWiseWall = { update: update };
})();
