"""Genererar appikonerna (PNG) utan externa bibliotek.  Kör: python tools/make_icons.py"""
import math, os, struct, zlib

NAVY = (20, 50, 74)
WHITE = (255, 255, 255)
RED = (229, 72, 60)
BLUE = (90, 160, 255)


def shade(x, y, s):
    """Returnerar färg för punkt (x, y) i en ruta 0..1."""
    # bakgrund
    col = NAVY
    # rör: framledning (röd) och retur (blå), horisontella
    if abs(y - 0.40) < 0.035 and 0.12 < x < 0.88:
        col = RED
    if abs(y - 0.70) < 0.035 and 0.12 < x < 0.88:
        col = BLUE
    # pump på framledningen
    cx, cy, r = 0.5, 0.40, 0.15
    d = math.hypot(x - cx, y - cy)
    if d < r:
        col = WHITE
        # triangel (öppen V) inuti pumpen
        ang = math.atan2(y - cy, x - cx)
        p1 = (cx + r * math.cos(math.radians(120)), cy + r * math.sin(math.radians(120)))
        p2 = (cx + r, cy)
        p3 = (cx + r * math.cos(math.radians(240)), cy + r * math.sin(math.radians(240)))
        for a, b in ((p1, p2), (p3, p2)):
            if seg_dist(x, y, a, b) < 0.018:
                col = NAVY
        if r - 0.025 < d:
            col = NAVY if d > r - 0.022 else col
    if r - 0.022 < d < r + 0.004:
        col = WHITE if d >= r else NAVY
    # förgreningspunkt på returen
    if math.hypot(x - 0.3, y - 0.70) < 0.05:
        col = BLUE
    if abs(x - 0.3) < 0.033 and 0.70 < y < 0.88:
        col = BLUE
    return col


def seg_dist(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def render(size, ss=3):
    rows = []
    for j in range(size):
        row = bytearray([0])
        for i in range(size):
            acc = [0, 0, 0]
            for sj in range(ss):
                for si in range(ss):
                    c = shade((i + (si + 0.5) / ss) / size, (j + (sj + 0.5) / ss) / size, size)
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]
            row += bytes(int(v / (ss * ss)) for v in acc)
        rows.append(bytes(row))
    return b''.join(rows)


def png(path, size):
    raw = render(size)
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
    data += chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(data)


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(__file__), '..', 'icons')
    os.makedirs(out, exist_ok=True)
    for name, size in (('icon-192.png', 192), ('icon-512.png', 512), ('apple-touch-icon.png', 180)):
        png(os.path.join(out, name), size)
        print('skrev', name)
