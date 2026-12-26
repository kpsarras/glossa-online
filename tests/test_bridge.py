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
        self.assertIn("αναδρομή", out[-1])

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
