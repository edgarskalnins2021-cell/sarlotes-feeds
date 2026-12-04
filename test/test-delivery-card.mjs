// Piegādes kartiņas robots (delivery-card.mjs) – pārbaudes: node test/test-delivery-card.mjs
// Dati kā īstie Shopify (05.12.2026): stabilās versijas ID kartiņas handle, pakomātu lietotnes no jauna izveidoti veidi
// (vecais ID kartiņā), tehniskie dublikāti, Omniva Latvijā bez maksas no 70 €, kurjers bez svara robežām (EE).
import assert from 'node:assert/strict';
import { shopRates, daysIndex, daysFor, planSync, planProblems, parseHandle, idSlug, numId, weightNote, daysText, groupKey,
  reportLines, HIDE_MARK, CREATE_MARK, RATES_QUERY, DAYS_QUERY } from '../delivery-card.mjs';

// Vaicājumos iekavas līdzsvarā (GraphQL sintakse – citādi Shopify "unexpected end of file")
for (const [name, q] of Object.entries({ RATES_QUERY, DAYS_QUERY })) {
  let depth = 0;
  for (const ch of q) { if (ch === '{') depth++; if (ch === '}') depth--; assert.ok(depth >= 0, `${name}: lieka }`); }
  assert.equal(depth, 0, `${name}: trūkst }`);
}

const DAY = 86400;
const W = (v) => ({ __typename: 'Weight', value: v, unit: 'KILOGRAMS' });
const M = (v) => ({ __typename: 'MoneyV2', amount: String(v), currencyCode: 'EUR' });
const conn = (nodes, more = false) => ({ pageInfo: { hasNextPage: more }, nodes });
const MD = 'gid://shopify/DeliveryMethodDefinition/';
const RD = 'gid://shopify/DeliveryRateDefinition/';
const cond = (min, max) => [
  ...(min != null ? [{ field: 'TOTAL_WEIGHT', operator: 'GREATER_THAN_OR_EQUAL_TO', conditionCriteria: W(min) }] : []),
  ...(max != null ? [{ field: 'TOTAL_WEIGHT', operator: 'LESS_THAN_OR_EQUAL_TO', conditionCriteria: W(max) }] : [])];
const m = (id, name, rateId, price, conditions) => ({ id: MD + id, name, active: true,
  rateProvider: { __typename: 'DeliveryRateDefinition', id: RD + rateId, price: M(price) }, methodConditions: conditions });
// Kurjers ar 2 cenām: 0–3 kg un virs 3 kg (otrā – sintētisks ID ar ?source=RateDefinition&source_id=…)
const courier = (id, name, r1, p1, r2, p2) => [m(id, name, r1, p1, cond(0, 3)),
  m(`${id}?source=RateDefinition&source_id=${r2}`, name, r2, p2, cond(3.0001, null))];
const free = (id, sourceId, cartMin) => ({ id: `${MD}${id}?source=RateRangeCondition&source_id=${sourceId}`, name: 'x', active: true,
  rateProvider: { __typename: 'DeliveryRateDefinition', id: `${RD}0?source=RateRangeCondition&source_id=${sourceId}`, price: M('0.0') },
  methodConditions: [{ field: 'TOTAL_PRICE', operator: 'GREATER_THAN_OR_EQUAL_TO', conditionCriteria: M(cartMin) }] });
const zone = (cc, methods) => ({ zone: { countries: [{ code: { countryCode: cc, restOfWorld: false } }] }, methodDefinitions: conn(methods) });

const lvOmnivaFree = free('1406223548750', '514438758734', '70.0');
lvOmnivaFree.name = 'Omniva - Piegādājam uz tuvāko pakomātu norādītajai adresei';
const lvTechFree = free('1453915799886', '514438824270', '70.0');
lvTechFree.name = 'omniva_lv_pickuppoint';

