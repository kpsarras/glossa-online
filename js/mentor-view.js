// Τα στοιχεία του Μέντωρ-ΑΙ, ίδια στη δεξιά στήλη (index.html) και στο δικό του παράθυρο (mentor.html).
export const PANEL = `
  <div class="bar"><span class="owl" data-owl="idle"></span><span class="sub" id="mentor-model"></span><i class="grow"></i>
    <button class="mini" data-act="mentor-new" title="Καθαρίζει τη συζήτηση και ξεκινά από την αρχή">Νέα</button>
    <button class="mini" data-act="mentor-key" title="Πάροχος, κλειδί και μοντέλο">🗝 Κλειδί</button>
    <button class="mini" id="mentor-out" data-act="mentor-window" title="Ο Μέντωρ-ΑΙ σε δικό του παράθυρο, με την ίδια συζήτηση" aria-label="Σε νέο παράθυρο">⧉ Παράθυρο</button></div>
  <div class="scroll" id="mentor-scroll">
    <div class="ai-hello" id="mentor-setup" hidden>
      <span class="owl big" data-owl="welcome"></span>
      <h3>Γεια! Είμαι ο Μέντωρ-ΑΙ.</h3>
      <p>Βοηθώ με τον κώδικά σου και με το μάθημα. Για να δουλέψω, χρειάζομαι ένα δικό σου κλειδί API από πάροχο τεχνητής νοημοσύνης, π.χ. Gemini, Claude ή ChatGPT.</p>
      <button class="primary" data-act="mentor-key">Βάλε το κλειδί σου</button>
    </div>
    <div class="ai-hello" id="mentor-hello" hidden>
      <span class="owl big" data-owl="welcome"></span>
      <h3>Γεια! Είμαι ο Μέντωρ-ΑΙ.</h3>
      <p>Πάτα ένα από τα κουμπιά κάτω και στέλνω αμέσως τον κώδικά σου. Ή γράψε ό,τι θέλεις για το μάθημα.</p>
      <button class="mini" data-mentor="ask" data-ask="Τι είναι η τιμή φρουρός και πότε τη χρησιμοποιώ;">Τι είναι η τιμή φρουρός;</button>
      <button class="mini" data-mentor="ask" data-ask="Πότε προτιμώ ΓΙΑ και πότε ΟΣΟ;">Πότε ΓΙΑ και πότε ΟΣΟ;</button>
    </div>
    <div id="mentor-chat" role="log" aria-label="Συζήτηση με τον Μέντωρ-ΑΙ"></div>
  </div>
  <div class="ai-bottom">
    <div class="ai-quick">
      <button data-mentor="error" title="Στέλνει τον κώδικα και τα μηνύματα λάθους"><b>🐞 Τι φταίει;</b><span class="sub">το λάθος μου</span></button>
      <button data-mentor="hint" title="Στέλνει τον κώδικα"><b>💡 Υπόδειξη</b><span class="sub">χωρίς τη λύση</span></button>
      <button data-mentor="explain" title="Στέλνει τον κώδικα"><b>🔍 Εξήγησε</b><span class="sub">τι κάνει ο κώδικας</span></button>
    </div>
    <div class="ai-write"><textarea id="mentor-text" rows="1" maxlength="2000" placeholder="…ή γράψε τη δική σου ερώτηση" aria-label="Ερώτηση"></textarea><button class="primary" id="mentor-send"></button></div>
    <div class="ai-foot"><label class="check" title="Μαζί με την ερώτησή σου στέλνεται και ο κώδικας του επεξεργαστή"><input type="checkbox" id="mentor-code" checked> Μαζί και ο κώδικας</label><span class="sub">Μπορεί να κάνει λάθη. Μη γράφεις προσωπικά στοιχεία.</span></div>
  </div>
`;
export const KEY_DIALOG = `<dialog id="mentor-key">
  <form method="dialog" autocomplete="off">
    <h2>Κλειδί για τον Μέντωρ-ΑΙ</h2>
    <p>Οι ερωτήσεις πηγαίνουν κατευθείαν στον πάροχο που διαλέγεις και η χρήση χρεώνεται στον δικό σου λογαριασμό.</p>
    <label class="ai-field">Πάροχος <select name="provider"></select></label>
    <label class="ai-field" id="mentor-url">Διεύθυνση <input name="url" type="text" inputmode="url" spellcheck="false" autocomplete="off" placeholder="https://openrouter.ai/api/v1"></label>
    <label class="ai-field">Κλειδί API <span class="share-row"><input type="password" name="key" spellcheck="false" autocomplete="off" placeholder="επικόλλησε εδώ το κλειδί σου"><button type="button" class="mini" id="mentor-show" title="Εμφάνιση ή απόκρυψη" aria-label="Εμφάνιση ή απόκρυψη του κλειδιού">👁</button></span></label>
    <p class="sub" id="mentor-page">Το κλειδί το φτιάχνεις εδώ: <a target="_blank" rel="noopener noreferrer"></a></p>
    <label class="ai-field"><span id="mentor-model-label"></span> <input name="model" spellcheck="false" autocomplete="off"></label>
    <label class="check"><input type="checkbox" name="remember"> Να θυμάται το κλειδί αυτός ο browser</label>
    <p class="sub">Χωρίς αυτό, το κλειδί σβήνεται όταν κλείσεις την καρτέλα. Μην το επιλέγεις σε υπολογιστή που χρησιμοποιούν κι άλλοι, π.χ. στο εργαστήριο.</p>
    <div id="mentor-adults"><label class="check"><input type="checkbox" name="adult"> Είμαι 18 ετών και άνω</label>
      <p class="sub">Το ζητούν οι <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">όροι της Google</a> για το Gemini API.</p></div>
    <p class="sub" id="mentor-terms">Ισχύουν οι όροι και τα όρια ηλικίας του παρόχου.</p>
    <p class="sub">Μαζί με κάθε ερώτηση στέλνονται στον πάροχο ο κώδικας και τα μηνύματα λάθους. Το κλειδί δεν πηγαίνει πουθενά αλλού.</p>
    <p class="note error" id="mentor-key-error" role="alert"></p>
    <div class="actions"><button type="button" class="mini" id="mentor-remove">Αφαίρεση κλειδιού</button><i class="grow"></i><button type="button" class="mini" id="mentor-cancel">Άκυρο</button><button class="primary" value="save">Αποθήκευση</button></div>
  </form>
</dialog>`;
