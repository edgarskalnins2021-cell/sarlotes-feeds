// Ģenerē public/salidzini.xml, kurpirkt.xml, ceno.xml, cenueksperts.xml (Latvija), hindee.xml (Igaunija),
// kaina24.xml (Lietuva), google-lv.xml.gz (Google Merchant Center, latviski) un google-ee-en.xml.gz / google-lt-en.xml.gz
// (Google Merchant Center Igaunijai un Lietuvai, angliski; saspiesti .gz), google-com-at.xml.gz u.c. (charlottesfabric.com,
// 8 valstis, katrai sava cena), google-ads-custom-lv.csv (Google Ads dinamiskā remarketinga plūsma "Pielāgoti" / Custom,
// latviski) un piegade.json / piegade.csv / piegade.html (Shopify piegādes cenas un dienas; no tām arī Google EE, LT un
// .com plūsmu piegāde – shipping.mjs).
//
// Datu avots:
//  - ja ir iestatīti SHOPIFY_CLIENT_ID un SHOPIFY_CLIENT_SECRET → Shopify Admin API (pilni dati:
//    precīzs atlikums, kategorijas latviski, EAN);
//  - citādi → veikala publiskais /products.json (bez atlikuma skaita un EAN).
//
// Igaunijas un Lietuvas teksti un cenas – no valsts veikala publiskā /products.json (sharlottekangad.ee,
// sarlotesaudiniai.lt); .com valstīm – charlottesfabric.com/products.json?country=XX (katrai valstij sava cena).
// Google failam pilnais apraksts, attēli un variantu opcijas – no sarlotesaudumi.lv/products.json.
//
// Palaišana: node generate.mjs   (Node 20+, bez papildu bibliotēkām)

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { CONFIG, buildItems, toXml, toKurpirktXml, kurpirktCombinedItems, toCenoXml, toCenuekspertsXml, toHindeeXml, toKaina24Xml,
  toGoogleXml, toGoogleAdsCustomCsv, validateGoogleAdsCustomCsv, toGoogleShopifySupplementalTsv, parseCsv, htmlToPlain, BALTIC_LETTERS,
  comMarkets } from './feed-core.mjs';
import { SHIPPING_PROFILES_QUERY, SHIPPING_QUERY_UNSTABLE, SHIPPING_QUERY_STABLE, normalizeShippingUnstable, normalizeShippingStable,
  carryDays, liveShipping, toShippingJson, toShippingCsv, toShippingHtml } from './shipping.mjs';

const STORE = process.env.SHOPIFY_STORE || 'sarlotesaudumi.myshopify.com';
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-10';
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const OUT_DIR = process.env.OUT_DIR || 'public';

const PAGES_URL = process.env.PAGES_URL || 'https://edgarskalnins2021-cell.github.io/sarlotes-feeds';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pieprasījums ar atkārtojumiem: ja Shopify/tīkls īslaicīgi atbild ar 429 vai 5xx, mēģina vēlreiz.
async function fetchRetry(url, options = {}, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(60_000) });
      if ((res.status === 429 || res.status >= 500) && attempt < tries) {
        const wait = Number(res.headers.get('retry-after')) * 1000 || 5_000 * attempt;
        console.log(`  ${res.status} – mēģinu vēlreiz pēc ${wait / 1000} s (${url.split('?')[0]})`);
        await sleep(wait);
        continue;
      }
      return res;
    } catch (err) {
      if (attempt >= tries) throw err;
      console.log(`  tīkla kļūda (${err.message}) – mēģinu vēlreiz`);
      await sleep(5_000 * attempt);
    }
  }
}

// ---------- Shopify Admin API ----------