const zones = [
  zone('AT', courier('1312324616526', 'Lieferung per Kurierdienst', '1246466900302', '17.9', '1246575526222', '28.9')),
  zone('BE', [...courier('1312352665934', 'Levering via koerierdienst / Livraison par transporteur', '1246494949710', '14.9', '1246575690062', '19.9'),
    m('1353329967438', 'DPD - Levering bij de dichtstbijzijnde pakketautomaat op basis van het opgegeven adres', '1287618363726', '22.9', cond(0, 20)),
    m('1453910098254', 'dpd_be_pickuppoint', '1388313575758', '22.9', cond(0, 20))]),
  zone('BG', courier('1312377962830', 'Доставка с куриер', '1246520246606', '21.9', '1246575722830', '36.9')),
  zone('EE', [m('1296815325518', 'Kulleriga kohaletoimetamine', '1230947287374', '15.9', []),
    m('1332106035534', 'DPD - Toimetame lähimasse pakiautomaati märgitud aadressi alusel', '1266249236814', '6.99', cond(0, 30)),
    m('1332106068302', 'Omniva - Toimetame lähimasse pakiautomaati märgitud aadressi alusel', '1266249269582', '5.99', cond(0, 30)),
    m('1453910655310', 'dpd_ee_pickuppoint', '1388314132814', '6.99', cond(0, 30)),
    m('1453913899342', 'omniva_ee_pickuppoint', '1388317376846', '5.99', cond(0, 30))]),
  zone('LV', [m('1406223024462', 'DPD - Piegādājam uz tuvāko pakomātu norādītajai adresei', '1340460040526', '4.99', cond(0, 30)),
    m('1406223548750', 'Omniva - Piegādājam uz tuvāko pakomātu norādītajai adresei', '1340460564814', '3.3', cond(0, 30)), lvOmnivaFree,
    ...courier('1406224531790', 'Piegāde ar kurjeru', '1340461580622', '11.9', '1340461613390', '15.9'),
    m('1453915570510', 'dpd_lv_pickuppoint', '1388319048014', '4.99', cond(0, 30)),
    m('1453915799886', 'omniva_lv_pickuppoint', '1388319277390', '3.3', cond(0, 30)), lvTechFree]),
  zone('PL', [...courier('1312444088654', 'Dostawa kurierem', '1246587191630', '10.9', '1246587224398', '13.9'),
    m('1453620068686', 'DPD - Dostawa do najbliższego automatu paczkowego na podstawie podanego adresu', '1388022006094', '12.9', cond(0, 20)),
    m('1454057652558', 'dpd_pl_pickuppoint', '1388461130062', '12.9', cond(0, 20))]),
  // Jauns pakomāts Itālijā (kartiņā vēl nav) un Norvēģijā tikai tehniskais kods (nepievieno)
  zone('IT', [...courier('1312436257102', 'Consegna tramite corriere', '1246579097934', '20.9', '1246579130702', '23.9'),
    m('1460000000001', 'DPD - Consegna al locker più vicino', '1390000000001', '24.9', cond(0, 20)),
    m('1460000000002', 'dpd_it_pickuppoint', '1390000000002', '24.9', cond(0, 20))]),
  zone('NO', [...courier('1312444055886', 'Levering med budtjeneste', '1246587126094', '23.9', '1246587158862', '33.9'),
    m('1460000000003', 'dpd_no_pickuppoint', '1390000000003', '29.9', cond(0, 20))]),
];

// Dienas ("unstable"): pēc cenas ID; Omniva LV 2–3, pārējie 3–5, PL pakomāts 4–6
const rd = (id, d, min) => ({ __typename: 'DeliveryRateDefinition', id: RD + id, minTransitTime: d[0] * DAY, maxTransitTime: d[1] * DAY,
  conditions: min == null ? [] : [{ subject: 'PACKAGE_WEIGHT', min: W(min) }] });
const um = (id, rates) => ({ id: MD + id, rateGroups: conn([{ rateProviders: conn(rates) }]) });
const daysZones = [
  { methodDefinitions: conn([um('1406223548750', [rd('1340460564814', [2, 3], 0)]), um('1406223024462', [rd('1340460040526', [3, 5], 0)]),
    um('1406224531790', [rd('1340461580622', [3, 5], 0), rd('1340461613390', [3, 5], 3.0001)])]) },
  { methodDefinitions: conn([um('1453620068686', [rd('1388022006094', [4, 6], 0)]),
    // AT kurjers: cenu ID nav – dienas pēc veida ID un svara sākuma
    um('1312324616526', [{ ...rd('x', [3, 5], 0), id: null }, { ...rd('y', [4, 6], 3.0001), id: null }])]) },
];

