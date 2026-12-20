import os
import re

from django import forms
from django.contrib.auth.forms import AuthenticationForm, PasswordChangeForm

from .models import ScreenCategory, Screen, MediaItem, WallPass, apply_background_removal


class StyledLoginForm(AuthenticationForm):
    """Formulario de acceso con atributos para el diseño de TVwise."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].widget.attrs.update({
            "class": "auth-input",
            "placeholder": "Tu usuario",
            "autocomplete": "username",
        })
        self.fields["password"].widget.attrs.update({
            "class": "auth-input",
            "placeholder": "Tu contraseña",
            "autocomplete": "current-password",
        })


class StyledPasswordChangeForm(PasswordChangeForm):
    """Mismo estilo para el cambio de contraseña."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["old_password"].widget.attrs.update({
            "class": "auth-input",
            "placeholder": "Contraseña actual",
            "autocomplete": "current-password",
        })
        self.fields["new_password1"].widget.attrs.update({
            "class": "auth-input",
            "placeholder": "Nueva contraseña",
            "autocomplete": "new-password",
        })
        self.fields["new_password2"].widget.attrs.update({
            "class": "auth-input",
            "placeholder": "Repite la nueva contraseña",
            "autocomplete": "new-password",
        })


class ScreenCategoryForm(forms.ModelForm):
    class Meta:
        model = ScreenCategory
        fields = ["name", "active", "bg_color", "bg_image"]
        widgets = {
            "name": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: Caja, Barra, Sala"
            }),
            "bg_color": forms.TextInput(attrs={"class": "input", "type": "color"}),
            "bg_image": forms.ClearableFileInput(attrs={"class": "input", "accept": "image/*"}),
        }
        labels = {
            "bg_color": "Color de fondo",
            "bg_image": "Imagen de fondo",
        }
        help_texts = {
            "bg_color": "Color de fondo por defecto para las pantallas de esta ubicación.",
            "bg_image": "Imagen opcional de fondo para las pantallas de esta ubicación.",
        }


class ScreenForm(forms.ModelForm):
    class Meta:
        model = Screen
        fields = [
            "name",
            "category",
            "location_detail",
            "active",
        ]
        widgets = {
            "name": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: TV Barra 1"
            }),
            "category": forms.Select(attrs={
                "class": "input"
            }),
            "location_detail": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: barra izquierda, sobre caja (opcional)"
            }),
        }


