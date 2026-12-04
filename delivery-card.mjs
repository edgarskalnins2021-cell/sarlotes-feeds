// Piegādes kartiņa mājaslapā ← Shopify piegāde. "Robots" (GitHub darbs "Piegādes kartiņa"): katru rītu un ar pogu.
//
// Mājaslapas piegādes bloks (tēmā blocks/ai_gen_block_aee4668.liquid) rāda metaobjektus sidekick_delivery_method
// (viens ieraksts = viens piegādes veids vienai valstij) un sidekick_delivery_country (valstis). Robots tos salīdzina ar
// Shopify (Settings → Shipping and delivery, General profile) un atjauno tikai šos laukus:
//   customer_price_amount, customer_price_currency      – cena (tā pati, ko pircējs redz kasē)
//   free_shipping_enabled, free_shipping_threshold_*     – "bez maksas no …" (piem. Omniva Latvijā no 70 €)
//   customer_method_note                                – svars valodai neitrāli: "0–3 kg", "> 3 kg", "0–20 kg"
//   delivery_time_text                                  – piegādes dienas "2-3" (tēma pieliek "darba dienas" valodā)
//   visible_to_customer                                 – ierakstu, kura vairs nav Shopify, paslēpj (neizdzēš)
// Nosaukumus (customer_method_name), kārtību un pārējos laukus nemaina – tos var labot adminā (Content → Metaobjects).
// Jaunam Shopify piegādes veidam (kam kartiņā vēl nav ieraksta) izveido ierakstu ar Shopify nosaukumu. Pakomātu
// lietotnes tehniskos kodus (dpd_lv_pickuppoint …) kartiņā nerāda – tie ir dublikāti ar to pašu cenu.
//
// Kā atrod pāri: ieraksta handle beigās ir Shopify veida ID (piem. …-1312324288846-0kg). Ja tāda veida Shopify vairs
// nav (pakomātu lietotne to izveidoja no jauna ar citu ID) – pēc valsts + kurjers/pakomāts + DPD/Omniva + svara sākuma.
//
// Palaišana:  node delivery-card.mjs           – tikai parāda, ko mainītu (sausais tests, nekas netiek rakstīts)
//             APPLY=1 node delivery-card.mjs   – atjauno kartiņu Shopify
// Drošība: ja Shopify dati izskatās nepilni vai izmaiņu aizdomīgi daudz – neko neraksta (apiet var ar FORCE=1).
// Lietotnei "Salidzini XML" vajag read_shipping, read_metaobjects, write_metaobjects (versija salidzini-xml-3, 05.12.2026).

import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { methodType, isTechnical } from './shipping.mjs';
import { getToken, gql } from './generate.mjs';

const DAYS_API_VERSION = process.env.SHOPIFY_SHIPPING_API_VERSION || 'unstable';
export const METHOD_TYPE = 'sidekick_delivery_method';
export const COUNTRY_TYPE = 'sidekick_delivery_country';
export const HIDE_MARK = '[robots paslēpa]';
export const CREATE_MARK = '[robots pievienoja]';

// ---------- Shopify vaicājumi ----------

const PROFILES_QUERY = `{ deliveryProfiles(first: 20) { nodes { id name default profileLocationGroups { locationGroup { id } } } } }`;

// Stabilā versija: katrai cenai sava "metode" ar ID, kas sakrīt ar kartiņas handle (…/1312324288846?source=RateDefinition
// &source_id=1246575362382 → 1312324288846sourceratedefinitionsourceid1246575362382). Bez maksas – 0 € ar summas nosacījumu.
export const RATES_QUERY = `query($id: ID!, $group: ID!, $after: String) {
  deliveryProfile(id: $id) { profileLocationGroups(locationGroupId: $group) {
    locationGroupZones(first: 5, after: $after) { pageInfo { hasNextPage endCursor } nodes {
      zone { countries { code { countryCode restOfWorld } } }
      methodDefinitions(first: 25) { pageInfo { hasNextPage } nodes { id name active
        rateProvider { __typename ... on DeliveryRateDefinition { id price { amount currencyCode } } }
        methodConditions { field operator conditionCriteria { __typename ... on Weight { value unit } ... on MoneyV2 { amount currencyCode } } } } } } } } } }`;

