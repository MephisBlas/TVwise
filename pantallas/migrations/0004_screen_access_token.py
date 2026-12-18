# Generated manually for safe token population on existing rows.

import secrets

from django.db import migrations, models


def populate_access_tokens(apps, schema_editor):
    Screen = apps.get_model('pantallas', 'Screen')
    existing = set(
        Screen.objects.exclude(access_token='').exclude(access_token__isnull=True).values_list('access_token', flat=True)
    )
    for screen in Screen.objects.all():
        if screen.access_token:
            continue
        while True:
            token = secrets.token_urlsafe(24)
            if token not in existing:
                existing.add(token)
                screen.access_token = token
                screen.save(update_fields=['access_token'])
                break


class Migration(migrations.Migration):

    dependencies = [
        ('pantallas', '0003_alter_mediaitem_duration_seconds_help_text'),
    ]

    operations = [
        migrations.AddField(
            model_name='screen',
            name='access_token',
            field=models.CharField(blank=True, editable=False, max_length=64, null=True, verbose_name='Token de acceso'),
        ),
        migrations.RunPython(populate_access_tokens, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='screen',
            name='access_token',
            field=models.CharField(blank=True, editable=False, max_length=64, unique=True, verbose_name='Token de acceso'),
        ),
    ]
