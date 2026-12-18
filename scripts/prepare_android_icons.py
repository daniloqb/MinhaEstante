#!/usr/bin/env python3
"""Resize the official artwork deterministically; never draw a replacement logo.
Run with /usr/bin/python3 (Pillow). Outputs are Android resources and a Play PNG.
"""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageStat

ROOT = Path(__file__).resolve().parent.parent
LANCZOS = getattr(Image, 'Resampling', Image).LANCZOS
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def prepare(source: Path):
    artwork = Image.open(source).convert('RGBA')
    if artwork.width != artwork.height or artwork.width < 512:
        raise ValueError('Use the official square artwork, at least 512 × 512.')
    res = ROOT / 'android/app/src/main/res'
    # Brown from the artwork itself, behind the adaptive foreground's empty margins.
    edge = artwork.crop((0, 0, artwork.width, 1)).convert('RGB')
    background = tuple(round(value) for value in ImageStat.Stat(edge).mean)
    for density, scale in DENSITIES.items():
        folder = res / f'mipmap-{density}'
        folder.mkdir(parents=True, exist_ok=True)
        size = round(48 * scale)
        square = artwork.resize((size, size), LANCZOS)
        square.save(folder / 'ic_launcher.png', optimize=True)
        mask = Image.new('L', (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        circle = square.copy()
        circle.putalpha(mask.resize((size, size), LANCZOS))
        circle.save(folder / 'ic_launcher_round.png', optimize=True)
        # Whole source inside the central 66 dp of a 108 dp layer. No cropping.
        full, safe = round(108 * scale), round(66 * scale)
        foreground = Image.new('RGBA', (full, full), (0, 0, 0, 0))
        inner = artwork.resize((safe, safe), LANCZOS)
        # Feather only the empty brown perimeter so the square blends into its background.
        feather = max(1, round(4 * scale))
        alpha = Image.new('L', (safe, safe))
        alpha.putdata([round(255 * min(1, min(x, y, safe-1-x, safe-1-y) / feather))
                       for y in range(safe) for x in range(safe)])
        inner.putalpha(alpha)
        foreground.alpha_composite(inner, ((full-safe)//2, (full-safe)//2))
        foreground.save(folder / 'ic_launcher_foreground.png', optimize=True)
    (res / 'values/ic_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        f'    <color name="ic_launcher_background">#{background[0]:02X}{background[1]:02X}{background[2]:02X}</color>\n'
        '</resources>\n')
    # Retain the drawable compatibility resource, using the same official artwork.
    artwork.resize((192, 192), LANCZOS).save(res / 'drawable/ic_launcher.png', optimize=True)
    play = ROOT / 'resources/google-play/app-icon-512.png'
    play.parent.mkdir(parents=True, exist_ok=True)
    artwork.resize((512, 512), LANCZOS).save(play, optimize=True)
    if play.stat().st_size > 1024 * 1024:
        raise ValueError('The Play icon exceeds 1024 KB.')
    print(f'Official artwork: {source.relative_to(ROOT)}; Android densities: {len(DENSITIES)}; Play: {play.relative_to(ROOT)}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / 'public/app-icon.jpg')
    prepare(parser.parse_args().source.resolve())
