// Gemeinsame Bausteine für Startseite und Spiel: Regeln, Tag, Sprache, Speicher, Guide.
window.Echoes = (() => {
  const START = new Date(2026, 10, 1); // Tag 1 = 1. November 2026

  // Entwicklermodus: lokal oder mit ?dev. Nur dann gibt es Tagwahl (?day=N) und „Reset day“;
  // echte Spieler bekommen immer den heutigen Tag und landen nach dem Spielen beim Ergebnis.
  const params = new URLSearchParams(location.search);
  const DEV = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || params.has('dev');

  // Spieler-Statistik (stats-server/, läuft als Cloudflare Pages – *.workers.dev war nicht erreichbar).
  // Im Entwicklermodus wird nichts gemeldet, außer mit ?stats=local gegen `npx wrangler dev`.
  const STATS_LIVE = 'https://echoes-stats.pages.dev';
  // Probespiel aus dem Control Room (nur lokal): ?test – nichts wird gespeichert oder gemeldet, jedes Laden ist eine neue Runde
  const TEST = DEV && params.has('test');
  const STATS_URL = TEST ? '' : DEV ? (params.get('stats') === 'local' ? 'http://localhost:8787' : '') : STATS_LIVE;
  if (STATS_URL) window.ECHOES_STATS_URL = STATS_URL;

  // Punkte: alle starten mit 10.000. Jede gehörte Stimme und jeder Fehlversuch kostet.
  const RULES = {
    START_POINTS: 10000,
    VOICE_COST: [0, 750, 1000, 1000, 1000], // Stimme 1 frei, Stimme 2 kostet 750, jede weitere 1.000
    MISS_COST: [1000, 750], // Fehlversuch bei Tipp 1 bzw. 2 – aber nichts, wenn der Ort stimmt (nur das Jahr falsch)
    TRIES: 2,           // Tipps mit Treffer-Prüfung; danach kommt der finale Tipp
    YEAR_COST: 150,     // finaler Tipp: pro Jahr daneben …
    KM_COST: 100 / 500, // … und pro km daneben (100 Punkte je 500 km)
    HIT_YEARS: 1,       // Treffer: Jahr ±1 (bei Ereignissen über mehrere Jahre: Anfang −1 bis Ende +1) …
    HIT_KM: 600,        // … und höchstens so weit entfernt
    NAME_BONUS: [1500, 1200, 900, 600, 300], // Event richtig benannt, je nach gehörten Stimmen (ein Versuch)
  };

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  const fmt = n => Math.round(n).toLocaleString('en-GB');

  // Tag bestimmen: jedes Ereignis hat ein festes Datum (`on`). Wechsel um lokale Mitternacht.
  // Die Tagesnummer (1 = 1. November 2026) bleibt für Spielstand und Statistik erhalten.
  // Zum Testen: ?day=N
  const pad2 = n => String(n).padStart(2, '0');
  // Jahre: ab 1700. Ein Ereignis kann über mehrere Jahre gehen (yearEnd); dann zählt der Abstand zum nächsten Ende.
  const YEAR_MIN = 1700, YEAR_MAX = 2026;
  const yearOff = (day, y) => y < day.year ? y - day.year : y > (day.yearEnd ?? day.year) ? y - (day.yearEnd ?? day.year) : 0;
  const yearLabel = day => day.yearEnd && day.yearEnd !== day.year ? `${day.year}–${day.yearEnd}` : String(day.year);
  const isoDate = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const dateOfNo = no => new Date(START.getFullYear(), START.getMonth(), START.getDate() + no - 1);
  const noOfDate = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 864e5) + 1;
  const noOfIso = iso => { const [y, m, d] = iso.split('-').map(Number); return noOfDate(new Date(y, m - 1, d)); };
  // Der Tag wechselt für alle gleichzeitig um Mitternacht deutscher Zeit (MEZ/MESZ), egal wo gespielt wird
  const TZ = 'Europe/Berlin';
  function berlinNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return { iso: `${p.year}-${p.month}-${p.day}`, sec: +p.hour * 3600 + +p.minute * 60 + +p.second };
  }
  function todayNumber() {
    return Math.max(1, noOfIso(berlinNow().iso));
  }
  // Archiv: ein vergangener Tag (play.html?day=N&archive) – zählt nicht zur Serie.
  // ARCHIVE_OPEN: vorerst für alle offen (Tim, 9. Nov. 2026); auf false → wieder nur für Angemeldete (Vorteil des Kontos)
  const ARCHIVE_OPEN = true;
  const signedIn = () => !!store.get('echoes.session')?.token;
  const canArchive = () => ARCHIVE_OPEN || signedIn();
  const archiveNo = () => {
    const n = parseInt(params.get('day'), 10);
    return params.has('archive') && canArchive() && n > 0 && n < todayNumber() ? n : 0;
  };
  function currentDay() {
    // Probespiel: jedes Ereignis über seine ID, auch aus dem Pool (ohne Datum)
    const byId = TEST && params.get('id') ? window.ECHOES_DAYS.find(d => d.id === params.get('id')) : null;
    if (byId) return { no: byId.on ? noOfIso(byId.on) : 0, day: byId, key: 'echoes.test' };
    const param = DEV ? parseInt(params.get('day'), 10) : archiveNo() || NaN;
    const no = param > 0 ? param : todayNumber();
    const on = isoDate(dateOfNo(no));
    const day = window.ECHOES_DAYS.find(d => d.on === on) || null; // null: für heute ist nichts eingeplant
    return { no, day, key: `echoes.v2.${no}.${day ? day.id : 'none'}` };
  }
  // ?day=N an Links weiterreichen, damit der Prototyp-Tag erhalten bleibt
  const withDay = href => {
    const d = DEV && params.get('day');
    return d ? `${href}?day=${d}` : href;
  };

  // Serie: an wie vielen Tagen in Folge (bis heute) gespielt wurde – nur auf diesem Gerät
  const playedDays = () => new Set(store.get('echoes.played') || []);
  function markPlayed(no) {
    const days = playedDays();
    days.add(no);
    store.set('echoes.played', [...days].sort((a, b) => a - b).slice(-400));
  }
  function streak(no) {
    const days = playedDays();
    let n = 0;
    for (let d = days.has(no) ? no : no - 1; days.has(d); d--) n++;
    return n;
  }
  // Zeit bis zum nächsten Ereignis (Mitternacht deutscher Zeit) als hh:mm:ss
  function untilMidnight() {
    const sec = Math.max(0, 86400 - berlinNow().sec);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;
  }

  // Fingerabdruck eines Stimmtextes – gleiche Rechnung wie text_hash() in tools/make_voices.py.
  // Eine Aufnahme gilt nur, solange sie zum aktuellen Text passt.
  function textHash(text) {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }

  // Prototyp: Links zu allen vorhandenen Tagen
  const dayLinks = page => window.ECHOES_DAYS.filter(d => d.on).sort((a, b) => a.on.localeCompare(b.on))
    .map(d => { const no = noOfIso(d.on); return `<a href="${page}?day=${no}" title="${d.on}">${no}</a>`; }).join(' · ');

  // --- Guide: kurze Schritt-für-Schritt-Erklärung ---
  const GUIDE = {
    back: 'Back', next: 'Next', done: 'Let’s go', skip: 'Skip',
    steps: [
      {
        title: 'One moment. Five voices.',
        text: 'Every day, one event from world history – the same for everyone. Five people tell you how they lived through it. No names until the very end.',
        art: `<div class="g-quote">“For weeks people have been taking to the streets, more every Monday …”</div><div class="g-who">Voice 01 — Pensioner</div>`,
      },
      {
        title: 'Every voice gets closer.',
        text: 'The first voice is far away and vague, the fifth is right there. The first one is free, the second costs 750, every further one 1,000 – you start with 10,000.',
        art: `<div class="g-costs"><span>free</span><span>−750</span><span>−1,000</span><span>−1,000</span><span>−1,000</span></div>
          <div class="g-meter"><i class="on"></i><i class="on"></i><i class="on"></i><i></i><i></i></div><div class="g-who">Distance to the event</div>`,
      },
      {
        title: 'When and where?',
        text: 'Tap the globe to place your guess and set the year on the timeline. Drag to spin the globe.',
        art: `<div class="g-globe"><span class="g-pin"></span></div><div class="g-year">1989</div><div class="g-line"><i></i></div>`,
      },
      {
        title: 'Two guesses, then the final.',
        text: 'Get it right (±1 year – or anywhere in the span for longer events – within 600 km) and you win the round. A first miss costs 1,000, a second 750 – nothing if the place was right. The third guess is final: −150 per year and −100 per 500 km off. Know what it is? Name the event for a bonus – the earlier, the bigger.',
        art: `<div class="g-tries"><span class="miss">1<small>−1,000</small></span><span class="miss">2<small>−750</small></span><span class="final">★<small>Final</small></span></div>`,
      },
      {
        title: 'Reveal, learn, share.',
        text: 'At the end you find out what happened and what each voice was hinting at. Copy your result into the group chat.',
        art: `<div class="g-share">Echoes #002 · 8,000/10,000<br>🔊🔊▫️▫️▫️<br>❌✅</div>`,
        ai: '<strong>Note:</strong> All characters are fictional. Their words and voices are AI-generated and based on real eyewitness accounts. None of them are real people.',
      },
    ],
  };

  let guideEl = null;
  function showGuide() {
    store.set('echoes.introSeen', true);
    if (!guideEl) {
      guideEl = document.createElement('dialog');
      guideEl.className = 'guide';
      document.body.append(guideEl);
    }
    let step = 0;
    const render = () => {
      const g = GUIDE;
      const s = g.steps[step];
      const last = step === g.steps.length - 1;
      guideEl.innerHTML = `
        <button class="guide-skip" data-act="close">${last ? '' : g.skip}</button>
        <div class="guide-art">${s.art}</div>
        <div class="guide-count">${String(step + 1).padStart(2, '0')} / ${String(g.steps.length).padStart(2, '0')}</div>
        <h2>${s.title}</h2>
        <p>${s.text}</p>
        ${s.ai ? `<p class="ai">${s.ai}</p>` : ''}
        <div class="guide-nav">
          <button class="textbtn" data-act="back"${step ? '' : ' hidden'}>${g.back}</button>
          <div class="guide-dots">${g.steps.map((_, i) => `<i${i === step ? ' class="on"' : ''}></i>`).join('')}</div>
          <button class="pill" data-act="${last ? 'close' : 'next'}">${last ? g.done : g.next}</button>
        </div>`;
      guideEl.querySelectorAll('[data-act]').forEach(b => {
        b.onclick = () => {
          if (b.dataset.act === 'next') step++;
          else if (b.dataset.act === 'back') step--;
          else { guideEl.close(); return; }
          render();
        };
      });
    };
    render();
    guideEl.showModal();
  }

  // Prototyp-Leiste unten nur im Entwicklermodus
  document.addEventListener('DOMContentLoaded', () => {
    const foot = document.querySelector('.foot');
    if (foot) foot.hidden = !DEV;
  });

  // Herkunft: ?ref=reddit oder ?utm_source=listdle, sonst die verweisende Seite (nur ihr Name, z. B. „reddit“) –
  // beim ersten Besuch gemerkt (kein Cookie, nur dieser Browser), wird mit jeder Runde gemeldet
  (() => {
    const clean = s => (s || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
    const KNOWN = { 't.co': 'x', 'twitter.com': 'x', 'x.com': 'x', 'bsky.app': 'bluesky', 'news.ycombinator.com': 'hackernews',
      'l.instagram.com': 'instagram', 'l.facebook.com': 'facebook', 'lm.facebook.com': 'facebook', 'm.facebook.com': 'facebook', 'out.reddit.com': 'reddit',
      'old.reddit.com': 'reddit', 'com.google.android.gm': 'gmail', 'mail.google.com': 'gmail', 'duckduckgo.com': 'duckduckgo' };
    let from = '';
    try {
      const host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      if (host && host !== location.hostname && !/(^|\.)hearechoes\.com$/.test(host)) {
        const parts = host.split('.'); // google.co.uk → google, playlin.io → playlin
        from = KNOWN[host] || parts[Math.max(0, parts.length - (/^(co|com|org|net)$/.test(parts.at(-2)) && parts.length > 2 ? 3 : 2))];
      }
    } catch {}
    const r = clean(params.get('ref')) || clean(params.get('utm_source')) || clean(from);
    if (r && !store.get('echoes.ref')) store.set('echoes.ref', r);
  })();
  const refSource = () => store.get('echoes.ref') || null;

  // zufällige Geräte-ID, damit jedes Gerät pro Tag nur ein Ergebnis meldet (kein Name, keine IP)
  function deviceId() {
    let id = store.get('echoes.device');
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
      store.set('echoes.device', id);
    }
    return id;
  }

  // Andere tägliche Spiele: eine Liste für den Ergebnis-Screen und games.html.
  // utm_source zeigt den Betreibern in ihrer Statistik, dass der Besuch von Echoes kommt.
  const MORE_GAMES = [
    { name: 'TimeGuessr', url: 'https://timeguessr.com', text: 'Guess where and when a photo was taken.' },
    { name: 'MapTap', url: 'https://maptap.gg', text: 'Tap five places on a globe, each with a story from history.' },
    { name: 'Chronophoto', url: 'https://www.chronophoto.app', text: 'Guess the year a photo was taken.' },
    { name: 'Bandle', url: 'https://bandle.app', text: 'Guess the song, one instrument at a time.' },
    { name: 'Originle', url: 'https://originle.app', text: 'Guess where a person’s roots are from short clips.' },
  ].map(g => ({ ...g, url: `${g.url}?utm_source=hearechoes&utm_medium=referral` }));

  const ARCHIVE = !TEST && params.has('archive') && canArchive() && parseInt(params.get('day'), 10) < todayNumber();
  return { MORE_GAMES, refSource, YEAR_MIN, YEAR_MAX, yearOff, yearLabel, isoDate, dateOfNo, noOfIso, todayNumber, DEV, TEST, ARCHIVE, ARCHIVE_OPEN, canArchive, START, STATS_LIVE, STATS_URL, signedIn, deviceId, RULES, store, fmt, currentDay, withDay, dayLinks, showGuide, markPlayed, streak, untilMidnight, textHash };
})();