const countries = ['AT', 'BE', 'BG', 'EE', 'LV', 'PL', 'IT', 'NO'].map((cc, i) => ({ id: `gid://shopify/Metaobject/19000${i}`, code: cc }));
const cid = (cc) => countries.find((c) => c.code === cc).id;
let n = 0;
const card = (handle, fields) => ({ id: `gid://shopify/Metaobject/9${String(++n).padStart(3, '0')}`, handle,
  f: { enabled: 'true', visible_to_customer: 'true', customer_price_currency: 'EUR', free_shipping_enabled: 'false',
    free_shipping_threshold_amount: '0.0', free_shipping_threshold_currency: 'EUR', delivery_time_text: null, sort_order: '1', ...fields,
    country: countries.find((c) => c.code === handle.slice(7, 9).toUpperCase())?.id ?? null } });
const cards = [
  card('method-at-import-lieferung-per-kurierdienst-1312324616526-0kg', { customer_method_name: 'Lieferung per Kurierdienst', customer_method_note: '< 3 kg', customer_price_amount: '17.9' }),
  card('method-at-import-lieferung-per-kurierdienst-1312324616526sourceratedefinitionsourceid1246575526222-3kg', { customer_method_name: 'Lieferung per Kurierdienst', customer_method_note: '3 kg <', customer_price_amount: '28.9', sort_order: '3' }),
  card('method-at-import-dpd-at-pickuppoint-1353327411534-0kg', { customer_method_name: 'Lieferung an einen Paketautomaten', customer_method_note: '< 30 kg', customer_price_amount: '19.99' }),
  card('method-be-import-levering-via-koerierdienst-livraison-par-transporteur-1312352665934-0kg', { customer_method_name: 'Levering via koerierdienst / Livraison par transporteur', customer_method_note: '< 3 kg', customer_price_amount: '14.9' }),
  card('method-be-import-levering-via-koerierdienst-livraison-par-transporteur-1312352665934sourceratedefinitionsourceid1246575690062-3kg', { customer_method_name: 'Levering via koerierdienst / Livraison par transporteur', customer_method_note: '3 kg <', customer_price_amount: '19.9' }),
  card('method-be-import-dpd-be-pickuppoint-1353329901902-0kg', { customer_method_name: 'Levering bij een pakketautomaat', customer_method_note: '< 30 kg', customer_price_amount: '22.9' }),
  card('method-bg-import-method-1312377962830-0kg', { customer_method_name: 'Доставка с куриер', customer_method_note: '< 3 kg', customer_price_amount: '21.9' }),
  card('method-bg-import-method-1312377962830sourceratedefinitionsourceid1246575722830-3kg', { customer_method_name: 'Доставка с куриер', customer_method_note: '3 kg <', customer_price_amount: '36.9' }),
  card('method-bg-import-dpd-bg-pickuppoint-1353330098510-0kg', { customer_method_name: 'Доставка до автомат за пратки', customer_method_note: '< 30 kg', customer_price_amount: '31.99', internal_note: 'Edgara piezīme' }),
  card('method-ee-import-kulleriga-kohaletoimetamine-1296815325518-0kg', { customer_method_name: 'Kulleriga kohaletoimetamine', customer_method_note: null, customer_price_amount: '15.9' }),
  card('method-ee-import-dpd-toimetame-l-himasse-pakiautomaati-m-rgitud-aadressi-alusel-1332106035534-0kg', { customer_method_name: 'DPD - Tarne pakiautomaati', customer_method_note: '< 30 kg', customer_price_amount: '6.99' }),
  card('method-ee-import-omniva-toimetame-l-himasse-pakiautomaati-m-rgitud-aadressi-alusel-1332106068302-0kg', { customer_method_name: 'Omniva - Tarne pakiautomaati', customer_method_note: '< 30 kg', customer_price_amount: '5.99' }),
  card('method-lv-import-dpd-pieg-d-jam-uz-tuv-ko-pakom-tu-nor-d-tajai-adresei-1406223024462-0kg', { customer_method_name: 'DPD - Piegāde ar pakomātu', customer_method_note: '< 30 kg', customer_price_amount: '4.99' }),
  card('method-lv-import-omniva-pieg-d-jam-uz-tuv-ko-pakom-tu-nor-d-tajai-adresei-1406223548750-0kg', { customer_method_name: 'Omniva - Piegāde ar pakomātu', customer_method_note: '< 30 kg', customer_price_amount: '3.3', free_shipping_enabled: 'true', free_shipping_threshold_amount: '70.0', free_shipping_badge_text: 'bezmaksas no 70,00 €' }),
  card('method-lv-import-pieg-de-ar-kurjeru-1406224531790-0kg', { customer_method_name: 'Piegāde ar kurjeru', customer_method_note: '< 3 kg', customer_price_amount: '11.9' }),
  card('method-lv-import-pieg-de-ar-kurjeru-1406224531790sourceratedefinitionsourceid1340461613390-3kg', { customer_method_name: 'Piegāde ar kurjeru', customer_method_note: '3.0001 kg <', customer_price_amount: '15.9' }),
  card('method-pl-import-dostawa-kurierem-1312444088654-0kg', { customer_method_name: 'Dostawa kurierem', customer_method_note: '0–3 kg', customer_price_amount: '10.9' }),
  card('method-pl-import-dostawa-kurierem-1312444088654sourceratedefinitionsourceid1246587224398-3kg', { customer_method_name: 'Dostawa kurierem', customer_method_note: '> 3 kg', customer_price_amount: '13.9' }),
  card('method-pl-import-dpd-pl-pickuppoint-1453620035918-0kg', { customer_method_name: 'Dostawa do automatu paczkowego', customer_method_note: '< 30 kg', customer_price_amount: '11.9' }),
  // Itālijas kurjers: robota paslēpts (atkal ir Shopify → parāda) un "virs 3 kg" – paša paslēpts (paliek paslēpts)
  card('method-it-import-consegna-tramite-corriere-1312436257102-0kg', { customer_method_name: 'Consegna tramite corriere', customer_method_note: '0–3 kg', customer_price_amount: '20.9', visible_to_customer: 'false', internal_note: `${HIDE_MARK} 2026-12-01: Shopify šī piegādes veida vairs nav` }),
  card('method-it-import-consegna-tramite-corriere-1312436257102sourceratedefinitionsourceid1246579130702-3kg', { customer_method_name: 'Consegna tramite corriere', customer_method_note: '> 3 kg', customer_price_amount: '23.9', visible_to_customer: 'false', sort_order: '4' }),
  card('method-no-import-levering-med-budtjeneste-1312444055886-0kg', { customer_method_name: 'Levering med budtjeneste', customer_method_note: '0–3 kg', customer_price_amount: '23.9' }),
  card('method-no-import-levering-med-budtjeneste-1312444055886sourceratedefinitionsourceid1246587158862-3kg', { customer_method_name: 'Levering med budtjeneste', customer_method_note: '> 3 kg', customer_price_amount: '33.9' }),
  card('nederigs-handle', { customer_method_name: 'Kaut kas', customer_price_amount: '1' }),
];

