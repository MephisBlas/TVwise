import os
import io
import uuid
from django.db import models
from django.conf import settings
from django.utils.text import slugify
from django.utils import timezone
from PIL import Image, ImageSequence


def media_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower() if "." in filename else "bin"
    return f"tvwise/media/{uuid.uuid4().hex}.{extension}"


def wall_image_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower() if "." in filename else "bin"
    return f"tvwise/wall/{uuid.uuid4().hex}.{extension}"


def category_bg_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower() if "." in filename else "bin"
    return f"tvwise/category_bg/{uuid.uuid4().hex}.{extension}"


def composition_asset_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower() if "." in filename else "bin"
    return f"tvwise/compositions/{uuid.uuid4().hex}.{extension}"


def thumb_upload_path(instance, filename):
    extension = filename.split(".")[-1].lower() if "." in filename else "bin"
    return f"tvwise/thumbs/{uuid.uuid4().hex}.{extension}"


def apply_background_removal(image_file, tolerance=30):
    """
    Elimina el fondo de una imagen basandose en el color de la esquina superior izquierda.
    tolerance: 0-255, que tan diferente debe ser un pixel para no considerarse "fondo".
    Devuelve un archivo nombrado (WEBP para imagenes estaticas, GIF si era animado).
    """
    from django.core.files.base import ContentFile
    try:
        image_file.seek(0)
        raw = image_file.read()
        # Liberar handle de disco (Windows) pero mantener contenido legible para Django.
        try:
            if hasattr(image_file, "path"):
                image_file.close()
                image_file.file = io.BytesIO(raw)
                image_file.seek(0)
        except Exception:
            pass
        img = Image.open(io.BytesIO(raw))
        img.load()
        fmt = (img.format or "").upper()
        original_name = os.path.splitext(os.path.basename(getattr(image_file, "name", "image") or "image"))[0] or "image"
        is_animated_gif = bool(getattr(img, "is_animated", False)) and ((getattr(image_file, "name", "") or "").lower().endswith(".gif") or fmt == "GIF")

        def remove_bg_frame(frame, tol):
            frame = frame.convert("RGBA")
            pixels = frame.load()
            w, h = frame.size
            bg_color = pixels[0, 0][:3]
            def is_similar(c1, c2, t):
                return all(abs(a - b) <= t for a, b in zip(c1, c2))
            for y in range(h):
                for x in range(w):
                    r, g, b, a = pixels[x, y]
                    if is_similar((r, g, b), bg_color, tol):
                        pixels[x, y] = (0, 0, 0, 0)
            return frame

        if is_animated_gif:
            frames = []
            durations = []
            n = getattr(img, "n_frames", 1)
            for i in range(n):
                img.seek(i)
                frames.append(remove_bg_frame(img.copy(), tolerance))
                durations.append(img.info.get("duration", 100))
            output = io.BytesIO()
            frames[0].save(output, format="GIF", save_all=True, append_images=frames[1:], duration=durations, loop=img.info.get("loop", 0), disposal=2, transparency=0)
            output.seek(0)
            img.close()
            return ContentFile(output.read(), name=f"{original_name}.gif")

        frame = remove_bg_frame(img.copy(), tolerance)
        output = io.BytesIO()
        frame.save(output, format="WEBP")
        output.seek(0)
        img.close()
        return ContentFile(output.read(), name=f"{original_name}.webp")
    except Exception:
        try:
            image_file.seek(0)
        except Exception:
            pass
        return image_file


