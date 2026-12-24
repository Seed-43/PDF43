// Where a new PDF made from a sheet goes: the user picks the folder and name
// first, so nothing is left behind in the computer's temp folder.

const OPSLAG = 'seed43.nieuwPdfMap';

export const mapVan = (pad) => { const m = /^(.*)[\\/][^\\/]+$/.exec(String(pad || '')); return m ? m[1] || '/' : null; };
export const naamVan = (pad) => String(pad || '').split(/[\\/]/).pop();
const voeg = (map, naam) => `${map.replace(/[\\/]$/, '')}${/\\/.test(map) || /^[a-z]:/i.test(map) ? '\\' : '/'}${naam}`;
/** The same file, however its path is written (Windows does not mind capitals or slashes). */
export function zelfdePad(a, b) {
  const kaal = (p) => { const s = String(p || '').replace(/^\\\\\?\\/, '').replace(/\\/g, '/'); return /^[a-z]:/i.test(s) || s.startsWith('//') ? s.toLowerCase() : s; };
  return kaal(a) === kaal(b);
}

/** "Name of the sheet - 2026-12-24.pdf", on the user's own calendar day. */
export function voorstelNaam(naam, nu = new Date()) {
  const d = `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`;
  return `${String(naam || '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'Sheet'} - ${d}.pdf`;
}

/** Paths of the open documents, and of the one in front, from the app's tabs. */
export function openPaden(doc = document) {
  const pad = (el) => { const t = el?.getAttribute?.('title') || ''; return /[\\/]/.test(t) ? t : null; };
  return {
    alle: [...doc.querySelectorAll('.document-tab-title')].map(pad).filter(Boolean),
    voor: pad(doc.querySelector('.document-tab.active .document-tab-title')),
  };
}

/** The name, or the first free "name (2)", "name (3)" when that file is there already. */
async function vrijeNaam(T, map, naam) {
  const stam = naam.replace(/\.pdf$/i, '');
  try {
    for (let i = 1; i < 100; i++) {
      const n = i === 1 ? naam : `${stam} (${i}).pdf`;
      await T.core.invoke('allow_fs_scope', { path: voeg(map, n) });
      if (!(await T.fs.exists(voeg(map, n)))) return n;
    }
  } catch {}
  return naam;   // cannot look there: the dialog itself asks before replacing
}

/**
 * Ask where the new PDF goes. Starts in the folder of the open drawing, else
 * where the last one went, else Documents. Resolves to the path, or null when
 * the user cancels. A file that is open now is refused, not overwritten.
 */
export async function kiesPad(T, naam, { open = openPaden(), opslag = globalThis.localStorage, zeg = (t) => alert(t) } = {}) {
  let tijdelijk = null, vorige = null, documenten = null;
  try { tijdelijk = (await T.path.tempDir()).replace(/[\\/]$/, ''); } catch {}
  try { vorige = opslag?.getItem(OPSLAG) || null; } catch {}
  try { documenten = await T.path.documentDir(); } catch {}
  const inTemp = (m) => !!tijdelijk && zelfdePad(m.slice(0, tijdelijk.length), tijdelijk);
  let map = [mapVan(open.voor), vorige, documenten].find((m) => m && !inTemp(m)) || null;
  let voorstel = map ? await vrijeNaam(T, map, naam) : naam;
  for (;;) {
    const gekozen = await T.dialog.save({ defaultPath: map ? voeg(map, voorstel) : voorstel, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (!gekozen) return null;
    let pad = String(gekozen);
    map = mapVan(pad) || map;
    voorstel = naamVan(pad);
    if (!/\.pdf$/i.test(pad)) {
      // The dialog asked about overwriting the name without .pdf, not this one.
      pad += '.pdf'; voorstel += '.pdf';
      await T.core.invoke('allow_fs_scope', { path: pad });
      if (await T.fs.exists(pad)) { zeg(`${voorstel} already exists there. Choose another name, or pick that file to replace it.`); continue; }
    }
    if (open.alle.some((p) => zelfdePad(p, pad))) { zeg(`${voorstel} is open now. Choose another name.`); continue; }
    try { opslag?.setItem(OPSLAG, map); } catch {}
    return pad;
  }
}
