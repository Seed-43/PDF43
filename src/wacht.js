// Edits that wait for the page to be ready.
//
// After the app reloads the document (Delete area, Edit, undo of those), its
// annotations come back page by page, and an edit on a page that is not
// ready yet is refused with "Page N annotations are not ready". The old
// elements then ignore dragging, Space and the form until they are cut and
// pasted (which makes new ones). This wraps applyAnnotationBatch: on that
// error it waits for the page and tries again, so nothing is lost.

const NIET_KLAAR = /Page (\d+) annotations are not ready/;

/** Wrap api.applyAnnotationBatch once. Returns a function that undoes it. */
export function wachtOpPaginas(api) {
  if (!api || api.__seed43Wacht || typeof api.applyAnnotationBatch !== 'function') return () => {};
  const oud = api.applyAnnotationBatch.bind(api);
  const nieuw = (ops) => {
    try { return oud(ops); } catch (e) {
      const m = NIET_KLAAR.exec(String(e?.message || e));
      if (!m || typeof api.waitForPageAnnotations !== 'function') throw e;
      // Wait for every page the edit touches, then try once more.
      const paginas = new Set([Number(m[1])]);
      return (async () => {
        for (let ronde = 0; ronde < 4; ronde++) {
          for (const p of paginas) { try { await api.waitForPageAnnotations(p); } catch {} }
          try { return oud(ops); } catch (e2) {
            const m2 = NIET_KLAAR.exec(String(e2?.message || e2));
            if (!m2 || ronde === 3) throw e2;
            paginas.add(Number(m2[1]));
          }
        }
      })();
    }
  };
  api.applyAnnotationBatch = nieuw;
  api.__seed43Wacht = true;
  return () => { api.applyAnnotationBatch = oud; delete api.__seed43Wacht; };
}
