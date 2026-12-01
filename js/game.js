(() => {
  "use strict";

  // ---------- Réglages ----------
  const GRILLE = 6;                 // 6 x 6
  const NB = GRILLE * GRILLE;       // 36 pièces
  // Points : on part de 100, le plus haut gagne
  const DEPART = 100;
  const COUT_PIECE = 3;             // chaque pièce piochée (la première est gratuite)
  const COUT_ERREUR = 5;            // chaque mauvaise réponse
  const BONUS = { 2: 2, 1: 1, 0: 0, [-1]: 0 }; // précision -> bonus (2 = pile, 1 = à côté, 0 = loin, -1 = auto)
  const CARRE_PRECISION = { 2: "🟩", 1: "🟨", 0: "🟧", [-1]: "⬜" };
  const LANCEMENT = new Date(2026, 11, 1); // jour n°1 (heure locale)

  const MODES = window.MODES;
  const $ = (id) => document.getElementById(id);

  // ---------- Date / jour ----------
  function numeroDuJour(d = new Date()) {
    const minuit = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.max(1, Math.round((minuit - LANCEMENT) / 86400000) + 1);
  }
  const AUJOURDHUI = numeroDuJour();
  const paramJour = parseInt(new URLSearchParams(location.search).get("jour"), 10);
  const JOUR = paramJour >= 1 && paramJour <= AUJOURDHUI ? paramJour : AUJOURDHUI;
  const ARCHIVE = JOUR !== AUJOURDHUI;

  // ---------- Mode courant (tout ce qui suit dépend du mode) ----------
  let MODE, PUZZLES, PUZZLE, ORDRE, etat, stats, INDEX_REPONSES, CANDIDATS;
  const indexMode = (id) => Math.max(0, MODES.findIndex((m) => m.id === id));

  // ---------- Aléatoire déterministe (même ordre pour tout le monde) ----------
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ordreDesPieces(graine) {
    const rng = mulberry32(graine);
    const ordre = [...Array(NB).keys()];
    for (let i = NB - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
    }
    return ordre;
  }

  // ---------- Stockage (protégé : peut échouer en navigation privée) ----------
  const stock = {
    lire(cle, defaut) {
      try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; }
      catch { return defaut; }
    },
    ecrire(cle, val) { try { localStorage.setItem(cle, JSON.stringify(val)); } catch {} },
  };
  const CLE_PARTIE = (mode, j) => `puzzdle:${mode}:partie:${j}`;
  const CLE_STATS = (mode) => `puzzdle:${mode}:stats`;
  const etatVide = () => ({ piochees: 0, posees: 0, precisions: [], reponses: [], statut: "en-cours" });
  const lirePartie = (mode, j) => Object.assign(etatVide(), stock.lire(CLE_PARTIE(mode, j), {}));
  const sauver = () => stock.ecrire(CLE_PARTIE(MODE.id, JOUR), etat);

  function lireStats(mode) {
    const s = Object.assign(
      { jouees: 0, gagnees: 0, serie: 0, serieMax: 0, dernierJourGagne: 0, points: [] },
      stock.lire(CLE_STATS(mode), {})
    );
    if (s.dernierJourGagne < AUJOURDHUI - 1) s.serie = 0; // série cassée si un jour a été sauté
    return s;
  }

  // ---------- Normalisation des réponses ----------
  const normaliser = (s) => s
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[’'`]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(le|la|les|l|un|une|des|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  function indexerReponses() {
    INDEX_REPONSES = new Map();
    CANDIDATS = [];
    PUZZLES.forEach((p) => {
      CANDIDATS.push(p.titre);
      [p.titre, ...(p.alias || [])].forEach((r) => INDEX_REPONSES.set(normaliser(r), p.titre));
    });
    (MODE.leurres || []).forEach((t) => {
      if (!INDEX_REPONSES.has(normaliser(t))) { CANDIDATS.push(t); INDEX_REPONSES.set(normaliser(t), t); }
    });
    CANDIDATS.sort((a, b) => a.localeCompare(b, "fr"));
    const datalist = $("liste-oeuvres");
    datalist.innerHTML = "";
    CANDIDATS.forEach((t) => {
      const o = document.createElement("option");
      o.value = t;
      datalist.appendChild(o);
    });
  }

  const legende = (p) => (p.artiste ? `${p.artiste}, ${p.annee}` : p.info || "");

  // ---------- Score ----------
  const precision = (e, k) => (e.precisions[k] ?? -1); // précision de la k-ième pièce posée
  const bonusTotal = (e = etat) => e.precisions.reduce((t, p) => t + BONUS[p], 0);
  const coutPieces = (e = etat) => COUT_PIECE * Math.max(0, e.piochees - 1);
  function score(e = etat) {
    if (e.statut === "perdu") return 0;
    const brut = DEPART - coutPieces(e) - COUT_ERREUR * e.reponses.length + bonusTotal(e);
    return Math.min(DEPART, Math.max(0, brut)); // 100 = score parfait
  }
  // Distance entre deux cases, diagonales comprises (case voisine = 1)
  const distance = (a, b) => Math.max(
    Math.abs(Math.floor(a / GRILLE) - Math.floor(b / GRILLE)),
    Math.abs((a % GRILLE) - (b % GRILLE))
  );
  const pieceCourante = () => (etat.piochees > etat.posees ? ORDRE[etat.piochees - 1] : null);
  const fini = () => etat.statut !== "en-cours";

  // ---------- Image & rendu des pièces ----------
  let geo = null; // { url, largeurU, hauteurU, decalX, decalY } en unités de pièce
  let image = null; // { url, credit } de l'image du jour

  async function chargerImage(puzzle) {
    const infos = await window.resoudreImage(puzzle);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Image introuvable"));
      i.src = infos.url;
    });
    return { img, infos };
  }

  function calculerGeo(img) {
    // Recadrage "cover" de l'image sur un carré de GRILLE x GRILLE pièces
    const ratio = GRILLE / Math.min(img.naturalWidth, img.naturalHeight);
    const largeurU = img.naturalWidth * ratio;
    const hauteurU = img.naturalHeight * ratio;
    return { url: img.src, largeurU, hauteurU, decalX: (largeurU - GRILLE) / 2, decalY: (hauteurU - GRILLE) / 2 };
  }

  function habiller(el, idx) {
    const l = Math.floor(idx / GRILLE), c = idx % GRILLE;
    el.classList.add("piece");
    el.style.backgroundImage = `url("${geo.url}")`;
    el.style.backgroundSize = `calc(var(--p) * ${geo.largeurU}) calc(var(--p) * ${geo.hauteurU})`;
    el.style.backgroundPosition = `calc(var(--p) * ${-(geo.decalX + c)}) calc(var(--p) * ${-(geo.decalY + l)})`;
  }

  const plateau = $("plateau");
  let cases = [];

  function majTaillePiece() {
    const taille = plateau.clientWidth / GRILLE;
    if (taille > 0) document.documentElement.style.setProperty("--p", taille + "px");
  }

  function construirePlateau() {
    plateau.innerHTML = "";
    cases = [];
    for (let i = 0; i < NB; i++) {
      const d = document.createElement("div");
      d.className = "case";
      d.dataset.i = i;
      d.addEventListener("click", () => poser(i));
      plateau.appendChild(d);
      cases.push(d);
    }
  }

  const estPosee = (idx) => ORDRE.slice(0, etat.posees).includes(idx);

  function rendu() {
    $("sous-titre").textContent = `${MODE.emoji} ${MODE.nom} · Puzzle n°${JOUR}` + (ARCHIVE ? " (archive)" : "");
    $("input-devinette").placeholder = MODE.question;
    renduOnglets();
    $("nb-pieces").textContent = `${etat.piochees}/${NB}`;
    $("nb-erreurs").textContent = etat.reponses.length;
    $("score").textContent = score();

    const precisionCase = new Map(ORDRE.slice(0, etat.posees).map((idx, k) => [idx, precision(etat, k)]));
    if (geo) {
      cases.forEach((d, i) => {
        d.dataset.precision = !fini() && precisionCase.has(i) ? precisionCase.get(i) : "";
        const visible = estPosee(i) || fini();
        if (visible && !d.classList.contains("piece")) {
          habiller(d, i);
          d.classList.add(estPosee(i) ? "posee" : "revelee");
          if (!estPosee(i)) d.style.animationDelay = (Math.random() * 0.5).toFixed(2) + "s";
        }
      });
    }

    const courante = pieceCourante();
    plateau.classList.toggle("actif", courante !== null && !fini());

    const zone = $("piece-courante");
    zone.innerHTML = "";
    zone.classList.toggle("pleine", courante !== null && !fini());
    if (courante !== null && geo && !fini()) {
      const p = document.createElement("div");
      habiller(p, courante);
      zone.appendChild(p);
    }

    const txt = $("main-texte");
    const btn = $("btn-piocher");
    if (fini()) {
      txt.innerHTML = etat.statut === "gagne"
        ? `<strong>Trouvé !</strong> ${PUZZLE.titre} (${legende(PUZZLE)}).`
        : `<strong>Raté…</strong> C'était ${PUZZLE.titre} (${legende(PUZZLE)}).`;
      btn.textContent = "Voir le résultat";
      btn.disabled = false;
    } else if (courante !== null) {
      txt.innerHTML = `<strong>Où va cette pièce ?</strong> Un seul essai.<br>` +
        `Pile dessus : <strong>+2</strong> · juste à côté : <strong>+1</strong>`;
      btn.textContent = "Piocher une pièce";
      btn.disabled = true;
    } else if (etat.piochees >= NB) {
      txt.innerHTML = `<strong>Toutes les pièces sont posées.</strong><br>À toi de deviner !`;
      btn.textContent = "Plus de pièces";
      btn.disabled = true;
    } else {
      txt.innerHTML = etat.piochees === 0
        ? `<strong>Pioche ta première pièce, elle est gratuite.</strong><br>Tu pars de ${DEPART} points : moins tu pioches ensuite, plus tu en gardes.`
        : `Tu as reconnu ? <strong>Devine !</strong><br>Sinon, pioche une autre pièce.`;
      btn.textContent = etat.piochees === 0 ? "Piocher une pièce (gratuite)" : `Piocher une pièce (−${COUT_PIECE})`;
      btn.disabled = !geo;
    }

    $("input-devinette").disabled = fini() || etat.piochees === 0;
    $("btn-deviner").disabled = fini() || etat.piochees === 0;
    $("btn-abandon").hidden = fini() || etat.piochees === 0;

    const liste = $("mauvaises-reponses");
    liste.innerHTML = "";
    etat.reponses.forEach((r) => {
      const li = document.createElement("li");
      li.textContent = r;
      liste.appendChild(li);
    });
  }

  // ---------- Actions ----------
  function piocher() {
    if (fini()) return ouvrir("modal-resultat");
    if (pieceCourante() !== null || etat.piochees >= NB || !geo) return;
    etat.piochees++;
    sauver();
    rendu();
  }

  function flash(i, classe, duree) {
    const d = cases[i];
    d.classList.remove(classe);
    void d.offsetWidth; // relance l'animation
    d.classList.add(classe);
    setTimeout(() => d.classList.remove(classe), duree);
  }

  function poser(i) {
    const courante = pieceCourante();
    if (courante === null || fini() || estPosee(i)) return;
    // Un seul essai : la pièce rejoint toujours sa vraie place, le bonus dépend de la distance
    const d = distance(i, courante);
    const p = d === 0 ? 2 : d === 1 ? 1 : 0;
    etat.precisions[etat.posees] = p;
    etat.posees++;
    sauver();
    rendu();
    if (d > 0) {
      flash(i, p === 1 ? "vise-proche" : "vise-loin", 700);
      flash(courante, "arrivee", 900);
    }
    toast(p === 2 ? "Pile au bon endroit ! +2"
      : p === 1 ? "Juste à côté ! +1"
      : `Raté de ${d} cases, la pièce rejoint sa place`);
  }

  function deviner(e) {
    e.preventDefault();
    if (fini() || etat.piochees === 0) return;
    const input = $("input-devinette");
    const saisie = input.value.trim();
    if (!saisie) return;
    const titre = INDEX_REPONSES.get(normaliser(saisie));
    if (titre === undefined) {
      toast("Réponse inconnue : choisis une suggestion de la liste");
      return;
    }
    input.value = "";
    if (titre === PUZZLE.titre) return terminer("gagne");
    if (etat.reponses.includes(titre)) return toast("Tu l'as déjà proposée !");
    etat.reponses.push(titre);
    // Mauvaise réponse : la pièce en main se pose toute seule (sans bonus) et une nouvelle arrive
    if (pieceCourante() !== null) { etat.precisions[etat.posees] = -1; etat.posees++; }
    const nouvelle = etat.piochees < NB;
    if (nouvelle) etat.piochees++;
    sauver();
    rendu();
    toast(nouvelle
      ? `Raté ! −${COUT_ERREUR}, et voici une nouvelle pièce (−${COUT_PIECE})`
      : `Raté ! −${COUT_ERREUR}`);
  }

  function abandonner() {
    if (fini()) return;
    if (confirm("Abandonner le puzzle du jour ? Ta série sera remise à zéro.")) terminer("perdu");
  }

  function terminer(statut) {
    etat.statut = statut;
    if (pieceCourante() !== null) { etat.precisions[etat.posees] = -1; etat.posees++; }
    sauver();
    if (!ARCHIVE) {
      stats.jouees++;
      if (statut === "gagne") {
        stats.gagnees++;
        stats.serie = stats.dernierJourGagne === JOUR - 1 ? stats.serie + 1 : 1;
        stats.serieMax = Math.max(stats.serieMax, stats.serie);
        stats.dernierJourGagne = JOUR;
        stats.points.push(score());
      } else {
        stats.serie = 0;
      }
      stock.ecrire(CLE_STATS(MODE.id), stats);
    }
    rendu();
    setTimeout(() => ouvrir("modal-resultat"), statut === "gagne" ? 900 : 300);
  }

  // ---------- Partage ----------
  function textePartage() {
    const carres = new Map(ORDRE.slice(0, etat.piochees).map((idx, k) => [idx, CARRE_PRECISION[precision(etat, k)]]));
    let grille = "";
    for (let l = 0; l < GRILLE; l++) {
      for (let c = 0; c < GRILLE; c++) grille += carres.get(l * GRILLE + c) || "⬛";
      grille += "\n";
    }
    const entete = etat.statut === "gagne"
      ? `⭐ ${score()} points · ${etat.piochees} pièce${etat.piochees > 1 ? "s" : ""}` +
        (etat.reponses.length ? ` ${"❌".repeat(etat.reponses.length)}` : "")
      : `🟥 Pas trouvé (${etat.piochees} pièces)`;
    const lien = location.protocol.startsWith("http") ? "\n" + location.origin + location.pathname : "";
    const autres = MODES.filter((m) => m !== MODE).map((m) => {
      const p = lirePartie(m.id, JOUR);
      if (p.statut === "gagne") return `${m.emoji} ${score(p)}`;
      if (p.statut === "perdu") return `${m.emoji} ✗`;
      return null;
    }).filter(Boolean);
    const recap = autres.length ? `\nAussi : ${autres.join(" · ")}` : "";
    return `Puzzdle #${JOUR} · ${MODE.emoji} ${MODE.nom}\n${entete}\n${grille.trimEnd()}${recap}${lien}`;
  }

  async function partager() {
    const txt = textePartage();
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text: txt });
        return;
      }
      await navigator.clipboard.writeText(txt);
      toast("Résultat copié !");
    } catch {
      toast("Impossible de copier : sélectionne le texte à la main");
    }
  }

  // ---------- Modales ----------
  function ouvrir(id) {
    if (id === "modal-resultat") remplirResultat();
    if (id === "modal-stats") remplirStats();
    if (id === "modal-archives") remplirArchives();
    const m = $(id);
    if (!m.open) m.showModal();
  }

  function remplirResultat() {
    const gagne = etat.statut === "gagne";
    $("resultat-titre").textContent = gagne ? "Bravo ! 🎉" : "Dommage…";
    $("resultat-image").src = image ? image.url : "";
    $("resultat-image").alt = PUZZLE.titre;
    $("resultat-oeuvre").innerHTML = "";
    const em = document.createElement("em");
    em.textContent = PUZZLE.titre;
    $("resultat-oeuvre").append(em, legende(PUZZLE));
    $("resultat-credit").href = image ? image.credit : "#";
    const suivant = prochainModeAFaire();
    $("btn-mode-suivant").hidden = !suivant;
    if (suivant) $("btn-mode-suivant").textContent = `Mode suivant : ${suivant.emoji} ${suivant.nom} →`;
    const s_ = (n) => (n > 1 ? "s" : "");
    $("resultat-score").textContent = gagne
      ? `${score()} points : ${etat.piochees} pièce${s_(etat.piochees)} (−${coutPieces()}), ` +
        `${etat.reponses.length} erreur${s_(etat.reponses.length)} (−${COUT_ERREUR * etat.reponses.length}), ` +
        `bonus de placement +${bonusTotal()}`
      : `Tu as pioché ${etat.piochees} pièce${etat.piochees > 1 ? "s" : ""}.`;
    $("partage-apercu").textContent = textePartage();
  }

  const TRANCHES = [[90, 999], [80, 89], [70, 79], [60, 69], [50, 59], [0, 49]];
  function remplirStats() {
    $("stats-titre").textContent = `Statistiques · ${MODE.emoji} ${MODE.nom}`;
    const pct = stats.jouees ? Math.round((100 * stats.gagnees) / stats.jouees) : 0;
    const meilleur = stats.points.length ? Math.max(...stats.points) : "–";
    $("stats-grille").innerHTML = [
      [stats.jouees, "Jouées"], [pct + "%", "Victoires"], [stats.serie, "Série"], [meilleur, "Meilleur score"],
    ].map(([v, l]) => `<div><strong>${v}</strong><span>${l}</span></div>`).join("");

    const max = Math.max(1, ...TRANCHES.map(([a, b]) => stats.points.filter((s) => s >= a && s <= b).length));
    const scoreJour = !ARCHIVE && etat.statut === "gagne" ? score() : null;
    $("distribution").innerHTML = TRANCHES.map(([a, b]) => {
      const n = stats.points.filter((s) => s >= a && s <= b).length;
      const label = b === 999 ? `${a}+` : a === 0 ? `< ${b + 1}` : `${a}–${b}`;
      const ici = scoreJour !== null && scoreJour >= a && scoreJour <= b;
      return `<div class="barre"><label>${label}</label><div class="${ici ? "aujourdhui" : ""}" style="width:${8 + (92 * n) / max}%">${n}</div></div>`;
    }).join("");
  }

  function remplirArchives() {
    $("archives-texte").textContent = `${MODE.emoji} ${MODE.nom} : rejoue les puzzles passés (ça ne compte pas dans tes stats).`;
    const zone = $("liste-archives");
    zone.innerHTML = "";
    for (let j = AUJOURDHUI; j >= 1; j--) {
      const a = document.createElement("a");
      a.href = lienVers(MODE.id, j);
      a.textContent = "#" + j;
      const p = stock.lire(CLE_PARTIE(MODE.id, j), null);
      if (p && p.statut === "gagne") a.classList.add("gagne");
      if (p && p.statut === "perdu") a.classList.add("perdu");
      if (j === JOUR) a.classList.add("courant");
      zone.appendChild(a);
    }
  }

  // ---------- Toast & compte à rebours ----------
  let minuteurToast;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("visible");
    clearTimeout(minuteurToast);
    minuteurToast = setTimeout(() => t.classList.remove("visible"), 2200);
  }

  function compteARebours() {
    const maintenant = new Date();
    const demain = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + 1);
    const s = Math.max(0, Math.floor((demain - maintenant) / 1000));
    const f = (n) => String(n).padStart(2, "0");
    $("compte-a-rebours").textContent = `${f(Math.floor(s / 3600))}:${f(Math.floor((s % 3600) / 60))}:${f(s % 60)}`;
  }

  // ---------- Modes ----------
  function lienVers(mode, j) {
    const q = new URLSearchParams();
    if (mode !== MODES[0].id) q.set("mode", mode);
    if (j !== AUJOURDHUI) q.set("jour", j);
    const qs = q.toString();
    return location.pathname + (qs ? "?" + qs : "");
  }

  function prochainModeAFaire() {
    const i = MODES.indexOf(MODE);
    const ordre = [...MODES.slice(i + 1), ...MODES.slice(0, i)];
    return ordre.find((m) => lirePartie(m.id, JOUR).statut === "en-cours") || null;
  }

  function renduOnglets() {
    const nav = $("modes");
    if (!nav.children.length) {
      MODES.forEach((m) => {
        const b = document.createElement("button");
        b.dataset.mode = m.id;
        b.innerHTML = `<span class="emoji">${m.emoji}</span>${m.nom}<span class="etat"></span>`;
        b.addEventListener("click", () => changerMode(m.id));
        nav.appendChild(b);
      });
    }
    [...nav.children].forEach((b) => {
      const p = lirePartie(b.dataset.mode, JOUR);
      b.classList.toggle("actif", b.dataset.mode === MODE.id);
      b.classList.toggle("gagne", p.statut === "gagne");
      b.classList.toggle("perdu", p.statut === "perdu");
      b.classList.toggle("en-cours", p.statut === "en-cours" && p.piochees > 0);
    });
  }

  let chargementId = 0;
  function changerMode(id) {
    MODE = MODES[indexMode(id)];
    PUZZLES = MODE.puzzles;
    PUZZLE = PUZZLES[(JOUR - 1) % PUZZLES.length];
    ORDRE = ordreDesPieces(JOUR * 7919 + indexMode(id) * 104729 + 1234567);
    etat = lirePartie(MODE.id, JOUR);
    stats = lireStats(MODE.id);
    indexerReponses();
    history.replaceState(null, "", lienVers(MODE.id, JOUR));
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());

    geo = null;
    construirePlateau();
    $("input-devinette").value = "";
    $("chargement").hidden = false;
    $("chargement").textContent = "Chargement de l'image du jour…";
    rendu();

    const id_ = ++chargementId;
    image = null;
    chargerImage(PUZZLE)
      .then(({ img, infos }) => {
        if (id_ !== chargementId) return; // l'utilisateur a changé de mode entre-temps
        image = infos;
        geo = calculerGeo(img);
        $("chargement").hidden = true;
        rendu();
        if (!stock.lire("puzzdle:vu-aide", false)) {
          stock.ecrire("puzzdle:vu-aide", true);
          ouvrir("modal-aide");
        }
      })
      .catch(() => {
        if (id_ !== chargementId) return;
        $("chargement").textContent = "Impossible de charger l'image du jour. Vérifie ta connexion et recharge la page.";
      });
  }

  // ---------- Initialisation ----------
  function init() {
    majTaillePiece();
    new ResizeObserver(majTaillePiece).observe(plateau);

    $("btn-piocher").addEventListener("click", piocher);
    $("form-devinette").addEventListener("submit", deviner);
    $("btn-abandon").addEventListener("click", abandonner);
    $("btn-partager").addEventListener("click", partager);
    $("btn-mode-suivant").addEventListener("click", () => {
      const m = prochainModeAFaire();
      if (m) changerMode(m.id);
    });
    $("btn-aide").addEventListener("click", () => ouvrir("modal-aide"));
    $("btn-stats").addEventListener("click", () => ouvrir("modal-stats"));
    $("btn-archives").addEventListener("click", () => ouvrir("modal-archives"));
    document.querySelectorAll("dialog").forEach((d) => {
      d.querySelectorAll(".fermer, [data-fermer]").forEach((b) => b.addEventListener("click", () => d.close()));
      d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // clic sur le fond
    });

    compteARebours();
    setInterval(compteARebours, 1000);
    changerMode(new URLSearchParams(location.search).get("mode") || MODES[0].id);
  }

  init();
})();
