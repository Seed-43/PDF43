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
// Seed43 also hands other extensions a few helpers on the same door (read only):
//   leesPaddle(page, rect)  -> Promise<{ tekst, hoogte }>   Paddle OCR of a box of a page (page points, top left),
//                              the text in lines, and the typical word height in points. Loads the models on first use.
//   paginaVlak(x, y, page)  -> where a page sits on screen: { page, ox, oy, s, rect } (x, y: a screen point; or page alone)
//   paginaVlakWacht(x, y, page) -> Promise of the same; waits once for a page size that is not known yet
//   volgBeeld(fn)           -> calls fn when the view scrolls or zooms; returns a function that stops it
// (Field's Read area uses these: it draws the box and makes the text box, and asks
// Paddle when Field's own reader cannot be reached.)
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

/** The section that stands in for Collab, if any (for the Collab ribbon button). */
export function collabVervanger() {
  return [...secties.values()].find((s) => s.tab) || null;
}

export function startKoppeling({ versie, herbouw, update, hulp = {} }) {
  haken = { herbouw, update };
  window.seed43Koppeling = Object.freeze({
    versie,
    leesPaddle: hulp.leesPaddle,
    paginaVlak: hulp.paginaVlak,
    paginaVlakWacht: hulp.paginaVlakWacht,
    volgBeeld: hulp.volgBeeld,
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