// ---------- Palīgi ----------
assert.deepEqual(parseHandle('method-au-import-courier-delivery-1312324288846sourceratedefinitionsourceid1246575362382-3kg'),
  { cc: 'AU', nameSlug: 'import-courier-delivery', slug: '1312324288846sourceratedefinitionsourceid1246575362382', bucket: 3 });
assert.deepEqual(parseHandle('method-se-import-dpd-leverans-till-n-rmaste-paketbox-utifr-n-den-angivna-adressen-1453621150030-0kg'),
  { cc: 'SE', nameSlug: 'import-dpd-leverans-till-n-rmaste-paketbox-utifr-n-den-angivna-adressen', slug: '1453621150030', bucket: 0 });
assert.equal(parseHandle('nederigs-handle'), null);
assert.equal(idSlug(`${MD}1312324288846?source=RateDefinition&source_id=1246575362382`), '1312324288846sourceratedefinitionsourceid1246575362382');
assert.equal(idSlug(`${MD}1312324288846`), '1312324288846');
assert.equal(numId(`${RD}0?source=RateRangeCondition&source_id=514438758734`), '0');
assert.equal(weightNote({ weightMin: 0, weightMax: 3 }), '0–3 kg');
assert.equal(weightNote({ weightMin: 3.0001, weightMax: null }), '> 3 kg');
assert.equal(weightNote({ weightMin: 0, weightMax: 20 }), '0–20 kg');
assert.equal(weightNote({ weightMin: 3.0001, weightMax: 10 }), '3–10 kg');
assert.equal(weightNote({ weightMin: 0, weightMax: 2.5 }), '0–2.5 kg');
assert.equal(weightNote({ weightMin: null, weightMax: null }), '');
assert.equal(daysText({ min: 2, max: 3 }), '2-3');
assert.equal(daysText({ min: 3, max: 3 }), '3');
assert.equal(daysText(null), null);
assert.equal(groupKey('LV', 'courier', 'dpd', 3), 'LV|courier||3', 'kurjeram pārvadātājs atslēgā neietilpst');

