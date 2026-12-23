"""Απόσπασμα από το app/flowchart.py της έκδοσης Windows (tools/sync_core.py)."""
from qtlite import (QBrush, QColor, QFont, QFontMetricsF, QGraphicsScene, QPainterPath, QPen, QPointF,
                    QPolygonF, QRectF, Qt, theme)

from .glossa import ast as A
from .glossa.flowtext import SYMBOL, expr_text, target_text
from .keywords import alg_spell


GAP = 22          # κάθετη απόσταση ανάμεσα σε σχήματα


SIDE = 26         # απόσταση των γραμμών επιστροφής από το σώμα


JOIN = 18         # χώρος για το σημείο ένωσης πάνω από τους βρόχους


MAX_TEXT = 300    # μέγιστο πλάτος κειμένου πριν αναδιπλωθεί


HIGHLIGHT = "#FFD54F"


HIGHLIGHT_DARK = "#8A6D00"


def highlight_color() -> str:
    return HIGHLIGHT_DARK if theme.is_dark() else HIGHLIGHT


LABELS = {"yes": "ΝΑΙ", "no": "ΟΧΙ"}     # αλλάζουν από τις Ρυθμίσεις


LAYOUTS = ["ΑΛΗΘΗΣ δεξιά, ΨΕΥΔΗΣ αριστερά", "Κλασική (σώμα βρόχου προς τα κάτω)"]


LAYOUT = {"lr": True}


def set_layout(text: str):
    LAYOUT["lr"] = text != LAYOUTS[1]


def set_labels(text: str):
    """π.χ. «ΝΑΙ/ΟΧΙ», «ΑΛΗΘΗΣ/ΨΕΥΔΗΣ», «Α/Ψ»"""
    yes, _, no = text.partition("/")
    LABELS["yes"], LABELS["no"] = yes or "ΝΑΙ", no or "ΟΧΙ"


class Ctx:
    """Ό,τι χρειάζεται η σχεδίαση: σκηνή, γραμματοσειρά, χρώματα, αντιστοίχιση γραμμών."""

    def __init__(self, scene: QGraphicsScene, mono: bool):
        self.scene = scene
        self.mono = mono
        self.font = QFont("Consolas", 10)
        self.font.setStyleHint(QFont.StyleHint.Monospace)
        self.label_font = QFont("Segoe UI", 8)
        self.label_font.setBold(True)
        self.fm = QFontMetricsF(self.font)
        c = theme.ui()
        self.ink = "#000000" if mono else c["canvas_line"]
        self.text_color = "#000000" if mono else c["canvas_text"]
        self.label_color = "#000000" if mono else c["canvas_label"]
        self.line_pen = QPen(QColor(self.ink), 1.4)
        self.items_by_line: dict[int, list] = {}

    def colors(self, kind):
        if self.mono:
            return "#FFFFFF", "#000000"
        return theme.shapes()[kind]

    def wrap(self, text: str) -> list[str]:
        if self.fm.horizontalAdvance(text) <= MAX_TEXT:
            return [text]
        lines, cur = [], ""
        for word in text.split(" "):
            cand = f"{cur} {word}".strip()
            if self.fm.horizontalAdvance(cand) > MAX_TEXT and cur:
                lines.append(cur)
                cur = word
            else:
                cur = cand
        lines.append(cur)
        return lines

    def text_size(self, lines):
        w = max(self.fm.horizontalAdvance(l) for l in lines)
        h = self.fm.height() * len(lines)
        return w, h

    # ---------- βασικά σχέδια ----------
    def polyline(self, pts, arrow=True):
        path = QPainterPath(QPointF(*pts[0]))
        for p in pts[1:]:
            path.lineTo(QPointF(*p))
        self.scene.addPath(path, self.line_pen)
        if arrow and len(pts) >= 2:
            self.arrowhead(pts[-2], pts[-1])

    def arrowhead(self, a, b, size=7):
        (x1, y1), (x2, y2) = a, b
        dx, dy = x2 - x1, y2 - y1
        length = max((dx * dx + dy * dy) ** 0.5, 1e-6)
        ux, uy = dx / length, dy / length
        left = (x2 - ux * size - uy * size * 0.55, y2 - uy * size + ux * size * 0.55)
        right = (x2 - ux * size + uy * size * 0.55, y2 - uy * size - ux * size * 0.55)
        poly = QPolygonF([QPointF(x2, y2), QPointF(*left), QPointF(*right)])
        self.scene.addPolygon(poly, QPen(QColor(self.ink), 1), QBrush(QColor(self.ink)))

    def dot(self, x, y):
        self.scene.addEllipse(x - 3, y - 3, 6, 6, QPen(QColor(self.ink)), QBrush(QColor(self.ink)))

    def label(self, text, x, y, align="left"):
        item = self.scene.addSimpleText(text, self.label_font)
        item.setBrush(QBrush(QColor(self.label_color)))
        w = item.boundingRect().width()
        item.setPos(x - w if align == "right" else (x - w / 2 if align == "center" else x), y)

    def text(self, lines, cx, cy):
        lh = self.fm.height()
        top = cy - lh * len(lines) / 2
        for i, line in enumerate(lines):
            item = self.scene.addSimpleText(line, self.font)
            item.setBrush(QBrush(QColor(self.text_color)))
            item.setPos(cx - self.fm.horizontalAdvance(line) / 2, top + i * lh)
            item.setZValue(2)

    def shape(self, path: QPainterPath, kind: str, line: int | None, extra_lines=(), track=True):
        fill, border = self.colors(kind)
        item = self.scene.addPath(path, QPen(QColor(border), 1.6), QBrush(QColor(fill)))
        item.setZValue(1)
        if line:
            item.setData(0, line)
            item.setData(1, fill)
            item.setToolTip(f"Γραμμή {line} — κλικ για μετάβαση στον κώδικα")
            item.setCursor(Qt.CursorShape.PointingHandCursor)
            if track:
                for ln in (line, *extra_lines):
                    self.items_by_line.setdefault(ln, []).append(item)
        return item