class ScreenCategory(models.Model):
    name = models.CharField("Nombre de categoría", max_length=120)
    code = models.SlugField("Código", max_length=120, unique=True, blank=True)
    description = models.TextField("Descripción", blank=True)
    active = models.BooleanField("Activa", default=True)
    created_at = models.DateTimeField("Creada", auto_now_add=True)

    # Sincronización y canvas
    sync_enabled = models.BooleanField("Sincronizar pantallas", default=False,
        help_text="Reproduce el mismo contenido al mismo tiempo en las pantallas de esta ubicación.")
    sync_layout = models.CharField("Modo de sincronización", max_length=20,
        choices=[("sequence", "Secuencia (pasa por pantallas)"), ("canvas", "Lienzo (canvas continuo)")],
        default="sequence")
    canvas_cols = models.PositiveIntegerField("Columnas canvas", default=4)
    canvas_rows = models.PositiveIntegerField("Filas canvas", default=1)

    # Fondo para pantallas de esta categoría
    bg_color = models.CharField("Color de fondo", max_length=20, default="#05080f")
    bg_image = models.ImageField("Imagen de fondo", blank=True, upload_to=category_bg_upload_path)
    # Bucle maestro por categoria: reloj unico para contenido + secundarios.
    loop_origin_at = models.DateTimeField("Origen del bucle", null=True, blank=True)
    loop_start_order = models.CharField("Orden inicio de vuelta", max_length=60, default="composition,wall_start", blank=True)
    loop_end_order = models.CharField("Orden fin de vuelta", max_length=60, default="wall_end,composition", blank=True)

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

    @property
    def bg_image_url(self):
        try:
            url = self.bg_image.url
        except Exception:
            return ""
        updated = getattr(self, "updated_at", None)
        if updated:
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}v={int(updated.timestamp())}"
        # fallback: mtime
        try:
            import os
            mtime = int(os.path.getmtime(self.bg_image.path))
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}v={mtime}"
        except Exception:
            return url

    DEFAULT_BG_COLOR = "#05080f"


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
    updated_at = models.DateTimeField("Actualizada", auto_now=True)

    access_token = models.CharField("Token de acceso", max_length=64, unique=True, blank=True)

    class Meta:
        verbose_name = "Pantalla"
        verbose_name_plural = "Pantallas"
        ordering = ["category", "position", "name"]

    def save(self, *args, **kwargs):
        if not self.code:
            base = slugify(self.name) or "screen"
            code = base
            n = 1
            while Screen.objects.filter(code=code).exclude(pk=self.pk).exists():
                code = f"{base}-{n}"
                n += 1
            self.code = code

        if not self.access_token:
            self.access_token = self._generate_access_token()

        super().save(*args, **kwargs)

    @classmethod
    def _generate_access_token(cls):
        import secrets
        while True:
            token = secrets.token_urlsafe(32)
            if not cls.objects.filter(access_token=token).exists():
                return token

    def __str__(self):
        return self.name

    def get_tv_url(self, request=None):
        base = request.build_absolute_uri("/")[:-1] if request else ""
        return f"{base}/tv/{self.code}/?t={self.access_token}"


class MediaItem(models.Model):
    FILE_PHOTO = "photo"
    FILE_VIDEO = "video"
    PHOTO = FILE_PHOTO
    VIDEO = FILE_VIDEO
    FILE_TYPE_CHOICES = [
        (FILE_PHOTO, "Foto"),
        (FILE_VIDEO, "Video"),
    ]

    DISPLAY_CONTAIN = "contain"
    DISPLAY_COVER = "cover"
    DISPLAY_MODE_CHOICES = [
        (DISPLAY_CONTAIN, "Ajustar (se ve completa)"),
        (DISPLAY_COVER, "Rellenar pantalla (recorta bordes)"),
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
        (ANIMATION_ZOOM, "Zoom"),
        (ANIMATION_SLIDE_RIGHT, "Deslizar →"),
        (ANIMATION_SLIDE_LEFT, "Deslizar ←"),
        (ANIMATION_SLIDE_UP, "Deslizar ↑"),
    ]

    title = models.CharField("Título", max_length=150)
    file = models.FileField("Archivo", upload_to="tvwise/media/")
    file_type = models.CharField("Tipo", max_length=10, choices=FILE_TYPE_CHOICES, default=FILE_PHOTO)
    screens = models.ManyToManyField(Screen, related_name="media_items", blank=True, verbose_name="Pantallas asignadas")
    active = models.BooleanField("Activo", default=True)
    duration_seconds = models.PositiveIntegerField("Duración (segundos)", default=10)
    order = models.PositiveIntegerField("Orden", default=0)

    MAX_IMAGE_SIZE = 10 * 1024 * 1024
    MAX_VIDEO_SIZE = 250 * 1024 * 1024

    animation = models.CharField("Animación", max_length=20, choices=ANIMATION_CHOICES, default=ANIMATION_NONE)
    animation_duration_ms = models.PositiveIntegerField("Duración animación (ms)", default=800)
    display_mode = models.CharField("Visualización", max_length=10, choices=DISPLAY_MODE_CHOICES, default=DISPLAY_CONTAIN)
    bg_color = models.CharField("Color de fondo", max_length=9, default="#000000", blank=True)
    thumbnail = models.ImageField("Miniatura", upload_to="tvwise/thumbs/", blank=True, null=True)
    created_at = models.DateTimeField("Creado", auto_now_add=True)
    updated_at = models.DateTimeField("Actualizado", auto_now=True)

    class Meta:
        verbose_name = "Publicidad"
        verbose_name_plural = "Publicidades"
        ordering = ["order", "-created_at"]

    def __str__(self):
        return self.title

    @property
    def file_url(self):
        try:
            return self.file.url
        except Exception:
            return ""

    @property
    def thumb_url(self):
        try:
            return self.thumbnail.url if self.thumbnail else self.file_url
        except Exception:
            return self.file_url


