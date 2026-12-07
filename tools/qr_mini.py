"""Kleiner QR-Code-Erzeuger ohne Fremdpakete (Byte-Modus, Fehlerkorrektur M, Version 1-3).

Reicht fuer die Marker der Testbilder (Version 2) und die URL auf dem Startbild (Version 3).
get_matrix(text, version) liefert eine Liste von Zeilen mit True = dunkel, inklusive Ruhezone.
"""

# Version: (Datencodewoerter, Fehlerkorrektur-Codewoerter), Stufe M, je ein Block
_M = {1: (16, 10), 2: (28, 16), 3: (44, 26)}
_ALIGN = {1: [], 2: [6, 18], 3: [6, 22]}

_EXP = [0] * 512
_LOG = [0] * 256
_x = 1
for _i in range(255):
    _EXP[_i] = _x
    _LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _EXP[_i] = _EXP[_i - 255]


def _mul(a, b):
    return 0 if a == 0 or b == 0 else _EXP[_LOG[a] + _LOG[b]]


def _rs(data, n):
    gen = [1]
    for i in range(n):
        nxt = [0] * (len(gen) + 1)
        for j, c in enumerate(gen):
            nxt[j] ^= c
            nxt[j + 1] ^= _mul(c, _EXP[i])
        gen = nxt
    rem = list(data) + [0] * n
    for i in range(len(data)):
        f = rem[i]
        if f:
            for j in range(1, len(gen)):
                rem[i + j] ^= _mul(gen[j], f)
    return rem[len(data):]


def _codewords(text, version):
    data = text.encode("utf-8")
    ndata, nec = _M[version]
    bits = "0100" + format(len(data), "08b") + "".join(format(b, "08b") for b in data)
    cap = ndata * 8
    if len(bits) > cap:
        raise ValueError("Text zu lang fuer Version %d" % version)
    bits += "0" * min(4, cap - len(bits))
    bits += "0" * (-len(bits) % 8)
    cw = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    pad = [0xEC, 0x11]
    while len(cw) < ndata:
        cw.append(pad[(len(cw) - len(bits) // 8) % 2])
    return cw + _rs(cw, nec)


def _format_bits(mask):
    d = (0b00 << 3) | mask          # Stufe M = 00
    v = d << 10
    for i in range(14, 9, -1):
        if v & (1 << i):
            v ^= 0x537 << (i - 10)
    return ((d << 10) | v) ^ 0x5412


def _build(text, version, mask):
    n = 17 + 4 * version
    M = [[None] * n for _ in range(n)]

    def finder(r0, c0):
        for r in range(-1, 8):
            for c in range(-1, 8):
                rr, cc = r0 + r, c0 + c
                if 0 <= rr < n and 0 <= cc < n:
                    on = (0 <= r <= 6 and 0 <= c <= 6 and
                          (r in (0, 6) or c in (0, 6) or (2 <= r <= 4 and 2 <= c <= 4)))
                    M[rr][cc] = on
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0)
    for i in range(8, n - 8):
        M[6][i] = M[i][6] = (i % 2 == 0)
    pos = _ALIGN[version]
    for r in pos:
        for c in pos:
            if M[r][c] is not None:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    M[r + dr][c + dc] = max(abs(dr), abs(dc)) != 1
    M[4 * version + 9][8] = True       # dunkles Modul
    reserved = [[M[r][c] is not None for c in range(n)] for r in range(n)]
    for i in range(9):                  # Formatbereiche reservieren
        reserved[8][i] = reserved[i][8] = True
    for i in range(8):
        reserved[8][n - 1 - i] = reserved[n - 1 - i][8] = True

    bits = "".join(format(b, "08b") for b in _codewords(text, version))
    k = 0
    col = n - 1
    up = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(n - 1, -1, -1) if up else range(n)
        for r in rows:
            for c in (col, col - 1):
                if not reserved[r][c]:
                    b = k < len(bits) and bits[k] == "1"
                    k += 1
                    if _mask(mask, r, c):
                        b = not b
                    M[r][c] = b
        up = not up
        col -= 2

    f = _format_bits(mask)
    fb = [(f >> i) & 1 == 1 for i in range(15)]   # Bit 0 = niederwertigstes
    # erste Kopie um das obere linke Suchmuster
    coords1 = [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8), (7, 8),
               (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8)]
    # zweite Kopie unten links / oben rechts
    coords2 = [(n - 1, 8), (n - 2, 8), (n - 3, 8), (n - 4, 8), (n - 5, 8), (n - 6, 8), (n - 7, 8),
               (8, n - 8), (8, n - 7), (8, n - 6), (8, n - 5), (8, n - 4), (8, n - 3), (8, n - 2), (8, n - 1)]
    for i in range(15):
        bit = fb[14 - i]
        r, c = coords1[i]; M[r][c] = bit
        r, c = coords2[i]; M[r][c] = bit
    return M


def _mask(m, r, c):
    return [(r + c) % 2 == 0, r % 2 == 0, c % 3 == 0, (r + c) % 3 == 0,
            (r // 2 + c // 3) % 2 == 0, (r * c) % 2 + (r * c) % 3 == 0,
            ((r * c) % 2 + (r * c) % 3) % 2 == 0, ((r + c) % 2 + (r * c) % 3) % 2 == 0][m]


def _penalty(M):
    n = len(M)
    p = 0
    for lines in (M, [list(x) for x in zip(*M)]):
        for row in lines:
            run = 1
            for i in range(1, n):
                if row[i] == row[i - 1]:
                    run += 1
                else:
                    if run >= 5:
                        p += run - 2
                    run = 1
            if run >= 5:
                p += run - 2
    for r in range(n - 1):
        for c in range(n - 1):
            if M[r][c] == M[r + 1][c] == M[r][c + 1] == M[r + 1][c + 1]:
                p += 3
    dark = sum(sum(1 for v in row if v) for row in M)
    p += abs(dark * 20 // (n * n) - 10) * 10
    return p


def get_matrix(text, version, border=3):
    best = min((_build(text, version, m) for m in range(8)), key=_penalty)
    n = len(best)
    out = [[False] * (n + 2 * border) for _ in range(border)]
    for row in best:
        out.append([False] * border + [bool(v) for v in row] + [False] * border)
    out += [[False] * (n + 2 * border) for _ in range(border)]
    return out
