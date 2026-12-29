{
  const filtry = document.querySelector('.filtry');
  if (filtry) {
    const norm = s => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const karty = [...document.querySelectorAll('.karta')].map(el => ({ el, tekst: norm(el.dataset.szukaj), dzial: el.dataset.dzial }));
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

  // Zalogowany w edytorze właściciel widzi na stronie skrót do edycji.
  let zalogowany = false;
  try { zalogowany = !!localStorage.getItem('id3dfix-token'); } catch {}
  if (zalogowany) document.body.insertAdjacentHTML('beforeend', `<a class="btn mocny edytuj" href="${document.body.dataset.edytor}">Edytuj</a>`);
}