// Izmanto arī delivery-card.mjs (piegādes kartiņas robots).
export async function getToken() {
  const res = await fetchRetry(`https://${STORE}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
  });
  if (!res.ok) throw new Error(`Shopify token pieprasījums neizdevās: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

export async function gql(token, query, variables = {}, version = API_VERSION) {
  const res = await fetchRetry(`https://${STORE}/admin/api/${version}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL kļūda: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(`GraphQL kļūda: ${JSON.stringify(json.errors)}`);
  return json.data;
}

const BULK_QUERY = `{
  productVariants(query: "product_status:active") {
    edges { node {
      id title price compareAtPrice inventoryQuantity inventoryPolicy position
      selectedOptions { name value }
      inventoryItem { tracked requiresShipping measurement { weight { value unit } } }
      lab0: metafield(namespace: "mm-google-shopping", key: "custom_label_0") { value }
      lab1: metafield(namespace: "mm-google-shopping", key: "custom_label_1") { value }
      media { edges { node { preview { image { url } } } } }
      barcodes { edges { node { value } } }
      product {
        id title handle productType vendor tags isGiftCard onlineStoreUrl
        featuredMedia { preview { image { url } } }
        description(truncateAt: 600)
        collections { edges { node { id handle title } } }
      }
    } }
  }
}`;

function grams(w) {
  if (!w) return 0;
  const f = { GRAMS: 1, KILOGRAMS: 1000, OUNCES: 28.3495, POUNDS: 453.592 }[w.unit] || 1;
  return w.value * f;
}

async function fromAdminApi(token) {
  const start = await gql(token, `mutation($q: String!) {
    bulkOperationRunQuery(query: $q, groupObjects: false) {
      bulkOperation { id status } userErrors { field message }
    }
  }`, { q: BULK_QUERY });
  const { bulkOperation, userErrors } = start.bulkOperationRunQuery;
  if (userErrors?.length) throw new Error(`Bulk kļūda: ${JSON.stringify(userErrors)}`);

  let op;
  for (let i = 0; i < 180; i++) { // līdz 30 min
    await sleep(10_000);
    op = (await gql(token, `query($id: ID!) { bulkOperation(id: $id) { status errorCode objectCount url } }`,
      { id: bulkOperation.id })).bulkOperation;
    if (['COMPLETED', 'FAILED', 'CANCELED', 'EXPIRED'].includes(op.status)) break;
  }
  if (op.status !== 'COMPLETED') throw new Error(`Bulk operācija beidzās ar ${op.status} ${op.errorCode || ''}`);
  if (!op.url) return [];

  return parseBulk(await (await fetchRetry(op.url)).text());
}

// Bulk JSONL → produkti ar variantiem. Bērnu rindas: attēli, svītrkodi un produkta kolekcijas
// (kolekcijas rindas __parentId var būt gan variants, gan produkts – derīgs ir abi).
export function parseBulk(text) {
  const variants = new Map();
  const children = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (row.__parentId) children.push(row); else variants.set(row.id, row);
  }
  const productCollections = new Map(); // produkta id → Map(handle → title)
  for (const c of children) {
    if (String(c.id || '').startsWith('gid://shopify/Collection/')) {
      const productId = variants.get(c.__parentId)?.product?.id || c.__parentId;
      if (!productCollections.has(productId)) productCollections.set(productId, new Map());
      productCollections.get(productId).set(c.handle, c.title);
      continue;
    }
    const v = variants.get(c.__parentId);
    if (!v) continue;
    if (c.preview?.image?.url && !v._image) v._image = c.preview.image.url;
    if (c.value && !v._barcode) v._barcode = c.value;
  }

  const products = new Map();
  for (const v of variants.values()) {
    const p = v.product;
    if (!products.has(p.id)) {
      products.set(p.id, {
        id: p.id, title: p.title, handle: p.handle, productType: p.productType || '', vendor: p.vendor || '',
        tags: p.tags || [], isGiftCard: !!p.isGiftCard, onlineStore: !!p.onlineStoreUrl,
        image: p.featuredMedia?.preview?.image?.url || '', variants: [], description: p.description || '',
        collections: [...(productCollections.get(p.id) || [])].map(([handle, title]) => ({ handle, title })),
      });
    }
    products.get(p.id).variants.push({
      id: v.id,
      title: v.title,
      price: parseFloat(v.price),
      compareAtPrice: v.compareAtPrice != null ? parseFloat(v.compareAtPrice) : null,
      available: v.inventoryQuantity > 0,
      qty: v.inventoryItem?.tracked ? v.inventoryQuantity : null,
      tracked: v.inventoryItem ? !!v.inventoryItem.tracked : null,
      inventoryPolicy: v.inventoryPolicy || null,
      position: v.position ?? null,
      selectedOptions: (v.selectedOptions || []).map((o) => ({ name: o.name, value: o.value })),
      requiresShipping: v.inventoryItem ? v.inventoryItem.requiresShipping !== false : true,
      grams: grams(v.inventoryItem?.measurement?.weight),
      image: v._image || '',
      barcode: v._barcode || '',
      categoryPath: [v.lab0?.value, v.lab1?.value].filter(Boolean),
    });
  }
  return [...products.values()];
}

// Veikalā publicētās kolekcijas (publiskais /collections.json) – Ceno category_link pārbaudei.
// Ja neizdodas, category_link vienkārši netiek likts.
async function fetchPublishedCollections() {
  const map = new Map();
  try {
    for (let page = 1; page <= 20; page++) {
      const res = await fetchRetry(`${CONFIG.shopUrl}/collections.json?limit=250&page=${page}`, {
        headers: { 'User-Agent': 'sarlotes-salidzini-feed/1.0' },
      }, 2);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { collections } = await res.json();
      if (!collections?.length) break;
      for (const c of collections) map.set(c.handle, { title: c.title, count: c.products_count });
      await sleep(500);
    }
  } catch (err) {
    console.log(`Kolekciju sarakstu nevarēja nolasīt (${err.message}) – ceno.xml būs bez category_link.`);
    return new Map();
  }
  return map;
}

// ---------- Publiskais /products.json ----------

const htmlToText = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim().slice(0, 600);

export function normalizeStorefront(list) {
  return list.map((p) => ({
    id: p.id, title: p.title, handle: p.handle, productType: p.product_type || '', vendor: p.vendor || '',
    tags: p.tags || [], isGiftCard: p.product_type === 'Dāvanu kartes', onlineStore: true,
    image: p.images?.[0]?.src || '', collections: [],
    description: htmlToText(p.body_html),
    variants: p.variants.map((v) => ({
      id: v.id, title: v.title, price: parseFloat(v.price), available: !!v.available,
      compareAtPrice: v.compare_at_price != null ? parseFloat(v.compare_at_price) : null,
      inventoryPolicy: null, position: v.position ?? null,
      selectedOptions: (p.options || []).map((o, i) => ({ name: o.name, value: v[`option${i + 1}`] })).filter((o) => o.value != null),
      qty: null, tracked: null, requiresShipping: v.requires_shipping !== false, grams: v.grams || 0,
      image: v.featured_image?.src || '', barcode: '', categoryPath: [],
    })),
  }));
}

export async function fromStorefront() {
  const all = [];
  for (let page = 1; page <= 200; page++) {
    const res = await fetchRetry(`${CONFIG.shopUrl}/products.json?limit=250&page=${page}`, {
      headers: { 'User-Agent': 'sarlotes-salidzini-feed/1.0' },
    });
    if (!res.ok) throw new Error(`/products.json lapa ${page}: ${res.status}`);
    const { products } = await res.json();
    if (!products.length) break;
    all.push(...products);
    await sleep(500);
  }
  return normalizeStorefront(all);
}

// ---------- Igaunija (sharlottekangad.ee) un Lietuva (sarlotesaudiniai.lt) ----------

// Valsts veikala /products.json → Map(varianta ID → vietējie teksti un vietējā cena).
export function normalizeEe(list) {
  const map = new Map();
  for (const p of list) {
    const description = htmlToText(p.body_html);
    for (const v of p.variants || []) {
      // optionValues – varianta opciju vērtības Shopify secībā (apģērbiem izmēru izņem pēc pozīcijas, nevis dalot nosaukumu).
      const optionValues = [v.option1, v.option2, v.option3].filter((x) => x != null && x !== '');
      map.set(String(v.id), { title: p.title, variantTitle: v.title, handle: p.handle, productType: p.product_type || '',
        price: parseFloat(v.price), description, optionValues });
    }
  }
  return map;
}
export const normalizeStore = normalizeEe;

// prefix – valodas ceļš (piem. '/en'); ja veikals pāradresē uz citu domēnu vai prom no šī ceļa – kļūda.
// query – papildu parametri (charlottesfabric.com: 'country=AT' → Austrijas cenas).
async function fetchStoreRaw(shopUrl, lang, prefix = '', query = '') {
  const host = new URL(shopUrl).hostname;
  const all = [];
  for (let page = 1; page <= 200; page++) {
    const res = await fetchRetry(`${shopUrl}${prefix}/products.json?limit=250&page=${page}${query ? `&${query}` : ''}`, {
      headers: { 'User-Agent': 'sarlotes-salidzini-feed/1.0', 'Accept-Language': lang },
    });
    if (!res.ok) throw new Error(`${host}${prefix}/products.json lapa ${page}: ${res.status}`);
    const final = new URL(res.url);
    if (final.hostname !== host || !final.pathname.startsWith(`${prefix}/products.json`)) throw new Error(`${host}${prefix} pāradresēja uz ${res.url}`);
    const { products } = await res.json();
    if (!products?.length) break;
    all.push(...products);
    await sleep(500);
  }
  return all;
}

async function fetchStore(shopUrl, lang) {
  return normalizeStore(await fetchStoreRaw(shopUrl, lang));
}

// ---------- Google Merchant Center (google-lv.xml.gz, google-ee-en.xml.gz, google-lt-en.xml.gz) ----------
// Google faili ir lieli (~20 MB katrs), tāpēc tiek publicēti saspiesti (.gz) – Merchant Center tos pieņem
// (https://support.google.com/merchants/answer/12631822), un GitHub Pages izvietošana paliek ātra.

// Iepriekšējā publicētā versija kā teksts (.gz tiek atspiests). null – faila nav (HTTP 404, piem. pirmā publicēšana).
// Citas kļūdas (tīkls, 5xx) – izņēmums: tad nav zināms, kas šobrīd ir publicēts, un jaunu komplektu izvietot nedrīkst
// (tas aizvietotu visu vietni, un fails varētu pazust). Izvietošana nenotiek, publiski paliek iepriekšējais komplekts.
async function fetchPrevious(file) {
  const res = await fetchRetry(`${PAGES_URL}/${file}`, { cache: 'no-store' }, 2);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Iepriekšējo ${file} nevarēja nolasīt (HTTP ${res.status}) – izvietošana netiek veikta.`);
  const buf = Buffer.from(await res.arrayBuffer());
  return buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
}

// Pārņem iepriekšējo publicēto failu (arī tad, ja iepriekšējais stats.json nav nolasāms). Preču skaitu ņem no paša faila,
// lai stats.json sakristu ar faila saturu. null – iepriekšējā faila nav. itemTag – XML preces tags vai funkcija, kas
// saskaita preces (CSV – rindas bez galvenes). Rezultāta "xml" – faila saturs (arī CSV).
async function carryOver(key, file, prev, err, itemTag) {
  const old = await fetchPrevious(file);
  if (!old) return null;
  const items = typeof itemTag === 'function' ? itemTag(old) : (old.match(new RegExp(`<${itemTag}[\\s>]`, 'g')) || []).length;
  return { xml: old, stats: { decimal: null, skipped: {}, ...(prev?.[key] || {}), items, carriedOver: true, error: err.message } };
}

// Veikala /products.json → Map(varianta ID → teksti, cena, pilns apraksts, attēli, variantu opcijas) Google failiem.
export function normalizeGoogleStore(list) {
  const map = new Map();
  for (const p of list) {
    const description = htmlToPlain(p.body_html, CONFIG.google.descMax);
    const images = (p.images || []).filter((im) => im?.src).map((im) => ({ src: im.src, variantIds: (im.variant_ids || []).map(String) }));
    const names = (p.options || []).map((o) => o.name);
    for (const v of p.variants || []) {
      const options = names.map((name, i) => ({ name, value: v[`option${i + 1}`] })).filter((o) => o.value != null && o.value !== '');
      map.set(String(v.id), { productId: String(p.id), handle: p.handle, title: p.title, variantTitle: v.title,
        productType: p.product_type || '', price: parseFloat(v.price), description, images, options });
    }
  }
  return map;
}
export const normalizeLvStore = normalizeGoogleStore;

// google-lv.xml: ja Latvijas veikala /products.json nav nolasāms vai rezultāts aizdomīgs – paliek iepriekšējā
// versija (ja tādas nav – fails bez papildu attēliem un variantu opcijām, apraksts no Shopify Admin).
async function buildGoogle(items, prev) {
  const file = 'google-lv.xml.gz';
  try {
    const store = normalizeLvStore(await fetchStoreRaw(CONFIG.shopUrl, 'lv'));
    if (store.size < 100) throw new Error(`aizdomīgi maz variantu veikala /products.json (${store.size})`);
    const r = toGoogleXml(items, store, CONFIG);
    if (r.stats.items < 100) throw new Error(`aizdomīgi maz preču (${r.stats.items})`);
    if (r.stats.enriched < r.stats.items * 0.5) throw new Error(`/products.json atrastas tikai ${r.stats.enriched} no ${r.stats.items} precēm`);
    if (prev?.google?.items && r.stats.items < prev.google.items * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`preču skaits nokrities no ${prev.google.items} uz ${r.stats.items}`);
    }
    return r;
  } catch (err) {
    console.log(`::warning title=${file}::${err.message} – paliek iepriekšējā versija`);
    const old = await carryOver('google', file, prev, err, 'item');
    if (old) return old;
    const r = toGoogleXml(items, new Map(), CONFIG);
    if (r.stats.items < 100) { console.log(`${file} šoreiz netiek izveidots.`); return null; }
    return { xml: r.xml, stats: { ...r.stats, error: err.message } };
  }
}

// google-ee-en.xml / google-lt-en.xml: valsts domēna angļu versija (/en/products.json). Ja neizdodas vai rezultāts
// aizdomīgs (maz preču, teksti nav angliski) – paliek iepriekšējā versija; ja tādas nav – fails šoreiz netiek izveidots.
async function buildGoogleMarket({ key, file, market, shippingFrom }, items, prev) {
  try {
    const list = await fetchStoreRaw(market.shopUrl, 'en', market.pathPrefix, market.query);
    const nonEnglish = list.filter((p) => BALTIC_LETTERS.test(p.title || '')).length;
    if (list.length && nonEnglish > list.length * CONFIG.googleMarkets.common.maxNonEnglishShare) {
      throw new Error(`${nonEnglish} no ${list.length} nosaukumiem nav angliski`);
    }
    // charlottesfabric.com (?country=XX): failā cenas ir EUR – pārbauda, ka veikals tai valstij tiešām rāda eiro
    // (preces .json lapā ir price_currency; /products.json sarakstā valūtas nav).
    if (market.query && list.length) {
      const res = await fetchRetry(`${market.shopUrl}${market.pathPrefix}/products/${list[0].handle}.json?${market.query}`, {
        headers: { 'User-Agent': 'sarlotes-salidzini-feed/1.0', 'Accept-Language': 'en' },
      });
      const cur = res.ok ? (await res.json())?.product?.variants?.[0]?.price_currency : null;
      if (cur && cur !== 'EUR') throw new Error(`veikals ${market.country} rāda cenas ${cur}, nevis EUR`);
    }
    const r = toGoogleXml(items, normalizeGoogleStore(list), CONFIG, market);
    if (r.stats.items < 100) throw new Error(`aizdomīgi maz preču (${r.stats.items})`);
    if (prev?.[key]?.items && r.stats.items < prev[key].items * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`preču skaits nokrities no ${prev[key].items} uz ${r.stats.items}`);
    }
    if (shippingFrom) r.stats.shippingFrom = shippingFrom; // 'shopify' – piegāde no Shopify, 'config' – no CONFIG
    return r;
  } catch (err) {
    console.log(`::warning title=${file}::${err.message} – paliek iepriekšējā versija`);
    const old = await carryOver(key, file, prev, err, 'item');
    if (old) return old;
    console.log(`${file} šoreiz netiek izveidots (iepriekšējās versijas nav).`);
    return null;
  }
}

