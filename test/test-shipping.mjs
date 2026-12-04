// Piegādes dati no Shopify (shipping.mjs: piegade.json, piegade.csv, piegade.html, Google piegāde) – pārbaudes:
// node test/test-shipping.mjs
import assert from 'node:assert/strict';
import { normalizeShippingUnstable, normalizeShippingStable, carryDays, liveShipping, googleTransit, methodType, lockerService,
  isTechnical, toShippingCsv, toShippingHtml, toShippingJson, visibleRows, weightText, SHIPPING_CSV_COLUMNS } from '../shipping.mjs';
import { withLiveShipping } from '../generate.mjs';
import { CONFIG, comMarkets, shippingOptions, pickShipping } from '../feed-core.mjs';

const DAY = 86400;
const kgW = (v) => (v == null ? null : { value: v, unit: 'KILOGRAMS' });
const eurM = (v) => (v == null ? null : { amount: String(v), currencyCode: 'EUR' });
const conn = (nodes, more = false) => ({ pageInfo: { hasNextPage: more }, nodes });
const rate = (price, d, weight) => ({ __typename: 'DeliveryRateDefinition', price: eurM(price), minTransitTime: d[0] * DAY, maxTransitTime: d[1] * DAY,
  conditions: weight ? [{ subject: 'PACKAGE_WEIGHT', min: kgW(weight[0]), max: kgW(weight[1]) }] : [] });
const method = (name, rates, extra = {}) => ({ name, active: true, rateGroups: conn([{ rateProviders: conn(rates) }]), freeConditions: [], ...extra });
const zone = (name, countries, methods) => ({ zone: { name, countries: countries.map(([cc, n]) => ({ code: { countryCode: cc, restOfWorld: false }, name: n })) },
  methodDefinitions: conn(methods) });

// Kā īstie Shopify dati (04.12.2026, API "unstable"): nosaukumi valstu valodās, tehniskie dublikāti, Omniva bez maksas no 70 €.
const general = { name: 'General profile', default: true, zones: [
  zone('Austria', [['AT', 'Austria']], [method('Lieferung per Kurierdienst', [rate(17.9, [3, 5], [0, 3]), rate(28.9, [3, 5], [3.0001, null])])]),
  zone('Belgium', [['BE', 'Belgium']], [
    method('Levering via koerierdienst / Livraison par coursier', [rate(14.9, [3, 5], [0, 3]), rate(19.9, [3, 5], [3.0001, null])]),
    method('DPD - Levering bij de dichtstbijzijnde pakketautomaat', [rate(22.9, [3, 5], [0, 30])]),
    method('dpd_be_pickuppoint', [rate(22.9, [3, 5], [0, 30])])]),
  zone('Estonia', [['EE', 'Estonia']], [
    method('Kulleriga kohaletoimetamine', [rate(15.9, [3, 5])]),
    method('DPD - Toimetame lähimasse pakiautomaati', [rate(6.99, [3, 5], [0, 30])]),
    method('Omniva - Toimetame lähimasse pakiautomaati', [rate(5.99, [2, 3], [0, 30])]),
    method('omniva_ee_pickuppoint', [rate(5.99, [2, 3], [0, 30])])]),
  zone('Latvia', [['LV', 'Latvia']], [
    method('Piegāde ar kurjeru', [rate(11.9, [3, 5], [0, 3]), rate(15.9, [3, 5], [3.0001, null])]),
    method('Omniva - Piegādājam uz tuvāko pakomātu', [rate(3.3, [2, 3], [0, 30])],
      { freeConditions: [{ subject: 'TOTAL_CART_VALUE', min: eurM(70), max: null }] }),
    method('Izslēgts kurjers', [rate(9.9, [1, 2])], { active: false })]),
  zone('Greece', [['GR', 'Greece']], [method('Παράδοση με courier', [rate(29.9, [6, 8], [0, 3]), rate(56.9, [6, 8], [3.0001, null])])]),
  zone('Rest of world', [], []),
] };
general.zones[5].zone.countries = [{ code: { countryCode: null, restOfWorld: true }, name: 'Rest of world' }];
const custom = { name: 'Lielgabarīta preces', default: false, zones: [
  zone('Latvia', [['LV', 'Latvia']], [method('Kravas piegāde', [{ __typename: 'DeliveryParticipant', carrierService: { name: 'DPD Latvija' } }])]),
] };

const rows = normalizeShippingUnstable([general, custom]);

