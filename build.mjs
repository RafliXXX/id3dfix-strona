// Buduje gotową stronę z plików w tresc/ i static/ do folderu dist/.
// BASE_PATH: np. "/id3dfix" dopóki strona nie ma własnej domeny. SITE_URL: pełny adres strony.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { e, formatuj, bezFormatu, barwy, film, cena, DOSTEPNOSC, CECHY, doSekcji } from './static/wspolne.mjs';

const root = import.meta.dirname, dist = join(root, 'dist');
const base = (process.env.BASE_PATH || '').replace(/\/$/, '');
// Zawsze https: zanim GitHub włączy wymuszanie HTTPS, podaje adres z http.
const site = (process.env.SITE_URL || '').replace(/\/$/, '').replace(/^http:/, 'https:');
const json = p => JSON.parse(readFileSync(join(root, 'tresc', p), 'utf8'));
const u = json('ustawienia.json'), { dzialy } = json('dzialy.json'), { strony: podstrony } = json('strony.json');
const glowna = podstrony.find(p => !p.id), zdjecieGlowne = glowna.bloki.find(b => b.typ === 'baner')?.zdjecie || dzialy.find(d => d.zdjecie)?.zdjecie || '';
const produkty = readdirSync(join(root, 'tresc/produkty')).filter(f => f.endsWith('.json'))
  .map(f => ({ ...json('produkty/' + f), slug: f.slice(0, -5) })).filter(p => !p.ukryty)
  .sort((a, b) => (a.kolejnosc ?? 0) - (b.kolejnosc ?? 0) || a.nazwa.localeCompare(b.nazwa, 'pl'));

const url = p => /^(https?:|mailto:)/i.test(p) ? e(p) : e(encodeURI(base + (p.startsWith('/') ? p : '/' + p)));
const ext = p => /^https?:\/\//i.test(p || '') ? e(p) : '';
const akapity = t => formatuj(t, url);
const ile = n => `${n} ${n === 1 ? 'produkt' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'produkty' : 'produktów'}`;
const mail = `mailto:${e(u.email)}`;
// Link z edytora: "email", ścieżka na stronie albo pełny adres. Pusty lub nieznany = brak linku.
const href = l => l === 'email' ? mail : /^(\/|https?:\/\/)/i.test(l || '') ? url(l) : '';
const cel = l => /^https?:/i.test(l || '') ? ' target="_blank" rel="noopener"' : '';
const styl = `:root{${Object.entries(barwy(u)).map(([k, v]) => `${k}:${v}`).join(';')}}`;
const tryb = ['light', 'dark'].includes(u.tryb) ? u.tryb : 'auto';
const nazwaDzialu = id => dzialy.find(d => d.id === id)?.nazwa || '';
const sklepy = (p, tytul = '') => [['olx', 'OLX'], ['allegro', 'Allegro Lokalnie']].filter(([k]) => ext(p[k]))
  .map(([k, n]) => `<a class="btn" href="${ext(p[k])}" target="_blank" rel="noopener"${tytul && ` aria-label="${e(tytul)}: ${n}"`}>${n}</a>`).join('');

