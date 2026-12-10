// Fetch the top XRPL tokens by AMM TVL and write public/amm-rank.json.
// GitHub Actions runs this. The Worker cannot reach api.xrpl.to.

const SOURCE = 'https://api.xrpl.to/v1/tokens?sort=tvl&limit=100&sortType=desc';
const OUT = 'public/amm-rank.json';

const res = await fetch(SOURCE, {
  headers: {
    Accept: 'application/json',
    'User-Agent': 'Swapwick/1.0 (+https://swapwick.com)',
  },
});
if (!res.ok) {
  console.error(`api.xrpl.to HTTP ${res.status}`);
  process.exit(1);
}
const body = await res.json();
const rows = Array.isArray(body.tokens) ? body.tokens : [];
const tokens = [];
for (const row of rows) {
  const currency = String(row.currency ?? '');
  const issuer = String(row.issuer ?? '');
  const ammXrp = Number(row.tvl);
  const volumeXrp = Number(row.vol24hxrp);
  if (!currency || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer) || !(ammXrp > 0)) continue;
  tokens.push({ currency, issuer, ammXrp, volumeXrp: Number.isFinite(volumeXrp) && volumeXrp > 0 ? volumeXrp : 0 });
}
tokens.sort((a, b) => b.ammXrp - a.ammXrp);
if (tokens.length < 5) {
  console.error(`only ${tokens.length} ranked tokens`);
  process.exit(1);
}
const file = { updatedAt: new Date().toISOString(), tokens };
await import('node:fs/promises').then((fs) => fs.writeFile(OUT, `${JSON.stringify(file)}\n`));
console.log(`wrote ${tokens.length} tokens, top ${tokens.slice(0, 5).map((row) => `${row.currency.slice(0, 8)}:${Math.round(row.ammXrp)}`).join(', ')}`);