class Frag:
    lw = rw = h = 0.0

    def draw(self, ctx: Ctx, x: float, y: float):
        raise NotImplementedError


class Box(Frag):
    """Ένα σχήμα: terminal (οβάλ), io (παραλληλόγραμμο), process, call."""

    def __init__(self, ctx: Ctx, kind: str, text: str | list, line: int | None, extra_lines=(), track=True):
        self.kind, self.line, self.extra_lines, self.track = kind, line, tuple(extra_lines), track
        raw = text if isinstance(text, list) else [text]
        self.lines = [w for t in raw for w in ctx.wrap(t)]
        tw, th = ctx.text_size(self.lines)
        pad_x = {"terminal": 22, "io": 30, "process": 14, "call": 24}[kind]
        self.w = max(tw + 2 * pad_x, 90)
        self.h = th + 14
        self.lw = self.rw = self.w / 2

    def draw(self, ctx, x, y):
        w, h, k = self.w, self.h, self.kind
        left, top = x - w / 2, y
        path = QPainterPath()
        if k == "terminal":
            path.addRoundedRect(QRectF(left, top, w, h), h / 2, h / 2)
        elif k == "io":
            s = 12
            path.addPolygon(QPolygonF([QPointF(left + s, top), QPointF(left + w, top),
                                       QPointF(left + w - s, top + h), QPointF(left, top + h),
                                       QPointF(left + s, top)]))
        else:
            path.addRect(QRectF(left, top, w, h))
        ctx.shape(path, k, self.line, self.extra_lines, self.track)
        if k == "call":   # διπλές κάθετες πλευρές: «προκαθορισμένη διαδικασία»
            fill, border = ctx.colors(k)
            pen = QPen(QColor(border), 1.2)
            for xx in (left + 8, left + w - 8):
                ctx.scene.addLine(xx, top, xx, top + h, pen).setZValue(2)
        ctx.text(self.lines, x, y + h / 2)