// ---------- Shopify cenas ----------
const rates = shopRates(zones);
const rate = (cc, name, bucket = 0) => rates.find((r) => r.cc === cc && r.name.startsWith(name) && r.bucket === bucket);
assert.equal(rates.filter((r) => r.price === 0).length, 0, 'bezmaksas varianti nav atsevišķas cenas');
assert.equal(rate('LV', 'Omniva').freeFrom, 70, 'Omniva LV bez maksas no 70 €');
assert.equal(rate('LV', 'omniva_lv').freeFrom, 70);
assert.equal(rate('LV', 'DPD').freeFrom, null);
assert.equal(rate('LV', 'Piegāde ar kurjeru', 3).price, 15.9);
assert.equal(rate('LV', 'Piegāde ar kurjeru', 3).slug, '1406224531790sourceratedefinitionsourceid1340461613390');
assert.deepEqual([rate('BE', 'DPD').type, rate('BE', 'DPD').carrier, rate('BE', 'DPD').weightMax], ['locker', 'dpd', 20]);
assert.equal(rate('BE', 'dpd_be').technical, true);
assert.equal(rate('EE', 'Kulleriga').type, 'courier');
assert.equal(rate('EE', 'Omniva').carrier, 'omniva');
assert.equal(rate('BG', 'Доставка').type, 'courier', 'kirilicā – kurjers');

// ---------- Dienas ----------
const days = daysIndex(daysZones);
assert.deepEqual(daysFor(rate('LV', 'Omniva'), days), { min: 2, max: 3 });
assert.deepEqual(daysFor(rate('LV', 'Piegāde ar kurjeru', 3), days), { min: 3, max: 5 });
assert.deepEqual(daysFor(rate('AT', 'Lieferung', 3), days), { min: 4, max: 6 }, 'pēc veida ID un svara sākuma');
assert.equal(daysFor(rate('BG', 'Доставка'), days), null);
assert.equal(daysFor(rate('LV', 'Omniva'), null), null);

// ---------- Plāns ----------
const plan = planSync({ cards, countries, rates, days, today: '2026-12-05' });
const upd = (handlePart) => plan.updates.find((u) => u.handle.includes(handlePart));
const change = (u, key) => u?.changes.find((c) => c.key === key);

