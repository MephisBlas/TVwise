import os

from django.db.models.signals import post_delete, pre_save
from django.dispatch import receiver

from .models import MediaItem


def _delete_file(path):
    if not path:
        return

    storage = MediaItem._meta.get_field("file").storage
    if storage.exists(path):
        storage.delete(path)


@receiver(pre_save, sender=MediaItem)
def delete_old_media_file_on_change(sender, instance, **kwargs):
    if not instance.pk:
        return

    try:
        previous = sender.objects.get(pk=instance.pk)
    except sender.DoesNotExist:
        return

    old_file = previous.file.name if previous.file else ""
    new_file = instance.file.name if instance.file else ""

    if old_file and old_file != new_file:
        _delete_file(old_file)


@receiver(post_delete, sender=MediaItem)
def delete_media_file_on_delete(sender, instance, **kwargs):
    if instance.file:
        _delete_file(instance.file.name)