class MediaItemForm(forms.ModelForm):
    RECOMMENDED_IMAGE_SECONDS = 8
    DEFAULT_VIDEO_SECONDS = 10

    class Meta:
        model = MediaItem
        fields = [
            "title",
            "file",
            "file_type",
            "animation",
            "duration_seconds",
            "order",
            "active",
        ]

        widgets = {
            "title": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: Promo churrasco italiano"
            }),
            "file": forms.ClearableFileInput(attrs={
                "class": "input",
                "accept": "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            }),
            "file_type": forms.HiddenInput(),
            "animation": forms.Select(attrs={
                "class": "input"
            }),
            "duration_seconds": forms.NumberInput(attrs={
                "class": "input",
                "min": "3",
                "max": "120",
                "step": "1",
            }),
            "order": forms.NumberInput(attrs={
                "class": "input",
                "min": "0"
            }),
        }

        help_texts = {
            "file": "JPG/PNG/WEBP/GIF o MP4/WEBM. Recomendado para TV: imágenes hasta 1920x1080 y videos MP4 H.264 1080p.",
            "animation": "Elige cómo aparece esta publicidad en pantalla.",
            "duration_seconds": "Recomendado para imágenes: 8 segundos. Para videos, la duración real se detecta automáticamente.",
            "order": "Mientras menor sea el número, antes aparecerá en la reproducción.",
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["file_type"].required = False
        self.fields["duration_seconds"].required = False

        is_edit = bool(self.instance and self.instance.pk)
        if is_edit:
            self.fields["file"].required = False
            self.fields["file"].help_text = "Deja este campo vacío para conservar el archivo actual."
        else:
            self.fields["duration_seconds"].initial = self.RECOMMENDED_IMAGE_SECONDS

    def clean(self):
        cleaned_data = super().clean()
        file = cleaned_data.get("file")
        is_edit = bool(self.instance and self.instance.pk)

        if not file and not is_edit:
            self.add_error("file", "Debes seleccionar un archivo.")
            return cleaned_data

        file_type = cleaned_data.get("file_type") or getattr(self.instance, "file_type", MediaItem.PHOTO)

        if file:
            content_type = (getattr(file, "content_type", "") or "").lower()
            ext = os.path.splitext(getattr(file, "name", "") or "")[1].lower()
            size = getattr(file, "size", None)

            allowed_images = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
            allowed_videos = {".mp4", ".webm"}

            is_image = ext in allowed_images or content_type.startswith("image/")
            is_video = ext in allowed_videos or content_type.startswith("video/")

            if is_image:
                if ext and ext not in allowed_images:
                    self.add_error("file", "Formato de imagen no compatible. Usa JPG, PNG, WEBP o GIF.")
                if size and size > MediaItem.MAX_IMAGE_SIZE:
                    self.add_error("file", "La imagen supera el máximo de 10 MB.")
                file_type = MediaItem.PHOTO
            elif is_video:
                if ext and ext not in allowed_videos:
                    self.add_error("file", "Formato de video no compatible. Usa MP4 (H.264 1080p recomendado) o WEBM.")
                if size and size > MediaItem.MAX_VIDEO_SIZE:
                    self.add_error("file", "El video supera el máximo de 250 MB.")
                file_type = MediaItem.VIDEO
            else:
                self.add_error("file", "Formato no compatible. Usa imágenes JPG/PNG/WEBP/GIF o videos MP4/WEBM.")

        cleaned_data["file_type"] = file_type

        duration = cleaned_data.get("duration_seconds")
        if file_type == MediaItem.VIDEO:
            cleaned_data["duration_seconds"] = duration or self.DEFAULT_VIDEO_SECONDS
        else:
            if not duration:
                cleaned_data["duration_seconds"] = self.RECOMMENDED_IMAGE_SECONDS
            elif duration < 3:
                self.add_error("duration_seconds", "La duración mínima para imágenes es de 3 segundos.")

        return cleaned_data


class WallPassForm(forms.ModelForm):
    speed_ms = forms.IntegerField(
        required=False,
        min_value=4000,
        max_value=30000,
        widget=forms.NumberInput(attrs={
            "type": "range",
            "min": "4000",
            "max": "30000",
            "step": "500",
            "id": "id_speed_ms",
            "class": "range-input",
        }),
        error_messages={
            "min_value": "La velocidad mínima es de 4 segundos.",
            "max_value": "La velocidad máxima es de 30 segundos.",
            "invalid": "Indica una velocidad válida entre 4 y 30 segundos.",
        },
    )
    remove_background = forms.BooleanField(required=False)
    bg_tolerance = forms.TypedChoiceField(
        required=False,
        choices=[
            ("20", "Suave"),
            ("40", "Normal"),
            ("70", "Fuerte"),
        ],
        coerce=int,
        initial=40,
    )

    class Meta:
        model = WallPass
        fields = [
            "kind", "text", "image", "style", "timing", "direction", "lane", "active",
            "interval_seconds", "pause_during_sequence",
            "text_color", "text_container", "container_bg_color", "container_border_color",
            "effect_enabled", "effect_colors", "effect_intensity",
        ]
        widgets = {
            "kind": forms.RadioSelect(),
            "text": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: 2x1 en promos hasta las 20:00",
                "maxlength": "200",
                "autocomplete": "off",
            }),
            "image": forms.ClearableFileInput(attrs={
                "class": "input",
                "accept": "image/jpeg,image/png,image/webp,image/gif",
            }),
            "style": forms.RadioSelect(),
            "timing": forms.RadioSelect(),
            "direction": forms.RadioSelect(),
            "lane": forms.RadioSelect(),
            "text_color": forms.TextInput(attrs={
                "class": "input",
                "id": "passTextColor",
                "placeholder": "Automático (ej: #ffffff)",
                "maxlength": "20",
                "autocomplete": "off",
            }),
            "text_container": forms.CheckboxInput(attrs={"id": "passTextContainer"}),
            "container_bg_color": forms.TextInput(attrs={"class": "input", "id": "passContainerBgColor", "placeholder": "Automático (ej: #0a0a0a)", "maxlength": "20", "autocomplete": "off"}),
            "container_border_color": forms.TextInput(attrs={"class": "input", "id": "passContainerBorderColor", "placeholder": "Automático (ej: #ffffff)", "maxlength": "20", "autocomplete": "off"}),
            "effect_enabled": forms.CheckboxInput(attrs={"id": "passEffectEnabled"}),
            "effect_colors": forms.TextInput(attrs={
                "class": "input",
                "id": "passEffectColors",
                "placeholder": "#ffffff, #e11d48, #0a0a0a",
                "maxlength": "200",
                "autocomplete": "off",
            }),
            "effect_intensity": forms.NumberInput(attrs={
                "type": "range",
                "min": "10",
                "max": "100",
                "step": "5",
                "id": "passEffectIntensity",
                "class": "range-input",
            }),
            "interval_seconds": forms.NumberInput(attrs={"class": "input", "min": "0", "max": "3600", "step": "1", "id": "passIntervalSeconds"}),
            "pause_during_sequence": forms.CheckboxInput(attrs={"id": "passPauseDuringSequence"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["image"].required = False
        self.fields["lane"].required = False
        # Evita opción vacía "---------" en radios de selección.
        self.fields["kind"].choices = list(WallPass.KIND_CHOICES)
        self.fields["lane"].choices = list(WallPass.LANE_CHOICES)
        self.fields["style"].choices = list(WallPass.STYLE_CHOICES)
        self.fields["timing"].choices = list(WallPass.TIMING_CHOICES)
        self.fields["direction"].choices = list(WallPass.DIRECTION_CHOICES)
        if "effect_intensity" in self.fields:
            self.fields["effect_intensity"].required = False
        if "interval_seconds" in self.fields:
            self.fields["interval_seconds"].required = False
            if not self.is_bound and (self.instance is None or not getattr(self.instance, "pk", None)):
                self.fields["interval_seconds"].initial = 0
        if "pause_during_sequence" in self.fields:
            self.fields["pause_during_sequence"].required = False
            if not self.is_bound and (self.instance is None or not getattr(self.instance, "pk", None)):
                self.fields["pause_during_sequence"].initial = True
        for fname in ("style", "speed_ms", "timing", "direction", "lane"):
            self.fields[fname].widget.attrs["form"] = "wallPassForm"
        if self.instance and self.instance.pk:
            self.fields["speed_ms"].initial = self.instance.duration_ms
        else:
            self.fields["speed_ms"].initial = 13000
        if "effect_intensity" in self.fields:
            self.fields["effect_intensity"].initial = getattr(self.instance, "effect_intensity", 70) or 70

    def clean_interval_seconds(self):
        val = self.cleaned_data.get("interval_seconds")
        if val in (None, ""):
            return 0
        return int(val)

    def clean(self):
        cleaned_data = super().clean()
        kind = cleaned_data.get("kind") or WallPass.KIND_TEXT

        if kind == WallPass.KIND_TEXT:
            text = (cleaned_data.get("text") or "").strip()
            if not text:
                self.add_error("text", "Escribe la frase que quieres mostrar.")
            cleaned_data["text"] = text
        elif kind == WallPass.KIND_IMAGE:
            image = cleaned_data.get("image")
            if not image:
                self.add_error("image", "Selecciona una imagen para el recorrido.")
            else:
                content_type = (getattr(image, "content_type", "") or "").lower()
                ext = os.path.splitext(getattr(image, "name", "") or "")[1].lower()
                size = getattr(image, "size", None)
                is_image = ext in WallPass.IMAGE_EXTENSIONS or content_type.startswith("image/")
                if not is_image:
                    self.add_error("image", "Formato no compatible. Usa JPG, PNG, WEBP o GIF.")
                elif ext and ext not in WallPass.IMAGE_EXTENSIONS:
                    self.add_error("image", "Formato de imagen no compatible. Usa JPG, PNG, WEBP o GIF.")
                if content_type and not content_type.startswith("image/") and content_type != "application/octet-stream":
                    self.add_error("image", "Formato no compatible. Usa JPG, PNG, WEBP o GIF.")
                if size and size > WallPass.MAX_IMAGE_SIZE:
                    self.add_error("image", "La imagen supera el máximo de 10 MB.")

        lane = cleaned_data.get("lane")
        if not lane:
            lane = self.instance.lane if (self.instance and self.instance.pk) else WallPass.LANE_CENTER
        if lane not in {value for value, _ in WallPass.LANE_CHOICES}:
            lane = WallPass.LANE_CENTER
        cleaned_data["lane"] = lane

        intensity = cleaned_data.get("effect_intensity")
        try:
            intensity = int(intensity) if intensity not in (None, "") else (self.instance.effect_intensity if self.instance and self.instance.pk else 70)
        except (TypeError, ValueError):
            intensity = 70
        cleaned_data["effect_intensity"] = max(10, min(100, intensity))

        if "speed_ms" not in self.errors:
            speed_ms = cleaned_data.get("speed_ms")
            if speed_ms in (None, ""):
                raw_speed = (self.data.get("speed") or "").strip()
                if raw_speed in WallPass.SPEED_DURATION_MS:
                    speed_ms = WallPass.SPEED_DURATION_MS[raw_speed]
                elif self.instance and self.instance.pk:
                    speed_ms = self.instance.duration_ms
                else:
                    speed_ms = 13000
            try:
                speed_ms = int(speed_ms)
            except (TypeError, ValueError):
                speed_ms = 13000
            if speed_ms < 4000 or speed_ms > 30000:
                self.add_error("speed_ms", "La velocidad debe estar entre 4 y 30 segundos.")
            else:
                cleaned_data["speed_ms"] = speed_ms

        text_color = (cleaned_data.get("text_color") or "").strip().lower()
        if text_color:
            if re.fullmatch(r"#[0-9a-f]{3}", text_color):
                text_color = "#" + "".join(ch * 2 for ch in text_color[1:])
            if not re.fullmatch(r"#[0-9a-f]{6}", text_color):
                self.add_error("text_color", "Usa un color HEX válido (ej: #ffffff) o déjalo vacío.")
        cleaned_data["text_color"] = text_color

        for fname in ("container_bg_color", "container_border_color"):
            v = (cleaned_data.get(fname) or "").strip().lower()
            if v:
                if re.fullmatch(r"#[0-9a-f]{3}", v):
                    v = "#" + "".join(ch * 2 for ch in v[1:])
                if not re.fullmatch(r"#[0-9a-f]{6}", v):
                    self.add_error(fname, "Usa un color HEX v?lido (ej: #ffffff) o d?jalo vac?o.")
            cleaned_data[fname] = v

        raw_colors = (cleaned_data.get("effect_colors") or "").strip()
        if raw_colors:
            parts = [p.strip().lower() for p in re.split(r"[\s,]+", raw_colors) if p.strip()]
            norm = []
            ok = True
            for pc in parts:
                if re.fullmatch(r"#[0-9a-f]{3}", pc):
                    pc = "#" + "".join(ch * 2 for ch in pc[1:])
                if not re.fullmatch(r"#[0-9a-f]{6}", pc):
                    self.add_error("effect_colors", "Usa colores HEX separados por coma (ej: #ff2d55, #ffd60a).")
                    ok = False
                    break
                norm.append(pc)
            cleaned_data["effect_colors"] = ", ".join(norm) if ok else raw_colors
        else:
            cleaned_data["effect_colors"] = ""

        return cleaned_data

    def save(self, commit=True):
        obj = super().save(commit=False)
        ms = self.cleaned_data.get("speed_ms") or 13000
        obj.speed_ms = int(ms)
        obj.speed = WallPass.speed_choice_for_ms(ms)
        if obj.kind == WallPass.KIND_IMAGE and self.cleaned_data.get("remove_background"):
            tolerance = self.cleaned_data.get("bg_tolerance") or 40
            if apply_background_removal(obj.image, tolerance):
                obj._skip_image_optimization = True
        if commit:
            obj.save()
            self.save_m2m()
        return obj


class CategoryBackgroundForm(forms.ModelForm):
    remove_bg_image = forms.BooleanField(
        required=False,
        widget=forms.CheckboxInput(attrs={"id": "bgRemoveInput"}),
    )

    class Meta:
        model = ScreenCategory
        fields = ["bg_color", "bg_image"]
        widgets = {
            "bg_color": forms.TextInput(attrs={
                "type": "color",
                "class": "wall-color-input",
                "id": "bgColorInput",
            }),
            "bg_image": forms.FileInput(attrs={
                "class": "input",
                "accept": "image/jpeg,image/png,image/webp,image/gif",
            }),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["bg_image"].required = False

    def clean(self):
        cleaned_data = super().clean()
        color = (cleaned_data.get("bg_color") or "").strip().lower()
        if re.fullmatch(r"#[0-9a-f]{3}", color):
            color = "#" + "".join(ch * 2 for ch in color[1:])
        if not re.fullmatch(r"#[0-9a-f]{6}", color):
            self.add_error("bg_color", "Usa un color válido en formato #RRGGBB.")
        else:
            cleaned_data["bg_color"] = color

        uploaded = self.files.get("bg_image") if getattr(self, "files", None) else None
        if uploaded:
            content_type = (getattr(uploaded, "content_type", "") or "").lower()
            ext = os.path.splitext(getattr(uploaded, "name", "") or "")[1].lower()
            size = getattr(uploaded, "size", None)
            is_image = ext in WallPass.IMAGE_EXTENSIONS or content_type.startswith("image/")
            if not is_image:
                self.add_error("bg_image", "Formato no compatible. Usa JPG, PNG, WEBP o GIF.")
            elif ext and ext not in WallPass.IMAGE_EXTENSIONS:
                self.add_error("bg_image", "Formato de imagen no compatible. Usa JPG, PNG, WEBP o GIF.")
            if content_type and not content_type.startswith("image/") and content_type != "application/octet-stream":
                self.add_error("bg_image", "Formato no compatible. Usa JPG, PNG, WEBP o GIF.")
            if size and size > WallPass.MAX_IMAGE_SIZE:
                self.add_error("bg_image", "La imagen supera el máximo de 10 MB.")

        return cleaned_data