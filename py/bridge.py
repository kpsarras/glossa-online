"""Γέφυρα ανάμεσα στη σελίδα και τον διερμηνευτή (ό,τι κάνει στα Windows το app/window/execution.py).

Τρέχει μέσα σε Web Worker (js/worker.js). Ο φάκελος app/ έρχεται αυτούσιος από την έκδοση Windows
(tools/sync_core.py)· ό,τι χρειάζεται μόνο η online έκδοση γράφεται εδώ. Κάθε συνάρτηση επιστρέφει JSON.
"""
import dataclasses
import json
import random
import re
import sys
import time

import qtlite
from app import flowchart, keywords, lab
from app.arrays import ArrayInsight, changed_positions
from app.coach import find_tips
from app.glossa import (GlossaError, GlossaRuntimeError, InputRequest, Interpreter, OutputEvent, StepEvent,
                        analyze, interpreter, parse)
from app.glossa import ast as A
from app.glossa.analyzer import Diagnostic
from app.markers import _norm, auto_inputs, eval_bound, regions
from app.trace import OUTPUT_KEY, TraceRecorder, array_text, value_text
from randspec import RandomSpec, suggestion

sys.set_int_max_str_digits(0)         # π.χ. ΓΡΑΨΕ με πολύ μεγάλο παραγοντικό
sys.setrecursionlimit(20000)          # όπως στο main.py των Windows (αναδρομικές συναρτήσεις)

RANDOM_INPUT_LIMIT = 2000
OUTPUT_PAUSE = 10_000                 # τόσες γραμμές εξόδου: παύση, μάλλον ατέρμονος βρόχος (με «Συνέχεια» δεκαπλασιάζεται)
VALUES_SHOWN = 6                      # πόσες μεταβλητές αναφέρει ένα λάθος εκτέλεσης
CELLS_1D = 300                        # πόσα κελιά πίνακα στέλνουμε στη σελίδα (μεγαλύτεροι: «παράθυρο»)
ROWS_2D, COLS_2D = 60, 30
TYPE_NAMES = {"ΑΚΕΡΑΙΑ": "Ακέραια", "ΠΡΑΓΜΑΤΙΚΗ": "Πραγματική", "ΧΑΡΑΚΤΗΡΑΣ": "Χαρακτήρας", "ΛΟΓΙΚΗ": "Λογική"}


def _n(count, one, many):
    return f"{count} {one if count == 1 else many}"


def _window(size, limit, active):
    """Ποιες θέσεις δείχνουμε όταν ο πίνακας δεν χωρά: από την αρχή, ή γύρω από το ενεργό στοιχείο."""
    if size <= limit:
        return 0, size
    lo = 0 if active is None or active < limit else active - limit // 2
    lo = min(lo, size - limit)
    return lo, lo + limit


def _finite(v):
    """Αριθμός για τις ράβδους (το JSON δεν έχει άπειρο ούτε τεράστιους ακεραίους)."""
    return float(v) if interpreter.is_number(v) and abs(v) < 1e300 else None


def _names(node, line):
    """Οι μεταβλητές (Name, Index) μιας εντολής στη γραμμή line, χωρίς το σώμα της (εντολές μέσα σε ΑΝ, βρόχους κ.λπ.)."""
    if isinstance(node, (list, tuple)):
        for x in node:
            yield from _names(x, line)
    elif dataclasses.is_dataclass(node):
        if isinstance(node, (A.Name, A.Index)) and node.line == line:
            yield node
        if isinstance(node, A.Assign) or isinstance(node, A.Read):       # ο στόχος δεν διαβάζεται, μόνο οι δείκτες του
            targets = [node.target] if isinstance(node, A.Assign) else node.targets
            yield from _names([t.indices for t in targets if isinstance(t, A.Index)], line)
            yield from _names(getattr(node, "expr", None), line)
            return
        if isinstance(node, A.If):
            yield from _names([cond for cond, _, _ in node.branches], line)
            return
        for f in dataclasses.fields(node):
            if f.name not in ("body", "else_body"):
                yield from _names(getattr(node, f.name), line)


def _divisors(node):
    """Οι διαιρέτες που είναι σκέτη μεταβλητή."""
    if isinstance(node, (list, tuple)):
        for x in node:
            yield from _divisors(x)
    elif dataclasses.is_dataclass(node):
        if isinstance(node, A.Binary) and node.op in ("/", "DIV", "MOD") and isinstance(node.right, A.Name):
            yield node.right
        for f in dataclasses.fields(node):
            if f.name not in ("body", "else_body"):
                yield from _divisors(getattr(node, f.name))


