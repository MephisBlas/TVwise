(function () {
    var form = document.getElementById('mediaForm');
    var multiUpload = !!(form && form.dataset.multiUpload === '1');
    var imagesOnly = !!(form && form.dataset.imagesOnly === '1');
    var fileInput = form ? form.querySelector('input[type="file"]') : document.querySelector('input[type="file"]');
    var previewBox = document.getElementById("uploadPreviewBox");
    var previewContent = document.getElementById("uploadPreviewContent");
    var fileTypeInput = document.querySelector('input[name="file_type"]');
    var fileTypeSelect = document.querySelector('select[name="file_type"]');
    var durationField = document.querySelector('[data-field="duration_seconds"]');
    var durationInput = document.querySelector('input[name="duration_seconds"]');
    var durationHelp = document.querySelector('[data-help-for="duration_seconds"]');
    var animationField = document.querySelector('[data-field="animation"]');
    var animationHelp = document.querySelector('[data-help-for="animation"]');
    var selectedFileUrl = null;
    var selectedFileType = null;

    if (multiUpload && fileInput) {
        fileInput.multiple = true;
        fileInput.name = "files";
    }
    if (imagesOnly && fileInput) {
        fileInput.accept = "image/jpeg,image/png,image/webp,image/gif";
    }

    function setFileType(type) {
        selectedFileType = type;
        if (fileTypeInput) fileTypeInput.value = type;
        if (fileTypeSelect) fileTypeSelect.value = type;
        updateMediaFields(type);
    }

    function updateMediaFields(type) {
        if (!durationField) return;
        var isVideo = type === "video";
        var isPhoto = type === "photo";

        if (isVideo) {
            durationField.style.display = "none";
            if (durationInput && !durationInput.value) durationInput.value = "10";
            if (animationField) animationField.style.display = "";
            if (animationHelp) animationHelp.textContent = "Animación de entrada para este video.";
        } else if (isPhoto) {
            durationField.style.display = "";
            if (durationInput && (!durationInput.value || durationInput.value === "10")) durationInput.value = "8";
            if (durationHelp) durationHelp.textContent = "Recomendado para imágenes: 8 segundos. Puedes ajustarlo según el contenido.";
            if (animationField) animationField.style.display = "";
            if (animationHelp) animationHelp.textContent = "Elige una animación profesional para la entrada de la imagen.";
        } else {
            durationField.style.display = "";
            if (animationField) animationField.style.display = "";
        }
    }

    if (fileInput) {
        fileInput.addEventListener("change", function () {
            var files = Array.prototype.slice.call(this.files || []);
            if (selectedFileUrl) { try { URL.revokeObjectURL(selectedFileUrl); } catch (e) {} }
            if (previewContent) previewContent.innerHTML = "";
            selectedFileUrl = null;

            if (!files.length) {
                if (previewBox) previewBox.classList.remove("active");
                updateMediaFields((fileTypeInput && fileTypeInput.value) || (fileTypeSelect && fileTypeSelect.value) || "");
                return;
            }

            if (multiUpload) {
                var photos = files.filter(function (f) { return f.type.indexOf("image/") === 0; }).length;
                var videos = files.filter(function (f) { return f.type.indexOf("video/") === 0; }).length;
                if (videos > 0 && photos === 0) setFileType("video");
                else setFileType("photo");

                var summary = document.createElement("p");
                summary.className = "upload-summary";
                summary.innerHTML = "<strong>" + files.length + "</strong> archivo(s) seleccionado(s)" +
                    (photos ? " · " + photos + " foto(s)" : "") +
                    (videos ? " · " + videos + " video(s)" : "");
                previewContent.appendChild(summary);

                var list = document.createElement("div");
                list.className = "upload-preview-grid";
                files.slice(0, 12).forEach(function (file) {
                    var url = URL.createObjectURL(file);
                    var item = document.createElement("div");
                    item.className = "upload-preview-item";
                    if (file.type.indexOf("video/") === 0) {
                        var v = document.createElement("video");
                        v.src = url; v.muted = true; v.playsInline = true;
                        v.className = "upload-preview-thumb";
                        item.appendChild(v);
                    } else if (file.type.indexOf("image/") === 0) {
                        var im = document.createElement("img");
                        im.src = url; im.alt = file.name;
                        im.className = "upload-preview-thumb";
                        item.appendChild(im);
                    }
                    var cap = document.createElement("div");
                    cap.textContent = file.name;
                    cap.className = "upload-preview-name";
                    item.appendChild(cap);
                    list.appendChild(item);
                });
                if (files.length > 12) {
                    var more = document.createElement("p");
                    more.className = "muted upload-more";
                    more.textContent = "… y " + (files.length - 12) + " más.";
                    previewContent.appendChild(list);
                    previewContent.appendChild(more);
                } else {
                    previewContent.appendChild(list);
                }
                if (previewBox) previewBox.classList.add("active");
                var submitBtn = document.querySelector('.form-actions .btn[type="submit"]');
                if (submitBtn) { submitBtn.textContent = 'Subiendo...'; submitBtn.disabled = true; }
                if (fileInput.form) fileInput.form.submit();
                return;
            }

            var file = files[0];
            var url = URL.createObjectURL(file);
            selectedFileUrl = url;

            if (file.type.indexOf("video/") === 0) {
                setFileType("video");
                var video = document.createElement("video");
                video.src = url;
                video.controls = true;
                video.muted = true;
                video.playsInline = true;
                if (previewContent) previewContent.appendChild(video);
                if (previewBox) previewBox.classList.add("active");
            } else if (file.type.indexOf("image/") === 0) {
                setFileType("photo");
                var img = document.createElement("img");
                img.src = url;
                img.alt = "Vista previa";
                if (previewContent) previewContent.appendChild(img);
                if (previewBox) previewBox.classList.add("active");
            } else {
                if (previewContent) previewContent.innerHTML = '<p class="muted upload-fallback">Archivo seleccionado. No se puede previsualizar este formato.</p>';
                if (previewBox) previewBox.classList.add("active");
            }
        });
    }

    var initialType = (fileTypeInput && fileTypeInput.value) || (fileTypeSelect && fileTypeSelect.value) || "";
    if (initialType) updateMediaFields(initialType);

    function openUploadPreview() {
        if (!selectedFileUrl) return;
        var modal = document.getElementById("uploadModal");
        var content = document.getElementById("uploadModalContent");
        content.innerHTML = "";
        if (selectedFileType === "video") {
            var video = document.createElement("video");
            video.src = selectedFileUrl; video.controls = true; video.autoplay = true; video.muted = true;
            content.appendChild(video);
        } else {
            var img = document.createElement("img");
            img.src = selectedFileUrl; img.alt = "Vista previa";
            content.appendChild(img);
        }
        modal.classList.add("active");
        modal.setAttribute("aria-hidden", "false");
    }

    function closeUploadPreview() {
        var modal = document.getElementById("uploadModal");
        if (!modal) return;
        var content = document.getElementById("uploadModalContent");
        if (content) content.innerHTML = "";
        modal.classList.remove("active");
        modal.setAttribute("aria-hidden", "true");
    }

    var openPreviewBtn = document.getElementById('openUploadPreviewBtn');
    if (openPreviewBtn) openPreviewBtn.addEventListener('click', openUploadPreview);
    var closePreviewBtn = document.getElementById('uploadModalClose');
    if (closePreviewBtn) closePreviewBtn.addEventListener('click', closeUploadPreview);

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") closeUploadPreview();
    });
    var uploadModal = document.getElementById("uploadModal");
    if (uploadModal) {
        uploadModal.addEventListener("click", function (event) {
            if (event.target.id === "uploadModal") closeUploadPreview();
        });
    }
})();
