"use strict";
/* ---------- Speicher ---------- */
const KEY = "eug:";
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* privat */ } }
};

/* ---------- Format ---------- */
const nf = (n, d = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (n, d = 2) => nf(n, d) + " €";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------- Steuermodell 2026 (§ 32a EStG, vereinfacht) ---------- */
function est(x) {
  x = Math.floor(x);
  if (x <= 12348) return 0;
  if (x <= 17799) { const y = (x - 12348) / 1e4; return Math.floor((914.51 * y + 1400) * y); }
  if (x <= 69878) { const z = (x - 17799) / 1e4; return Math.floor((173.10 * z + 2397) * z + 1034.87); }
  if (x <= 277825) return Math.floor(0.42 * x - 11135.63);
  return Math.floor(0.45 * x - 19470.38);
}
const soli = e => e <= 20350 ? 0 : Math.min(0.055 * e, 0.119 * (e - 20350));
const BBG_RV = 101400, BBG_KV = 69750;
/* Arbeitnehmeranteile 2026: RV 9,3 %, AV 1,3 %, KV 7,3 % + 1,45 % (halber Ø-Zusatzbeitrag), PV 1,8 % + 0,6 % Kinderlosenzuschlag */
function payroll(bruttoM, { kist = true, kinderlos = true } = {}) {
  const J = bruttoM * 12, r = Math.min(J, BBG_RV), k = Math.min(J, BBG_KV);
  const rv = r * 0.093, av = r * 0.013, kv = k * 0.0875, pv = k * (kinderlos ? 0.024 : 0.018);
  const vors = rv + k * (0.07 + 0.0145) + pv;
  const zve = Math.max(0, J - 1230 - 36 - vors);
  const e = est(zve), s = soli(e), ki = kist ? e * 0.08 : 0;
  const tax = e + s + ki, sv = rv + av + kv + pv;
  return { J, zve, e, s, ki, rv, av, kv, pv, tax, sv, net: J - tax - sv };
}
const HADIYE = payroll(2800);

/* ---------- Bausteine ---------- */
function material(tag, title, body, source, kind = "official") {
  const k = kind === "model" ? `<span class="model">Modellrechnung</span>` : kind === "book" ? `<span class="model">Buchdaten</span>` : kind === "none" ? "" : `<span class="official">amtliche Daten</span>`;
  return `<section class="card material"><h3><span class="mtag">${tag}</span>${title}${k}</h3>${body}<p class="source">${source}</p></section>`;
}
function bookRef(txt) { return `<p class="bookref">Im Buch: ${txt}</p>`; }

/* Schreibaufgabe: Musterlösung schaltet erst nach realistischem Umfang frei (keine Anzeige) */
const WRITE = {};
const plain = s => s.replace(/<[^>]+>/g, "");
const needLen = id => Math.floor(plain(WRITE[id].solution).length * 0.5);
function writeTask(id, num, prompt, tip, solution, checks) {
  WRITE[id] = { solution, checks };
  const val = store.get("w:" + id, "");
  const unlocked = val.trim().length >= needLen(id);
  return `<section class="card task" data-write="${id}">
    <div class="task-head"><span class="task-num">Aufgabe ${num}</span></div>
    <p>${prompt}</p>
    <details class="tip"><summary>Tipp</summary><div class="tip-body">${tip}</div></details>
    <label class="fl" for="ta-${id}">Deine Antwort</label>
    <textarea id="ta-${id}" data-id="${id}" spellcheck="true">${esc(val)}</textarea>
    <div class="saved" id="sv-${id}"></div>
    <div class="btnrow"><button type="button" class="btn" data-sol="${id}" ${unlocked ? "" : "disabled"}>Musterlösung anzeigen</button></div>
    <div id="sol-${id}" hidden></div>
  </section>`;
}
function solHtml(id) {
  const w = WRITE[id], done = store.get("c:" + id, []);
  return `<div class="solution"><h4>Musterlösung</h4>${w.solution}
    <h4 style="margin-top:12px">Selbstcheck: Hast du ...</h4>
    <ul class="checklist">${w.checks.map((c, i) => `<li><input type="checkbox" id="ck-${id}-${i}" data-ck="${id}" data-i="${i}" ${done.includes(i) ? "checked" : ""}><label for="ck-${id}-${i}">${c}</label></li>`).join("")}</ul></div>`;
}

/* Quiz */
const QUIZ = {};
function quiz(id, items) {
  QUIZ[id] = items;
  return `<div data-quiz="${id}">` + items.map((q, qi) => `<div class="q"><div class="q-text">${q.q}</div><div class="opts">${q.o.map((o, oi) => `<button type="button" class="opt" data-q="${id}" data-qi="${qi}" data-oi="${oi}">${o}</button>`).join("")}</div><div class="fb" id="fb-${id}-${qi}" aria-live="polite"></div></div>`).join("") + `</div>`;
}

/* Zuordnung */
const ASSIGN = {};
function assign(id, cats, items) {
  ASSIGN[id] = { cats, items };
  const st = store.get("a:" + id, {});
  return `<div class="assign-list" data-assign="${id}">` + items.map((it, i) => `<div class="assign" id="as-${id}-${i}"><span class="txt">${it[0]}</span><span class="seg" role="group" aria-label="Zuordnung">${cats.map((c, ci) => `<button type="button" data-as="${id}" data-i="${i}" data-c="${ci}" aria-pressed="${st[i] === ci}">${c}</button>`).join("")}</span></div>`).join("") +
    `</div><div class="btnrow"><button type="button" class="btn primary" data-ascheck="${id}">Zuordnung prüfen</button></div><div class="fb" id="asfb-${id}" aria-live="polite"></div>`;
}

/* Notizfeld ohne Musterlösung (Beobachtungsbogen) */
function note(id, label, ph = "") {
  return `<label class="fl" for="nt-${id}">${label}</label><textarea id="nt-${id}" data-note="${id}" placeholder="${esc(ph)}" class="short">${esc(store.get("n:" + id, ""))}</textarea>`;
}

/* ---------- Stationen ---------- */
const S = [];

/* 0 Start */
S.push({ short: "Start", title: "Start", render: () => `
  <div class="hero single">
    <p class="kicker">Wirtschaft und Recht 11: Steuern und soziale Sicherung</p>
    <h1>Effizient und gerecht?</h1>
    <p class="lead">Der Staat nimmt jedes Jahr fast eine Billion Euro an Steuern ein und gibt einen großen Teil davon für soziale Sicherung aus. Ob das System gut ist, hängt davon ab, woran man es misst. Heute baust du dir dafür ein Prüfraster und wendest es an.</p>
  </div>
  <section class="card">
    <h3>Zwei Holzfäller, ein Baum</h3>
    <div class="duo">
      <div class="duo-item"><b>Anna</b><span>sägt mit der Handsäge. Nach drei Stunden fällt der Baum. Sie ist erschöpft.</span></div>
      <div class="duo-item"><b>Ben</b><span>nimmt die Motorsäge. Nach zehn Minuten fällt der Baum. Er braucht etwas Benzin.</span></div>
    </div>
    ${quiz("holz", [
      { q: "Wer hat effektiv gearbeitet?", o: ["Nur Anna", "Nur Ben", "Beide"], a: 2, e: "Beide haben ihr Ziel erreicht: Der Baum liegt." },
      { q: "Wer hat effizient gearbeitet?", o: ["Anna", "Ben", "Keiner von beiden"], a: 1, e: "Ben erreicht dasselbe Ziel mit viel weniger Zeit und Kraft." }
    ])}
    ${bookRef("M1 und M2, S. 32")}
  </section>
  ${writeTask("s1", "1 (Kap. 1.7)", `<span class="op">Grenze</span> anhand von M1 und M2 die Begriffe „Effektivität“ und „Effizienz“ voneinander <span class="op">ab</span>. Übertrage die Begriffe anschließend auf ein Steuersystem.`,
    `Effektivität fragt nur, <i>ob</i> ein Ziel erreicht wird. Effizienz fragt, <i>mit welchem Aufwand</i>. Was wäre bei einer Steuer das Ziel, was der Aufwand?`,
    `<p><b>Effektivität</b> beschreibt den Grad der Zielerreichung: Eine Maßnahme ist effektiv, wenn sie das vorgegebene Ziel erreicht, unabhängig davon, wie viele Ressourcen dafür eingesetzt werden. <b>Effizienz</b> beschreibt das Verhältnis von Ergebnis und Aufwand: Eine Maßnahme ist effizient, wenn das Ziel mit möglichst geringem Einsatz von Zeit, Geld oder Arbeit erreicht wird (ökonomisches Prinzip). Effizienz setzt also Effektivität voraus.</p><p>In M1 sind beide Holzfäller effektiv, weil der Baum fällt. Effizient ist nur der Holzfäller mit der Motorsäge, da er dasselbe Ergebnis mit deutlich weniger Aufwand erreicht.</p><p><b>Übertragung:</b> Ein Steuersystem ist effektiv, wenn es die geplanten Einnahmen erzielt (und gegebenenfalls Lenkungs- oder Verteilungsziele erreicht). Effizient ist es, wenn es dies mit möglichst geringen Erhebungskosten für Finanzverwaltung und Steuerpflichtige und mit möglichst wenig unerwünschten Verhaltensänderungen schafft.</p>`,
    ["beide Begriffe sauber definiert?", "erklärt, dass Effizienz Effektivität voraussetzt?", "M1 als Beispiel genutzt?", "die Begriffe auf ein Steuersystem übertragen?"])}
  <section class="card flat">
    <h3>So arbeitest du</h3>
    <p>Zehn Stationen führen dich durch das Thema. Wische nach links oder rechts oder nutze die Knöpfe unten. Deine Antworten werden in diesem Browser gespeichert. Musterlösungen werden sichtbar, sobald du selbst ausführlich geantwortet hast.</p>
    <p class="small muted">Kennzeichnung: <span class="official">amtliche Daten</span> stammen aus Gesetzen und Angaben von Ministerien. <span class="model">Modellrechnung</span> sind vereinfachte eigene Rechnungen. <span class="model">Buchdaten</span> stammen aus startup.WR 11 (Stand 2023).</p>
  </section>`
});

/* 1 Prüfraster */
const DIM = [
  { k: "bed", n: "Bedarfsgerechtigkeit", s: "Jeder erhält, was er zum Leben braucht.", l: "Wer seinen Bedarf nicht selbst decken kann, etwa wegen Krankheit, Alter oder Arbeitslosigkeit, erhält Unterstützung. Maßstab ist die Not, nicht die Leistung. Beispiele: Grundsicherung, steuerfreies Existenzminimum." },
  { k: "cha", n: "Chancengerechtigkeit", s: "Alle haben vergleichbare Startchancen.", l: "Herkunft, Geschlecht oder Vermögen der Eltern sollen nicht über den Lebensweg entscheiden. Der Staat gleicht Startnachteile aus, nicht Ergebnisse. Beispiele: kostenlose Schulbildung, BAföG, Erbschaftsteuer." },
  { k: "gen", n: "Generationengerechtigkeit", s: "Heutige Politik belastet die Jungen nicht übermäßig.", l: "Die heute lebende Generation soll ihre Bedürfnisse nicht auf Kosten künftiger Generationen befriedigen, etwa durch hohe Schulden oder Rentenversprechen, die Jüngere kaum finanzieren können." },
  { k: "lei", n: "Leistungsgerechtigkeit", s: "Wer mehr leistet, soll mehr haben, und wer mehr leisten kann, mehr tragen.", l: "Erstens soll sich Anstrengung lohnen (Lohnabstand). Zweitens sollen Lasten nach der wirtschaftlichen Leistungsfähigkeit verteilt werden: Starke Schultern tragen mehr. Beispiel: progressive Einkommensteuer." }
];
S.push({ short: "Raster", title: "Unser Prüfraster", render: () => {
  const open = store.get("dim", -1);
  return `<h2>Das magische Viereck der sozialen Gerechtigkeit</h2>
  <p class="lead">Gerechtigkeit hat mindestens vier Dimensionen. Tippe auf eine Ecke, um sie zu lesen. Die Pfeile zeigen: Jede Ecke steht mit jeder anderen in Spannung.</p>
  <section class="card">
    <div class="viereck" role="group" aria-label="Vier Dimensionen sozialer Gerechtigkeit">
      <svg class="vlines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M28 18H72M28 82H72M18 30V70M82 30V70M28 30L72 70M72 30L28 70" stroke="var(--accent)" stroke-width=".6" fill="none" stroke-dasharray="2 1.5" vector-effect="non-scaling-stroke"/></svg>
      ${DIM.map((d, i) => `<button type="button" class="vcorner v${i}${open === i ? " on" : ""}" data-dim="${i}" aria-expanded="${open === i}"><b>${d.n}</b><span>${d.s}</span></button>`).join("")}
    </div>
    <div class="dimtext" id="dimText" aria-live="polite">${open >= 0 ? `<b>${DIM[open].n}:</b> ${DIM[open].l}` : `<span class="muted">Wähle eine Ecke.</span>`}</div>
    ${bookRef("M3, S. 33")}
  </section>
  <section class="card"><h3>Welche Gerechtigkeit steckt dahinter?</h3><p class="small muted">Ordne jede Maßnahme der Dimension zu, die sie vor allem stärkt.</p>
  ${assign("dims", ["Bedarf", "Chancen", "Generationen", "Leistung"], [
    ["Ein Einkommen bis 12.348 € im Jahr bleibt steuerfrei (2026).", 0],
    ["Wer doppelt so viel verdient, zahlt mehr als doppelt so viel Einkommensteuer.", 3],
    ["Studierende aus Familien mit wenig Geld erhalten BAföG.", 1],
    ["Die Schuldenbremse begrenzt neue Kredite des Staates.", 2],
    ["Kinderlose zahlen einen höheren Beitrag zur Pflegeversicherung.", 2],
    ["Wer länger in die Rentenkasse einzahlt, bekommt später mehr Rente.", 3],
    ["Das Grundsicherungsgeld deckt Miete und einen Regelsatz.", 0]
  ])}</section>
  ${writeTask("s2", "2 (Kap. 1.7)", `<span class="op">Begründe</span> anhand von Beispielen, dass es sich bei M3 um ein magisches Viereck handelt, dass also nie alle Dimensionen gleichzeitig erfüllt sein können. <span class="op">Erläutere</span> dazu die Bedeutung der vier Dimensionen.`,
    `Suche Maßnahmen, die eine Ecke stärken und dabei eine andere schwächen. Beispiele: höheres Grundsicherungsgeld, höhere Renten heute, eine höhere Erbschaftsteuer, ein höherer Spitzensteuersatz.`,
    `<p>„Magisch“ heißt das Viereck, weil die vier Ziele zwar alle erstrebenswert sind, sich aber nicht gleichzeitig vollständig verwirklichen lassen: Wer eine Dimension stärkt, schwächt meist eine andere.</p><p><b>Bedarf gegen Leistung:</b> Ein höheres Grundsicherungsgeld deckt den Bedarf besser. Zugleich schrumpft der Abstand zum Lohn von Geringverdienern, und die Finanzierung belastet die Steuerzahler stärker. Wer arbeitet, empfindet das als ungerecht.</p><p><b>Bedarf gegen Generationen:</b> Höhere Renten sichern heutige Rentner besser ab, müssen im Umlageverfahren aber von immer weniger Erwerbstätigen bezahlt werden. Die Jungen tragen höhere Beiträge und bekommen später womöglich weniger.</p><p><b>Chancen gegen Leistung:</b> Eine höhere Erbschaftsteuer verringert ungleiche Startchancen. Sie greift aber auf Vermögen zu, das die Eltern erarbeitet und bereits versteuert haben, und kann Familienunternehmen belasten.</p><p><b>Leistung gegen Generationen:</b> Steuersenkungen für Leistungsträger auf Kredit entlasten heute, verschieben die Rückzahlung aber auf künftige Generationen.</p><p>Politik muss die Dimensionen daher gewichten. Diese Gewichtung ist ein Werturteil: Parteien und Interessengruppen kommen zu unterschiedlichen Lösungen, weil sie verschiedenen Ecken mehr Gewicht geben.</p>`,
    ["den Begriff „magisch“ erklärt?", "alle vier Dimensionen kurz erläutert?", "mindestens zwei konkrete Zielkonflikte mit Beispiel begründet?", "erklärt, dass Politik gewichten muss (Werturteil)?"])}`;
}});

/* 2 Gute Steuern */
S.push({ short: "Kriterien", title: "Was ist eine gute Steuer?", render: () => `
  <h2>Was ist eine gute Steuer?</h2>
  <p class="lead">Ökonomen suchen seit Jahrzehnten nach der optimalen Steuer. Ein Problem dabei: Menschen reagieren auf Steuern. Sie weichen aus.</p>
  ${material("M4", "Ausweichreaktion in der Gastronomie", `
    <div class="kpis"><div class="kpi"><b>19 %</b><span>Speisen im Restaurant bis Ende 2025</span></div><div class="kpi"><b>7 %</b><span>Speisen im Restaurant seit 1.1.2026</span></div><div class="kpi"><b>19 %</b><span>Getränke im Restaurant weiterhin</span></div></div>
    <p>Seit 2026 gilt für Speisen im Restaurant dauerhaft der ermäßigte Umsatzsteuersatz. Für Getränke bleibt es bei 19 %. Bietet ein Restaurant ein Menü mit Getränk zu einem Preis an, muss es den Preis aufteilen: Speise zu 7 %, Getränk zu 19 %. Ähnlich im Supermarkt: Mineralwasser kostet 19 %, Milch 7 %. Wird ein Produkt höher besteuert als ein ähnliches, weichen Kunden auf das günstigere aus. Dem Staat entgehen Einnahmen, und die Kunden kaufen nicht mehr das, was sie eigentlich wollten.</p>`,
    "Quelle: Bundesrat, Zustimmung zur Steuersenkung auf Speisen am 19.12.2025; IHK-Informationen zur Gastronomie 2026. Text: eigene Darstellung nach Buch M4.")}
  <section class="card"><h3>Prüfe dein Verständnis</h3>${quiz("krit", [
    { q: "Was ist eine Ausweichreaktion?", o: ["Der Staat senkt eine Steuer.", "Bürger ändern ihr Verhalten, um eine Steuer zu vermeiden.", "Unternehmen zahlen die Steuer verspätet."], a: 1, e: "Zum Beispiel Limonade statt Mineralwasser kaufen oder Einkommen ins Ausland verlagern." },
    { q: "Warum verursacht die Aufteilung „Speise 7 %, Getränk 19 %“ Kosten?", o: ["Restaurants müssen jeden Menüpreis aufteilen und dokumentieren.", "Gäste zahlen dadurch immer mehr.", "Das Finanzamt bekommt weniger Personal."], a: 0, e: "Solche Erhebungs- und Befolgungskosten machen eine Steuer weniger effizient." }
  ])}</section>
  ${writeTask("s3", "3 (Kap. 1.7)", `<span class="op">Entwickle</span> unter Zuhilfenahme von M4 Kriterien, denen eine gesamtwirtschaftlich effiziente Steuer genügen sollte.`,
    `Denke an zwei Arten von Kosten: Was kostet die Erhebung selbst (Finanzamt, Steuererklärung)? Und was kostet es, wenn Menschen wegen der Steuer anders handeln?`,
    `<p>Eine gesamtwirtschaftlich effiziente Steuer sollte folgenden Kriterien genügen:</p><ul><li><b>Geringe Erhebungskosten:</b> Die Verwaltung beim Finanzamt soll wenig Personal und Geld binden.</li><li><b>Geringe Befolgungskosten:</b> Bürger und Unternehmen sollen mit wenig Zeit und Beratung auskommen. Dafür braucht es einfache Regeln mit wenigen Ausnahmen; die Aufteilung von Menüpreisen zeigt, wie Ausnahmen Kosten erzeugen.</li><li><b>Möglichst geringe Ausweichreaktionen:</b> Die Steuer soll Entscheidungen von Konsumenten und Produzenten kaum verzerren. Dafür eignen sich eine breite Bemessungsgrundlage und einheitliche, eher niedrige Sätze, weil dann ähnliche Güter gleich behandelt werden und Ausweichen sich nicht lohnt.</li><li><b>Ergiebigkeit:</b> Die Steuer soll bei vertretbaren Kosten hohe Einnahmen bringen.</li><li><b>Schwer zu umgehen:</b> Hinterziehung und legale Steuergestaltung sollen sich kaum lohnen.</li><li><b>Wachstumsverträglichkeit:</b> Anreize zu arbeiten, zu investieren und zu sparen sollen erhalten bleiben.</li></ul>`,
    ["Erhebungs- und Befolgungskosten unterschieden?", "Ausweichreaktionen als Effizienzverlust erklärt?", "einfache Regeln und einheitliche Sätze gefordert?", "das Beispiel aus M4 genutzt?"])}
  ${writeTask("s4", "4 (Kap. 1.7)", `<span class="op">Entwickle</span> unter Beachtung von M3 und M4 Kriterien, denen eine sozial gerechte Einkommensteuer genügen sollte.`,
    `Nimm jede Ecke des Vierecks und frage: Was müsste eine Einkommensteuer dafür leisten? Prüfe am Ende, ob deine Kriterien mit der Effizienz in Konflikt geraten.`,
    `<p>Eine sozial gerechte Einkommensteuer sollte sich an den Dimensionen aus M3 orientieren:</p><ul><li><b>Leistungsfähigkeitsprinzip (Leistungsgerechtigkeit):</b> Gleich hohe Einkommen werden gleich besteuert (horizontale Gerechtigkeit). Höhere Einkommen tragen eine höhere Last, auch prozentual (vertikale Gerechtigkeit, Progression). Alle Einkunftsarten, auch Kapitalerträge, sollten gleich behandelt werden.</li><li><b>Steuerfreies Existenzminimum (Bedarfsgerechtigkeit):</b> Was man zum Leben braucht, bleibt unversteuert (Grundfreibetrag); Kinder und besondere Belastungen mindern die Steuer.</li><li><b>Chancengerechtigkeit:</b> Die Steuer finanziert Bildung und Ausgleich von Startnachteilen und darf den Aufstieg nicht durch extreme Grenzbelastungen bei kleinen Einkommen bremsen.</li><li><b>Generationengerechtigkeit:</b> Das Aufkommen soll die Staatsaufgaben dauerhaft decken, damit Lasten nicht über Schulden in die Zukunft verschoben werden.</li><li><b>Leistungsanreiz:</b> Mehrarbeit muss sich weiterhin lohnen; die Grenzbelastung darf nicht abschreckend hoch sein.</li></ul><p><b>Konflikt mit der Effizienz:</b> Jede Ausnahme für Familien oder besondere Lagen macht die Steuer gerechter, aber komplizierter. Hohe Grenzsteuersätze verstärken Ausweichreaktionen. Gerechtigkeit und Effizienz müssen deshalb abgewogen werden.</p>`,
    ["das Leistungsfähigkeitsprinzip (horizontal und vertikal) genannt?", "das steuerfreie Existenzminimum begründet?", "Chancen- und Generationengerechtigkeit einbezogen?", "den Zielkonflikt mit der Effizienz angesprochen?"])}`
});

/* 3 Doku */
const BRILLEN = [
  ["A", "Leistungsgerechtigkeit", "Wer trägt im Film wie viel? Zahlen starke Schultern wirklich mehr? Wie wird Arbeit im Vergleich zu Vermögen belastet?"],
  ["B", "Bedarfsgerechtigkeit", "Wie geht es den Menschen mit kleinem Einkommen? Bleibt genug zum Leben? Wo hilft der Staat, wo nicht?"],
  ["C", "Chancengerechtigkeit", "Wer hat welche Startbedingungen? Welche Rolle spielen Erbschaften und Vermögen der Eltern?"],
  ["D", "Generationengerechtigkeit", "Wo werden Lasten auf Jüngere oder künftige Generationen verschoben? Wer profitiert heute?"],
  ["E", "Effizienz", "Wo ist das System kompliziert oder teuer in der Erhebung? Wo weichen Menschen legal aus, etwa durch Steuergestaltung?"]
];
S.push({ short: "Doku", title: "Doku: Auf der Suche nach fairen Steuern", render: () => {
  const b = store.get("brille", -1);
  return `<h2>Doku: Auf der Suche nach fairen Steuern</h2>
  <p class="lead">Die ZDF-Doku begleitet Menschen mit kleinem, mittlerem und hohem Einkommen und fragt, warum Arbeit so hoch besteuert wird und wie Vermögende legal Steuern sparen.</p>
  <section class="card film">
    <div class="filmrow">
      <div class="playbox" aria-hidden="true"><svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="23" fill="var(--accent)"/><path d="M19 15 34 24 19 33Z" fill="var(--accent-ink)"/></svg></div>
      <div><b>„Deutschland, wie gerecht bist du? Auf der Suche nach fairen Steuern“</b><br><span class="small muted">ZDF, 2025, in der ZDFmediathek bis 25.11.2030</span><div class="btnrow"><a class="btn primary" href="https://www.zdf.de/video/dokus/deutschland-wie-gerecht-bist-du-100/gerechte-steuern-in-deutschland-100" target="_blank" rel="noopener">In der ZDFmediathek öffnen</a></div></div>
    </div>
  </section>
  <section class="card"><h3>Deine Brille</h3><p class="small muted">Deine Lehrkraft teilt dir eine Brille zu. Achte im Film nur auf diese Perspektive.</p>
    <div class="seg brillen" role="group" aria-label="Brille wählen">${BRILLEN.map((x, i) => `<button type="button" data-brille="${i}" aria-pressed="${b === i}"><span class="bl">${x[0]}</span> ${x[1]}</button>`).join("")}</div>
    <div id="brilleBox">${brilleHtml(b)}</div>
  </section>
  <section class="card flat"><h3>Nach dem Film</h3><p>Stellt eure Belege in der Klasse vor. Verknüpft sie in den nächsten Stationen mit der Einkommensteuer und der Umsatzsteuer.</p></section>`;
}});
function brilleHtml(b) {
  if (b < 0) return `<p class="muted" style="margin-top:12px">Wähle zuerst deine Brille.</p>`;
  const x = BRILLEN[b];
  return `<div class="brille-q"><b>Leitfragen ${x[0]}: ${x[1]}</b><p>${x[2]}</p></div>
    ${note("b" + b + "-1", "Beleg 1 aus dem Film", "Was passiert? Wer sagt was?")}
    ${note("b" + b + "-2", "Beleg 2 aus dem Film")}
    ${note("b" + b + "-u", "Dein vorläufiges Urteil aus Sicht deiner Brille")}`;
}

/* 4 Einkommensteuer */
S.push({ short: "ESt", title: "Die Einkommensteuer", render: () => {
  const v = store.get("zve", 40000);
  return `<h2>Die Einkommensteuer</h2>
  <p class="lead">Die Einkommensteuer ist progressiv: Mit steigendem Einkommen steigt nicht nur der Betrag, sondern auch der Anteil, den man abgibt.</p>
  ${material("M5", "Grenz- und Durchschnittssteuersatz 2026", `
    <svg class="chart-svg" id="tarifChart" viewBox="0 0 640 260" role="img" aria-label="Grenzsteuersatz und Durchschnittssteuersatz 2026 in Abhängigkeit vom zu versteuernden Einkommen"></svg>
    <div class="legend"><span><i style="background:var(--accent)"></i>Grenzsteuersatz</span><span><i style="background:var(--c-sv)"></i>Durchschnittssteuersatz</span></div>
    <label class="fl" for="zve">Zu versteuerndes Jahreseinkommen: <span id="zveOut">${eur(v, 0)}</span></label>
    <input type="range" id="zve" min="0" max="320000" step="1000" value="${v}">
    <div class="kpis" id="zveRes"></div>`,
    "Modellrechnung nach § 32a Einkommensteuergesetz, Tarif 2026, ohne Solidaritätszuschlag und Kirchensteuer. Grundfreibetrag 12.348 €, Spitzensteuersatz 42 % ab 69.879 €, Reichensteuer 45 % ab 277.826 € (amtlich).", "model")}
  ${material("M6", "Wer zahlt wie viel Einkommensteuer?", `
    <div class="tri">
      <div><b>78,3 %</b><span>des Aufkommens zahlen die oberen 25 % der Steuerpflichtigen</span></div>
      <div><b>15,9 %</b><span>zahlen die nächsten 25 %</span></div>
      <div><b>5,8 %</b><span>zahlt die untere Hälfte</span></div>
    </div>`, "Buch M6, S. 34, nach Bundesministerium der Finanzen, Datensammlung zur Steuerpolitik (Stand 2023). Neuere Werte liegen in ähnlicher Größenordnung.", "book")}
  <section class="card"><h3>Lies das Diagramm</h3>${quiz("est", [
    { q: "Jemand verdient 70.000 € statt 69.000 €. Wie viel der zusätzlichen 1.000 € geht als Einkommensteuer weg?", o: ["Etwa 140 €", "Etwa 420 €", "Etwa 700 €"], a: 1, e: "Ab 69.879 € gilt der Grenzsteuersatz 42 %, für den letzten Euro auch knapp davor fast 42 %." },
    { q: "Warum liegt der Durchschnittssteuersatz immer unter dem Grenzsteuersatz?", o: ["Weil die ersten Euro steuerfrei oder niedrig besteuert sind.", "Weil Reiche Rabatt bekommen.", "Weil der Soli fehlt."], a: 0, e: "Auch Spitzenverdiener zahlen auf ihre ersten 12.348 € keine Steuer." },
    { q: "Ab welchem zu versteuernden Einkommen ist man 2026 „Spitzenverdiener“ im Sinne des Tarifs?", o: ["Ab 12.348 €", "Ab 69.879 €", "Ab 277.826 €"], a: 1, e: "Dann greift der Spitzensteuersatz von 42 %." }
  ])}</section>
  ${writeTask("s5", "5 (Kap. 1.7)", `<span class="op">Erkläre</span> anhand der Grafik M5 Besonderheiten des deutschen Einkommensteuertarifs.`,
    `Gehe die Zonen von links nach rechts durch. Erkläre den Unterschied zwischen Grenz- und Durchschnittssteuersatz an einem Zahlenbeispiel mit dem Schieberegler.`,
    `<p>Der Tarif 2026 besteht aus mehreren Zonen. Bis zum <b>Grundfreibetrag</b> von 12.348 € fällt keine Steuer an (Nullzone); so bleibt das Existenzminimum steuerfrei. Danach setzt der <b>Eingangssteuersatz</b> von 14 % ein. Es folgen zwei <b>linear-progressive Zonen</b>: Der Grenzsteuersatz steigt bis 17.799 € steil auf rund 24 % und danach flacher bis 42 %. Ab 69.879 € gilt der <b>Spitzensteuersatz</b> von 42 % konstant (Proportionalzone), ab 277.826 € die <b>Reichensteuer</b> von 45 %.</p><p>Der <b>Grenzsteuersatz</b> gibt an, wie viel vom nächsten verdienten Euro an den Staat geht. Der <b>Durchschnittssteuersatz</b> ist die gesamte Steuer geteilt durch das Einkommen, also die tatsächliche Belastung. Er liegt immer darunter und nähert sich dem Grenzsteuersatz nur langsam an. Beispiel: Bei 30.000 € beträgt der Grenzsteuersatz 28 %, der Durchschnittssteuersatz nur 14,1 %; bei 100.000 € sind es 42 % und 30,9 %. Wer in eine höhere Zone kommt, zahlt den höheren Satz also nur auf den darüber liegenden Teil.</p><p>Auffällig ist der steile Anstieg in der ersten Progressionszone: Schon kleine und mittlere Einkommen haben hohe Grenzbelastungen. Laut M6 zahlen die oberen 25 % der Steuerpflichtigen rund 78 % des Aufkommens, die untere Hälfte nur knapp 6 %.</p>`,
    ["Grundfreibetrag und seinen Zweck erklärt?", "alle Zonen mit Grenzen und Sätzen genannt?", "Grenz- und Durchschnittssteuersatz an einem Zahlenbeispiel unterschieden?", "M6 zur Verteilung der Last einbezogen?"])}`;
}, after: () => updateZve() });
function updateZve() {
  const i = document.getElementById("zve"); if (!i) return;
  const x = +i.value, e = est(x), avg = x ? e / x * 100 : 0, mg = (est(x + 1000) - e) / 10;
  document.getElementById("zveOut").textContent = eur(x, 0);
  document.getElementById("zveRes").innerHTML = `<div class="kpi"><b>${eur(e, 0)}</b><span>Einkommensteuer im Jahr</span></div><div class="kpi"><b>${nf(avg, 1)} %</b><span>Durchschnittssteuersatz</span></div><div class="kpi"><b>${nf(mg, 0)} %</b><span>Grenzsteuersatz</span></div>`;
  drawTarif(x);
}
function drawTarif(mark) {
  const svg = document.getElementById("tarifChart"); if (!svg) return;
  const W = 640, H = 260, L = 44, R = 12, T = 12, B = 30, X = v => L + v / 320000 * (W - L - R), Y = p => T + (1 - p / 50) * (H - T - B);
  let g = "", a = "";
  for (let v = 0; v <= 320000; v += 1000) { const e = est(v); g += `${v ? "L" : "M"}${X(v).toFixed(1)},${Y(v ? (est(v + 1000) - e) / 10 : 0).toFixed(1)}`; a += `${v ? "L" : "M"}${X(v).toFixed(1)},${Y(v ? e / v * 100 : 0).toFixed(1)}`; }
  let grid = "";
  [0, 14, 24, 42, 45].forEach(p => grid += `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(p) + 5}" text-anchor="end">${p} %</text>`);
  [0, 100000, 200000, 300000].forEach(v => grid += `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">${v / 1000} T€</text>`);
  svg.innerHTML = grid + `<path d="${g}" fill="none" stroke="var(--accent)" stroke-width="3"/><path d="${a}" fill="none" stroke="var(--c-sv)" stroke-width="3"/><line x1="${X(mark)}" x2="${X(mark)}" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-dasharray="4 4"/>`;
}

/* 5 Umsatzsteuer */
S.push({ short: "USt", title: "Die Umsatzsteuer", render: () => `
  <h2>Die Umsatzsteuer</h2>
  <p class="lead">Die Umsatzsteuer (Mehrwertsteuer) war 2025 mit rund 310 Mrd. € die größte Einnahmequelle des Staates. Sie steckt in fast jedem Preis.</p>
  <section class="card material"><h3><span class="mtag">M7</span>So funktioniert die Umsatzsteuer</h3>
    <div class="flow"><div class="node">Kundin kauft ein<small>zahlt Preis inkl. Steuer</small></div><div class="arr" aria-hidden="true">→</div><div class="node">Unternehmen<small>zieht gezahlte Vorsteuer ab</small></div><div class="arr" aria-hidden="true">→</div><div class="node">Finanzamt<small>erhält die Differenz</small></div></div>
    <p>Die Umsatzsteuer ist eine <b>indirekte Steuer</b>: Das Unternehmen führt sie ab (Steuerschuldner), die Konsumentin trägt sie (Steuerträgerin). Bei der Einkommensteuer sind beide dieselbe Person, sie ist eine <b>direkte Steuer</b>.</p>
    <p class="source">Eigene Darstellung nach Buch M7, S. 34. Aufkommen 2025: Bundesministerium der Finanzen (310,2 Mrd. € inkl. Einfuhrumsatzsteuer).</p>
  </section>
  <section class="card"><h3><span class="mtag">M8</span>19 % oder 7 %? Stand 2026</h3><p class="small muted">Ordne zu. Achtung: Seit 2026 hat sich etwas geändert, das Buch zeigt noch den alten Stand.</p>
  ${assign("ust", ["19 %", "7 %"], [
    ["Schnitzel im Restaurant", 1], ["Apfelschorle im Restaurant", 0], ["Brot vom Bäcker", 1], ["Smartphone", 0],
    ["Schulbuch", 1], ["Busticket im Nahverkehr", 1], ["Mineralwasser im Supermarkt", 0], ["Turnschuhe", 0], ["Hotelübernachtung", 1]
  ])}</section>
  ${material("M9", "Wie stark belastet die Umsatzsteuer, gemessen am Einkommen?", `
    <div class="tbl-wrap"><table><thead><tr><th></th><th>Haushalt A</th><th>Haushalt B</th></tr></thead><tbody>
      <tr><td>Nettoeinkommen im Monat</td><td>1.500 €</td><td>6.000 €</td></tr>
      <tr><td>davon konsumiert</td><td>1.500 € (100 %)</td><td>3.900 € (65 %)</td></tr>
      <tr><td>darin enthaltene Umsatzsteuer (Annahme: 12 % der Ausgaben)</td><td>180 €</td><td>468 €</td></tr>
      <tr class="sum"><td>Umsatzsteuer in % des Einkommens</td><td>12,0 %</td><td>7,8 %</td></tr></tbody></table></div>
    <div class="stackcmp"><div><span>A</span><div class="sbar"><i style="width:${12 / 14 * 100}%"></i></div><b>12,0 %</b></div><div><span>B</span><div class="sbar"><i style="width:${7.8 / 14 * 100}%"></i></div><b>7,8 %</b></div></div>`,
    "Eigene vereinfachte Modellrechnung. Der Anteil von 12 % ist eine Annahme für einen Mix aus 19-%-, 7-%- und steuerfreien Ausgaben (z. B. Miete).", "model")}
  ${writeTask("s6", "6 (Kap. 1.7)", `<span class="op">Erkläre</span> anhand von M7 Unterschiede zwischen Einkommensteuer und Umsatzsteuer.`,
    `Vergleiche nach Kriterien: Wer trägt sie, wer führt sie ab? Was wird besteuert? Wie verläuft der Steuersatz? Werden persönliche Verhältnisse berücksichtigt? Wie wirkt sie im Verhältnis zum Einkommen (M9)?`,
    `<p><b>Steuerträger und Erhebung:</b> Die Einkommensteuer ist eine direkte Steuer: Wer das Einkommen erzielt, schuldet und trägt sie; bei Arbeitnehmern zieht der Arbeitgeber sie als Lohnsteuer ab. Die Umsatzsteuer ist eine indirekte Steuer: Unternehmen führen sie ab, getragen wird sie von den Endverbrauchern über den Preis.</p><p><b>Bemessungsgrundlage:</b> Die Einkommensteuer knüpft am Einkommen an (Einkommensentstehung), die Umsatzsteuer am Konsum (Einkommensverwendung).</p><p><b>Tarif und persönliche Lage:</b> Die Einkommensteuer ist progressiv (0 bis 45 %) und berücksichtigt persönliche Verhältnisse wie Kinder, Familienstand oder Werbungskosten. Die Umsatzsteuer ist proportional (19 % oder 7 %) und für alle gleich, egal ob Millionärin oder Schüler.</p><p><b>Verteilungswirkung:</b> Weil Haushalte mit kleinem Einkommen fast alles ausgeben, Wohlhabende aber einen Teil sparen, wirkt die Umsatzsteuer gemessen am Einkommen regressiv: In M9 zahlt Haushalt A 12 %, Haushalt B nur 7,8 % seines Einkommens. Die Einkommensteuer wirkt dagegen progressiv.</p><p><b>Bedeutung:</b> Beide sind die wichtigsten Einnahmequellen des Staates: 2025 brachte die Umsatzsteuer rund 310 Mrd. €, Lohn- und veranlagte Einkommensteuer zusammen rund 341 Mrd. €.</p>`,
    ["direkte und indirekte Steuer unterschieden?", "Bemessungsgrundlage (Einkommen gegen Konsum) genannt?", "progressiv gegen proportional erklärt?", "die regressive Wirkung der Umsatzsteuer mit M9 belegt?"])}
  ${writeTask("s7", "7 (Kap. 1.7)", `<span class="op">Beurteile</span> die Ausgestaltung der Einkommensteuer (M5, M6) sowie der Umsatzsteuer (M7, M8) im Hinblick auf Effizienz und soziale Gerechtigkeit. Nutze auch deine Belege aus der Doku.`,
    `Prüfe beide Steuern mit dem Raster: Effizienz und die vier Ecken. Wäge ab und komme zu einem begründeten Gesamturteil. Belege aus der Doku (zum Beispiel zur Besteuerung von Vermögen und Kapitalerträgen) machen dein Urteil stärker.`,
    `<p><b>Einkommensteuer, Gerechtigkeit:</b> Durch den Grundfreibetrag ist das Existenzminimum geschützt (Bedarfsgerechtigkeit). Die Progression setzt das Leistungsfähigkeitsprinzip um: Die oberen 25 % tragen rund 78 % des Aufkommens. Kritisch ist, dass Kapitalerträge pauschal mit 25 % Abgeltungsteuer belastet werden, Arbeitseinkommen aber bis 42 bzw. 45 %. Wer von Vermögen lebt, kann so geringer belastet sein als jemand mit hohem Arbeitseinkommen; das widerspricht der Leistungs- und Chancengerechtigkeit, wie auch die Doku zeigt. Zudem greift der Spitzensteuersatz schon bei gut verdienenden Fachkräften.</p><p><b>Einkommensteuer, Effizienz:</b> Sie ist ergiebig, aber durch viele Ausnahmen kompliziert; Steuererklärungen und Finanzverwaltung verursachen hohe Kosten. Hohe Grenzsteuersätze können Arbeitsanreize mindern und Ausweichreaktionen auslösen.</p><p><b>Umsatzsteuer, Effizienz:</b> Sie ist einfach zu erheben, sehr ergiebig und kaum zu umgehen, weil Unternehmen sie abführen. Die Ausnahmen mit 7 % verursachen aber Abgrenzungsprobleme (Speise 7 %, Getränk 19 %; Milch 7 %, Mineralwasser 19 %) und Ausweichreaktionen.</p><p><b>Umsatzsteuer, Gerechtigkeit:</b> Gemessen am Einkommen wirkt sie regressiv und belastet Geringverdiener relativ stärker (M9). Der ermäßigte Satz soll das abmildern, ist aber ungenau: Von 7 % auf Restaurantessen und Hotelübernachtungen profitieren Wohlhabende besonders.</p><p><b>Gesamturteil:</b> Die beiden Steuern ergänzen sich: Die progressive Einkommensteuer gleicht die regressive Wirkung der Umsatzsteuer teilweise aus. Verbesserungsbedarf besteht bei der Gleichbehandlung von Arbeits- und Kapitaleinkommen, bei der Vereinfachung und bei zielgenaueren Ermäßigungen. Wie das Urteil ausfällt, hängt davon ab, wie stark man Effizienz gegenüber den Gerechtigkeitsdimensionen gewichtet.</p>`,
    ["beide Steuern nach Effizienz beurteilt?", "beide Steuern nach mehreren Gerechtigkeitsdimensionen beurteilt?", "Argumente abgewogen statt nur aufgezählt?", "Belege aus Material oder Doku genutzt?", "ein begründetes Gesamturteil formuliert?"])}`
});

/* 6 Sozialversicherung (Expertengruppe 1) */
S.push({ short: "Sozialvers.", title: "Expertengruppe 1: Sozialversicherung", render: () => {
  const p = HADIYE, m = v => eur(v / 12);
  return `<p class="kicker">Gruppenpuzzle · Expertengruppe 1</p><h2>Die Sozialversicherung</h2>
  <p class="lead">Fünf Versicherungen schützen gegen die großen Lebensrisiken. Fast alle Arbeitnehmerinnen und Arbeitnehmer sind pflichtversichert.</p>
  ${material("M1", "Lohnabrechnung 2026: ledig, kinderlos, Bayern, 2.800 € brutto", `
    <div class="tbl-wrap"><table><thead><tr><th>Position</th><th>Satz Arbeitnehmer</th><th>Monat</th></tr></thead><tbody>
      <tr class="sum"><td>Bruttogehalt</td><td></td><td>${eur(2800)}</td></tr>
      <tr><td>Lohnsteuer</td><td>Tarif</td><td>${m(p.e)}</td></tr>
      <tr><td>Solidaritätszuschlag</td><td></td><td>${m(p.s)}</td></tr>
      <tr><td>Kirchensteuer</td><td>8 % der Lohnsteuer</td><td>${m(p.ki)}</td></tr>
      <tr><td>Rentenversicherung</td><td>9,3 %</td><td>${m(p.rv)}</td></tr>
      <tr><td>Krankenversicherung</td><td>7,3 % + 1,45 %</td><td>${m(p.kv)}</td></tr>
      <tr><td>Pflegeversicherung</td><td>1,8 % + 0,6 %</td><td>${m(p.pv)}</td></tr>
      <tr><td>Arbeitslosenversicherung</td><td>1,3 %</td><td>${m(p.av)}</td></tr>
      <tr class="sum"><td>Summe Sozialversicherung</td><td></td><td>${m(p.sv)}</td></tr>
      <tr class="sum"><td>Netto</td><td></td><td>${m(p.net)}</td></tr></tbody></table></div>
    <p class="small muted">Den gleichen Betrag zur Renten-, Kranken- und Arbeitslosenversicherung zahlt zusätzlich der Arbeitgeber, zur Pflegeversicherung 1,8 %. Die Unfallversicherung zahlt er allein.</p>`,
    "Modellrechnung mit amtlichen Sätzen 2026: RV 18,6 %, KV 14,6 % plus durchschnittlicher Zusatzbeitrag 2,9 %, PV 3,6 % plus 0,6 % Kinderlosenzuschlag, AV 2,6 %; Lohnsteuer vereinfacht nach § 32a EStG. Das Buch (M1, S. 36) zeigt dieselbe Person mit Werten von 2023.", "model")}
  <section class="card"><h3><span class="mtag">M2</span>Welche Versicherung zahlt?</h3>
  ${assign("saeulen", ["Rente", "Kranken", "Pflege", "Unfall", "Arbeitslos"], [
    ["Eine Auszubildende stürzt auf dem Weg zum Betrieb und muss operiert werden.", 3],
    ["Ein 67-Jähriger geht in den Ruhestand und erhält monatlich Geld.", 0],
    ["Eine Angestellte hat eine Grippe und geht zum Hausarzt.", 1],
    ["Ein Mitarbeiter verliert seinen Job und erhält 60 % seines letzten Nettolohns.", 4],
    ["Eine Großmutter kann sich nicht mehr selbst versorgen und braucht einen Pflegedienst.", 2],
    ["Ein Lackierer erkrankt durch Lösungsmittel an einer Berufskrankheit.", 3]
  ])}${bookRef("M2, S. 37")}</section>
  ${writeTask("k1", "1 (Kap. 1.8)", `<span class="op">Arbeite</span> aus M1 und M2 die Säulen der sozialen Sicherung in Deutschland <span class="op">heraus</span>.`,
    `Nenne für jede der fünf Versicherungen das abgesicherte Risiko, typische Leistungen und wer die Beiträge zahlt. Wer steht über dem System, wer setzt es um?`,
    `<p>Die soziale Sicherung beruht auf fünf Säulen der gesetzlichen Sozialversicherung. Der <b>Staat</b> setzt die Regeln und kontrolliert, die <b>Träger</b> (z. B. Krankenkassen, Deutsche Rentenversicherung, Bundesagentur für Arbeit) setzen sie um. Arbeitgeber und Arbeitnehmer finanzieren sie grundsätzlich je zur Hälfte.</p><ul><li><b>Rentenversicherung</b> (18,6 %): sichert den Lebensstandard im Alter und bei Erwerbsminderung durch Rentenzahlungen.</li><li><b>Krankenversicherung</b> (14,6 % plus Zusatzbeitrag): übernimmt Behandlungskosten, Medikamente und Prävention, zahlt Krankengeld.</li><li><b>Pflegeversicherung</b> (3,6 %, Kinderlose mehr): unterstützt Pflegebedürftige mit Pflegegeld und Sachleistungen.</li><li><b>Arbeitslosenversicherung</b> (2,6 %): zahlt Arbeitslosengeld und fördert die Jobsuche.</li><li><b>Unfallversicherung</b>: zahlt bei Arbeits- und Wegeunfällen sowie Berufskrankheiten; Beiträge zahlt allein der Arbeitgeber.</li></ul><p>Ergänzt wird die Sozialversicherung durch steuerfinanzierte Leistungen wie das Grundsicherungsgeld und das Kindergeld.</p>`,
    ["alle fünf Versicherungen mit Risiko und Leistung genannt?", "die Beitragssätze aus M1 genutzt?", "Rolle von Staat und Trägern erklärt?", "die Finanzierung (paritätisch, Unfall nur Arbeitgeber) genannt?"])}
  ${writeTask("k2", "2 (Kap. 1.8)", `<span class="op">Erkläre</span> die unterschiedlichen Prozentsätze der Sozialversicherungen in der Lohnabrechnung M1 und <span class="op">ermittle</span>, von welcher Größe die Höhe der Sozialversicherungsbeiträge abhängt.`,
    `Warum ist der Rentenbeitrag so viel höher als der zur Arbeitslosenversicherung? Warum zahlt die Arbeitnehmerin bei der Pflege mehr als die Hälfte? Und: Hängt der Beitrag vom Alter oder Gesundheitszustand ab?`,
    `<p>Die Arbeitnehmerin zahlt jeweils etwa die Hälfte der Beitragssätze, die andere Hälfte trägt der Arbeitgeber (Parität). Die Sätze unterscheiden sich, weil die Versicherungen unterschiedlich viel Geld brauchen: Die Rentenversicherung finanziert Millionen laufender Renten und benötigt daher den höchsten Satz (18,6 %, Arbeitnehmeranteil 9,3 %). Die Krankenversicherung hat einen allgemeinen Satz von 14,6 % plus einen kassenindividuellen Zusatzbeitrag (2026 im Durchschnitt 2,9 %); im Modell zahlt die Arbeitnehmerin 7,3 % + 1,45 %. Bei der Pflegeversicherung (3,6 %) zahlen Kinderlose ab 23 Jahren einen Zuschlag von 0,6 %, den sie allein tragen; deshalb zahlt die kinderlose Arbeitnehmerin 2,4 %. Die Arbeitslosenversicherung kommt mit 2,6 % aus.</p><p>Die Höhe der Beiträge hängt allein vom <b>Bruttoarbeitsentgelt</b> ab, und zwar nur bis zur <b>Beitragsbemessungsgrenze</b> (2026: 8.450 € im Monat für Renten- und Arbeitslosenversicherung, 5.812,50 € für Kranken- und Pflegeversicherung). Alter, Geschlecht oder Gesundheitszustand spielen keine Rolle. Bei 2.800 € brutto zahlt die Arbeitnehmerin im Modell ${eur(HADIYE.sv / 12)} im Monat.</p>`,
    ["Parität erklärt?", "unterschiedlichen Finanzbedarf als Grund genannt?", "Zusatzbeitrag und Kinderlosenzuschlag erklärt?", "Bruttolohn und Beitragsbemessungsgrenze als Bezugsgröße ermittelt?"])}
  ${writeTask("k3", "3 (Kap. 1.8)", `<span class="op">Begründe</span>, dass die gesetzlich vorgeschriebene Sozialversicherung (Pflichtversicherung) dem Solidaritätsprinzip („Einer für alle, alle für einen“) entspricht (M2).`,
    `Vergleiche mit einer privaten Versicherung: Wonach richtet sich dort der Beitrag? Was würde passieren, wenn junge und gesunde Menschen austreten dürften?`,
    `<p>Das Solidaritätsprinzip bedeutet, dass die Versichertengemeinschaft die Risiken des Einzelnen gemeinsam trägt. In der Sozialversicherung richten sich die <b>Beiträge nach der Leistungsfähigkeit</b> (Prozentsatz vom Lohn), die <b>Leistungen nach dem Bedarf</b>: In der Krankenversicherung erhält eine Geringverdienerin dieselbe Behandlung wie ein Gutverdiener, obwohl sie weniger einzahlt. Ehepartner ohne Einkommen und Kinder sind beitragsfrei mitversichert.</p><p>Die <b>Versicherungspflicht</b> ist dafür Voraussetzung: Dürften junge, gesunde oder gut verdienende Menschen austreten, blieben nur die „schlechten Risiken“ zurück und die Beiträge würden stark steigen. Die Pflicht verhindert diese Risikoauslese und sorgt dafür, dass alle Beschäftigten sich gegenseitig absichern. Auch die Beteiligung der Arbeitgeber ist Ausdruck dieser Solidarität.</p><p>Eingeschränkt wird das Prinzip dadurch, dass die Rentenversicherung sich stärker nach den eingezahlten Beiträgen richtet (Äquivalenz) und Beamte, viele Selbstständige sowie Gutverdiener in private Systeme ausweichen können.</p>`,
    ["das Solidaritätsprinzip definiert?", "Beiträge nach Leistungsfähigkeit, Leistungen nach Bedarf erklärt?", "die Rolle der Pflicht (keine Risikoauslese) begründet?", "Grenzen des Prinzips genannt?"])}
  ${writeTask("k4", "4 (Kap. 1.8)", `<span class="op">Beurteile</span> die Finanzierung der Pflichtversicherungen im Hinblick auf soziale Gerechtigkeit (M1, M2).`,
    `Rechne nach: Wie viel Prozent ihres Bruttolohns zahlt jemand mit 2.800 € und jemand mit 10.000 € im Monat? Denke an die Beitragsbemessungsgrenze, an Kapitaleinkommen und an den demografischen Wandel.`,
    `<p><b>Für eine gerechte Finanzierung spricht:</b> Die Beiträge steigen mit dem Einkommen (Leistungsgerechtigkeit), die Leistungen richten sich nach dem Bedarf (Bedarfsgerechtigkeit). Familien werden durch die beitragsfreie Mitversicherung entlastet, Kinderlose tragen bei der Pflege einen Zuschlag, was Erziehungsleistung anerkennt (Generationengerechtigkeit). Arbeitgeber tragen die Hälfte.</p><p><b>Dagegen spricht:</b> Wegen der Beitragsbemessungsgrenze sinkt die Belastung oberhalb der Grenze prozentual. Bei 2.800 € zahlt die Arbeitnehmerin rund 21,8 % ihres Bruttolohns, bei 10.000 € im Monat sind es nur rund 15,4 % (Modellrechnung); die Finanzierung wirkt in diesem Bereich regressiv. Beitragspflichtig sind zudem nur Arbeitseinkommen, nicht Kapital- oder Mieteinkünfte. Beamte, viele Selbstständige und privat Versicherte beteiligen sich nicht am Solidarausgleich. Im Umlageverfahren müssen außerdem immer weniger Junge für immer mehr Ältere zahlen, was die Generationengerechtigkeit belastet.</p><p><b>Urteil:</b> Die Finanzierung ist im unteren und mittleren Einkommensbereich weitgehend solidarisch, die Solidarität endet aber an der Bemessungsgrenze und an der Grenze der Pflichtversicherung. Reformvorschläge wie eine höhere Bemessungsgrenze oder die Einbeziehung weiterer Einkommen und Personengruppen zielen darauf, diese Lücken zu schließen, verursachen aber eigene Probleme (Belastung von Fachkräften, Abwanderung in Privatversicherung).</p>`,
    ["Argumente für und gegen die Gerechtigkeit abgewogen?", "die Beitragsbemessungsgrenze mit Zahlen erklärt?", "fehlende Einkommensarten oder Personengruppen genannt?", "Generationengerechtigkeit einbezogen?", "ein begründetes Urteil formuliert?"])}`;
}});

/* 7 Grundsicherung (Expertengruppe 2) */
const REGEL = [["Nahrung, alkoholfreie Getränke", 34.70], ["Freizeit, Unterhaltung, Kultur", 9.76], ["Verkehr", 8.97], ["Post und Telekommunikation", 8.94], ["Wohnen, Energie, Instandhaltung", 8.48], ["Bekleidung, Schuhe", 8.30], ["Andere Waren und Dienstleistungen", 7.98], ["Innenausstattung, Haushaltsgeräte", 6.09], ["Gesundheitspflege", 3.82], ["Beherbergung, Gaststätten", 2.61], ["Bildung", 0.36]];
S.push({ short: "Grundsich.", title: "Expertengruppe 2: Grundsicherung", render: () => {
  const max = 34.7;
  return `<p class="kicker">Gruppenpuzzle · Expertengruppe 2</p><h2>Vom Bürgergeld zur neuen Grundsicherung</h2>
  <div class="update"><b>Aktualisierung zum Buch:</b> M3 und M4 im Buch (S. 37 und 38) beschreiben das Bürgergeld mit Stand 2023. Seit dem 1. Juli 2026 gilt die <b>neue Grundsicherung</b>. Die wichtigsten Unterschiede siehst du unten.</div>
  ${material("M3", "Was hat sich geändert?", `
    <div class="tbl-wrap"><table class="cmp"><thead><tr><th>Regelung</th><th>Bürgergeld (2023 bis Juni 2026)</th><th>Neue Grundsicherung (seit 1.7.2026)</th></tr></thead><tbody>
      <tr><td>Name der Leistung</td><td>Bürgergeld</td><td>Grundsicherungsgeld</td></tr>
      <tr><td>Regelsatz Alleinstehende</td><td>502 € (2023), 563 € (2024 bis 2026)</td><td>563 € (2026 Nullrunde)</td></tr>
      <tr><td>Vermögen</td><td>im ersten Jahr bis 40.000 € geschützt (Karenzzeit)</td><td>keine Karenzzeit mehr, Schonvermögen nach Alter gestaffelt</td></tr>
      <tr><td>Weiterbildung oder Job?</td><td>Weiterbildung kann Vorrang haben</td><td>Vermittlungsvorrang: Arbeitsaufnahme geht in der Regel vor</td></tr>
      <tr><td>Pflichtverletzungen</td><td>gestaffelte, eher milde Kürzungen</td><td>deutlich strengere Kürzungen, bei Arbeitsverweigerung bis zum Wegfall des Regelbedarfs</td></tr>
      <tr><td>Wohnkosten</td><td>im ersten Jahr in tatsächlicher Höhe</td><td>auch im ersten Jahr mit Obergrenze</td></tr></tbody></table></div>`,
    "Quellen: Bundesregierung, „Neue Grundsicherung löst Bürgergeld ab“ (2026); Bundesagentur für Arbeit; Gesetz verkündet im Bundesgesetzblatt am 22.04.2026. Vereinfachte Darstellung, Einzelheiten nach SGB II.")}
  ${material("M4", "Wofür sind die 563 € gedacht?", `
    <div class="bars">${REGEL.map(([l, v], i) => `<div class="bar${i > 3 ? " alt" : ""}"><span class="lab">${l}</span><span class="track" style="--w:${(v / max * 100).toFixed(1)}"><span class="fill"></span><span class="val">${nf(v, 1)} % ≈ ${eur(563 * v / 100)}</span></span></div>`).join("")}</div>
    <div class="kpis"><div class="kpi"><b>${eur(563 * 0.347 / 30)}</b><span>für Essen und Trinken pro Tag</span></div><div class="kpi"><b>${eur(563 * 0.0036)}</b><span>für Bildung im Monat</span></div><div class="kpi"><b>+ Miete</b><span>Wohn- und Heizkosten werden zusätzlich übernommen</span></div></div>`,
    "Anteile: Buch M4, S. 38 (Regelsatz 2023). Euro-Beträge: eigene Modellrechnung mit dem Regelsatz 2026 von 563 € unter der Annahme gleicher Anteile.", "model")}
  ${writeTask("k5", "5 (Kap. 1.8)", `<span class="op">Beurteile</span> die Regelungen zur Grundsicherung im Hinblick auf wirtschaftliche Effizienz und soziale Gerechtigkeit (M3, M4). Berücksichtige den Wechsel vom Bürgergeld zur neuen Grundsicherung.`,
    `Reicht der Regelsatz für ein menschenwürdiges Leben (Bedarf)? Lohnt sich Arbeit im Vergleich (Leistung)? Hilft der Vermittlungsvorrang dauerhaft aus der Arbeitslosigkeit (Chancen, Effizienz)?`,
    `<p><b>Bedarfsgerechtigkeit:</b> Die Grundsicherung sichert das soziokulturelle Existenzminimum: Regelsatz von 563 € plus Wohn- und Heizkosten und Kranken- und Pflegeversicherung. Rechnerisch bleiben aber nur rund 6,50 € am Tag für Essen und 2 € im Monat für Bildung; Sozialverbände halten das für zu knapp. Strengere Kürzungen können im Einzelfall das Existenzminimum gefährden.</p><p><b>Leistungsgerechtigkeit:</b> Wer arbeitet, soll mehr haben als jemand, der Grundsicherung erhält. Die neue Grundsicherung betont Mitwirkungspflichten und Gegenleistung; das entspricht dem Empfinden vieler Erwerbstätiger, die das System über Steuern finanzieren. Der frühere Verzicht auf die Vermögensprüfung im ersten Jahr wurde als ungerecht gegenüber Geringverdienern ohne Unterstützung kritisiert.</p><p><b>Effizienz:</b> Der Vermittlungsvorrang kann Menschen schneller in Arbeit bringen und Ausgaben senken. Kritiker wenden ein, dass schnell vermittelte, gering qualifizierte Jobs oft nicht von Dauer sind (Drehtüreffekt), während Weiterbildung langfristig wirksamer und damit effizienter sein kann. Strengere Prüfungen erhöhen zudem den Verwaltungsaufwand der Jobcenter.</p><p><b>Chancengerechtigkeit:</b> Qualifizierung eröffnet Aufstiegschancen; wird sie zurückgedrängt, können sich Benachteiligungen verfestigen. Das altersabhängige Schonvermögen trifft besonders Ältere, die vorgesorgt haben, weniger.</p><p><b>Urteil:</b> Die Reform stärkt Leistungsgerechtigkeit und kurzfristige Effizienz, birgt aber Risiken für Bedarfs- und Chancengerechtigkeit. Ob sie insgesamt gelingt, hängt davon ab, ob Menschen dauerhaft in existenzsichernde Arbeit kommen.</p>`,
    ["den Regelsatz mit M4 beurteilt (Bedarf)?", "das Lohnabstandsargument (Leistung) genutzt?", "Vermittlungsvorrang und Effizienz abgewogen?", "die Änderungen seit Juli 2026 einbezogen?", "ein begründetes Urteil formuliert?"])}`;
}});

/* 8 Kindergeld (Expertengruppe 3) */
S.push({ short: "Kindergeld", title: "Expertengruppe 3: Kindergeld", render: () => {
  const kg = 259 * 12, fb = 9756, g = 0.42, ent = fb * g;
  return `<p class="kicker">Gruppenpuzzle · Expertengruppe 3</p><h2>Das Kindergeld</h2>
  ${material("M5", "Kindergeld 2026", `
    <div class="kpis"><div class="kpi"><b>259 €</b><span>je Kind und Monat, unabhängig vom Einkommen</span></div><div class="kpi"><b>18 / 21 / 25</b><span>Jahre: für alle Kinder / arbeitslose Kinder / Kinder in Ausbildung</span></div><div class="kpi"><b>267 €</b><span>geplant ab 2027, dann ohne Antrag (Gesetzgebung läuft)</span></div></div>`,
    "Quellen: Familienkasse der Bundesagentur für Arbeit; Bundesregierung, Einkommensteuerreform 2027. Das Buch (M5, S. 38) nennt noch 250 € (Stand 2023).")}
  ${material("M6", "Kindergeld oder Kinderfreibetrag?", `
    <p>Eltern bekommen entweder Kindergeld oder einen <b>Kinderfreibetrag</b> (2026: 9.756 € je Kind) bei der Einkommensteuer. Das Finanzamt prüft automatisch, was günstiger ist (Günstigerprüfung). Wie viel der Freibetrag bringt, hängt vom Grenzsteuersatz der Eltern ab.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Grenzsteuersatz der Eltern</th><th>Steuerersparnis durch Freibetrag im Jahr</th><th>Kindergeld im Jahr</th><th>Was gilt?</th></tr></thead><tbody>
      ${[0.14, 0.25, 0.32, 0.42, 0.45].map(r => { const s = fb * r; return `<tr><td>${nf(r * 100, 0)} %</td><td>${eur(s, 0)}</td><td>${eur(kg, 0)}</td><td>${s > kg ? "<b>Freibetrag</b>" : "Kindergeld"}</td></tr>`; }).join("")}
    </tbody></table></div>
    <p class="small muted">Wer Grundsicherung bezieht, bekommt das Kindergeld zwar ausgezahlt, es wird aber als Einkommen des Kindes angerechnet.</p>`,
    "Eigene vereinfachte Modellrechnung ohne Solidaritätszuschlag und Kirchensteuer, Freibetrag 9.756 € (amtlich 2026). Bei 42 % beträgt die Entlastung rund " + eur(ent / 12, 0) + " im Monat.", "model")}
  ${writeTask("k6", "6 (Kap. 1.8)", `<span class="op">Beurteile</span> die Regelungen zum Kindergeld im Hinblick auf wirtschaftliche Effizienz und soziale Gerechtigkeit (M5, M6).`,
    `Wem hilft ein einheitlicher Betrag am meisten? Wer bekommt dank Freibetrag mehr als 259 €? Was bedeutet die Anrechnung für Familien in der Grundsicherung?`,
    `<p><b>Bedarfsgerechtigkeit:</b> Kinder verursachen Kosten. Das Kindergeld gleicht diese Belastung teilweise aus und hilft besonders Familien mit kleinem Einkommen, für die 259 € einen großen Anteil des Budgets ausmachen. Allerdings wird es bei Familien in der Grundsicherung angerechnet; gerade die Ärmsten haben also netto keinen Vorteil davon.</p><p><b>Leistungs- und Steuergerechtigkeit:</b> Durch die Günstigerprüfung werden Gutverdiener stärker entlastet: Bei einem Grenzsteuersatz von 42 % spart der Freibetrag rund 4.100 € im Jahr, also rund 340 € im Monat, mehr als das Kindergeld. Das lässt sich verfassungsrechtlich begründen, weil das Existenzminimum des Kindes steuerfrei bleiben muss (Leistungsfähigkeitsprinzip). Viele empfinden es trotzdem als ungerecht, dass Kinder von Wohlhabenden dem Staat „mehr wert“ sind.</p><p><b>Generationen- und Chancengerechtigkeit:</b> Familien sichern mit ihren Kindern die künftigen Beitrags- und Steuerzahler; das Kindergeld erkennt diese Leistung an. Für Chancengleichheit ist eine pauschale Geldleistung aber wenig zielgenau, weil nicht sicher ist, dass das Geld beim Kind ankommt (Bildung, Betreuung).</p><p><b>Effizienz:</b> Das Kindergeld ist einfach und wird ab 2027 voraussichtlich ohne Antrag gezahlt, was Verwaltungskosten senkt. Es ist jedoch eine „Gießkanne“: Auch Familien, die es nicht brauchen, erhalten es (Mitnahmeeffekte), und das parallele System mit Freibetrag verursacht Aufwand.</p><p><b>Urteil:</b> Das Kindergeld ist einfach und für viele Familien wichtig, aber nicht zielgenau. Diskutiert werden eine Kindergrundsicherung oder ein einheitlicher Betrag für alle Kinder.</p>`,
    ["Bedarfsgerechtigkeit mit Beispiel beurteilt?", "die Günstigerprüfung mit Zahlen aus M6 erklärt?", "die Anrechnung in der Grundsicherung berücksichtigt?", "Effizienz (einfach gegen Gießkanne) abgewogen?", "ein begründetes Urteil formuliert?"])}`;
}});

/* 9 Bilanz */
const REQUIRED = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "k1", "k2", "k3", "k4", "k5", "k6", "k7"];
const WHERE = { s1: 0, s2: 1, s3: 2, s4: 2, s5: 4, s6: 5, s7: 5, k1: 6, k2: 6, k3: 6, k4: 6, k5: 7, k6: 8, k7: 9 };
function openTasks() { return REQUIRED.filter(id => !WRITE[id] || store.get("w:" + id, "").trim().length < Math.floor(needLen(id) * 0.6)); }
S.push({ short: "Bilanz", title: "Bilanz", render: () => `
  <h2>Bilanz: Wie effizient und gerecht ist unser System?</h2>
  ${material("M7", "Karikatur „Sozialsysteme“ im Buch", `<p>Schau dir die Karikatur von Thomas Plaßmann (2008) im Buch an: <b>M6, S. 39</b>. Ein riesiger Steinblock mit der Aufschrift „Sozialsysteme“ wird von einer großen Menschenmenge getragen. Zwei kleine Kinder kommen dazu, aus der Menge ruft jemand, dass die Ablösung komme.</p>`, "Karikatur: Thomas Plaßmann, 2008, abgedruckt in startup.WR 11, S. 39. Hier aus urheberrechtlichen Gründen nur beschrieben.", "none")}
  ${writeTask("k7", "7 (Kap. 1.8)", `<span class="op">Beschreibe</span> und <span class="op">interpretiere</span> die Karikatur M6 im Buch.`,
    `Beschreiben: Wer ist zu sehen, was passiert, was steht geschrieben? Interpretieren: Wofür stehen der Block, die Menge und die Kinder? Welches Problem der Sozialversicherung ist gemeint? Bewerte am Schluss, ob die Karikatur das Problem treffend darstellt.`,
    `<p><b>Beschreibung:</b> Die Karikatur von Thomas Plaßmann aus dem Jahr 2008 zeigt einen riesigen, schweren Steinblock mit der Aufschrift „Sozialsysteme“. Er ruht auf den Schultern einer großen Menschenmenge, die sich unter der Last abmüht. Von rechts nähern sich zwei kleine Kinder. Aus der Menge kommt der Ruf, nun komme die Ablösung.</p><p><b>Interpretation:</b> Der Block steht für die umlagefinanzierten Sozialversicherungen, vor allem die Renten- und Pflegeversicherung. Die Menge verkörpert die heute zahlreichen Erwerbstätigen, besonders die geburtenstarken Jahrgänge, die die Last bisher tragen. Die zwei Kinder symbolisieren die geburtenschwachen Folgegenerationen. Wenn die vielen Älteren in Rente gehen, sollen wenige Junge die gleiche Last tragen: Das ist offensichtlich unmöglich. Der Karikaturist kritisiert, dass der demografische Wandel die Sozialsysteme überfordert und die Generationengerechtigkeit verletzt wird.</p><p><b>Bewertung:</b> Die Karikatur trifft ein reales Problem: Das Verhältnis von Beitragszahlern zu Rentnern verschlechtert sich, Beiträge und Steuerzuschüsse steigen. Sie überzeichnet aber, weil sie andere Faktoren ausblendet, etwa steigende Produktivität, höhere Erwerbsbeteiligung von Frauen und Älteren, Zuwanderung und Steuerzuschüsse. Ob die Last tragbar bleibt, hängt also von politischen Reformen ab.</p>`,
    ["die Karikatur mit Quelle und Jahr beschrieben?", "die Symbole (Block, Menge, Kinder) gedeutet?", "Umlageverfahren und demografischen Wandel erklärt?", "die Aussage des Karikaturisten formuliert?", "die Darstellung kritisch bewertet?"])}
  ${writeTask("k8", "8 (Kap. 1.8, Hausaufgabe)", `<span class="op">Recherchiere</span> aktuelle Entscheidungen und Regelungen zum System der sozialen Sicherung und <span class="op">beurteile</span> eine davon mit Blick auf Effizienz und Gerechtigkeit.`,
    `Mögliche Themen: neue Grundsicherung, Rentenpaket und Haltelinie, Aktivrente, Kindergeld ab 2027, Reformen in Pflege- oder Krankenversicherung. Nutze seriöse Quellen (Bundesregierung, Ministerien, Tagesschau, bpb) und gib sie an.`,
    `<p><b>Beispiel: neue Grundsicherung (seit 1.7.2026).</b> Der Bundestag hat das Bürgergeld durch die neue Grundsicherung ersetzt (Bundesregierung, 2026). Das Grundsicherungsgeld beträgt für Alleinstehende weiterhin 563 €. Neu sind der Vermittlungsvorrang, strengere Kürzungen bei Pflichtverletzungen, der Wegfall der Karenzzeit beim Vermögen und Obergrenzen bei den Wohnkosten.</p><p><b>Effizienz:</b> Schnellere Vermittlung kann Ausgaben senken, strengere Prüfungen erhöhen aber den Verwaltungsaufwand. Ob die Reform effizient ist, hängt davon ab, ob die Vermittlungen dauerhaft sind.</p><p><b>Gerechtigkeit:</b> Die Leistungsgerechtigkeit wird gestärkt, weil Gegenleistung stärker eingefordert wird. Die Bedarfsgerechtigkeit kann leiden, wenn Kürzungen das Existenzminimum treffen, die Chancengerechtigkeit, wenn Weiterbildung zurückgedrängt wird.</p><p><b>Urteil:</b> Die Reform ist eine Reaktion auf die Kritik am Bürgergeld, ihre Wirkung muss sich erst zeigen. Wichtig ist eine Auswertung nach einigen Jahren.</p>`,
    ["eine aktuelle Regelung sachlich dargestellt?", "seriöse Quellen angegeben?", "Effizienz beurteilt?", "mindestens zwei Gerechtigkeitsdimensionen beurteilt?", "ein Urteil formuliert?"])}
  <section class="card"><h3>Teste dich</h3>${quiz("final", [
    { q: "Ein Steuersystem erzielt die geplanten Einnahmen, aber nur mit sehr hohen Verwaltungskosten. Es ist ...", o: ["effizient, aber nicht effektiv", "effektiv, aber nicht effizient", "weder effektiv noch effizient"], a: 1, e: "Ziel erreicht, aber mit zu hohem Aufwand." },
    { q: "Welche Steuer wirkt gemessen am Einkommen regressiv?", o: ["Die Einkommensteuer", "Die Umsatzsteuer", "Die Reichensteuer"], a: 1, e: "Geringverdiener geben einen größeren Teil ihres Einkommens für Konsum aus." },
    { q: "Warum zahlt jemand mit 10.000 € Monatslohn prozentual weniger Sozialbeiträge als jemand mit 2.800 €?", o: ["Wegen der Beitragsbemessungsgrenze", "Wegen des Kinderfreibetrags", "Weil Gutverdiener keine Rentenbeiträge zahlen"], a: 0, e: "Oberhalb der Grenze steigen die Beiträge nicht weiter." },
    { q: "Was ist seit dem 1. Juli 2026 neu?", o: ["Das Bürgergeld heißt Grundsicherungsgeld, es gilt ein Vermittlungsvorrang.", "Der Regelsatz wurde auf 700 € erhöht.", "Die Sozialversicherung wurde freiwillig."], a: 0, e: "Der Regelsatz blieb bei 563 €." },
    { q: "Wer profitiert durch die Günstigerprüfung beim Kinderfreibetrag am meisten?", o: ["Familien mit hohem Einkommen", "Familien in der Grundsicherung", "Alle gleich"], a: 0, e: "Je höher der Grenzsteuersatz, desto größer die Steuerersparnis." }
  ])}</section>
  <section class="card summary" id="summary">${summaryHtml()}</section>
  <section class="card flat"><h3>Quellen</h3><ul class="sources">
    <li>§ 32a Einkommensteuergesetz (Tarif 2026); Beitragssätze und Beitragsbemessungsgrenzen der Sozialversicherung 2026</li>
    <li>Bundesministerium der Finanzen: Steuereinnahmen Gesamtjahr 2025</li>
    <li>Bundesregierung: „Neue Grundsicherung löst Bürgergeld ab“ (2026); Bundesagentur für Arbeit: Grundsicherungsgeld</li>
    <li>Bundesregierung: Einkommensteuerreform 2027 (Kindergeld, Grundfreibetrag); Familienkasse</li>
    <li>Bundesrat, 19.12.2025: dauerhaft 7 % Umsatzsteuer auf Speisen in der Gastronomie</li>
    <li>ZDF: „Deutschland, wie gerecht bist du? Auf der Suche nach fairen Steuern“ (2025)</li>
    <li>startup.WR 11 Gymnasium Bayern, Kapitel 1.7 und 1.8, S. 32 bis 39 (Materialien M1 bis M8 und Aufgaben); Buchdaten hier gekennzeichnet und, wo nötig, aktualisiert</li>
    <li>Alle Gehalts-, Steuer- und Konsumrechnungen sind vereinfachte Modellrechnungen.</li>
  </ul><div class="btnrow"><button type="button" class="btn ghost" id="resetAll">Alle meine Eingaben löschen</button></div></section>`
});
function summaryHtml() {
  const open = openTasks();
  if (open.length) {
    const st = [...new Set(open.map(id => WHERE[id]))].sort((a, b) => a - b);
    return `<h3>Zusammenfassung</h3><p class="muted">Die Zusammenfassung erscheint, wenn du alle Aufgaben bearbeitet hast. Schau noch einmal hier vorbei: ${st.map(i => `<button type="button" class="linkbtn" data-go="${i}">${esc(S[i].title)}</button>`).join(", ")}.</p>`;
  }
  return `<h3>Zusammenfassung</h3>
    <p><b>Effektiv</b> ist eine Maßnahme, die ihr Ziel erreicht; <b>effizient</b> ist sie, wenn sie es mit möglichst wenig Aufwand erreicht. Soziale Gerechtigkeit umfasst <b>Bedarfs-, Leistungs-, Chancen- und Generationengerechtigkeit</b>; weil sie in Konflikt stehen, bilden sie ein magisches Viereck, und Politik muss gewichten.</p>
    <p>Die <b>Einkommensteuer</b> setzt mit Grundfreibetrag und Progression das Leistungsfähigkeitsprinzip um, ist aber kompliziert und belastet Arbeit stärker als Kapital. Die <b>Umsatzsteuer</b> ist effizient zu erheben, wirkt gemessen am Einkommen aber regressiv; ermäßigte Sätze sind wenig zielgenau.</p>
    <p>Die <b>Sozialversicherung</b> folgt dem Solidaritätsprinzip, ihre Solidarität endet aber an der Beitragsbemessungsgrenze und wird durch den demografischen Wandel herausgefordert. Die <b>neue Grundsicherung</b> (seit Juli 2026) betont Gegenleistung und Vermittlung, das <b>Kindergeld</b> ist einfach, aber nicht zielgenau, weil Gutverdiener über den Freibetrag stärker entlastet werden.</p>`;
}

