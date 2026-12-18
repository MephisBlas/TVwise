from django.contrib import admin
from .models import ScreenCategory, Screen, MediaItem, WallPass


@admin.register(ScreenCategory)
class ScreenCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "active", "created_at")
    search_fields = ("name", "code")
    list_filter = ("active",)


@admin.register(Screen)
class ScreenAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "category", "position", "active", "created_at")
    search_fields = ("name", "code", "location_detail")
    list_filter = ("active", "category")


@admin.register(MediaItem)
class MediaItemAdmin(admin.ModelAdmin):
    list_display = ("title", "file_type", "active", "duration_seconds", "order", "created_at")
    search_fields = ("title",)
    list_filter = ("file_type", "active", "screens")
    filter_horizontal = ("screens",)


@admin.register(WallPass)
class WallPassAdmin(admin.ModelAdmin):
    list_display = ("category", "kind", "style", "speed_ms", "timing", "direction", "lane", "active", "order", "updated_at")
    search_fields = ("text", "category__name")
    list_filter = ("active", "kind", "style", "timing", "direction", "lane", "category")