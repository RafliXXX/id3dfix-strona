{
  // Tryb jasny / ciemny: wybór odwiedzającego zostaje w jego przeglądarce.
  document.getElementById('tryb')?.addEventListener('click', () => {
    const t = document.documentElement.dataset.tryb === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.tryb = t;
    try { localStorage.setItem('tryb', t); } catch {}
  });

  // Wiadomości z terminem: pokaż tylko w podanych dniach (daty lokalne).
  const d = new Date(), dzis = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  for (const w of document.querySelectorAll('.pasek[data-od]')) w.hidden = !!(w.dataset.od && dzis < w.dataset.od || w.dataset.do && dzis > w.dataset.do);

  for (const f of document.querySelectorAll('.film')) f.querySelector('a').addEventListener('click', ev => {
    ev.preventDefault();
    const i = document.createElement('iframe');
    i.src = `https://www.youtube-nocookie.com/embed/${f.dataset.film}?autoplay=1`; i.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; i.allowFullscreen = true; i.title = 'Film z YouTube'; i.referrerPolicy = 'strict-origin-when-cross-origin';
    f.replaceChildren(i);
  });

  // Powiększanie zdjęć.
  let fotki = [], nr = 0;
  const lupa = document.createElement('dialog');
  lupa.id = 'lupa'; lupa.setAttribute('aria-label', 'Powiększone zdjęcie');
  lupa.innerHTML = '<img alt=""><div><button type="button" data-o="-1" aria-label="Poprzednie zdjęcie">←</button><span></span><button type="button" data-o="1" aria-label="Następne zdjęcie">→</button><button type="button" data-o="0">Zamknij</button></div>';
  const wRamce = o => {
    nr = (nr + o + fotki.length) % fotki.length;
    lupa.querySelector('img').src = fotki[nr].src; lupa.querySelector('img').alt = fotki[nr].podpis;
    lupa.querySelector('span').textContent = [fotki[nr].podpis, fotki.length > 1 ? `${nr + 1} z ${fotki.length}` : ''].filter(Boolean).join(' · ');
    for (const b of lupa.querySelectorAll('[data-o="1"],[data-o="-1"]')) b.hidden = fotki.length < 2;
  };
  const powieksz = (l, i) => { if (!lupa.isConnected) document.body.append(lupa); fotki = l; nr = i; wRamce(0); lupa.showModal(); };
  lupa.addEventListener('click', ev => { const o = ev.target.dataset.o; if (o === '0' || ev.target === lupa) lupa.close(); else if (o) wRamce(+o); });
  lupa.addEventListener('keydown', ev => { if (fotki.length > 1 && /^Arrow(Left|Right)$/.test(ev.key)) wRamce(ev.key === 'ArrowLeft' ? -1 : 1); });
  const zwykly = ev => !(ev.ctrlKey || ev.metaKey || ev.shiftKey);
  for (const g of document.querySelectorAll('.fotki')) {
    const l = [...g.querySelectorAll('a')];
    l.forEach((a, i) => a.addEventListener('click', ev => { if (zwykly(ev)) { ev.preventDefault(); powieksz(l.map(x => ({ src: x.href, podpis: x.dataset.lupa })), i); } }));
  }

  const udostepnij = document.getElementById('udostepnij');
  if (udostepnij && (navigator.share || navigator.clipboard)) {
    udostepnij.hidden = false;
    udostepnij.addEventListener('click', async () => {
      const adres = location.href.split('#')[0];
      try {
        if (navigator.share) await navigator.share({ title: document.title, url: adres });
        else { await navigator.clipboard.writeText(adres); udostepnij.textContent = 'Skopiowano adres'; setTimeout(() => { udostepnij.textContent = 'Udostępnij'; }, 2500); }
      } catch {}
    });
  }

  const filtry = document.querySelector('.filtry');
  if (filtry) {
    const norm = s => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const karty = [...document.querySelectorAll('.karta')].map(el => ({ el, tekst: norm(el.dataset.szukaj), dzial: el.dataset.dzial, cena: parseFloat(el.dataset.cena), nazwa: el.querySelector('h3').textContent })), siatka = document.querySelector('.siatka'), domyslnie = [...karty];
    const pole = document.getElementById('szukaj'), wiecej = document.getElementById('wiecej'), wynik = document.getElementById('wynik');
    const chipy = [...filtry.querySelectorAll('button')];
    let dzial = '', limit = 24;
    const pokaz = () => {
      const slowa = norm(pole.value).split(/\s+/).filter(Boolean)
        .map(w => w.slice(0, Math.max(4, w.length - 2))); // bez końcówki: „skałki” znajdzie też „skałek”
      let n = 0;
      for (const k of karty) {
        const pasuje = (!dzial || k.dzial === dzial) && slowa.every(s => k.tekst.includes(s));
        k.el.hidden = !(pasuje && n < limit);
        if (pasuje) n++;
      }
      wynik.textContent = n ? `Znalezione produkty: ${n}` : 'Nic nie pasuje. Spróbuj innego słowa albo działu.';
      wiecej.hidden = n <= limit;
    };
    pole.addEventListener('input', () => { limit = 24; pokaz(); });
    for (const c of chipy) c.addEventListener('click', () => {
      dzial = c.dataset.dzial; limit = 24;
      for (const x of chipy) x.setAttribute('aria-pressed', x === c);
      pokaz();
    });
    const sortuj = document.getElementById('sortuj');
    sortuj.addEventListener('change', () => {
      const s = sortuj.value, znak = s === 'drogie' ? -1 : 1;
      const l = [...domyslnie];
      if (s === 'nazwa') l.sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl', { numeric: true }));
      // Produkty bez ceny zawsze na końcu.
      if (s === 'tanie' || s === 'drogie') l.sort((a, b) => isNaN(a.cena) - isNaN(b.cena) || (a.cena - b.cena) * znak || 0);
      karty.splice(0, karty.length, ...l);
      siatka.append(...l.map(k => k.el)); limit = 24; pokaz();
    });
    wiecej.addEventListener('click', () => { limit += 24; pokaz(); });
    filtry.hidden = false;
    pokaz();
  }

  const duze = document.getElementById('duze'), mini = [...document.querySelectorAll('.galeria li a')];
  for (const a of mini) a.addEventListener('click', ev => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault();
    duze.href = a.href;
    duze.firstElementChild.src = a.href;
    for (const x of mini) x.toggleAttribute('aria-current', false);
    a.setAttribute('aria-current', 'true');
  });

  duze?.addEventListener('click', ev => {
    if (!zwykly(ev)) return;
    ev.preventDefault();
    const l = mini.length ? mini.map(a => a.href) : [duze.href], podpis = document.querySelector('h1').textContent;
    powieksz(l.map(src => ({ src, podpis })), Math.max(0, l.indexOf(duze.href)));
  });

  // Zalogowany w edytorze właściciel widzi na stronie skrót do edycji.
  let zalogowany = false;
  try { zalogowany = !!localStorage.getItem('id3dfix-token'); } catch {}
  if (zalogowany) document.body.insertAdjacentHTML('beforeend', `<a class="btn mocny edytuj" href="${document.body.dataset.edytor}">Edytuj</a>`);
}
