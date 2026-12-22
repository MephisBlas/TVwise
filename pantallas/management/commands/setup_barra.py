from django.core.management.base import BaseCommand

from pantallas.models import Screen, ScreenCategory


class Command(BaseCommand):
    help = "Crea (o reutiliza) la categoría 'barra' con las pantallas 1, 2, 3 y 4."

    def handle(self, *args, **options):
        verbosity = options.get("verbosity", 1)

        def out(message, styled=False):
            if verbosity:
                write = self.style.SUCCESS if styled else self.stdout.write
                if styled:
                    self.stdout.write(write(message))
                else:
                    write(message)

        category, category_created = ScreenCategory.objects.get_or_create(name="barra")
        out(
            "Categoría: {name} (código={code}) {status}".format(
                name=category.name,
                code=category.code,
                status="creada" if category_created else "ya existía",
            ),
            styled=True,
        )

        for position in range(1, 5):
            screen, created = Screen.objects.get_or_create(
                name=str(position),
                category=category,
                defaults={"position": position},
            )
            out(
                "  Pantalla {name} (código={code}, pos={position}) {status}".format(
                    name=screen.name,
                    code=screen.code,
                    position=screen.position,
                    status="creada" if created else "ya existía",
                )
            )
            out("    " + screen.get_tv_url())

        if verbosity:
            self.stdout.write(self.style.WARNING(
                "Usa el panel para copiar los enlaces con el host real del VPS "
                "y recuerda agregar esa IP a DJANGO_ALLOWED_HOSTS."
            ))
