// @ts-check
/* =========================================================================
   Mesure et mise en forme de texte (partagées par le modèle de grille,
   la mise en page des affiches et les rendus SVG / Canvas).
   ========================================================================= */
window.MF = window.MF || {};

MF.text = (() => {
  let ctx = null;
  const cache = new Map();

  /** Largeur d'un texte (unités = px de la taille donnée). Mesurée une fois à 100 px : la largeur est proportionnelle à la taille. */
  function measure(text, size, family, weight = 600) {
    const k = `${weight}|${family}|${text}`;
    let w = cache.get(k);
    if (w === undefined) {
      ctx = ctx || document.createElement('canvas').getContext('2d');
      ctx.font = `${weight} 100px ${family}`;
      w = ctx.measureText(text).width;
      if (cache.size > 20000) cache.clear();
      cache.set(k, w);
    }
    return (w * size) / 100;
  }
  /** À appeler quand une police finit de charger (les mesures changent). */
  const invalidate = () => cache.clear();

  /** Coupe un mot trop long pour la largeur, avec un tiret (jamais moins de 3 lettres en fin de mot). */
  function splitLongWord(word, size, maxW, family, weight) {
    const parts = [];
    let cur = '';
    for (const ch of word) {
      if (cur && measure(cur + ch + '-', size, family, weight) > maxW) { parts.push(cur + '-'); cur = ch; } else cur += ch;
    }
    if (cur) parts.push(cur);
    const n = parts.length;
    if (n > 1 && [...parts[n - 1]].length < 3) {
      const prev = [...parts[n - 2].slice(0, -1)], take = Math.min(3 - [...parts[n - 1]].length, prev.length - 2);
      if (take > 0) { parts[n - 1] = prev.slice(-take).join('') + parts[n - 1]; parts[n - 2] = prev.slice(0, -take).join('') + '-'; }
    }
    return parts;
  }

  /** Découpe en lignes ; null si un mot ne tient pas et que la césure est interdite. */
  function wrap(text, size, maxW, family, weight, allowSplit = true) {
    const lines = [];
    for (const para of String(text).split(/\n/)) {
      let cur = '';
      for (const raw of para.split(/\s+/).filter(Boolean)) {
        const tooWide = measure(raw, size, family, weight) > maxW;
        if (tooWide && !allowSplit) return null;
        const pieces = tooWide ? splitLongWord(raw, size, maxW, family, weight) : [raw];
        for (const word of pieces) {
          const tryLine = cur ? cur + ' ' + word : word;
          if (!cur || measure(tryLine, size, family, weight) <= maxW) cur = tryLine;
          else { lines.push(cur); cur = word; }
        }
      }
      lines.push(cur);
    }
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
  }

  /**
   * Plus grande taille de police (entre min et max) pour laquelle le texte tient dans la boîte.
   * `squeeze` : resserrements horizontaux permis (1 = aucun). Un texte un peu resserré reste
   * plus lisible qu'un texte plus petit : on garde le meilleur compromis taille × largeur.
   * La césure d'un mot n'est retenue que si elle fait nettement grandir le texte.
   * Si rien ne tient à la taille minimale, on descend jusqu'à `floor` plutôt que de déborder.
   * @param {string} text
   * @param {number} boxW
   * @param {number} boxH
   * @param {{ family?: string, weight?: number, lineH?: number, max?: number, min?: number, floor?: number, squeeze?: number[] }} [o]
   * @returns {{ size: number, lines: string[], sx: number }}
   */
  function fit(text, boxW, boxH, { family, weight = 600, lineH = 1.1, max = 17, min = 6.5, floor = min, squeeze = [1] } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return { size: max, lines: [], sx: 1 };
    const SPLIT = 0.85; // une césure doit faire gagner au moins 15 %
    const STEP = 0.25;
    let best = null, score = 0;
    for (const sx of squeeze) {
      for (const allowSplit of [false, true]) {
        const k = sx ** 0.4 * (allowSplit ? SPLIT : 1);
        for (let size = max; size >= min - 1e-9; size -= STEP) {
          if (size * k <= score) break; // ne peut plus faire mieux
          const lines = wrap(clean, size, boxW / sx, family, weight, allowSplit);
          if (lines && lines.length * size * lineH <= boxH) {
            score = size * k;
            best = { size, lines, sx };
            break;
          }
        }
      }
    }
    if (best) return best;
    // Rien ne tient : plus petit et plus resserré, jusqu'au plancher
    const sx = Math.min(...squeeze);
    for (let size = min - STEP; size >= floor - 1e-9; size -= STEP) {
      const lines = wrap(clean, size, boxW / sx, family, weight, true);
      if (lines.length * size * lineH <= boxH) return { size, lines, sx };
    }
    return { size: floor, lines: wrap(clean, floor, boxW / sx, family, weight, true), sx };
  }

  return { measure, invalidate, wrap, fit };
})();
