from io import BytesIO
import os
import uuid

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.db import models
from django.utils.text import slugify

try:
    from PIL import Image, ImageOps
except Exception:  # Pillow debería estar instalado; si no, seguimos sin optimizar.
    Image = None
    ImageOps = None


def media_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower()

    if instance.file_type == "video":
        folder = "videos"
    else:
        folder = "fotos"

    # Evitar la palabra "publicidad" en la URL: los bloqueadores de anuncios
    # la detectan y provocan ERR_BLOCKED_BY_CLIENT en las TVs.
    return f"tvwise/{folder}/{uuid.uuid4().hex}.{extension}"


class ScreenCategory(models.Model):
    name = models.CharField("Nombre de categoría", max_length=120)
    code = models.SlugField("Código", max_length=120, unique=True, blank=True)
    description = models.TextField("Descripción", blank=True)
    active = models.BooleanField("Activa", default=True)
    created_at = models.DateTimeField("Creada", auto_now_add=True)

    class Meta:
        verbose_name = "Categoría de pantallas"
        verbose_name_plural = "Categorías de pantallas"
        ordering = ["name"]

    def save(self, *args, **kwargs):
        if not self.code:
            base_code = slugify(self.name) or "categoria"
            code = base_code
            counter = 1

            while ScreenCategory.objects.filter(code=code).exclude(pk=self.pk).exists():
                code = f"{base_code}-{counter}"
                counter += 1

            self.code = code

        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Screen(models.Model):
    name = models.CharField("Nombre de pantalla", max_length=120)
    code = models.SlugField("Código único", max_length=120, unique=True, blank=True)

    category = models.ForeignKey(
        ScreenCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="screens",
        verbose_name="Categoría"
    )

    position = models.PositiveIntegerField(
        "Posición",
        default=1,
        help_text="Orden dentro de la categoría. Sirve para futuras sincronizaciones."
    )

    location_detail = models.CharField(
        "Detalle de ubicación",
        max_length=180,
        blank=True,
        help_text="Ej: sobre caja, barra izquierda, sala principal"
    )

    active = models.BooleanField("Activa", default=True)
    created_at = models.DateTimeField("Creada", auto_now_add=True)

    class Meta:
        verbose_name = "Pantalla"
        verbose_name_plural = "Pantallas"
        ordering = ["category__name", "position", "name"]

    def save(self, *args, **kwargs):
        if not self.code:
            base_code = slugify(self.name) or "pantalla"
            code = base_code
            counter = 1

            while Screen.objects.filter(code=code).exclude(pk=self.pk).exists():
                code = f"{base_code}-{counter}"
                counter += 1

            self.code = code

        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class MediaItem(models.Model):
    PHOTO = "photo"
    VIDEO = "video"

    FILE_TYPE_CHOICES = [
        (PHOTO, "Foto"),
        (VIDEO, "Video"),
    ]

    ANIMATION_NONE = "none"
    ANIMATION_FADE = "fade"
    ANIMATION_ZOOM = "zoom"
    ANIMATION_SLIDE_RIGHT = "slide_right"
    ANIMATION_SLIDE_LEFT = "slide_left"
    ANIMATION_SLIDE_UP = "slide_up"

    ANIMATION_CHOICES = [
        (ANIMATION_NONE, "Sin animación"),
        (ANIMATION_FADE, "Fundido"),
        (ANIMATION_ZOOM, "Zoom suave"),
        (ANIMATION_SLIDE_RIGHT, "Deslizar desde derecha"),
        (ANIMATION_SLIDE_LEFT, "Deslizar desde izquierda"),
        (ANIMATION_SLIDE_UP, "Subir desde abajo"),
    ]

    title = models.CharField("Título", max_length=150)

    file_type = models.CharField(
        "Tipo de archivo",
        max_length=20,
        choices=FILE_TYPE_CHOICES,
        default=PHOTO
    )

    file = models.FileField(
        "Archivo",
        upload_to=media_upload_path
    )

    animation = models.CharField(
        "Animación",
        max_length=30,
        choices=ANIMATION_CHOICES,
        default=ANIMATION_FADE,
        help_text="Animación usada cuando esta publicidad aparece en pantalla."
    )

    screens = models.ManyToManyField(
        Screen,
        related_name="media_items",
        verbose_name="Pantallas"
    )

    active = models.BooleanField("Activo", default=True)

    duration_seconds = models.PositiveIntegerField(
        "Duración en segundos",
        default=10,
        help_text="Para fotos define cuánto tiempo se muestran. Para videos se usa como respaldo si el navegador no reporta duración."
    )

    order = models.PositiveIntegerField("Orden", default=0)
    created_at = models.DateTimeField("Creado", auto_now_add=True)
    updated_at = models.DateTimeField("Actualizado", auto_now=True)

    IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
    VIDEO_EXTENSIONS = {".mp4", ".webm"}
    MAX_IMAGE_SIZE = 10 * 1024 * 1024
    MAX_VIDEO_SIZE = 250 * 1024 * 1024
    MAX_IMAGE_DIMENSION = 1920

    class Meta:
        verbose_name = "Publicidad"
        verbose_name_plural = "Publicidades"
        ordering = ["order", "-created_at"]

    def __str__(self):
        return self.title

    @property
    def is_photo(self):
        return self.file_type == self.PHOTO

    @property
    def is_video(self):
        return self.file_type == self.VIDEO

    def clean(self):
        super().clean()

        if not self.file:
            return

        file_obj = self.file
        name = getattr(file_obj, "name", "") or ""
        ext = os.path.splitext(name)[1].lower()
        content_type = (getattr(file_obj, "content_type", "") or "").lower()
        size = getattr(file_obj, "size", None)
        # Al editar sin reemplazar archivo, file puede ser un FieldFile sin .size confiable.
        if size is None:
            try:
                size = file_obj.size
            except Exception:
                size = None

        is_image = ext in self.IMAGE_EXTENSIONS or content_type.startswith("image/")
        is_video = ext in self.VIDEO_EXTENSIONS or content_type.startswith("video/")

        if not is_image and not is_video:
            raise ValidationError({
                "file": "Formato no compatible. Usa JPG/PNG/WEBP/GIF o MP4/WEBM (recomendado MP4 H.264 1080p)."
            })

        if is_image:
            self.file_type = self.PHOTO
            if size and size > self.MAX_IMAGE_SIZE:
                raise ValidationError({
                    "file": "La imagen supera el tamaño máximo permitido (10 MB)."
                })
        elif is_video:
            self.file_type = self.VIDEO
            if ext not in self.VIDEO_EXTENSIONS:
                raise ValidationError({
                    "file": "Para video, usa MP4 (H.264) o WEBM. Recomendado: MP4 H.264 1080p."
                })
            if size and size > self.MAX_VIDEO_SIZE:
                raise ValidationError({
                    "file": "El video supera el tamaño máximo permitido (250 MB)."
                })

    def _optimize_image(self):
        if not self.file or self.file_type != self.PHOTO or not Image:
            return

        file_obj = self.file
        name = getattr(file_obj, "name", "") or ""
        ext = os.path.splitext(name)[1].lower()
        if ext == ".gif":
            return

        # No re-optimizar archivos ya guardados si no hay archivo nuevo subido.
        if not hasattr(file_obj, "file") and not getattr(file_obj, "_committed", True) is False:
            # FieldFile normal ya comiteado: solo optimizar si viene de upload.
            pass

        newly_uploaded = hasattr(file_obj, "file") and not getattr(file_obj, "_committed", True)
        if not newly_uploaded:
            return

        try:
            file_obj.seek(0)
            image = Image.open(file_obj)
            image.load()
        except Exception:
            return

        try:
            image = ImageOps.exif_transpose(image)
        except Exception:
            pass

        max_dim = self.MAX_IMAGE_DIMENSION
        resized = image.width > max_dim or image.height > max_dim
        if resized:
            image.thumbnail((max_dim, max_dim), Image.LANCZOS)

        fmt = (image.format or "").upper()
        target_ext = ext
        save_kwargs = {"optimize": True}

        if fmt == "PNG" or ext == ".png":
            if image.mode not in ("RGB", "RGBA", "L", "LA", "P"):
                image = image.convert("RGBA")
            target_ext = ".png"
            save_kwargs["format"] = "PNG"
        elif fmt == "WEBP" or ext == ".webp":
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            target_ext = ".webp"
            save_kwargs.update({"format": "WEBP", "quality": 82, "method": 6})
        else:
            if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
                background = Image.new("RGB", image.size, (255, 255, 255))
                alpha = image.convert("RGBA").split()[-1]
                background.paste(image.convert("RGBA"), mask=alpha)
                image = background
            elif image.mode != "RGB":
                image = image.convert("RGB")
            target_ext = ".jpg"
            save_kwargs.update({"format": "JPEG", "quality": 82, "progressive": True})

        if not resized and ext == target_ext:
            try:
                self.file.seek(0)
            except Exception:
                pass
            return

        buffer = BytesIO()
        try:
            image.save(buffer, **save_kwargs)
        except Exception:
            try:
                self.file.seek(0)
            except Exception:
                pass
            return

        new_name = os.path.splitext(os.path.basename(name))[0] + target_ext
        self.file.save(new_name, ContentFile(buffer.getvalue()), save=False)

    def save(self, *args, **kwargs):
        self.full_clean(exclude=None)
        self._optimize_image()
        super().save(*args, **kwargs)