// google-ads-custom-lv.csv (Google Ads "Pielāgoti" plūsma, latviski): tie paši ieraksti kā google-lv.xml. Ja pārbaude
// (validateGoogleAdsCustomCsv) atrod kļūdu, preču ir aizdomīgi maz vai to skaits nokritis vairāk nekā uz pusi – paliek
// iepriekšējā versija (Google Ads ieplānotā ielāde citādi ielādētu bojātu failu); ja tādas nav – fails netiek izveidots.
// Contextual keywords: data/google-ads-atslegvardi.json (Edgara atslēgvārdu tabula 1:1 + preču grupu noteikumi, skat. adsKeywords).
const csvRows = (text) => Math.max(0, parseCsv(text).length - 1);
export const loadAdsKeywords = async () =>
  JSON.parse(await readFile(new URL('./data/google-ads-atslegvardi.json', import.meta.url), 'utf8'));
async function buildGoogleAdsCustom(items, prev) {
  const { file } = CONFIG.googleAdsCustom;
  try {
    const r = toGoogleAdsCustomCsv(items, CONFIG, { keywords: await loadAdsKeywords() });
    const check = validateGoogleAdsCustomCsv(r.csv, CONFIG);
    if (check.errorCount) throw new Error(`pārbaudē ${check.errorCount} kļūdas, piem. ${check.errors.slice(0, 3).join('; ')}`);
    if (check.rows !== r.stats.items) throw new Error(`CSV rindu skaits ${check.rows} nesakrīt ar ${r.stats.items}`);
    if (r.stats.items < 100) throw new Error(`aizdomīgi maz preču (${r.stats.items})`);
    if (prev?.googleAdsCustom?.items && r.stats.items < prev.googleAdsCustom.items * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`preču skaits nokrities no ${prev.googleAdsCustom.items} uz ${r.stats.items}`);
    }
    if (check.warningCount) console.log(`::warning title=${file}::${check.warningCount} brīdinājumi, piem. ${check.warnings[0]}`);
    return { xml: r.csv, stats: r.stats };
  } catch (err) {
    console.log(`::warning title=${file}::${err.message} – paliek iepriekšējā versija`);
    const old = await carryOver('googleAdsCustom', file, prev, err, csvRows);
    if (old) return old;
    console.log(`${file} šoreiz netiek izveidots (iepriekšējās versijas nav).`);
    return null;
  }
}