// ---------- Rindas ----------
assert.ok(rows.every((r) => r.country && r.country.length === 2), 'bez "Rest of world"');
const by = (cc, method, price) => rows.filter((r) => r.country === cc && r.method.startsWith(method) && (price === undefined || r.price === price));
const at = by('AT', 'Lieferung');
assert.equal(at.length, 2);
assert.deepEqual(at.map((r) => [r.price, r.weightMin, r.weightMax, r.daysMin, r.daysMax, r.type]),
  [[17.9, 0, 3, 3, 5, 'courier'], [28.9, 3.0001, null, 3, 5, 'courier']]);
assert.equal(at[0].countryNameLv, 'Austrija');
assert.equal(at[0].countryName, 'Austria');
assert.equal(at[0].profile, 'General profile');
assert.equal(at[0].defaultProfile, true);
// Omniva Latvijā: 3,30 € un bez maksas no 70 € (svars – kā metodes cenai: līdz 30 kg; dienas tās pašas)
const om = by('LV', 'Omniva');
assert.equal(om.length, 2);
const free = om.find((r) => r.free);
assert.deepEqual([free.price, free.cartMin, free.cartMax, free.weightMin, free.weightMax, free.daysMin, free.daysMax, free.currency],
  [0, 70, null, 0, 30, 2, 3, 'EUR']);
assert.equal(om.find((r) => !r.free).price, 3.3);
assert.equal(by('LV', 'Izslēgts')[0].active, false, 'izslēgtais veids ir datos, bet nav aktīvs');
// Pārvadātāja aprēķins (bez fiksētas cenas) – citā profilā
const cargo = by('LV', 'Kravas')[0];
assert.equal(cargo.price, null);
assert.equal(cargo.carrier, 'DPD Latvija');
assert.equal(cargo.defaultProfile, false);
assert.equal(cargo.profile, 'Lielgabarīta preces');
// Kārtība: pēc valsts nosaukuma latviski, tad kurjers, pakomāts
assert.deepEqual([...new Set(rows.map((r) => r.country))], ['AT', 'BE', 'GR', 'EE', 'LV'], 'Austrija, Beļģija, Grieķija, Igaunija, Latvija');
const be = rows.filter((r) => r.country === 'BE');
assert.deepEqual(be.map((r) => r.type), ['courier', 'courier', 'locker', 'locker']);
assert.equal(be[3].method, 'dpd_be_pickuppoint', 'tehniskais nosaukums – aiz cilvēka nosaukuma');
assert.equal(be[3].technical, true);
// Nogriezts saraksts (hasNextPage) → kļūda, nevis klusām nepilni dati
assert.throws(() => normalizeShippingUnstable([{ name: 'P', default: true, zones: [{ ...general.zones[0], methodDefinitions: conn([], true) }] }]), /ne visus/);

// ---------- Kurjers vai pakomāts, tehniskie nosaukumi ----------
for (const [name, type] of [['Lieferung per Kurierdienst', 'courier'], ['Levering via koerierdienst / Livraison par coursier', 'courier'],
  ['Kulleriga kohaletoimetamine', 'courier'], ['Παράδοση με courier', 'courier'], ['Courier delivery', 'courier'],
  ['Consegna tramite corriere', 'courier'], ['Piegāde ar kurjeru', 'courier'], ['Doručenie kuriérom', 'courier'],
  ['Entrega por mensajería', 'courier'], ['Dostawa kurierem', 'courier'], ['Pristatymas kurjeriu', 'courier'], ['DPD kurjers', 'courier'],
  ['DPD - Levering bij de dichtstbijzijnde pakketautomaat', 'locker'], ['DPD - Toimetame lähimasse pakiautomaati', 'locker'],
  ['Omniva - Piegādājam uz tuvāko pakomātu', 'locker'], ['DPD - Delivery to the nearest parcel locker', 'locker'],
  ['DPD - Entrega en la taquilla de paquetes', 'locker'], ['dpd_lv_pickuppoint', 'locker'], ['omniva_ee_pickuppoint', 'locker'],
  ['Paczkomat InPost', 'locker'], ['Omniva', 'locker'], ['Standard', 'courier']]) {
  assert.equal(methodType(name), type, name);
}
assert.equal(lockerService('Omniva - Toimetame'), 'Omniva parcel locker');
assert.equal(lockerService('dpd_be_pickuppoint'), 'DPD parcel locker');
assert.equal(lockerService('Paczkomat InPost'), 'Parcel locker');
assert.ok(isTechnical('dpd_lv_pickuppoint') && isTechnical('omniva_ee_pickuppoint'));
assert.ok(!isTechnical('DPD - Piegādājam') && !isTechnical('Omniva') && !isTechnical('Kulleriga kohaletoimetamine'));

