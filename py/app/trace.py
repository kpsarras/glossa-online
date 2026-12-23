"""Καταγραφή του πίνακα τιμών κατά την εκτέλεση.

Κάθε φορά που ο διερμηνευτής πάει να εκτελέσει νέα εντολή, συγκρίνουμε
τις τιμές των μεταβλητών με τις προηγούμενες. Ό,τι άλλαξε, μαζί με ό,τι
τυπώθηκε, γράφεται σε μια γραμμή του πίνακα τιμών, με τον αριθμό της
εντολής που το προκάλεσε — όπως ζητείται στις ασκήσεις των Πανελληνίων.
"""
from dataclasses import dataclass, field

from .glossa import format_value

OUTPUT_KEY = ("", "__ΕΞΟΔΟΣ__")
_MISSING = object()


@dataclass
class TraceRow:
    line: int
    changes: dict                     # key -> κείμενο της νέας τιμής
    state: dict = field(default_factory=dict)   # key -> τελευταία γνωστή τιμή (για «όλες οι τιμές»)


def value_text(v) -> str:
    return "–" if v is None else format_value(v)


ARRAY_TEXT_MAX = 200          # πόσες τιμές πίνακα δείχνουμε σε κείμενο (π.χ. 500×1000: μόνο οι πρώτες)
CHANGES_MAX = 40              # πόσες αλλαγές στοιχείων γράφουμε σε ένα κελί του πίνακα τιμών


def array_text(var) -> str:
    """Σύντομη εμφάνιση πίνακα: [3, 5, 8] ή γραμμές για 2Δ (μεγάλοι πίνακες: οι πρώτες τιμές και «…»)."""
    total = len(var.value)
    vals = [value_text(v) for v in var.value[:ARRAY_TEXT_MAX]]
    more = f" … ({total} στοιχεία)" if total > ARRAY_TEXT_MAX else ""
    if len(var.dims) == 1:
        return "[" + ", ".join(vals) + ("," + more if more else "") + "]"
    cols = var.dims[-1]
    rows = [", ".join(vals[i:i + cols]) for i in range(0, len(vals), cols)]
    return " | ".join(rows) + more


def unflatten(pos: int, dims: tuple) -> list[int]:
    idx = []
    for size in reversed(dims):
        idx.append(pos % size + 1)
        pos //= size
    return list(reversed(idx))


