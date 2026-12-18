import os

from django import forms
from django.contrib.auth.forms import AuthenticationForm, PasswordChangeForm

from .models import ScreenCategory, Screen, MediaItem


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
        fields = ["name", "code", "description", "active"]
        widgets = {
            "name": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: Caja, Barra, Sala"
            }),
            "code": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: caja, barra, sala"
            }),
            "description": forms.Textarea(attrs={
                "class": "input",
                "rows": 3,
                "placeholder": "Ej: Pantallas ubicadas sobre la barra"
            }),
        }


class ScreenForm(forms.ModelForm):
    class Meta:
        model = Screen
        fields = [
            "name",
            "code",
            "category",
            "position",
            "location_detail",
            "active",
        ]
        widgets = {
            "name": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: TV Barra 1"
            }),
            "code": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: tv-barra-1"
            }),
            "category": forms.Select(attrs={
                "class": "input"
            }),
            "position": forms.NumberInput(attrs={
                "class": "input",
                "min": "1"
            }),
            "location_detail": forms.TextInput(attrs={
                "class": "input",
                "placeholder": "Ej: barra izquierda, sobre caja, sala principal"
            }),
        }


class MediaItemForm(forms.ModelForm):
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
            "file_type": forms.Select(attrs={
                "class": "input"
            }),
            "animation": forms.Select(attrs={
                "class": "input"
            }),
            "duration_seconds": forms.NumberInput(attrs={
                "class": "input",
                "min": "3"
            }),
            "order": forms.NumberInput(attrs={
                "class": "input",
                "min": "0"
            }),
        }

        help_texts = {
            "file": "JPG/PNG/WEBP/GIF o MP4/WEBM. Recomendado para TV: imágenes hasta 1920x1080 y videos MP4 H.264 1080p.",
            "file_type": "Se detecta automáticamente según el archivo seleccionado.",
            "animation": "Animación que se usará cuando esta publicidad aparezca en la pantalla.",
            "duration_seconds": "Fotos: segundos en pantalla. Videos: respaldo si el navegador no reporta duración; el visor usa la duración real del video.",
            "order": "Mientras menor sea el número, antes aparecerá en la reproducción.",
        }

    def clean(self):
        cleaned_data = super().clean()
        file = cleaned_data.get("file")

        if not file:
            return cleaned_data

        content_type = (getattr(file, "content_type", "") or "").lower()
        ext = os.path.splitext(getattr(file, "name", "") or "")[1].lower()
        size = getattr(file, "size", None)

        allowed_images = {
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
            ".gif": "image/gif",
        }
        allowed_videos = {
            ".mp4": "video/mp4",
            ".webm": "video/webm",
        }

        if ext in allowed_images or content_type.startswith("image/"):
            if ext and ext not in allowed_images:
                raise forms.ValidationError("Formato de imagen no compatible. Usa JPG, PNG, WEBP o GIF.")
            if size and size > MediaItem.MAX_IMAGE_SIZE:
                raise forms.ValidationError("La imagen supera el máximo de 10 MB.")
            cleaned_data["file_type"] = MediaItem.PHOTO

        elif ext in allowed_videos or content_type.startswith("video/"):
            if ext and ext not in allowed_videos:
                raise forms.ValidationError(
                    "Formato de video no compatible. Usa MP4 (H.264 1080p recomendado) o WEBM."
                )
            if size and size > MediaItem.MAX_VIDEO_SIZE:
                raise forms.ValidationError("El video supera el máximo de 250 MB.")
            cleaned_data["file_type"] = MediaItem.VIDEO

        else:
            raise forms.ValidationError(
                "Formato no compatible. Usa imágenes JPG/PNG/WEBP/GIF o videos MP4/WEBM."
            )

        return cleaned_data