def _loops(stmts, line):
    """Οι επαναλήψεις που περιέχουν τη γραμμή, από έξω προς τα μέσα."""
    if isinstance(stmts, (list, tuple)):
        for x in stmts:
            yield from _loops(x, line)
    elif dataclasses.is_dataclass(stmts):
        if isinstance(stmts, (A.For, A.While, A.Repeat)) and stmts.line <= line <= stmts.end_line:
            yield stmts
        for name in ("branches", "else_body", "cases", "body"):
            yield from _loops(getattr(stmts, name, None), line)


class Session:
    def __init__(self):
        self.show_warnings = True
        self.runner = None
        self.interp = None

    # ---------- ρυθμίσεις ----------
    def configure(self, options: str):
        o = json.loads(options)
        self.show_warnings = o.get("warnings", True)
        interpreter.set_decimals(o.get("decimals", -1))
        keywords.set_goto(o.get("goto", False))
        keywords.set_fold_names(o.get("foldLatin", False))
        flowchart.set_labels(o.get("flowLabels", "ΝΑΙ/ΟΧΙ"))
        flowchart.set_layout(flowchart.LAYOUTS[o.get("flowLayout") == "classic"])

    # ---------- έλεγχος ----------
    def _check(self, code, for_run):
        """(πρόγραμμα ή None, γραμμές Οθόνης, επισημάνσεις για τον επεξεργαστή)."""
        self.source = code.split("\n")
        try:
            program = parse(code)
        except GlossaError as e:
            return None, self._error(e), [self._mark(e.line, "error", e.message)]
        except RecursionError:
            e = GlossaError("Η έκφραση είναι υπερβολικά σύνθετη.")
            return None, self._error(e), []
        diags = [d for d in analyze(program) if self.show_warnings or d.severity == "error"]
        self.spec = RandomSpec(code, program)
        if self.show_warnings:
            diags += [Diagnostic(line, "warning", message) for line, message in self.spec.problems]
        errors = [d for d in diags if d.severity == "error"]
        warnings = [d for d in diags if d.severity == "warning"]
        out = []
        counted = _n(len(warnings), "προειδοποίηση", "προειδοποιήσεις")
        if errors:
            out.append([f"Βρέθηκαν {_n(len(errors), 'λάθος', 'λάθη')} και {counted}. Διόρθωσε τα λάθη για να μπορέσει "
                        f"να εκτελεστεί το πρόγραμμα.", "error", True])
        elif not for_run:
            out.append([f"✓ Δεν βρέθηκαν λάθη{f' ({counted})' if warnings else ''}.", "ok", True])
        for d in errors + warnings:
            out += self._diagnostic(d.severity, "Λάθος" if d.severity == "error" else "Προειδοποίηση", d.line, d.message)
        if not errors and self.show_warnings:
            for t in find_tips(program, strong_only=True):
                out += self._diagnostic("info", "🧠 Μήπως…", t.line, t.message)
        return (None if errors else program), out, [self._mark(d.line, d.severity, d.message) for d in diags]

    @staticmethod
    def _mark(line, severity, message):
        return {"line": line, "severity": severity, "message": message}

    def _diagnostic(self, severity, title, line, message):
        icon = {"error": "✖", "warning": "⚠"}.get(severity, "")
        out = [[f"{icon} {title}{f' — γραμμή {line}' if line else ''}".strip(), severity, True]]
        if line and line <= len(self.source) and self.source[line - 1].strip():
            out.append([f"    {line:>3} │ {self.source[line - 1].strip()}", "code", False])
        out.append([f"    {message}", "normal", False])
        return out

    def _error(self, e):
        return self._diagnostic("error", e.kind, e.line, e.message)

    def check(self, code):
        program, out, marks = self._check(code, False)
        return json.dumps({"ok": program is not None, "out": out, "marks": marks})

    def random_line(self, code):
        try:
            return json.dumps(suggestion(code, parse(code)))
        except (GlossaError, RecursionError):
            return json.dumps({"error": True})

    # ---------- διάγραμμα ροής ----------
    def set_measure(self, function):
        qtlite.measure = function

    def flow(self, code, group=True, mono=False, dark=False):
        """Ένα διάγραμμα για το πρόγραμμα και ένα για κάθε υποπρόγραμμα. Δεν επηρεάζει εκτέλεση που βρίσκεται σε εξέλιξη."""
        qtlite.theme.dark = dark
        try:
            program = parse(code)
            blocks = [program.main, *program.subprograms.values()]
            return json.dumps({"blocks": [self._flow(b, program, group, mono) for b in blocks],
                               "highlight": flowchart.highlight_color()})
        except GlossaError as e:
            return json.dumps({"error": e.message, "line": e.line})
        except RecursionError:
            return json.dumps({"error": "Το πρόγραμμα είναι υπερβολικά σύνθετο για διάγραμμα.", "line": None})

    @staticmethod
    def _flow(block, program, group, mono):
        scene = qtlite.QGraphicsScene()
        ctx = flowchart.render(scene, block, group, mono, program.algorithm)
        for line, items in ctx.items_by_line.items():
            for item in items:
                item.data.setdefault("lines", []).append(line)
        if block is program.main:
            kind = "Αλγόριθμος" if program.algorithm else "ΠΡΟΓΡΑΜΜΑ"
        else:
            kind = keywords.BLOCK_NAMES[block.kind][0].capitalize() if program.algorithm else block.kind
        return {"title": f"{kind} {block.text}", "name": block.text, "from": block.line, "to": block.end_line or block.line,
                "box": scene.box(20), "items": [i.data for i in sorted(scene.items, key=lambda i: i.z)]}

    # ---------- AlgoLab ----------
    def lab(self, action, options="{}"):
        """Βιβλιοθήκη αλγορίθμων, νέα δεδομένα, σύγκριση. Δεν επηρεάζει εκτέλεση που βρίσκεται σε εξέλιξη."""
        try:
            return json.dumps(getattr(self, "_lab_" + action)(**json.loads(options)))
        except GlossaError as e:
            return json.dumps({"error": e.message})

    @staticmethod
    def _lab_library():
        def info(a):
            return {"id": a.id, "title": a.title, "kind": a.kind, "icon": lab.KIND_ICON.get(a.kind, "•"), "about": a.about,
                    "note": a.sorted_note, "data": not a.needs_sorted and a.id != "rows2d"}
        return {"groups": [{"title": g, "ids": ids} for g, ids in lab.LIBRARY_GROUPS], "algos": [info(a) for a in lab.ALGOS],
                "kinds": lab.DATA_KINDS, "keys": lab.KEY_MODES, "metrics": lab.METRICS}

    @staticmethod
    def _lab_code(algo, n, kind, key):
        a = lab.ALGO_BY_ID[algo]
        return {"code": a.code(n, lab.make_inputs(a, n, kind, key, random.Random()))}

    @staticmethod
    def _lab_data(code, kind, key):
        """Νέες τιμές στη γραμμή «! Είσοδος». Ο αλγόριθμος και το Ν διαβάζονται από τον ίδιο τον κώδικα, ώστε να μην αλλάξει
        ποτέ ένα πρόγραμμα που δεν ήρθε από το AlgoLab. None: δεν είναι δικό του."""
        lines = [line.strip() for line in code.split("\n")]
        a = next((a for a in lab.ALGOS if f"! {a.title} — AlgoLab" in lines), None)
        n = next((int(m[1]) for m in (re.fullmatch(r"Ν\s*=\s*(\d{1,4})", line) for line in lines) if m), 0)
        if a is None or not n or auto_inputs(code) is None:
            return {"code": None}
        return {"code": lab.set_auto_inputs(code, lab.make_inputs(a, n, kind, key, random.Random()))}

    @staticmethod
    def _lab_measure(algo, n, kind):
        """Μετρήσεις ενός αλγορίθμου, στα ίδια δεδομένα με τους άλλους (όπως το CompareDialog.run των Windows)."""
        a, rng = lab.ALGO_BY_ID[algo], random.Random(1000 + n)
        data = lab.make_data(n, kind, rng)
        if a.kind == "sort":
            return lab.measure(a.code(n, data), data)
        keys, data = [rng.choice(data) for _ in range(10)], sorted(data)
        runs = [lab.measure(a.code(n, data + [k]), data + [k]) for k in keys]
        return {m: round(sum(r[m] for r in runs) / len(runs), 1) for m in runs[0]}

    # ---------- εκτέλεση ----------
    def start(self, code, random_inputs=False):
        self.close()
        program, out, marks = self._check(code, True)
        if program is None:
            return json.dumps({"ok": False, "out": out, "marks": marks})
        self.interp = Interpreter(program)
        self.runner = self.interp.run()
        self.recorder = TraceRecorder(program)
        self.trace_sent = 0
        self.insight = ArrayInsight(program)
        self.regions = regions(code)
        self.prev_arrays = {}
        self.event = None
        self.pending = None
        self.asking = None
        self.random_count = 0
        self.run_spec = self.spec          # ο «Έλεγχος» στη μέση της εκτέλεσης δεν την αλλάζει
        self.printed, self.output_pause = 0, OUTPUT_PAUSE
        self.endless = [m for m in marks if "ατέρμονος" in m["message"] or "δεν θα τελειώσει" in m["message"]]
        self.queue = auto_inputs(code) or []
        self.random = random_inputs and not self.queue
        out.append([f"▶ Εκτέλεση: {program.main.text}", "info", True])
        if self.random:
            out.append(["🎲 Οι ΔΙΑΒΑΣΕ παίρνουν τυχαίες τιμές.", "info", False])
        if self.queue:
            out.append([f"Οι ΔΙΑΒΑΣΕ παίρνουν αυτόματα {len(self.queue)} τιμές από τη γραμμή «! Είσοδος».", "info", False])
        blocks = [program.main, *program.subprograms.values()]
        arrays = any(d.dims for b in blocks for d in b.vars) or bool(self.insight.index_vars)
        return json.dumps({"ok": True, "out": out, "marks": marks, "arrays": arrays})

    def give(self, value, all_random=False):
        """Η τιμή που έδωσε ο χρήστης στη ΔΙΑΒΑΣΕ που περιμένει."""
        self.pending, self.asking = value, None
        if all_random:
            self.random, self.random_count = True, 0

    def advance(self, max_steps, ms, breakpoints, run_to=0):
        """Προχωρά έως max_steps εντολές ή ms χιλιοστά. state: step, break, input, flood (πάρα πολλή έξοδος), done, error."""
        out, steps = [], 0
        bps = set(breakpoints)
        end = time.monotonic() + ms / 1000
        state, extra = "step", {}
        try:
            while True:
                event = self.runner.send(self.pending)
                self.pending = None
                if isinstance(event, StepEvent):
                    self.recorder.on_step(event, self.interp.main_frame)
                    self.event = event
                    steps += 1
                    if event.line in bps:
                        out.append([f"● Σημείο διακοπής στη γραμμή {event.line} — F5 για συνέχεια", "info", False])
                        state = "break"
                        break
                    if run_to and event.line == run_to:
                        out.append([f"▸ Έφτασε στη γραμμή {event.line} (κέρσορας) — F5 για συνέχεια", "info", False])
                        state = "break"
                        break
                    if steps >= max_steps or (steps % 64 == 0 and time.monotonic() > end):
                        break
                elif isinstance(event, OutputEvent):
                    out.append([event.text, "normal", False])
                    self.recorder.on_output(event.text)
                    self.printed += 1
                    if self.printed >= self.output_pause:
                        state, extra = "flood", {"loop": self._loop()}
                        self.output_pause *= 10
                        break
                elif isinstance(event, InputRequest):
                    value = self._automatic(event, out)
                    if value is None:
                        self.asking = event
                        state, extra = "input", {"ask": {"name": event.name, "type": event.vtype, "line": event.line}}
                        break
                    self.pending = value
        except StopIteration:
            state = "done"
            out.append(["✓ Το πρόγραμμα ολοκληρώθηκε.", "ok", False])
        except (GlossaError, RecursionError, OverflowError) as e:
            if isinstance(e, RecursionError):
                e = GlossaRuntimeError("Πάρα πολλές εμφωλευμένες κλήσεις (μάλλον ατέρμονη αναδρομή).")
            elif isinstance(e, OverflowError):
                e = GlossaRuntimeError("Ο αριθμός είναι πολύ μεγάλος.", self.event.line if self.event else None)
            state, extra = "error", {"marks": [self._mark(e.line, "error", e.message)]}
            out += self._error(e) + self._values(e)
        if state in ("done", "error"):
            self._finish()
        return json.dumps({"state": state, "out": out, "line": self.event.line if self.event else None, **extra})

    def _loop(self):
        """Σε ποια επανάληψη βρίσκεται η εκτέλεση: {printed, line, text}. line: None αν δεν είναι μέσα σε επανάληψη."""
        loops = list(_loops(self.event.frame.block.body, self.event.line))       # μόνο στο τμήμα που τρέχει τώρα
        warned = next((m for m in self.endless for s in loops if s.line <= m["line"] <= s.end_line), None)
        if warned:
            return {"printed": self.printed, "line": warned["line"], "text": warned["message"]}
        # οι ΓΙΑ τελειώνουν πάντα: πιο πιθανή είναι η πιο κοντινή ΟΣΟ ή ΜΕΧΡΙΣ_ΟΤΟΥ
        loop = next((s for s in reversed(loops) if not isinstance(s, A.For)), loops[-1] if loops else None)
        text = "" if loop is None or isinstance(loop, A.For) else "Έλεγξε αν η συνθήκη της επανάληψης μπορεί να αλλάξει κάποια στιγμή."
        return {"printed": self.printed, "line": loop.line if loop else None, "text": text}

    def loop(self):
        """Το ίδιο, για πρόγραμμα που τρέχει πολλή ώρα χωρίς να γράφει."""
        return json.dumps(self._loop() if self.runner is not None and self.event else {"line": None, "text": "", "printed": 0})

    def _values(self, e):
        """Με ποιες τιμές έγινε το λάθος: «Εδώ: Σ = 36, πλ = 0.»"""
        frame = stmt = None
        tb = e.__traceback__
        while tb:                                          # η πιο εσωτερική εντολή που εκτελούσε ο διερμηνευτής
            if tb.tb_frame.f_code is Interpreter.exec.__code__:
                frame, stmt = tb.tb_frame.f_locals["frame"], tb.tb_frame.f_locals["s"]
            tb = tb.tb_next
        if frame is None or not e.line:
            return []
        shown = {}
        for n in _names(stmt, e.line):
            var = frame.vars.get(n.name)
            if var is None or var.dims or var.value is None:
                continue                                   # για όποια δεν έχει τιμή το λέει ήδη το μήνυμα
            text = value_text(var.value)
            if isinstance(var.value, str):
                text = f"'{text}'"
            shown.setdefault(var.text, text if len(text) <= 40 else text[:40] + "…")
        if not shown:
            return []
        text = "    Εδώ: " + ", ".join(f"{n} = {v}" for n, v in list(shown.items())[:VALUES_SHOWN]) + "."
        zero = next((n.name for n in _divisors(stmt) if n.line == e.line and n.name in frame.vars
                     and frame.vars[n.name].value == 0), None) if "με το μηδέν" in e.message else None
        if zero and not self.recorder.truncated:
            row = next((r for r in reversed(self.recorder.rows) if (frame.block.name, zero) in r.changes), None)
            if row and not frame.vars[zero].is_const:
                text += f" Η τιμή {frame.vars[zero].text} = 0 μένει ίδια από τη γραμμή {row.line}."
        return [[text, "info", False]]

    def _automatic(self, event, out):
        if self.queue:
            value = self.queue.pop(0)
            out.append([f"{event.name} ← {value}", "input", False])
            return value
        if self.random:
            self.random_count += 1
            if self.random_count > RANDOM_INPUT_LIMIT:
                self.random = False
                out.append([f"🎲 Σταμάτησαν οι τυχαίες τιμές μετά από {RANDOM_INPUT_LIMIT} ΔΙΑΒΑΣΕ (μήπως η επανάληψη "
                            "περιμένει μια συγκεκριμένη τιμή για να τελειώσει;). Δώσε τις επόμενες τιμές εσύ.", "info", False])
                return None
            value = self.run_spec.value(event.name, event.vtype)
            out.append([f"{event.name} ← {value}  🎲", "input", False])
            return value
        return None

    def random_for_input(self):
        return self.run_spec.value(self.asking.name, self.asking.vtype) if self.asking else ""

    def _finish(self):
        self.recorder.finish(self.interp.main_frame)
        self.runner = None

    def close(self):
        if self.runner is not None:
            self._finish()

    # ---------- ό,τι φαίνεται στη δεξιά στήλη ----------
    def view(self, finished=""):
        """Μεταβλητές, πίνακες και νέες γραμμές του πίνακα τιμών. finished: "", "ok" ή "stop"."""
        interp = self.interp
        if interp is None:
            return json.dumps({})
        frame = self.event.frame if self.event else interp.main_frame
        if finished == "ok" or frame is None:
            frame = interp.main_frame
        line = None if finished else (self.event.line if self.event else None)
        data = {"trace": self._trace()}
        if frame is not None:
            data["vars"] = self._variables(frame, line)
            data["arrays"] = self._arrays(frame, line, bool(finished))
        return json.dumps(data)

    def trace(self):
        return json.dumps({"trace": self._trace()})

    def _trace(self):
        rec = self.recorder
        new = rec.rows[self.trace_sent:]
        start, self.trace_sent = self.trace_sent, len(rec.rows)
        index = {k: i for i, k in enumerate(rec.columns)}
        rows = []
        for r in new:
            cells = {index[k]: v for k, v in r.changes.items() if k != OUTPUT_KEY}
            state = {index[k]: v for k, v in r.state.items() if k != OUTPUT_KEY and k not in r.changes}
            rows.append({"line": r.line, "cells": cells, "rest": state, "out": r.changes.get(OUTPUT_KEY, "")})
        return {"from": start, "columns": [rec.titles[k] for k in rec.columns], "rows": rows,
                "truncated": rec.MAX_ROWS if rec.truncated else 0}

    def _variables(self, frame, line):
        rows = []
        for name, var in frame.vars.items():
            shown = var.vtype or (interpreter.type_of(var.value) if var.value is not None and not var.dims else "")
            vtype = ("σταθ. " if var.is_const else "") + TYPE_NAMES.get(shown, shown) + (" [πίνακας]" if var.dims else "")
            rows.append([name, var.text, vtype.strip(), array_text(var) if var.dims else value_text(var.value)])
        stack = [f.block.text for f in self.interp.call_stack] or [frame.block.text]
        return {"frame": id(frame), "stack": stack, "line": line, "rows": rows}

    def _arrays(self, frame, line, finished):
        accesses = self.insight.accesses(line, frame, self.interp) if line else []
        arrays = []
        for name, var in frame.vars.items():
            if not var.dims:
                continue
            values = list(var.value)
            key = (id(frame), name)
            marks = {"read": {p for a, p, r in accesses if a == name and r != "w"},
                     "write": {p for a, p, r in accesses if a == name and r == "w"},
                     "changed": changed_positions(self.prev_arrays.get(key), values), "sorted": set(), "dimmed": set()}
            self.prev_arrays[key] = values
            active = next(iter(marks["write"] or marks["read"] or marks["changed"]), None)
            info = {"name": var.text, "dims": list(var.dims)}
            if len(var.dims) == 1:
                self._regions(marks, _norm(var.text), values, frame, finished)
                lo, hi = _window(var.dims[0], CELLS_1D, active)
                shown = range(lo, hi)
                info["from"] = [lo]
                info["pointers"] = self._pointers(frame, name, var, lo, hi)
            elif len(var.dims) == 2:
                rows, cols = var.dims
                r0, r1 = _window(rows, ROWS_2D, None if active is None else active // cols)
                c0, c1 = _window(cols, COLS_2D, None if active is None else active % cols)
                shown = [r * cols + c for r in range(r0, r1) for c in range(c0, c1)]
                info["from"], info["cols"] = [r0, c0], c1 - c0
            else:
                shown = range(min(len(values), CELLS_1D))
                info["from"] = [0]
            info["cells"] = [value_text(values[p]) for p in shown]
            info["numbers"] = [_finite(values[p]) for p in shown]
            info["marks"] = {k: [i for i, p in enumerate(shown) if p in v] for k, v in marks.items() if v}
            info["partial"] = len(info["cells"]) < len(values)
            arrays.append(info)
        return {"items": arrays, "stats": self.interp.stats, "block": frame.block.text}

    def _pointers(self, frame, name, var, lo, hi):
        out = {}
        for vname in self.insight.index_vars.get((frame.block.name, name), []):
            iv = frame.vars.get(vname)
            if iv and not iv.dims and not iv.is_const and type(iv.value) is int and lo < iv.value <= hi:
                out.setdefault(iv.value - 1 - lo, []).append(iv.text)
        return out

    def _regions(self, marks, name, values, frame, finished):
        """Οι γραμμές «! Ταξινομημένο: Π[α..β]» και «! Περιοχή: Π[α..β]» (όπως στο arrayview των Windows)."""
        n = len(values)
        mine = [r for r in self.regions if r.array == name]
        for reg in mine:
            lo, hi = eval_bound(reg.lo, frame), eval_bound(reg.hi, frame)
            if lo is None or hi is None:
                continue
            lo, hi = max(lo, 1), min(hi, n)
            if reg.kind == "sorted":
                if hi >= n - 1 and lo <= 1:
                    hi = n
                marks["sorted"] |= set(range(lo - 1, hi))
            elif not finished:
                marks["dimmed"] |= set(range(n)) - set(range(lo - 1, hi))
        if finished and any(r.kind == "sorted" for r in mine):
            if all(a is not None and b is not None and a <= b for a, b in zip(values, values[1:])):
                marks["sorted"] = set(range(n))


session = Session()
