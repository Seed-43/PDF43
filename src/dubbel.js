// Annotations that share an id.
//
// Copying a page (or pasting a copy of a whole sheet) can leave two
// annotations with the same id. The app finds an annotation by its id, so
// every edit, drag, flip or form change then lands on the FIRST one (often
// on another sheet) and the one you are working on never changes. Cutting and
// pasting "fixed" it only because a paste makes a new id.
//
// This gives every later copy an id of its own. The first one keeps the id.

/** One round of repairs: for each shared id, the first annotation is removed
 *  and made again with a new id (the app removes the first match). */
export function dubbeleRonde(anns) {
  const groepen = new Map();
  for (const a of anns || []) {
    if (!a || typeof a.id !== 'string') continue;
    if (!groepen.has(a.id)) groepen.set(a.id, []);
    groepen.get(a.id).push(a);
  }
  const ops = [];
  const paginas = new Set();
  for (const [id, lijst] of groepen) {
    if (lijst.length < 2) continue;
    const kopie = JSON.parse(JSON.stringify(lijst[0]));
    delete kopie.id;
    ops.push({ op: 'delete', id }, { op: 'create', annotation: kopie });
    for (const a of lijst) if (Number.isInteger(a.page)) paginas.add(a.page);
  }
  return { ops, paginas: [...paginas] };
}

let bezig = false;

/** Repair every shared id in the open document. Returns how many were fixed. */
export async function herstelDubbeleIds(api) {
  if (bezig || typeof api?.getAnnotations !== 'function') return 0;
  bezig = true;
  let hersteld = 0;
  try {
    for (let ronde = 0; ronde < 6; ronde++) {
      const { ops, paginas } = dubbeleRonde(api.getAnnotations());
      if (!ops.length) break;
      for (const p of paginas) { try { await api.waitForPageAnnotations?.(p); } catch {} }
      // The annotations may have changed while waiting: work them out again.
      const nu = dubbeleRonde(api.getAnnotations());
      if (!nu.ops.length) break;
      api.applyAnnotationBatch(nu.ops);
      hersteld += nu.ops.length / 2;
    }
    if (hersteld) { try { api.redrawAnnotations?.(); } catch {} console.info(`[seed43] gave ${hersteld} copied annotation(s) an id of their own`); }
  } catch (e) {
    console.warn('[seed43] shared ids:', e);
  } finally { bezig = false; }
  return hersteld;
}

/** Check now and after selections change; returns a stop function. */
export function bewaakDubbeleIds(api) {
  let klok = null;
  const plan = (ms) => { clearTimeout(klok); klok = setTimeout(() => { herstelDubbeleIds(api); }, ms); };
  plan(1500);
  let stop = null;
  try { stop = api.onSelectionChange?.(() => plan(250)) || null; } catch {}
  return () => { clearTimeout(klok); try { stop?.(); } catch {} };
}