class TraceRecorder:
    MAX_ROWS = 2000

    def __init__(self, program):
        self.main_name = program.main.name
        self.columns: list[tuple] = []
        self.titles: dict[tuple, str] = {}
        self.rows: list[TraceRow] = []
        self.current: dict[tuple, str] = {}
        self.snapshots: dict = {}          # frame -> {όνομα: τιμή}
        self.pending_line: int | None = None
        self.pending_out: list[str] = []
        self.prev_frame = None
        self.truncated = False
        # Στήλες του κυρίως προγράμματος με τη σειρά δήλωσης
        for d in program.main.vars:
            self._column((program.main.name, d.name), d.text)

    def _column(self, key, title):
        if key not in self.titles:
            self.columns.append(key)
            self.titles[key] = title

    # ---------- γεγονότα από τον διερμηνευτή ----------
    def on_step(self, event, main_frame):
        if self.truncated:
            return
        self._close_pending(event.frame, main_frame)
        self.pending_line = event.line
        self.prev_frame = event.frame

    def on_output(self, text: str):
        if not self.truncated:
            self.pending_out.append(text)

    def finish(self, main_frame):
        if not self.truncated:
            self._close_pending(None, main_frame)

    # ---------- εσωτερικά ----------
    def _close_pending(self, cur_frame, main_frame):
        changes: dict = {}
        seen = []
        for f in (self.prev_frame, cur_frame, main_frame):
            if f is not None and all(f is not g for g in seen):
                seen.append(f)
                changes.update(self._diff(f))
        if self.pending_out:
            changes[OUTPUT_KEY] = " ".join(self.pending_out)
            self.pending_out = []
        if changes and self.pending_line is not None:
            self.current.update(changes)
            self.rows.append(TraceRow(self.pending_line, changes, dict(self.current)))
            if len(self.rows) >= self.MAX_ROWS:
                self.truncated = True
                self.snapshots.clear()
                self._stop_tracking(seen)

    @staticmethod
    def _stop_tracking(frames):
        """Ο πίνακας τιμών σταμάτησε: οι πίνακες δεν χρειάζεται πια να θυμούνται ποιες θέσεις γράφτηκαν."""
        for f in frames:
            for var in f.vars.values():
                var.dirty = None

    def _diff(self, frame) -> dict:
        block = frame.block
        snap = self.snapshots.setdefault(frame, {})
        out = {}
        for name, var in frame.vars.items():
            if var.is_const:
                continue
            key = (block.name, name)
            if var.dims:
                # σύγκριση ανά θέση (συντεταγμένες), ώστε να δουλεύει και όταν ο πίνακας μεγαλώνει (αλγόριθμοι)
                old_map = snap.get(name)
                dirty = var.dirty
                if old_map is not None and dirty is not None:
                    # γρήγορα: μόνο οι θέσεις που γράφτηκαν από την προηγούμενη φορά (ο διερμηνευτής τις κρατά)
                    changed = []
                    for pos in dirty:
                        v = var.value[pos]
                        k = tuple(unflatten(pos, var.dims))
                        if v is not None and old_map.get(k, _MISSING) != v:
                            changed.append(k)
                        if v is not None:
                            old_map[k] = v
                    dirty.clear()
                    changed.sort()
                else:
                    new_map = {tuple(unflatten(i, var.dims)): v for i, v in enumerate(var.value) if v is not None}
                    old_map = old_map or {}
                    changed = sorted(k for k in new_map if old_map.get(k, _MISSING) != new_map[k]) \
                        if new_map != old_map else []
                    snap[name] = new_map
                    var.dirty = set()
                if changed:
                    parts = [f"[{', '.join(map(str, k))}]←{value_text(snap[name][k])}" for k in changed[:CHANGES_MAX]]
                    if len(changed) > CHANGES_MAX:
                        parts.append(f"… (+{len(changed) - CHANGES_MAX})")
                    self._column(key, self._title(block, var))
                    out[key] = "  ".join(parts)
            else:
                old = snap.get(name, _MISSING)
                if var.value is not None and (old is _MISSING or old != var.value or type(old) is not type(var.value)):
                    self._column(key, self._title(block, var))
                    out[key] = value_text(var.value)
                snap[name] = var.value
        return out

    def _title(self, block, var) -> str:
        if block.name == self.main_name:
            return var.text
        if block.kind == "ΣΥΝΑΡΤΗΣΗ" and var.text == block.text:
            return f"{block.text} (τιμή)"
        return f"{var.text} ({block.text})"

    # ---------- εξαγωγή ----------
    def as_html(self, only_changes: bool = True) -> str:
        """Ο πίνακας τιμών ως πίνακας HTML (για επικόλληση σε Word/Excel με γραμμές και στήλες)."""
        import html as _h
        border = "border:0.5pt solid #BFBFBF"
        cell = f"{border}; padding:2pt 6pt; font-family:Calibri,Arial,sans-serif; font-size:11pt"
        head = ["Γραμμή"] + [self.titles[k] for k in self.columns] + ["Έξοδος"]
        out = ["<table border='1' cellspacing='0' cellpadding='4' "
               f"style='border-collapse:collapse; {border}'>",
               "<tr>" + "".join(f"<th style='{cell}; background:#F2F2F2; font-weight:bold; text-align:center'>"
                                f"{_h.escape(t)}</th>" for t in head) + "</tr>"]
        for r in self.rows:
            src = r.changes if only_changes else r.state
            cells = [str(r.line)] + [src.get(k, "") for k in self.columns] + [r.changes.get(OUTPUT_KEY, "")]
            out.append("<tr>" + "".join(
                f"<td style='{cell}; text-align:{'left' if i == len(cells) - 1 else 'center'}'>"
                f"{_h.escape(str(c)).replace(chr(10), '<br>') or '&nbsp;'}</td>"
                for i, c in enumerate(cells)) + "</tr>")
        out.append("</table>")
        return "<html><head><meta charset='utf-8'></head><body>" + "".join(out) + "</body></html>"

    def as_tsv(self, only_changes: bool = True) -> str:
        lines = ["\t".join(["Γραμμή"] + [self.titles[k] for k in self.columns] + ["Έξοδος"])]
        for r in self.rows:
            src = r.changes if only_changes else r.state
            cells = [str(r.line)] + [src.get(k, "") for k in self.columns] + [r.changes.get(OUTPUT_KEY, "")]
            lines.append("\t".join(cells))
        return "\n".join(lines)