class Diamond:
    """Ο ρόμβος απόφασης (δεν είναι αυτόνομο κομμάτι· χρησιμοποιείται από τις δομές)."""

    def __init__(self, ctx: Ctx, text: str, line: int | None):
        self.lines = ctx.wrap(text)
        tw, th = ctx.text_size(self.lines)
        self.w = max(tw * 1.5 + 28, 110)
        self.h = max(th * 2.6 + 8, 50)
        self.line = line

    def draw(self, ctx, x, y):
        w, h = self.w, self.h
        path = QPainterPath()
        path.addPolygon(QPolygonF([QPointF(x, y), QPointF(x + w / 2, y + h / 2), QPointF(x, y + h),
                                   QPointF(x - w / 2, y + h / 2), QPointF(x, y)]))
        ctx.shape(path, "decision", self.line)
        ctx.text(self.lines, x, y + h / 2)


class Seq(Frag):
    def __init__(self, items: list[Frag]):
        self.items = items
        self.lw = max((f.lw for f in items), default=0)
        self.rw = max((f.rw for f in items), default=0)
        self.h = sum(f.h for f in items) + GAP * max(len(items) - 1, 0)

    def draw(self, ctx, x, y):
        for i, f in enumerate(self.items):
            if i > 0:
                ctx.polyline([(x, y - GAP), (x, y)])
            f.draw(ctx, x, y)
            y += f.h + GAP


class IfFrag(Frag):
    """Απόφαση με δύο κλάδους: ΝΑΙ δεξιά, ΟΧΙ αριστερά, ένωση από κάτω."""

    def __init__(self, ctx, cond_text, line, yes: Seq, no: Seq):
        self.d = Diamond(ctx, cond_text, line)
        self.yes, self.no = yes, no
        half = self.d.w / 2
        self.xr = max(half, yes.lw + GAP) if yes.items else half
        self.xl = max(half, no.rw + GAP) if no.items else half
        self.lw = max(self.xl + no.lw, half)
        self.rw = max(self.xr + yes.rw, half)
        self.h = self.d.h + GAP + max(yes.h, no.h) + GAP

    def draw(self, ctx, x, y):
        d = self.d
        d.draw(ctx, x, y)
        mid = y + d.h / 2
        y0 = y + d.h + GAP
        ym = y0 + max(self.yes.h, self.no.h) + GAP / 2
        for branch, bx, label, align in ((self.yes, x + self.xr, LABELS["yes"], "left"),
                                         (self.no, x - self.xl, LABELS["no"], "right")):
            vx = x + d.w / 2 if bx > x else x - d.w / 2
            off = 4 if bx > x else -4
            ctx.label(label, vx + off, mid - 16, align)
            if branch.items:
                ctx.polyline([(vx, mid), (bx, mid), (bx, y0)])
                branch.draw(ctx, bx, y0)
                ctx.polyline([(bx, y0 + branch.h), (bx, ym), (x, ym)], arrow=False)
            else:
                ctx.polyline([(vx, mid), (bx, mid), (bx, ym), (x, ym)], arrow=False)
        ctx.dot(x, ym)
        ctx.polyline([(x, ym), (x, y + self.h)], arrow=False)


