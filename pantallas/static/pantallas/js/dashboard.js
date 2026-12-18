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
})();