// google-lv-papildu.tsv (Merchant Center papildu plūsma LV kontam, kura preces sūta Shopify lietotne): visiem metrā
// tirgoto preču variantiem atgriešanas izņēmuma etiķete (no products – arī izpārdotajiem). Ja rindu aizdomīgi maz vai to
// skaits nokritis vairāk nekā uz pusi – paliek iepriekšējā versija (citādi Merchant Center šīm precēm atkal rādītu
// parasto atgriešanas politiku).
const tsvRows = (text) => Math.max(0, String(text).split('\n').filter(Boolean).length - 1);
async function buildGoogleShopifySupplemental(products, prev) {
  const { file, minItems } = CONFIG.googleShopifyAppSupplemental;
  try {
    const r = toGoogleShopifySupplementalTsv(products, CONFIG);
    if (r.stats.items < minItems) throw new Error(`aizdomīgi maz metrā tirgoto preču (${r.stats.items})`);
    if (prev?.googleLvPapildu?.items && r.stats.items < prev.googleLvPapildu.items * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`metrā tirgoto preču skaits nokrities no ${prev.googleLvPapildu.items} uz ${r.stats.items}`);
    }
    return { xml: r.tsv, stats: r.stats };
  } catch (err) {
    console.log(`::warning title=${file}::${err.message} – paliek iepriekšējā versija`);
    const old = await carryOver('googleLvPapildu', file, prev, err, tsvRows);
    if (old) return old;
    console.log(`${file} šoreiz netiek izveidots (iepriekšējās versijas nav).`);
    return null;
  }
}

