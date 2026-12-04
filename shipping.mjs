// Piegādes dati no Shopify (Settings → Shipping and delivery): valstis, piegādes veidi, cenas, svara un pasūtījuma
// summas nosacījumi un paredzamais piegādes laiks dienās (no – līdz). No tiem tiek veidoti piegade.json (citām
// sistēmām), piegade.csv (tabula Excel) un piegade.html (informācijas panelis), kā arī Google plūsmu piegāde
// (liveShipping → toGoogleXml). Edgars 04.12.2026.
//
// Dienas (minTransitTime / maxTransitTime, sekundēs) Shopify dod tikai API versijā "unstable" (jaunais piegādes veidu
// API). Ja tā nestrādā – cenas no stabilās versijas, dienas – pēdējās zināmās (iepriekšējais piegade.json).
// Lietotnei "Salidzini XML" vajag atļauju read_shipping (pievienota 04.12.2026, versija salidzini-xml-2).

const W = '... on Weight { value unit } ... on MoneyV2 { amount currencyCode }';

export const SHIPPING_PROFILES_QUERY = `{ deliveryProfiles(first: 20) { nodes { id name default
  profileLocationGroups { locationGroup { id } } } } }`;

// Zonas pa 2 (Shopify vaicājuma izmaksu limits 1000; šāds vaicājums ≈ 310). hasNextPage iekšējiem sarakstiem –
// lai nekas netiktu nogriezts klusām (tad kļūda → stabilā versija).
export const SHIPPING_QUERY_UNSTABLE = `query($id: ID!, $group: ID!, $after: String) {
  deliveryProfile(id: $id) { profileLocationGroups(locationGroupId: $group) {
    locationGroupZones(first: 2, after: $after) { pageInfo { hasNextPage endCursor } nodes {
      zone { name countries { code { countryCode restOfWorld } name } }
      methodDefinitions(first: 10) { pageInfo { hasNextPage } nodes { name active
        rateGroups(first: 3) { pageInfo { hasNextPage } nodes { rateProviders(first: 6) { pageInfo { hasNextPage } nodes { __typename
          ... on DeliveryRateDefinition { price { amount currencyCode } minTransitTime maxTransitTime
            conditions { subject min { ${W} } max { ${W} } } }
          ... on DeliveryParticipant { carrierService { name } } } } } }
        freeConditions { subject min { ${W} } max { ${W} } } } } } } } } }`;

// Stabilā versija (bez dienām): vecais formāts – katrai cenai sava metode ar methodConditions.
export const SHIPPING_QUERY_STABLE = `query($id: ID!, $group: ID!, $after: String) {
  deliveryProfile(id: $id) { profileLocationGroups(locationGroupId: $group) {
    locationGroupZones(first: 10, after: $after) { pageInfo { hasNextPage endCursor } nodes {
      zone { name countries { code { countryCode restOfWorld } name } }
      methodDefinitions(first: 20) { pageInfo { hasNextPage } nodes { name active
        rateProvider { __typename ... on DeliveryRateDefinition { price { amount currencyCode } } ... on DeliveryParticipant { carrierService { name } } }
        methodConditions { field operator conditionCriteria { __typename ${W} } } } } } } } } }`;

const KG = { KILOGRAMS: 1, GRAMS: 0.001, POUNDS: 0.453592, OUNCES: 0.0283495 };
const kg = (w) => (w && w.value != null ? Math.round(Number(w.value) * (KG[w.unit] ?? 1) * 10000) / 10000 : null);
const num = (m) => (m && m.amount != null ? Number(m.amount) : null);
const days = (sec) => (sec == null ? null : Math.round(Number(sec) / 86400));

