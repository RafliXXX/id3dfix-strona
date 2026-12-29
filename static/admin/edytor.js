// Edytor strony. Czyta i zapisuje pliki z tresc/ prosto w repozytorium na GitHubie.
import { e, formatuj, barwy as zmienneBarw, film, cena, CZCIONKI, DOSTEPNOSC, CECHY, POLECANE, doSekcji } from '../wspolne.mjs?v=2';
const REPO = { owner: 'RafliXXX', name: 'id3dfix-strona', branch: 'main' };
const KLUCZ = 'id3dfix-token';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const norm = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bez-nazwy';
const tekst = o => JSON.stringify(o, null, 2) + '\n';
const widok = $('#widok'), dol = $('#dol'), okno = $('#okno'), plik = $('#plik');

let token = localStorage.getItem(KLUCZ), glowa, zapisane, zdjeciaRepo;
let zlyKlucz = false;                      // zapis odrzucony z powodu klucza
let ust, dzialy, strony, produkty;          // edytowana treść
let zakladka = 'produkty', nrStrony = 0, filtr = '', szukane = '', limit = 24, stan = '';
let tabela = localStorage.getItem('id3dfix-tabela') === '1', braki = '';
const nowe = new Map();                    // ścieżka zdjęcia -> { blob, url }

/* ---------- GitHub ---------- */
class Blad extends Error {}
async function api(query, variables) {
  let r;
  try {
    r = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) });
  } catch { throw new Blad('Brak połączenia z internetem. Spróbuj ponownie za chwilę.'); }
  if (r.status === 401) { localStorage.removeItem(KLUCZ); token = null; throw new Blad('Klucz jest nieprawidłowy albo stracił ważność. Podaj nowy.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) {
    const m = j.errors?.[0]?.message || j.message || `kod ${r.status}`;
    if (/expected.*(oid|head)|STALE/i.test(m + j.errors?.[0]?.type)) throw new Blad('Strona została w międzyczasie zmieniona w innym miejscu. Odśwież edytor i wprowadź zmiany ponownie.');
    if (/not accessible|permission|FORBIDDEN/i.test(m)) { zlyKlucz = true; throw new Blad('Ten klucz pozwala tylko czytać. W GitHubie nadaj mu uprawnienie Contents: Read and write dla id3dfix-strona i spróbuj ponownie albo podaj inny klucz.'); };
    throw new Blad(`GitHub odpowiedział błędem: ${m}`);
  }
  return j.data;
}

const rozbierz = r => {
  const plik = n => JSON.parse(r.tresc.entries.find(x => x.name === n).object.text);
  return { ust: plik('ustawienia.json'), dzialy: plik('dzialy.json').dzialy, strony: plik('strony.json').strony,
    produkty: (r.produkty?.entries || []).filter(x => x.name.endsWith('.json')).map(x => { const p = { ...JSON.parse(x.object.text), slug: x.name.slice(0, -5) }; p.zdjecia ||= []; return p; }) };
};
const TRESC = rev => `tresc:object(expression:"${rev}:tresc"){...on Tree{entries{name object{...on Blob{text}}}}} produkty:object(expression:"${rev}:tresc/produkty"){...on Tree{entries{name object{...on Blob{text}}}}}`;
async function wczytaj() {
  const d = await api(`query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){
    ref(qualifiedName:$ref){target{oid}} ${TRESC(REPO.branch)}
    zdjecia:object(expression:"${REPO.branch}:static/zdjecia"){...on Tree{entries{name}}}}}`,
    { owner: REPO.owner, name: REPO.name, ref: `refs/heads/${REPO.branch}` });
  const r = d.repository;
  if (!r?.ref) throw new Blad('Ten klucz nie ma dostępu do repozytorium id3dfix-strona.');
  ({ ust, dzialy, strony, produkty } = rozbierz(r));
  glowa = r.ref.target.oid;
  nrStrony = Math.min(nrStrony, strony.length - 1);
  zdjeciaRepo = new Set((r.zdjecia?.entries || []).map(x => '/zdjecia/' + x.name));
  zapisane = pliki(); stan = ''; odNowa();
}

/* ---------- Cofanie i ponawianie ---------- */
let wstecz = [], naprzod = [], migawka = '', zegar;
const zrzut = () => JSON.stringify({ ust, dzialy, strony, produkty });
function odNowa() { clearTimeout(zegar); wstecz = []; naprzod = []; migawka = zrzut(); }
function zapamietaj() {
  clearTimeout(zegar);
  const t = zrzut(); if (t === migawka) return;
  wstecz.push(migawka); if (wstecz.length > 60) wstecz.shift();
  naprzod = []; migawka = t;
}
function skok(z, na) {
  zapamietaj(); if (!z.length) return;
  na.push(migawka); migawka = z.pop();
  ({ ust, dzialy, strony, produkty } = JSON.parse(migawka));
  nrStrony = Math.min(nrStrony, strony.length - 1);
  if (stan !== 'budowa') stan = '';
  rysuj(); pasek();
}

/* ---------- Wcześniejsze wersje ---------- */
async function historia() {
  P = null;
  okno.innerHTML = '<div class="gora"><h2 id="okno-tytul">Wcześniejsze wersje</h2><button class="btn" data-okno="zamknij">Zamknij</button></div><div class="tresc"><p>Wczytuję…</p></div>';
  okno.showModal();
  try {
    const d = await api('query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){target{...on Commit{history(first:40,path:"tresc"){nodes{oid committedDate messageHeadline}}}}}}}', { owner: REPO.owner, name: REPO.name, ref: `refs/heads/${REPO.branch}` });
    const l = d.repository.ref.target.history.nodes;
    $('.tresc', okno).innerHTML = `<p>Wybrana wersja wczyta się do edytora. Strona zmieni się dopiero, gdy klikniesz „Opublikuj na stronie”.</p><ul class="wiersze">${l.map((c, i) => `<li><div class="rzad" style="margin:0;justify-content:space-between"><span><strong>${e(new Date(c.committedDate).toLocaleString('pl', { dateStyle: 'long', timeStyle: 'short' }))}</strong><br>${e(c.messageHeadline)}</span>${i ? `<button class="btn maly" data-wersja="${e(c.oid)}">Wczytaj</button>` : '<span>Obecna wersja</span>'}</div></li>`).join('')}</ul>`;
  } catch (b) { $('.tresc', okno).innerHTML = `<p class="blad">${e(b.message)}</p>`; }
}
async function wczytajWersje(oid) {
  const kosz = $('.tresc', okno); kosz.inert = true;
  try {
    const d = await api(`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${TRESC(oid)}}}`, { owner: REPO.owner, name: REPO.name });
    const r = d.repository;
    if (!r.tresc?.entries.some(x => x.name === 'strony.json')) throw new Blad('Ta wersja jest starsza niż obecny układ strony i nie da się jej wczytać.');
    const w = rozbierz(r), brak = [...uzyte(new Map([['', JSON.stringify(w)]]))].filter(x => !zdjeciaRepo.has(x) && !nowe.has(x));
    // Zdjęcia usunięte od tamtej pory wracają z historii repozytorium.
    await Promise.all(brak.map(async x => {
      const o = await fetch(`https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/${oid}/static${encodeURI(x)}`);
      if (!o.ok) throw new Blad('Nie udało się pobrać zdjęć z tej wersji. Spróbuj ponownie za chwilę.');
      const blob = await o.blob(); nowe.set(x, { blob, url: URL.createObjectURL(blob) });
    }));
    ({ ust, dzialy, strony, produkty } = w); nrStrony = 0;
    okno.close(); rysuj(); zmiana();
  } catch (b) { kosz.inert = false; alert(b.message); }
}

