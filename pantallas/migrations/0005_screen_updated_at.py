# Generated manually to provide default for existing rows.

import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('pantallas', '0004_screen_access_token'),
    ]

    operations = [
        migrations.AddField(
            model_name='screen',
            name='updated_at',
            field=models.DateTimeField(default=django.utils.timezone.now, verbose_name='Actualizada'),
            preserve_default=False,
        ),
        migrations.AlterField(
            model_name='screen',
            name='updated_at',
            field=models.DateTimeField(auto_now=True, verbose_name='Actualizada'),
        ),
    ]
