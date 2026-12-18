/* TVwise · Vista previa modal y miniaturas en vivo de las TVs */
(function () {
    'use strict';

    function byId(id) {
        return document.getElementById(id);
    }

    function openPreview(title, url) {
        var modal = byId('previewModal');
        var frame = byId('previewFrame');
        var titleBox = byId('previewTitle');
        if (!modal || !frame || !titleBox) return;
        titleBox.textContent = title || 'Vista previa';
        frame.src = url || '';
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
    }

    function closePreview() {
        var modal = byId('previewModal');
        var frame = byId('previewFrame');
        if (!modal || !frame) return;
        frame.src = '';
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }

    window.openPreview = openPreview;
    window.closePreview = closePreview;

    // Botones de vista previa y cierre declarativos.
    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;

        var openBtn = target.closest('[data-preview-url]');
        if (openBtn) {
            event.preventDefault();
            openPreview(openBtn.dataset.previewTitle || 'Vista previa', openBtn.dataset.previewUrl || '');
            return;
        }

        var closeBtn = target.closest('[data-preview-close]');
        if (closeBtn) {
            event.preventDefault();
            closePreview();
            return;
        }

        var modal = byId('previewModal');
        if (modal && event.target === modal) closePreview();
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closePreview();
    });

    async function startMiniTvPreview(box) {
        var playlistUrl = box.dataset.playlistUrl;
        if (!playlistUrl) return;
        var timer = null;
        var refreshTimer = null;

        async function loadAndPlay() {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            try {
                var response = await fetch(
                    playlistUrl + (playlistUrl.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now(),
                    { cache: 'no-store' }
                );
                var data = await response.json();
                var items = data.items || [];
                if (!items.length) {
                    box.innerHTML = '<span class="preview-empty">Sin contenido</span>';
                    return;
                }
                var index = 0;
                function showNext() {
                    if (!items.length) return;
                    var item = items[index % items.length];
                    box.innerHTML = '';
                    if (item.type === 'video') {
                        var video = document.createElement('video');
                        video.src = item.url;
                        video.muted = true;
                        video.preload = 'metadata';
                        video.playsInline = true;
                        video.setAttribute('muted', '');
                        video.setAttribute('playsinline', '');
                        video.setAttribute('preload', 'metadata');
                        box.appendChild(video);
                        timer = setTimeout(function () {
                            index = (index + 1) % items.length;
                            showNext();
                        }, Math.max(item.duration_seconds || 8, 5) * 1000);
                    } else {
                        var img = document.createElement('img');
                        img.src = item.url;
                        img.alt = item.title || 'Publicidad';
                        img.loading = 'lazy';
                        img.decoding = 'async';
                        box.appendChild(img);
                        timer = setTimeout(function () {
                            index = (index + 1) % items.length;
                            showNext();
                        }, Math.max(item.duration_seconds || 5, 3) * 1000);
                    }
                }
                showNext();
            } catch (e) {
                box.innerHTML = '<span class="preview-empty">Sin conexión</span>';
            }
        }

        loadAndPlay();
        refreshTimer = setInterval(loadAndPlay, 60000);
        box._livePreviewTimer = timer;
        box._livePreviewRefresh = refreshTimer;
    }

    function initMiniPreviews() {
        var boxes = document.querySelectorAll('.live-tv-preview');
        if (!boxes.length) return;

        function start(box) {
            if (box.dataset.previewStarted) return;
            box.dataset.previewStarted = '1';
            startMiniTvPreview(box);
        }

        if (!('IntersectionObserver' in window)) {
            boxes.forEach(start);
            return;
        }

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    start(entry.target);
                    observer.unobserve(entry.target);
                }
            });
        }, { rootMargin: '120px' });

        boxes.forEach(function (box) { observer.observe(box); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMiniPreviews);
    } else {
        initMiniPreviews();
    }
})();
