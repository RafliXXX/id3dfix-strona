// Edytor strony. Czyta i zapisuje pliki z tresc/ prosto w repozytorium na GitHubie.
const REPO = { owner: 'RafliXXX', name: 'id3dfix-strona', branch: 'main' };
const KLUCZ = 'id3dfix-token';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const e = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const norm = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bez-nazwy';
const tekst = o => JSON.stringify(o, null, 2) + '\n';
const widok = $('#widok'), dol = $('#dol'), okno = $('#okno'), plik = $('#plik');

let token = localStorage.getItem(KLUCZ), glowa, zapisane, zdjeciaRepo;
let zlyKlucz = false;                      // zapis odrzucony z powodu klucza
let ust, dzialy, strony, produkty;          // edytowana treść
let zakladka = 'produkty', nrStrony = 0, filtr = '', szukane = '', limit = 24, stan = '';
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

async function wczytaj() {
  const d = await api(`query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){
    ref(qualifiedName:$ref){target{oid}}
    tresc:object(expression:"${REPO.branch}:tresc"){...on Tree{entries{name object{...on Blob{text}}}}}
    produkty:object(expression:"${REPO.branch}:tresc/produkty"){...on Tree{entries{name object{...on Blob{text}}}}}
    zdjecia:object(expression:"${REPO.branch}:static/zdjecia"){...on Tree{entries{name}}}}}`,
    { owner: REPO.owner, name: REPO.name, ref: `refs/heads/${REPO.branch}` });
  if (!d.repository?.ref) throw new Blad('Ten klucz nie ma dostępu do repozytorium id3dfix-strona.');
  const { ref, tresc, produkty: pr, zdjecia } = d.repository;
  const plikTresci = n => JSON.parse(tresc.entries.find(x => x.name === n).object.text);
  glowa = ref.target.oid;
  ust = plikTresci('ustawienia.json'); dzialy = plikTresci('dzialy.json').dzialy; strony = plikTresci('strony.json').strony;
  nrStrony = Math.min(nrStrony, strony.length - 1);
  produkty = (pr?.entries || []).filter(x => x.name.endsWith('.json')).map(x => ({ ...JSON.parse(x.object.text), slug: x.name.slice(0, -5) }));
  for (const p of produkty) p.zdjecia ||= [];
  zdjeciaRepo = new Set((zdjecia?.entries || []).map(x => '/zdjecia/' + x.name));
  zapisane = pliki(); stan = '';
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
    glowa = d.createCommitOnBranch.commit.oid; zapisane = teraz;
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
  dol.hidden = !n && !stan;
  const info = inne[stan] && (!n || stan === 'zapis') ? inne[stan] : stan && !inne[stan] ? stan : `Niezapisane zmiany: ${n}`;
  dol.innerHTML = `<span>${e(info)}</span><div class="rzad" style="margin:0">${stan === 'gotowe' && !n ? '<a class="btn glowny" href="../" target="_blank">Zobacz stronę</a>' : ''}${zlyKlucz ? '<button class="btn" data-akcja="klucz">Zmień klucz</button>' : ''}${n && stan !== 'zapis' ? '<button class="btn" data-akcja="odrzuc">Odrzuć zmiany</button><button class="btn glowny" data-akcja="publikuj">Opublikuj na stronie</button>' : ''}</div>`;
}
const zmiana = () => { if (stan !== 'budowa' && stan !== 'zapis') stan = ''; pasek(); };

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
const pole = (sciezka, pusty, tag = 'p', wiele = false) => `<${tag} contenteditable="plaintext-only" role="textbox" aria-label="${e(pusty)}" data-pole="${sciezka}" data-pusty="${e(pusty)}"${wiele ? ' data-wiele style="white-space:pre-wrap"' : ''}>${e(wez(sciezka))}</${tag}>`;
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
  widok.innerHTML = `<section class="blok"><h1>Produkty</h1><p class="wsk">Kliknij produkt, żeby go zmienić. Nowy dodasz pierwszym kafelkiem.</p>
<div class="filtry"><label for="szukaj">Szukaj</label><input id="szukaj" type="search" value="${e(szukane)}" autocomplete="off">
<div class="chipy" role="group" aria-label="Dział">${[{ id: '', nazwa: 'Wszystkie' }, ...dzialy].map(d => `<button data-filtr="${e(d.id)}" aria-pressed="${d.id === filtr}">${e(d.nazwa)}</button>`).join('')}</div></div>
<ul class="siatka" id="lista"></ul><button class="btn mocny" id="wiecej" data-akcja="wiecej">Pokaż więcej</button></section>`;
  lista();
}
function lista() {
  const slowa = norm(szukane).split(/\s+/).filter(Boolean).map(w => w.slice(0, Math.max(4, w.length - 2)));
  const nd = id => dzialy.find(d => d.id === id)?.nazwa || 'Bez działu';
  const l = [...produkty].sort(kolejno).filter(p => (!filtr || p.dzial === filtr) && slowa.every(s => norm(`${p.nazwa} ${p.grupa} ${nd(p.dzial)}`).includes(s)));
  $('#lista').innerHTML = `<li><button class="dodaj" data-akcja="nowy"><b aria-hidden="true">+</b>Dodaj produkt</button></li>` + l.slice(0, limit).map(p => {
    const brak = [!p.zdjecia.length && 'zdjęcia', !p.olx && !p.allegro && 'linku do oferty'].filter(Boolean);
    const zm = zapisane.get(`tresc/produkty/${p.slug}.json`) !== tekst((({ slug: _, ...r }) => r)(p));
    return `<li class="karta"><button class="foto" data-produkt="${e(p.slug)}">${zm ? '<b class="znak">Zmieniony</b>' : ''}${img(p.zdjecia[0], 'width="400" height="300"')}<h3>${e(p.nazwa)}</h3><p>${e(nd(p.dzial))}${brak.length ? `<br>Brakuje ${brak.join(' i ')}` : ''}</p></button></li>`;
  }).join('');
  $('#wiecej').hidden = l.length <= limit;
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
  produkty: ['Wybrane produkty', 'Pierwsze produkty z katalogu lub działu', () => ({ typ: 'produkty', tytul: 'Polecane produkty', dzial: '', ile: 4 })],
  dzialy: ['Lista działów', 'Kafelki wszystkich działów', () => ({ typ: 'dzialy', tytul: 'Działy' })],
  kontakt: ['Ramka kontaktowa', 'Zachęta do napisania maila', () => ({ typ: 'kontakt' })],
};
const ramka = () => `<section class="zamow"><div>${pole('ust.zamow_tytul', 'Tytuł', 'h2')}${pole('ust.zamow_tekst', 'Tekst', 'p', true)}</div><span class="btn mocny">Napisz: ${e(ust.email)}</span></section>`;
const SEKCJE = {
  baner: s => `<section class="hero"><div>${pole(s + '.tytul', 'Duży nagłówek', 'h1')}${pole(s + '.tekst', 'Tekst pod nagłówkiem', 'p', true)}${guziki(s + '.przyciski')}</div>${foto(s + '.zdjecie')}</section>`,
  tekst: (s, b) => `<section class="blok${b.kolor ? ' kolor' : ''}"><div class="tekst zfoto"><div>${pole(s + '.tytul', 'Tytuł', 'h2')}${pole(s + '.tekst', 'Treść', 'p', true)}${guziki(s + '.przyciski')}${ptaszek(s + '.kolor', 'Kolorowe tło')}</div>${foto(s + '.zdjecie')}</div></section>`,
  karty: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł (może być pusty)', 'h2')}<ul class="projekty" style="margin-top:24px">${b.karty.map((k, i) => `<li>${foto(`${s}.karty.${i}.zdjecie`)}${pole(`${s}.karty.${i}.nazwa`, 'Nazwa', 'h3')}${pole(`${s}.karty.${i}.opis`, 'Opis', 'p', true)}${link(`${s}.karty.${i}.link`)}<div class="rzad">${przesun(`${s}.karty`, i, b.karty.length, k.nazwa)}${usun(`${s}.karty.${i}`)}</div></li>`).join('')}<li><button class="dodaj" data-dodaj="${s}.karty|karta"><b aria-hidden="true">+</b>Dodaj kartę</button></li></ul></section>`,
  produkty: (s, b) => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<div class="rzad" style="margin:16px 0"><label class="link"><span>Skąd</span><select data-wybor="${s}.dzial"><option value="">Cały katalog</option>${dzialy.map(d => `<option value="${e(d.id)}"${d.id === b.dzial ? ' selected' : ''}>${e(d.nazwa)}</option>`).join('')}</select></label><label class="link"><span>Ile</span><select data-wybor="${s}.ile" data-liczba>${[4, 8, 12, 16].map(n => `<option${n === +b.ile ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div><ul class="siatka">${[...produkty].sort(kolejno).filter(p => !b.dzial || p.dzial === b.dzial).slice(0, b.ile).map(p => `<li class="karta">${img(p.zdjecia[0])}<h3>${e(p.nazwa)}</h3></li>`).join('')}</ul></section>`,
  dzialy: s => `<section class="blok">${pole(s + '.tytul', 'Tytuł', 'h2')}<div style="margin-top:24px">${kafleDzialow()}</div></section>`,
  kontakt: () => ramka(),
};
function wStrony() {
  const st = strony[nrStrony], s = `strony.${nrStrony}`;
  widok.innerHTML = `<div class="blok" style="padding-block:22px"><div class="chipy" role="group" aria-label="Podstrona" style="margin:0">${strony.map((x, i) => `<button data-strona="${i}" aria-pressed="${i === nrStrony}">${e(x.nazwa)}</button>`).join('')}<button data-akcja="nowa-strona">+ Dodaj stronę</button></div>
<p class="wsk">Kliknij tekst w przerywanej ramce i pisz. Każdą sekcję możesz przesunąć lub usunąć jej paskiem, a nową dodasz przyciskiem „Dodaj sekcję”.</p>
${st.id ? `<div class="rzad"><button class="btn maly" data-akcja="nazwa-strony">Zmień nazwę strony</button><button class="btn maly zle" data-akcja="usun-strone">Usuń stronę „${e(st.nazwa)}”</button></div>` : ''}</div>
${wstawka(0)}${st.bloki.map((b, i) => `<div class="sekcja"><div class="sterowanie"><strong>${TYPY[b.typ]?.[0] || 'Sekcja'}</strong><div class="rzad" style="margin:0">${przesun(s + '.bloki', i, st.bloki.length, 'sekcja ' + (TYPY[b.typ]?.[0] || ''), ['↑', '↓'])}${usun(`${s}.bloki.${i}`)}</div></div>${SEKCJE[b.typ]?.(`${s}.bloki.${i}`, b) || ''}</div>${wstawka(i + 1)}`).join('')}`;
}
const wstawka = i => `<div class="wstawka"><button class="btn maly" data-sekcja="${i}">+ Dodaj sekcję</button></div>`;
function wyborSekcji(i) {
  P = null;
  okno.innerHTML = `<div class="gora"><h2 id="okno-tytul">Jaką sekcję dodać?</h2><button class="btn" data-okno="zamknij">Anuluj</button></div><div class="tresc typy">${Object.entries(TYPY).map(([k, [n, o]]) => `<button data-typ="${k}" data-miejsce="${i}"><strong>${n}</strong><span>${o}</span></button>`).join('')}</div>`;
  okno.showModal();
}

function wMenu() {
  widok.innerHTML = `<section class="blok"><h1>Menu i wiadomości</h1><p class="wsk" style="margin:0 0 36px">To, co tu ustawisz, widać u góry i na dole każdej strony.</p>
<h2>Wiadomości na pasku</h2><p>Kolorowy pasek na samej górze. Może być ich kilka albo żadna.</p><ul class="wiersze">${ust.wiadomosci.map((w, i, l) => `<li><div class="pasek">${pole(`ust.wiadomosci.${i}.tekst`, 'Treść wiadomości', 'span')}${w.link ? pole(`ust.wiadomosci.${i}.przycisk`, 'Tekst linku', 'strong') : ''}</div><div class="rzad">${link(`ust.wiadomosci.${i}.link`)}${ptaszek(`ust.wiadomosci.${i}.widoczna`, 'Widoczna')}${przesun('ust.wiadomosci', i, l.length, w.tekst, ['↑', '↓'])}${usun(`ust.wiadomosci.${i}`)}</div></li>`).join('')}</ul><button class="btn" data-dodaj="ust.wiadomosci|wiadomosc">+ Dodaj wiadomość</button>
<h2 style="margin-top:56px">Zakładki menu</h2><p>Usunięcie zakładki nie kasuje strony, do której prowadzi. Strony usuwa się w części „Strony”.</p>${wiersze('ust.menu', 'Nazwa zakładki')}<button class="btn" data-dodaj="ust.menu|zakladka">+ Dodaj zakładkę</button>
<h2 style="margin-top:56px">Linki w stopce</h2><p>Na przykład profile w mediach społecznościowych.</p>${wiersze('ust.stopka_linki', 'Nazwa linku')}<button class="btn" data-dodaj="ust.stopka_linki|zakladka">+ Dodaj link</button></section>`;
}
const wiersze = (s, n) => `<ul class="wiersze">${wez(s).map((m, i, l) => `<li><div class="rzad" style="margin:0">${pole(`${s}.${i}.tekst`, n, 'strong')}${link(`${s}.${i}.link`)}${przesun(s, i, l.length, m.tekst, ['↑', '↓'])}${usun(`${s}.${i}`)}</div></li>`).join('')}</ul>`;

function wUstawienia() {
  const k = (s, n) => `<label class="pole"><span>${n}</span><input type="color" data-wejscie="${s}" value="${e(wez(s))}"></label>`;
  widok.innerHTML = `<section class="blok"><h1>Ustawienia</h1><div class="ustawienia">
<div><h2>Wygląd</h2><div class="pole"><span>Logo</span><div class="logopole"><img src="${ust.logo ? e(src(ust.logo)) : '../logo.webp'}" data-z="${e(ust.logo)}" alt="Obecne logo"></div><small>Najlepiej plik PNG z przezroczystym tłem, bo logo stoi na ciemnym pasku.</small><div class="rzad" style="margin:0"><button class="btn maly" data-foto="ust.logo">Zmień logo</button>${ust.logo ? '<button class="btn maly" data-bezfoto="ust.logo">Przywróć pierwotne</button>' : ''}</div></div>
${k('ust.kolor_glowny', 'Kolor główny')}${k('ust.kolor_tla', 'Kolor paska i ramek')}<div class="rzad"><button class="btn maly" data-akcja="kolory">Przywróć pierwotne kolory</button></div></div>
<div><h2>Kontakt i Google</h2>${wejscie('ust.email', 'E-mail')}${wejscie('ust.nazwa', 'Nazwa strony', 'Widoczna w stopce, na karcie przeglądarki i w Google.')}${wejscie('ust.opis', 'Opis w wynikach Google')}${wejscie('ust.stopka_tekst', 'Dodatkowy tekst w stopce', 'Np. miejscowość albo godziny kontaktu.')}</div>
<div><h2>Teksty w katalogu</h2>${wejscie('ust.katalog_tytul', 'Tytuł katalogu')}${wejscie('ust.oferta_tekst', 'Tekst na stronie produktu')}${wejscie('ust.oferta_przycisk', 'Przycisk maila na stronie produktu', 'Puste pole ukrywa przycisk.')}<h2 style="margin-top:44px">Dostęp</h2><div class="rzad"><button class="btn maly" data-akcja="klucz">Zmień klucz lub wyloguj</button></div></div></div>
<h2 style="margin:56px 0 0">Ramka kontaktowa</h2><p>Stoi pod katalogiem i działami. Wyczyść oba teksty, żeby ją ukryć.</p></section>${ramka()}`;
}
function barwy() {
  const jasny = k => { const [r, g, b] = [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .19; };
  const st = document.documentElement.style;
  for (const [n, zm, k] of [['pom', '--pom', ust.kolor_glowny], ['tlo', '--szalwia', ust.kolor_tla]]) { const j = jasny(k); st.setProperty(zm, k); st.setProperty(`--na-${n}`, j ? '#1d1f20' : '#fff'); st.setProperty(`--od-${n}`, j ? '#fff' : '#1d1f20'); if (n === 'pom') st.setProperty('--akcent', j ? k : '#fff'), st.setProperty('--mieszanie', j ? 'multiply' : 'normal'); }
}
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
<fieldset><legend>Dział</legend><div class="chipy">${dzialy.map(d => `<button data-dzial="${e(d.id)}" aria-pressed="${d.id === P.dzial}">${e(d.nazwa)}</button>`).join('')}</div></fieldset>
<label class="pole"><span>Opis (opcjonalnie)</span><textarea data-p="opis" placeholder="Wymiary, skala, co jest w zestawie…">${e(P.opis)}</textarea></label>
<label class="pole"><span>Grupa w dziale (opcjonalnie)</span><input data-p="grupa" list="grupy" value="${e(P.grupa)}"><small>Produkty z tą samą grupą stoją razem pod wspólnym podtytułem, np. „Małe ruiny”.</small></label><datalist id="grupy">${grupy.map(g => `<option value="${e(g)}">`).join('')}</datalist>
<div class="pole"><span>Miejsce na liście działu</span><div class="rzad" style="margin:0"><button class="btn maly" data-okno="poczatek">Na początek</button><button class="btn maly" data-okno="koniec">Na koniec</button></div></div>
<div class="rzad" style="margin-top:36px">${przed ? '<button class="btn maly" data-okno="cofnij">Cofnij zmiany w tym produkcie</button>' : ''}<button class="btn maly zle" data-okno="usun">Usuń produkt</button></div></div>`;
}
const bladOkna = t => { const b = $('.blad', okno); b.textContent = t; if (t) b.scrollIntoView({ block: 'center' }); };
const adres = v => { v = v.trim(); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { const u = new URL(v); return u.hostname.includes('.') ? u.href : null; } catch { return null; } };
function zamknij() {
  if (P.nowy && !P.nazwa.trim() && !P.zdjecia.length && !P.olx && !P.allegro && !P.opis) { produkty = produkty.filter(p => p !== P); return schowaj(); }
  if (!P.nazwa.trim()) return bladOkna('Wpisz nazwę produktu.');
  for (const [k, n] of [['olx', 'OLX'], ['allegro', 'Allegro Lokalnie']]) { const a = adres(P[k] || ''); if (a === null) return bladOkna(`Link do ${n} jest nieprawidłowy. Skopiuj cały adres oferty.`); P[k] = a; }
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
okno.addEventListener('input', ev => { const k = ev.target.dataset.p; if (k) P[k] = ev.target.value; });
okno.addEventListener('click', async ev => {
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
  if (t.id === 'szukaj') { szukane = t.value; limit = 24; return lista(); }
  if (t.dataset.pole) { const v = t.innerText.replace(/\r/g, '').replace(/\n$/, ''); wstaw(t.dataset.pole, t.hasAttribute('data-wiele') ? v : v.replace(/\s*\n\s*/g, ' ')); if (!v.trim()) t.textContent = ''; zmiana(); }
  if (t.dataset.wejscie) { wstaw(t.dataset.wejscie, t.value.trim()); if (t.type === 'color') barwy(); zmiana(); }
  if (t.dataset.ptaszek) { wstaw(t.dataset.ptaszek, t.checked); if (/kolor$/.test(t.dataset.ptaszek)) t.closest('.blok').classList.toggle('kolor', t.checked); zmiana(); }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset?.pole && !ev.target.hasAttribute('data-wiele')) { ev.preventDefault(); ev.target.blur(); } });
document.addEventListener('change', ev => {
  const t = ev.target, { link: l, adres: a, wybor: w } = t.dataset;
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
  if (d.zakladka) { zakladka = d.zakladka; rysuj(); scrollTo(0, 0); }
  else if (d.filtr !== undefined) { filtr = d.filtr; limit = 24; $$('[data-filtr]').forEach(x => x.setAttribute('aria-pressed', x === b)); lista(); }
  else if (d.produkt) otworz(d.produkt);
  else if (d.foto) podmien(d.foto.startsWith('dzialy') ? 'dzial-' + wez(d.foto.replace(/zdjecie$/, 'nazwa')) : d.foto === 'ust.logo' ? 'logo' : strony[nrStrony].id || 'glowna', z => wstaw(d.foto, z));
  else if (d.bezfoto) { wstaw(d.bezfoto, ''); rysuj(); zmiana(); }
  else if (d.strona) { nrStrony = +d.strona; rysuj(); }
  else if (d.sekcja) wyborSekcji(+d.sekcja);
  else if (d.dodaj) {
    const [k, typ] = d.dodaj.split('|');
    wez(k).push({ przycisk: { tekst: 'Nowy przycisk', link: '/katalog/' }, karta: { nazwa: 'Nowa karta', opis: '', zdjecie: '', link: '' }, wiadomosc: { tekst: 'Nowa wiadomość', przycisk: 'Zobacz', link: '', widoczna: true }, zakladka: { tekst: 'Nowa zakładka', link: '/katalog/' } }[typ]);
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
  $('#zakladki').hidden = true; dol.hidden = true; zapisane = null;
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