class ChainFrag(Frag):
    """Πολλαπλή επιλογή (ΑΛΛΙΩΣ_ΑΝ / ΕΠΙΛΕΞΕ) σε κάθετο «καταρράκτη»:
    οι συνθήκες η μία κάτω από την άλλη (ΟΧΙ ↓), οι κλάδοι ΝΑΙ δεξιά,
    και μια κοινή γραμμή επιστροφής (ράγα) στα δεξιά που ενώνεται κάτω."""

    def __init__(self, ctx, cases: list, else_body: Seq):
        self.cases = [(Diamond(ctx, text, line), body) for text, line, body in cases]
        self.else_body = else_body
        maxhalf = max(d.w / 2 for d, _ in self.cases)
        self.col = maxhalf + GAP + max((b.lw for _, b in self.cases), default=0)
        self.rail = self.col + max((b.rw for _, b in self.cases), default=0) + SIDE
        # κάθετες θέσεις
        self.pos = []
        y = 0.0
        last_exit = 0.0
        for i, (d, body) in enumerate(self.cases):
            if i > 0:
                y = max(y, last_exit + GAP - d.h / 2)
            top_body = y + d.h / 2 + GAP
            exit_y = top_body + body.h + GAP / 2
            self.pos.append((y, top_body, exit_y))
            last_exit = exit_y
            y = y + d.h + GAP
        self.else_top = y
        self.merge = max(self.else_top + else_body.h, last_exit) + GAP / 2
        self.h = self.merge + GAP / 2
        self.lw = max(maxhalf, else_body.lw)
        self.rw = self.rail + 4

    def draw(self, ctx, x, y):
        xc, xr = x + self.col, x + self.rail
        for i, ((d, body), (dy, top_body, exit_y)) in enumerate(zip(self.cases, self.pos)):
            dy += y
            top_body += y
            exit_y += y
            if i > 0:
                prev_d, _ = self.cases[i - 1]
                prev_bottom = y + self.pos[i - 1][0] + prev_d.h
                ctx.polyline([(x, prev_bottom), (x, dy)])
                ctx.label(LABELS["no"], x + 5, prev_bottom + 2)
            d.draw(ctx, x, dy)
            mid = dy + d.h / 2
            ctx.label(LABELS["yes"], x + d.w / 2 + 4, mid - 16)
            ctx.polyline([(x + d.w / 2, mid), (xc, mid), (xc, top_body)])
            body.draw(ctx, xc, top_body)
            ctx.polyline([(xc, top_body + body.h), (xc, exit_y), (xr, exit_y)], arrow=False)
        # ΟΧΙ από την τελευταία συνθήκη → κλάδος ΑΛΛΙΩΣ (ή κατευθείαν στην ένωση)
        last_d = self.cases[-1][0]
        last_bottom = y + self.pos[-1][0] + last_d.h
        ctx.label(LABELS["no"], x + 5, last_bottom + 2)
        my = y + self.merge
        if self.else_body.items:
            ctx.polyline([(x, last_bottom), (x, y + self.else_top)])
            self.else_body.draw(ctx, x, y + self.else_top)
            ctx.polyline([(x, y + self.else_top + self.else_body.h), (x, my)], arrow=False)
        else:
            ctx.polyline([(x, last_bottom), (x, my)], arrow=False)
        first_exit = y + self.pos[0][2]
        ctx.polyline([(xr, first_exit), (xr, my), (x, my)], arrow=False)
        ctx.dot(x, my)
        ctx.polyline([(x, my), (x, y + self.h)], arrow=False)