// Dienas (minTransitTime / maxTransitTime) Shopify dod tikai versijā "unstable" – pēc cenas ID.
export const DAYS_QUERY = `query($id: ID!, $group: ID!, $after: String) {
  deliveryProfile(id: $id) { profileLocationGroups(locationGroupId: $group) {
    locationGroupZones(first: 2, after: $after) { pageInfo { hasNextPage endCursor } nodes {
      methodDefinitions(first: 10) { pageInfo { hasNextPage } nodes { id
        rateGroups(first: 3) { pageInfo { hasNextPage } nodes { rateProviders(first: 6) { pageInfo { hasNextPage } nodes { __typename
          ... on DeliveryRateDefinition { id minTransitTime maxTransitTime
            conditions { subject min { ... on Weight { value unit } ... on MoneyV2 { amount currencyCode } } } } } } } } } } } } } } }`;

const METAOBJECTS_QUERY = `query($type: String!, $after: String) { metaobjects(type: $type, first: 100, after: $after) {
  pageInfo { hasNextPage endCursor } nodes { id handle fields { key value } } } }`;

const UPDATE_MUTATION = `mutation($id: ID!, $metaobject: MetaobjectUpdateInput!) { metaobjectUpdate(id: $id, metaobject: $metaobject) {
  metaobject { id } userErrors { field message code } } }`;
const CREATE_MUTATION = `mutation($metaobject: MetaobjectCreateInput!) { metaobjectCreate(metaobject: $metaobject) {
  metaobject { id handle } userErrors { field message code } } }`;

// ---------- Palīgi ----------

const KG = { KILOGRAMS: 1, GRAMS: 0.001, POUNDS: 0.453592, OUNCES: 0.0283495 };
const toKg = (w) => (w?.value == null ? null : Math.round(Number(w.value) * (KG[w.unit] ?? 1) * 10000) / 10000);
const allNodes = (conn, what) => { if (conn?.pageInfo?.hasNextPage) throw new Error(`Shopify atdeva ne visus ${what}`); return conn?.nodes || []; };
/** gid://shopify/DeliveryRateDefinition/123?source=… → "123" */
export const numId = (gid) => String(gid ?? '').split('/').pop().split('?')[0];
/** Shopify ID tā, kā tas ir kartiņas handle: …/1312324288846?source=RateDefinition&source_id=1246575362382 → 1312324288846sourceratedefinitionsourceid1246575362382 */
export const idSlug = (gid) => String(gid ?? '').split('/').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
export const carrierOf = (text) => (/omniva/i.test(text) ? 'omniva' : /dpd/i.test(text) ? 'dpd' : '');
/** Svara sākums veselos kg: 3.0001 → 3 (tāpat kā handle beigās "-3kg"). */
export const bucketOf = (weightMin) => Math.floor((weightMin ?? 0) + 1e-6);
/** Pāra atslēga: valsts | kurjers/pakomāts | pārvadātājs (tikai pakomātiem) | svara sākums. */
export const groupKey = (cc, type, carrier, bucket) => [cc, type, type === 'locker' ? carrier : '', bucket].join('|');
const fieldMap = (node) => Object.fromEntries((node.fields || []).map((f) => [f.key, f.value]));
const dec = (n) => String(Math.round(Number(n) * 100) / 100);
const niceKg = (v) => { const n = Math.round(v); return Math.abs(v - n) < 0.01 ? n : Math.round(v * 10) / 10; };

/** Svars kartiņai, valodai neitrāli: "0–3 kg", "> 3 kg", "3–10 kg"; bez svara robežām – tukšs. */
export function weightNote(r) {
  const min = r.weightMin != null && r.weightMin > 0.001 ? r.weightMin : 0;
  const max = r.weightMax ?? null;
  if (!min && max == null) return '';
  if (max == null) return `> ${niceKg(min)} kg`;
  return `${niceKg(min)}–${niceKg(max)} kg`;
}

/** Dienas kartiņai: "2-3" vai "3" (tēma tās saprot un pieliek "darba dienas" apmeklētāja valodā). */
export const daysText = (d) => (d ? (d.min === d.max ? String(d.min) : `${d.min}-${d.max}`) : null);

/** Kartiņas handle → valsts, Shopify ID un svara sākums. method-be-import-dpd-be-pickuppoint-1353329901902-0kg */
export function parseHandle(handle) {
  const m = /^method-([a-z]{2})-(.*)-(\d{6,}(?:source[a-z]+?sourceid\d+)?)-(\d+)kg$/.exec(String(handle || ''));
  return m ? { cc: m[1].toUpperCase(), nameSlug: m[2], slug: m[3], bucket: Number(m[4]) } : null;
}