// Kurjers vai pakomāts – pēc nosaukuma (veikala nosaukumi ir katras valsts valodā). Vispirms kurjera vārdi, tad
// pakomāta vārdi; tikai pārvadātāja nosaukums (DPD, Omniva) bez cita – šajā veikalā tie ir pakomāti.
const COURIER_WORDS = /kurjer|kurier|kuriér|kurýr|kurír|courier|coursier|koerier|corriere|curier|mensajer|kuller|estafeta|home delivery/i;
const LOCKER_WORDS = /pakom|pakiauto|automat|pickup|parcel|locker|pakket|paket|taquilla|cacifo|consigne|paczkomat|paštomat|výdej|punkt|point|punto|box/i;
export function methodType(name) {
  const s = String(name || '');
  if (COURIER_WORDS.test(s)) return 'courier';
  if (LOCKER_WORDS.test(s) || /dpd|omniva|inpost|venipak|smartpost/i.test(s)) return 'locker';
  return 'courier';
}
export const lockerService = (name) => (/omniva/i.test(name) ? 'Omniva parcel locker' : /dpd/i.test(name) ? 'DPD parcel locker' : 'Parcel locker');
// Tehnisks nosaukums (piem. "dpd_lv_pickuppoint") – pakomātu lietotnes dublikāts ar tādu pašu cenu.
export const isTechnical = (name) => /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(String(name || ''));

let regionNames = null;
export function countryNameLv(cc) {
  try {
    regionNames ??= new Intl.DisplayNames(['lv'], { type: 'region' });
    return regionNames.of(cc) || cc;
  } catch { return cc; }
}

// Viena cena (rinda) → kopīgais formāts.
function row(p, z, c, m, rate) {
  const cc = c.code.countryCode;
  return {
    profile: p.name, defaultProfile: p.default !== false, zone: z.zone.name, country: cc, countryName: c.name || cc,
    countryNameLv: countryNameLv(cc), method: m.name, type: methodType(m.name), technical: isTechnical(m.name),
    active: m.active !== false, ...rate,
  };
}

// Nosacījumi → svars (kg) un pasūtījuma summa no–līdz. Jaunais formāts: subject PACKAGE_WEIGHT / TOTAL_CART_VALUE.
function rangeFromConditions(conditions = []) {
  const r = { weightMin: null, weightMax: null, cartMin: null, cartMax: null };
  for (const c of conditions || []) {
    if (/WEIGHT/i.test(c.subject)) { r.weightMin = kg(c.min); r.weightMax = kg(c.max); } else { r.cartMin = num(c.min); r.cartMax = num(c.max); }
  }
  return r;
}

const allNodes = (conn, what) => { if (conn?.pageInfo?.hasNextPage) throw new Error(`Shopify atdeva ne visus ${what}`); return conn?.nodes || []; };

/** Jaunais (unstable) formāts → rindas. profiles: [{ name, default, zones: [locationGroupZones nodes] }] */
export function normalizeShippingUnstable(profiles) {
  const rows = [];
  for (const p of profiles) for (const z of p.zones) {
    for (const m of allNodes(z.methodDefinitions, 'piegādes veidus')) {
      const rates = allNodes(m.rateGroups, 'cenu grupas').flatMap((g) => allNodes(g.rateProviders, 'cenas'));
      for (const c of z.zone.countries) {
        if (c.code.restOfWorld || !c.code.countryCode) continue;
        const own = [];
        for (const r of rates) {
          if (r.__typename !== 'DeliveryRateDefinition') {
            rows.push(row(p, z, c, m, { price: null, currency: null, carrier: r.carrierService?.name || 'pārvadātāja aprēķins',
              ...rangeFromConditions(), free: false, daysMin: null, daysMax: null }));
            continue;
          }
          const x = row(p, z, c, m, { price: num(r.price), currency: r.price?.currencyCode ?? null, ...rangeFromConditions(r.conditions),
            free: false, daysMin: days(r.minTransitTime), daysMax: days(r.maxTransitTime) });
          own.push(x);
          rows.push(x);
        }
        // Bez maksas (piem. Omniva Latvijā no 70 €): visi nosacījumi kopā; ja tajos nav svara – kā metodes cenām.
        if (m.freeConditions?.length) {
          const rr = rangeFromConditions(m.freeConditions);
          if (rr.weightMin == null && rr.weightMax == null && own.length) {
            rr.weightMin = own.some((x) => x.weightMin == null) ? null : Math.min(...own.map((x) => x.weightMin));
            rr.weightMax = own.some((x) => x.weightMax == null) ? null : Math.max(...own.map((x) => x.weightMax));
          }
          const cur = m.freeConditions.find((f) => f.min?.currencyCode)?.min.currencyCode || own[0]?.currency || 'EUR';
          rows.push(row(p, z, c, m, { price: 0, currency: cur, ...rr, free: true,
            daysMin: own[0]?.daysMin ?? null, daysMax: own[0]?.daysMax ?? null }));
        }
      }
    }
  }
  return sortRows(rows);
}

