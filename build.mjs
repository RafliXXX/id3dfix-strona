// Buduje gotową stronę z plików w tresc/ i static/ do folderu dist/.
// BASE_PATH: np. "/id3dfix" dopóki strona nie ma własnej domeny. SITE_URL: pełny adres strony.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = import.meta.dirname, dist = join(root, 'dist');
const base = (process.env.BASE_PATH || '').replace(/\/$/, '');
const site = (process.env.SITE_URL || '').replace(/\/$/, '');
const json = p => JSON.parse(readFileSync(join(root, 'tresc', p), 'utf8'));
const u = json('ustawienia.json'), { dzialy } = json('dzialy.json'), g = json('glosowanie.json');
const produkty = readdirSync(join(root, 'tresc/produkty')).filter(f => f.endsWith('.json'))
  .map(f => ({ ...json('produkty/' + f), slug: f.slice(0, -5) }))
  .sort((a, b) => (a.kolejnosc ?? 0) - (b.kolejnosc ?? 0) || a.nazwa.localeCompare(b.nazwa, 'pl'));

const e = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const url = p => /^(https?:|mailto:)/i.test(p) ? e(p) : e(encodeURI(base + (p.startsWith('/') ? p : '/' + p)));
const ext = p => /^https?:\/\//i.test(p || '') ? e(p) : '';
const akapity = t => String(t ?? '').trim().split(/\n+/).filter(Boolean).map(l => `<p>${e(l)}</p>`).join('');
const ile = n => `${n} ${n === 1 ? 'produkt' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'produkty' : 'produktów'}`;
const mail = `mailto:${e(u.email)}`;
const nazwaDzialu = id => dzialy.find(d => d.id === id)?.nazwa || '';
const sklepy = (p, tytul = '') => [['olx', 'OLX'], ['allegro', 'Allegro Lokalnie']].filter(([k]) => ext(p[k]))
  .map(([k, n]) => `<a class="btn" href="${ext(p[k])}" target="_blank" rel="noopener"${tytul && ` aria-label="${e(tytul)}: ${n}"`}>${n}</a>`).join('');