const wersja = (process.env.GITHUB_SHA || 'lokalnie').slice(0, 8);
const strony = [];
function zapisz(sciezka, tresc) {
  const plik = join(dist, sciezka);
  mkdirSync(dirname(plik), { recursive: true });
  writeFileSync(plik, tresc);
}
function strona(sciezka, { tytul, opis = u.opis, obraz = zdjecieGlowne, body, indeks = true, dane }) {
  if (indeks) strony.push(sciezka);
  const link = (l, t) => href(l) && t ? `<a href="${href(l)}"${cel(l)}${l === sciezka ? ' aria-current="page"' : ''}>${e(t)}</a>` : '';
  zapisz(sciezka.endsWith('/') ? sciezka + 'index.html' : sciezka, `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(tytul)}</title>
<meta name="description" content="${e(bezFormatu(opis).slice(0, 300))}">
<meta name="theme-color" content="#1d1f20">
<meta name="google-site-verification" content="9wxFjLcUs1Ay5NpfnMv7ATzUnME1MRBlJHbSn1GFAts">
${indeks ? '' : '<meta name="robots" content="noindex">'}
<meta property="og:title" content="${e(tytul)}">
<meta property="og:description" content="${e(bezFormatu(opis).slice(0, 300))}">
${site ? `<link rel="canonical" href="${e(site + encodeURI(sciezka))}">${obraz ? `<meta property="og:image" content="${e(site + encodeURI(obraz))}">` : ''}` : ''}
<link rel="icon" href="${url('/ikona.png')}">
<link rel="stylesheet" href="${url('/fonts.css')}?v=${wersja}">
<link rel="stylesheet" href="${url('/styl.css')}?v=${wersja}">
${dane && site ? `<script type="application/ld+json">${JSON.stringify(dane).replace(/</g, '\\u003c')}</script>` : ''}
<style>${styl}</style>
<script>{let t='${tryb}';try{t=localStorage.getItem('tryb')||t}catch{}document.documentElement.dataset.tryb=t==='auto'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):t}</script>
<script src="${url('/skrypt.js')}?v=${wersja}" defer></script>
</head>
<body data-edytor="${url(sciezka.startsWith('/produkt/') ? `/admin/#produkt/${sciezka.split('/')[2]}` : '/admin/')}">
<a class="skip" href="#tresc">Przejdź do treści</a>
${(u.wiadomosci || []).filter(w => w.widoczna && w.tekst).map(w => `<div class="pasek"${w.od || w.do ? ` hidden data-od="${e(w.od)}" data-do="${e(w.do)}"` : ''}>${e(w.tekst)}${href(w.link) ? ` <a href="${href(w.link)}"${cel(w.link)}>${e(w.przycisk || 'Zobacz')}</a>` : ''}</div>`).join('')}
<header>
<a class="logo" href="${url('/')}"><img src="${url(u.logo || '/logo.webp')}" alt="${e(u.nazwa)}"></a>
<nav aria-label="Główna">${(u.menu || []).map(m => link(m.link, m.tekst)).join('')}${u.przelacznik === false ? '' : '<button type="button" id="tryb" aria-label="Zmień tryb jasny lub ciemny" title="Tryb jasny / ciemny"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path class="ksiezyc" d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="currentColor"/><g class="slonce" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g></svg></button>'}</nav>
</header>
<main id="tresc">${body}</main>
<footer>
<div><strong>${e(u.nazwa)}</strong>${akapity(u.stopka_tekst)}<a href="${mail}">${e(u.email)}</a></div>
<nav aria-label="Działy">${dzialy.map(d => link(`/${d.id}/`, d.nazwa)).join('')}</nav>
<nav aria-label="Linki">${(u.stopka_linki || []).map(m => link(m.link, m.tekst)).join('')}</nav>
</footer>
</body>
</html>
`);
}

const stan = p => cena(p.cena) || p.dostepnosc ? `<p class="stan">${cena(p.cena) ? `<strong>${cena(p.cena)}</strong>` : ''}${p.dostepnosc && DOSTEPNOSC[p.dostepnosc] ? `<span>${DOSTEPNOSC[p.dostepnosc]}</span>` : ''}</p>` : '';
const karta = p => `<li class="karta" data-dzial="${e(p.dzial)}" data-cena="${e(String(p.cena || '').replace(',', '.'))}" data-szukaj="${e([p.nazwa, p.grupa, p.etykieta, nazwaDzialu(p.dzial)].join(' '))}">
<a href="${url(`/produkt/${p.slug}/`)}">${p.zdjecia?.[0] ? `<img src="${url(p.zdjecia[0])}" alt="" loading="lazy" width="400" height="300">` : '<span class="brak">Brak zdjęcia</span>'}${p.etykieta ? `<b class="etykieta">${e(p.etykieta)}</b>` : ''}<h3>${e(p.nazwa)}</h3>${stan(p)}</a>
<div class="sklepy">${sklepy(p, p.nazwa)}</div></li>`;
const siatka = l => `<ul class="siatka">${l.map(karta).join('')}</ul>`;
const kafle = `<ul class="kafle">${dzialy.map(d => `<li><a href="${url(`/${d.id}/`)}"><img src="${url(d.zdjecie || zdjecieGlowne)}" alt="" loading="lazy" width="600" height="450"><h3>${e(d.nazwa)}</h3><p>${e(d.opis)}</p><span>${ile(produkty.filter(p => p.dzial === d.id).length)}</span></a></li>`).join('')}</ul>`;
const zamow = !u.zamow_tytul && !u.zamow_tekst ? '' : `<section class="zamow"><div><h2>${e(u.zamow_tytul)}</h2>${akapity(u.zamow_tekst)}</div><a class="btn mocny" href="${mail}">Napisz: ${e(u.email)}</a></section>`;

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'static'), dist, { recursive: true });
zapisz('wersja.json', JSON.stringify({ commit: process.env.GITHUB_SHA || '' })); // edytor sprawdza po tym, czy zmiany są już na stronie

const przyciski = l => { const p = (l || []).filter(b => b.tekst && href(b.link)); return p.length ? `<div class="akcje">${p.map((b, i) => `<a class="btn${i ? '' : ' mocny'}" href="${href(b.link)}"${cel(b.link)}>${e(b.tekst)}</a>`).join('')}</div>` : ''; };
const obrazek = (z, alt = '') => z ? `<img src="${url(z)}" alt="${e(alt)}" loading="lazy">` : '';
// Sekcje podstron układane w edytorze. h = znacznik tytułu (pierwszy na stronie to h1).
const bloki = {
  baner: (b, h) => `<section class="hero"><div>${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${akapity(b.tekst)}${przyciski(b.przyciski)}</div>${b.zdjecie ? `<img src="${url(b.zdjecie)}" alt="" fetchpriority="high">` : ''}</section>`,
  tekst: (b, h) => `<section class="blok${b.kolor ? ' kolor' : ''}"><div class="tekst${b.zdjecie ? ' zfoto' : ''}"><div>${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${akapity(b.tekst)}${przyciski(b.przyciski)}</div>${obrazek(b.zdjecie, b.tytul)}</div></section>`,
  karty: (b, h) => `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}<ul class="projekty">${(b.karty || []).map(k => `<li>${obrazek(k.zdjecie, k.nazwa)}${k.nazwa ? `<h3>${href(k.link) ? `<a href="${href(k.link)}"${cel(k.link)}>${e(k.nazwa)}</a>` : e(k.nazwa)}</h3>` : ''}${akapity(k.opis)}</li>`).join('')}</ul></section>`,
  dzialy: (b, h) => `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${kafle}</section>`,
  produkty: (b, h) => !doSekcji(b, produkty).length ? '' : `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${siatka(doSekcji(b, produkty))}</section>`,
  galeria: (b, h) => !(b.zdjecia || []).some(z => z.zdjecie) ? '' : `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}<ul class="fotki">${(b.zdjecia || []).filter(z => z.zdjecie).map(z => `<li><a href="${url(z.zdjecie)}" data-lupa="${e(z.podpis)}"><img src="${url(z.zdjecie)}" alt="${e(z.podpis || 'Zdjęcie z galerii')}" loading="lazy"></a>${z.podpis ? `<p>${e(z.podpis)}</p>` : ''}</li>`).join('')}</ul></section>`,
  film: (b, h) => film(b.adres) ? `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${akapity(b.tekst)}<div class="film" data-film="${film(b.adres)}"><a class="btn mocny" href="https://www.youtube.com/watch?v=${film(b.adres)}" target="_blank" rel="noopener">Odtwórz film z YouTube</a></div></section>` : '',
  pytania: (b, h) => !(b.pytania || []).some(p => p.pytanie) ? '' : `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}<div class="pytania">${(b.pytania || []).filter(p => p.pytanie).map(p => `<details><summary>${e(p.pytanie)}</summary>${akapity(p.odpowiedz)}</details>`).join('')}</div></section>`,
  opinie: (b, h) => !(b.opinie || []).some(o => o.tresc) ? '' : `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}<ul class="opinie">${(b.opinie || []).filter(o => o.tresc).map(o => `<li><blockquote>${akapity(o.tresc)}</blockquote>${o.autor ? `<p>${e(o.autor)}</p>` : ''}</li>`).join('')}</ul></section>`,
  kontakt: () => zamow,
};
for (const p of podstrony) {
  let h = 'h1';
  const body = p.bloki.map(b => { const t = bloki[b.typ]?.(b, h) || ''; if (t.includes('<h1>')) h = 'h2'; return t; }).join('');
  const pierwszy = p.bloki.find(b => b.tytul)?.tytul;
  strona(p.id ? `/${p.id}/` : '/', { tytul: p.id ? `${p.nazwa} – ${u.nazwa}` : [u.nazwa, pierwszy].filter(Boolean).join(' – '), opis: (p.id && p.bloki.find(b => b.tekst)?.tekst) || u.opis, body: (h === 'h1' ? `<h1 class="ukryte">${e(p.id ? p.nazwa : u.nazwa)}</h1>` : '') + body });
}

strona('/katalog/', {
  tytul: `${u.katalog_tytul || 'Katalog'} – ${u.nazwa}`,
  body: `<section class="blok katalog"><h1>${e(u.katalog_tytul || 'Katalog')}</h1>
