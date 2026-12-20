import os

from django.db.models.signals import post_delete, pre_save
from django.dispatch import receiver

from .models import MediaItem, ScreenCategory, WallPass, CompositionAsset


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
    if instance.thumbnail:
        _delete_file(instance.thumbnail.name)


@receiver(pre_save, sender=WallPass)
def delete_old_wall_image_on_change(sender, instance, **kwargs):
    if not instance.pk:
        return

    try:
        previous = sender.objects.get(pk=instance.pk)
    except sender.DoesNotExist:
        return

    old_file = previous.image.name if previous.image else ""
    new_file = instance.image.name if instance.image else ""

    if old_file and old_file != new_file:
        _delete_file(old_file)


@receiver(post_delete, sender=WallPass)
def delete_wall_image_on_delete(sender, instance, **kwargs):
    if instance.image:
        _delete_file(instance.image.name)


@receiver(pre_save, sender=ScreenCategory)
def delete_old_category_bg_on_change(sender, instance, **kwargs):
    if not instance.pk:
        return

    try:
        previous = sender.objects.get(pk=instance.pk)
    except sender.DoesNotExist:
        return

    old_file = previous.bg_image.name if previous.bg_image else ""
    new_file = instance.bg_image.name if instance.bg_image else ""

    if old_file and old_file != new_file:
        _delete_file(old_file)


@receiver(post_delete, sender=ScreenCategory)
def delete_category_bg_on_delete(sender, instance, **kwargs):
    if instance.bg_image:
        _delete_file(instance.bg_image.name)


@receiver(pre_save, sender=MediaItem)
def delete_old_media_thumbnail_on_change(sender, instance, **kwargs):
    if not instance.pk:
        return
    try:
        previous = sender.objects.get(pk=instance.pk)
    except sender.DoesNotExist:
        return
    old_thumb = previous.thumbnail.name if previous.thumbnail else ""
    new_thumb = instance.thumbnail.name if instance.thumbnail else ""
    if old_thumb and old_thumb != new_thumb:
        _delete_file(old_thumb)


@receiver(pre_save, sender=CompositionAsset)
def delete_old_composition_asset_on_change(sender, instance, **kwargs):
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


@receiver(post_delete, sender=CompositionAsset)
def delete_composition_asset_on_delete(sender, instance, **kwargs):
    if instance.file:
        _delete_file(instance.file.name)