// ---------- Piegāde (piegade.json, piegade.csv, piegade.html) ----------
// Shopify Settings → Shipping and delivery: cenas, svara / summas robežas un paredzamās dienas (shipping.mjs). Dienas –
// tikai API versijā "unstable"; kad Shopify tās ieliks stabilā versijā, var iestatīt SHOPIFY_SHIPPING_API_VERSION.
const SHIPPING_API_VERSION = process.env.SHOPIFY_SHIPPING_API_VERSION || 'unstable';
const SHIPPING_FILES = ['piegade.json', 'piegade.csv', 'piegade.html'];

// Vienas piegādes profila vietu grupas zonas pa lapām.
async function shippingZones(token, version, query, profileId, groupId) {
  const zones = [];
  let after = null;
  for (let page = 0; page < 200; page++) {
    const conn = (await gql(token, query, { id: profileId, group: groupId, after }, version))
      .deliveryProfile?.profileLocationGroups?.[0]?.locationGroupZones;
    if (!conn) return zones;
    zones.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) return zones;
    after = conn.pageInfo.endCursor;
    await sleep(250);
  }
  throw new Error('pārāk daudz piegādes zonu (vairāk par 200 lapām)');
}

// Visi piegādes profili → rindas (shipping.mjs). Ja jaunais API (ar dienām) nestrādā – stabilā versija bez dienām.
export async function fetchShipping(token) {
  const profiles = (await gql(token, SHIPPING_PROFILES_QUERY)).deliveryProfiles.nodes;
  const collect = async (version, query) => {
    const out = [];
    for (const p of profiles) {
      const zones = [];
      for (const g of p.profileLocationGroups) zones.push(...await shippingZones(token, version, query, p.id, g.locationGroup.id));
      out.push({ name: p.name, default: p.default, zones });
    }
    return out;
  };
  try {
    return { source: 'unstable', rows: normalizeShippingUnstable(await collect(SHIPPING_API_VERSION, SHIPPING_QUERY_UNSTABLE)) };
  } catch (err) {
    console.log(`::warning title=Piegādes dienas::Shopify dienas nav nolasāmas (${String(err.message).slice(0, 300)}) – cenas no stabilās API versijas, dienas – pēdējās zināmās`);
    return { source: 'stable', rows: normalizeShippingStable(await collect(API_VERSION, SHIPPING_QUERY_STABLE)), daysError: err.message };
  }
}