// ---------- Shopify dati → cenas ----------

/**
 * Stabilās versijas zonas → cenas (viena rinda katrai valstij un cenai). Bez maksas varianti (0 € no pasūtījuma summas)
 * netiek rādīti atsevišķi – tie kļūst par freeFrom pie tā paša veida maksas cenām (kā kartiņā "bez maksas no 70 €").
 */
export function shopRates(zones) {
  const all = [];
  for (const z of zones) {
    const ccs = (z.zone?.countries || []).filter((c) => c.code?.countryCode && !c.code.restOfWorld).map((c) => c.code.countryCode);
    for (const m of allNodes(z.methodDefinitions, 'piegādes veidus')) {
      const rp = m.rateProvider;
      const r = { weightMin: null, weightMax: null, cartMin: null, cartMax: null };
      for (const c of m.methodConditions || []) {
        const weight = /WEIGHT/i.test(c.field);
        const k = (weight ? 'weight' : 'cart') + (/GREATER/i.test(c.operator) ? 'Min' : 'Max');
        r[k] = weight ? toKg(c.conditionCriteria) : (c.conditionCriteria?.amount != null ? Number(c.conditionCriteria.amount) : null);
      }
      const price = rp?.price?.amount != null ? Number(rp.price.amount) : null;
      for (const cc of ccs) {
        all.push({ cc, id: m.id, slug: idSlug(m.id), base: numId(m.id), rateId: rp?.id ? numId(rp.id) : null, name: m.name,
          active: m.active !== false, technical: isTechnical(m.name), type: methodType(m.name), carrier: carrierOf(m.name),
          price, currency: rp?.price?.currencyCode || 'EUR', ...r, bucket: bucketOf(r.weightMin) });
      }
    }
  }
  const free = all.filter((x) => x.price === 0 && x.cartMin != null);
  const rates = all.filter((x) => !free.includes(x));
  for (const x of rates) {
    const from = free.filter((y) => y.active && y.cc === x.cc && y.base === x.base).map((y) => y.cartMin);
    x.freeFrom = from.length ? Math.min(...from) : null;
  }
  return rates;
}

/** "unstable" zonas → dienas pēc cenas ID (un rezervei pēc veida ID + svara sākuma). */
export function daysIndex(zones) {
  const byRate = new Map();
  const byMethod = new Map();
  for (const z of zones) {
    for (const m of allNodes(z.methodDefinitions, 'piegādes veidus')) {
      for (const g of allNodes(m.rateGroups, 'cenu grupas')) {
        for (const r of allNodes(g.rateProviders, 'cenas')) {
          if (r.__typename !== 'DeliveryRateDefinition' || r.minTransitTime == null || r.maxTransitTime == null) continue;
          const d = { min: Math.round(Number(r.minTransitTime) / 86400), max: Math.round(Number(r.maxTransitTime) / 86400) };
          if (r.id) byRate.set(numId(r.id), d);
          const w = (r.conditions || []).find((c) => /WEIGHT/i.test(c.subject));
          const key = `${numId(m.id)}|${bucketOf(toKg(w?.min))}`;
          if (!byMethod.has(key)) byMethod.set(key, d);
        }
      }
    }
  }
  return { byRate, byMethod };
}
export const daysFor = (rate, idx) => (idx ? idx.byRate.get(rate.rateId) ?? idx.byMethod.get(`${rate.base}|${rate.bucket}`) ?? null : null);

// ---------- Plāns: ko mainīt ----------

const DECIMAL_KEYS = new Set(['customer_price_amount', 'free_shipping_threshold_amount']);
const same = (key, a, b) => (DECIMAL_KEYS.has(key)
  ? a != null && a !== '' && b != null && b !== '' && Number(a) === Number(b)
  : String(a ?? '') === String(b ?? ''));

/** Kādiem jābūt kartiņas laukiem pēc Shopify cenas r (un dienām d). */
export function desiredFields(r, d) {
  const cur = r.currency || 'EUR';
  const want = {
    customer_price_amount: dec(r.price),
    customer_price_currency: cur,
    customer_method_note: weightNote(r),
    free_shipping_enabled: r.freeFrom != null ? 'true' : 'false',
  };
  if (r.freeFrom != null) {
    want.free_shipping_threshold_amount = dec(r.freeFrom);
    want.free_shipping_threshold_currency = cur;
  }
  const t = daysText(d);
  if (t) want.delivery_time_text = t;
  return want;
}

