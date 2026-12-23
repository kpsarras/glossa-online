"""Όσα λίγα από το PySide6 χρειάζεται το app/flowchart.py, ώστε να τρέχει αυτούσιο στον browser.

Η «σκηνή» δεν ζωγραφίζει: μαζεύει σχήματα και κείμενα, και η σελίδα (js/flow.js) τα κάνει SVG.
"""
from types import SimpleNamespace

from app import colors

# (μέγεθος σε px, ύψος γραμμής, απόσταση της γραμμής βάσης από πάνω, πλάτος χαρακτήρα όταν δεν υπάρχει μέτρηση)
FONTS = {"mono": (13.33, 16, 12.5, 7.33), "label": (10.67, 14, 11, 7)}
measure = None                       # συνάρτηση του browser: (κείμενο, είδος γραμματοσειράς) -> πλάτος


class QFont:
    class StyleHint:
        Monospace = None

    def __init__(self, family, size):
        self.kind = "mono" if family == "Consolas" else "label"

    def setStyleHint(self, hint): pass

    def setBold(self, on): pass


class QFontMetricsF:
    def __init__(self, font):
        self.kind = font.kind

    def horizontalAdvance(self, text):
        return measure(text, self.kind) if measure else len(text) * FONTS[self.kind][3]

    def height(self):
        return FONTS[self.kind][1]


class QPointF(tuple):
    def __new__(cls, x, y):
        return tuple.__new__(cls, (x, y))


def QRectF(x, y, w, h):
    return x, y, w, h


def QPolygonF(points):
    return points


def QColor(name):
    return name


def QBrush(color):
    return color


def QPen(color, width=1):
    return color, width


class Qt:
    class CursorShape:
        PointingHandCursor = None


class QPainterPath:
    def __init__(self, start=None):
        self.d, self.points = "", []
        if start:
            self._to("M", start)

    def _to(self, command, p):
        self.points.append(p)
        self.d += f"{command}{p[0]:.2f} {p[1]:.2f}"

    def lineTo(self, p):
        self._to("L", p)

    def addPolygon(self, points):
        for i, p in enumerate(points):
            self._to("L" if i else "M", p)

    def addRect(self, r):
        x, y, w, h = r
        self.addPolygon([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
        self.d += "Z"

    def addRoundedRect(self, r, rx, ry):
        x, y, w, h = r
        self.points += [(x, y), (x + w, y + h)]
        arc = f"A{rx:.2f} {ry:.2f} 0 0 1 "
        self.d += (f"M{x + rx:.2f} {y:.2f}L{x + w - rx:.2f} {y:.2f}{arc}{x + w:.2f} {y + ry:.2f}"
                   f"L{x + w:.2f} {y + h - ry:.2f}{arc}{x + w - rx:.2f} {y + h:.2f}"
                   f"L{x + rx:.2f} {y + h:.2f}{arc}{x:.2f} {y + h - ry:.2f}L{x:.2f} {y + ry:.2f}{arc}{x + rx:.2f} {y:.2f}Z")


class Item:
    def __init__(self, data, points):
        self.data, self.points, self.z = data, points, 0

    def setZValue(self, z):
        self.z = z

    def setData(self, key, value):
        if key == 0:
            self.data["line"] = value

    def setToolTip(self, text): pass

    def setCursor(self, shape): pass

    # ---------- κείμενο ----------
    def setBrush(self, color):
        self.data["fill"] = color

    def boundingRect(self):
        return SimpleNamespace(width=lambda: self.data["w"])

    def setPos(self, x, y):
        size, height, base, _ = FONTS[self.data["font"]]
        self.data.update(x=round(x, 2), y=round(y + base, 2))
        self.points = [(x, y), (x + self.data["w"], y + height)]


class QGraphicsScene:
    def __init__(self):
        self.items = []

    def clear(self):
        self.items = []

    def _add(self, data, points):
        self.items.append(Item(data, points))
        return self.items[-1]

    def addPath(self, path, pen, brush="none"):
        return self._add({"d": path.d, "stroke": pen[0], "width": pen[1], "fill": brush}, path.points)

    def addPolygon(self, points, pen, brush):
        path = QPainterPath()
        path.addPolygon(points)
        path.d += "Z"
        return self.addPath(path, pen, brush)

    def addEllipse(self, x, y, w, h, pen, brush):
        path = QPainterPath()
        path.addRoundedRect((x, y, w, h), w / 2, h / 2)
        return self.addPath(path, pen, brush)

    def addLine(self, x1, y1, x2, y2, pen):
        path = QPainterPath((x1, y1))
        path.lineTo((x2, y2))
        return self.addPath(path, pen)

    def addSimpleText(self, text, font):
        return self._add({"text": text, "font": font.kind, "w": round(QFontMetricsF(font).horizontalAdvance(text), 2)}, [])

    def box(self, margin):
        xs = [p[0] for i in self.items for p in i.points]
        ys = [p[1] for i in self.items for p in i.points]
        return [round(v, 2) for v in (min(xs) - margin, min(ys) - margin,
                                      max(xs) - min(xs) + 2 * margin, max(ys) - min(ys) + 2 * margin)]


class theme:
    """Τα χρώματα του app/theme.py. Για εξαγωγή εικόνας είναι πάντα τα φωτεινά."""
    dark = False

    @staticmethod
    def is_dark():
        return theme.dark

    @staticmethod
    def ui():
        return colors.UI_DARK if theme.dark else colors.UI_LIGHT

    @staticmethod
    def shapes():
        return colors.SHAPES_DARK if theme.dark else colors.SHAPES_LIGHT