/* ---------- Navigation ---------- */
let cur = Math.min(Math.max(+store.get("station", 0) || 0, 0), S.length - 1);
const main = document.getElementById("main"), stepsEl = document.getElementById("steps");
function renderSteps() {
  const visited = store.get("visited", [0]);
  stepsEl.innerHTML = S.map((s, i) => `<button type="button" class="step${visited.includes(i) ? " done" : ""}" data-go="${i}" ${i === cur ? 'aria-current="step"' : ""} aria-label="${i + 1}: ${esc(s.title)}">${i === 0 ? "Start" : i}<span class="lbl">${i ? " " + esc(s.short) : ""}</span></button>`).join("");
  const a = stepsEl.querySelector("[aria-current]"); if (a) a.scrollIntoView({ block: "nearest", inline: "center" });
}
function go(i) {
  if (i < 0 || i >= S.length) return;
  cur = i; store.set("station", i);
  const v = store.get("visited", [0]); if (!v.includes(i)) { v.push(i); store.set("visited", v); }
  main.innerHTML = `<div class="station">${S[i].render()}</div>`;
  if (S[i].after) S[i].after();
  document.getElementById("prevBtn").disabled = i === 0;
  document.getElementById("nextBtn").disabled = i === S.length - 1;
  document.getElementById("pagerLabel").textContent = `${i + 1} von ${S.length}: ${S[i].title}`;
  renderSteps();
  window.scrollTo({ top: 0, behavior: "auto" });
  main.focus({ preventScroll: true });
}
document.getElementById("prevBtn").onclick = () => go(cur - 1);
document.getElementById("nextBtn").onclick = () => go(cur + 1);
/* Alle Schreibaufgaben einmal registrieren, damit die Zusammenfassung prüfen kann */
S.forEach(s => { try { s.render(); } catch (e) { } });