const typeLv = (type, carrier) => (type === 'locker' ? `pakomāts${carrier ? ` ${carrier === 'dpd' ? 'DPD' : 'Omniva'}` : ''}` : 'kurjers');

/**
 * Salīdzina kartiņas ierakstus ar Shopify cenām.
 * cards: [{ id, handle, f: { lauks: vērtība } }], countries: [{ id, code }], rates: shopRates(), days: daysIndex() vai null.
 * Atgriež { updates, hides, creates, warnings, unchanged, matched: { id, key } } – nekas netiek rakstīts.
 */
export function planSync({ cards, countries, rates, days = null, today = new Date().toISOString().slice(0, 10) }) {
  const countryById = new Map(countries.map((c) => [c.id, c]));
  const countryByCode = new Map(countries.map((c) => [c.code, c]));
  // Aktīvie veidi (izslēgtos kasē nerāda – kartiņā arī ne). Pārvadātāja aprēķinātai cenai (bez fiksētas cenas) kartiņu neaiztiek.
  const active = rates.filter((r) => r.active);
  const priced = (r) => r.price != null && Number.isFinite(r.price);
  const bySlug = new Map(active.map((r) => [`${r.cc}|${r.slug}`, r]));
  const groups = new Map();
  for (const r of active) {
    const k = groupKey(r.cc, r.type, r.carrier, r.bucket);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  // Cilvēka nosaukums pirms tehniskā koda; ja abi – lētākā cena.
  const pick = (list) => [...list].sort((a, b) => Number(a.technical) - Number(b.technical) || a.price - b.price)[0];
  const plan = { updates: [], hides: [], creates: [], warnings: [], unchanged: 0, matched: { id: 0, key: 0 } };
  const covered = new Set();
  const maxSort = new Map();

  for (const card of cards) {
    const f = card.f;
    const h = parseHandle(card.handle);
    const cc = countryById.get(f.country)?.code || h?.cc;
    const sort = Number(f.sort_order);
    if (cc && Number.isFinite(sort)) maxSort.set(cc, Math.max(maxSort.get(cc) ?? 0, sort));
    if (!h || !cc) { plan.warnings.push(`${card.handle}: nevar nolasīt valsti vai Shopify ID – neaiztieku`); continue; }
    const text = `${h.nameSlug} ${f.customer_method_name || ''}`;
    const key = groupKey(cc, methodType(text), carrierOf(text), h.bucket);
    let r = bySlug.get(`${cc}|${h.slug}`);
    let how = 'id';
    if (!r && groups.has(key)) { r = pick(groups.get(key)); how = 'key'; }
    const name = f.customer_method_name || h.nameSlug;
    const visible = f.visible_to_customer === 'true'; // tēma rāda tikai tad, ja "true"
    if (r && !priced(r)) { plan.warnings.push(`${cc} ${name}: Shopify cenu aprēķina pārvadātājs – kartiņā neaiztieku`); plan.unchanged++; continue; }
    if (!r) {
      if (visible) {
        const note = `${f.internal_note ? `${f.internal_note}\n` : ''}${HIDE_MARK} ${today}: Shopify šī piegādes veida vairs nav`;
        plan.hides.push({ id: card.id, handle: card.handle, cc, label: `${name} (${typeLv(...key.split('|').slice(1, 3))})`,
          price: f.customer_price_amount, fields: { visible_to_customer: 'false', internal_note: note } });
      } else plan.unchanged++;
      continue;
    }
    plan.matched[how]++;
    covered.add(groupKey(r.cc, r.type, r.carrier, r.bucket));
    const want = desiredFields(r, daysFor(r, days));
    const changes = [];
    for (const [k, v] of Object.entries(want)) if (!same(k, f[k], v)) changes.push({ key: k, from: f[k] ?? null, to: v });
    // Bezmaksas teksts (badge) rāda summu – ja slieksnis mainījies vai bez maksas vairs nav, vecais teksts būtu nepareizs.
    if (f.free_shipping_badge_text && changes.some((c) => c.key.startsWith('free_shipping_'))) {
      changes.push({ key: 'free_shipping_badge_text', from: f.free_shipping_badge_text, to: '' });
    }
    // Robota paslēpts ieraksts, kura veids Shopify atkal ir – parāda atpakaļ (paša paslēptos neaiztiek).
    if (!visible && String(f.internal_note || '').includes(HIDE_MARK)) {
      const note = String(f.internal_note).split('\n').filter((l) => !l.includes(HIDE_MARK)).join('\n');
      changes.push({ key: 'visible_to_customer', from: 'false', to: 'true' }, { key: 'internal_note', from: f.internal_note, to: note });
    }
    const label = `${name} (${typeLv(r.type, r.carrier)}${r.bucket ? `, ${weightNote(r)}` : ''})`;
    if (changes.length) plan.updates.push({ id: card.id, handle: card.handle, cc, label, how, shopify: r.name, changes });
    else plan.unchanged++;
  }

  for (const [k, all] of groups) {
    if (covered.has(k)) continue;
    const list = all.filter(priced);
    if (!list.length) continue;
    const human = list.filter((r) => !r.technical);
    if (!human.length) { plan.warnings.push(`${list[0].cc}: Shopify ir tikai tehniskais kods "${list[0].name}" – kartiņā nepievienoju`); continue; }
    const r = pick(human);
    const country = countryByCode.get(r.cc);
    if (!country) { plan.warnings.push(`${r.cc}: kartiņā nav šīs valsts – "${r.name}" nepievienoju (valsti pievieno adminā)`); continue; }
    const sort = (maxSort.get(r.cc) ?? 0) + 1;
    maxSort.set(r.cc, sort);
    const slugName = String(r.name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    plan.creates.push({ cc: r.cc, label: `${r.name} (${typeLv(r.type, r.carrier)})`,
      handle: `method-${r.cc.toLowerCase()}-auto-${slugName || 'piegade'}-${r.slug}-${r.bucket}kg`,
      fields: { enabled: 'true', visible_to_customer: 'true', sort_order: String(sort), customer_method_name: r.name, country: country.id,
        ...desiredFields(r, daysFor(r, days)), internal_note: `${CREATE_MARK} ${today}: no Shopify "${r.name}"` } });
  }
  return plan;
}

/** Drošība: kad neko nerakstīt (Shopify dati nepilni vai izmaiņu aizdomīgi daudz). Tukšs saraksts – viss kārtībā. */
export function planProblems(plan, { cards, rates }) {
  const problems = [];
  const countries = new Set(rates.map((r) => r.cc)).size;
  if (countries < 20) problems.push(`Shopify atdeva tikai ${countries} valstis (parasti ap 36)`);
  if (rates.length < 40) problems.push(`Shopify atdeva tikai ${rates.length} cenas`);
  if (cards.length < 20) problems.push(`kartiņā atrasti tikai ${cards.length} ieraksti`);
  const visible = cards.filter((c) => c.f.visible_to_customer === 'true').length;
  const maxHide = Math.max(6, Math.ceil(visible * 0.15));
  if (plan.hides.length > maxHide) problems.push(`būtu jāpaslēpj ${plan.hides.length} ieraksti (drīkst līdz ${maxHide})`);
  const prices = plan.updates.filter((u) => u.changes.some((c) => c.key === 'customer_price_amount'));
  const maxPrices = Math.max(10, Math.ceil(visible * 0.5));
  if (prices.length > maxPrices) problems.push(`mainītos ${prices.length} cenas (drīkst līdz ${maxPrices})`);
  if (plan.creates.length > 10) problems.push(`būtu jāpievieno ${plan.creates.length} jauni ieraksti (drīkst līdz 10)`);
  const odd = [...plan.updates.flatMap((u) => u.changes), ...plan.creates.map((c) => ({ key: 'customer_price_amount', to: c.fields.customer_price_amount }))]
    .filter((c) => c.key === 'customer_price_amount' && !(Number(c.to) >= 0 && Number(c.to) < 1000));
  if (odd.length) problems.push(`nesaprātīga cena (${odd.map((c) => c.to).join(', ')})`);
  return problems;
}

// ---------- Pārskats (latviski) ----------

const FIELD_LV = { customer_price_amount: 'cena', customer_price_currency: 'valūta', customer_method_note: 'svars',
  delivery_time_text: 'dienas', free_shipping_enabled: 'bez maksas', free_shipping_threshold_amount: 'bez maksas no',
  free_shipping_threshold_currency: 'valūta (bez maksas)', free_shipping_badge_text: 'bez maksas teksts',
  visible_to_customer: 'redzams', internal_note: 'piezīme' };
const show = (v) => (v == null || v === '' ? '—' : String(v).replace(/\n/g, ' '));
const changeText = (c) => `${FIELD_LV[c.key] || c.key}: ${show(c.from)} → ${show(c.to)}`;
const md = (s) => String(s).replace(/\|/g, '\\|');

export function reportLines(plan, { apply, rates, cards, days, problems }) {
  const countries = new Set(rates.map((r) => r.cc)).size;
  const head = apply ? 'Piegādes kartiņa – atjaunošana' : 'Piegādes kartiņa – sausais tests (nekas netiek mainīts)';
  const lines = [`## ${head}`, '',
    `Shopify: ${countries} valstis, ${rates.length} cenas, dienas ${days ? 'no Shopify' : '**nav nolasāmas** (dienas paliek kā bija)'}. `
    + `Kartiņā: ${cards.length} ieraksti. Atrasti pēc ID ${plan.matched.id}, pēc valsts un veida ${plan.matched.key}.`, '',
    `Mainās: **${plan.updates.length}** · paslēpt: **${plan.hides.length}** · jauni: **${plan.creates.length}** · bez izmaiņām: ${plan.unchanged}`, ''];
  if (problems.length) lines.push(`> ⛔ **Neko neraksta:** ${problems.join('; ')}.`, '');
  const order = (a, b) => a.cc.localeCompare(b.cc) || a.label.localeCompare(b.label);
  if (plan.updates.length) {
    lines.push('### Mainās', '', '| Valsts | Piegādes veids | Kas mainās |', '|---|---|---|');
    for (const u of [...plan.updates].sort(order)) lines.push(`| ${u.cc} | ${md(u.label)} | ${md(u.changes.map(changeText).join('; '))} |`);
    lines.push('');
  }
  if (plan.hides.length) {
    lines.push('### Paslēpt (Shopify šī veida vairs nav)', '', '| Valsts | Piegādes veids | Cena kartiņā |', '|---|---|---|');
    for (const x of [...plan.hides].sort(order)) lines.push(`| ${x.cc} | ${md(x.label)} | ${show(x.price)} |`);
    lines.push('');
  }
  if (plan.creates.length) {
    lines.push('### Jauni ieraksti (no Shopify)', '', '| Valsts | Piegādes veids | Cena | Svars | Dienas |', '|---|---|---|---|---|');
    for (const x of [...plan.creates].sort(order)) {
      lines.push(`| ${x.cc} | ${md(x.label)} | ${x.fields.customer_price_amount} | ${show(x.fields.customer_method_note)} | ${show(x.fields.delivery_time_text)} |`);
    }
    lines.push('');
  }
  if (plan.warnings.length) lines.push('### Brīdinājumi', '', ...plan.warnings.map((w) => `- ${md(w)}`), '');
  return lines;
}

// ---------- Shopify lasīšana un rakstīšana ----------

async function zonesOf(token, query, version, profileId, groupId) {
  const zones = [];
  let after = null;
  for (let page = 0; page < 200; page++) {
    const conn = (await gql(token, query, { id: profileId, group: groupId, after }, version))
      .deliveryProfile?.profileLocationGroups?.[0]?.locationGroupZones;
    if (!conn) return zones;
    zones.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) return zones;
    after = conn.pageInfo.endCursor;
  }
  throw new Error('pārāk daudz piegādes zonu');
}

/** General profile (noklusētais) – cenas (stabilā versija) un dienas ("unstable"; ja nestrādā – null). */
export async function fetchShopify(token) {
  const profiles = (await gql(token, PROFILES_QUERY)).deliveryProfiles.nodes;
  const p = profiles.find((x) => x.default) || profiles[0];
  if (!p) throw new Error('Shopify nav neviena piegādes profila');
  const zones = [];
  const daysZones = [];
  let daysError = null;
  for (const g of p.profileLocationGroups) zones.push(...await zonesOf(token, RATES_QUERY, undefined, p.id, g.locationGroup.id));
  try {
    for (const g of p.profileLocationGroups) daysZones.push(...await zonesOf(token, DAYS_QUERY, DAYS_API_VERSION, p.id, g.locationGroup.id));
  } catch (err) { daysError = String(err.message).slice(0, 300); }
  return { profile: p.name, zones, days: daysError ? null : daysIndex(daysZones), daysError };
}

async function allMetaobjects(token, type) {
  const out = [];
  let after = null;
  for (let page = 0; page < 50; page++) {
    const conn = (await gql(token, METAOBJECTS_QUERY, { type, after })).metaobjects;
    out.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) return out;
    after = conn.pageInfo.endCursor;
  }
  throw new Error(`pārāk daudz ierakstu (${type})`);
}