function pliki() {
  const m = new Map([['tresc/ustawienia.json', tekst(ust)], ['tresc/dzialy.json', tekst({ dzialy })], ['tresc/strony.json', tekst({ strony })]]);
  for (const { slug: s, ...p } of produkty) m.set(`tresc/produkty/${s}.json`, tekst(p));
  return m;
}
function roznice() {
  const teraz = pliki();
  return { teraz, zmienione: [...teraz].filter(([k, v]) => zapisane.get(k) !== v), usuniete: [...zapisane.keys()].filter(k => !teraz.has(k)) };
}
const uzyte = m => new Set([...m.values()].join('\n').match(/\/zdjecia\/[^"\\]+/g) || []);
const b64 = blob => new Promise((ok, zle) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = zle; r.readAsDataURL(blob); });

async function opublikuj() {
  zapamietaj();
  const zla = produkty.find(p => p.cena && !cena(p.cena));
  if (zla) return alert(`Popraw cenę produktu „${zla.nazwa}”. Musi być liczbą, np. 45 albo 45,50.`);
  const { teraz, zmienione, usuniete } = roznice();
  stan = 'zapis'; zlyKlucz = false; pasek();
  widok.inert = true;
  try {
    const potrzebne = uzyte(teraz), dawne = uzyte(zapisane);
    const additions = await Promise.all(zmienione.map(async ([path, t]) => ({ path, contents: await b64(new Blob([t])) })));
    for (const [z, { blob }] of nowe) if (potrzebne.has(z) && !zdjeciaRepo.has(z)) additions.push({ path: 'static' + z, contents: await b64(blob) });
    const zbedne = [...dawne].filter(z => !potrzebne.has(z) && zdjeciaRepo.has(z));
    const d = await api('mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}', { i: {
      branch: { repositoryNameWithOwner: `${REPO.owner}/${REPO.name}`, branchName: REPO.branch }, expectedHeadOid: glowa,
      message: { headline: `Edycja strony (${zmienione.length + usuniete.length})` },
      fileChanges: { additions, deletions: [...usuniete, ...zbedne.map(z => 'static' + z)].map(path => ({ path })) } } });
    glowa = d.createCommitOnBranch.commit.oid; zapisane = teraz; odNowa();
    for (const z of potrzebne) if (nowe.has(z)) zdjeciaRepo.add(z);
    for (const z of zbedne) zdjeciaRepo.delete(z);
    stan = 'budowa'; czekaj(glowa);
  } catch (b) { stan = b instanceof Blad ? b.message : `Nie udało się opublikować: ${b.message}`;
    if (!token) { zlyKlucz = true; oknoKlucza(stan); } }
  finally { widok.inert = false; pasek(); }
}
async function czekaj(oid) {
  for (let i = 0; i < 60 && glowa === oid; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const w = await fetch(`../wersja.json?${Date.now()}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null);
    if (w?.commit === oid) { if (glowa === oid) { stan = 'gotowe'; pasek(); } return; }
  }
  if (glowa === oid) { stan = 'Zmiany są zapisane, ale strona jeszcze się nie odświeżyła. Zajrzyj na nią za kilka minut.'; pasek(); }
}

function pasek() {
  const { zmienione, usuniete } = roznice(), n = zmienione.length + usuniete.length;
  const inne = { zapis: 'Zapisuję zmiany…', budowa: 'Zapisane. Strona odświeża się, to potrwa około minuty…', gotowe: 'Gotowe. Zmiany są widoczne na stronie.' };
  dol.hidden = !n && !stan && !wstecz.length && !naprzod.length;
  const info = inne[stan] && (!n || stan === 'zapis') ? inne[stan] : stan && !inne[stan] ? stan : n ? `Niezapisane zmiany: ${n}` : 'Brak niezapisanych zmian';
  dol.innerHTML = `<span>${e(info)}</span><div class="rzad" style="margin:0">${stan !== 'zapis' && (wstecz.length || naprzod.length || n) ? `<button class="btn" data-akcja="cofnij" title="Ctrl+Z"${wstecz.length || zrzut() !== migawka ? '' : ' disabled'}>↶ Cofnij</button><button class="btn" data-akcja="ponow" title="Ctrl+Y"${naprzod.length ? '' : ' disabled'}>↷ Ponów</button>` : ''}${stan === 'gotowe' && !n ? '<a class="btn glowny" href="../" target="_blank">Zobacz stronę</a>' : ''}${zlyKlucz ? '<button class="btn" data-akcja="klucz">Zmień klucz</button>' : ''}${n && stan !== 'zapis' ? '<button class="btn" data-akcja="odrzuc">Odrzuć zmiany</button><button class="btn glowny" data-akcja="publikuj">Opublikuj na stronie</button>' : ''}</div>`;
}
const zmiana = () => { if (stan !== 'budowa' && stan !== 'zapis') stan = ''; clearTimeout(zegar); zegar = setTimeout(() => { if (P) return; zapamietaj(); pasek(); }, 500); pasek(); };

/* ---------- Zdjęcia ---------- */
const src = z => nowe.get(z)?.url || '..' + encodeURI(z);
const img = (z, extra = '') => z ? `<img src="${e(src(z))}" data-z="${e(z)}" alt="" loading="lazy" ${extra}>` : '<span class="brak">Brak zdjęcia</span>';
// Świeżo dodane zdjęcie może jeszcze nie być na opublikowanej stronie: weź je wtedy z repozytorium.
document.addEventListener('error', ev => {
  const i = ev.target;
  if (i.tagName === 'IMG' && i.dataset.z && !i.dataset.raz) { i.dataset.raz = 1; i.src = `https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/${REPO.branch}/static${encodeURI(i.dataset.z)}`; }
}, true);
async function przygotuj(f, nazwa, przezroczyste = false) {
  let b;
  try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { throw new Blad(`Nie można otworzyć pliku „${f.name}”. Użyj zdjęcia JPG, PNG lub WebP.`); }
  const s = Math.min(1, 1200 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
  const x = c.getContext('2d'); if (!przezroczyste) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); } x.drawImage(b, 0, 0, c.width, c.height);
  let blob = await new Promise(r => c.toBlob(r, 'image/webp', .8));
  if (blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, przezroczyste ? 'image/png' : 'image/jpeg', .82));
  const z = `/zdjecia/${slug(nazwa)}-${crypto.randomUUID().slice(0, 8)}.${{ 'image/webp': 'webp', 'image/png': 'png' }[blob.type] || 'jpg'}`;
  nowe.set(z, { blob, url: URL.createObjectURL(blob) });
  return z;
}
function wybierz(wiele) {
  return new Promise(ok => { plik.multiple = wiele; plik.value = ''; plik.onchange = () => ok([...plik.files]); plik.oncancel = () => ok([]); plik.click(); });
}
async function podmien(nazwa, ustaw) {
  const [f] = await wybierz(false);
  if (!f) return;
  try { ustaw(await przygotuj(f, nazwa, nazwa === 'logo')); rysuj(); zmiana(); } catch (b) { alert(b.message); }
}

/* ---------- Widoki ---------- */
const kolejno = (a, b) => (a.kolejnosc ?? 0) - (b.kolejnosc ?? 0) || a.nazwa.localeCompare(b.nazwa, 'pl');
// Pola dłuższe (wiele) mają formatowanie: pogrubienie, kursywę, linki i listy.
const linkEd = a => e(a);
const pole = (sciezka, pusty, tag = 'p', wiele = false) => wiele
  ? `<div class="bogate" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${e(pusty)}" data-pole="${sciezka}" data-pusty="${e(pusty)}" data-wiele>${formatuj(wez(sciezka), linkEd)}</div>`
  : `<${tag} contenteditable="plaintext-only" role="textbox" aria-label="${e(pusty)}" data-pole="${sciezka}" data-pusty="${e(pusty)}">${e(wez(sciezka))}</${tag}>`;
// Z tego, co widać w polu, z powrotem na prosty zapis (patrz formatuj w wspolne.mjs).
function odczytaj(el) {
  const obejmij = (t, a, b = a) => t.split('\n').map(l => l.trim() ? l.replace(/^(\s*)(.*?)(\s*)$/, (_, x, y, k) => x + a + y + b + k) : l).join('\n');
  const w = (n, lista) => {
    if (n.nodeType === 3) return n.data.replace(/\u00a0/g, ' ');
    if (n.nodeType !== 1) return '';
    const t = [...n.childNodes].map(x => w(x)).join(''), k = n.tagName;
    if (k === 'BR') return '\n';
    if (k === 'B' || k === 'STRONG') return obejmij(t, '**');
    if (k === 'I' || k === 'EM') return obejmij(t, '*');
    if (k === 'A' && n.getAttribute('href')) return obejmij(t, '[', `](${n.getAttribute('href')})`);
    if (k === 'LI') return `\n- ${t.replace(/\n+/g, ' ').trim()}\n`;
    return /^(P|DIV|UL|OL|H\d|BLOCKQUOTE)$/.test(k) ? `\n${t}\n` : t;
  };
  return [...el.childNodes].map(x => w(x)).join('').split('\n').map(l => l.trim()).filter(l => l && l !== '-').join('\n');
}
const format = document.createElement('div');
format.id = 'format'; format.hidden = true; format.setAttribute('role', 'toolbar'); format.setAttribute('aria-label', 'Formatowanie tekstu');
format.innerHTML = '<button type="button" data-f="bold" title="Pogrubienie (Ctrl+B)" aria-label="Pogrubienie"><b>B</b></button><button type="button" data-f="italic" title="Kursywa (Ctrl+I)" aria-label="Kursywa"><i>I</i></button><button type="button" data-f="insertUnorderedList">Lista</button><button type="button" data-f="link">Link</button><button type="button" data-f="removeFormat">Wyczyść</button>';
document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false);
let bogate = null;
function ustawFormat() {
  if (!bogate) return;
  const r = bogate.getBoundingClientRect(), h = format.offsetHeight || 48;
  format.style.left = Math.max(8, Math.min(r.left, innerWidth - format.offsetWidth - 8)) + 'px';
  format.style.top = (r.top > h + 14 ? r.top - h - 10 : Math.min(r.bottom + 10, innerHeight - h - 8)) + 'px';
}
document.addEventListener('focusin', ev => {
  const t = ev.target.closest?.('.bogate'); if (format.contains(ev.target)) return;
  bogate = t || null; format.hidden = !t;
  if (t) { (okno.open ? okno : document.body).append(format); ustawFormat(); }
});
addEventListener('scroll', ustawFormat, { capture: true, passive: true }); addEventListener('resize', ustawFormat);
format.addEventListener('mousedown', ev => ev.preventDefault());
format.addEventListener('click', ev => {
  ev.stopPropagation();
  const f = ev.target.closest('button')?.dataset.f; if (!f || !bogate) return;
  if (f !== 'link') { document.execCommand(f); if (f === 'removeFormat') document.execCommand('unlink'); }
  else {
    const sel = getSelection(); if (!sel.rangeCount) return;
    const zakres = sel.getRangeAt(0).cloneRange(), obecny = sel.anchorNode?.parentElement?.closest('a')?.getAttribute('href') || '';
    if (sel.isCollapsed && !obecny) return alert('Najpierw zaznacz tekst, który ma być linkiem.');
    const v = prompt('Adres linku (puste pole usuwa link):', obecny); if (v === null) return;
    const a = /^(\/|mailto:)/.test(v.trim()) ? v.trim() : /^[^\s/@]+@[^\s/@]+$/.test(v.trim()) ? 'mailto:' + v.trim() : adres(v);
    if (a === null) return alert('To nie wygląda na poprawny adres.');
    bogate.focus(); sel.removeAllRanges(); sel.addRange(zakres);
    if (sel.isCollapsed) { const el = sel.anchorNode.parentElement.closest('a'); if (a) el.setAttribute('href', a); else el.replaceWith(...el.childNodes); }
    else document.execCommand(a ? 'createLink' : 'unlink', false, a.replace(/\)/g, '%29').replace(/\s/g, '%20'));
  }
  bogate.dispatchEvent(new Event('input', { bubbles: true }));
});
document.addEventListener('paste', ev => { if (ev.target.closest?.('.bogate')) { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); } });
document.addEventListener('click', ev => { if (ev.target.closest?.('.bogate a')) ev.preventDefault(); });
const korzen = () => ({ ust, dzialy, strony });
const wez = s => s.split('.').reduce((o, k) => o?.[k], korzen()) ?? '';
function wstaw(s, v) { const k = s.split('.'), o = k.slice(0, -1).reduce((x, y) => x[y], korzen()); o[k.at(-1)] = v; }
const wejscie = (s, label, opis = '') => `<label class="pole"><span>${label}</span><input data-wejscie="${s}" value="${e(wez(s))}">${opis ? `<small>${opis}</small>` : ''}</label>`;

function rysuj() {
  $('#zakladki').hidden = false;
  $('#zakladki').innerHTML = [['produkty', 'Produkty'], ['dzialy', 'Działy'], ['strony', 'Strony'], ['menu', 'Menu i wiadomości'], ['ustawienia', 'Ustawienia']].map(([k, n]) => `<button data-zakladka="${k}"${k === zakladka ? ' aria-current="page"' : ''}>${n}</button>`).join('');
  barwy();
  ({ produkty: wProdukty, dzialy: wDzialy, strony: wStrony, menu: wMenu, ustawienia: wUstawienia })[zakladka]();
}

function wProdukty() {
  widok.innerHTML = `<section class="blok"><h1>Produkty</h1><div class="chipy" role="group" aria-label="Widok"><button data-widok="" aria-pressed="${!tabela}">Kafelki</button><button data-widok="1" aria-pressed="${tabela}">Tabela</button></div><p class="wsk">${tabela ? 'Wpisuj prosto w tabeli. Enter przechodzi do następnego produktu. Kliknij nazwę, żeby zmienić opis, zdjęcia i linki.' : 'Kliknij produkt, żeby go zmienić. Nowy dodasz pierwszym kafelkiem.'}</p>
<div class="filtry"><label for="szukaj">Szukaj</label><input id="szukaj" type="search" value="${e(szukane)}" autocomplete="off">
<div class="chipy" role="group" aria-label="Dział">${[{ id: '', nazwa: 'Wszystkie' }, ...dzialy].map(d => `<button data-filtr="${e(d.id)}" aria-pressed="${d.id === filtr}">${e(d.nazwa)}</button>`).join('')}</div>
<label class="link"><span>Czego brakuje</span><select id="braki"></select></label></div>
${tabela ? '<div id="hurt" class="rzad"></div>' : ''}<div id="lista"></div><button class="btn mocny" id="wiecej" data-akcja="wiecej">Pokaż więcej</button></section>`;
  lista();
}
const BRAKI = { opis: ['Bez opisu', p => !p.opis], cena: ['Bez ceny', p => !p.cena], ...Object.fromEntries(Object.entries(CECHY).map(([k, n]) => [k, [`Brak: ${n.toLowerCase()}`, p => !p[k]]])), olx: ['Bez linku do OLX', p => !p.olx], allegro: ['Bez linku do Allegro', p => !p.allegro], zdjecia: ['Bez zdjęć', p => !p.zdjecia.length] };
const POLA_TABELI = { cena: 'Cena, zł', ...CECHY };
// Puste pola nie trafiają do pliku.
const ustawPole = (p, k, v) => { if (v) p[k] = v; else delete p[k]; };
const pasujace = () => {
  const slowa = norm(szukane).split(/\s+/).filter(Boolean).map(w => w.slice(0, Math.max(4, w.length - 2)));
  return [...produkty].sort(kolejno).filter(p => (!filtr || p.dzial === filtr) && (!braki || BRAKI[braki][1](p)) && slowa.every(s => norm(`${p.nazwa} ${p.grupa} ${dzialy.find(d => d.id === p.dzial)?.nazwa || ''}`).includes(s)));
};
function wierszTabeli(p) {
  const n = e(p.nazwa), s = e(p.slug);
  return `<tr data-wiersz="${s}"><th scope="row"><button class="nazwa" data-produkt="${s}">${img(p.zdjecia[0], 'width="64" height="48"')}<span>${n}<small>${[p.opis ? '' : 'Bez opisu', p.ukryty ? 'Ukryty' : ''].filter(Boolean).join(', ')}</small></span></button></th>
${Object.entries(POLA_TABELI).map(([k, l]) => `<td data-l="${l}"><input data-kom="${k}" value="${e(p[k])}" aria-label="${l}: ${n}"${k === 'cena' ? ` inputmode="decimal"${p.cena && !cena(p.cena) ? ' aria-invalid="true"' : ''}` : ''}></td>`).join('')}
<td data-l="Dostępność"><select data-kom="dostepnosc" aria-label="Dostępność: ${n}">${Object.entries(DOSTEPNOSC).map(([k, t]) => `<option value="${k}"${k === (p.dostepnosc || '') ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
<td data-l="Polecany"><input type="checkbox" data-kom="polecany" aria-label="Polecany: ${n}"${p.polecany ? ' checked' : ''}></td></tr>`;
}
function lista() {
  const l = pasujace(), wybor = $('#hurt select')?.value || 'material', wpis = $('#hurt input')?.value || '';
  $('#braki').innerHTML = `<option value="">Pokaż wszystkie</option>${Object.entries(BRAKI).map(([k, [n, f]]) => `<option value="${k}"${k === braki ? ' selected' : ''}>${n} (${produkty.filter(f).length})</option>`).join('')}`;
  $('#wiecej').hidden = l.length <= limit;
  if (!tabela) return kafelki(l);
  $('#hurt').innerHTML = `<label class="link"><span>Uzupełnij puste pola</span><select>${Object.entries(CECHY).map(([k, n]) => `<option value="${k}"${k === wybor ? ' selected' : ''}>${n}</option>`).join('')}</select><input value="${e(wpis)}" placeholder="np. PLA" aria-label="Wartość do wpisania"></label><button class="btn maly" data-akcja="hurt">Wpisz w widocznych na liście</button>`;
  $('#lista').innerHTML = `<p>Produkty na liście: ${l.length}</p>${l.length ? `<table class="tabela"><thead><tr><th scope="col">Produkt</th>${Object.values(POLA_TABELI).map(n => `<th scope="col">${n}</th>`).join('')}<th scope="col">Dostępność</th><th scope="col">Polecany</th></tr></thead><tbody>${l.slice(0, limit).map(wierszTabeli).join('')}</tbody></table>` : ''}`;
}
function hurt() {
  const k = $('#hurt select').value, v = $('#hurt input').value.trim(), cel = pasujace().filter(p => !p[k]);
  if (!v) return alert('Najpierw wpisz wartość.');
  if (!cel.length) return alert('Wszystkie produkty na liście mają już to pole.');
  if (!confirm(`Wpisać „${CECHY[k]}: ${v}” w ${cel.length} produktach z listy, które mają to pole puste?`)) return;
  for (const p of cel) p[k] = v;
  lista(); zmiana();
}
function kafelki(l) {
  const nd = id => dzialy.find(d => d.id === id)?.nazwa || 'Bez działu';
  $('#lista').innerHTML = `<ul class="siatka"><li><button class="dodaj" data-akcja="nowy"><b aria-hidden="true">+</b>Dodaj produkt</button></li>` + l.slice(0, limit).map(p => {
    const brak = [!p.zdjecia.length && 'zdjęcia', !p.olx && !p.allegro && 'linku do oferty'].filter(Boolean);
    const zm = zapisane.get(`tresc/produkty/${p.slug}.json`) !== tekst((({ slug: _, ...r }) => r)(p));
    return `<li class="karta"><button class="foto" data-produkt="${e(p.slug)}">${zm ? '<b class="znak">Zmieniony</b>' : ''}${img(p.zdjecia[0], 'width="400" height="300"')}<h3>${e(p.nazwa)}</h3><p>${e(nd(p.dzial))}${p.ukryty ? '<br><strong>Ukryty na stronie</strong>' : ''}${cena(p.cena) ? `<br>${cena(p.cena)}` : ''}${brak.length ? `<br>Brakuje ${brak.join(' i ')}` : ''}</p></button></li>`;
  }).join('') + '</ul>';
}

/* Wybór celu linku: podstrona, dział, e-mail albo dowolny adres. */
const cele = () => [['', 'Bez linku'], ...strony.map(s => [s.id ? `/${s.id}/` : '/', `Strona: ${s.nazwa}`]), ['/katalog/', 'Katalog produktów'], ...dzialy.map(d => [`/${d.id}/`, `Dział: ${d.nazwa}`]), ['email', `E-mail: ${ust.email}`]];
function link(sciezka, label = 'Dokąd prowadzi') {
  const v = wez(sciezka), c = cele(), inny = !!v && !c.some(([k]) => k === v);
  return `<label class="link"><span>${label}</span><select data-link="${sciezka}">${c.map(([k, n]) => `<option value="${e(k)}"${k === v ? ' selected' : ''}>${e(n)}</option>`).join('')}<option value="*"${inny ? ' selected' : ''}>Inny adres…</option></select><input data-adres="${sciezka}" value="${inny ? e(v) : ''}" placeholder="Wklej adres" aria-label="Adres linku" inputmode="url"${inny ? '' : ' hidden'}></label>`;
}
const usun = s => `<button class="btn maly zle" data-usun="${s}">Usuń</button>`;
const foto = (s, brak = 'Dodaj zdjęcie') => wez(s)
  ? `<div class="zfotem"><button class="foto" data-foto="${s}">${img(wez(s))}<span>Zmień zdjęcie</span></button><button class="btn maly zle bezfoto" data-bezfoto="${s}">Usuń zdjęcie</button></div>`
  : `<button class="dodaj" data-foto="${s}"><b aria-hidden="true">+</b>${brak}</button>`;
const guziki = s => `<div class="guziki">${(wez(s) || []).map((b, i, l) => `<div class="guzik">${pole(`${s}.${i}.tekst`, 'Tekst przycisku', 'strong')}${link(`${s}.${i}.link`)}<div class="rzad">${przesun(s, i, l.length, b.tekst)}${usun(`${s}.${i}`)}</div></div>`).join('')}<button class="btn maly" data-dodaj="${s}|przycisk">+ Dodaj przycisk</button></div>`;
const ptaszek = (s, t) => `<label class="ptaszek"><input type="checkbox" data-ptaszek="${s}"${wez(s) ? ' checked' : ''}> ${t}</label>`;

const kafleDzialow = () => `<ul class="kafle">${dzialy.map((d, i) => `<li>${foto(`dzialy.${i}.zdjecie`)}${pole(`dzialy.${i}.nazwa`, 'Nazwa działu', 'h3')}${pole(`dzialy.${i}.opis`, 'Krótki opis')}<div class="rzad">${przesun('dzialy', i, dzialy.length, d.nazwa)}${usun(`dzialy.${i}`)}</div></li>`).join('')}<li><button class="dodaj" data-akcja="nowy-dzial"><b aria-hidden="true">+</b>Dodaj dział</button></li></ul>`;
function wDzialy() { widok.innerHTML = `<section class="blok"><h1>Działy</h1><p class="wsk" style="margin:0 0 28px">Kliknij tekst w przerywanej ramce i pisz. Kolejność zmienisz strzałkami.</p>${kafleDzialow()}</section>`; }

const TYPY = {
  baner: ['Duży baner', 'Kolorowe tło, wielki nagłówek i zdjęcie', () => ({ typ: 'baner', tytul: 'Nowy nagłówek', tekst: '', zdjecie: '', przyciski: [] })],
  tekst: ['Tekst ze zdjęciem', 'Tytuł, treść, przyciski, zdjęcie obok', () => ({ typ: 'tekst', tytul: 'Nowy tytuł', tekst: '', zdjecie: '', kolor: false, przyciski: [] })],
  karty: ['Karty', 'Kilka zdjęć z podpisami, np. projekty lub realizacje', () => ({ typ: 'karty', tytul: 'Nowy tytuł', karty: [{ nazwa: 'Nowa karta', opis: '', zdjecie: '', link: '' }] })],
  produkty: ['Wybrane produkty', 'Polecane, z działu albo z całego katalogu', () => ({ typ: 'produkty', tytul: 'Polecane', dzial: POLECANE, ile: 4 })],
  galeria: ['Galeria zdjęć', 'Siatka zdjęć, które powiększają się po kliknięciu', () => ({ typ: 'galeria', tytul: 'Galeria', zdjecia: [] })],
  film: ['Film z YouTube', 'Wklejasz adres filmu, a on gra na stronie', () => ({ typ: 'film', tytul: 'Film', tekst: '', adres: '' })],
  pytania: ['Pytania i odpowiedzi', 'Rozwijana lista, np. o wysyłkę i zamówienia', () => ({ typ: 'pytania', tytul: 'Pytania i odpowiedzi', pytania: [{ pytanie: 'Nowe pytanie', odpowiedz: '' }] })],
  opinie: ['Opinie klientów', 'Cytaty, które wpisujesz na podstawie prawdziwych opinii', () => ({ typ: 'opinie', tytul: 'Opinie klientów', opinie: [{ tresc: '', autor: '' }] })],
  dzialy: ['Lista działów', 'Kafelki wszystkich działów', () => ({ typ: 'dzialy', tytul: 'Działy' })],
  kontakt: ['Ramka kontaktowa', 'Zachęta do napisania maila', () => ({ typ: 'kontakt' })],
};
const ramka = () => `<section class="zamow"><div>${pole('ust.zamow_tytul', 'Tytuł', 'h2')}${pole('ust.zamow_tekst', 'Tekst', 'p', true)}</div><span class="btn mocny">Napisz: ${e(ust.email)}</span></section>`;
const SEKCJE = {
  baner: s => `<section class="hero"><div>${pole(s + '.tytul', 'Duży nagłówek', 'h1')}${pole(s + '.tekst', 'Tekst pod nagłówkiem', 'p', true)}${guziki(s + '.przyciski')}</div>${foto(s + '.zdjecie')}</section>`,
  tekst: (s, b) => `<section class="blok${b.kolor ? ' kolor' : ''}"><div class="tekst zfoto"><div>${pole(s + '.tytul', 'Tytuł', 'h2')}${pole(s + '.tekst', 'Treść', 'p', true)}${guziki(s + '.przyciski')}${ptaszek(s + '.kolor', 'Kolorowe tło')}</div>${foto(s + '.zdjecie')}</div></section>`,
  karty: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł (może być pusty)', 'h2')}<ul class="projekty" style="margin-top:24px">${b.karty.map((k, i) => `<li>${foto(`${s}.karty.${i}.zdjecie`)}${pole(`${s}.karty.${i}.nazwa`, 'Nazwa', 'h3')}${pole(`${s}.karty.${i}.opis`, 'Opis', 'p', true)}${link(`${s}.karty.${i}.link`)}<div class="rzad">${przesun(`${s}.karty`, i, b.karty.length, k.nazwa)}${usun(`${s}.karty.${i}`)}</div></li>`).join('')}<li><button class="dodaj" data-dodaj="${s}.karty|karta"><b aria-hidden="true">+</b>Dodaj kartę</button></li></ul></section>`,
  produkty: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<div class="rzad" style="margin:16px 0"><label class="link"><span>Skąd</span><select data-wybor="${s}.dzial"><option value="">Cały katalog</option><option value="${POLECANE}"${b.dzial === POLECANE ? ' selected' : ''}>Produkty zaznaczone jako polecane</option>${dzialy.map(d => `<option value="${e(d.id)}"${d.id === b.dzial ? ' selected' : ''}>${e(d.nazwa)}</option>`).join('')}</select></label><label class="link"><span>Ile</span><select data-wybor="${s}.ile" data-liczba>${[4, 8, 12, 16].map(n => `<option${n === +b.ile ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div><ul class="siatka">${doSekcji(b, [...produkty].sort(kolejno).filter(p => !p.ukryty)).map(p => `<li class="karta">${img(p.zdjecia[0])}<h3>${e(p.nazwa)}</h3></li>`).join('')}</ul></section>`,
  dzialy: s => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<div style="margin-top:24px">${kafleDzialow()}</div></section>`,
  galeria: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł (może być pusty)', 'h2')}<ul class="fotki" style="margin-top:24px">${b.zdjecia.map((x, i) => `<li>${foto(`${s}.zdjecia.${i}.zdjecie`)}${pole(`${s}.zdjecia.${i}.podpis`, 'Podpis (opcjonalnie)')}<div class="rzad">${przesun(`${s}.zdjecia`, i, b.zdjecia.length, 'zdjęcie')}${usun(`${s}.zdjecia.${i}`)}</div></li>`).join('')}<li><button class="dodaj" data-wielefoto="${s}.zdjecia"><b aria-hidden="true">+</b>Dodaj zdjęcia</button></li></ul></section>`,
  film: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł (może być pusty)', 'h2')}${pole(s + '.tekst', 'Opis (opcjonalnie)', 'p', true)}<div style="max-width:640px">${wejscie(s + '.adres', 'Adres filmu na YouTube')}<p class="${film(b.adres) ? '' : 'blad'}" data-film>${film(b.adres) ? 'Film rozpoznany.' : 'Wklej adres filmu. Bez niego sekcja nie pojawi się na stronie.'}</p></div></section>`,
  pytania: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<ul class="wiersze">${b.pytania.map((x, i) => `<li>${pole(`${s}.pytania.${i}.pytanie`, 'Pytanie', 'h3')}${pole(`${s}.pytania.${i}.odpowiedz`, 'Odpowiedź', 'p', true)}<div class="rzad">${przesun(`${s}.pytania`, i, b.pytania.length, x.pytanie, ['↑', '↓'])}${usun(`${s}.pytania.${i}`)}</div></li>`).join('')}</ul><button class="btn maly" data-dodaj="${s}.pytania|pytanie">+ Dodaj pytanie</button></section>`,
  opinie: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<ul class="opinie" style="margin:24px 0">${b.opinie.map((x, i) => `<li>${pole(`${s}.opinie.${i}.tresc`, 'Treść opinii', 'p', true)}${pole(`${s}.opinie.${i}.autor`, 'Kto napisał')}<div class="rzad">${przesun(`${s}.opinie`, i, b.opinie.length, 'opinia')}${usun(`${s}.opinie.${i}`)}</div></li>`).join('')}</ul><button class="btn maly" data-dodaj="${s}.opinie|opinia">+ Dodaj opinię</button></section>`,
  kontakt: () => ramka(),
};
function wStrony() {
  const st = strony[nrStrony], s = `strony.${nrStrony}`;
  widok.innerHTML = `<div class="blok" style="padding-block:22px"><div class="chipy" role="group" aria-label="Podstrona" style="margin:0">${strony.map((x, i) => `<button data-strona="${i}" aria-pressed="${i === nrStrony}">${e(x.nazwa)}</button>`).join('')}<button data-akcja="nowa-strona">+ Dodaj stronę</button></div>
<p class="wsk">Kliknij tekst w przerywanej ramce i pisz. Każdą sekcję możesz przesunąć lub usunąć jej paskiem, a nową dodasz przyciskiem „Dodaj sekcję”.</p>
${st.id ? `<div class="rzad"><button class="btn maly" data-akcja="nazwa-strony">Zmień nazwę strony</button><button class="btn maly zle" data-akcja="usun-strone">Usuń stronę „${e(st.nazwa)}”</button></div>` : ''}</div>
${wstawka(0)}${st.bloki.map((b, i) => `<div class="sekcja"><div class="sterowanie"><strong>${TYPY[b.typ]?.[0] || 'Sekcja'}</strong><div class="rzad" style="margin:0">${przesun(s + '.bloki', i, st.bloki.length, 'sekcja ' + (TYPY[b.typ]?.[0] || ''), ['↑', '↓'])}<button class="btn maly" data-duplikuj="${s}.bloki.${i}">Powiel</button>${usun(`${s}.bloki.${i}`)}</div></div>${SEKCJE[b.typ]?.(`${s}.bloki.${i}`, b) || ''}</div>${wstawka(i + 1)}`).join('')}`;
}
const wstawka = i => `<div class="wstawka"><button class="btn maly" data-sekcja="${i}">+ Dodaj sekcję</button></div>`;
function wyborSekcji(i) {
  P = null;
  okno.innerHTML = `<div class="gora"><h2 id="okno-tytul">Jaką sekcję dodać?</h2><button class="btn" data-okno="zamknij">Anuluj</button></div><div class="tresc typy">${Object.entries(TYPY).map(([k, [n, o]]) => `<button data-typ="${k}" data-miejsce="${i}"><strong>${n}</strong><span>${o}</span></button>`).join('')}</div>`;
  okno.showModal();
}

function wMenu() {
  widok.innerHTML = `<section class="blok"><h1>Menu i wiadomości</h1><p class="wsk" style="margin:0 0 36px">To, co tu ustawisz, widać u góry i na dole każdej strony.</p>
<h2>Wiadomości na pasku</h2><p>Kolorowy pasek na samej górze. Może być ich kilka albo żadna. Daty są opcjonalne: wiadomość sama pojawi się i zniknie.</p><ul class="wiersze">${ust.wiadomosci.map((w, i, l) => `<li><div class="pasek">${pole(`ust.wiadomosci.${i}.tekst`, 'Treść wiadomości', 'span')}${w.link ? pole(`ust.wiadomosci.${i}.przycisk`, 'Tekst linku', 'strong') : ''}</div><div class="rzad">${link(`ust.wiadomosci.${i}.link`)}${ptaszek(`ust.wiadomosci.${i}.widoczna`, 'Widoczna')}<label class="link"><span>Od</span><input type="date" data-wejscie="ust.wiadomosci.${i}.od" value="${e(w.od)}"></label><label class="link"><span>do</span><input type="date" data-wejscie="ust.wiadomosci.${i}.do" value="${e(w.do)}"></label>${przesun('ust.wiadomosci', i, l.length, w.tekst, ['↑', '↓'])}${usun(`ust.wiadomosci.${i}`)}</div></li>`).join('')}</ul><button class="btn" data-dodaj="ust.wiadomosci|wiadomosc">+ Dodaj wiadomość</button>
<h2 style="margin-top:56px">Zakładki menu</h2><p>Usunięcie zakładki nie kasuje strony, do której prowadzi. Strony usuwa się w części „Strony”.</p>${wiersze('ust.menu', 'Nazwa zakładki')}<button class="btn" data-dodaj="ust.menu|zakladka">+ Dodaj zakładkę</button>
<h2 style="margin-top:56px">Linki w stopce</h2><p>Na przykład profile w mediach społecznościowych.</p>${wiersze('ust.stopka_linki', 'Nazwa linku')}<button class="btn" data-dodaj="ust.stopka_linki|zakladka">+ Dodaj link</button></section>`;
}
const wiersze = (s, n) => `<ul class="wiersze">${wez(s).map((m, i, l) => `<li><div class="rzad" style="margin:0">${pole(`${s}.${i}.tekst`, n, 'strong')}${link(`${s}.${i}.link`)}${przesun(s, i, l.length, m.tekst, ['↑', '↓'])}${usun(`${s}.${i}`)}</div></li>`).join('')}</ul>`;

function wUstawienia() {
  const k = (s, n) => `<label class="pole"><span>${n}</span><input type="color" data-wejscie="${s}" value="${e(wez(s))}"></label>`;
  widok.innerHTML = `<section class="blok"><h1>Ustawienia</h1><div class="ustawienia">
<div><h2>Wygląd</h2><div class="pole"><span>Logo</span><div class="logopole"><img src="${ust.logo ? e(src(ust.logo)) : '../logo.webp'}" data-z="${e(ust.logo)}" alt="Obecne logo"></div><small>Najlepiej plik PNG z przezroczystym tłem, bo logo stoi na ciemnym pasku.</small><div class="rzad" style="margin:0"><button class="btn maly" data-foto="ust.logo">Zmień logo</button>${ust.logo ? '<button class="btn maly" data-bezfoto="ust.logo">Przywróć pierwotne</button>' : ''}</div></div>
<label class="pole"><span>Krój pisma</span><select data-wybor="ust.czcionka">${Object.entries(CZCIONKI).map(([k, [n]]) => `<option value="${k}"${k === (ust.czcionka || 'barlow') ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<label class="pole"><span>Tryb na start</span><select data-wybor="ust.tryb">${[['auto', 'Taki jak w urządzeniu gościa'], ['light', 'Jasny'], ['dark', 'Ciemny']].map(([k, n]) => `<option value="${k}"${k === (ust.tryb || 'auto') ? ' selected' : ''}>${n}</option>`).join('')}</select><small>Gość może go zmienić ikoną księżyca lub słońca w menu.</small></label>
<label class="ptaszek"><input type="checkbox" data-ptaszek="ust.przelacznik"${ust.przelacznik === false ? '' : ' checked'}> Pokaż ikonę zmiany trybu</label>
${k('ust.kolor_glowny', 'Kolor główny')}${k('ust.kolor_tla', 'Kolor paska i ramek')}<div class="rzad"><button class="btn maly" data-akcja="kolory">Przywróć pierwotne kolory</button></div></div>
<div><h2>Kontakt i Google</h2>${wejscie('ust.email', 'E-mail')}${wejscie('ust.nazwa', 'Nazwa strony', 'Widoczna w stopce, na karcie przeglądarki i w Google.')}${wejscie('ust.opis', 'Opis w wynikach Google')}${wejscie('ust.stopka_tekst', 'Dodatkowy tekst w stopce', 'Np. miejscowość albo godziny kontaktu.')}</div>
<div><h2>Teksty w katalogu</h2>${wejscie('ust.katalog_tytul', 'Tytuł katalogu')}${wejscie('ust.oferta_tekst', 'Tekst na stronie produktu')}${wejscie('ust.oferta_przycisk', 'Przycisk maila na stronie produktu', 'Puste pole ukrywa przycisk.')}<h2 style="margin-top:44px">Wcześniejsze wersje</h2><p>Każda publikacja zostaje w historii. Możesz wrócić do dowolnej z nich.</p><div class="rzad"><button class="btn maly" data-akcja="historia">Pokaż wersje</button></div><h2 style="margin-top:44px">Dostęp</h2><div class="rzad"><button class="btn maly" data-akcja="klucz">Zmień klucz lub wyloguj</button></div></div></div>
<h2 style="margin:56px 0 0">Ramka kontaktowa</h2><p>Stoi pod katalogiem i działami. Wyczyść oba teksty, żeby ją ukryć.</p></section>${ramka()}`;
}
function barwy() { for (const [k, v] of Object.entries(zmienneBarw(ust))) document.documentElement.style.setProperty(k, v); }
// Po usunięciu strony lub działu nie zostawiaj linków donikąd.
function odlacz(cel) {
  for (const k of ['menu', 'stopka_linki']) ust[k] = ust[k].filter(m => m.link !== cel);
  for (const w of ust.wiadomosci) if (w.link === cel) { w.link = ''; w.widoczna = false; }
  for (const st of strony) for (const b of st.bloki) { if (b.przyciski) b.przyciski = b.przyciski.filter(p => p.link !== cel); for (const k of b.karty || []) if (k.link === cel) k.link = ''; if (b.typ === 'produkty' && `/${b.dzial}/` === cel) b.dzial = ''; }
}
const wolnyAdres = nazwa => { const s = slug(nazwa), zajete = ['katalog', 'produkt', 'admin', 'zdjecia', 'fonts', ...dzialy.map(x => x.id), ...strony.map(x => x.id)]; let id = s; for (let i = 2; zajete.includes(id); i++) id = `${s}-${i}`; return id; };
const przesun = (lista, i, n, nazwa, [a, b] = ['←', '→']) => `<button class="btn maly" data-przesun="${lista}.${i}.-1" aria-label="Przesuń wcześniej: ${e(nazwa)}"${i ? '' : ' disabled'}>${a}</button><button class="btn maly" data-przesun="${lista}.${i}.1" aria-label="Przesuń dalej: ${e(nazwa)}"${i < n - 1 ? '' : ' disabled'}>${b}</button>`;

/* ---------- Okno produktu ---------- */
let P, przed;
function otworz(s) {
  P = produkty.find(p => p.slug === s); if (!P) return;
  przed = P.nowy ? null : JSON.stringify(P);
  rysujOkno(); if (!okno.open) okno.showModal();
}
function rysujOkno() {
  const grupy = [...new Set(produkty.filter(p => p.dzial === P.dzial && p.grupa).map(p => p.grupa))];
  okno.innerHTML = `<div class="gora"><h2 id="okno-tytul">${P.nazwa ? e(P.nazwa) : 'Nowy produkt'}</h2><button class="btn mocny" data-okno="gotowe">Gotowe</button></div>
<div class="tresc"><p class="blad" role="alert"></p>
<label class="pole" style="margin-top:0"><span>Nazwa</span><input data-p="nazwa" value="${e(P.nazwa)}" placeholder="np. Kamienna wieża"></label>
<div class="pole"><span>Zdjęcia</span><small>Pierwsze zdjęcie widać w katalogu. Kolejność zmienisz strzałkami albo przeciągając.</small>
<ul class="zdjecia">${P.zdjecia.map((z, i) => `<li draggable="true" data-i="${i}">${i ? '' : '<b class="znak">Główne</b>'}${img(z)}<div class="rzad"><button class="btn maly" data-zdj="${i}.-1" aria-label="Zdjęcie ${i + 1}: wcześniej"${i ? '' : ' disabled'}>←</button><button class="btn maly" data-zdj="${i}.1" aria-label="Zdjęcie ${i + 1}: dalej"${i < P.zdjecia.length - 1 ? '' : ' disabled'}>→</button><button class="btn maly zle" data-zdj="${i}.usun" aria-label="Zdjęcie ${i + 1}: usuń">Usuń</button></div></li>`).join('')}
<li><button class="dodaj" data-okno="zdjecia"><b aria-hidden="true">+</b>Dodaj zdjęcia</button></li></ul></div>
<label class="pole"><span>Link do OLX</span><input data-p="olx" inputmode="url" value="${e(P.olx)}" placeholder="Wklej adres oferty"></label>
<label class="pole"><span>Link do Allegro Lokalnie</span><input data-p="allegro" inputmode="url" value="${e(P.allegro)}" placeholder="Wklej adres oferty"></label>
<div class="dwa"><label class="pole"><span>Cena w zł (opcjonalnie)</span><input data-p="cena" inputmode="decimal" value="${e(P.cena)}" placeholder="np. 45 albo 45,50"></label>
<label class="pole"><span>Dostępność</span><select data-p="dostepnosc">${Object.entries(DOSTEPNOSC).map(([k, n]) => `<option value="${k}"${k === (P.dostepnosc || '') ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
<div class="dwa">${Object.entries(CECHY).map(([k, n]) => `<label class="pole"><span>${n}</span><input data-p="${k}" value="${e(P[k])}" placeholder="${{ wymiary: 'np. 12 × 8 × 10 cm', skala: 'np. 28 mm', material: 'np. PLA' }[k]}"></label>`).join('')}</div>
<div class="pole"><span>Etykieta na zdjęciu (opcjonalnie)</span><input data-p="etykieta" maxlength="24" aria-label="Etykieta na zdjęciu" value="${e(P.etykieta)}" placeholder="Wpisz własną albo wybierz poniżej"><div class="chipy" style="margin:0">${['Nowość', 'Bestseller', 'Promocja', 'Ostatnie sztuki'].map(x => `<button data-etykieta="${x}">${x}</button>`).join('')}<button data-etykieta="">Bez etykiety</button></div></div>
<label class="ptaszek" style="margin-top:16px"><input type="checkbox" data-pznak="polecany"${P.polecany ? ' checked' : ''}> Polecany (pokaż w sekcji polecanych)</label>
<label class="ptaszek" style="margin-top:16px"><input type="checkbox" data-pznak="ukryty"${P.ukryty ? ' checked' : ''}> Ukryj ten produkt na stronie</label>
<fieldset><legend>Dział</legend><div class="chipy">${dzialy.map(d => `<button data-dzial="${e(d.id)}" aria-pressed="${d.id === P.dzial}">${e(d.nazwa)}</button>`).join('')}</div></fieldset>
<div class="pole"><span>Opis (opcjonalnie)</span><div class="bogate ramka" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Opis" data-pbogate="opis" data-pusty="Do czego pasuje, co jest w zestawie, czy jest pomalowany…">${formatuj(P.opis, linkEd)}</div></div>
<label class="pole"><span>Grupa w dziale (opcjonalnie)</span><input data-p="grupa" list="grupy" value="${e(P.grupa)}"><small>Produkty z tą samą grupą stoją razem pod wspólnym podtytułem, np. „Małe ruiny”.</small></label><datalist id="grupy">${grupy.map(g => `<option value="${e(g)}">`).join('')}</datalist>
<div class="pole"><span>Miejsce na liście działu</span><div class="rzad" style="margin:0"><button class="btn maly" data-okno="poczatek">Na początek</button><button class="btn maly" data-okno="koniec">Na koniec</button></div></div>
<div class="rzad" style="margin-top:36px">${przed ? '<button class="btn maly" data-okno="cofnij">Cofnij zmiany w tym produkcie</button>' : ''}<button class="btn maly" data-okno="powiel">Powiel produkt</button><button class="btn maly zle" data-okno="usun">Usuń produkt</button></div></div>`;
}
const bladOkna = t => { const b = $('.blad', okno); b.textContent = t; if (t) b.scrollIntoView({ block: 'center' }); };
const adres = v => { v = v.trim(); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { const u = new URL(v); return u.hostname.includes('.') ? u.href : null; } catch { return null; } };
function zamknij() {
  if (P.nowy && !P.nazwa.trim() && !P.zdjecia.length && !P.olx && !P.allegro && !P.opis) { produkty = produkty.filter(p => p !== P); return schowaj(); }
  if (!P.nazwa.trim()) return bladOkna('Wpisz nazwę produktu.');
  for (const [k, n] of [['olx', 'OLX'], ['allegro', 'Allegro Lokalnie']]) { const a = adres(P[k] || ''); if (a === null) return bladOkna(`Link do ${n} jest nieprawidłowy. Skopiuj cały adres oferty.`); P[k] = a; }
  if (P.cena && !cena(P.cena)) return bladOkna('Cena musi być liczbą, np. 45 albo 45,50.');
  for (const k of ['cena', 'etykieta', ...Object.keys(CECHY)]) ustawPole(P, k, (P[k] || '').trim());
  for (const k of ['dostepnosc', 'ukryty', 'polecany']) ustawPole(P, k, P[k]);
  P.nazwa = P.nazwa.trim(); P.grupa = (P.grupa || '').trim();
  if (P.nowy) { delete P.nowy; const s = slug(P.nazwa); let k = s; for (let i = 2; produkty.some(p => p !== P && p.slug === k) || zapisane.has(`tresc/produkty/${k}.json`); i++) k = `${s}-${i}`; P.slug = k; }
  schowaj();
}
function schowaj() { okno.close(); P = null; if (zakladka === 'produkty') lista(); zmiana(); }
async function dodajZdjecia(fs) {
  const b = [];
  for (const f of fs) try { P.zdjecia.push(await przygotuj(f, P.nazwa || 'produkt')); } catch (x) { b.push(x.message); }
  rysujOkno(); bladOkna(b.join(' '));
}
okno.addEventListener('cancel', ev => { if (ev.target === okno && P) { ev.preventDefault(); zamknij(); } });
okno.addEventListener('input', ev => { const t = ev.target, k = t.dataset.p;
  if (k) P[k] = t.value;
  if (t.dataset.pbogate) { P[t.dataset.pbogate] = odczytaj(t); if (!P[t.dataset.pbogate]) t.textContent = ''; }
  if (t.dataset.pznak) P[t.dataset.pznak] = t.checked;
});
okno.addEventListener('click', async ev => {
  const wersja = ev.target.closest('[data-wersja]')?.dataset.wersja; if (wersja) return wczytajWersje(wersja);
  if (ev.target === okno) return P ? zamknij() : okno.close();
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.okno === 'zamknij') return okno.close();
  if (b.dataset.okno === 'wyloguj') {
    const r = roznice();
    if ((r.zmienione.length || r.usuniete.length) && !confirm('Masz niezapisane zmiany. Wylogować się i je stracić?')) return;
    localStorage.removeItem(KLUCZ); token = null; zlyKlucz = false; stan = ''; okno.close(); return logowanie();
  }
  if (b.dataset.typ) { okno.close(); strony[nrStrony].bloki.splice(+b.dataset.miejsce, 0, TYPY[b.dataset.typ][2]()); rysuj(); $$('.sekcja')[+b.dataset.miejsce].scrollIntoView({ block: 'center' }); return zmiana(); }
  if (b.dataset.dzial) { P.dzial = b.dataset.dzial; $$('[data-dzial]', okno).forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  if (b.dataset.etykieta !== undefined) { P.etykieta = b.dataset.etykieta; $('[data-p=etykieta]', okno).value = P.etykieta; return; }
  if (b.dataset.zdj) {
    const [i, co] = b.dataset.zdj.split('.');
    const [z] = P.zdjecia.splice(+i, 1);
    if (co !== 'usun') P.zdjecia.splice(+i + +co, 0, z);
    return rysujOkno();
  }
  const inne = produkty.filter(p => p !== P && p.dzial === P.dzial).map(p => p.kolejnosc ?? 0);
  switch (b.dataset.okno) {
    case 'gotowe': return zamknij();
    case 'zdjecia': return dodajZdjecia(await wybierz(true));
    case 'poczatek': case 'koniec':
      if (inne.length) P.kolejnosc = b.dataset.okno === 'poczatek' ? Math.min(...inne) - 1 : Math.max(...inne) + 1;
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('mocny', x === b)); return;
    case 'cofnij': { const o = zapisane.get(`tresc/produkty/${P.slug}.json`); const s = P.slug; for (const k of Object.keys(P)) delete P[k]; Object.assign(P, o ? { ...JSON.parse(o), slug: s } : JSON.parse(przed)); return rysujOkno(); }
    case 'powiel': {
      const zrodlo = P; zamknij(); if (okno.open) return;
      const p = { ...structuredClone(zrodlo), nazwa: `${zrodlo.nazwa} (kopia)`, olx: '', allegro: '', kolejnosc: (zrodlo.kolejnosc ?? 0) + .001, slug: 'nowy-' + crypto.randomUUID(), nowy: true };
      produkty.push(p); return otworz(p.slug);
    }
    case 'usun': if (confirm(`Usunąć „${P.nazwa || 'nowy produkt'}”? Zniknie ze strony po kliknięciu „Opublikuj”.`)) { produkty = produkty.filter(p => p !== P); schowaj(); }
  }
});
let ciagnione = null;
okno.addEventListener('dragstart', ev => { const li = ev.target.closest('li[data-i]'); if (li) { ciagnione = +li.dataset.i; li.classList.add('ciagniete'); ev.dataTransfer.effectAllowed = 'move'; } });
okno.addEventListener('dragend', () => { ciagnione = null; $$('.ciagniete', okno).forEach(x => x.classList.remove('ciagniete')); });
okno.addEventListener('dragover', ev => { if (ciagnione !== null || ev.dataTransfer.types.includes('Files')) { ev.preventDefault(); $('.zdjecia', okno)?.classList.add('nad'); } });
okno.addEventListener('dragleave', () => $('.zdjecia', okno)?.classList.remove('nad'));
okno.addEventListener('drop', ev => {
  ev.preventDefault(); $('.zdjecia', okno)?.classList.remove('nad');
  if (ciagnione === null) return dodajZdjecia([...ev.dataTransfer.files]);
  const li = ev.target.closest('li[data-i]'); if (!li) return;
  const [z] = P.zdjecia.splice(ciagnione, 1); P.zdjecia.splice(+li.dataset.i, 0, z); ciagnione = null; rysujOkno();
});
// Plik upuszczony obok pola nie może zastąpić edytora i skasować zmian.
for (const t of ['dragover', 'drop']) window.addEventListener(t, ev => ev.preventDefault());

/* ---------- Zdarzenia strony ---------- */
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.kom) {
    const p = produkty.find(x => x.slug === t.closest('[data-wiersz]').dataset.wiersz), k = t.dataset.kom;
    ustawPole(p, k, t.type === 'checkbox' ? t.checked : t.value.trim());
    if (k === 'cena') t.toggleAttribute('aria-invalid', !!p.cena && !cena(p.cena));
    return zmiana();
  }
  if (t.id === 'szukaj') { szukane = t.value; limit = 24; return lista(); }
  if (t.dataset.pole && t.classList.contains('bogate')) { const v = odczytaj(t); wstaw(t.dataset.pole, v); if (!v) t.textContent = ''; zmiana(); }
  else if (t.dataset.pole) { const v = t.innerText.replace(/\r/g, '').replace(/\n$/, ''); wstaw(t.dataset.pole, v.replace(/\s*\n\s*/g, ' ')); if (!v.trim()) t.textContent = ''; zmiana(); }
  if (t.dataset.wejscie) { wstaw(t.dataset.wejscie, t.value.trim()); const f = /bloki.*adres$/.test(t.dataset.wejscie) && $('[data-film]', t.closest('.blok')); if (f) { const ok = !!film(t.value); f.className = ok ? '' : 'blad'; f.textContent = ok ? 'Film rozpoznany.' : 'To nie jest adres filmu z YouTube.'; } if (t.type === 'color') barwy(); zmiana(); }
  if (t.dataset.ptaszek) { wstaw(t.dataset.ptaszek, t.checked); if (/kolor$/.test(t.dataset.ptaszek)) t.closest('.blok').classList.toggle('kolor', t.checked); zmiana(); }
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.dataset?.kom && ev.target.tagName === 'INPUT') {
    ev.preventDefault();
    return $(`[data-kom=${ev.target.dataset.kom}]`, ev.target.closest('tr')[ev.shiftKey ? 'previousElementSibling' : 'nextElementSibling'] || document.createElement('tr'))?.focus();
  }
  const k = ev.key.toLowerCase();
  // W polach działa cofanie przeglądarki, poza nimi cofanie edytora.
  if ((ev.ctrlKey || ev.metaKey) && !okno.open && zapisane && (k === 'z' || k === 'y') && !ev.target.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) { ev.preventDefault(); return k === 'y' || ev.shiftKey ? skok(naprzod, wstecz) : skok(wstecz, naprzod); } if (ev.key === 'Enter' && ev.target.dataset?.pole && !ev.target.hasAttribute('data-wiele')) { ev.preventDefault(); ev.target.blur(); } });
document.addEventListener('change', ev => {
  const t = ev.target, { link: l, adres: a, wybor: w } = t.dataset;
  if (t.id === 'braki') { braki = t.value; limit = 24; return lista(); }
  if (l) {
    const pole = t.parentElement.querySelector('input');
    pole.hidden = t.value !== '*';
    if (t.value === '*') return pole.focus();
    wstaw(l, t.value); pole.value = '';
    if (/wiadomosci/.test(l)) rysuj();
    zmiana();
  }
  if (a) {
    const v = adres(t.value);
    if (v === null) return alert('To nie wygląda na poprawny adres strony.');
    t.value = v; wstaw(a, v); if (/wiadomosci/.test(a)) rysuj(); zmiana();
  }
  if (w) { wstaw(w, t.hasAttribute('data-liczba') ? +t.value : t.value); rysuj(); zmiana(); }
});
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b || okno.contains(b)) return;
  const d = b.dataset;
  if (!zapisane && !d.akcja) return;
  if (d.zakladka) { zakladka = d.zakladka; rysuj(); scrollTo(0, 0); }
  else if (d.filtr !== undefined) { filtr = d.filtr; limit = 24; $$('[data-filtr]').forEach(x => x.setAttribute('aria-pressed', x === b)); lista(); }
  else if (d.widok !== undefined) { tabela = !!d.widok; localStorage.setItem('id3dfix-tabela', tabela ? '1' : ''); limit = 24; rysuj(); }
  else if (d.produkt) otworz(d.produkt);
  else if (d.foto) podmien(d.foto.startsWith('dzialy') ? 'dzial-' + wez(d.foto.replace(/zdjecie$/, 'nazwa')) : d.foto === 'ust.logo' ? 'logo' : strony[nrStrony].id || 'glowna', z => wstaw(d.foto, z));
  else if (d.bezfoto) { wstaw(d.bezfoto, ''); rysuj(); zmiana(); }
  else if (d.wielefoto) wybierz(true).then(async fs => {
    const l = wez(d.wielefoto), zle = [];
    for (const f of fs) try { l.push({ zdjecie: await przygotuj(f, 'galeria'), podpis: '' }); } catch (x) { zle.push(x.message); }
    if (fs.length) { rysuj(); zmiana(); } if (zle.length) alert(zle.join('\n'));
  });
  else if (d.duplikuj) { const k = d.duplikuj.split('.'), i = +k.pop(), l = wez(k.join('.')); l.splice(i + 1, 0, structuredClone(l[i])); rysuj(); zmiana(); $$('.sekcja')[i + 1].scrollIntoView({ block: 'start' }); }
  else if (d.strona) { nrStrony = +d.strona; rysuj(); }
  else if (d.sekcja) wyborSekcji(+d.sekcja);
  else if (d.dodaj) {
    const [k, typ] = d.dodaj.split('|');
    wez(k).push({ przycisk: { tekst: 'Nowy przycisk', link: '/katalog/' }, karta: { nazwa: 'Nowa karta', opis: '', zdjecie: '', link: '' }, wiadomosc: { tekst: 'Nowa wiadomość', przycisk: 'Zobacz', link: '', widoczna: true }, zakladka: { tekst: 'Nowa zakładka', link: '/katalog/' }, pytanie: { pytanie: 'Nowe pytanie', odpowiedz: '' }, opinia: { tresc: '', autor: '' } }[typ]);
    rysuj(); zmiana();
  }
  else if (d.przesun) { const k = d.przesun.split('.'), o = +k.pop(), i = +k.pop(), l = wez(k.join('.')); l.splice(i + o, 0, ...l.splice(i, 1)); rysuj(); zmiana(); }
  else if (d.usun) {
    const k = d.usun.split('.'), i = +k.pop(), l = wez(k.join('.')), n = k[0] === 'dzialy' ? produkty.filter(p => p.dzial === l[i].id).length : 0;
    if (n) return alert(`W dziale „${l[i].nazwa}” są produkty (${n}). Najpierw przenieś je do innego działu albo usuń.`);
    const opis = l[i].typ ? `sekcję „${TYPY[l[i].typ]?.[0] || ''}${l[i].tytul ? ': ' + l[i].tytul : ''}”` : `„${l[i].nazwa || l[i].tekst || 'ten element'}”`;
    if (confirm(`Usunąć ${opis}?`)) { const [x] = l.splice(i, 1); if (k[0] === 'dzialy') odlacz(`/${x.id}/`); rysuj(); zmiana(); }
  }
  else switch (d.akcja) {
    case 'hurt': return hurt();
    case 'wiecej': limit += 24; return lista();
    case 'nowy': {
      const p = { nazwa: '', dzial: filtr || dzialy[0]?.id || '', grupa: '', opis: '', zdjecia: [], olx: '', allegro: '', kolejnosc: 0, slug: 'nowy-' + crypto.randomUUID(), nowy: true };
      p.kolejnosc = Math.min(1, ...produkty.map(x => x.kolejnosc ?? 0)) - 1;
      produkty.push(p); return otworz(p.slug);
    }
    case 'nowy-dzial': {
      const nazwa = prompt('Nazwa nowego działu:')?.trim(); if (!nazwa) return;
      dzialy.push({ id: wolnyAdres(nazwa), nazwa, opis: '', zdjecie: '' }); rysuj(); return zmiana();
    }
    case 'nowa-strona': {
      const nazwa = prompt('Nazwa nowej strony:')?.trim(); if (!nazwa) return;
      const id = wolnyAdres(nazwa);
      strony.push({ id, nazwa, bloki: [{ ...TYPY.tekst[2](), tytul: nazwa }] }); nrStrony = strony.length - 1;
      if (confirm(`Dodać „${nazwa}” także do menu u góry?`)) ust.menu.push({ tekst: nazwa, link: `/${id}/` });
      rysuj(); return zmiana();
    }
    case 'nazwa-strony': {
      const st = strony[nrStrony], n = prompt('Nowa nazwa strony:', st.nazwa)?.trim(); if (!n || n === st.nazwa) return;
      for (const m of ust.menu) if (m.link === `/${st.id}/` && m.tekst === st.nazwa) m.tekst = n;
      st.nazwa = n; rysuj(); return zmiana();
    }
    case 'usun-strone': {
      const st = strony[nrStrony];
      if (!confirm(`Usunąć stronę „${st.nazwa}”? Znikną też prowadzące do niej zakładki i przyciski, a wiadomości z linkiem do niej zostaną ukryte.`)) return;
      strony.splice(nrStrony, 1); odlacz(`/${st.id}/`); nrStrony = 0; rysuj(); return zmiana();
    }
    case 'klucz': return oknoKlucza();
    case 'kolory': ust.kolor_glowny = '#f08a1c'; ust.kolor_tla = '#dfe8e3'; rysuj(); return zmiana();
    case 'cofnij': return skok(wstecz, naprzod);
    case 'ponow': return skok(naprzod, wstecz);
    case 'historia': return historia();
    case 'publikuj': {
      const puste = [[ust.email, 'e-mail (Ustawienia)'], [ust.nazwa, 'nazwa strony (Ustawienia)'], ...dzialy.map(x => [x.nazwa, 'nazwa działu']), ...ust.menu.map(x => [x.tekst, 'nazwa zakładki w menu'])].find(([v]) => !String(v || '').trim());
      return puste ? alert(`Uzupełnij puste pole: ${puste[1]}.`) : opublikuj();
    }
    case 'odrzuc': if (confirm('Odrzucić wszystkie niezapisane zmiany?')) start();
  }
});
addEventListener('beforeunload', ev => { if (zapisane && token) { const r = roznice(); if (r.zmienione.length || r.usuniete.length || okno.open) ev.preventDefault(); } });

