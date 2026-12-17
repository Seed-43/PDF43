// Names as notes in saved PDFs (Seed43 drawer ⋮ menu, off by default).
//
// Seed43 elements and stamps always keep their name (subject) in Open PDF
// Studio. When a PDF is saved or printed, Open PDF Studio writes each Seed43
// markup as a PDF annotation whose note text is that name, and other viewers
// (Acrobat, Bluebeam, browsers) pop the note up when it is clicked; some print
// it. With the option off (the default: Edge and other viewers show a comment icon for every note), the name is left out of the saved or printed file
// only: it is blanked while that one markup is written and put straight back.
//
// The host has no save event for extensions. It draws each extension markup
// (render) on a canvas of its own just before writing it, and reads the note
// right after, in the same step; the app's own page canvas is in the page, an
// export canvas is not. So render blanks the name there, and a microtask puts
// it back as soon as that step is done.

const SLEUTEL = 'seed43.pdfNotes';

export function notitiesAan() {
  try { return localStorage.getItem(SLEUTEL) === '1'; } catch { return false; }
}

export function zetNotities(aan) {
  try { localStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch {}
}

/** `{ subject }` for a new or changed markup (always kept in the app). */
export function metNotitie(naam) {
  // Off: no note text at all, so nothing is left in the saved file to show as a comment icon.
  return naam && notitiesAan() ? { subject: naam } : {};
}

/** Call at the start of a Seed43 render: leaves the name out of a saved or printed PDF when the option is off. */
export function zonderNotitieBijOpslaan(ctx, ann) {
  if (notitiesAan() || !ann?.subject || ctx?.canvas?.isConnected === true) return;
  const naam = ann.subject;
  try {
    ann.subject = '';
    queueMicrotask(() => { if (ann.subject === '') ann.subject = naam; });
  } catch { /* a read-only copy: nothing to do */ }
}