/** Stabilais (vecais) formāts → rindas bez dienām. Nosacījumi: field TOTAL_WEIGHT / TOTAL_PRICE, operator ≥ / ≤. */
export function normalizeShippingStable(profiles) {
  const rows = [];
  for (const p of profiles) for (const z of p.zones) {
    for (const m of allNodes(z.methodDefinitions, 'piegādes veidus')) {
      const r = { weightMin: null, weightMax: null, cartMin: null, cartMax: null };
      for (const mc of m.methodConditions || []) {
        const weight = /WEIGHT/i.test(mc.field);
        r[(weight ? 'weight' : 'cart') + (/GREATER/.test(mc.operator) ? 'Min' : 'Max')] = weight ? kg(mc.conditionCriteria) : num(mc.conditionCriteria);
      }
      const rp = m.rateProvider;
      const rate = rp?.__typename === 'DeliveryRateDefinition';
      const price = rate ? num(rp.price) : null;
      for (const c of z.zone.countries) {
        if (c.code.restOfWorld || !c.code.countryCode) continue;
        rows.push(row(p, z, c, m, { price, currency: rate ? rp.price.currencyCode : null,
          ...(rate ? {} : { carrier: rp?.carrierService?.name || 'pārvadātāja aprēķins' }),
          ...r, free: price === 0 && r.cartMin != null, daysMin: null, daysMax: null }));
      }
    }
  }
  return sortRows(rows);
}

const sortRows = (rows) => rows.sort((a, b) => a.countryNameLv.localeCompare(b.countryNameLv, 'lv') || a.type.localeCompare(b.type)
  || Number(a.technical) - Number(b.technical) || (a.price ?? 0) - (b.price ?? 0) || (a.weightMin ?? 0) - (b.weightMin ?? 0)
  || a.method.localeCompare(b.method));

// Rindas atslēga – lai dienas varētu pārņemt no iepriekšējā piegade.json (ja "unstable" nestrādā).
const rowKey = (r) => [r.profile, r.country, r.method, r.price, r.weightMin, r.weightMax, r.cartMin, r.free].join('|');
export function carryDays(rows, previousRows = []) {
  const prev = new Map((previousRows || []).map((r) => [rowKey(r), r]));
  let carried = 0;
  for (const r of rows) {
    const p = prev.get(rowKey(r));
    if (r.daysMin == null && p?.daysMin != null) { r.daysMin = p.daysMin; r.daysMax = p.daysMax; r.daysFromPrevious = true; carried++; }
  }
  return carried;
}

/**
 * Google: kopējais piegādes laiks (apstrāde + ceļā) = Shopify paredzamais piegādes laiks (tas, ko pircējs redz kasē).
 * Apstrāde – handling (parasti 0–1 darba diena), tāpēc ceļā = Shopify dienas mīnus apstrāde (piem. 3–5 → ceļā 3–4).
 */
export function googleTransit(x, handling = [0, 1]) {
  if (x?.daysMin == null || x?.daysMax == null) return null;
  const min = Math.max(0, x.daysMin - handling[0]);
  return [min, Math.max(min, x.daysMax - handling[1])];
}