/* ---------- Logowanie ---------- */
// Zmiana klucza w trakcie pracy: nie rusza niezapisanych zmian.
function oknoKlucza(info = '') {
  P = null;
  okno.innerHTML = `<div class="gora"><h2 id="okno-tytul">Klucz dostępu</h2><button class="btn" data-okno="zamknij">Zamknij</button></div><div class="tresc logowanie"><p class="blad" role="alert">${e(info)}</p><p>Wklej nowy klucz z GitHuba. Niezapisane zmiany zostaną.</p>
<form><label for="klucz"><strong>Nowy klucz (token)</strong></label><input id="klucz" type="password" autocomplete="current-password" placeholder="github_pat_…" required><button class="btn mocny">Zapisz klucz</button></form>${INSTRUKCJA}
<h2 style="margin-top:36px">Wylogowanie</h2><p>Usuwa klucz z tej przeglądarki. Zrób to na cudzym urządzeniu.</p><div class="rzad"><button class="btn maly zle" data-okno="wyloguj">Wyloguj</button></div></div>`;
  if (!okno.open) okno.showModal();
  $('form', okno).addEventListener('submit', ev => { ev.preventDefault(); token = $('#klucz', okno).value.trim(); localStorage.setItem(KLUCZ, token); zlyKlucz = false; stan = ''; okno.close(); pasek(); });
}
const INSTRUKCJA = `<h2 style="margin-top:44px">Nie masz klucza?</h2><ol><li><a href="https://github.com/settings/personal-access-tokens/new?name=Panel+id3dfix&contents=write" target="_blank" rel="noopener">Otwórz formularz na GitHubie</a>.</li><li>W „Expiration” wybierz, jak długo ma działać, np. rok.</li><li>W „Repository access” zaznacz „Only select repositories” i wybierz <strong>id3dfix-strona</strong>. Opcja „Public repositories” nie pozwala zapisywać.</li><li>W „Permissions” ustaw „Contents” na <strong>Read and write</strong>.</li><li>Kliknij „Generate token”, skopiuj klucz i wklej go powyżej.</li></ol><p>Klucz działa jak hasło. Nie wysyłaj go nikomu.</p>`;
function logowanie(blad = '') {
  $('#zakladki').hidden = true; dol.hidden = true; zapisane = null; clearTimeout(zegar);
  widok.innerHTML = `<section class="blok logowanie"><h1>Edycja strony</h1><p class="lead">Zaloguj się kluczem z GitHuba. Robisz to raz na danym urządzeniu.</p>
<form><p class="blad" role="alert">${e(blad)}</p><label for="klucz"><strong>Klucz (token)</strong></label><input id="klucz" type="password" autocomplete="current-password" placeholder="github_pat_…" required><button class="btn mocny">Zaloguj się</button></form>
${INSTRUKCJA}</section>`;
  $('form', widok).addEventListener('submit', ev => { ev.preventDefault(); token = $('#klucz').value.trim(); start(); });
}
async function start() {
  if (!token) return logowanie();
  widok.innerHTML = '<p class="blok">Wczytuję stronę…</p>';
  try { await wczytaj(); localStorage.setItem(KLUCZ, token); rysuj(); pasek(); }
  catch (b) { return logowanie(b instanceof Blad ? b.message : `Nie udało się wczytać strony: ${b.message}`); }
  const s = location.hash.match(/^#produkt\/(.+)/)?.[1];
  if (s) { history.replaceState(null, '', location.pathname); otworz(decodeURIComponent(s)); }
}
start();