// Ja Shopify piegāde nav nolasāma vai rezultāts aizdomīgs – paliek iepriekšējie faili (un plūsmām – to dati);
// ja to nav – piegādes failu šoreiz nav, un plūsmām piegāde no CONFIG.
async function buildShipping(token, prev) {
  try {
    if (!token) throw new Error('nav Shopify Admin API piekļuves');
    const { source, rows, daysError } = await fetchShipping(token);
    const countries = new Set(rows.map((r) => r.country)).size;
    if (rows.length < 10 || countries < 3) throw new Error(`aizdomīgi maz piegādes cenu (${rows.length}, valstis: ${countries})`);
    if (prev?.piegade?.rates && rows.length < prev.piegade.rates * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`piegādes cenu skaits nokrities no ${prev.piegade.rates} uz ${rows.length}`);
    }
    let carried = 0;
    if (rows.some((r) => r.price != null && r.daysMin == null)) {
      const old = await fetchPrevious('piegade.json');
      try { if (old) carried = carryDays(rows, JSON.parse(old).rows); } catch { /* bojāts iepriekšējais – dienu nav */ }
    }
    const data = toShippingJson(rows, source, new Date().toISOString());
    const stats = { rates: rows.length, countries, source, withDays: rows.filter((r) => r.daysMin != null).length,
      daysFromPrevious: carried, profiles: data.profiles.length, ...(daysError ? { daysError: String(daysError).slice(0, 300) } : {}) };
    return { data, stats, files: { 'piegade.json': JSON.stringify(data, null, 2), 'piegade.csv': toShippingCsv(rows), 'piegade.html': toShippingHtml(data) } };
  } catch (err) {
    console.log(`::warning title=piegade.json::${err.message} – paliek iepriekšējā versija`);
    const files = {};
    for (const f of SHIPPING_FILES) { const old = await fetchPrevious(f); if (old != null) files[f] = old; }
    if (!files['piegade.json']) { console.log('Piegādes faili šoreiz netiek izveidoti (iepriekšējās versijas nav).'); return null; }
    let data = null;
    try { data = JSON.parse(files['piegade.json']); } catch { /* bojāts – plūsmām piegāde no CONFIG */ }
    return { data, files, stats: { ...(prev?.piegade || {}), rates: data?.rows?.length ?? 0, carriedOver: true, error: err.message } };
  }
}

// Google EE / LT / .com: piegāde no Shopify (liveShipping); ja Shopify datu nav vai valstij piegādes nav – no CONFIG.
export function withLiveShipping(f, rows) {
  const base = f.market.shipping || CONFIG.googleMarkets.common.shipping;
  const live = rows ? liveShipping(rows, f.market.country, base) : null;
  if (!live) {
    if (rows) console.log(`::warning title=${f.file}::Shopify nav piegādes uz ${f.market.country} – piegāde no CONFIG`);
    return { ...f, shippingFrom: 'config' };
  }
  return { ...f, market: { ...f.market, shipping: live }, shippingFrom: 'shopify' };
}

// .com valstis: stats.json atslēga googleComAt, googleComBe … (comKey); viens fails un datu avots katrai valstij.
export const comKey = (cc) => `googleCom${cc[0]}${cc.slice(1).toLowerCase()}`;
const GOOGLE_MARKETS = [
  { key: 'googleEe', title: 'Google EE (EN)', market: CONFIG.googleMarkets.ee },
  { key: 'googleLt', title: 'Google LT (EN)', market: CONFIG.googleMarkets.lt },
  ...comMarkets(CONFIG).map((mk) => ({ key: comKey(mk.country), title: `Google .com ${mk.country}`, market: mk })),
].map((f) => ({ ...f, file: f.market.file, gzip: true }));

