"""Iconos SVG locales basados en Lucide (https://lucide.dev, licencia ISC/MIT)."""
from django import template
from django.utils.safestring import mark_safe

register = template.Library()

ICONS = {
    'arrow-left': '<path d="m12 19-7-7 7-7" />\n  <path d="M19 12H5" />',
    'arrow-right': '<path d="M5 12h14" />\n  <path d="m12 5 7 7-7 7" />',
    'arrow-up': '<path d="m5 12 7-7 7 7" />\n  <path d="M12 19V5" />',
    'arrow-down': '<path d="M12 5v14" />\n  <path d="m19 12-7 7-7-7" />',
    'chevron-left': '<path d="m15 18-6-6 6-6" />',
    'chevron-right': '<path d="m9 18 6-6-6-6" />',
    'circle-check': '<circle cx="12" cy="12" r="10" />\n  <path d="m9 12 2 2 4-4" />',
    'play': '<polygon points="6 3 20 12 6 21 6 3" />',
    'sparkles': '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />\n  <path d="M20 3v4" />\n  <path d="M22 5h-4" />\n  <path d="M4 17v2" />\n  <path d="M5 18H3" />',
    'type': '<path d="M12 4v16" />\n  <path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" />\n  <path d="M9 20h6" />',
    'image': '<rect width="18" height="18" x="3" y="3" rx="2" ry="2" />\n  <circle cx="9" cy="9" r="2" />\n  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />',
    'scissors': '<circle cx="6" cy="6" r="3" />\n  <path d="M8.12 8.12 12 12" />\n  <path d="M20 4 8.12 15.88" />\n  <circle cx="6" cy="18" r="3" />\n  <path d="M14.8 14.8 20 20" />',
    'train-front': '<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1" />\n  <path d="m9 15-1-1" />\n  <path d="m15 15 1-1" />\n  <path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z" />\n  <path d="m8 19-2 3" />\n  <path d="m16 19 2 3" />',
    'zap': '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />',
    'move-horizontal': '<path d="m18 8 4 4-4 4" />\n  <path d="M2 12h20" />\n  <path d="m6 8-4 4 4 4" />',
    'party-popper': '<path d="M5.8 11.3 2 22l10.7-3.79" />\n  <path d="M4 3h.01" />\n  <path d="M22 8h.01" />\n  <path d="M15 2h.01" />\n  <path d="M22 20h.01" />\n  <path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10" />\n  <path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17" />\n  <path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7" />\n  <path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z" />',
    'rainbow': '<path d="M22 17a10 10 0 0 0-20 0" />\n  <path d="M6 17a6 6 0 0 1 12 0" />\n  <path d="M10 17a2 2 0 0 1 4 0" />',
    'chevrons-up-down': '<path d="m7 15 5 5 5-5" />\n  <path d="m7 9 5-5 5 5" />',
    'panel-top': '<rect width="18" height="18" x="3" y="3" rx="2" />\n  <path d="M3 9h18" />',
    'panel-bottom': '<rect width="18" height="18" x="3" y="3" rx="2" />\n  <path d="M3 15h18" />',
    'circle-dot': '<circle cx="12" cy="12" r="10" />\n  <circle cx="12" cy="12" r="1" />',
    'square': '<rect width="18" height="18" x="3" y="3" rx="2" />',
    'repeat': '<path d="m17 2 4 4-4 4" />\n  <path d="M3 11v-1a4 4 0 0 1 4-4h14" />\n  <path d="m7 22-4-4 4-4" />\n  <path d="M21 13v1a4 4 0 0 1-4 4H3" />',
    'layout-grid': '<rect width="7" height="7" x="3" y="3" rx="1" />\n  <rect width="7" height="7" x="14" y="3" rx="1" />\n  <rect width="7" height="7" x="14" y="14" rx="1" />\n  <rect width="7" height="7" x="3" y="14" rx="1" />',
    'monitor': '<rect width="20" height="14" x="2" y="3" rx="2" />\n  <line x1="8" x2="16" y1="21" y2="21" />\n  <line x1="12" x2="12" y1="17" y2="21" />',
    'video': '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />\n  <rect x="2" y="6" width="14" height="12" rx="2" />',
    'folder-open': '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />',
    'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />\n  <circle cx="12" cy="10" r="3" />',
    'key-round': '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />\n  <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
    'folder-x': '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />\n  <path d="m9.5 10.5 5 5" />\n  <path d="m14.5 10.5-5 5" />',
    'film': '<rect width="18" height="18" x="3" y="3" rx="2" />\n  <path d="M7 3v18" />\n  <path d="M3 7.5h4" />\n  <path d="M3 12h18" />\n  <path d="M3 16.5h4" />\n  <path d="M17 3v18" />\n  <path d="M17 7.5h4" />\n  <path d="M17 16.5h4" />',
    'tv': '<path d="m17 2-5 5-5-5" />\n  <rect width="20" height="15" x="2" y="7" rx="2" />',
    'plus': '<path d="M5 12h14" />\n  <path d="M12 5v14" />',
}


@register.simple_tag
def icon(name):
    body = ICONS.get(name)
    if not body:
        return ""
    return mark_safe(
        '<svg class="tv-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" '
        'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true">' + body + '</svg>'
    )