/**
 * Google plūsmas piegāde vienai valstij no Shopify datiem (General profile, aktīvie veidi, cenas EUR): visi kurjera
 * un pakomāta varianti ar svara un pasūtījuma summas robežām un dienām. toGoogleXml katrai precei izvēlas lētāko,
 * kas der pēc svara un cenas (tā kā Shopify kasē, pērkot tikai šo preci). null – šai valstij Shopify piegādes nav.
 */
export function liveShipping(rows, cc, base = {}) {
  const handling = base.handling ?? [0, 1];
  const r = (rows || []).filter((x) => x.country === cc && x.active && x.defaultProfile !== false && x.price != null && x.price >= 0
    && (x.currency || 'EUR') === 'EUR');
  const g = (v) => (v == null ? null : Math.round(v * 10000) / 10); // kg → g (0,1 g precizitāte)
  const opt = (x, service) => ({ service, price: x.price, minGrams: g(x.weightMin), maxGrams: g(x.weightMax),
    minPrice: x.cartMin ?? null, maxPrice: x.cartMax ?? null, transit: googleTransit(x, handling) });
  const uniq = (list) => [...new Map(list.map((o) => [JSON.stringify(o), o])).values()];
  const courier = uniq(r.filter((x) => x.type === 'courier').map((x) => opt(x, 'Courier')));
  const locker = uniq(r.filter((x) => x.type === 'locker').map((x) => opt(x, lockerService(x.method))));
  if (!courier.length && !locker.length) return null;
  return { courier, locker, handling, transit: null, source: 'shopify' };
}

// ---------- Faili ----------