class WallPass(models.Model):
    KIND_TEXT = "text"
    KIND_IMAGE = "image"
    KIND_CHOICES = [
        (KIND_TEXT, "Frase"),
        (KIND_IMAGE, "Imagen"),
    ]

    STYLE_TRAIN = "train"
    STYLE_RIBBON = "ribbon"
    STYLE_FLASH = "flash"
    STYLE_IMPACT = "impact"
    STYLE_RELAY = "relay"
    STYLE_WAVE = "wave"
    STYLE_EXPLOSION = "explosion"
    STYLE_CONFETTI = "confetti"
    STYLE_NEON = "neon"
    STYLE_BOUNCE = "bounce"
    STYLE_CHOICES = [
        (STYLE_TRAIN, "Tren / Auto"),
        (STYLE_RIBBON, "Cinta premium"),
        (STYLE_FLASH, "Destello + mensaje"),
        (STYLE_IMPACT, "Impacto"),
        (STYLE_RELAY, "Relevo entre pantallas"),
        (STYLE_WAVE, "Ola suave"),
        (STYLE_EXPLOSION, "Explosión de colores"),
        (STYLE_CONFETTI, "Confeti festivo"),
        (STYLE_NEON, "Neón brillante"),
        (STYLE_BOUNCE, "Rebote divertido"),
    ]

    LANE_TOP = "top"
    LANE_UPPER = "upper"
    LANE_CENTER = "center"
    LANE_LOWER = "lower"
    LANE_BOTTOM = "bottom"
    LANE_CHOICES = [
        (LANE_TOP, "Orilla superior"),
        (LANE_UPPER, "Arriba"),
        (LANE_CENTER, "Centro"),
        (LANE_LOWER, "Abajo"),
        (LANE_BOTTOM, "Orilla inferior"),
    ]

    SPEED_SLOW = "slow"
    SPEED_NORMAL = "normal"
    SPEED_FAST = "fast"
    SPEED_CHOICES = [
        (SPEED_SLOW, "Lento"),
        (SPEED_NORMAL, "Normal"),
        (SPEED_FAST, "Rápido"),
    ]

    SPEED_DURATION_MS = {
        SPEED_SLOW: 18000,
        SPEED_NORMAL: 13000,
        SPEED_FAST: 9000,
    }

    TIMING_END = "end"
    TIMING_START = "start"
    TIMING_ALWAYS = "always"
    TIMING_CHOICES = [
        (TIMING_END, "Al final del bucle"),
        (TIMING_START, "Al inicio del bucle"),
        (TIMING_ALWAYS, "Siempre (encima del contenido)"),
    ]

    DIRECTION_LTR = "ltr"
    DIRECTION_RTL = "rtl"
    DIRECTION_CHOICES = [
        (DIRECTION_LTR, "TV 1 a la última TV (izquierda a derecha)"),
        (DIRECTION_RTL, "Última TV a TV 1 (derecha a izquierda)"),
    ]

    IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
    MAX_IMAGE_SIZE = 10 * 1024 * 1024
    MAX_IMAGE_WIDTH = 1600

    category = models.ForeignKey(
        ScreenCategory,
        on_delete=models.CASCADE,
        related_name="wall_passes",
        verbose_name="Ubicación",
    )
    active = models.BooleanField("Activo", default=True)
    kind = models.CharField("Tipo", max_length=10, choices=KIND_CHOICES, default=KIND_TEXT)
    text = models.CharField("Frase", max_length=200, blank=True)
    image = models.ImageField("Imagen", upload_to=wall_image_upload_path, blank=True)
    style = models.CharField("Estilo", max_length=10, choices=STYLE_CHOICES, default=STYLE_TRAIN)
    speed = models.CharField("Velocidad", max_length=10, choices=SPEED_CHOICES, default=SPEED_NORMAL)
    speed_ms = models.PositiveIntegerField(
        "Duración de la pasada (ms)",
        default=0,
        help_text="Duración total del recorrido en milisegundos. 0 usa la velocidad predefinida.",
    )
    interval_seconds = models.PositiveIntegerField(
        default=0,
        help_text="Solo para el modo Siempre: 0 = bucle continuo; otro valor = pausa entre pasadas.",
        verbose_name="Mostrar cada (segundos)",
    )
    pause_during_sequence = models.BooleanField(
        "Pausar durante bloques secuenciales",
        default=True,
        help_text="Solo para el modo Siempre: si est� activo, el overlay se pausa mientras corre una composici�n o un recorrido secuencial.",
    )
    order = models.PositiveIntegerField(default=0, verbose_name="Orden")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    direction = models.CharField("Dirección", max_length=10, choices=DIRECTION_CHOICES, default=DIRECTION_LTR)
    timing = models.CharField("Cuándo aparece", max_length=10, choices=TIMING_CHOICES, default=TIMING_END)
    lane = models.CharField(
        "Posición vertical",
        max_length=10,
        choices=LANE_CHOICES,
        default=LANE_CENTER,
        help_text="Dónde cruza el mensaje dentro de la TV: centro, arriba, abajo o las orillas.",
    )

    effect_enabled = models.BooleanField(default=True, help_text="Activa/desactiva partículas (confeti/polvo) para estilos con efecto.", verbose_name="Activar efecto visual")
    effect_colors = models.CharField("Colores del efecto", max_length=200, blank=True, default="", help_text="Colores HEX separados por coma. Vacío = paleta automática.")
    effect_intensity = models.PositiveSmallIntegerField(default=70, help_text="0 a 100. Controla cantidad y brillo de partículas/brillos.", verbose_name="Intensidad del efecto")
    text_color = models.CharField("Color de frase", max_length=20, blank=True, default="", help_text="Color opcional para la frase. Vacío = automático según estilo.")
    text_container = models.BooleanField(default=False, help_text="Muestra un recuadro detrás de la frase.", verbose_name="Mostrar contenedor en frase")
    container_bg_color = models.CharField("Color del contenedor", max_length=20, blank=True, default="", help_text="Color de fondo del contenedor. Vacío = automático.")
    container_border_color = models.CharField("Color del borde del contenedor", max_length=20, blank=True, default="", help_text="Color del borde del contenedor. Vacío = automático.")

    class Meta:
        verbose_name = "Recorrido"
        verbose_name_plural = "Recorridos"
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.get_kind_display()} - {self.category.name}"

    def clean(self):
        from django.core.exceptions import ValidationError
        if self.kind == self.KIND_IMAGE and not self.image:
            raise ValidationError({"image": "Selecciona una imagen para el recorrido."})

    @classmethod
    def speed_choice_for_ms(cls, ms):
        if ms <= 0:
            return cls.SPEED_NORMAL
        diffs = {k: abs(v - ms) for k, v in cls.SPEED_DURATION_MS.items()}
        return min(diffs, key=diffs.get)

    @property
    def duration_ms(self):
        if self.speed_ms:
            return self.speed_ms
        return self.SPEED_DURATION_MS.get(self.speed, self.SPEED_DURATION_MS[self.SPEED_NORMAL])

    @property
    def speed_label(self):
        if self.speed_ms:
            return f"{self.speed_ms / 1000:.1f} s"
        return self.get_speed_display()

    @property
    def image_url(self):
        try:
            url = self.image.url
        except Exception:
            return ""
        updated = getattr(self, "updated_at", None)
        if updated:
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}v={int(updated.timestamp())}"
        return url