// Ārvalstu fails (hindee.xml, kaina24.xml): ja neizdodas (veikals neatbild, aizdomīgi maz preču, nosaukumi
// nav attiecīgajā valodā), Latvijas faili tiek izvietoti kā parasti, bet šis fails paliek iepriekšējā versija.
async function buildForeign({ key, file, shopUrl, lang, langName, render }, items, prev) {
  try {
    const r = render(items, await fetchStore(shopUrl, lang), CONFIG);
    if (r.stats.items < 100) throw new Error(`aizdomīgi maz preču (${r.stats.items})`);
    if (r.stats.sameNameAsLv > r.stats.items * 0.5) {
      throw new Error(`nosaukumi nav ${langName} valodā (${r.stats.sameNameAsLv} no ${r.stats.items} sakrīt ar latviešu)`);
    }
    if (prev?.[key]?.items && r.stats.items < prev[key].items * 0.5 && process.env.FORCE !== '1') {
      throw new Error(`preču skaits nokrities no ${prev[key].items} uz ${r.stats.items}`);
    }
    return r;
  } catch (err) {
    console.log(`::warning title=${file}::${err.message} – paliek iepriekšējā versija`);
    const old = await carryOver(key, file, prev, err, 'product');
    if (old) return old;
    console.log(`${file} šoreiz netiek izveidots (iepriekšējās versijas nav).`);
    return null;
  }
}

const FOREIGN = [
  { key: 'hindee', file: 'hindee.xml', title: 'Hind.ee', shopUrl: CONFIG.hindee.shopUrl, lang: 'et', langName: 'igauņu', render: toHindeeXml },
  { key: 'kaina24', file: 'kaina24.xml', title: 'Kaina24', shopUrl: CONFIG.kaina24.shopUrl, lang: 'lt', langName: 'lietuviešu', render: toKaina24Xml },
];

// ---------- Galvenā daļa ----------

