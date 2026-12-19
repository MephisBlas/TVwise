(function(){
    var csrf = (document.querySelector('input[name=csrfmiddlewaretoken]')||{}).value || '';
    var dragId = null;
    function bindDrags(root) {
        (root || document).querySelectorAll('.screen-mini-tile[draggable="true"]').forEach(function(tile){
            tile.addEventListener('dragstart', function(e){
                dragId = tile.dataset.screenId;
                tile.classList.add('dragging-screen');
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', dragId); } catch(err){}
            });
            tile.addEventListener('dragend', function(){ tile.classList.remove('dragging-screen'); dragId = null; });
        });
    }
    function bindDrops() {
        document.querySelectorAll('[data-drop-category]').forEach(function(zone){
            zone.addEventListener('dragover', function(e){ e.preventDefault(); zone.classList.add('drop-active'); });
            zone.addEventListener('dragleave', function(e){ if (!zone.contains(e.relatedTarget)) zone.classList.remove('drop-active'); });
            zone.addEventListener('drop', function(e){
                e.preventDefault(); zone.classList.remove('drop-active');
                var id = dragId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
                if (!id) return;
                var url = zone.dataset.moveUrlTemplate.replace('/0/mover/', '/' + id + '/mover/');
                var cat = zone.dataset.dropCategory;
                fetch(url, {
                    method: 'POST',
                    headers: {'Content-Type':'application/json','X-CSRFToken':csrf,'X-Requested-With':'XMLHttpRequest'},
                    body: JSON.stringify({category_id: cat === 'none' ? null : cat})
                }).then(function(r){ return r.json(); }).then(function(){ window.location.reload(); }).catch(function(){ window.location.reload(); });
            });
        });
    }
    function bindMoveButtons() {
        document.querySelectorAll('.move-screen-btn').forEach(function(btn){
            btn.addEventListener('click', function(){
                var id = btn.dataset.screenId;
                var select = document.querySelector('.move-screen-select[data-screen-id="' + id + '"]');
                if (!select || !select.value) {
                    if (window.tvAlert) { window.tvAlert('Selecciona una ubicación para mover esta pantalla.', {title: 'Mover pantalla'}); }
                    else { alert('Selecciona una ubicación.'); }
                    return;
                }
                var url = btn.dataset.moveUrl;
                var cat = select.value;
                btn.disabled = true;
                fetch(url, {
                    method: 'POST',
                    headers: {'Content-Type':'application/json','X-CSRFToken':csrf,'X-Requested-With':'XMLHttpRequest'},
                    body: JSON.stringify({category_id: cat === 'none' ? null : cat})
                }).then(function(){ window.location.reload(); }).catch(function(){ window.location.reload(); });
            });
        });
    }
    bindDrags(); bindDrops(); bindMoveButtons();

    // Modal: Orden del bucle (por categoría)
    var loopModal = document.getElementById('loopOrderModal');
    var loopForm = document.getElementById('loopOrderForm');
    var loopTitle = document.getElementById('loopOrderTitle');
    var loopStart = document.getElementById('loopStartOrder');
    var loopEnd = document.getElementById('loopEndOrder');
    function hasFlag(v) { return String(v || '').indexOf('1') !== -1; }
    function ensureOptionStore(select) {
        if (!select || select._allOptions) return;
        select._allOptions = Array.prototype.slice.call(select.options).map(function (o) {
            return { value: o.value, label: o.textContent };
        });
    }
    function filterOrderSelect(select, hasComp, hasWall, isStart) {
        if (!select) return;
        ensureOptionStore(select);
        var current = select.value;
        var allowed = [];
        select._allOptions.forEach(function (opt) {
            var v = opt.value || '';
            var needsComp = v.indexOf('composition') !== -1;
            var needsWall = v.indexOf(isStart ? 'wall_start' : 'wall_end') !== -1;
            var ok = (!needsComp || hasComp) && (!needsWall || hasWall);
            if (ok) allowed.push(opt);
        });
        select.innerHTML = '';
        if (!allowed.length) {
            var empty = document.createElement('option');
            empty.value = '';
            empty.textContent = 'Sin bloques disponibles';
            select.appendChild(empty);
            select.disabled = true;
            return;
        }
        allowed.forEach(function (opt) {
            var o = document.createElement('option');
            o.value = opt.value;
            o.textContent = opt.label;
            select.appendChild(o);
        });
        select.disabled = false;
        var still = allowed.some(function (o) { return o.value === current; });
        if (still) {
            select.value = current;
        } else {
            var preferred = isStart
                ? (hasComp && hasWall ? 'composition,wall_start' : (hasWall ? 'wall_start' : 'composition'))
                : (hasComp && hasWall ? 'wall_end,composition' : (hasWall ? 'wall_end' : 'composition'));
            var hasPreferred = allowed.some(function (o) { return o.value === preferred; });
            select.value = hasPreferred ? preferred : allowed[0].value;
        }
    }
    function setHint(id, hasComp, hasWall, isStart) {
        var el = document.getElementById(id);
        if (!el) return;
        if (!hasComp && !hasWall) {
            el.textContent = isStart ? 'Crea una composición o un recorrido de inicio para activarlo.' : 'Crea una composición o un recorrido de final para activarlo.';
            el.className = 'loop-order-hint warn';
        } else if (!hasComp && hasWall) {
            el.textContent = isStart ? 'Solo hay recorridos de inicio (aún no hay composiciones).' : 'Solo hay recorridos de final (aún no hay composiciones).';
            el.className = 'loop-order-hint';
        } else if (hasComp && !hasWall) {
            el.textContent = isStart ? 'Solo hay composición (aún no hay recorridos de inicio).' : 'Solo hay composición (aún no hay recorridos de final).';
            el.className = 'loop-order-hint';
        } else {
            el.textContent = 'Composición y recorridos disponibles.';
            el.className = 'loop-order-hint';
        }
    }
    function openLoopModal(btn) {
        if (!loopModal || !loopForm) return;
        var hasComp = hasFlag(btn.dataset.hasComposition);
        var hasStart = hasFlag(btn.dataset.hasStart);
        var hasEnd = hasFlag(btn.dataset.hasEnd);
        loopForm.action = btn.dataset.action || '';
        if (loopTitle) loopTitle.textContent = 'Orden del bucle · ' + (btn.dataset.categoryName || '');
        if (loopStart) { loopStart.value = btn.dataset.startOrder || 'composition,wall_start'; filterOrderSelect(loopStart, hasComp, hasStart, true); }
        if (loopEnd) { loopEnd.value = btn.dataset.endOrder || 'wall_end,composition'; filterOrderSelect(loopEnd, hasComp, hasEnd, false); }
        setHint('loopStartHint', hasComp, hasStart, true);
        setHint('loopEndHint', hasComp, hasEnd, false);
        loopModal.classList.add('active');
        loopModal.setAttribute('aria-hidden', 'false');
    }
    function closeLoopModal() {
        if (!loopModal) return;
        loopModal.classList.remove('active');
        loopModal.setAttribute('aria-hidden', 'true');
    }
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('.loop-order-btn');
        if (btn) { e.preventDefault(); openLoopModal(btn); return; }
        if (e.target && (e.target.id === 'loopOrderClose' || e.target.id === 'loopOrderCancel')) { e.preventDefault(); closeLoopModal(); return; }
        if (loopModal && e.target === loopModal) closeLoopModal();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && loopModal && loopModal.classList.contains('active')) closeLoopModal();
    });
})();