COMPOSITION_TRIGGER_CHOICES = [
    ("manual", "Manual (reproducir ahora)"),
    ("start_loop", "Al inicio del bucle original"),
    ("before_wall_pass", "Antes de los recorridos"),
    ("after_loop", "Al final del bucle original"),
    ("after_wall_pass", "Después de los recorridos"),
    ("pair_simultaneous", "Par simultáneo (solo modo pares)"),
]


class WallComposition(models.Model):
    MODE_SINGLE = "single"
    MODE_PAIRS = "pairs_12_34"
    MODE_PANORAMIC = "panoramic_1234"
    MODE_CHOICES = [
        (MODE_SINGLE, "Individual por pantalla"),
        (MODE_PAIRS, "Dos pares (1-2 y 3-4)"),
        (MODE_PANORAMIC, "Panorámico (1-4)"),
    ]

    category = models.ForeignKey(ScreenCategory, on_delete=models.CASCADE, related_name="compositions", verbose_name="Ubicación")
    name = models.CharField("Nombre", max_length=120)
    mode = models.CharField("Modo", max_length=20, choices=MODE_CHOICES, default=MODE_PANORAMIC)
    duration_seconds = models.PositiveIntegerField("Duración (s)", default=10)
    background_color = models.CharField("Color de fondo", max_length=9, default="#000000")
    background_asset = models.ForeignKey(
        "CompositionAsset",
        verbose_name="Imagen de fondo",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="background_compositions",
    )
    active = models.BooleanField("Activo", default=True)
    playback_trigger = models.CharField(
        "Reproducción",
        max_length=25,
        choices=COMPOSITION_TRIGGER_CHOICES,
        default="manual",
        help_text="Cuándo se muestra la composición dentro del orden de reproducción.",
    )
    created_at = models.DateTimeField("Creado", auto_now_add=True)
    updated_at = models.DateTimeField("Actualizado", auto_now=True)

    class Meta:
        verbose_name = "Composición de pared"
        verbose_name_plural = "Composiciones de pared"
        ordering = ["-updated_at", "-id"]

    def __str__(self):
        return self.name