const strony = [];
function zapisz(sciezka, tresc) {
  const plik = join(dist, sciezka);
  mkdirSync(dirname(plik), { recursive: true });
  writeFileSync(plik, tresc);
}
function strona(sciezka, { tytul, opis = u.opis, obraz = u.zdjecie_glowne, body, indeks = true }) {
  if (indeks) strony.push(sciezka);
  const link = (href, t) => `<a href="${url(href)}"${href === sciezka ? ' aria-current="page"' : ''}>${e(t)}</a>`;
  zapisz(sciezka.endsWith('/') ? sciezka + 'index.html' : sciezka, `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(tytul)}</title>
<meta name="description" content="${e(opis)}">
<meta name="theme-color" content="#1d1f20">
<meta name="google-site-verification" content="9wxFjLcUs1Ay5NpfnMv7ATzUnME1MRBlJHbSn1GFAts">
${indeks ? '' : '<meta name="robots" content="noindex">'}
<meta property="og:title" content="${e(tytul)}">
<meta property="og:description" content="${e(opis)}">
${site ? `<link rel="canonical" href="${e(site + encodeURI(sciezka))}">${obraz ? `<meta property="og:image" content="${e(site + encodeURI(obraz))}">` : ''}` : ''}
<link rel="icon" href="${url('/ikona.png')}">
<link rel="stylesheet" href="${url('/fonts.css')}">
<link rel="stylesheet" href="${url('/styl.css')}">
<script src="${url('/skrypt.js')}" defer></script>
</head>
<body data-edytor="${url(sciezka.startsWith('/produkt/') ? `/admin/#produkt/${sciezka.split('/')[2]}` : '/admin/')}">
<a class="skip" href="#tresc">Przejdź do treści</a>
${u.pasek_tekst ? `<div class="pasek">${e(u.pasek_tekst)}${u.pasek_link ? ` <a href="${url(u.pasek_link)}">${e(u.pasek_przycisk || 'Zobacz')}</a>` : ''}</div>` : ''}
<header>
<a class="logo" href="${url('/')}"><img src="${url('/logo.webp')}" alt="${e(u.nazwa)}" width="678" height="207"></a>
<nav aria-label="Główna">${link('/katalog/', 'Katalog')}${link('/glosowanie/', 'Głosowanie')}<a href="${mail}">Kontakt</a></nav>
</header>
<main id="tresc">${body}</main>
<footer>
<div><strong>${e(u.nazwa)}</strong><a href="${mail}">${e(u.email)}</a></div>
<nav aria-label="Działy">${dzialy.map(d => link(`/${d.id}/`, d.nazwa)).join('')}</nav>
<nav aria-label="Social media">${[['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['facebook', 'Facebook']].filter(([k]) => ext(u[k])).map(([k, n]) => `<a href="${ext(u[k])}" target="_blank" rel="noopener">${n}</a>`).join('')}</nav>
</footer>
</body>
</html>
`);
}

const karta = p => `<li class="karta" data-dzial="${e(p.dzial)}" data-szukaj="${e([p.nazwa, p.grupa, nazwaDzialu(p.dzial)].join(' '))}">
<a href="${url(`/produkt/${p.slug}/`)}">${p.zdjecia?.[0] ? `<img src="${url(p.zdjecia[0])}" alt="" loading="lazy" width="400" height="300">` : '<span class="brak">Brak zdjęcia</span>'}<h3>${e(p.nazwa)}</h3></a>
<div class="sklepy">${sklepy(p, p.nazwa)}</div></li>`;
const siatka = l => `<ul class="siatka">${l.map(karta).join('')}</ul>`;
const kafle = `<ul class="kafle">${dzialy.map(d => `<li><a href="${url(`/${d.id}/`)}"><img src="${url(d.zdjecie || u.zdjecie_glowne)}" alt="" loading="lazy" width="600" height="450"><h3>${e(d.nazwa)}</h3><p>${e(d.opis)}</p><span>${ile(produkty.filter(p => p.dzial === d.id).length)}</span></a></li>`).join('')}</ul>`;
const zamow = `<section class="zamow"><div><h2>${e(u.zamow_tytul)}</h2>${akapity(u.zamow_tekst)}</div><a class="btn mocny" href="${mail}">Napisz: ${e(u.email)}</a></section>`;

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'static'), dist, { recursive: true });
zapisz('wersja.json', JSON.stringify({ commit: process.env.GITHUB_SHA || '' })); // edytor sprawdza po tym, czy zmiany są już na stronie

strona('/', {
  tytul: `${u.nazwa} – ${u.naglowek}`,
  body: `<section class="hero"><div><h1>${e(u.naglowek)}</h1><p>${e(u.wstep)}</p><div class="akcje"><a class="btn mocny" href="${url('/katalog/')}">Zobacz katalog</a><a class="btn" href="${mail}">Napisz do mnie</a></div></div>${u.zdjecie_glowne ? `<img src="${url(u.zdjecie_glowne)}" alt="" fetchpriority="high">` : ''}</section>
<section class="blok"><h2>Działy</h2>${kafle}</section>${zamow}`,
});

strona('/katalog/', {
  tytul: `Katalog – ${u.nazwa}`,
  body: `<section class="blok katalog"><h1>Katalog</h1>
<div class="filtry" hidden><label for="szukaj">Szukaj</label><input id="szukaj" type="search" placeholder="np. ruina, skałki, drop pod" autocomplete="off">
<div class="chipy" role="group" aria-label="Dział"><button type="button" data-dzial="" aria-pressed="true">Wszystkie</button>${dzialy.map(d => `<button type="button" data-dzial="${e(d.id)}" aria-pressed="false">${e(d.nazwa)}</button>`).join('')}</div>
<p id="wynik" role="status"></p></div>${siatka(produkty)}<button class="btn mocny" id="wiecej" type="button" hidden>Pokaż więcej</button></section>${zamow}`,
});

for (const d of dzialy) {
  const l = produkty.filter(p => p.dzial === d.id), grupy = [...new Set(l.map(p => p.grupa || ''))];
  strona(`/${d.id}/`, {
    tytul: `${d.nazwa} – ${u.nazwa}`, opis: d.opis || u.opis, obraz: d.zdjecie,
    body: `<section class="blok"><h1>${e(d.nazwa)}</h1><p class="lead">${e(d.opis)}</p>${grupy.map(n => `${n ? `<h2>${e(n)}</h2>` : ''}${siatka(l.filter(p => (p.grupa || '') === n))}`).join('')}</section>${zamow}`,
  });
}

for (const p of produkty) {
  const z = p.zdjecia || [], inne = produkty.filter(x => x.dzial === p.dzial && x !== p), i = produkty.filter(x => x.dzial === p.dzial).indexOf(p);
  const dalej = [...inne.slice(i), ...inne.slice(0, i)].slice(0, 4);
  strona(`/produkt/${p.slug}/`, {
    tytul: `${p.nazwa} – ${u.nazwa}`, opis: p.opis || `${p.nazwa}: makieta z druku 3D. ${nazwaDzialu(p.dzial)}.`, obraz: z[0],
    body: `<article class="produkt"><div class="galeria">${z[0] ? `<a id="duze" href="${url(z[0])}"><img src="${url(z[0])}" alt="${e(p.nazwa)}"></a>` : ''}${z.length > 1 ? `<ul>${z.map((s, n) => `<li><a href="${url(s)}"${n ? '' : ' aria-current="true"'}><img src="${url(s)}" alt="${e(p.nazwa)}, zdjęcie ${n + 1}" loading="lazy" width="120" height="90"></a></li>`).join('')}</ul>` : ''}</div>
<div class="opis"><a class="wroc" href="${url(`/${p.dzial}/`)}">${e(nazwaDzialu(p.dzial))}</a><h1>${e(p.nazwa)}</h1>${akapity(p.opis)}<p>Cena i wysyłka są podane w ofercie.</p><div class="akcje">${sklepy(p) || ''}<a class="btn" href="${mail}?subject=${encodeURIComponent(p.nazwa)}">Zapytaj mailem</a></div></div></article>
${dalej.length ? `<section class="blok"><h2>Z tego samego działu</h2>${siatka(dalej)}</section>` : ''}`,
  });
}

strona('/glosowanie/', {
  tytul: `Głosowanie – ${u.nazwa}`, opis: g.wstep,
  body: `<section class="blok"><h1>${e(g.tytul)}</h1><p class="lead">${e(g.wstep)}</p>${ext(g.formularz) ? `<a class="btn mocny" href="${ext(g.formularz)}" target="_blank" rel="noopener">Oddaj głos w formularzu</a>` : ''}
<ul class="projekty">${(g.projekty || []).map(p => `<li>${p.zdjecie ? `<img src="${url(p.zdjecie)}" alt="${e(p.nazwa)}" loading="lazy">` : ''}<h2>${e(p.nazwa)}</h2>${akapity(p.opis)}</li>`).join('')}</ul></section>`,
});

strona('/404.html', { tytul: `Nie ma takiej strony – ${u.nazwa}`, indeks: false, body: `<section class="blok"><h1>Nie ma takiej strony</h1><p class="lead">Mogła zmienić adres. Zajrzyj do katalogu.</p><a class="btn mocny" href="${url('/katalog/')}">Zobacz katalog</a></section>` });

// Adresy ze starej strony (Google Sites) kierują na nowe odpowiedniki.
for (const [z, na] of [['strona-główna', '/'], ['strona-główna/lost-city', '/lost-city/'], ['strona-główna/gotyckie', '/gotyckie/'], ['strona-główna/sci-fiwargaming', '/sci-fi/'], ['głosowanie', '/glosowanie/']])
  zapisz(`${z}/index.html`, `<!doctype html><meta charset="utf-8"><title>Przeniesiono</title><link rel="canonical" href="${site ? e(site + na) : url(na)}"><meta http-equiv="refresh" content="0;url=${url(na)}"><a href="${url(na)}">Przejdź na nową stronę</a>`);

if (site) {
  zapisz('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${strony.map(s => `<url><loc>${e(site + encodeURI(s))}</loc></url>`).join('')}</urlset>`);
  zapisz('robots.txt', `User-agent: *\nDisallow: ${base}/admin/\nSitemap: ${site}/sitemap.xml\n`);
}

const braki = [...produkty.flatMap(p => p.zdjecia || []), ...dzialy.map(d => d.zdjecie), ...(g.projekty || []).map(p => p.zdjecie), u.zdjecie_glowne].filter(z => z && !/^https?:/.test(z) && !existsSync(join(dist, z)));
if (braki.length) console.warn('Brakujące zdjęcia:', braki);
const zle = produkty.filter(p => !dzialy.some(d => d.id === p.dzial));
if (zle.length) console.warn('Produkty bez istniejącego działu:', zle.map(p => p.slug));
console.log(`Gotowe: ${strony.length} stron, ${produkty.length} produktów`);