export async function fetchCard(token) {
  const countries = (await allMetaobjects(token, COUNTRY_TYPE)).map((n) => {
    const f = fieldMap(n);
    return { id: n.id, code: String(f.country_code || '').trim().toUpperCase(), f };
  });
  const cards = (await allMetaobjects(token, METHOD_TYPE)).map((n) => ({ id: n.id, handle: n.handle, f: fieldMap(n) }));
  return { countries, cards };
}

async function applyPlan(token, plan) {
  const errors = [];
  const fieldsOf = (obj) => Object.entries(obj).map(([key, value]) => ({ key, value: String(value ?? '') }));
  const run = async (what, query, variables, field) => {
    try {
      const res = (await gql(token, query, variables))[field];
      if (res?.userErrors?.length) errors.push(`${what}: ${res.userErrors.map((e) => e.message).join('; ')}`);
    } catch (err) { errors.push(`${what}: ${String(err.message).slice(0, 300)}`); }
  };
  for (const u of plan.updates) {
    await run(`${u.cc} ${u.label}`, UPDATE_MUTATION, { id: u.id, metaobject: { fields: u.changes.map((c) => ({ key: c.key, value: String(c.to ?? '') })) } }, 'metaobjectUpdate');
  }
  for (const x of plan.hides) await run(`${x.cc} ${x.label} (paslēpt)`, UPDATE_MUTATION, { id: x.id, metaobject: { fields: fieldsOf(x.fields) } }, 'metaobjectUpdate');
  for (const x of plan.creates) {
    await run(`${x.cc} ${x.label} (jauns)`, CREATE_MUTATION, { metaobject: { type: METHOD_TYPE, handle: x.handle, fields: fieldsOf(x.fields) } }, 'metaobjectCreate');
  }
  return errors;
}

