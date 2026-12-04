// Pagaidu pārbaude (netiek apvienota): piegādes dati ar īstiem Shopify datiem, bez publicēšanas. Pirms apvienošanas dzēš.
import { mkdir, writeFile } from 'node:fs/promises';
import { fetchShipping, withLiveShipping } from './generate.mjs';
import { toShippingJson, toShippingCsv, toShippingHtml, visibleRows } from './shipping.mjs';
import { CONFIG, comMarkets, shippingOptions } from './feed-core.mjs';

const STORE = process.env.SHOPIFY_STORE || 'sarlotesaudumi.myshopify.com';
const tokenRes = await fetch(`https://${STORE}/admin/oauth/access_token`, {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.SHOPIFY_CLIENT_ID, client_secret: process.env.SHOPIFY_CLIENT_SECRET }),
});
const token = (await tokenRes.json()).access_token;
const note = (title, msg) => console.log(`::notice title=${title}::${String(msg).replace(/%/g, '%25').replace(/\n/g, '%0A').slice(0, 3900)}`);

const t0 = Date.now();
const { source, rows, daysError } = await fetchShipping(token);
const data = toShippingJson(rows, source, new Date().toISOString());
await mkdir('out', { recursive: true });
await writeFile('out/piegade.json', JSON.stringify(data, null, 2));
await writeFile('out/piegade.csv', toShippingCsv(rows));
await writeFile('out/piegade.html', toShippingHtml(data));

const vis = visibleRows(rows);
note('1 Kopsavilkums', `avots ${source}${daysError ? ` (kļūda: ${daysError})` : ''}; ${rows.length} rindas, panelī ${vis.length}; valstis ${Object.keys(data.countries).length}; `
  + `ar dienām ${rows.filter((r) => r.daysMin != null).length}; tehniskās ${rows.filter((r) => r.technical).length}; neaktīvās ${rows.filter((r) => !r.active).length}; `
  + `bez cenas ${rows.filter((r) => r.price == null).length}; profili ${JSON.stringify(data.profiles)}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const types = [...new Map(rows.map((r) => [r.method, r.type])).entries()].map(([m, t]) => `${t === 'locker' ? 'P' : 'K'} ${m}`).sort();
note('2 Kurjers (K) / pakomāts (P)', types.join('\n'));

const fmt = (o) => `${o.service} ${o.price}${o.minGrams != null || o.maxGrams != null ? ` [${o.minGrams ?? ''}–${o.maxGrams ?? ''} g]` : ''}`
  + `${o.minPrice != null ? ` no ${o.minPrice}€` : ''} ceļā ${o.transit ? o.transit.join('–') : '-'}`;
const feedLines = [];
const mk = [['googleEe', CONFIG.googleMarkets.ee], ['googleLt', CONFIG.googleMarkets.lt], ...comMarkets(CONFIG).map((m) => [m.country, m])];
for (const [key, market] of mk) {
  const w = withLiveShipping({ key, file: key, market }, rows);
  const live = shippingOptions(w.market.shipping);
  const cfg = shippingOptions(market.shipping || CONFIG.googleMarkets.common.shipping);
  const same = JSON.stringify([...live.courier, ...live.locker].map((o) => o.price).sort()) === JSON.stringify([...cfg.courier, ...cfg.locker].map((o) => o.price).sort());
  feedLines.push(`${market.country} (${w.shippingFrom}${same ? ', cenas = CONFIG' : ', CENAS ATŠĶIRAS no CONFIG'}): K ${live.courier.map(fmt).join(' | ')}; P ${live.locker.map(fmt).join(' | ') || '-'}`);
}
note('3 Plūsmu piegāde no Shopify', feedLines.join('\n'));

const show = (r) => `${r.country} | ${r.method.slice(0, 40)} | ${r.type} | ${r.price ?? r.carrier} | ${r.weightMin ?? ''}–${r.weightMax ?? ''} kg`
  + `${r.cartMin != null || r.cartMax != null ? ` | summa ${r.cartMin ?? ''}–${r.cartMax ?? ''}` : ''}${r.free ? ' | BEZ MAKSAS' : ''} | dienas ${r.daysMin ?? '-'}–${r.daysMax ?? '-'}`
  + `${r.active ? '' : ' | IZSLĒGTS'}${r.technical ? ' | tehn.' : ''}${r.defaultProfile ? '' : ` | profils ${r.profile}`}`;
note('4 Baltija (LV, EE, LT)', rows.filter((r) => ['LV', 'EE', 'LT'].includes(r.country)).map(show).join('\n'));
const zones = new Map();
for (const r of rows) zones.set(`${r.profile}|${r.country}`, new Set([...(zones.get(`${r.profile}|${r.country}`) || []), r.zone]));
const multi = [...zones.entries()].filter(([, z]) => z.size > 1).map(([k, z]) => `${k}: ${[...z].join(', ')}`);
note('5 Valstis vairākās zonās', multi.join('\n') || 'nav');
const odd = rows.filter((r) => !r.active || r.price == null || (r.cartMin != null && !r.free) || r.cartMax != null || !r.defaultProfile || r.currency !== 'EUR');
note('6 Īpašās rindas', odd.map(show).join('\n') || 'nav');
note('7 Bez dienām', rows.filter((r) => r.daysMin == null && r.price != null).map(show).join('\n') || 'nav');
note('8 Valstis', Object.entries(data.countries).map(([cc, c]) => `${cc} ${c.nameLv}: no ${c.cheapest} €, ${c.daysMin}–${c.daysMax} d., ${c.methods} cenas`).join('\n'));