// PL pakomāts: vecais ID (1453620035918) – atrod pēc valsts + pakomāts + DPD + 0 kg; cena 11.9 → 12.9, svars 0–20 kg, dienas 4-6
const pl = upd('1453620035918');
assert.equal(pl.how, 'key');
assert.deepEqual(change(pl, 'customer_price_amount'), { key: 'customer_price_amount', from: '11.9', to: '12.9' });
assert.equal(change(pl, 'customer_method_note').to, '0–20 kg');
assert.equal(change(pl, 'delivery_time_text').to, '4-6');
assert.equal(pl.shopify.startsWith('DPD - Dostawa'), true, 'cilvēka nosaukums pirms tehniskā koda');
// BE pakomāts: tas pats, cena nemainās
const be = upd('1353329901902');
assert.equal(be.how, 'key');
assert.equal(change(be, 'customer_price_amount'), undefined);
assert.equal(change(be, 'customer_method_note').to, '0–20 kg');
// LV: atrod pēc ID; Omniva – bez maksas paliek, teksts (badge) netiek aiztikts, svars 0–30 kg, dienas 2-3
const lvo = upd('1406223548750');
assert.equal(lvo.how, 'id');
assert.equal(change(lvo, 'free_shipping_enabled'), undefined);
assert.equal(change(lvo, 'free_shipping_threshold_amount'), undefined, '70 = 70.0');
assert.equal(change(lvo, 'free_shipping_badge_text'), undefined);
assert.equal(change(lvo, 'customer_method_note').to, '0–30 kg');
assert.equal(change(lvo, 'delivery_time_text').to, '2-3');
assert.equal(change(upd('1406224531790sourceratedefinitionsourceid1340461613390'), 'customer_method_note').to, '> 3 kg');
assert.equal(change(upd('method-lv-import-pieg-de-ar-kurjeru-1406224531790-0kg'), 'customer_method_note').to, '0–3 kg');
// AT kurjers virs 3 kg: dienas pēc veida ID
assert.equal(change(upd('1246575526222'), 'delivery_time_text').to, '4-6');
// EE kurjers bez svara robežām: svars paliek tukšs, nekas nemainās (dienu nav)
assert.equal(plan.updates.some((u) => u.handle.includes('1296815325518')), false);
// PL kurjers jau kārtībā, dienu nav → bez izmaiņām
assert.equal(plan.updates.some((u) => u.handle.includes('method-pl-import-dostawa-kurierem-1312444088654-0kg')), false);
// AT un BG pakomāti – Shopify vairs nav → paslēpt (ar piezīmi, sākotnējā piezīme saglabājas)
assert.deepEqual(plan.hides.map((h) => h.cc).sort(), ['AT', 'BG']);
const bg = plan.hides.find((h) => h.cc === 'BG');
assert.equal(bg.fields.visible_to_customer, 'false');
assert.equal(bg.fields.internal_note, `Edgara piezīme\n${HIDE_MARK} 2026-12-05: Shopify šī piegādes veida vairs nav`);
// IT kurjers 0–3: robota paslēpts → parāda atpakaļ, piezīmi notīra; virs 3 kg – paša paslēpts → paliek paslēpts
const it = upd('method-it-import-consegna-tramite-corriere-1312436257102-0kg');
assert.deepEqual(change(it, 'visible_to_customer'), { key: 'visible_to_customer', from: 'false', to: 'true' });
assert.equal(change(it, 'internal_note').to, '');
assert.equal(plan.updates.some((u) => u.handle.includes('1246579130702') && change(u, 'visible_to_customer')), false);
// Jauns: IT pakomāts ar cilvēka nosaukumu; NO – tikai tehniskais kods → brīdinājums, nepievieno
assert.equal(plan.creates.length, 1);
const nu = plan.creates[0];
assert.equal(nu.cc, 'IT');
assert.equal(nu.fields.customer_method_name, 'DPD - Consegna al locker più vicino');
assert.equal(nu.fields.customer_price_amount, '24.9');
assert.equal(nu.fields.customer_method_note, '0–20 kg');
assert.equal(nu.fields.country, cid('IT'));
assert.equal(nu.fields.sort_order, '5', 'aiz lielākā kārtas numura valstī');
assert.equal(nu.fields.visible_to_customer, 'true');
assert.ok(nu.fields.internal_note.startsWith(CREATE_MARK));
assert.equal(nu.handle, 'method-it-auto-dpd-consegna-al-locker-piu-vicino-1460000000001-0kg');
assert.ok(parseHandle(nu.handle), 'jaunā handle robots nākamreiz atpazīst');
assert.ok(plan.warnings.some((w) => w.startsWith('NO:') && w.includes('dpd_no_pickuppoint')));
assert.ok(plan.warnings.some((w) => w.startsWith('nederigs-handle')));
// Tehniskie dublikāti netiek pievienoti (BE, EE, LV, PL pakomātiem kartiņā jau ir ieraksts)
assert.equal(plan.creates.some((c) => /_pickuppoint/.test(c.fields.customer_method_name)), false);

// Otrreiz pēc atjaunošanas – nekas vairs nemainās (izņemot jau paslēptos)
const after = cards.map((c) => {
  const u = plan.updates.find((x) => x.id === c.id);
  const h = plan.hides.find((x) => x.id === c.id);
  const f = { ...c.f };
  for (const ch of u?.changes || []) f[ch.key] = ch.to;
  Object.assign(f, h?.fields || {});
  return { ...c, f };
});
const created = plan.creates.map((x, i) => ({ id: `new${i}`, handle: x.handle, f: x.fields }));
const again = planSync({ cards: [...after, ...created], countries, rates, days, today: '2026-12-06' });
assert.equal(again.updates.length, 0, JSON.stringify(again.updates));
assert.equal(again.hides.length, 0);
assert.equal(again.creates.length, 0);

