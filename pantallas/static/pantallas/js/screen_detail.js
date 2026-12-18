(function () {
    var configEl = document.getElementById('screenDetailConfig');
    var config = {};
    try { config = configEl ? JSON.parse(configEl.textContent || '{}') : (window.SD_CONFIG || {}); } catch (e) { config = window.SD_CONFIG || {}; }
    var allItems = JSON.parse(document.getElementById('contentData').textContent || '[]');
    var animChoices = JSON.parse(document.getElementById('animationChoicesData').textContent || '[]');
    var saveUrl = config.saveUrl || "";
    var csrfToken = (document.querySelector('[name=csrfmiddlewaretoken]') || {}).value || '';
    var selectedId = null;
    var dragId = null;
    var playTimer = null;
    var playing = false;
    var playToken = 0;
    var filter = 'all';
    var selectMode = false;
    var playSeq = [];
    var playSeqIndex = 0;
    var playItemStart = 0;
    var playOffset = 0;
    var playTick = null;

    var status = document.getElementById('editorStatus');
    var track = document.getElementById('timelineTrack');
    var preview = document.getElementById('editorPreview');
    var previewCaption = document.getElementById('editorPreviewCaption');

    function setStatus(msg, err) {
        if (status) { status.textContent = msg; status.style.color = err ? 'var(--danger)' : 'var(--text-soft)'; }
        var saveBtn = document.getElementById('editorSaveBtn');
        if (!saveBtn) return;
        var dirty = !err && msg && !/Guardad|Guardando|Ítem seleccionado|Los videos se gestionan/i.test(msg);
        if (/Guardad/.test(msg || '')) dirty = false;
        saveBtn.classList.toggle('dirty', !!dirty);
    }
    function byId(id) { return allItems.find(function (x) { return x.id === id; }); }
    function animLabel(value) { for (var i=0;i<animChoices.length;i++){ if (animChoices[i][0]===value) return animChoices[i][1]; } return value; }
    function fmtDur(s){ s=Math.max(0,Math.floor(s||0)); var m=Math.floor(s/60), ss=s%60; return m+':' + (ss<10?'0':'') + ss; }
    function recommended(index, type) { if (type === 'video') return 'fade'; return ['fade','zoom','slide_left','zoom_out','slide_right','zoom_slide','fade_slow','slide_up','slide_down','flip_in','rotate_in','blur_in','bounce_in','pulse','kenburns','swing_in','drop_in','pop_in','slide_fade_up','tilt_in'][index % 20]; }
    function activeItems() { return allItems.filter(function(x){ return x.active; }); }
    function visibleGalleryItems() { return allItems.filter(function(x){ return filter === 'all' ? true : x.type === filter; }); }

    function syncGallery() {
        document.querySelectorAll('.gallery-pick').forEach(function(el){
            var id = parseInt(el.dataset.id,10);
            var it = byId(id);
            var show = filter === 'all' ? true : (it && it.type === filter);
            el.style.display = show ? '' : 'none';
            el.classList.toggle('in-timeline', !!(it && it.active));
            el.classList.toggle('selected', selectedId === id);
            var chk = el.querySelector('.gallery-pick-check');
            if (chk) chk.textContent = (it && it.active) ? 'En línea' : '';
            var dur = el.querySelector('.gallery-duration-badge');
            if (dur && it) dur.textContent = it.type === 'video' ? fmtDur(it.duration) : (it.duration + 's');
        });
    }

    function renderRuler() {
        var list = activeItems();
        var total = 0;
        list.forEach(function (it) { total += it.type === 'video' ? Math.max(5, it.duration || 10) : Math.max(3, it.duration || 8); });
        var el = document.getElementById('timelineTotal');
        if (el) {
            var m = Math.floor(total/60), s = Math.floor(total%60);
            el.textContent = 'Duración total: ' + (m > 0 ? (m + 'm ' + s + 's') : (s + 's')) + ' (' + list.length + ' ítems)';
        }
    }

    function renderTrack() {
        var list = activeItems();
        track.innerHTML = '';
        if (!list.length) { track.innerHTML = '<div class="muted" style="padding:10px;">Haz clic o arrastra contenido desde la galería para armar la línea de tiempo.</div>'; return; }
        list.forEach(function (it, idx) {
            if (idx === 0) {
                var firstConn = document.createElement('div');
                firstConn.className = 'timeline-anim-connector';
                firstConn.innerHTML = '<span>' + animLabel(it.animation || 'fade') + '</span>';
                firstConn.title = 'Animación de entrada: ' + animLabel(it.animation || 'fade');
                track.appendChild(firstConn);
            }
            var dur = it.type === 'video' ? Math.max(5, it.duration || 10) : Math.max(3, it.duration || 8);
            var b = document.createElement('div');
            b.className = 'timeline-block' + (it.id === selectedId ? ' selected' : '');
            b.draggable = true;
            b.dataset.id = it.id;
            var thumb = it.thumb_url || it.url; var media = it.type === 'video' ? '<video data-src="'+it.url+'" muted preload="none" playsinline draggable="false"></video>' : '<img src="'+thumb+'" alt="" loading="lazy" decoding="async" draggable="false">';
            b.innerHTML = '<button type="button" class="tb-del" aria-label="Quitar">&times;</button>' + media + '<div class="tb-meta">' + (it.type === 'video' ? fmtDur(dur) : dur + 's') + '</div>';
            b.addEventListener('click', function (e) { if (e.target.closest('.tb-del')) return; selectItem(it.id); });
            var del = b.querySelector('.tb-del');
            if (del) del.addEventListener('click', function(ev){ ev.stopPropagation(); it.active = false; if (selectedId === it.id) selectedId = null; setStatus('Quitado de la línea de tiempo.'); renderAll(); });
            b.addEventListener('dragstart', function (e) { dragId = it.id; e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain', String(it.id)); }catch(err){} b.classList.add('dragging-source'); });
            b.addEventListener('dragend', function () { dragId = null; b.classList.remove('dragging-source'); });
            b.addEventListener('dragover', function (e) { e.preventDefault(); var it2 = dragId ? byId(dragId) : null; e.dataTransfer.dropEffect = (it2 && it2.active) ? 'move' : 'copy'; });
            b.addEventListener('drop', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (!dragId || dragId === it.id) return;
                var dragged = byId(dragId);
                if (!dragged) return;
                if (!dragged.active) { dragged.active = true; selectedId = dragged.id; }
                reorder(dragId, it.id);
            });
            track.appendChild(b);
            if (idx < list.length - 1) {
                var next = list[idx + 1];
                var conn = document.createElement('div');
                conn.className = 'timeline-anim-connector';
                conn.innerHTML = '<span>' + animLabel(next.animation || 'fade') + '</span>';
                conn.title = 'Animación de entrada: ' + animLabel(next.animation || 'fade');
                track.appendChild(conn);
            }
        });
    }

    function renderInspector() {
        var it = byId(selectedId);
        var drawer = document.getElementById('imageEditorDrawer');
        if (!it) { drawer.classList.add('is-hidden'); drawer.style.display='none'; return; }
        drawer.classList.remove('is-hidden'); drawer.style.display='';
        document.getElementById('inspectorTitle').textContent = it.title;
        var ip = document.getElementById('inspectorPreview');
        ip.style.background = it.bg_color || '#000000';
        var animDur = Math.max(200, Math.min(4000, parseInt(it.animation_duration_ms||800,10)));
        ip.innerHTML = it.type === 'video'
            ? '<video src="'+it.url+'" controls muted playsinline class="anim-'+(it.animation||'fade')+'" style="object-fit:'+(it.display_mode||'contain')+';animation-duration:'+animDur+'ms"></video>'
            : '<img src="'+it.url+'" alt="" class="anim-'+(it.animation||'fade')+'" style="object-fit:'+(it.display_mode||'contain')+';animation-duration:'+animDur+'ms">';
        var durField = document.getElementById('durationField');
        var dur = document.getElementById('inspectorDuration');
        var durHelp = document.getElementById('inspectorDurationHelp');
        var displayField = document.getElementById('displayModeField');
        var animSection = document.getElementById('animSection');
        var isVideo = it.type === 'video';
        durField.style.display = isVideo ? 'none' : '';
        displayField.style.display = isVideo ? 'none' : '';
        animSection.style.display = '';
        dur.value = it.duration || 8;
        durHelp.textContent = 'Recomendado: 8 segundos para imágenes.';
        document.getElementById('inspectorDisplayMode').value = it.display_mode || 'contain';
        var bgField = document.getElementById('bgColorField');
        if (bgField) bgField.style.display = isVideo ? 'none' : '';
        var bgSelect = document.getElementById('inspectorBgColor');
        if (bgSelect) bgSelect.value = it.bg_color || '#000000';
        var animDurInput = document.getElementById('inspectorAnimDuration');
        var animDurRange = document.getElementById('inspectorAnimDurationRange');
        if (animDurInput) animDurInput.value = animDur;
        if (animDurRange) animDurRange.value = Math.max(200, Math.min(3000, animDur));
        document.getElementById('inspectorActive').checked = !!it.active;
        var addBtn = document.getElementById('drawerAddBtn');
        var removeBtn = document.getElementById('drawerRemoveBtn');
        var leftBtn = document.getElementById('drawerMoveLeftBtn');
        var rightBtn = document.getElementById('drawerMoveRightBtn');
        if (addBtn) addBtn.style.display = it.active ? 'none' : '';
        if (removeBtn) removeBtn.style.display = it.active ? '' : 'none';
        if (leftBtn) leftBtn.style.display = it.active ? '' : 'none';
        if (rightBtn) rightBtn.style.display = it.active ? '' : 'none';
        renderAnimPicker(it);
    }

    function renderAnimPicker(it) {
        var wrap = document.getElementById('animPicker');
        wrap.innerHTML = '';
        var idx = activeItems().indexOf(it);
        var rec = recommended(idx < 0 ? 0 : idx, it.type);
        animChoices.forEach(function (pair) {
            var val = pair[0], label = pair[1];
            var card = document.createElement('button');
            card.type = 'button';
            card.className = 'anim-card anim-' + val + (it.animation === val ? ' selected' : '') + (val === rec ? ' recommended' : '');
            card.innerHTML = '<div class="anim-demo"><div class="anim-subject">TV</div></div><div class="name">'+label+'</div>' + (val === rec ? '<div class="tag">Recomendada</div>' : '');
            card.addEventListener('click', function () { it.animation = val; setStatus('Animación actualizada. Guarda para aplicar.'); renderAll(); });
            wrap.appendChild(card);
        });
    }

    function renderAll() {
        if (selectedId && !byId(selectedId)) selectedId = null;
        renderRuler(); renderTrack(); renderInspector(); syncGallery(); updateSeekUI();
    }

    function selectItem(id) { selectedId = id; renderAll(); }

    function reorder(fromId, toId) {
        var act = activeItems();
        var others = allItems.filter(function(x){ return !x.active; });
        var from = act.findIndex(function (x){return x.id===fromId;});
        var to = act.findIndex(function (x){return x.id===toId;});
        if (from < 0 || to < 0 || from === to) return;
        var item = act.splice(from,1)[0];
        act.splice(to,0,item);
        allItems = act.concat(others);
        allItems.forEach(function (x,i){ x.order = i; });
        setStatus('Orden cambiado. Guarda para aplicar.');
        renderAll();
    }

    function fmtTime(s){ s=Math.max(0,Math.floor(s||0)); var m=Math.floor(s/60), ss=s%60; return m+':' + (ss<10?'0':'')+ss; }
    function seqTotal(list){ var t=0; (list||playSeq).forEach(function(it){ t += (it.type==='video'?Math.max(5,it.duration||10):Math.max(3,it.duration||8)); }); return t; }
    function updateSeekUI() {
        var seek = document.getElementById('previewSeek');
        var cur = document.getElementById('previewCurrent');
        var tot = document.getElementById('previewTotal');
        var baseList = playing && playSeq.length ? playSeq : activeItems();
        var total = seqTotal(baseList);
        var current = Math.min(total, playOffset || 0);
        if (seek) seek.value = total ? Math.round((current/total)*1000) : 0;
        if (cur) cur.textContent = fmtTime(current);
        if (tot) tot.textContent = fmtTime(total);
        document.querySelectorAll('.timeline-block').forEach(function(b){ b.classList.remove('playing'); });
        var currentItem = (playing && playSeq.length) ? playSeq[playSeqIndex % playSeq.length] : null;
        if (currentItem) {
            var b = track.querySelector('.timeline-block[data-id="'+currentItem.id+'"]');
            if (b) b.classList.add('playing');
        }
    }
    function stopPreview() {
        playing = false;
        if (playTimer) { clearTimeout(playTimer); playTimer = null; }
        if (playTick) { clearInterval(playTick); playTick = null; }
        preview.innerHTML = '<div class="editor-preview-empty">Vista previa detenida.</div>';
        previewCaption.textContent = 'Sin reproducción';
        playOffset = 0; playSeqIndex = 0; playSeq = [];
        updateSeekUI();
    }

    function playPreview(startAt) {
        if (playTimer) { clearTimeout(playTimer); playTimer = null; }
        if (playTick) { clearInterval(playTick); playTick = null; }
        playSeq = activeItems().slice();
        if (!playSeq.length) { preview.innerHTML = '<div class="editor-preview-empty">No hay contenido activo en la línea de tiempo.</div>'; updateSeekUI(); return; }
        playing = true;
        var total = seqTotal();
        var target = Math.max(0, Math.min(total - 0.1, startAt || 0));
        playSeqIndex = 0; playItemStart = 0; playOffset = target;
        var acc = 0;
        for (var i=0;i<playSeq.length;i++) {
            var d = playSeq[i].type==='video'?Math.max(5,playSeq[i].duration||10):Math.max(3,playSeq[i].duration||8);
            if (target < acc + d) { playSeqIndex = i; playItemStart = target - acc; break; }
            acc += d;
            if (i === playSeq.length-1) { playSeqIndex = 0; playItemStart = 0; playOffset = 0; }
        }

        function showNext(seekWithin) {
            if (!playing) return;
            if (playTimer) { clearTimeout(playTimer); playTimer = null; }
            var token = ++playToken;
            var it = playSeq[playSeqIndex % playSeq.length];
            var dur = it.type==='video'?Math.max(5,it.duration||10):Math.max(3,it.duration||8);
            var within = Math.max(0, Math.min(dur-0.1, seekWithin || 0));
            preview.innerHTML = '';
            var el;
            if (it.type === 'video') {
                el = document.createElement('video');
                el.src = it.url; el.muted = true; el.autoplay = true; el.playsInline = true;
                el.addEventListener('loadedmetadata', function(){ try { if (within>0) el.currentTime = Math.min(within, Math.max(0,(el.duration||dur)-0.1)); } catch(e){} });
            } else {
                el = document.createElement('img');
                el.src = it.url; el.alt = it.title || '';
            }
            el.className = 'anim-' + (it.animation || 'fade');
            el.style.width='100%'; el.style.height='100%';
            el.style.objectFit = it.display_mode || 'contain';
            el.style.animationDuration = Math.max(200, Math.min(4000, parseInt(it.animation_duration_ms||800,10))) + 'ms';
            preview.style.background = it.bg_color || '#000000';
            preview.appendChild(el);
            previewCaption.textContent = it.title + ' · ' + (it.type === 'video' ? fmtDur(it.duration) : (it.duration||8)+'s') + ' · ' + animLabel(it.animation);
            var startedAt = Date.now() - (within*1000);
            if (playTick) clearInterval(playTick);
            playTick = setInterval(function(){
                if (!playing) return;
                var elapsed = within + (Date.now()-startedAt)/1000;
                if (it.type==='video' && el.currentTime && !isNaN(el.currentTime)) elapsed = el.currentTime;
                var base = 0; for (var i=0;i<playSeqIndex;i++){ var di=playSeq[i]; base += di.type==='video'?Math.max(5,di.duration||10):Math.max(3,di.duration||8); }
                playOffset = base + Math.min(dur, elapsed);
                updateSeekUI();
            }, 200);
            updateSeekUI();
            if (it.type === 'video') {
                el.addEventListener('ended', function(){ if (playing && token === playToken) { playSeqIndex = (playSeqIndex+1) % playSeq.length; showNext(0); } });
                el.play().catch(function(){});
                playTimer = setTimeout(function(){ if (playing && token === playToken) { playSeqIndex = (playSeqIndex+1) % playSeq.length; showNext(0); } }, Math.max(1, (dur-within)) * 1000);
            } else {
                playTimer = setTimeout(function(){ if (playing && token === playToken) { playSeqIndex = (playSeqIndex+1) % playSeq.length; showNext(0); } }, Math.max(0.3, (dur-within)) * 1000);
            }
        }
        showNext(playItemStart);
    }

    document.querySelectorAll('.gallery-pick').forEach(function(el){
        var delBtn = el.querySelector('.gallery-delete');
        if (delBtn) {
            delBtn.addEventListener('click', function(ev){
                ev.stopPropagation();
                ev.preventDefault();
                var msg = '¿Eliminar este contenido de la pantalla? Si no está en otras pantallas, se eliminará.';
                var doDel = function(){
                    var url = el.dataset.deleteUrl;
                    fetch(url, {
                        method: 'POST',
                        headers: {'X-CSRFToken': csrfToken, 'X-Requested-With': 'XMLHttpRequest'},
                        body: new URLSearchParams({screen_pk: String((window.SD_CONFIG&&window.SD_CONFIG.screenId)||'')})
                    }).then(function(){ window.location.reload(); }).catch(function(){ window.location.reload(); });
                };
                if (window.tvConfirm) { tvConfirm(msg,{danger:true,okText:'Eliminar'}).then(function(ok){ if(ok) doDel(); }); } else if (confirm(msg)) { doDel(); }
                return;
            });
        }
        el.addEventListener('click', function(e){
            if (e.target.closest('.gallery-delete') || e.target.closest('.gallery-select')) return;
            if (selectMode) {
                var cb = el.querySelector('.gallery-select-cb');
                if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', {bubbles:true})); }
                return;
            }
            var id = parseInt(el.dataset.id,10);
            var wasSelected = (selectedId === id);
            selectedId = id;
            var it = byId(id);
            syncGallery();
            renderInspector();
            if (wasSelected && it) {
                it.active = !it.active;
                if (it.active) selectedId = id;
                setStatus(it.active ? 'Agregado a la línea de tiempo. Guarda para aplicar.' : 'Quitado de la línea de tiempo. Guarda para aplicar.');
                renderAll();
                return;
            }
            setStatus(it && it.active ? 'Seleccionado. Toca de nuevo para quitar de la línea, o usa los botones de abajo.' : 'Seleccionado. Toca de nuevo para agregar a la línea de tiempo.');
        });
        el.addEventListener('dblclick', function(){
            if (selectMode) return;
            var id = parseInt(el.dataset.id,10);
            var it = byId(id); if (!it) return;
            it.active = !it.active;
            if (it.active) selectedId = id;
            setStatus(it.active ? 'Agregado a la línea de tiempo.' : 'Quitado de la línea de tiempo.');
            renderAll();
        });
        el.addEventListener('dragstart', function(e){
            dragId = parseInt(el.dataset.id,10);
            e.dataTransfer.effectAllowed = 'copyMove';
            try { e.dataTransfer.setData('text/plain', String(dragId)); } catch(err){}
            el.classList.add('dragging-source');
            var ghost = el.cloneNode(true);
            ghost.querySelectorAll('.gallery-delete').forEach(function(n){ n.remove(); });
            ghost.className = 'gallery-pick dragging-ghost';
            ghost.style.position = 'fixed'; ghost.style.top = '-1000px'; ghost.style.left = '-1000px';
            ghost.style.width = Math.max(96, el.offsetWidth) + 'px'; ghost.style.height = Math.max(96, el.offsetHeight) + 'px';
            ghost.style.opacity = '0.98'; ghost.style.transform = 'rotate(3deg) scale(1.06)';
            ghost.style.boxShadow = '0 18px 40px rgba(214,58,58,.28), 0 8px 18px rgba(0,0,0,.18)';
            ghost.style.border = '3px solid #d63a3a'; ghost.style.borderRadius = '12px'; ghost.style.overflow = 'hidden';
            var badge = document.createElement('div');
            badge.textContent = 'Línea de tiempo';
            badge.style.cssText = 'position:absolute;left:6px;right:6px;bottom:6px;background:rgba(214,58,58,.95);color:#fff;font-size:10px;font-weight:800;padding:4px 6px;border-radius:999px;text-align:center;letter-spacing:.02em;';
            ghost.appendChild(badge);
            document.body.appendChild(ghost);
            try { e.dataTransfer.setDragImage(ghost, ghost.offsetWidth/2, ghost.offsetHeight/2); } catch(err){}
            setTimeout(function(){ if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost); }, 60);
        });
        el.addEventListener('dragend', function(){ el.classList.remove('dragging-source'); });
    });
    track.addEventListener('dragover', function(e){
        e.preventDefault();
        var it = dragId ? byId(dragId) : null;
        e.dataTransfer.dropEffect = (it && it.active) ? 'move' : 'copy';
        track.classList.add('drag-over');
    });
    track.addEventListener('dragleave', function(){ track.classList.remove('drag-over'); });
    track.addEventListener('drop', function(e){
        e.preventDefault();
        track.classList.remove('drag-over');
        if (!dragId) return;
        var it = byId(dragId);
        if (!it) return;
        if (!it.active) {
            it.active = true; selectedId = it.id; setStatus('Agregado a la línea de tiempo.'); renderAll();
            return;
        }
        // Reorder dentro de la línea de tiempo al soltar en espacio vacío
        var blocks = Array.prototype.slice.call(track.querySelectorAll('.timeline-block'));
        if (!blocks.length) return;
        var targetId = null;
        for (var i=0; i<blocks.length; i++) {
            var r = blocks[i].getBoundingClientRect();
            var mid = r.left + r.width / 2;
            if (e.clientX < mid) { targetId = parseInt(blocks[i].dataset.id,10); break; }
        }
        if (targetId && targetId !== it.id) { reorder(dragId, targetId); }
        else if (!targetId) {
            // soltar al final
            var act = activeItems().filter(function(x){return x.id !== it.id;});
            var others = allItems.filter(function(x){return !x.active && x.id !== it.id;});
            var moved = byId(it.id);
            var merged = act.concat([moved]).concat(others);
            merged.forEach(function(x,i){ x.order=i; });
            allItems = merged;
            setStatus('Orden cambiado. Guarda para aplicar.');
            renderAll();
        }
    });

    document.querySelectorAll('.filter-btn').forEach(function(btn){
        btn.addEventListener('click', function(){
            document.querySelectorAll('.filter-btn').forEach(function(b){ b.classList.remove('active'); });
            btn.classList.add('active');
            filter = btn.dataset.filter;
            syncGallery();
        });
    });

    function moveSelected(direction) {
        var it = byId(selectedId); if (!it || !it.active) return;
        var act = activeItems();
        var idx = act.findIndex(function(x){return x.id===it.id;});
        var to = idx + (direction === 'left' ? -1 : 1);
        if (to < 0 || to >= act.length) return;
        reorder(it.id, act[to].id);
    }
    document.getElementById('drawerCloseBtn').addEventListener('click', function(){ selectedId=null; renderAll(); });
    document.getElementById('drawerRemoveBtn').addEventListener('click', function(){ var it=byId(selectedId); if(!it) return; it.active=false; selectedId=null; setStatus('Quitado de la línea de tiempo.'); renderAll(); });
    var drawerAddBtn = document.getElementById('drawerAddBtn');
    if (drawerAddBtn) drawerAddBtn.addEventListener('click', function(){ var it=byId(selectedId); if(!it) return; it.active=true; setStatus('Agregado a la línea de tiempo. Guarda para aplicar.'); renderAll(); });
    var drawerMoveLeftBtn = document.getElementById('drawerMoveLeftBtn');
    if (drawerMoveLeftBtn) drawerMoveLeftBtn.addEventListener('click', function(){ moveSelected('left'); });
    var drawerMoveRightBtn = document.getElementById('drawerMoveRightBtn');
    if (drawerMoveRightBtn) drawerMoveRightBtn.addEventListener('click', function(){ moveSelected('right'); });
    document.getElementById('drawerViewBtn').addEventListener('click', function(){ var it=byId(selectedId); if(!it) return; openMediaPreview(it.type==='video'?'video':'foto', it.title, it.url); });

    document.getElementById('inspectorDuration').addEventListener('change', function(e){ var it=byId(selectedId); if(!it||it.type==='video') return; it.duration=Math.max(3,Math.min(120,parseInt(e.target.value||'8',10))); setStatus('Duración actualizada. Guarda para aplicar.'); renderAll(); });
    document.getElementById('inspectorDisplayMode').addEventListener('change', function(e){ var it=byId(selectedId); if(!it) return; it.display_mode=e.target.value; setStatus('Visualización actualizada. Guarda para aplicar.'); renderAll(); });
    document.getElementById('inspectorBgColor').addEventListener('change', function(e){ var it=byId(selectedId); if(!it) return; it.bg_color=e.target.value; setStatus('Fondo actualizado. Guarda para aplicar.'); renderAll(); });
    function setAnimDur(v){ var it=byId(selectedId); if(!it) return; var n=Math.max(200,Math.min(4000,parseInt(v||800,10))); it.animation_duration_ms=n; document.getElementById('inspectorAnimDuration').value=n; document.getElementById('inspectorAnimDurationRange').value=Math.max(200,Math.min(3000,n)); setStatus('Duración de efecto actualizada. Guarda para aplicar.'); renderAll(); }
    document.getElementById('inspectorAnimDuration').addEventListener('change', function(e){ setAnimDur(e.target.value); });
    document.getElementById('inspectorAnimDurationRange').addEventListener('input', function(e){ setAnimDur(e.target.value); });
    document.getElementById('inspectorActive').addEventListener('change', function(e){ var it=byId(selectedId); if(!it) return; it.active=!!e.target.checked; if(!it.active && selectedId===it.id) selectedId=null; setStatus('Estado actualizado. Guarda para aplicar.'); renderAll(); });

    document.getElementById('editorPlayBtn').addEventListener('click', playPreview);
    document.getElementById('editorStopBtn').addEventListener('click', stopPreview);

    var recBtn = document.getElementById('editorRecommendBtn');
    if (recBtn) recBtn.addEventListener('click', function(){
        activeItems().forEach(function(it, idx){ if(it.type==='photo'){ it.animation=recommended(idx,it.type); it.duration=Math.max(3,it.duration||8); } });
        setStatus('Recomendaciones aplicadas a imágenes. Guarda para aplicar.');
        renderAll();
    });
    document.getElementById('editorSaveBtn').addEventListener('click', function(){
        var ordered = [];
        activeItems().forEach(function(it){ ordered.push({id:it.id, order:ordered.length, duration_seconds:it.duration, animation:it.animation, animation_duration_ms:it.animation_duration_ms||800, active:!!it.active, display_mode:it.display_mode||'contain', bg_color:it.bg_color||'#000000'}); });
        allItems.filter(function(x){return !x.active;}).forEach(function(it){ ordered.push({id:it.id, order:ordered.length, duration_seconds:it.duration, animation:it.animation, animation_duration_ms:it.animation_duration_ms||800, active:false, display_mode:it.display_mode||'contain', bg_color:it.bg_color||'#000000'}); });
        setStatus('Guardando...');
        fetch(saveUrl, { method:'POST', headers:{'Content-Type':'application/json','X-CSRFToken':csrfToken,'X-Requested-With':'XMLHttpRequest'}, body: JSON.stringify({items: ordered}) })
            .then(function(r){ return r.json().then(function(d){ return {ok:r.ok,data:d}; }); })
            .then(function(res){ if(!res.ok || !res.data.ok) throw new Error((res.data&&res.data.error)||'Error al guardar'); setStatus('Cambios guardados. Actualizando...'); setTimeout(function(){ window.location.reload(); }, 700); })
            .catch(function(err){ setStatus(err.message || 'Error al guardar.', true); });
    });

    var previewSeek = document.getElementById('previewSeek');
    if (previewSeek) previewSeek.addEventListener('input', function(){
        var base = playing && playSeq.length ? playSeq : activeItems();
        var total = seqTotal(base);
        if (!total) return;
        var target = (parseInt(previewSeek.value||'0',10)/1000) * total;
        if (playing) playPreview(target);
        else { playOffset = target; updateSeekUI(); }
    });

    var galleryEl = document.getElementById('contentGallery');
    var quickBtn = document.getElementById('quickUploadBtn');
    var quickPlus = document.getElementById('quickUploadPlus');
    var quickInput = document.getElementById('quickUploadInput');
    var quickForm = document.getElementById('quickUploadForm');
    var quickUploadUrl = quickForm ? quickForm.action : '';
    var quickBtnLabel = quickBtn ? quickBtn.textContent : '';

    function setUploadBusy(busy) {
        if (quickBtn) {
            quickBtn.disabled = !!busy;
            quickBtn.textContent = busy ? 'Subiendo...' : quickBtnLabel;
        }
        if (quickPlus) quickPlus.disabled = !!busy;
    }

    function uploadQuickFiles(files) {
        if (!files || !files.length || !quickUploadUrl) return;
        var formData = new FormData();
        for (var i = 0; i < files.length; i++) {
            formData.append('files', files[i]);
        }
        setUploadBusy(true);
        setStatus('Subiendo ' + files.length + ' archivo(s)...');
        fetch(quickUploadUrl, {
            method: 'POST',
            headers: {'X-CSRFToken': csrfToken, 'X-Requested-With': 'XMLHttpRequest'},
            body: formData
        })
            .then(function(r){ return r.json().then(function(d){ return {ok:r.ok,data:d}; }); })
            .then(function(res){
                var data = res.data || {};
                var created = data.created || [];
                var errors = data.errors || [];
                if (!res.ok || !data.ok || !created.length) {
                    var parts = errors.map(function(e){ return (e.name ? e.name + ': ' : '') + (e.error || 'Error'); });
                    throw new Error(parts.join(' ') || data.error || 'No se pudo subir el contenido.');
                }
                setUploadBusy(false);
                if (errors.length) {
                    var detail = errors.map(function(e){ return (e.name ? e.name + ': ' : '') + (e.error || 'Error'); }).join(' ');
                    setStatus(created.length + ' archivo(s) subido(s). ' + detail, true);
                    setTimeout(function(){ window.location.reload(); }, 3500);
                } else {
                    setStatus(created.length + ' archivo(s) subido(s). Actualizando...');
                    setTimeout(function(){ window.location.reload(); }, 600);
                }
            })
            .catch(function(err){
                setUploadBusy(false);
                setStatus(err.message || 'Error al subir el contenido.', true);
            });
    }

    function triggerQuickUpload(){ if (quickInput) quickInput.click(); }
    if (quickBtn) quickBtn.addEventListener('click', triggerQuickUpload);
    if (quickPlus) quickPlus.addEventListener('click', triggerQuickUpload);
    if (quickInput) quickInput.addEventListener('change', function(){
        uploadQuickFiles(quickInput.files);
        quickInput.value = '';
    });

    // Arrastrar archivos del sistema directamente sobre la galería.
    function dropHasFiles(e) {
        var types = e.dataTransfer && e.dataTransfer.types;
        return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
    }
    if (galleryEl) {
        galleryEl.addEventListener('dragenter', function(e){
            if (!dropHasFiles(e)) return;
            e.preventDefault();
            galleryEl.classList.add('upload-drag');
        });
        galleryEl.addEventListener('dragover', function(e){
            if (!dropHasFiles(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            galleryEl.classList.add('upload-drag');
        });
        galleryEl.addEventListener('dragleave', function(e){
            if (e.relatedTarget && galleryEl.contains(e.relatedTarget)) return;
            galleryEl.classList.remove('upload-drag');
        });
        galleryEl.addEventListener('drop', function(e){
            if (!dropHasFiles(e)) return;
            e.preventDefault();
            e.stopPropagation();
            galleryEl.classList.remove('upload-drag');
            uploadQuickFiles(e.dataTransfer.files);
        });
    }

    var bulkBar = document.getElementById('bulkActionsBar');
    var bulkCount = document.getElementById('bulkCount');
    var bulkSelectAll = document.getElementById('bulkSelectAll');
    function updateBulkUI() {
        var cbs = galleryEl ? galleryEl.querySelectorAll('.gallery-select-cb') : [];
        var checked = 0;
        cbs.forEach(function(cb){ if (cb.checked) checked++; var p = cb.closest('.gallery-pick'); if (p) p.classList.toggle('bulk-selected', cb.checked); });
        if (bulkCount) bulkCount.textContent = checked + ' seleccionados';
        if (bulkSelectAll) {
            bulkSelectAll.checked = cbs.length > 0 && checked === cbs.length;
            bulkSelectAll.indeterminate = checked > 0 && checked < cbs.length;
        }
    }
    function setSelectMode(on) {
        selectMode = !!on;
        if (galleryEl) galleryEl.classList.toggle('select-mode', selectMode);
        if (bulkBar) { bulkBar.classList.toggle('is-hidden', !selectMode); bulkBar.style.display = selectMode ? 'flex' : 'none'; }
        var btn = document.getElementById('toggleSelectModeBtn');
        if (btn) btn.textContent = selectMode ? 'Seleccionando...' : 'Seleccionar';
        if (!selectMode) {
            document.querySelectorAll('.gallery-select-cb').forEach(function(cb){ cb.checked = false; });
        }
        updateBulkUI();
    }
    document.querySelectorAll('.gallery-select-cb').forEach(function(cb){ cb.addEventListener('change', updateBulkUI); });
    var toggleSel = document.getElementById('toggleSelectModeBtn');
    if (toggleSel) toggleSel.addEventListener('click', function(){ setSelectMode(!selectMode); });
    var bulkCancel = document.getElementById('bulkCancelBtn');
    if (bulkCancel) bulkCancel.addEventListener('click', function(){ setSelectMode(false); });
    if (bulkSelectAll) bulkSelectAll.addEventListener('change', function(){
        var checked = !!bulkSelectAll.checked;
        document.querySelectorAll('.gallery-select-cb').forEach(function(cb){ cb.checked = checked; });
        updateBulkUI();
    });
    var bulkDelete = document.getElementById('bulkDeleteBtn');
    if (bulkDelete) bulkDelete.addEventListener('click', function(){
        var selected = Array.prototype.slice.call(document.querySelectorAll('.gallery-select-cb:checked')).map(function(cb){ return cb.closest('.gallery-pick'); }).filter(Boolean);
        if (!selected.length) return;
        var msg2 = '¿Eliminar ' + selected.length + ' contenido(s) seleccionados? Si no están en otras pantallas, se eliminarán.';
        var runBulk = function(){
            bulkDelete.disabled = true;
            var screenPk = String((window.SD_CONFIG&&window.SD_CONFIG.screenId)||'');
            var chain = Promise.resolve();
            selected.forEach(function(el){
                chain = chain.then(function(){
                    var url = el.dataset.deleteUrl;
                    return fetch(url, {
                        method: 'POST',
                        headers: {'X-CSRFToken': csrfToken, 'X-Requested-With': 'XMLHttpRequest'},
                        body: new URLSearchParams({screen_pk: screenPk})
                    }).catch(function(){});
                });
            });
            chain.then(function(){ window.location.reload(); });
        };
        if (window.tvConfirm) { tvConfirm(msg2, {danger:true, okText:'Eliminar'}).then(function(ok){ if(ok) runBulk(); }); }
        else if (confirm(msg2)) { runBulk(); }
    });

    // Lazy-load gallery videos to save bandwidth
    var galVideoObs = window.IntersectionObserver ? new IntersectionObserver(function(entries){
        entries.forEach(function(en){
            if (!en.isIntersecting) return;
            var v = en.target;
            var ds = v.getAttribute('data-src');
            if (ds && !v.getAttribute('src')) { v.setAttribute('src', ds); v.load(); }
            galVideoObs.unobserve(v);
        });
    }, {rootMargin:'120px'}) : null;
    function hydrateGalleryVideos(){
        if (!galVideoObs) {
            document.querySelectorAll('#contentGallery video[data-src]').forEach(function(v){ if(!v.src){ v.src=v.dataset.src; v.load(); } });
            return;
        }
        document.querySelectorAll('#contentGallery video[data-src]').forEach(function(v){ if(!v.src) galVideoObs.observe(v); });
    }
    var _origRenderAll = renderAll;
    // wrap renderAll by monkeypatching via redef not easy; instead hook after renders by MutationObserver-like simple call
    var _renderAllWrapped = false;
    // patch: call hydrate after each renderAll by overriding
    var __renderAll = renderAll;
    renderAll = function(){ __renderAll(); hydrateGalleryVideos(); };

    // Copiar enlace TV
    var copyBtn = document.getElementById('copyTvUrlBtn');
    var copyFeedback = document.getElementById('copyFeedback');
    if (copyBtn) {
        copyBtn.addEventListener('click', function () {
            var url = window.location.origin + (copyBtn.dataset.tvUrl || '');
            function showCopied() {
                if (!copyFeedback) return;
                copyFeedback.classList.remove('is-hidden');
                setTimeout(function () { copyFeedback.classList.add('is-hidden'); }, 1800);
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(url).then(showCopied).catch(function () {
                    if (window.tvPrompt) { window.tvPrompt('Copia este enlace:', url, {title:'Enlace de TV', okText:'Cerrar', cancelText:''}); }
                    else { window.prompt('Copia este enlace:', url); }
                });
            } else {
                window.prompt('Copia este enlace:', url);
            }
        });
    }

    // Modal de vista previa de media
    function openMediaPreview(type, title, url) {
        var modal = document.getElementById('mediaModal');
        var titleBox = document.getElementById('mediaModalTitle');
        var content = document.getElementById('mediaModalContent');
        if (!modal || !content) return;
        if (titleBox) titleBox.textContent = title || 'Vista previa';
        content.innerHTML = '';
        if (type === 'video') {
            var video = document.createElement('video');
            video.src = url;
            video.controls = true;
            video.autoplay = true;
            video.muted = true;
            video.setAttribute('playsinline', '');
            content.appendChild(video);
            video.play().catch(function () {});
        } else {
            var img = document.createElement('img');
            img.src = url;
            img.alt = title || '';
            content.appendChild(img);
        }
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
    }
    function closeMediaPreview() {
        var modal = document.getElementById('mediaModal');
        var content = document.getElementById('mediaModalContent');
        if (content) content.innerHTML = '';
        if (!modal) return;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }
    window.openMediaPreview = openMediaPreview;
    window.closeMediaPreview = closeMediaPreview;
    var mediaCloseBtn = document.getElementById('mediaModalCloseBtn');
    if (mediaCloseBtn) mediaCloseBtn.addEventListener('click', closeMediaPreview);
    var mediaModal = document.getElementById('mediaModal');
    if (mediaModal) mediaModal.addEventListener('click', function (event) { if (event.target.id === 'mediaModal') closeMediaPreview(); });
    document.addEventListener('keydown', function (event) { if (event.key === 'Escape') closeMediaPreview(); });

    renderAll();
})();
