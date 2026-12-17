// The door for other Seed43 extensions (the Seed43 Field extension first).
//
// Open PDF Studio does not let one extension add groups to another's ribbon
// tab, but both run in the same window. Seed43 puts `window.seed43Koppeling`
// there and announces it ('seed43:klaar'); an extension hands it a section:
//
//   const k = window.seed43Koppeling.voegToe({
//     id: 'field', label: 'Field',
//     items: [ribbon items, as for registerRibbonTab] or a function giving them (ids get the section id in front),
//     tab: { label: 'Field', title, bouw(), ververs() },   // optional: takes the Collab tab's place
//   });
//   k.update(itemId, changes); k.weg();
//
// A section may also offer services Seed43's own tools use when they can:
//   diensten: { ocr: { beschikbaar(): boolean, lees(blob: PNG, { signal }): Promise<string> } }
// Read area (ocr/gebied.js) asks `ocr` first, but only while beschikbaar() is
// true (Field: signed in with a current licence). A throw, a timeout or false
// means Paddle OCR reads it instead.
//
// Seed43 shows the items as a group of its own ribbon tab, and the tab in the
// drawer instead of Collab. When the extension goes (k.weg, or it is switched
// off), Seed43 puts everything back. When Seed43 itself goes it announces
// 'seed43:weg', so the extension can show its own ribbon tab instead.

import { vervangCollabTab } from './eigenschappen.js';

const secties = new Map();   // id -> section
let haken = null;            // { herbouw(), update(id, changes) } from index.js

const ID = /^[a-z][a-z0-9-]{0,23}$/;
const voorvoegsel = (id, itemId) => `${id}-${itemId}`;

/** The sections, as ribbon groups (for index.js bouwTab). */
export function koppelGroepen() {
  return [...secties.values()].map((s) => ({
    id: `ext-${s.id}`, label: s.label,
    items: ((typeof s.items === 'function' ? s.items() : s.items) || []).map((it) => ({ ...it, id: voorvoegsel(s.id, it.id) })),
  })).filter((g) => g.items.length);
}

/** The OCR service of an extension that is connected and licensed, or null. */
export function veldOcr() {
  for (const s of secties.values()) {
    const d = s.diensten?.ocr;
    if (!d || typeof d.lees !== 'function') continue;
    try { if (d.beschikbaar?.() === true) return d; } catch {}
  }
  return null;
}

/** The section that stands in for Collab, if any (for the Collab ribbon button). */
export function collabVervanger() {
  return [...secties.values()].find((s) => s.tab) || null;
}

export function startKoppeling({ versie, herbouw, update }) {
  haken = { herbouw, update };
  window.seed43Koppeling = Object.freeze({
    versie,
    voegToe(sectie) {
      if (!sectie || !ID.test(sectie.id || '')) throw new Error('seed43Koppeling: a section needs an id (a-z, 0-9, -)');
      secties.set(sectie.id, sectie);
      if (sectie.tab) vervangCollabTab({ ...sectie.tab });
      haken?.herbouw();
      return {
        update: (itemId, changes) => { try { haken?.update(voorvoegsel(sectie.id, itemId), changes); } catch {} },
        weg: () => {
          if (secties.get(sectie.id) !== sectie) return;
          secties.delete(sectie.id);
          if (sectie.tab) vervangCollabTab(collabVervanger()?.tab || null);
          haken?.herbouw();
        },
      };
    },
  });
  window.dispatchEvent(new CustomEvent('seed43:klaar', { detail: { versie } }));
}

export function stopKoppeling() {
  if (collabVervanger()) vervangCollabTab(null);
  secties.clear();
  haken = null;
  if (window.seed43Koppeling) {
    try { delete window.seed43Koppeling; } catch { window.seed43Koppeling = undefined; }
    window.dispatchEvent(new CustomEvent('seed43:weg'));
  }
}