// Bez maksas slieksnis mainās (70 → 80): jauns slieksnis un vecais teksts (badge "70,00 €") tiek notīrīts
const ratesFree80 = rates.map((r) => (r.cc === 'LV' && r.freeFrom === 70 ? { ...r, freeFrom: 80 } : r));
const p80 = planSync({ cards, countries, rates: ratesFree80, days, today: '2026-12-05' });
const lv80 = p80.updates.find((u) => u.handle.includes('1406223548750'));
assert.equal(change(lv80, 'free_shipping_threshold_amount').to, '80');
assert.equal(change(lv80, 'free_shipping_badge_text').to, '');

// Pārvadātāja aprēķināta cena (bez fiksētas cenas): kartiņu neaiztiek, nepaslēpj; ieraksts ar visible_to_customer = null
// (tēma to nerāda) netiek "paslēpts" vēlreiz
const calcZone = zone('CH', [{ id: `${MD}1312444940622`, name: 'Lieferung per Kurierdienst', active: true,
  rateProvider: { __typename: 'DeliveryParticipant' }, methodConditions: [] }]);
const chCountry = { id: 'gid://shopify/Metaobject/190099', code: 'CH' };
const chCards = [
  { id: 'ch1', handle: 'method-ch-import-lieferung-per-kurierdienst-1312444940622-0kg', f: { country: chCountry.id, customer_method_name: 'Lieferung per Kurierdienst', customer_price_amount: '22.9', visible_to_customer: 'true' } },
  { id: 'ch2', handle: 'method-ch-import-dpd-ch-pickuppoint-1399999999999-0kg', f: { country: chCountry.id, customer_method_name: 'Paketautomat', customer_price_amount: '19.9', visible_to_customer: null } },
];
const pCalc = planSync({ cards: chCards, countries: [chCountry], rates: shopRates([calcZone]), days: null, today: '2026-12-05' });
assert.equal(pCalc.updates.length + pCalc.hides.length + pCalc.creates.length, 0, JSON.stringify(pCalc));
assert.ok(pCalc.warnings.some((w) => w.includes('aprēķina pārvadātājs')));
assert.equal(pCalc.unchanged, 2);

// ---------- Drošība ----------
assert.ok(planProblems(plan, { cards, rates }).some((p) => p.includes('valstis')), 'testā tikai 8 valstis → apstāties');
const many = { rates: Array.from({ length: 80 }, (_, i) => ({ cc: `C${i % 36}` })), cards: Array.from({ length: 90 }, () => ({ f: { visible_to_customer: 'true' } })) };
assert.deepEqual(planProblems({ updates: [], hides: [], creates: [] }, many), []);
assert.ok(planProblems({ updates: [], hides: Array(20).fill({}), creates: [] }, many)[0].includes('paslēpj 20'));
const priceChange = { changes: [{ key: 'customer_price_amount', to: '9.9' }] };
assert.ok(planProblems({ updates: Array(50).fill(priceChange), hides: [], creates: [] }, many)[0].includes('50 cenas'));
assert.ok(planProblems({ updates: [{ changes: [{ key: 'customer_price_amount', to: 'NaN' }] }], hides: [], creates: [] }, many)[0].includes('nesaprātīga'));
assert.ok(planProblems({ updates: [], hides: [], creates: [] }, { ...many, rates: many.rates.slice(0, 30) }).some((p) => p.includes('cenas')));

// ---------- Pārskats ----------
const text = reportLines(plan, { apply: false, rates, cards, days, problems: [] }).join('\n');
assert.ok(text.includes('sausais tests'));
assert.ok(text.includes('| PL | Dostawa do automatu paczkowego (pakomāts DPD) | cena: 11.9 → 12.9; svars: < 30 kg → 0–20 kg; dienas: — → 4-6 |'), text);
assert.ok(text.includes('### Paslēpt'));
assert.ok(text.includes('| BG | Доставка до автомат за пратки (pakomāts DPD) | 31.99 |'));
assert.ok(text.includes('### Jauni ieraksti'));
assert.ok(reportLines(plan, { apply: true, rates, cards, days: null, problems: ['x'] }).join('\n').includes('⛔ **Neko neraksta:** x'));

console.log(`delivery-card: ${plan.updates.length} izmaiņas, ${plan.hides.length} paslēpt, ${plan.creates.length} jauni – visas pārbaudes izietas`);