// ---------- Google: kopējais laiks = Shopify dienas (apstrāde 0–1 + ceļā) ----------
assert.deepEqual(googleTransit({ daysMin: 3, daysMax: 5 }), [3, 4]);
assert.deepEqual(googleTransit({ daysMin: 2, daysMax: 3 }), [2, 2]);
assert.deepEqual(googleTransit({ daysMin: 5, daysMax: 5 }), [5, 5], 'nekad min > max');
assert.deepEqual(googleTransit({ daysMin: 6, daysMax: 8 }, [1, 2]), [5, 6]);
assert.equal(googleTransit({ daysMin: null, daysMax: 5 }), null);

// ---------- liveShipping: Google plūsmu piegāde vienai valstij ----------
const lAt = liveShipping(rows, 'AT', { handling: [0, 1] });
assert.deepEqual(lAt.handling, [0, 1]);
assert.equal(lAt.source, 'shopify');
assert.deepEqual(lAt.locker, [], 'Austrijā pakomāta Shopify nav');
assert.deepEqual(lAt.courier, [
  { service: 'Courier', price: 17.9, minGrams: 0, maxGrams: 3000, minPrice: null, maxPrice: null, transit: [3, 4] },
  { service: 'Courier', price: 28.9, minGrams: 3000.1, maxGrams: null, minPrice: null, maxPrice: null, transit: [3, 4] }]);
const lBe = liveShipping(rows, 'BE');
assert.equal(lBe.locker.length, 1, 'tehniskais dublikāts (tāda pati cena) netiek dubultots');
assert.deepEqual(lBe.locker[0], { service: 'DPD parcel locker', price: 22.9, minGrams: 0, maxGrams: 30000, minPrice: null, maxPrice: null, transit: [3, 4] });
const lEe = liveShipping(rows, 'EE');
assert.deepEqual(lEe.courier, [{ service: 'Courier', price: 15.9, minGrams: null, maxGrams: null, minPrice: null, maxPrice: null, transit: [3, 4] }]);
assert.deepEqual(lEe.locker.map((o) => [o.service, o.price, o.transit]), [['Omniva parcel locker', 5.99, [2, 2]], ['DPD parcel locker', 6.99, [3, 4]]]);
const lLv = liveShipping(rows, 'LV');
assert.ok(!lLv.courier.some((o) => o.price === 9.9), 'izslēgtais veids netiek likts');
assert.ok(!lLv.courier.concat(lLv.locker).some((o) => o.price == null), 'pārvadātāja aprēķins (bez cenas) netiek likts');
assert.deepEqual(lLv.locker.find((o) => o.price === 0), { service: 'Omniva parcel locker', price: 0, minGrams: 0, maxGrams: 30000, minPrice: 70,
  maxPrice: null, transit: [2, 2] });
assert.equal(liveShipping(rows, 'PT'), null, 'valsts bez Shopify piegādes → null (plūsmai – CONFIG)');
assert.equal(liveShipping(null, 'AT'), null);
// Cits profils (ne General) plūsmās netiek ņemts
assert.equal(liveShipping(rows.filter((r) => r.profile !== 'General profile'), 'LV'), null);

// ---------- pickShipping: lētākais, kas der pēc svara un cenas ----------
const o = shippingOptions(lLv);
assert.equal(pickShipping(o.locker, 500, 12).price, 3.3);
assert.equal(pickShipping(o.locker, 500, 75).price, 0, 'no 70 € – Omniva bez maksas');
assert.equal(pickShipping(o.locker, 35000, 75), null, 'pakomāts > 30 kg neder');
assert.equal(pickShipping(o.courier, 3000, 10).price, 11.9, 'tieši 3 kg – vēl līdz 3 kg');
assert.equal(pickShipping(o.courier, 3000.1, 10).price, 15.9);
assert.equal(pickShipping(o.courier, 50000, 10, true).price, 15.9, 'smagāka par visām robežām – smagākā pakāpe');
// Vecais CONFIG formāts → tie paši varianti
const cfgAt = shippingOptions(comMarkets(CONFIG).find((m) => m.country === 'AT').shipping);
assert.deepEqual(cfgAt.courier.map((x) => [x.price, x.minGrams, x.maxGrams, x.transit]), [[17.9, null, 3000, null], [28.9, 3000, null, null]]);
assert.deepEqual(cfgAt.locker, []);
const cfgEe = shippingOptions(CONFIG.googleMarkets.common.shipping);
assert.deepEqual(cfgEe.locker.map((x) => [x.service, x.price, x.maxGrams, x.transit]), [['Omniva parcel locker', 5.99, 30000, [3, 4]]]);
assert.deepEqual(cfgEe.courier.map((x) => [x.price, x.maxGrams, x.transit]), [[15.9, null, [3, 4]]]);

