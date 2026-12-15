// Delete: remove PDF items for good, so they leave no trace.
//
// Pick what to remove (Seed43 elements, stamps, drawing sheets and memos,
// notes, links, other markups), and where (the selection, this page, every
// page). Nothing is hidden or covered: the annotations are deleted, so they
// are not in the saved PDF either (name notes, links and all). One undo step.

const SEED43_ELEMENTEN = ['seed43Section', 'seed43BoltGroup', 'seed43Member'];
const STEMPEL = 'seed43Stamp';
const NOTITIES = ['textbox', 'callout', 'comment'];
const LINK = 'link';

export const SOORTEN = [
  { id: 'sheets', label: 'Drawing sheets and memos', kort: 'sheets' },
  { id: 'stempels', label: 'Smart stamps', kort: 'stamps' },
  { id: 'elementen', label: 'Seed43 elements (members, sections, bolts, bracing)', kort: 'elements' },
  { id: 'notities', label: 'Notes (text boxes, callouts, comments)', kort: 'notes' },
  { id: 'links', label: 'Links', kort: 'links' },
  { id: 'markup', label: 'Other markups (lines, shapes, highlights, ...)', kort: 'markups' },
];

/** Which kind an annotation is. */
export function soortVan(a) {
  if (a.type === STEMPEL) return a.seed43Sheet ? 'sheets' : 'stempels';
  if (SEED43_ELEMENTEN.includes(a.type)) return 'elementen';
  if (NOTITIES.includes(a.type)) return 'notities';
  if (a.type === LINK) return 'links';
  return 'markup';
}

/**
 * The annotations to delete.
 * @param {Array} anns all annotations of the document
 * @param {{bereik: 'selectie'|'pagina'|'alles', soorten: string[], pagina?: number, selectie?: string[]}} o
 */
export function kiesWissen(anns, { bereik, soorten, pagina, selectie = [] }) {
  const toegestaan = new Set(soorten);
  const gekozen = new Set(selectie);
  return (anns || []).filter((a) => {
    if (!a || !a.id || !toegestaan.has(soortVan(a))) return false;
    if (bereik === 'selectie') return gekozen.has(a.id);
    if (bereik === 'pagina') return a.page === pagina;
    return true;
  });
}

/** The delete operations: a locked item (a fixed sheet) is unlocked first. */
export function wisOps(lijst) {
  const ops = [];
  for (const a of lijst) {
    if (a.locked) ops.push({ op: 'update', id: a.id, changes: { locked: false } });
    ops.push({ op: 'delete', id: a.id });
  }
  return ops;
}

// ── The window ─────────────────────────────────────────────────────────

const ID = 'seed43-wissen';
const CSS = `
#${ID}{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);}
#${ID} .kaart{width:400px;max-width:92vw;padding:18px 20px 14px;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.35);
  background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);border:1px solid var(--theme-border,#444);font:13px/1.45 system-ui,Segoe UI,sans-serif;}
#${ID} h3{margin:0 0 4px;font-size:14px;font-weight:600;}
#${ID} .uitleg{margin:0 0 10px;opacity:.75;font-size:12px;}
#${ID} h4{margin:10px 0 4px;font-size:12px;font-weight:600;opacity:.8;}
#${ID} label{display:flex;align-items:center;gap:7px;padding:2px 0;cursor:pointer;}
#${ID} .n{margin-left:auto;opacity:.6;font-variant-numeric:tabular-nums;}
#${ID} .knoppen{display:flex;justify-content:flex-end;gap:8px;margin-top:14px;}
#${ID} button{font:inherit;padding:5px 16px;border-radius:5px;cursor:pointer;border:1px solid var(--theme-border,#666);background:transparent;color:inherit;}
#${ID} button.wis{border-color:#dc2626;color:#fff;background:#dc2626;}
#${ID} button.wis:disabled{opacity:.4;cursor:default;}
`;

export function sluitWissen() { document.getElementById(ID)?.remove(); }

export function openWissen(api) {
  sluitWissen();
  let s = document.getElementById(`${ID}-stijl`);
  if (!s) { s = document.createElement('style'); s.id = `${ID}-stijl`; document.head.appendChild(s); }
  s.textContent = CSS;

  const selectie = () => { try { return (api.getSelectedAnnotations?.() || []).map((a) => a.id); } catch { return []; } };
  const heeftSelectie = selectie().length > 0;
  let bereik = heeftSelectie ? 'selectie' : 'pagina';
  const aan = new Set(SOORTEN.map((x) => x.id));

  const laag = document.createElement('div');
  laag.id = ID;
  laag.innerHTML = `<div class="kaart" role="dialog" aria-modal="true"><h3>Delete</h3>
    <p class="uitleg">Removes the items from the PDF completely, as if they were never there: nothing is hidden or covered, and they are not in the saved file. One undo step.</p>
    <h4>Where</h4><div class="waar"></div><h4>What</h4><div class="wat"></div>
    <div class="knoppen"><button class="nee">Cancel</button><button class="wis"></button></div></div>`;
  for (const e of ['pointerdown', 'mousedown', 'click', 'wheel', 'keydown']) laag.addEventListener(e, (ev) => ev.stopPropagation());

  const alle = () => { try { return api.getAnnotations?.() || []; } catch { return []; } };
  const pagina = () => { try { return api.getCurrentPage?.(); } catch { return undefined; } };
  const kies = () => kiesWissen(alle(), { bereik, soorten: [...aan], pagina: pagina(), selectie: selectie() });

  const waar = laag.querySelector('.waar');
  for (const [w, t, uit] of [['selectie', 'The selected items', !heeftSelectie], ['pagina', 'This page', false], ['alles', 'Every page', false]]) {
    const l = document.createElement('label');
    const r = document.createElement('input');
    r.type = 'radio'; r.name = 'wissen-bereik'; r.checked = bereik === w; r.disabled = uit;
    r.addEventListener('change', () => { bereik = w; ververs(); });
    l.append(r, t);
    waar.appendChild(l);
  }
  const wat = laag.querySelector('.wat');
  const tellers = {};
  for (const x of SOORTEN) {
    const l = document.createElement('label');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.checked = true;
    c.addEventListener('change', () => { if (c.checked) aan.add(x.id); else aan.delete(x.id); ververs(); });
    const n = document.createElement('span');
    n.className = 'n';
    tellers[x.id] = n;
    l.append(c, x.label, n);
    wat.appendChild(l);
  }
  const wis = laag.querySelector('.wis');
  function ververs() {
    const alleSoorten = kiesWissen(alle(), { bereik, soorten: SOORTEN.map((x) => x.id), pagina: pagina(), selectie: selectie() });
    for (const x of SOORTEN) tellers[x.id].textContent = String(alleSoorten.filter((a) => soortVan(a) === x.id).length);
    const n = kies().length;
    wis.textContent = n ? `Delete ${n} item${n === 1 ? '' : 's'}` : 'Nothing to delete';
    wis.disabled = n === 0;
  }
  laag.querySelector('.nee').addEventListener('click', sluitWissen);
  laag.addEventListener('keydown', (e) => { if (e.key === 'Escape') sluitWissen(); });
  wis.addEventListener('click', () => {
    const lijst = kies();
    if (!lijst.length) return;
    try {
      api.applyAnnotationBatch(wisOps(lijst));
      api.redrawAnnotations?.();
    } catch (e) {
      console.warn('[seed43] delete:', e);
    }
    sluitWissen();
  });
  document.body.appendChild(laag);
  ververs();
  wis.focus();
}
