"""Έλεγχοι της γέφυρας χωρίς browser: python -m unittest discover tests"""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "py"))

from bridge import Session  # noqa: E402

NAME = "ΠΡΟΓΡΑΜΜΑ Τ\nΜΕΤΑΒΛΗΤΕΣ\n  ΑΚΕΡΑΙΕΣ: {}\nΑΡΧΗ\n{}\nΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ"


def run(code, inputs=()):
    """Τρέχει ως το τέλος. Επιστρέφει (τελική κατάσταση, γραμμές εξόδου του προγράμματος, session)."""
    s, inputs = Session(), list(inputs)
    first = json.loads(s.start(code))
    if not first["ok"]:
        return "check", [x[0] for x in first["out"]], s
    out = []
    while True:
        r = json.loads(s.advance(10**9, 1000, []))
        out += [x[0] for x in r["out"]]
        if r["state"] == "input":
            s.give(str(inputs.pop(0)))
        elif r["state"] in ("done", "error"):
            return r["state"], out, s


class Bridge(unittest.TestCase):
    def test_every_example_runs(self):
        values = {"tyxaies_times.glo": ["Α", "Α1", 10, 20, 30] * 5, "algorithmos_fysalida.alg": [3, 9, 1, 5], "algorithmos_megistos.alg": [3, 9, 1, 14], "dyadiki.glo": [13],
                  "epilekse.glo": [25, 17], "fysalida.glo": [6, 5, 4, 3, 2, 1], "meso_oro.glo": [10, 15, 20]}
        for f in (ROOT / "examples").iterdir():
            with self.subTest(f.name):
                state, out, _ = run(f.read_text("utf-8"), values.get(f.name, []))
                self.assertEqual(state, "done", out)

    def test_lab(self):
        """Κάθε αλγόριθμος τρέχει με τα δεδομένα του, και τα «Νέα δεδομένα» αλλάζουν μόνο τη γραμμή «! Είσοδος»."""
        ask = lambda action, **o: json.loads(Session().lab(action, json.dumps(o)))
        library = ask("library")
        self.assertEqual({a["id"] for a in library["algos"]}, {i for g in library["groups"] for i in g["ids"]})
        for a in library["algos"]:
            for n in (3, 11):
                with self.subTest(a["id"], n=n):
                    options = {"kind": library["kinds"][0], "key": library["keys"][1]}
                    code = ask("code", algo=a["id"], n=n, **options)["code"]
                    self.assertEqual(run(code)[0], "done")
                    fresh = ask("data", code=code, **options)["code"]
                    self.assertEqual([i for i, (x, y) in enumerate(zip(code.split("\n"), fresh.split("\n"))) if x != y], [2])
                    self.assertEqual(run(fresh)[0], "done")
        self.assertIsNone(ask("data", code="ΠΡΟΓΡΑΜΜΑ Τ\n! Είσοδος: 1, 2\nΣΤΑΘΕΡΕΣ\n    Ν = 2", kind="Τυχαία", key="")["code"])

    def test_values_in_runtime_error(self):
        """Τα λάθη εκτέλεσης δείχνουν τις τιμές των μεταβλητών της εντολής."""
        def last(names, body, inputs=()):
            state, out, _ = run(NAME.format(names, body), inputs)
            self.assertEqual(state, "error", out)
            return out[-1].strip()
        self.assertEqual(last("Σ, πλ", "Σ <- 36\nπλ <- 0\nΓΡΑΨΕ Σ / πλ"),
                         "Εδώ: Σ = 36, πλ = 0. Η τιμή πλ = 0 μένει ίδια από τη γραμμή 6.")
        self.assertEqual(last("Π[3], i, x", "i <- 7\nx <- 1\nΠ[i] <- x"), "Εδώ: i = 7, x = 1.")
        self.assertEqual(last("x, i", "i <- 0\nΑΝ 5 / i > 1 ΤΟΤΕ\nx <- 1\nΤΕΛΟΣ_ΑΝ"),
                         "Εδώ: i = 0. Η τιμή i = 0 μένει ίδια από τη γραμμή 5.")
        self.assertIn("χωρίς να έχει πάρει τιμή", last("x, y", "ΓΡΑΨΕ x"))                  # χωρίς τιμή: μόνο το μήνυμα
        # αναδρομή: οι τιμές είναι της κλήσης που έκανε το λάθος, όχι της τελευταίας που γύρισε
        code = NAME.format("α", "α <- Φ(2)") + """
ΣΥΝΑΡΤΗΣΗ Φ(ν): ΑΚΕΡΑΙΑ
ΜΕΤΑΒΛΗΤΕΣ
  ΑΚΕΡΑΙΕΣ: ν
ΑΡΧΗ
ΑΝ ν = 0 ΤΟΤΕ
Φ <- 0
ΑΛΛΙΩΣ
Φ <- ν DIV Φ(ν - 1)
ΤΕΛΟΣ_ΑΝ
ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ"""
        self.assertEqual(run(code)[1][-1].strip(), "Εδώ: ν = 1.")

    def test_flood_pauses(self):
        """Πάρα πολλή έξοδος: παύση με τη γραμμή του βρόχου, και η «Συνέχεια» προχωρά έως τη δεκαπλάσια."""
        def flood(body):
            s = Session()
            self.assertTrue(json.loads(s.start(NAME.format("i, k", body)))["ok"])
            n = 0
            while True:
                r = json.loads(s.advance(10**9, 1000, []))
                n += sum(x[1] == "normal" for x in r["out"])
                if r["state"] != "step":
                    return s, r, n
        s, r, n = flood("i <- 1\nΟΣΟ i <= 10 ΕΠΑΝΑΛΑΒΕ\nΓΡΑΨΕ i\nΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ")
        self.assertEqual((r["state"], n, r["loop"]["line"], r["loop"]["printed"]), ("flood", 10000, 6, 10000))
        self.assertIn("ατέρμονος", r["loop"]["text"])
        r = json.loads(s.advance(100, 1000, []))
        self.assertEqual(r["state"], "step")
        self.assertTrue(r["out"])
        # χωρίς προειδοποίηση: η ΜΕΧΡΙΣ_ΟΤΟΥ και όχι η ΓΙΑ που είναι μέσα της
        r = flood("i <- 1\nΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ\ni <- i + 2\nΓΙΑ k ΑΠΟ 1 ΜΕΧΡΙ 5\nΓΡΑΨΕ k\nΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ\nΜΕΧΡΙΣ_ΟΤΟΥ i = 10")[1]
        self.assertEqual((r["state"], r["loop"]["line"]), ("flood", 6))
        self.assertEqual(flood("ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ 9000\nΓΡΑΨΕ i\nΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ")[1]["state"], "done")

    def test_manual(self):
        pages = json.loads((ROOT / "data/manual.json").read_text("utf-8"))
        words = json.loads((ROOT / "data/language.json").read_text("utf-8"))["manualWords"]
        self.assertLessEqual(set(words.values()), {p["id"] for p in pages})
        text = "\n".join(p["text"] for p in pages)
        for missing in ("F6", "Ctrl+Shift+F", "Ctrl+Shift+N"):        # δεν υπάρχουν online
            self.assertNotIn(missing, text)
        s, programs = Session(), 0
        s.configure('{"goto": true}')
        for page in pages:
            for code in re.findall(r"```\n(.*?)\n```", page["text"], re.S):
                if code.split()[0].upper() in ("ΠΡΟΓΡΑΜΜΑ", "ΑΛΓΌΡΙΘΜΟΣ"):
                    programs += 1
                    with self.subTest(page["id"], code=code[:30]):
                        r = json.loads(s.check(code))
                        self.assertTrue(r["ok"], r["out"])
                        state, out, _ = run(code, [1, 2, 3, 4, 5, 0])
                        self.assertEqual(state, "done", out)
        s.configure("{}")
        self.assertGreater(programs, 8)

    def test_flowchart(self):
        code = NAME.format("α", "  ΑΝ α > 1 ΤΟΤΕ\n    α <- 1\n    α <- 2\n  ΤΕΛΟΣ_ΑΝ\n  ΚΑΛΕΣΕ Δ")
        code += "\nΔΙΑΔΙΚΑΣΙΑ Δ\nΑΡΧΗ\n  ΓΡΑΨΕ 1\nΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ"
        s = Session()
        r = json.loads(s.flow(code))
        self.assertEqual([b["title"] for b in r["blocks"]], ["ΠΡΟΓΡΑΜΜΑ Τ", "ΔΙΑΔΙΚΑΣΙΑ Δ"])
        self.assertIn([6, 7], [i.get("lines") for i in r["blocks"][0]["items"]])      # μία ομάδα εκχωρήσεων
        self.assertIn("ΝΑΙ", [i.get("text") for i in r["blocks"][0]["items"]])
        self.assertNotIn([6, 7], [i.get("lines") for i in json.loads(s.flow(code, False))["blocks"][0]["items"]])
        self.assertEqual(json.loads(s.flow("ΠΡΟΓΡΑΜΜΑ Τ\nΑΡΧΗ\nΓΡΑΨΕ (\nΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ"))["line"], 3)

    def test_step_shows_next_line_and_values(self):
        s = Session()
        s.start(NAME.format("α", "α <- 5\nΓΡΑΨΕ α"))
        self.assertEqual(json.loads(s.advance(1, 1000, []))["line"], 5)
        r = json.loads(s.advance(1, 1000, []))
        self.assertEqual((r["state"], r["line"]), ("step", 6))
        view = json.loads(s.view())
        self.assertEqual(view["vars"]["rows"][0][3], "5")
        self.assertEqual(view["trace"]["rows"][0]["cells"], {"0": "5"})
        self.assertEqual(json.loads(s.view())["trace"]["rows"], [])          # κάθε γραμμή στέλνεται μία φορά

    def test_breakpoint_and_run_to(self):
        s = Session()
        s.start(NAME.format("ι", "ΓΙΑ ι ΑΠΟ 1 ΜΕΧΡΙ 3\nΓΡΑΨΕ ι\nΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ\nΓΡΑΨΕ 'τέλος'"))
        r = json.loads(s.advance(10**9, 1000, [6]))
        self.assertEqual((r["state"], r["line"]), ("break", 6))
        r = json.loads(s.advance(10**9, 1000, [], 8))
        self.assertEqual((r["state"], r["line"]), ("break", 8))

    def test_errors(self):
        state, out, _ = run(NAME.format("α", "α <- 5 DIV 0"))
        self.assertEqual(state, "error")
        self.assertIn("DIV με το μηδέν", out[-1])
        self.assertEqual(run(NAME.format("α", "β <- 1"))[0], "check")
        state, out, _ = run(NAME.format("α", "ΔΙΑΒΑΣΕ α"), ["x"])
        self.assertIn("περιμένει ακέραιο", out[-1])

    def test_endless_recursion_is_an_error(self):
        code = (NAME.format("α", "α <- Φ(1)\nΓΡΑΨΕ α") + "\nΣΥΝΑΡΤΗΣΗ Φ(ν): ΑΚΕΡΑΙΑ\nΜΕΤΑΒΛΗΤΕΣ\nΑΚΕΡΑΙΕΣ: ν\nΑΡΧΗ\n"
                "Φ <- Φ(ν + 1)\nΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ")
        state, out, _ = run(code)
        self.assertEqual(state, "error")
        self.assertIn("αναδρομή", out[-2])

    def test_automatic_and_random_input(self):
        state, out, _ = run("! Είσοδος: 4, 6\n" + NAME.format("α, β", "ΔΙΑΒΑΣΕ α, β\nΓΡΑΨΕ α + β"))
        self.assertEqual((state, out[-2]), ("done", "10"))
        s = Session()
        s.start(NAME.format("α", "ΔΙΑΒΑΣΕ α\nΓΡΑΨΕ α"), True)
        self.assertEqual(json.loads(s.advance(10**9, 1000, []))["state"], "done")

    def test_random_line(self):
        code = ("ΠΡΟΓΡΑΜΜΑ Τ\n{}\nΜΕΤΑΒΛΗΤΕΣ\nΑΚΕΡΑΙΕΣ: Β[2,2], Υ\nΧΑΡΑΚΤΗΡΕΣ: Ο[2], ΦΥΛΟ\nΑΡΧΗ\nΔΙΑΒΑΣΕ Β[1,2], Ο[2], ΦΥΛΟ\n"
                "ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ")
        s = Session()
        r = json.loads(s.random_line(code.format("")))
        self.assertEqual(r, {"after": 1, "text": "! Τυχαία: Β 1..100, Ο όνομα, ΦΥΛΟ Α/Κ"})
        self.assertEqual(json.loads(s.random_line(code.format(r["text"])))["found"], 2)
        s.start(code.format("! Τυχαία: Β 7..7, Ο 'α, β', ΦΥΛΟ Χ/Χ"), True)
        out = "\n".join(t for t, _, _ in json.loads(s.advance(10**9, 1000, []))["out"])
        for line in ("Β[1, 2] ← 7 ", "Ο[2] ← α, β ", "ΦΥΛΟ ← Χ "):
            self.assertIn(line, out)

    def test_random_line_with_mistakes(self):
        code = "ΠΡΟΓΡΑΜΜΑ Τ\n! Τυχαία: {}\nΜΕΤΑΒΛΗΤΕΣ\nΑΚΕΡΑΙΕΣ: Β\nΑΡΧΗ\nΔΙΑΒΑΣΕ Β\nΓΡΑΨΕ Β\nΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ"
        for spec, expected in (("Β 1-9", "δύο τελείες"), ("Β 9..1", "μεγαλύτερο"), ("Β 1.5..2", "ακέραιοι"), ("Β όνομα", "κείμενο"),
                               ("Γ 1..2", "Δεν υπάρχει"), ("Β 1,5..2", "τελεία")):
            r = json.loads(Session().check(code.format(spec)))
            self.assertTrue(r["ok"])
            self.assertIn(expected, r["marks"][0]["message"])

    def test_huge_numbers_and_arrays_reach_the_page(self):
        s = run(NAME.format("Π[500], ι", "ΓΙΑ ι ΑΠΟ 1 ΜΕΧΡΙ 500\nΠ[ι] <- 10 ^ ι\nΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ"))[2]
        a = json.loads(s.view("ok"))["arrays"]["items"][0]
        self.assertTrue(a["partial"])
        self.assertEqual(len(a["cells"]), 300)
        self.assertIsNone(a["numbers"][-1] if a["from"] != [0] else None)


if __name__ == "__main__":
    unittest.main()
