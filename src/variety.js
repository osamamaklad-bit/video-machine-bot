// Which kind of product a video is about, and which one should come next, so the same kind
// doesn't fill the week and cats and dogs take turns.

// First match wins, so "litter box" comes before "litter" and "treats" before "wet food".
const KINDS = [
  ['litter box', /litter\s*(box|scoop|mat)|litter[\s-]shovel|ليتر بوكس/i],
  ['litter', /litter|رمل/i],
  ['treats', /treat|biscuit|snack|dreamies|تريت/i],
  ['toy', /\btoys?\b|teether|teaser|scratch|tower of track|لعبة/i],
  ['wet food', /wet\s*(cat |dog )?(food|loaf)|\bpate\b|in (gravy|jelly)|pouch|ويت/i],
  ['dry food', /dry\s*(cat |dog )?food|دراي/i],
  ['harness', /harness|\bvest\b/i],
  ['collar', /collar/i],
  ['leash', /leash|chain/i],
  ['muzzle', /muzzle/i],
  ['bowl', /bowl|dish|dispenser|feeder/i],
  ['bag', /\bbag\b|backpack/i],
  ['bed', /\bbed\b|\btent|barrier/i],
  ['wash', /shampoo|perfume|deodori[sz]ing|cosmetics/i],
  ['grooming', /brush|comb\b|glove|hair removal|fur removal|nail|clipper/i],
];
const CAT = /\bcat|\bkat\b|kitt(en|y)|litter|قط/i;
const DOG = /\bdog|pupp(y|ies)|canine|كلب|كلاب|جرو/i;

/** { pet: 'cat' | 'dog' | 'both', kind } from the title, then the Shopify type. */
export function classify({ title = '', type = '' }) {
  // The title is more reliable than the type: some toys in the store have the type "cat wet food".
  // Tags aren't used for the pet: "dog accessories" is on cat products too.
  const kindIn = text => KINDS.find(([, re]) => re.test(text))?.[0];
  const petIn = text => {
    const cat = CAT.test(text), dog = DOG.test(text);
    return cat && dog ? 'both' : cat ? 'cat' : dog ? 'dog' : null;
  };
  const pet = petIn(title) || (/\bpets?\b/i.test(title) ? 'both' : petIn(type)) || 'both';
  const base = kindIn(title) || kindIn(type) || type.trim().toLowerCase() || 'other';
  // Cat food and dog food are different kinds; a collar is a collar.
  return { pet, kind: /food|treats/.test(base) ? `${pet} ${base}` : base };
}

/** Earlier videos, newest first: [{ pet, kind, at }]. */
export function recentVideos(history, products) {
  const byId = new Map(products.map(p => [p.id, p]));
  return Object.entries(history)
    .filter(([, h]) => h.at)
    .map(([id, h]) => ({
      // Entries saved before this rule only have the handle, which holds the same words as the title
      ...classify(byId.get(id) || { title: h.title || String(h.handle || '').replace(/-/g, ' '), type: h.type }),
      at: Date.parse(h.at),
    }))
    .sort((a, b) => b.at - a.at);
}

const localDay = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };

/**
 * The best next product. The rules are preferences, so there is a pick whenever there is a product:
 *  0. products from the offers collection (`offer: true`), unless the same kind had a video in the last `offerKindDays` days
 *  1. a kind with no video in the last `sameKindDays` days (if all had one: the kind used longest ago)
 *  2. the other pet than the last cat-only or dog-only video, then products for both pets
 *  3. the highest score (sales)
 */
export function pickNext(products, recent, { sameKindDays = 7, offerKindDays = 3, now = Date.now() } = {}) {
  const lastPet = recent.find(r => r.pet !== 'both')?.pet;
  const rank = p => {
    const { pet, kind } = classify(p);
    const last = recent.find(r => r.kind === kind);
    const age = last ? localDay(now) - localDay(last.at) : Infinity;
    const petRank = !lastPet ? 0 : pet === 'both' ? 1 : pet === lastPet ? 2 : 0;
    return [p.offer && age >= offerKindDays ? 0 : 1, age >= sameKindDays ? 0 : sameKindDays - age, petRank, -p.score];
  };
  return products
    .map(p => ({ p, r: rank(p) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.r[3] - b.r[3])[0]?.p || null;
}