class CompositionItem(models.Model):
    SLOT_1 = "screen_1"
    SLOT_2 = "screen_2"
    SLOT_3 = "screen_3"
    SLOT_4 = "screen_4"
    SLOT_5 = "screen_5"
    SLOT_PAIR_12 = "pair_12"
    SLOT_PAIR_34 = "pair_34"
    SLOT_ALL_1234 = "all_1234"
    SLOT_CHOICES = [
        (SLOT_1, "Pantalla 1"),
        (SLOT_2, "Pantalla 2"),
        (SLOT_3, "Pantalla 3"),
        (SLOT_4, "Pantalla 4"),
        (SLOT_5, "Pantalla 5 (sala)"),
        (SLOT_PAIR_12, "Par 1-2"),
        (SLOT_PAIR_34, "Par 3-4"),
        (SLOT_ALL_1234, "Panorámico 1-4"),
    ]

    FIT_COVER = "cover"
    FIT_CONTAIN = "contain"
    FIT_FILL = "fill"
    FIT_CHOICES = [
        (FIT_COVER, "Rellenar"),
        (FIT_CONTAIN, "Ajustar"),
        (FIT_FILL, "Estirar"),
    ]

    ANIM_NONE = "none"
    ANIM_FADE = "fade"
    ANIM_ZOOM = "zoom"
    ANIM_PAN = "pan"
    ANIM_PULSE = "pulse"
    ANIM_CHOICES = [
        (ANIM_NONE, "Sin animación"),
        (ANIM_FADE, "Fundido de entrada"),
        (ANIM_ZOOM, "Zoom suave"),
        (ANIM_PAN, "Desplazamiento"),
        (ANIM_PULSE, "Latido suave"),
    ]

    composition = models.ForeignKey(WallComposition, on_delete=models.CASCADE, related_name="items", verbose_name="Composición")
    asset = models.ForeignKey("CompositionAsset", on_delete=models.SET_NULL, null=True, blank=True, related_name="composition_items")
    media = models.ForeignKey(MediaItem, on_delete=models.SET_NULL, null=True, blank=True, related_name="composition_items")
    slot = models.CharField("Slot", max_length=20, choices=SLOT_CHOICES, default=SLOT_ALL_1234)
    x_pct = models.FloatField("X %", default=0)
    y_pct = models.FloatField("Y %", default=0)
    w_pct = models.FloatField("Ancho %", default=100)
    h_pct = models.FloatField("Alto %", default=100)
    fit = models.CharField("Ajuste", max_length=10, choices=FIT_CHOICES, default=FIT_COVER)
    bg_color = models.CharField("Color de fondo de la capa", max_length=9, blank=True, default="")
    opacity = models.PositiveSmallIntegerField("Opacidad %", default=100)
    brightness = models.PositiveSmallIntegerField("Brillo %", default=100)
    contrast = models.PositiveSmallIntegerField("Contraste %", default=100)
    saturation = models.PositiveSmallIntegerField("Saturación %", default=100)
    grayscale = models.PositiveSmallIntegerField("Escala de grises %", default=0)
    blur = models.PositiveSmallIntegerField("Desenfoque px", default=0)
    animation = models.CharField("Animación", max_length=20, choices=ANIM_CHOICES, default=ANIM_NONE)
    animation_duration_ms = models.PositiveIntegerField("Duración animación (ms)", default=12000)
    duration_seconds = models.PositiveIntegerField("Duración (s)", default=10)
    order = models.PositiveIntegerField("Orden", default=0)

    class Meta:
        verbose_name = "Item de composición"
        verbose_name_plural = "Items de composición"
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.composition.name} - {self.get_slot_display()}"