// ---------- withLiveShipping (generate.mjs): Shopify vai CONFIG ----------
const mkAt = { key: 'googleComAt', file: 'google-com-at.xml.gz', market: comMarkets(CONFIG).find((m) => m.country === 'AT') };
const wAt = withLiveShipping(mkAt, rows);
assert.equal(wAt.shippingFrom, 'shopify');
assert.equal(wAt.market.shipping.courier[1].price, 28.9);
assert.equal(wAt.market.query, 'country=AT', 'pārējais tirgus nemainās');
const wEe = withLiveShipping({ key: 'googleEe', file: 'google-ee-en.xml.gz', market: CONFIG.googleMarkets.ee }, rows);
assert.equal(wEe.shippingFrom, 'shopify');
assert.deepEqual(wEe.market.shipping.handling, [0, 1], 'EE/LT apstrāde – kā CONFIG common');
assert.equal(CONFIG.googleMarkets.ee.shipping, undefined, 'CONFIG netiek mainīts');
const noLog = console.log;
console.log = () => {};
const wPt = withLiveShipping({ key: 'x', file: 'x', market: { ...mkAt.market, country: 'PT' } }, rows);
console.log = noLog;
assert.equal(wPt.shippingFrom, 'config');
assert.equal(wPt.market.shipping.courier.price, 17.9, 'CONFIG piegāde paliek');
assert.equal(withLiveShipping(mkAt, null).shippingFrom, 'config');

// ---------- Stabilā versija (bez dienām) + dienas no iepriekšējā piegade.json ----------
const stableProfile = { name: 'General profile', default: true, zones: [
  { zone: { name: 'Austria', countries: [{ code: { countryCode: 'AT', restOfWorld: false }, name: 'Austria' }] }, methodDefinitions: conn([
    { name: 'Lieferung per Kurierdienst', active: true, rateProvider: { __typename: 'DeliveryRateDefinition', price: eurM(17.9) },
      methodConditions: [{ field: 'TOTAL_WEIGHT', operator: 'GREATER_THAN_OR_EQUAL_TO', conditionCriteria: { __typename: 'Weight', value: 0, unit: 'KILOGRAMS' } },
        { field: 'TOTAL_WEIGHT', operator: 'LESS_THAN_OR_EQUAL_TO', conditionCriteria: { __typename: 'Weight', value: 3000, unit: 'GRAMS' } }] },
    { name: 'Lieferung per Kurierdienst', active: true, rateProvider: { __typename: 'DeliveryRateDefinition', price: eurM(28.9) },
      methodConditions: [{ field: 'TOTAL_WEIGHT', operator: 'GREATER_THAN_OR_EQUAL_TO', conditionCriteria: { __typename: 'Weight', value: 3.0001, unit: 'KILOGRAMS' } }] }]) },
  { zone: { name: 'Latvia', countries: [{ code: { countryCode: 'LV', restOfWorld: false }, name: 'Latvia' }] }, methodDefinitions: conn([
    { name: 'Omniva - Piegādājam uz tuvāko pakomātu', active: true, rateProvider: { __typename: 'DeliveryRateDefinition', price: eurM(0) },
      methodConditions: [{ field: 'TOTAL_PRICE', operator: 'GREATER_THAN_OR_EQUAL_TO', conditionCriteria: { __typename: 'MoneyV2', ...eurM(70) } }] }]) },
] };
const srows = normalizeShippingStable([stableProfile]);
assert.deepEqual(srows.map((r) => [r.country, r.price, r.weightMin, r.weightMax, r.cartMin, r.free, r.daysMin]),
  [['AT', 17.9, 0, 3, null, false, null], ['AT', 28.9, 3.0001, null, null, false, null], ['LV', 0, null, null, 70, true, null]]);
const carried = carryDays(srows, rows);
assert.equal(carried, 2, 'Austrijas dienas no iepriekšējā (Omniva bez maksas – citas svara robežas, neatbilst)');
assert.deepEqual([srows[0].daysMin, srows[0].daysMax, srows[0].daysFromPrevious], [3, 5, true]);