<div class="filtry" hidden><label for="szukaj">Szukaj</label><input id="szukaj" type="search" placeholder="np. ruina, skałki, drop pod" autocomplete="off">
<div class="chipy" role="group" aria-label="Dział"><button type="button" data-dzial="" aria-pressed="true">Wszystkie</button>${dzialy.map(d => `<button type="button" data-dzial="${e(d.id)}" aria-pressed="false">${e(d.nazwa)}</button>`).join('')}</div>
<div class="podwynik"><p id="wynik" role="status"></p><label for="sortuj">Sortuj <select id="sortuj"><option value="">Domyślnie</option><option value="nazwa">Nazwa A–Z</option>${produkty.some(p => cena(p.cena)) ? '<option value="tanie">Cena: od najniższej</option><option value="drogie">Cena: od najwyższej</option>' : ''}</select></label></div></div>${siatka(produkty)}<button class="btn mocny" id="wiecej" type="button" hidden>Pokaż więcej</button></section>${zamow}`,
});

for (const d of dzialy) {
  const l = produkty.filter(p => p.dzial === d.id), grupy = [...new Set(l.map(p => p.grupa || ''))];
  strona(`/${d.id}/`, {
    tytul: `${d.nazwa} – ${u.nazwa}`, opis: d.opis || u.opis, obraz: d.zdjecie,
    body: `<section class="blok"><h1>${e(d.nazwa)}</h1><p class="lead">${e(d.opis)}</p>${grupy.map(n => `${n ? `<h2>${e(n)}</h2>` : ''}${siatka(l.filter(p => (p.grupa || '') === n))}`).join('')}</section>${zamow}`,
  });
}

// Dane dla wyszukiwarek. Google wymaga ceny w danych produktu, więc bez niej podajemy tylko położenie strony.
const cechy = p => Object.entries(CECHY).filter(([k]) => p[k]);
const STAN_GOOGLE = { '': 'InStock', zamowienie: 'MadeToOrder', brak: 'OutOfStock' };
function daneProduktu(p, opis) {
  const adres = s => site + encodeURI(s);
  const sciezka = { '@type': 'BreadcrumbList', itemListElement: [[u.katalog_tytul || 'Katalog', '/katalog/'], [nazwaDzialu(p.dzial), `/${p.dzial}/`], [p.nazwa, `/produkt/${p.slug}/`]].map(([name, s], i) => ({ '@type': 'ListItem', position: i + 1, name, item: adres(s) })) };
  const produkt = cena(p.cena) && {
    '@type': 'Product', name: p.nazwa, description: opis, image: (p.zdjecia || []).map(adres), material: p.material || undefined, size: p.wymiary || undefined,
    additionalProperty: p.skala ? [{ '@type': 'PropertyValue', name: CECHY.skala, value: p.skala }] : undefined,
    offers: { '@type': 'Offer', price: String(p.cena).trim().replace(',', '.'), priceCurrency: 'PLN', availability: `https://schema.org/${STAN_GOOGLE[p.dostepnosc || ''] || 'InStock'}`, url: adres(`/produkt/${p.slug}/`) },
  };
  return { '@context': 'https://schema.org', '@graph': [sciezka, produkt].filter(Boolean) };
}

