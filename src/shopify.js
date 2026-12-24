import { config } from './config.js';

let cached = null; // { token, until }

/**
 * Admin API token. Either a fixed shpat_ token from an older admin-created custom app
 * (SHOPIFY_ADMIN_TOKEN), or a Dev Dashboard app's client ID + secret, exchanged for a
 * 24-hour token with the client credentials grant (SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET).
 */
async function accessToken() {
  const { token, clientId, clientSecret, domain } = config.shopify;
  if (token()) return token();
  if (cached && cached.until > Date.now()) return cached.token;
  if (!clientId() || !clientSecret()) {
    throw new Error('Missing Shopify login: set SHOPIFY_ADMIN_TOKEN, or SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET, in .env');
  }
  const res = await fetch(`https://${domain()}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId(), client_secret: clientSecret() }),
  });
  const text = await res.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  if (!res.ok || !body.access_token) {
    throw new Error(`Shopify login ${res.status}: ${text.slice(0, 300)}. Check SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET (copy them again from dev.shopify.com → your app → Settings), and that the app is installed on ${domain()}.`);
  }
  cached = { token: body.access_token, until: Date.now() + (Number(body.expires_in || 86399) - 300) * 1000 };
  return cached.token;
}

async function gql(query, variables = {}) {
  const { domain, apiVersion } = config.shopify;
  const res = await fetch(`https://${domain()}/admin/api/${apiVersion}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await accessToken() },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    const how = config.shopify.token()
      ? `using SHOPIFY_ADMIN_TOKEN (starts "${config.shopify.token().slice(0, 6)}…"), which Shopify refused. For a dev.shopify.com app, empty that line in .env and use SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET.`
      : res.status === 403
        ? `logged in with the Client ID/secret, but the app lacks a permission. In dev.shopify.com → app → Versions, release a version with read_products, read_inventory, read_orders, then accept the update on the store.`
        : `logged in with the Client ID/secret, but Shopify refused the token. Make sure the app is installed on ${domain()} after its latest version was released.`;
    throw new Error(`Shopify ${res.status}: ${how} (${JSON.stringify(body.errors || '').slice(0, 150)})`);
  }
  if (!res.ok || body.errors) {
    throw new Error(`Shopify ${res.status}: ${JSON.stringify(body.errors || body).slice(0, 400)}`);
  }
  return body.data;
}

const PRODUCT_FIELDS = `
      id title handle status productType vendor totalInventory onlineStoreUrl tags
      featuredMedia { preview { image { url } } }
      media(first: 6) { nodes { ... on MediaImage { image { url } } } }
      variants(first: 1) { nodes { price compareAtPrice } }
      expiry: metafield(namespace: "custom", key: "expiry_date") { value }`;

const PRODUCTS_QUERY = `
query($after: String, $q: String) {
  products(first: 100, after: $after, query: $q) {
    nodes {${PRODUCT_FIELDS}
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

const COLLECTION_QUERY = `
query($after: String, $handle: String!) {
  collectionByIdentifier(identifier: { handle: $handle }) {
    products(first: 100, after: $after) {
      nodes {${PRODUCT_FIELDS}
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

/** The worker's product shape, or null when there is no photo or price. */
export function toProduct(p) {
  const img = p.featuredMedia?.preview?.image?.url;
  const v = p.variants.nodes[0];
  if (!img || !v) return null;
  const price = Number(v.price);
  const compareAt = Number(v.compareAtPrice || 0);
  return {
    id: p.id,
    title: p.title,
    handle: p.handle,
    type: p.productType || '',
    tags: p.tags || [],
    vendor: p.vendor || '',
    stock: p.totalInventory,
    image: img,
    images: [img, ...(p.media?.nodes || []).map(m => m.image?.url).filter(u => u && u !== img)].slice(0, 4),
    price,
    compareAt: compareAt > price ? compareAt : null,
    expiry: p.expiry?.value || null, // YYYY-MM-DD
    url: p.onlineStoreUrl || `${config.storeUrl}/products/${p.handle}`,
  };
}

/** Active products with an image and enough stock. */
export async function getProducts() {
  const out = [];
  let after = null;
  const q = `status:active inventory_total:>=${config.select.minStock}`;
  do {
    const data = await gql(PRODUCTS_QUERY, { after, q });
    out.push(...data.products.nodes.map(toProduct).filter(Boolean));
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (after);
  return out;
}

/** Active products in a collection, whatever their stock. Read on every run, so it follows the store. */
export async function getCollectionProducts(handle) {
  const out = [];
  let after = null;
  do {
    const data = await gql(COLLECTION_QUERY, { after, handle });
    if (!data.collectionByIdentifier) throw new Error(`no collection with the handle "${handle}"`);
    const { nodes, pageInfo } = data.collectionByIdentifier.products;
    out.push(...nodes.filter(p => p.status === 'ACTIVE').map(toProduct).filter(Boolean));
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  return out;
}

const ORDERS_QUERY = `
query($after: String, $q: String) {
  orders(first: 100, after: $after, query: $q) {
    nodes { lineItems(first: 50) { nodes { quantity product { id } } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** Units sold per product id over the last N days. */
export async function getUnitsSold(days) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const sold = new Map();
  let after = null;
  let pages = 0;
  do {
    const data = await gql(ORDERS_QUERY, { after, q: `created_at:>='${since}' -status:cancelled` });
    for (const o of data.orders.nodes) {
      for (const li of o.lineItems.nodes) {
        if (!li.product) continue;
        sold.set(li.product.id, (sold.get(li.product.id) || 0) + li.quantity);
      }
    }
    after = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
    pages++;
  } while (after && pages < 20);
  return sold;
}

/** Fresh price and stock for one product, re-checked just before upload. */
export async function getProductNow(id) {
  const data = await gql(`query($id: ID!) { product(id: $id) {
    status totalInventory variants(first: 1) { nodes { price compareAtPrice } } } }`, { id });
  const p = data.product;
  const v = p.variants.nodes[0];
  return { status: p.status, stock: p.totalInventory, price: Number(v.price), compareAt: Number(v.compareAtPrice || 0) };
}