class CompositionLiveState(models.Model):
    TRIGGER_MANUAL = "manual"
    TRIGGER_START_LOOP = "start_loop"
    TRIGGER_BEFORE_WALL_PASS = "before_wall_pass"
    TRIGGER_AFTER_LOOP = "after_loop"
    TRIGGER_AFTER_WALL_PASS = "after_wall_pass"
    TRIGGER_PAIR_SIMULTANEOUS = "pair_simultaneous"
    TRIGGER_CHOICES = COMPOSITION_TRIGGER_CHOICES

    category = models.OneToOneField(ScreenCategory, on_delete=models.CASCADE, related_name="composition_live")
    composition = models.ForeignKey(WallComposition, on_delete=models.SET_NULL, null=True, blank=True)
    mode = models.CharField(max_length=20, blank=True, default="")
    trigger = models.CharField("Cuándo se lanza", max_length=25, choices=TRIGGER_CHOICES, default=TRIGGER_MANUAL)
    started_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Estado composición en vivo"
        verbose_name_plural = "Estados composición en vivo"

    def is_active_now(self):
        if not self.composition_id or not self.ends_at:
            return False
        return self.ends_at > timezone.now()


class CompositionAsset(models.Model):
    FILE_IMAGE = "image"
    FILE_VIDEO = "video"
    FILE_TYPE_CHOICES = [(FILE_IMAGE, "Imagen"), (FILE_VIDEO, "Video")]

    category = models.ForeignKey(ScreenCategory, on_delete=models.CASCADE, related_name="composition_assets")
    title = models.CharField("Título", max_length=150, blank=True)
    file_type = models.CharField("Tipo", max_length=10, choices=FILE_TYPE_CHOICES, default=FILE_IMAGE)
    file = models.FileField("Archivo", upload_to=composition_asset_upload_path)
    width_px = models.PositiveIntegerField("Ancho (px)", default=0)
    height_px = models.PositiveIntegerField("Alto (px)", default=0)
    created_at = models.DateTimeField("Creado", auto_now_add=True)

    class Meta:
        verbose_name = "Archivo de composición"
        verbose_name_plural = "Archivos de composición"
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.title or os.path.basename(self.file.name or "asset")

    @property
    def url(self):
        try:
            return self.file.url
        except Exception:
            return ""