class WhileFrag(Frag):
    """Βρόχος με έλεγχο στην αρχή (ΟΣΟ και ΓΙΑ): ΝΑΙ → σώμα, επιστροφή αριστερά, ΟΧΙ → έξοδος δεξιά."""

    def __init__(self, ctx, cond_text, line, body: Seq):
        self.d = Diamond(ctx, cond_text, line)
        self.body = body
        half = self.d.w / 2
        self.lr = LAYOUT["lr"]
        if self.lr:
            # ΑΛΗΘΗΣ → δεξιά στο σώμα, επιστροφή από δεξιά· ΨΕΥΔΗΣ → αριστερά, έξοδος κάτω
            self.bx = max(half + GAP / 2, body.lw + GAP / 2)
            self.rail = self.bx + body.rw + SIDE
            self.xl = half + SIDE
            self.lw, self.rw = self.xl + 4, self.rail + 4
            self.h = JOIN + self.d.h + body.h + 2 * GAP
            return
        self.xl = max(half, body.lw) + SIDE
        self.xr = max(half, body.rw) + SIDE
        self.lw, self.rw = self.xl, self.xr + 4
        self.h = JOIN + self.d.h + GAP + body.h + GAP + GAP

    def _draw_lr(self, ctx, x, y):
        d = self.d
        jy = y + JOIN / 2
        ctx.polyline([(x, y), (x, y + JOIN)])
        dy = y + JOIN
        d.draw(ctx, x, dy)
        mid = dy + d.h / 2
        bx = x + self.bx
        by = dy + d.h + GAP / 2
        ctx.label(LABELS["yes"], x + d.w / 2 + 4, mid - 16)
        ctx.polyline([(x + d.w / 2, mid), (bx, mid), (bx, by)])
        self.body.draw(ctx, bx, by)
        bend = by + self.body.h
        back = bend + GAP / 2
        rail = x + self.rail
        ctx.polyline([(bx, bend), (bx, back), (rail, back), (rail, jy), (x, jy)])
        ctx.dot(x, jy)
        ex = back + GAP / 2
        ctx.label(LABELS["no"], x - d.w / 2 - 4, mid - 16, "right")
        ctx.polyline([(x - d.w / 2, mid), (x - self.xl, mid), (x - self.xl, ex), (x, ex)], arrow=False)
        ctx.dot(x, ex)
        ctx.polyline([(x, ex), (x, y + self.h)], arrow=False)

    def draw(self, ctx, x, y):
        if self.lr:
            self._draw_lr(ctx, x, y)
            return
        d = self.d
        jy = y + JOIN / 2
        ctx.polyline([(x, y), (x, y + JOIN)])
        dy = y + JOIN
        d.draw(ctx, x, dy)
        mid = dy + d.h / 2
        by = dy + d.h + GAP
        ctx.label(LABELS["yes"], x + 5, dy + d.h + 2)
        ctx.polyline([(x, dy + d.h), (x, by)])
        self.body.draw(ctx, x, by)
        bend = by + self.body.h
        back = bend + GAP / 2
        ctx.polyline([(x, bend), (x, back), (x - self.xl, back), (x - self.xl, jy), (x, jy)])
        ctx.dot(x, jy)
        ex = y + self.h - GAP / 2
        ctx.label(LABELS["no"], x + d.w / 2 + 4, mid - 16)
        ctx.polyline([(x + d.w / 2, mid), (x + self.xr, mid), (x + self.xr, ex), (x, ex)], arrow=False)
        ctx.dot(x, ex)
        ctx.polyline([(x, ex), (x, y + self.h)], arrow=False)


class RepeatFrag(Frag):
    """ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ ... ΜΕΧΡΙΣ_ΟΤΟΥ: σώμα, μετά έλεγχος· ΟΧΙ → επανάληψη, ΝΑΙ → έξοδος."""

    def __init__(self, ctx, cond_text, line, body: Seq):
        self.d = Diamond(ctx, cond_text, line)
        self.body = body
        half = self.d.w / 2
        self.xl = max(half, body.lw) + SIDE
        self.lw = self.xl
        self.rw = max(half, body.rw)
        self.h = JOIN + body.h + GAP + self.d.h
        self.lr = LAYOUT["lr"]
        if self.lr:
            # ΨΕΥΔΗΣ → αριστερά, πίσω στην αρχή· ΑΛΗΘΗΣ → δεξιά και κάτω, έξοδος
            self.xr = half + GAP / 2
            self.rw = max(self.xr + 4, body.rw)
            self.h += GAP

    def draw(self, ctx, x, y):
        jy = y + JOIN / 2
        ctx.polyline([(x, y), (x, y + JOIN)])
        self.body.draw(ctx, x, y + JOIN)
        dy = y + JOIN + self.body.h + GAP
        ctx.polyline([(x, dy - GAP), (x, dy)])
        d = self.d
        d.draw(ctx, x, dy)
        mid = dy + d.h / 2
        ctx.label(LABELS["no"], x - d.w / 2 - 4, mid - 16, "right")
        ctx.polyline([(x - d.w / 2, mid), (x - self.xl, mid), (x - self.xl, jy), (x, jy)])
        ctx.dot(x, jy)
        if self.lr:
            ey = dy + d.h + GAP / 2
            ctx.label(LABELS["yes"], x + d.w / 2 + 4, mid - 16)
            ctx.polyline([(x + d.w / 2, mid), (x + self.xr, mid), (x + self.xr, ey), (x, ey)], arrow=False)
            ctx.dot(x, ey)
            ctx.polyline([(x, ey), (x, y + self.h)], arrow=False)
            return
        ctx.label(LABELS["yes"], x + 5, dy + d.h + 2)