// CSV latviešu Excel formātā: UTF-8 ar BOM (garumzīmes), semikols, decimālkomats – atveras ar dubultklikšķi.
// Google Sheets: =IMPORTDATA("…/piegade.csv"; ";"; "lv_LV"). Citām sistēmām – piegade.json.
const csvCell = (s) => { const t = String(s ?? ''); return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const dec = (n) => (n == null ? '' : String(n).replace('.', ','));
export const SHIPPING_CSV_COLUMNS = ['Valsts kods', 'Valsts', 'Piegādes veids', 'Veids', 'Cena', 'Valūta', 'Svars no (kg)', 'Svars līdz (kg)',
  'Pasūtījums no', 'Pasūtījums līdz', 'Bez maksas', 'Dienas no', 'Dienas līdz', 'Aktīvs', 'Tehnisks nosaukums', 'Profils'];

export function toShippingCsv(rows) {
  const lines = [SHIPPING_CSV_COLUMNS.join(';')];
  for (const r of rows) {
    lines.push([r.country, r.countryNameLv, r.method, r.type === 'locker' ? 'pakomāts' : 'kurjers', dec(r.price),
      r.currency ?? '', dec(r.weightMin), dec(r.weightMax), dec(r.cartMin), dec(r.cartMax), r.free ? 'jā' : '',
      r.daysMin ?? '', r.daysMax ?? '', r.active ? 'jā' : 'nē', r.technical ? 'jā' : '', r.profile].map(csvCell).join(';'));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const eur = (n) => `${Number(n).toFixed(2).replace('.', ',')} €`;
const kgNum = (v) => String(v).replace('.', ',');
export function weightText(r) {
  if (r.weightMin == null && r.weightMax == null) return 'jebkurš';
  if (r.weightMax == null) return `virs ${kgNum(Math.floor(r.weightMin))} kg`;
  return r.weightMin ? `${kgNum(r.weightMin)}–${kgNum(r.weightMax)} kg` : `līdz ${kgNum(r.weightMax)} kg`;
}
const priceText = (r) => {
  if (r.price == null) return esc(r.carrier || '');
  if (r.free) return `<b>bez maksas</b>${r.cartMin != null ? ` no ${eur(r.cartMin)}` : ''}`;
  const p = r.currency && r.currency !== 'EUR' ? `${Number(r.price).toFixed(2)} ${esc(r.currency)}` : eur(r.price);
  return p + (r.cartMin != null ? `<br><span class="cc">pasūtījums no ${eur(r.cartMin)}</span>` : '')
    + (r.cartMax != null ? `<br><span class="cc">pasūtījums līdz ${eur(r.cartMax)}</span>` : '');
};

// Tehniskos dublikātus (tāda pati valsts, veids, cena, svars un dienas kā cilvēka nosaukumam) panelī nerāda.
export function visibleRows(rows) {
  const sig = (r) => [r.profile, r.country, r.type, r.price, r.weightMin, r.weightMax, r.cartMin, r.free, r.daysMin, r.daysMax, r.active].join('|');
  const human = new Set(rows.filter((r) => !r.technical).map(sig));
  return rows.filter((r) => !r.technical || !human.has(sig(r)));
}

/** Informācijas panelis (viena HTML lapa bez ārējiem failiem): meklēšana, valsts izvēle, dienas no un līdz atsevišķi. */
export function toShippingHtml(data) {
  const rows = visibleRows(data.rows);
  const manyProfiles = new Set(rows.map((r) => r.profile)).size > 1;
  const countries = [...new Map(rows.map((r) => [r.country, r.countryNameLv])).entries()];
  const body = rows.map((r) => `<tr data-c="${esc(r.country)}" data-t="${esc(`${r.country} ${r.countryNameLv} ${r.countryName} ${r.method}`.toLowerCase())}"${r.active ? '' : ' class="off"'}>`
    + `<td class="c"><b>${esc(r.countryNameLv)}</b> <span class="cc">${esc(r.country)}</span></td>`
    + `<td class="m">${esc(r.method)}${manyProfiles ? `<br><span class="cc">${esc(r.profile)}</span>` : ''}${r.active ? '' : '<br><span class="cc">izslēgts</span>'}</td>`
    + `<td class="t">${r.type === 'locker' ? 'pakomāts' : 'kurjers'}</td><td class="w">${esc(weightText(r))}</td>`
    + `<td class="n p">${priceText(r)}</td><td class="n a" data-l="Dienas no">${r.daysMin ?? '–'}</td><td class="n b" data-l="Dienas līdz">${r.daysMax ?? '–'}</td></tr>`).join('\n');
  const opts = countries.map(([cc, name]) => `<option value="${esc(cc)}">${esc(name)} (${esc(cc)})</option>`).join('');
  const when = new Date(data.generated).toLocaleString('lv-LV', { timeZone: 'Europe/Riga', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit' });
  const note = data.source === 'stable' ? ' Dienas šoreiz – pēdējās zināmās (Shopify tās šobrīd nedeva).' : '';
  return `<!doctype html>
<html lang="lv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Piegādes cenas un laiki</title>
<style>
:root{--bg:#fbf7f9;--card:#fff;--text:#2b2226;--muted:#6f6268;--line:#eadde3;--accent:#a3305f;--soft:#f6e6ee}
@media (prefers-color-scheme:dark){:root{--bg:#1d181b;--card:#272024;--text:#f3eaee;--muted:#b9a9b0;--line:#3d3338;--accent:#ef8ab5;--soft:#3a2a32}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 48px}h1{font-size:28px;line-height:1.2;margin:0 0 6px}p.sub{color:var(--muted);margin:0 0 20px}
.bar{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 12px}.bar input,.bar select{font:inherit;padding:10px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);min-height:48px}
.bar input{flex:1 1 260px}.bar select{flex:0 1 280px}.count{color:var(--muted);margin:0 0 8px}
.wrap{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:14px}
table{border-collapse:collapse;width:100%;min-width:760px}th,td{padding:12px 14px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{background:var(--soft);font-size:15px}td.n,th.n{text-align:right;white-space:nowrap}td.w{white-space:nowrap}td.m{max-width:380px}
.cc{color:var(--muted);font-size:14px}tr.off td{opacity:.55}tr:last-child td{border-bottom:0}a{color:var(--accent)}
footer{color:var(--muted);font-size:15px;margin-top:16px}
@media (max-width:700px){.wrap{overflow:visible;background:none;border:0;border-radius:0}table{min-width:0}thead{display:none}
tbody tr{display:grid;grid-template-columns:1fr auto;grid-template-areas:"c p" "m m" "t w" "a b";gap:4px 12px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 10px}
tbody td{border:0;padding:0;max-width:none}td.c{grid-area:c}td.p{grid-area:p;font-weight:600}td.m{grid-area:m}td.t{grid-area:t}td.w{grid-area:w;text-align:right}
td.a{grid-area:a;text-align:left}td.b{grid-area:b}td[data-l]::before{content:attr(data-l) ": ";color:var(--muted);font-weight:400}}
</style></head><body><main>
<h1>Piegādes cenas un laiki</h1>
<p class="sub">No Shopify (Shipping and delivery), atjaunots ${esc(when)}. „Dienas no” un „Dienas līdz” – paredzamais piegādes laiks darba dienās, kā pircējs redz kasē.${esc(note)}</p>
<div class="bar"><input id="q" type="search" placeholder="Meklēt valsti vai piegādes veidu" aria-label="Meklēt">
<select id="c" aria-label="Valsts"><option value="">Visas valstis</option>${opts}</select></div>
<p class="count" id="n"></p>
<div class="wrap"><table><thead><tr><th>Valsts</th><th>Piegādes veids</th><th>Veids</th><th>Svars</th><th class="n">Cena</th><th class="n">Dienas no</th><th class="n">Dienas līdz</th></tr></thead>
<tbody id="b">
${body}
</tbody></table></div>
<footer>Citām sistēmām: <a href="piegade.json">piegade.json</a> · tabula Excel: <a href="piegade.csv">piegade.csv</a>.
${rows.length} cenas, ${countries.length} valstis. Cenas un dienas maina Shopify – šeit tās atjaunojas pašas.</footer>
</main>
<script>
(function(){var q=document.getElementById('q'),c=document.getElementById('c'),n=document.getElementById('n'),rows=[].slice.call(document.querySelectorAll('#b tr'));
function f(){var t=q.value.trim().toLowerCase(),cc=c.value,k=0;rows.forEach(function(r){var ok=(!cc||r.getAttribute('data-c')===cc)&&(!t||r.getAttribute('data-t').indexOf(t)>=0);r.style.display=ok?'':'none';if(ok)k++;});n.textContent='Rādītas '+k+' no '+rows.length+' cenām';}
q.addEventListener('input',f);c.addEventListener('change',f);f();})();
</script></body></html>
`;
}

/** piegade.json saturs: rindas + kopsavilkums katrai valstij (lētākā cena un dienas no – līdz, aktīvie veidi). */
export function toShippingJson(rows, source, generated) {
  const countries = {};
  for (const r of rows) {
    const c = (countries[r.country] ??= { name: r.countryName, nameLv: r.countryNameLv, cheapest: null, daysMin: null, daysMax: null, methods: 0 });
    c.methods++;
    if (!r.active) continue;
    if (r.price > 0 && (c.cheapest == null || r.price < c.cheapest)) c.cheapest = r.price;
    if (r.daysMin != null) c.daysMin = c.daysMin == null ? r.daysMin : Math.min(c.daysMin, r.daysMin);
    if (r.daysMax != null) c.daysMax = c.daysMax == null ? r.daysMax : Math.max(c.daysMax, r.daysMax);
  }
  const profiles = [...new Map(rows.map((r) => [r.profile, { name: r.profile, default: r.defaultProfile }])).values()];
  return { generated, source, rates: rows.length, profiles, countries, rows };
}
