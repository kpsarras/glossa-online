"""Απόσπασμα από το app/algolab.py της έκδοσης Windows (tools/sync_core.py)."""
import random
from dataclasses import dataclass

from .glossa import GlossaError, InputRequest, Interpreter, StepEvent, parse
from .markers import _INPUT_RE, _norm


_HEAD = """ΠΡΟΓΡΑΜΜΑ {name}
! {title} — AlgoLab
! Είσοδος: {inputs}
{markers}ΣΤΑΘΕΡΕΣ
    Ν = {n}
ΜΕΤΑΒΛΗΤΕΣ
{decls}
ΑΡΧΗ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΔΙΑΒΑΣΕ Π[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_PRINT = """    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΓΡΑΨΕ Π[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_BUBBLE = """    ΓΙΑ i ΑΠΟ 2 ΜΕΧΡΙ Ν
        ΓΙΑ j ΑΠΟ Ν ΜΕΧΡΙ i ΜΕ_ΒΗΜΑ -1
            ΑΝ Π[j - 1] > Π[j] ΤΟΤΕ
                temp <- Π[j - 1]
                Π[j - 1] <- Π[j]
                Π[j] <- temp
            ΤΕΛΟΣ_ΑΝ
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_SELECTION = """    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν - 1
        θ <- i
        ΓΙΑ j ΑΠΟ i + 1 ΜΕΧΡΙ Ν
            ΑΝ Π[j] < Π[θ] ΤΟΤΕ
                θ <- j
            ΤΕΛΟΣ_ΑΝ
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
        temp <- Π[i]
        Π[i] <- Π[θ]
        Π[θ] <- temp
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_INSERTION = """    ΓΙΑ i ΑΠΟ 2 ΜΕΧΡΙ Ν
        x <- Π[i]
        j <- i - 1
        συνεχίζω <- ΑΛΗΘΗΣ
        ΟΣΟ j >= 1 ΚΑΙ συνεχίζω = ΑΛΗΘΗΣ ΕΠΑΝΑΛΑΒΕ
            ΑΝ Π[j] > x ΤΟΤΕ
                Π[j + 1] <- Π[j]
                j <- j - 1
            ΑΛΛΙΩΣ
                συνεχίζω <- ΨΕΥΔΗΣ
            ΤΕΛΟΣ_ΑΝ
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
        Π[j + 1] <- x
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_SEARCH_TAIL = """    ΑΝ βρέθηκε = ΑΛΗΘΗΣ ΤΟΤΕ
        ΓΡΑΨΕ 'Το', x, 'βρέθηκε στη θέση', θέση
    ΑΛΛΙΩΣ
        ΓΡΑΨΕ 'Το', x, 'δεν υπάρχει στον πίνακα'
    ΤΕΛΟΣ_ΑΝ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_LINEAR = """    ΔΙΑΒΑΣΕ x
    βρέθηκε <- ΨΕΥΔΗΣ
    θέση <- 0
    i <- 1
    ΟΣΟ i <= Ν ΚΑΙ βρέθηκε = ΨΕΥΔΗΣ ΕΠΑΝΑΛΑΒΕ
        ΑΝ Π[i] = x ΤΟΤΕ
            βρέθηκε <- ΑΛΗΘΗΣ
            θέση <- i
        ΑΛΛΙΩΣ
            i <- i + 1
        ΤΕΛΟΣ_ΑΝ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_BINARY = """    ΔΙΑΒΑΣΕ x
    βρέθηκε <- ΨΕΥΔΗΣ
    θέση <- 0
    αριστερά <- 1
    δεξιά <- Ν
    ΟΣΟ αριστερά <= δεξιά ΚΑΙ βρέθηκε = ΨΕΥΔΗΣ ΕΠΑΝΑΛΑΒΕ
        μέση <- (αριστερά + δεξιά) DIV 2
        ΑΝ Π[μέση] = x ΤΟΤΕ
            βρέθηκε <- ΑΛΗΘΗΣ
            θέση <- μέση
        ΑΛΛΙΩΣ_ΑΝ Π[μέση] < x ΤΟΤΕ
            αριστερά <- μέση + 1
        ΑΛΛΙΩΣ
            δεξιά <- μέση - 1
        ΤΕΛΟΣ_ΑΝ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_BUBBLE_FLAG = """    i <- 2
    αλλαγή <- ΑΛΗΘΗΣ
    ΟΣΟ i <= Ν ΚΑΙ αλλαγή = ΑΛΗΘΗΣ ΕΠΑΝΑΛΑΒΕ
        αλλαγή <- ΨΕΥΔΗΣ
        ΓΙΑ j ΑΠΟ Ν ΜΕΧΡΙ i ΜΕ_ΒΗΜΑ -1
            ΑΝ Π[j - 1] > Π[j] ΤΟΤΕ
                temp <- Π[j - 1]
                Π[j - 1] <- Π[j]
                Π[j] <- temp
                αλλαγή <- ΑΛΗΘΗΣ
            ΤΕΛΟΣ_ΑΝ
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
        i <- i + 1
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_MINMAX = """    max <- Π[1]
    θmax <- 1
    min <- Π[1]
    θmin <- 1
    ΓΙΑ i ΑΠΟ 2 ΜΕΧΡΙ Ν
        ΑΝ Π[i] > max ΤΟΤΕ
            max <- Π[i]
            θmax <- i
        ΤΕΛΟΣ_ΑΝ
        ΑΝ Π[i] < min ΤΟΤΕ
            min <- Π[i]
            θmin <- i
        ΤΕΛΟΣ_ΑΝ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΡΑΨΕ 'Μέγιστο:', max, 'στη θέση', θmax
    ΓΡΑΨΕ 'Ελάχιστο:', min, 'στη θέση', θmin
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_ABOVE_AVG = """    Σ <- 0
    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν
        Σ <- Σ + Π[i]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΜΟ <- Σ / Ν
    πλ <- 0
    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΑΝ Π[i] > ΜΟ ΤΟΤΕ
            πλ <- πλ + 1
        ΤΕΛΟΣ_ΑΝ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΡΑΨΕ 'Μέσος όρος:', ΜΟ
    ΓΡΑΨΕ 'Πάνω από τον μέσο όρο:', πλ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_REVERSE = """    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν DIV 2
        temp <- Π[i]
        Π[i] <- Π[Ν - i + 1]
        Π[Ν - i + 1] <- temp
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
"""


_MERGE = """ΠΡΟΓΡΑΜΜΑ {name}
! {title} — AlgoLab
! Είσοδος: {inputs}
! Ταξινομημένο: Γ[1..θ]
ΣΤΑΘΕΡΕΣ
    Ν = {n}
    Μ = {m}
ΜΕΤΑΒΛΗΤΕΣ
    ΑΚΕΡΑΙΕΣ: Α[Ν], Β[Μ], Γ[Ν + Μ], i, j, θ, κ, λ, ρ
ΑΡΧΗ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΔΙΑΒΑΣΕ Α[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Μ
        ΔΙΑΒΑΣΕ Β[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    i <- 1
    j <- 1
    θ <- 0
    ΟΣΟ i <= Ν ΚΑΙ j <= Μ ΕΠΑΝΑΛΑΒΕ
        θ <- θ + 1
        ΑΝ Α[i] <= Β[j] ΤΟΤΕ
            Γ[θ] <- Α[i]
            i <- i + 1
        ΑΛΛΙΩΣ
            Γ[θ] <- Β[j]
            j <- j + 1
        ΤΕΛΟΣ_ΑΝ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ! ό,τι περίσσεψε από τον πίνακα που δεν τελείωσε
    ΑΝ i > Ν ΤΟΤΕ
        ΓΙΑ λ ΑΠΟ j ΜΕΧΡΙ Μ
            θ <- θ + 1
            Γ[θ] <- Β[λ]
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΑΛΛΙΩΣ
        ΓΙΑ ρ ΑΠΟ i ΜΕΧΡΙ Ν
            θ <- θ + 1
            Γ[θ] <- Α[ρ]
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΤΕΛΟΣ_ΑΝ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν + Μ
        ΓΡΑΨΕ Γ[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_PARALLEL = """ΠΡΟΓΡΑΜΜΑ {name}
! {title} — AlgoLab
! Είσοδος: {inputs}
! Ταξινομημένο: ΒΑΘ[1..i-2]
ΣΤΑΘΕΡΕΣ
    Ν = {n}
ΜΕΤΑΒΛΗΤΕΣ
    ΧΑΡΑΚΤΗΡΕΣ: ΟΝ[Ν], temp_όνομα
    ΑΚΕΡΑΙΕΣ: ΒΑΘ[Ν], i, j, κ, temp
ΑΡΧΗ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΔΙΑΒΑΣΕ ΟΝ[κ], ΒΑΘ[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ! φθίνουσα ταξινόμηση με βάση τον βαθμό· τα ονόματα ακολουθούν
    ΓΙΑ i ΑΠΟ 2 ΜΕΧΡΙ Ν
        ΓΙΑ j ΑΠΟ Ν ΜΕΧΡΙ i ΜΕ_ΒΗΜΑ -1
            ΑΝ ΒΑΘ[j - 1] < ΒΑΘ[j] ΤΟΤΕ
                temp <- ΒΑΘ[j - 1]
                ΒΑΘ[j - 1] <- ΒΑΘ[j]
                ΒΑΘ[j] <- temp
                temp_όνομα <- ΟΝ[j - 1]
                ΟΝ[j - 1] <- ΟΝ[j]
                ΟΝ[j] <- temp_όνομα
            ΤΕΛΟΣ_ΑΝ
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΙΑ κ ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΓΡΑΨΕ κ, ΟΝ[κ], ΒΑΘ[κ]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


_ROWS2D = """ΠΡΟΓΡΑΜΜΑ {name}
! {title} — AlgoLab
! Είσοδος: {inputs}
ΣΤΑΘΕΡΕΣ
    Ν = {n}
    Μ = 3
ΜΕΤΑΒΛΗΤΕΣ
    ΑΚΕΡΑΙΕΣ: Β[Ν, Μ], i, j, Σ
    ΠΡΑΓΜΑΤΙΚΕΣ: ΜΟ[Ν]
ΑΡΧΗ
    ! κάθε γραμμή: οι 3 βαθμοί ενός μαθητή
    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΓΙΑ j ΑΠΟ 1 ΜΕΧΡΙ Μ
            ΔΙΑΒΑΣΕ Β[i, j]
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν
        Σ <- 0
        ΓΙΑ j ΑΠΟ 1 ΜΕΧΡΙ Μ
            Σ <- Σ + Β[i, j]
        ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
        ΜΟ[i] <- Σ / Μ
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
    ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ Ν
        ΓΡΑΨΕ 'Γραμμή', i, ':', ΜΟ[i]
    ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ
ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
"""


NAMES = ["ΑΝΝΑ", "ΓΙΩΡΓΟΣ", "ΜΑΡΙΑ", "ΝΙΚΟΣ", "ΕΛΕΝΗ", "ΚΩΣΤΑΣ", "ΣΟΦΙΑ", "ΔΗΜΗΤΡΗΣ", "ΚΑΤΕΡΙΝΑ",
         "ΠΑΝΟΣ", "ΧΡΙΣΤΙΝΑ", "ΑΛΕΞΗΣ", "ΔΕΣΠΟΙΝΑ", "ΣΤΑΥΡΟΣ", "ΙΩΑΝΝΑ", "ΜΙΧΑΛΗΣ", "ΒΑΣΩ", "ΘΑΝΟΣ",
         "ΦΩΤΕΙΝΗ", "ΛΕΥΤΕΡΗΣ"]


def merge_m(n: int) -> int:
    return max(3, n - 2)


def _gen_merge(n, kind, key_mode, rng):
    return make_data(n, "Ταξινομημένα", rng) + make_data(merge_m(n), "Ταξινομημένα", rng)


def _gen_parallel(n, kind, key_mode, rng):
    names = [NAMES[i % len(NAMES)] + ("" if i < len(NAMES) else str(i // len(NAMES) + 1)) for i in range(n)]
    rng.shuffle(names)
    grades = [rng.randint(10, 20) for _ in range(n)]
    if kind == "Ταξινομημένα":
        grades.sort(reverse=True)          # «ταξινομημένα» για αυτόν τον αλγόριθμο = ήδη στη φθίνουσα σειρά
    elif kind == "Αντίστροφα":
        grades.sort()
    return [x for pair in zip(names, grades) for x in pair]


def _gen_rows2d(n, kind, key_mode, rng):
    return [rng.randint(8, 20) for _ in range(n * 3)]


@dataclass
class Algo:
    id: str
    title: str
    kind: str              # "sort" | "search" (μπαίνουν και στη Σύγκριση) | "merge" | "basic"
    name: str              # όνομα προγράμματος
    body: str
    decls: str
    markers: str = ""
    needs_sorted: bool = False
    about: str = ""
    template: str = ""     # ολόκληρο πρόγραμμα, όταν δεν ταιριάζει το «Π[Ν] + σώμα»
    gen: object = None     # (n, kind, key_mode, rng) -> τιμές εισόδου
    tail: str = ""         # αν το σώμα δεν τελειώνει μόνο του
    sorted_note: str = ""

    def code(self, n: int, inputs: list) -> str:
        if self.template:
            return self.template.format(name=self.name, title=self.title, inputs=", ".join(map(str, inputs)),
                                        n=n, m=merge_m(n))
        head = _HEAD.format(name=self.name, title=self.title, inputs=", ".join(map(str, inputs)),
                            markers=self.markers, n=n, decls=self.decls)
        tail = self.tail if self.tail is not None else ""
        if self.kind == "sort":
            tail = _PRINT
        elif self.kind == "search":
            tail = _SEARCH_TAIL
        return head + self.body + tail


ALGOS = [
    Algo("bubble", "Ταξινόμηση φυσαλίδας", "sort", "Φυσαλίδα", _BUBBLE,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, j, κ, temp",
         "! Ταξινομημένο: Π[1..i-2]\n",
         about="Συγκρίνει διαδοχικά στοιχεία από το τέλος προς την αρχή και τα αντιμεταθέτει. "
               "Σε κάθε πέρασμα το μικρότερο «ανεβαίνει» στη σωστή θέση, όπως μια φυσαλίδα."),
    Algo("selection", "Ταξινόμηση με επιλογή", "sort", "Επιλογή", _SELECTION,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, j, κ, θ, temp",
         "! Ταξινομημένο: Π[1..i-1]\n",
         about="Σε κάθε πέρασμα βρίσκει το μικρότερο από τα υπόλοιπα στοιχεία και το "
               "αντιμεταθέτει με το πρώτο τους. Κάνει πάντα τις ίδιες συγκρίσεις, αλλά λίγες αντιμεταθέσεις."),
    Algo("insertion", "Ταξινόμηση με εισαγωγή", "sort", "Εισαγωγή", _INSERTION,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, j, κ, x\n    ΛΟΓΙΚΕΣ: συνεχίζω",
         "! Ταξινομημένο: Π[1..i-1]\n",
         about="Παίρνει ένα-ένα τα στοιχεία και τα «χώνει» στη σωστή θέση μέσα στο ήδη "
               "ταξινομημένο αρχικό τμήμα. Πολύ γρήγορη όταν τα δεδομένα είναι σχεδόν ταξινομημένα."),
    Algo("linear", "Σειριακή αναζήτηση", "search", "Σειριακή_Αναζήτηση", _LINEAR,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, κ, x, θέση\n    ΛΟΓΙΚΕΣ: βρέθηκε",
         "! Περιοχή: Π[i..Ν]\n",
         about="Ελέγχει τα στοιχεία ένα-ένα από την αρχή μέχρι να βρει το x ή να τελειώσει ο πίνακας. "
               "Δουλεύει σε οποιονδήποτε πίνακα."),
    Algo("binary", "Δυαδική αναζήτηση", "search", "Δυαδική_Αναζήτηση", _BINARY,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], κ, x, θέση, αριστερά, δεξιά, μέση\n    ΛΟΓΙΚΕΣ: βρέθηκε",
         "! Περιοχή: Π[αριστερά..δεξιά]\n", needs_sorted=True,
         about="Σε ταξινομημένο πίνακα: κοιτάζει το μεσαίο στοιχείο και κρατά το μισό όπου μπορεί να "
               "βρίσκεται το x. Κάθε σύγκριση μισεί την περιοχή αναζήτησης.",
         sorted_note="Η δυαδική αναζήτηση θέλει ταξινομημένο πίνακα."),
    Algo("bubble_flag", "Φυσαλίδα με έλεγχο αλλαγών", "sort", "Φυσαλίδα_με_σημαία", _BUBBLE_FLAG,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, j, κ, temp\n    ΛΟΓΙΚΕΣ: αλλαγή",
         "! Ταξινομημένο: Π[1..i-2]\n",
         about="Η φυσαλίδα με μια λογική μεταβλητή που θυμάται αν έγινε αντιμετάθεση. Αν σε ένα πέρασμα δεν "
               "άλλαξε τίποτα, ο πίνακας είναι ήδη ταξινομημένος και ο αλγόριθμος σταματά νωρίτερα. "
               "Δοκίμασε «Σχεδόν ταξινομημένα» και σύγκρινέ τη με την απλή φυσαλίδα."),
    Algo("merge", "Συγχώνευση ταξινομημένων πινάκων", "merge", "Συγχώνευση", "", "", needs_sorted=True,
         template=_MERGE, gen=_gen_merge,
         about="Δύο ήδη ταξινομημένοι πίνακες Α και Β γίνονται ένας ταξινομημένος Γ: σε κάθε βήμα συγκρίνονται "
               "τα πρώτα «αχρησιμοποίητα» στοιχεία τους και το μικρότερο πηγαίνει στον Γ. Όταν τελειώσει ο ένας, "
               "αντιγράφεται ό,τι έμεινε από τον άλλο.",
         sorted_note="Η συγχώνευση θέλει δύο ταξινομημένους πίνακες (ο Β έχει Ν − 2 στοιχεία)."),
    Algo("parallel", "Ταξινόμηση με παράλληλο πίνακα", "basic", "Κατάταξη", "", "", template=_PARALLEL,
         gen=_gen_parallel,
         about="Ονόματα και βαθμοί σε δύο πίνακες με την ίδια σειρά. Ταξινομούμε φθίνουσα τους βαθμούς και σε κάθε "
               "αντιμετάθεση αντιμεταθέτουμε και τα ονόματα, ώστε κάθε όνομα να μένει με τον βαθμό του "
               "(κλασικό ζητούμενο στο Θέμα Δ)."),
    Algo("minmax", "Μέγιστο και ελάχιστο (με θέση)", "basic", "Μέγιστο_Ελάχιστο", _MINMAX,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, κ, max, min, θmax, θmin", "! Περιοχή: Π[1..i]\n",
         about="Ξεκινάμε από το πρώτο στοιχείο ως μέγιστο και ελάχιστο και συγκρίνουμε με όλα τα υπόλοιπα, "
               "κρατώντας και τη θέση. Έτσι δουλεύει σωστά και με αρνητικούς αριθμούς."),
    Algo("above_avg", "Πόσα είναι πάνω από τον μέσο όρο", "basic", "Πάνω_από_ΜΟ", _ABOVE_AVG,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, κ, Σ, πλ\n    ΠΡΑΓΜΑΤΙΚΕΣ: ΜΟ",
         about="Δύο περάσματα του πίνακα: στο πρώτο βρίσκουμε τον μέσο όρο, στο δεύτερο μετράμε πόσα στοιχεία "
               "τον ξεπερνούν. Δείχνει γιατί χρειαζόμαστε πίνακα: τα δεδομένα πρέπει να «ξαναδιαβαστούν»."),
    Algo("reverse", "Αντιστροφή πίνακα", "basic", "Αντιστροφή", _REVERSE,
         "    ΑΚΕΡΑΙΕΣ: Π[Ν], i, κ, temp", tail=_PRINT,
         about="Αντιμεταθέτουμε το 1ο με το τελευταίο, το 2ο με το προτελευταίο κ.ο.κ. Αρκούν Ν DIV 2 "
               "αντιμεταθέσεις· αν φτάναμε μέχρι το Ν, ο πίνακας θα ξαναγύριζε όπως ήταν!"),
    Algo("rows2d", "Μέσοι όροι γραμμών (2Δ πίνακας)", "basic", "Μέσοι_όροι", "", "", template=_ROWS2D,
         gen=_gen_rows2d,
         about="Δισδιάστατος πίνακας Β[Ν, 3] με τους βαθμούς Ν μαθητών σε 3 μαθήματα. Για κάθε γραμμή "
               "αθροίζουμε τις στήλες της και αποθηκεύουμε τον μέσο όρο στον μονοδιάστατο πίνακα ΜΟ."),
]


LIBRARY_GROUPS = [
    ("Ταξινόμηση", ["bubble", "bubble_flag", "selection", "insertion"]),
    ("Αναζήτηση", ["linear", "binary"]),
    ("Κλασικά μοτίβα με πίνακες", ["merge", "parallel", "minmax", "above_avg", "reverse", "rows2d"]),
]


KIND_ICON = {"sort": "↕", "search": "⌕", "merge": "⇉", "basic": "∑"}


ALGO_BY_ID = {a.id: a for a in ALGOS}


DATA_KINDS = ["Τυχαία", "Ταξινομημένα", "Αντίστροφα", "Σχεδόν ταξινομημένα"]


KEY_MODES = ["Υπάρχει στον πίνακα", "Δεν υπάρχει στον πίνακα"]


def make_data(n: int, kind: str, rng: random.Random, hi: int = 99) -> list[int]:
    hi = max(hi, n)
    vals = [rng.randint(1, hi) for _ in range(n)]
    if kind == "Ταξινομημένα":
        vals.sort()
    elif kind == "Αντίστροφα":
        vals.sort(reverse=True)
    elif kind == "Σχεδόν ταξινομημένα":
        vals.sort()
        for _ in range(max(1, n // 10)):
            a, b = rng.randrange(n), rng.randrange(n)
            vals[a], vals[b] = vals[b], vals[a]
    return vals


def make_inputs(algo: Algo, n: int, kind: str, key_mode: str, rng: random.Random) -> list[int]:
    if algo.gen is not None:
        return algo.gen(n, kind, key_mode, rng)
    data = make_data(n, "Ταξινομημένα" if algo.needs_sorted else kind, rng)
    if algo.kind == "search":
        if key_mode == KEY_MODES[0]:
            key = rng.choice(data)
        else:
            missing = [v for v in range(1, max(data) + 2) if v not in data]
            key = rng.choice(missing)
        return data + [key]
    return data


def set_auto_inputs(code: str, values: list) -> str:
    text = ", ".join(map(str, values))
    lines = code.splitlines()
    for i, line in enumerate(lines):
        if _INPUT_RE.match(_norm(line)):
            indent = line[:len(line) - len(line.lstrip())]
            lines[i] = f"{indent}! Είσοδος: {text}"
            return "\n".join(lines) + ("\n" if code.endswith("\n") else "")
    return code


def measure(code: str, inputs: list, max_steps: int = 3_000_000) -> dict:
    program = parse(code)
    interp = Interpreter(program)
    gen = interp.run()
    queue = [str(v) for v in inputs]
    send = None
    steps = 0
    read_writes = 0       # οι ΔΙΑΒΑΣΕ σε στοιχεία πίνακα δεν μετράνε ως εγγραφές του αλγορίθμου
    try:
        while True:
            ev = gen.send(send)
            send = None
            if isinstance(ev, StepEvent):
                steps += 1
                if steps > max_steps:
                    raise GlossaError("Πάρα πολλά βήματα.", None)
            elif isinstance(ev, InputRequest):
                if not queue:
                    raise GlossaError("Δεν φτάνουν οι τιμές εισόδου.", ev.line)
                send = queue.pop(0)
                if "[" in ev.name:
                    read_writes += 1
    except StopIteration:
        pass
    return {"compare": interp.stats["compare"], "write": interp.stats["write"] - read_writes, "steps": steps}


METRICS = {"Συγκρίσεις στοιχείων": "compare", "Εγγραφές σε στοιχεία": "write", "Εντολές που εκτελέστηκαν": "steps"}