class Builder:
    def __init__(self, ctx: Ctx, group: bool, algorithm: bool = False):
        self.ctx = ctx
        self.algorithm = algorithm
        self.group = group   # ομαδοποίηση διαδοχικών εκχωρήσεων σε ένα ορθογώνιο

    def block(self, block: A.Block) -> Seq:
        c = self.ctx
        if block.kind in ("ΠΡΟΓΡΑΜΜΑ", "ΑΛΓΟΡΙΘΜΟΣ"):
            start, end = "ΑΡΧΗ", "ΤΕΛΟΣ"
        else:
            params = ", ".join(t for _, t in block.params)
            start = f"ΑΡΧΗ {block.text}({params})"
            end = "ΤΕΛΟΣ" if block.kind == "ΔΙΑΔΙΚΑΣΙΑ" else f"ΤΕΛΟΣ (επιστροφή {block.text})"
        if self.algorithm:
            start, end = start.replace("ΑΡΧΗ", "Αρχή"), end.replace("ΤΕΛΟΣ", "Τέλος")
        items = [Box(c, "terminal", start, block.line)]
        items += self.stmts(block.body).items
        items.append(Box(c, "terminal", end, block.end_line))
        return Seq(items)

    def stmts(self, stmts) -> Seq:
        out: list[Frag] = []
        pending: list[tuple[str, int]] = []

        def flush():
            if pending:
                # όλες οι γραμμές της ομάδας αντιστοιχούν στο ίδιο ορθογώνιο
                out.append(Box(self.ctx, "process", [t for t, _ in pending], pending[0][1],
                               extra_lines=[ln for _, ln in pending[1:]]))
                pending.clear()

        for s in stmts:
            if isinstance(s, A.Assign):
                text = f"{target_text(s.target)} ← {expr_text(s.expr)}"
                if self.group:
                    pending.append((text, s.line))
                    continue
                out.append(Box(self.ctx, "process", text, s.line))
                continue
            flush()
            out.append(self.stmt(s))
        flush()
        return Seq(out)

    def stmt(self, s) -> Frag:
        c = self.ctx
        t = type(s)
        if t is A.Write:
            word = {"ΑΠΟΤΕΛΕΣΜΑΤΑ": "ΕΜΦΑΝΙΣΕ"}.get(s.word, s.word)
            return Box(c, "io", self.spell(f"{word} ") + ", ".join(expr_text(e) for e in s.items), s.line)
        if t is A.Read:
            word = "ΔΙΑΒΑΣΕ" if s.word == "ΔΕΔΟΜΕΝΑ" else s.word
            return Box(c, "io", self.spell(f"{word} ") + ", ".join(target_text(x) for x in s.targets), s.line)
        if t is A.Goto:          # GOTO (επίδειξη): το άλμα γράφεται μέσα στο σχήμα
            return Box(c, "process", f"ΠΗΓΑΙΝΕ_ΣΤΗΝ {s.label}", s.line)
        if t is A.Label:
            return Box(c, "process", f"{s.name}:", s.line)
        if t is A.Swap:
            return Box(c, "process", self.spell("ΑΝΤΙΜΕΤΑΘΕΣΕ ") + f"{target_text(s.a)}, {target_text(s.b)}", s.line)
        if t is A.CallProc:
            return Box(c, "call", self.spell("ΚΑΛΕΣΕ ") + f"{s.text}({', '.join(expr_text(a) for a in s.args)})", s.line)
        if t is A.If:
            return self.if_chain(s.branches, s.else_body)
        if t is A.Select:
            return self.select(s)
        if t is A.While:
            return WhileFrag(c, expr_text(s.cond), s.line, self.stmts(s.body))
        if t is A.Repeat:
            return RepeatFrag(c, expr_text(s.cond), s.end_line, self.stmts(s.body))
        if t is A.For:
            return self.for_loop(s)
        return Box(c, "process", "?", getattr(s, "line", None))

    def spell(self, text: str) -> str:
        return alg_spell(text) if self.algorithm else text

    def if_chain(self, branches, else_body) -> Frag:
        no = self.stmts(else_body) if else_body else Seq([])
        if len(branches) == 1:
            cond, body, line = branches[0]
            return IfFrag(self.ctx, expr_text(cond), line, self.stmts(body), no)
        cases = [(expr_text(c), line, self.stmts(b)) for c, b, line in branches]
        return self._chain(cases, no)

    def _chain(self, cases, else_body) -> Frag:
        """ΑΛΛΙΩΣ_ΑΝ / ΕΠΙΛΕΞΕ: «καταρράκτης» (κλασική) ή εμφωλευμένα Αν στον κλάδο ΨΕΥΔΗΣ (αριστερά)."""
        if not LAYOUT["lr"]:
            return ChainFrag(self.ctx, cases, else_body)
        node = else_body
        for text, line, body in reversed(cases):
            node = Seq([IfFrag(self.ctx, text, line, body, node)])
        return node.items[0]

    def select(self, s: A.Select) -> Frag:
        sel = expr_text(s.expr, 5)

        def cond_of(case):
            parts = []
            for item in case.items:
                if item[0] == "eq":
                    parts.append(f"{sel} = {expr_text(item[1])}")
                elif item[0] == "range":
                    parts.append(f"{expr_text(item[1])} ≤ {sel} ≤ {expr_text(item[2])}")
                else:
                    parts.append(f"{sel} {SYMBOL.get(item[1], item[1])} {expr_text(item[2])}")
            return " Η ".join(parts)

        cases = [(cond_of(c), c.line, self.stmts(c.body)) for c in s.cases if c.items is not None]
        others = [c for c in s.cases if c.items is None]
        else_body = self.stmts(others[0].body) if others else Seq([])
        if not cases:
            return else_body
        if len(cases) == 1:
            text, line, body = cases[0]
            return IfFrag(self.ctx, text, line, body, else_body)
        return self._chain(cases, else_body)

    def for_loop(self, s: A.For) -> Frag:
        c = self.ctx
        v = expr_text(s.var)
        step = s.step
        negative = isinstance(step, A.Unary) and step.op == "-" or (isinstance(step, A.Num) and step.value < 0)
        # αρχική τιμή και αύξηση: κλικ → γραμμή ΓΙΑ, αλλά στο βήμα-βήμα φωτίζεται μόνο ο έλεγχος
        init = Box(c, "process", f"{v} ← {expr_text(s.start)}", s.line, track=False)
        cond = f"{v} {'≥' if negative else '≤'} {expr_text(s.end)}"
        if step is None:
            inc_text = f"{v} ← {v} + 1"
        elif negative:
            inc_text = f"{v} ← {v} - {expr_text(step.operand if isinstance(step, A.Unary) else A.Num(-step.value, 0))}"
        else:
            inc_text = f"{v} ← {v} + {expr_text(step, 5)}"
        body = self.stmts(s.body)
        body = Seq(body.items + [Box(c, "process", inc_text, s.line, track=False)])
        return Seq([init, WhileFrag(c, cond, s.line, body)])


def render(scene: QGraphicsScene, block: A.Block, group: bool = True, mono: bool = False,
           algorithm: bool = False) -> Ctx:
    """Σχεδιάζει το διάγραμμα ροής ενός τμήματος στη σκηνή. Επιστρέφει το Ctx (για τον φωτισμό)."""
    scene.clear()
    ctx = Ctx(scene, mono)
    frag = Builder(ctx, group, algorithm).block(block)
    frag.draw(ctx, frag.lw + 30, 20)
    return ctx