// ---------- piegade.csv (latviešu Excel) ----------
const csv = toShippingCsv(rows);
assert.ok(csv.startsWith('﻿'), 'BOM – Excel rāda garumzīmes');
const lines = csv.slice(1).split('\r\n');
assert.equal(lines[0], SHIPPING_CSV_COLUMNS.join(';'));
assert.equal(lines.length, rows.length + 2, 'virsraksts + rindas + tukša beigās');
assert.equal(lines[1], 'AT;Austrija;Lieferung per Kurierdienst;kurjers;17,9;EUR;0;3;;;;3;5;jā;;General profile');
assert.ok(lines.includes('AT;Austrija;Lieferung per Kurierdienst;kurjers;28,9;EUR;3,0001;;;;;3;5;jā;;General profile'));
assert.ok(lines.some((l) => l.startsWith('LV;Latvija;Omniva - Piegādājam uz tuvāko pakomātu;pakomāts;0;EUR;0;30;70;;jā;2;3;jā;;')));
assert.ok(lines.some((l) => l.startsWith('BE;Beļģija;dpd_be_pickuppoint;pakomāts;22,9;') && l.endsWith(';jā;jā;General profile')));
assert.ok(lines.some((l) => l.startsWith('LV;Latvija;Kravas piegāde;kurjers;;;') && l.endsWith('Lielgabarīta preces')));
assert.equal(toShippingCsv([{ ...rows[0], method: 'A; "B"' }]).split('\r\n')[1].split(';')[2], '"A', 'semikols un pēdiņas – pēdiņās');

// ---------- piegade.html (panelis) ----------
const data = toShippingJson(rows, 'unstable', '2026-12-04T12:05:00Z');
assert.equal(data.rates, rows.length);
assert.deepEqual(data.profiles, [{ name: 'General profile', default: true }, { name: 'Lielgabarīta preces', default: false }]);
assert.deepEqual(data.countries.AT, { name: 'Austria', nameLv: 'Austrija', cheapest: 17.9, daysMin: 3, daysMax: 5, methods: 2 });
assert.deepEqual([data.countries.EE.cheapest, data.countries.EE.daysMin, data.countries.EE.daysMax], [5.99, 2, 5]);
assert.equal(data.countries.LV.cheapest, 3.3, 'izslēgtais 9,90 € un bez maksas neskaitās');
const vis = visibleRows(rows);
assert.ok(!vis.some((r) => r.method === 'dpd_be_pickuppoint' || r.method === 'omniva_ee_pickuppoint'), 'tehniskie dublikāti panelī nav');
assert.equal(vis.length, rows.length - 2);
const html = toShippingHtml(data);
assert.ok(html.startsWith('<!doctype html>\n<html lang="lv">'));
assert.ok(html.includes('<title>Piegādes cenas un laiki</title>'));
assert.ok(html.includes('<th class="n">Dienas no</th><th class="n">Dienas līdz</th>'), 'dienas no un līdz – atsevišķās kolonnās');
assert.ok(html.includes('atjaunots 04.12.2026'), 'Rīgas laiks, latviešu datums');
assert.ok(html.includes('14:05'));
assert.ok(html.includes('<td class="n p">17,90 €</td><td class="n a" data-l="Dienas no">3</td><td class="n b" data-l="Dienas līdz">5</td>'));
assert.ok(html.includes('<td class="w">līdz 3 kg</td>') && html.includes('<td class="w">virs 3 kg</td>') && html.includes('<td class="w">jebkurš</td>'));
assert.ok(html.includes('@media (max-width:700px)'), 'telefonā – kartītes ar cenu un dienām (bez sāniskas ritināšanas)');
assert.ok(html.includes('<b>bez maksas</b> no 70,00 €'));
assert.ok(html.includes('Παράδοση με courier'));
assert.ok(html.includes('class="off"') && html.includes('izslēgts'), 'izslēgtais veids – pelēks');
assert.ok(html.includes('<option value="LV">Latvija (LV)</option>'));
assert.ok(html.includes('Lielgabarīta preces'), 'vairāki profili – profila nosaukums redzams');
assert.ok(html.includes('href="piegade.json"') && html.includes('href="piegade.csv"'));
assert.ok(!html.includes('dpd_be_pickuppoint'));
assert.ok(toShippingHtml({ ...data, rows: [{ ...rows[0], method: '<script>x</script> & "y"' }] }).includes('&lt;script&gt;x&lt;/script&gt; &amp; &quot;y&quot;'));
assert.ok(toShippingHtml({ ...data, source: 'stable' }).includes('pēdējās zināmās'));
assert.equal(weightText({ weightMin: 0.5, weightMax: 2 }), '0,5–2 kg');

console.log('Piegādes pārbaudes izietas:', rows.length, 'rindas,', vis.length, 'panelī');