for (const p of produkty) {
  const opis = bezFormatu(p.opis) || [`${p.nazwa}: makieta z druku 3D`, nazwaDzialu(p.dzial), ...cechy(p).map(([k, n]) => `${n}: ${p[k]}`)].join('. ') + '.';
  const z = p.zdjecia || [], inne = produkty.filter(x => x.dzial === p.dzial && x !== p), i = produkty.filter(x => x.dzial === p.dzial).indexOf(p);
  const dalej = [...inne.slice(i), ...inne.slice(0, i)].slice(0, 4);
  strona(`/produkt/${p.slug}/`, {
    tytul: `${p.nazwa} – ${u.nazwa}`, opis, dane: daneProduktu(p, opis), obraz: z[0],
    body: `<article class="produkt"><div class="galeria">${z[0] ? `<a id="duze" href="${url(z[0])}"><img src="${url(z[0])}" alt="${e(p.nazwa)}"></a>` : ''}${z.length > 1 ? `<ul>${z.map((s, n) => `<li><a href="${url(s)}"${n ? '' : ' aria-current="true"'}><img src="${url(s)}" alt="${e(p.nazwa)}, zdjęcie ${n + 1}" loading="lazy" width="120" height="90"></a></li>`).join('')}</ul>` : ''}</div>
<div class="opis"><a class="wroc" href="${url(`/${p.dzial}/`)}">${e(nazwaDzialu(p.dzial))}</a>${p.etykieta ? `<b class="etykieta">${e(p.etykieta)}</b>` : ''}<h1>${e(p.nazwa)}</h1>${stan(p)}<div class="tresc-opisu">${akapity(p.opis)}</div>${cechy(p).length ? `<dl class="cechy">${cechy(p).map(([k, n]) => `<div><dt>${n}</dt><dd>${e(p[k])}</dd></div>`).join('')}</dl>` : ''}${akapity(u.oferta_tekst)}<div class="akcje">${sklepy(p) || ''}${u.oferta_przycisk ? `<a class="btn" href="${mail}?subject=${e(encodeURIComponent(p.nazwa))}">${e(u.oferta_przycisk)}</a>` : ''}</div><button type="button" class="link-btn" id="udostepnij" hidden>Udostępnij</button></div></article>
${dalej.length ? `<section class="blok"><h2>Z tego samego działu</h2>${siatka(dalej)}</section>` : ''}`,
  });
}

