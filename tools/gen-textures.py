"""Безшовні фактури інтерфейсу: папір (накази, звіти) і темний горіх (рамка столу).

Запуск: python3 tools/gen-textures.py   (потрібні numpy і Pillow)
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "src/renderer/assets"
RNG = np.random.default_rng(1914)


def periodic_noise(h: int, w: int, scale_y: float, scale_x: float) -> np.ndarray:
    """Гладкий шум, що повторюється без шва: білий шум, розмитий гаусом у просторі Фур'є. Від -1 до 1."""
    fy = np.fft.fftfreq(h)[:, None] * scale_y
    fx = np.fft.fftfreq(w)[None, :] * scale_x
    spectrum = np.fft.fft2(RNG.standard_normal((h, w))) * np.exp(-2 * np.pi**2 * (fx**2 + fy**2))
    n = np.fft.ifft2(spectrum).real
    return n / np.abs(n).max()


def save(name: str, base: tuple[int, int, int], shade: np.ndarray, quality: int) -> None:
    rgb = np.array(base, float)[None, None, :] * (1 + shade[..., None])
    Image.fromarray(np.clip(rgb, 0, 255).round().astype(np.uint8)).save(OUT / name, quality=quality, method=6)


def paper() -> None:
    size = 384
    mottling = periodic_noise(size, size, 90, 90) * 0.012 + periodic_noise(size, size, 9, 9) * 0.012
    fibres = periodic_noise(size, size, 0.8, 6) * 0.022 + periodic_noise(size, size, 6, 0.8) * 0.018 + periodic_noise(size, size, 0.6, 0.6) * 0.02
    save("paper.webp", (224, 210, 174), mottling + fibres, 92)


def walnut() -> None:
    h, w = 256, 768
    warp = periodic_noise(h, w, 34, 150) * 9
    y = np.arange(h)[:, None] + warp
    rings = np.sin(2 * np.pi * y * 11 / h) * 0.10 + np.sin(2 * np.pi * y * 27 / h) * 0.05
    pores = periodic_noise(h, w, 0.7, 22) * 0.22
    save("walnut.webp", (46, 33, 22), rings + pores + periodic_noise(h, w, 40, 90) * 0.12, 78)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    paper()
    walnut()
