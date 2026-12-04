// Pagaidu pārbaude (netiek apvienota): vai lietotne var lasīt piegādes datus un vai Shopify dod piegādes dienas.
const STORE = process.env.SHOPIFY_STORE || 'sarlotesaudumi.myshopify.com';
const tokenRes = await fetch(`https://${STORE}/admin/oauth/access_token`, {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.SHOPIFY_CLIENT_ID, client_secret: process.env.SHOPIFY_CLIENT_SECRET }),
});
const tok = await tokenRes.json();
const note = (title, msg) => console.log(`::notice title=${title}::${String(msg).replace(/\n/g, '%0A').slice(0, 3800)}`);
note('Atļaujas', `scope: ${tok.scope}`);
const gql = async (version, query, variables = {}) => {
  const r = await fetch(`https://${STORE}/admin/api/${version}/graphql.json`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': tok.access_token }, body: JSON.stringify({ query, variables }) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const W = '... on Weight { value unit } ... on MoneyV2 { amount currencyCode }';
const stable = `{ deliveryProfiles(first: 5) { nodes { id name default profileLocationGroups { locationGroupZones(first: 50) { nodes {
  zone { name countries { code { countryCode restOfWorld } } }
  methodDefinitions(first: 20) { nodes { id name active description
    rateProvider { __typename ... on DeliveryRateDefinition { id price { amount currencyCode } } ... on DeliveryParticipant { id carrierService { name } } }
    methodConditions { field operator conditionCriteria { __typename ${W} } } } } } } } } } }`;
const a = await gql('2026-10', stable);
const zonesA = a.json?.data?.deliveryProfiles?.nodes?.flatMap((p) => p.profileLocationGroups.flatMap((g) => g.locationGroupZones.nodes)) || [];
note('Stabilā versija 2026-10', `HTTP ${a.status}; kļūdas ${JSON.stringify(a.json?.errors || null).slice(0, 600)}; zonas ${zonesA.length}; metodes ${zonesA.reduce((s, z) => s + z.methodDefinitions.nodes.length, 0)}; izmaksas ${JSON.stringify(a.json?.extensions?.cost || null)}`);
const unstable = (zf, mf) => `query($after: String) { deliveryProfiles(first: 3) { nodes { id name profileLocationGroups { locationGroupZones(first: ${zf}, after: $after) { pageInfo { hasNextPage endCursor } nodes {
  zone { name countries { code { countryCode } } }
  methodDefinitions(first: ${mf}) { nodes { id name active currencyCode
    rateGroups(first: 5) { nodes { id rateProviders(first: 10) { nodes { __typename
      ... on DeliveryRateDefinition { id price { amount currencyCode } minTransitTime maxTransitTime conditions { subject min { ${W} } max { ${W} } } }
      ... on DeliveryParticipant { id carrierService { name } } } } } }
    freeConditions { subject min { ${W} } max { ${W} } } } } } } } } } }`;
const zones = [];
let after = null;
for (let page = 0; page < 40; page++) {
  const b = await gql('unstable', unstable(2, 10).replace('rateGroups(first: 5)', 'rateGroups(first: 3)').replace('rateProviders(first: 10)', 'rateProviders(first: 6)'), { after });
  if (b.json?.errors) { note('unstable kļūda', JSON.stringify(b.json.errors).slice(0, 900)); break; }
  const lg = b.json.data.deliveryProfiles.nodes.flatMap((p) => p.profileLocationGroups);
  for (const g of lg) zones.push(...g.locationGroupZones.nodes);
  const pi = lg[0]?.locationGroupZones?.pageInfo;
  if (page === 0) note('unstable izmaksas', JSON.stringify(b.json?.extensions?.cost || null));
  if (!pi?.hasNextPage) break;
  after = pi.endCursor;
  await new Promise((r) => setTimeout(r, 400));
}
const lines = [];
for (const z of zones) {
  const cc = z.zone.countries.map((c) => c.code.countryCode).join(',');
  if (!/^(AT|BE|GR|LV|EE|IE|ES|NL|IT|SK)$/.test(cc)) continue;
  for (const m of z.methodDefinitions.nodes) {
    for (const g of m.rateGroups.nodes) for (const r of g.rateProviders.nodes) {
      if (r.__typename !== 'DeliveryRateDefinition') { lines.push(`${cc} | ${m.name} | ${r.__typename} ${r.carrierService?.name || ''}`); continue; }
      const cond = r.conditions.map((c) => `${c.subject} ${c.min?.value ?? c.min?.amount ?? ''}-${c.max?.value ?? c.max?.amount ?? ''}`).join(' ');
      lines.push(`${cc} | ${m.name.slice(0, 34)} | ${r.price.amount} | ${cond} | dienas ${r.minTransitTime == null ? '-' : r.minTransitTime / 86400}–${r.maxTransitTime == null ? '-' : r.maxTransitTime / 86400}`);
    }
    if (m.freeConditions?.length) lines.push(`${cc} | ${m.name.slice(0, 34)} | BEZ MAKSAS: ${JSON.stringify(m.freeConditions)}`);
  }
}
note('Piegāde ar dienām (paraugs)', lines.join('\n'));
const all = zones.flatMap((z) => z.methodDefinitions.nodes.flatMap((m) => m.rateGroups.nodes.flatMap((g) => g.rateProviders.nodes)));
const withDays = all.filter((r) => r.minTransitTime != null || r.maxTransitTime != null).length;
note('Kopsavilkums', `zonas ${zones.length}, metodes ${zones.reduce((s, z) => s + z.methodDefinitions.nodes.length, 0)}, cenas ${all.length}, ar dienām ${withDays}`);
