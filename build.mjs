// Buduje gotową stronę z plików w tresc/ i static/ do folderu dist/.
// BASE_PATH: np. "/id3dfix" dopóki strona nie ma własnej domeny. SITE_URL: pełny adres strony.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = import.meta.dirname, dist = join(root, 'dist');
const base = (process.env.BASE_PATH || '').replace(/\/$/, '');
const site = (process.env.SITE_URL || '').replace(/\/$/, '');
const json = p => JSON.parse(readFileSync(join(root, 'tresc', p), 'utf8'));
const u = json('ustawienia.json'), { dzialy } = json('dzialy.json'), { strony: podstrony } = json('strony.json');
const glowna = podstrony.find(p => !p.id), zdjecieGlowne = glowna.bloki.find(b => b.typ === 'baner')?.zdjecie || dzialy.find(d => d.zdjecie)?.zdjecie || '';
const produkty = readdirSync(join(root, 'tresc/produkty')).filter(f => f.endsWith('.json'))
  .map(f => ({ ...json('produkty/' + f), slug: f.slice(0, -5) }))
  .sort((a, b) => (a.kolejnosc ?? 0) - (b.kolejnosc ?? 0) || a.nazwa.localeCompare(b.nazwa, 'pl'));

const e = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const url = p => /^(https?:|mailto:)/i.test(p) ? e(p) : e(encodeURI(base + (p.startsWith('/') ? p : '/' + p)));
const ext = p => /^https?:\/\//i.test(p || '') ? e(p) : '';
const akapity = t => String(t ?? '').trim().split(/\n+/).filter(Boolean).map(l => `<p>${e(l)}</p>`).join('');
const ile = n => `${n} ${n === 1 ? 'produkt' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'produkty' : 'produktów'}`;
const mail = `mailto:${e(u.email)}`;
// Link z edytora: "email", ścieżka na stronie albo pełny adres. Pusty lub nieznany = brak linku.
const href = l => l === 'email' ? mail : /^(\/|https?:\/\/)/i.test(l || '') ? url(l) : '';
const cel = l => /^https?:/i.test(l || '') ? ' target="_blank" rel="noopener"' : '';
const kolor = (k, d) => /^#[0-9a-f]{6}$/i.test(k || '') ? k : d;
// Czy na danym tle czytelny jest ciemny tekst (jasność względna wg WCAG).
const jasny = k => { const [r, g, b] = [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .19; };
const kg = kolor(u.kolor_glowny, '#f08a1c'), kt = kolor(u.kolor_tla, '#dfe8e3');
const para = (n, k) => jasny(k) ? `--na-${n}:#1d1f20;--od-${n}:#fff` : `--na-${n}:#fff;--od-${n}:#1d1f20`;
const barwy = `:root{--pom:${kg};--szalwia:${kt};${para('pom', kg)};${para('tlo', kt)};--akcent:${jasny(kg) ? kg : '#fff'};--mieszanie:${jasny(kg) ? 'multiply' : 'normal'}}`;
const nazwaDzialu = id => dzialy.find(d => d.id === id)?.nazwa || '';
const sklepy = (p, tytul = '') => [['olx', 'OLX'], ['allegro', 'Allegro Lokalnie']].filter(([k]) => ext(p[k]))
  .map(([k, n]) => `<a class="btn" href="${ext(p[k])}" target="_blank" rel="noopener"${tytul && ` aria-label="${e(tytul)}: ${n}"`}>${n}</a>`).join('');

const strony = [];
function zapisz(sciezka, tresc) {
  const plik = join(dist, sciezka);
  mkdirSync(dirname(plik), { recursive: true });
  writeFileSync(plik, tresc);
}
function strona(sciezka, { tytul, opis = u.opis, obraz = zdjecieGlowne, body, indeks = true }) {
  if (indeks) strony.push(sciezka);
  const link = (l, t) => href(l) && t ? `<a href="${href(l)}"${cel(l)}${l === sciezka ? ' aria-current="page"' : ''}>${e(t)}</a>` : '';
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
<link rel="stylesheet" href="${url('/styl.css')}?v=${(process.env.GITHUB_SHA || 'lokalnie').slice(0, 8)}">
<style>${barwy}</style>
<script src="${url('/skrypt.js')}" defer></script>
</head>
<body data-edytor="${url(sciezka.startsWith('/produkt/') ? `/admin/#produkt/${sciezka.split('/')[2]}` : '/admin/')}">
<a class="skip" href="#tresc">Przejdź do treści</a>
${(u.wiadomosci || []).filter(w => w.widoczna && w.tekst).map(w => `<div class="pasek">${e(w.tekst)}${href(w.link) ? ` <a href="${href(w.link)}"${cel(w.link)}>${e(w.przycisk || 'Zobacz')}</a>` : ''}</div>`).join('')}
<header>
<a class="logo" href="${url('/')}"><img src="${url(u.logo || '/logo.webp')}" alt="${e(u.nazwa)}"></a>
<nav aria-label="Główna">${(u.menu || []).map(m => link(m.link, m.tekst)).join('')}</nav>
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

const karta = p => `<li class="karta" data-dzial="${e(p.dzial)}" data-szukaj="${e([p.nazwa, p.grupa, nazwaDzialu(p.dzial)].join(' '))}">
<a href="${url(`/produkt/${p.slug}/`)}">${p.zdjecia?.[0] ? `<img src="${url(p.zdjecia[0])}" alt="" loading="lazy" width="400" height="300">` : '<span class="brak">Brak zdjęcia</span>'}<h3>${e(p.nazwa)}</h3></a>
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
  produkty: (b, h) => `<section class="blok">${b.tytul ? `<${h}>${e(b.tytul)}</${h}>` : ''}${siatka(produkty.filter(p => !b.dzial || p.dzial === b.dzial).slice(0, Math.max(1, +b.ile || 4)))}</section>`,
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
<div class="opis"><a class="wroc" href="${url(`/${p.dzial}/`)}">${e(nazwaDzialu(p.dzial))}</a><h1>${e(p.nazwa)}</h1>${akapity(p.opis)}${akapity(u.oferta_tekst)}<div class="akcje">${sklepy(p) || ''}${u.oferta_przycisk ? `<a class="btn" href="${mail}?subject=${e(encodeURIComponent(p.nazwa))}">${e(u.oferta_przycisk)}</a>` : ''}</div></div></article>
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

const braki = [...produkty.flatMap(p => p.zdjecia || []), ...dzialy.map(d => d.zdjecie), ...podstrony.flatMap(p => p.bloki.flatMap(b => [b.zdjecie, ...(b.karty || []).map(k => k.zdjecie)])), u.logo].filter(z => z && !/^https?:/.test(z) && !existsSync(join(dist, z)));
if (braki.length) console.warn('Brakujące zdjęcia:', braki);
const zle = produkty.filter(p => !dzialy.some(d => d.id === p.dzial));
if (zle.length) console.warn('Produkty bez istniejącego działu:', zle.map(p => p.slug));
console.log(`Gotowe: ${strony.length} stron, ${produkty.length} produktów`);