async function main() {
  const apply = process.env.APPLY === '1';
  if (!process.env.SHOPIFY_CLIENT_ID || !process.env.SHOPIFY_CLIENT_SECRET) throw new Error('Nav SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET');
  const token = await getToken();
  const shop = await fetchShopify(token);
  if (shop.daysError) console.log(`::warning title=Piegādes dienas::Shopify dienas nav nolasāmas (${shop.daysError}) – dienas kartiņā paliek kā bija`);
  const rates = shopRates(shop.zones);
  const { countries, cards } = await fetchCard(token);
  const plan = planSync({ cards, countries, rates, days: shop.days });
  const problems = planProblems(plan, { cards, rates });
  const lines = reportLines(plan, { apply, rates, cards, days: shop.days, problems });
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  const total = plan.updates.length + plan.hides.length + plan.creates.length;
  if (!apply) {
    console.log(`::notice title=Piegādes kartiņa (sausais tests)::Mainītos ${plan.updates.length}, paslēptu ${plan.hides.length}, jauni ${plan.creates.length}. Nekas netika mainīts.`);
    if (problems.length) console.log(`::warning title=Piegādes kartiņa::Atjaunojot tiktu apturēts: ${problems.join('; ')}`);
    return;
  }
  if (problems.length && process.env.FORCE !== '1') {
    console.log(`::error title=Piegādes kartiņa::Neko nerakstīju: ${problems.join('; ')}. Pārbaudi Shopify; ja viss pareizi – palaid ar FORCE=1.`);
    process.exitCode = 1;
    return;
  }
  if (!total) { console.log('::notice title=Piegādes kartiņa::Viss jau sakrīt ar Shopify – nekas nav jāmaina.'); return; }
  const errors = await applyPlan(token, plan);
  if (errors.length) {
    console.log(`::error title=Piegādes kartiņa::${errors.length} kļūdas: ${errors.slice(0, 10).join(' | ')}`);
    process.exitCode = 1;
  }
  console.log(`::notice title=Piegādes kartiņa::Atjaunoti ${plan.updates.length}, paslēpti ${plan.hides.length}, jauni ${plan.creates.length}${errors.length ? ` (kļūdas: ${errors.length})` : ''}.`);
}

// Palaiž tikai tad, ja failu izpilda tieši (node delivery-card.mjs), nevis importē testos.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