/* ---------- Ereignisse ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.go !== undefined) return go(+t.dataset.go);
  if (t.dataset.dim !== undefined) { const i = +t.dataset.dim, o = store.get("dim", -1) === i ? -1 : i; store.set("dim", o);
    document.querySelectorAll(".vcorner").forEach(b => { const on = +b.dataset.dim === o; b.classList.toggle("on", on); b.setAttribute("aria-expanded", on); });
    document.getElementById("dimText").innerHTML = o >= 0 ? `<b>${DIM[o].n}:</b> ${DIM[o].l}` : `<span class="muted">Wähle eine Ecke.</span>`; return; }
  if (t.dataset.brille !== undefined) { const i = +t.dataset.brille; store.set("brille", i); t.parentElement.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === t)); document.getElementById("brilleBox").innerHTML = brilleHtml(i); return; }
  if (t.dataset.sol) { const id = t.dataset.sol, box = document.getElementById("sol-" + id); if (box.hidden) { box.innerHTML = solHtml(id); box.hidden = false; t.textContent = "Musterlösung ausblenden"; } else { box.hidden = true; t.textContent = "Musterlösung anzeigen"; } return; }
  if (t.dataset.q) { const q = QUIZ[t.dataset.q][+t.dataset.qi], wrap = t.parentElement, fb = document.getElementById(`fb-${t.dataset.q}-${t.dataset.qi}`);
    wrap.querySelectorAll(".opt").forEach(b => b.classList.remove("correct", "wrong"));
    const ok = +t.dataset.oi === q.a; t.classList.add(ok ? "correct" : "wrong");
    fb.className = "fb " + (ok ? "ok" : "no"); fb.textContent = (ok ? "Richtig. " + q.e : "Noch nicht. Versuche es noch einmal."); return; }
  if (t.dataset.as) { const id = t.dataset.as, st = store.get("a:" + id, {}); st[t.dataset.i] = +t.dataset.c; store.set("a:" + id, st);
    t.parentElement.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === t)); document.getElementById(`as-${id}-${t.dataset.i}`).classList.remove("correct", "wrong"); return; }
  if (t.dataset.ascheck) { const id = t.dataset.ascheck, A = ASSIGN[id], st = store.get("a:" + id, {}); let r = 0, open = 0;
    A.items.forEach((it, i) => { const el = document.getElementById(`as-${id}-${i}`); el.classList.remove("correct", "wrong"); if (st[i] === undefined) { open++; return; } const ok = st[i] === it[1]; if (ok) r++; el.classList.add(ok ? "correct" : "wrong"); });
    const fb = document.getElementById("asfb-" + id); fb.className = "fb " + (r === A.items.length ? "ok" : "no");
    fb.textContent = r === A.items.length ? "Alles richtig zugeordnet." : `${r} von ${A.items.length} richtig${open ? `, ${open} noch offen` : ""}. Rote Karten noch einmal überdenken.`; return; }
  if (t.id === "resetAll") { if (confirm("Wirklich alle Eingaben auf diesem Gerät löschen?")) { try { Object.keys(localStorage).filter(k => k.startsWith(KEY)).forEach(k => localStorage.removeItem(k)); } catch (er) { } go(0); } return; }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.matches("textarea[data-id]")) { const id = t.dataset.id; store.set("w:" + id, t.value);
    const b = document.querySelector(`[data-sol="${id}"]`); if (b && t.value.trim().length >= needLen(id)) b.disabled = false;
    const sv = document.getElementById("sv-" + id); sv.textContent = "Gespeichert"; clearTimeout(sv._t); sv._t = setTimeout(() => sv.textContent = "", 1500);
    const sm = document.getElementById("summary"); if (sm) sm.innerHTML = summaryHtml(); }
  if (t.matches("textarea[data-note]")) store.set("n:" + t.dataset.note, t.value);
  if (t.id === "zve") { store.set("zve", +t.value); updateZve(); }
});
document.addEventListener("change", e => {
  const t = e.target; if (!t.dataset.ck) return;
  const id = t.dataset.ck, d = new Set(store.get("c:" + id, [])); t.checked ? d.add(+t.dataset.i) : d.delete(+t.dataset.i); store.set("c:" + id, [...d]);
});

/* Wischen zwischen Stationen */
let sw = null;
main.addEventListener("touchstart", e => {
  if (e.touches.length !== 1) return;
  if (e.target.closest("input,textarea,select,.tbl-wrap,details[open] .tip-body,svg,.seg")) { sw = null; return; }
  sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
}, { passive: true });
main.addEventListener("touchend", e => {
  if (!sw) return; const dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - sw.t < 800) go(cur + (dx < 0 ? 1 : -1));
  sw = null;
}, { passive: true });
document.addEventListener("keydown", e => {
  if (e.target.closest("input,textarea")) return;
  if (e.key === "ArrowRight" && !e.altKey) go(cur + 1); if (e.key === "ArrowLeft" && !e.altKey) go(cur - 1);
});

go(cur);