async function main() {
  const useAdmin = !!(CLIENT_ID && CLIENT_SECRET);
  console.log(`Datu avots: ${useAdmin ? 'Shopify Admin API' : 'publiskais /products.json'}`);
  const token = useAdmin ? await getToken() : null;
  const products = useAdmin ? await fromAdminApi(token) : await fromStorefront();
  // items – visi varianti (Google); stats.items – Salidzini/KurPirkt ieraksti (apģērbiem viens katrai krāsai).
  const { items, stats } = buildItems(products, CONFIG);
  if (stats.items < 100) throw new Error(`Aizdomīgi maz preču (${stats.items}) – fails netiek pārrakstīts.`);

  const ceno = toCenoXml(items, CONFIG, { publishedCollections: await fetchPublishedCollections() });
  if (ceno.stats.items < 100) throw new Error(`Aizdomīgi maz Ceno preču (${ceno.stats.items}) – faili netiek pārrakstīti.`);
  const cenu = toCenuekspertsXml(items, CONFIG);
  if (cenu.stats.items < 100) throw new Error(`Aizdomīgi maz Cenueksperts preču (${cenu.stats.items}) – faili netiek pārrakstīti.`);

  // Drošība: ja preču pēkšņi ir uz pusi mazāk nekā iepriekšējā reizē, kaut kas nav kārtībā
  // (piem. Shopify atdeva nepilnus datus) – tad atstājam vecos failus. Apiet var ar FORCE=1.
  // Iepriekšējais stats.json: ja tā nav (404, pirmā publicēšana) – turpina bez krituma pārbaudes; ja to nevar nolasīt
  // (tīkls, 5xx, bojāts JSON) – izvietošana netiek veikta, jo bez tā nedarbotos krituma pārbaude un failu pārņemšana.
  let prev = null;
  const prevText = await fetchPrevious('stats.json');
  if (prevText == null) {
    console.log('Iepriekšējā stats.json nav (pirmā publicēšana) – turpinu bez krituma pārbaudes.');
  } else {
    try { prev = JSON.parse(prevText); } catch { throw new Error('Iepriekšējais stats.json nav derīgs JSON – izvietošana netiek veikta.'); }
  }
  if (prev?.items && stats.items < prev.items * 0.5 && process.env.FORCE !== '1') {
    throw new Error(`Preču skaits nokrities no ${prev.items} uz ${stats.items} – fails netiek pārrakstīts.`);
  }
  if (prev?.ceno?.items && ceno.stats.items < prev.ceno.items * 0.5 && process.env.FORCE !== '1') {
    throw new Error(`Preču skaits (Ceno) nokrities no ${prev.ceno.items} uz ${ceno.stats.items} – faili netiek pārrakstīti.`);
  }
  if (prev?.cenueksperts?.items && cenu.stats.items < prev.cenueksperts.items * 0.5 && process.env.FORCE !== '1') {
    throw new Error(`Preču skaits (Cenueksperts) nokrities no ${prev.cenueksperts.items} uz ${cenu.stats.items} – faili netiek pārrakstīti.`);
  }

  const foreign = [];
  for (const f of FOREIGN) foreign.push({ ...f, result: await buildForeign(f, items, prev) });
  // Google Merchant Center (latviski) – tāds pats ieraksts kā ārvalstu failiem (fails, saite, skaits).
  foreign.push({ key: 'google', file: 'google-lv.xml.gz', title: 'Google', gzip: true, result: await buildGoogle(items, prev) });
  // Piegādes cenas un dienas no Shopify (piegade.*) – arī Google EE, LT un .com plūsmu piegādei.
  const ship = await buildShipping(token, prev);
  // Google Merchant Center Igaunijai un Lietuvai (angliski, katrai savs konts un domēns) un charlottesfabric.com
  // valstīm (viens konts, katrai valstij savs fails ar savu cenu).
  for (const f of GOOGLE_MARKETS) {
    const fm = withLiveShipping(f, ship?.data?.rows || null);
    foreign.push({ ...fm, result: await buildGoogleMarket(fm, items, prev) });
  }
  // Google Ads dinamiskā remarketinga plūsma "Pielāgoti" (Custom), latviski – tie paši ieraksti kā google-lv.xml.
  foreign.push({ key: 'googleAdsCustom', file: CONFIG.googleAdsCustom.file, title: 'Google Ads Custom',
    result: await buildGoogleAdsCustom(items, prev) });
  // Merchant Center papildu plūsma LV kontam (Shopify lietotnes preces): metrā grieztajām – atgriešanas izņēmums.
  foreign.push({ key: 'googleLvPapildu', file: CONFIG.googleShopifyAppSupplemental.file, title: 'Google LV papildu (atgriešana)',
    result: await buildGoogleShopifySupplemental(products, prev) });

  // Latvijas faili tiek rakstīti tikai tad, ja visi ir izveidoti (citādi izvietošana nenotiek
  // un publiski paliek iepriekšējā versija).
  const now = new Date().toISOString();
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(`${OUT_DIR}/salidzini.xml`, toXml(items), 'utf8');
  await writeFile(`${OUT_DIR}/kurpirkt.xml`, toKurpirktXml(items), 'utf8');
  await writeFile(`${OUT_DIR}/ceno.xml`, ceno.xml, 'utf8');
  await writeFile(`${OUT_DIR}/cenueksperts.xml`, cenu.xml, 'utf8');
  for (const f of foreign) {
    if (!f.result) continue;
    if (f.gzip) await writeFile(`${OUT_DIR}/${f.file}`, gzipSync(Buffer.from(f.result.xml, 'utf8'), { level: 9 }));
    else await writeFile(`${OUT_DIR}/${f.file}`, f.result.xml, 'utf8');
  }
  if (ship) for (const [name, text] of Object.entries(ship.files)) await writeFile(`${OUT_DIR}/${name}`, text, 'utf8');
  // "items" = Salidzini preču skaits (to izmanto drošības pārbaude); pārējie – atsevišķi.
  // KurPirkt = tās pašas preces + kopīgie ieraksti faila sākumā (CONFIG.kurpirktCombined).
  const kpSkipped = {};
  const kpCombined = kurpirktCombinedItems(items, CONFIG, kpSkipped);
  const kurpirkt = { items: stats.items + kpCombined.length, combined: kpCombined.length, combinedSkipped: kpSkipped };
  const all = { ...stats, kurpirkt, ceno: ceno.stats, cenueksperts: cenu.stats };
  for (const f of foreign) if (f.result) all[f.key] = f.result.stats;
  if (ship) all.piegade = ship.stats;
  await writeFile(`${OUT_DIR}/stats.json`, JSON.stringify({ generated: now, source: useAdmin ? 'admin' : 'storefront', ...all }, null, 2));
  const made = foreign.filter((f) => f.result);
  const links = made.map((f) => ` · <a href="${f.file}">${f.file}</a>`).join('');
  const counts = made.map((f) => `, ${f.title}: ${f.result.stats.items}`).join('');
  const shipLinks = ship ? `<p>Piegāde: <a href="piegade.html">piegade.html</a> (cenas un dienas) · <a href="piegade.json">piegade.json</a> · <a href="piegade.csv">piegade.csv</a> · ${ship.stats.rates} cenas</p>` : '';
  await writeFile(`${OUT_DIR}/index.html`, `<!doctype html><meta charset="utf-8"><title>Šarlotes audumi – XML</title><p><a href="salidzini.xml">salidzini.xml</a> · <a href="kurpirkt.xml">kurpirkt.xml</a> · <a href="ceno.xml">ceno.xml</a> · <a href="cenueksperts.xml">cenueksperts.xml</a>${links} · ${stats.items} preces (Ceno: ${ceno.stats.items}, Cenueksperts: ${cenu.stats.items}${counts}) · ${now}</p>${shipLinks}`);
  console.log(JSON.stringify(all, null, 2));
}

// Palaiž tikai tad, ja failu izpilda tieši (node generate.mjs), nevis importē testos.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
