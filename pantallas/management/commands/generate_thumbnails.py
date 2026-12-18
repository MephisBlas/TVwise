from django.core.management.base import BaseCommand
from pantallas.models import MediaItem


class Command(BaseCommand):
    help = "Genera miniaturas WebP para imágenes existentes que no tengan thumbnail."

    def handle(self, *args, **options):
        qs = MediaItem.objects.filter(file_type=MediaItem.PHOTO, thumbnail="")
        total = qs.count()
        ok = 0
        for item in qs.iterator():
            try:
                # Force regeneration by pretending newly uploaded? easier: temporarily clear and call method
                item._generate_thumbnail = MediaItem._generate_thumbnail.__get__(item, MediaItem)
                # _generate_thumbnail skips if not newly uploaded and thumbnail exists; thumbnail is empty here
                # but newly_uploaded will be False for committed files. We'll generate directly.
                from io import BytesIO
                import os
                from django.core.files.base import ContentFile
                from PIL import Image, ImageOps
                item.file.open("rb")
                item.file.seek(0)
                img = Image.open(item.file)
                img.load()
                try:
                    img = ImageOps.exif_transpose(img)
                except Exception:
                    pass
                if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                    img = img.convert("RGBA")
                else:
                    img = img.convert("RGB")
                img.thumbnail((480, 480), Image.LANCZOS)
                buf = BytesIO()
                img.save(buf, format="WEBP", quality=78, method=6)
                name = os.path.splitext(os.path.basename(item.file.name or "thumb"))[0] + ".webp"
                item.thumbnail.save(name, ContentFile(buf.getvalue()), save=True)
                ok += 1
            except Exception as e:
                self.stderr.write(f"Error {item.pk}: {e}")
        self.stdout.write(self.style.SUCCESS(f"Miniaturas generadas: {ok}/{total}"))
