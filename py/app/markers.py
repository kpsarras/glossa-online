"""Απόσπασμα από το app/algolab.py της έκδοσης Windows (tools/sync_core.py)."""
import re
import unicodedata
from dataclasses import dataclass


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn").upper()


_INPUT_RE = re.compile(r"^\s*!\s*ΕΙΣΟΔΟΣ\s*:\s*(.*)$")


_REGION_RE = re.compile(r"^\s*!\s*(ΤΑΞΙΝΟΜΗΜΕΝΟ|ΠΕΡΙΟΧΗ)\s*:\s*([^\[\s]+)\s*\[(.+?)\.\.(.+?)\]")


def auto_inputs(code: str) -> list[str] | None:
    """Οι τιμές της γραμμής «! Είσοδος: …» (ή None αν δεν υπάρχει)."""
    for line in code.splitlines():
        m = _INPUT_RE.match(_norm(line))
        if m:
            # οι τιμές από την αρχική γραμμή (χωρίς κεφαλαία/τόνους για τα κείμενα)
            raw = line.split(":", 1)[1]
            return [v.strip() for v in raw.split(",") if v.strip()]
    return None


@dataclass
class Region:
    kind: str     # "sorted" | "range"
    array: str    # κανονικοποιημένο όνομα
    lo: str
    hi: str


def regions(code: str) -> list[Region]:
    out = []
    for line in code.splitlines():
        m = _REGION_RE.match(_norm(line))
        if m:
            out.append(Region("sorted" if m.group(1) == "ΤΑΞΙΝΟΜΗΜΕΝΟ" else "range",
                              m.group(2), m.group(3).strip(), m.group(4).strip()))
    return out


def eval_bound(expr: str, frame) -> int | None:
    """Απλή αποτίμηση ορίων: αριθμοί, μεταβλητές/σταθερές, + και −."""
    by_name = {_norm(v.text): v for v in frame.vars.values()}
    total, sign = 0, 1
    for tok in re.findall(r"[+-]|[^\s+-]+", expr):
        if tok in "+-":
            sign = 1 if tok == "+" else -1
            continue
        if tok.isdigit():
            val = int(tok)
        else:
            var = by_name.get(_norm(tok))
            if var is None or var.dims or not isinstance(var.value, int) or isinstance(var.value, bool):
                return None
            val = var.value
        total += sign * val
        sign = 1
    return total