strona('/404.html', { tytul: `Nie ma takiej strony – ${u.nazwa}`, indeks: false, body: `<section class="blok"><h1>Nie ma takiej strony</h1><p class="lead">Mogła zmienić adres. Zajrzyj do katalogu.</p><a class="btn mocny" href="${url('/katalog/')}">Zobacz katalog</a></section>` });

// Adresy ze starej strony (Google Sites) kierują na nowe odpowiedniki.
for (const [z, na] of [['strona-główna', '/'], ['strona-główna/lost-city', '/lost-city/'], ['strona-główna/gotyckie', '/gotyckie/'], ['strona-główna/sci-fiwargaming', '/sci-fi/'], ['głosowanie', podstrony.some(p => p.id === 'glosowanie') ? '/glosowanie/' : '/']])
  zapisz(`${z}/index.html`, `<!doctype html><meta charset="utf-8"><title>Przeniesiono</title><link rel="canonical" href="${site ? e(site + na) : url(na)}"><meta http-equiv="refresh" content="0;url=${url(na)}"><a href="${url(na)}">Przejdź na nową stronę</a>`);

if (site) {
  zapisz('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${strony.map(s => `<url><loc>${e(site + encodeURI(s))}</loc></url>`).join('')}</urlset>`);
  zapisz('robots.txt', `User-agent: *\nDisallow: ${base}/admin/\nSitemap: ${site}/sitemap.xml\n`);
}

const braki = [...produkty.flatMap(p => p.zdjecia || []), ...dzialy.map(d => d.zdjecie), ...podstrony.flatMap(p => p.bloki.flatMap(b => [b.zdjecie, ...[...(b.karty || []), ...(b.zdjecia || [])].map(k => k.zdjecie)])), u.logo].filter(z => z && !/^https?:/.test(z) && !existsSync(join(dist, z)));
if (braki.length) console.warn('Brakujące zdjęcia:', braki);
const zle = produkty.filter(p => !dzialy.some(d => d.id === p.dzial));
if (zle.length) console.warn('Produkty bez istniejącego działu:', zle.map(p => p.slug));
console.log(`Gotowe: ${strony.length} stron, ${produkty.length} produktów`);
