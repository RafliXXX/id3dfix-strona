// Wspólne dla generatora (build.mjs) i edytora (admin/edytor.js).
export const e = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Czy na danym tle czytelny jest ciemny tekst (jasność względna wg WCAG).
export const jasny = k => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .19;
};

export const CZCIONKI = {
  barlow: ['Barlow (techniczna)', "'Barlow Condensed',Barlow", 'Barlow'],
  montserrat: ['Montserrat (nowoczesna)', 'Montserrat', 'Montserrat'],
  nunito: ['Nunito (zaokrąglona)', 'Nunito', 'Nunito'],
  merriweather: ['Merriweather (książkowa)', 'Merriweather', 'Merriweather'],
};
export const kolor = (k, zapas) => /^#[0-9a-f]{6}$/i.test(k || '') ? k : zapas;
// Zmienne CSS wynikające z ustawień wyglądu.
export function barwy(u) {
  const g = kolor(u.kolor_glowny, '#f08a1c'), t = kolor(u.kolor_tla, '#dfe8e3'), jg = jasny(g), jt = jasny(t), [, n, z] = CZCIONKI[u.czcionka] || CZCIONKI.barlow;
  const para = j => j ? ['#1d1f20', '#fff'] : ['#fff', '#1d1f20'];
  return { '--pom': g, '--szalwia': t, '--na-pom': para(jg)[0], '--od-pom': para(jg)[1], '--na-tlo': para(jt)[0], '--od-tlo': para(jt)[1], '--akcent': jg ? g : '#fff', '--mieszanie': jg ? 'multiply' : 'normal', '--kroj-n': n + ',sans-serif', '--kroj': z + ',system-ui,sans-serif' };
}

// Prosty zapis formatowania: **pogrubienie**, *kursywa*, [tekst](adres), linie "- " jako lista.
const ADRES = /^(https?:\/\/|\/|mailto:)/i;
export function formatuj(t, href = x => e(x)) {
  const linki = [];
  const styl = x => e(x).replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<b>$1</b>').replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '<i>$1</i>');
  // Style przed wstawieniem linków, żeby gwiazdka w adresie nie zmieniła się w kursywę.
  const wiersz = w => styl(w.replace(/\[([^\]\n]+)\]\(([^\s)]+)\)/g, (c, tekst, adres) => ADRES.test(adres) ? (linki.push([tekst, adres]), `\u0001${linki.length - 1}\u0002`) : c))
    .replace(/\u0001(\d+)\u0002/g, (_, i) => `<a href="${href(linki[i][1])}"${/^https?:/i.test(linki[i][1]) ? ' target="_blank" rel="noopener"' : ''}>${styl(linki[i][0])}</a>`);
  let o = '', lista = false;
  for (const l of String(t ?? '').trim().split(/\n+/).filter(x => x.trim())) {
    const p = /^\s*- (.+)/.exec(l);
    if (!!p !== lista) { o += p ? '<ul class="lista">' : '</ul>'; lista = !!p; }
    o += p ? `<li>${wiersz(p[1])}</li>` : `<p>${wiersz(l)}</p>`;
  }
  return o + (lista ? '</ul>' : '');
}
export const bezFormatu = t => String(t ?? '').replace(/\[([^\]\n]+)\]\([^\s)]+\)/g, '$1').replace(/\*+/g, '').replace(/^\s*- /gm, '').replace(/\s+/g, ' ').trim();

export const film = a => /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(a || '')?.[1] || '';
export const DOSTEPNOSC = { '': 'Dostępny', zamowienie: 'Na zamówienie', brak: 'Chwilowo niedostępny' };
// Cechy produktu pokazywane w tabelce pod opisem: klucz w pliku i nazwa.
export const CECHY = { wymiary: 'Wymiary', skala: 'Skala', material: 'Materiał' };
// Produkty do sekcji „Wybrane produkty”: '*' = zaznaczone jako polecane, inaczej dział lub cały katalog.
export const POLECANE = '*';
export const doSekcji = (b, l) => l.filter(p => b.dzial === POLECANE ? p.polecany : !b.dzial || p.dzial === b.dzial).slice(0, Math.max(1, +b.ile || 4));
export const cena = c => /^\d+([.,]\d{1,2})?$/.test(String(c ?? '').trim()) ? `${String(c).trim().replace('.', ',')} zł` : '';
