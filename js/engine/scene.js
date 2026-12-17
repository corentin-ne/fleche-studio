// @ts-check
/* =========================================================================
   Composition de l'affiche : fond, titre, grille, listes (croisés, mêlés,
   codés), stickers. Produit une scène = { W, H, ops, grid } que MF.renderers
   dessine à l'identique en SVG (écran / export) et en PNG.

   Coordonnées en unités case (1 case = 100). Les stickers sont positionnés
   en fractions de l'affiche, ils suivent donc ses changements de taille.
   ========================================================================= */
window.MF = window.MF || {};

MF.scene = (() => {
  const U = 100;
  const GAP = 56;              // espace entre titre, grille et listes
  // Jeux où une case porte un chiffre ou une lettre, solution montrée à part des cases données
  const LETTER_GAMES = new Set(['sudoku', 'wordoku', 'calcudoku', 'futoshiki', 'kakuro', 'echelle', 'cases', 'gratte', 'suguru', 'numbrix', 'escalier', 'acrostiche', 'anagrammes']);

  /** Petits dessins des jeux à cocher (étoile, lampe, tente, bateau, arbre, départ, arrivée), centrés sur la case. */
  function glyph(kind, x, y, fill, accent = fill) {
    const cx = x + U / 2, cy = y + U / 2;
    switch (kind) {
      case 'star': {
        const pts = [];
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 15 : 34; pts.push([cx + r * Math.cos(a), cy + 2 + r * Math.sin(a)]); }
        return [{ op: 'poly', pts, fill }];
      }
      case 'lamp': return [
        { op: 'circle', cx, cy: cy - 6, r: 22, fill },
        { op: 'rect', x: cx - 11, y: cy + 14, w: 22, h: 14, r: 4, fill },
        { op: 'circle', cx: cx - 7, cy: cy - 13, r: 6, fill: '#ffffff', opacity: 0.55 },
      ];
      case 'tent': return [
        { op: 'poly', pts: [[cx, y + 20], [x + 82, y + 78], [x + 18, y + 78]], fill },
        { op: 'poly', pts: [[cx, y + 46], [cx + 11, y + 78], [cx - 11, y + 78]], fill: '#ffffff', opacity: 0.6 },
      ];
      case 'ship': return [{ op: 'rect', x: x + 16, y: y + 16, w: U - 32, h: U - 32, r: 30, fill }];
      case 'tree': return [
        { op: 'rect', x: cx - 6, y: cy + 8, w: 12, h: 26, r: 3, fill: '#8a5a2b' },
        { op: 'circle', cx, cy: cy - 6, r: 26, fill: accent },
        { op: 'circle', cx: cx - 9, cy: cy - 14, r: 8, fill: '#ffffff', opacity: 0.25 },
      ];
      case 'start': return [{ op: 'circle', cx, cy, r: 30, fill: accent }, { op: 'poly', pts: [[cx - 9, cy - 14], [cx + 15, cy], [cx - 9, cy + 14]], fill: '#ffffff' }];
      case 'goal': return glyph('star', x, y, accent).concat([{ op: 'circle', cx, cy: cy + 2, r: 7, fill: '#ffffff', opacity: 0.7 }]);
      default: return [];
    }
  }
  const { font, weightFor } = MF.design;

  /* ---------------- Cases ---------------- */
  function cellOps(model, puzzle, ctx) {
    const { d, C, m, ox, oy, opts } = ctx;
    const shaped = model.shape && model.shape !== 'rect';
    const ops = [], top = [];
    const X = c => ox + c * U, Y = r => oy + r * U;
    const interactive = !opts.forExport;
    const inBand = r => !shaped && r < model.top;
    const tile = (r, c, fill, extra = {}) => (m.gap > 0
      ? { op: 'rect', x: X(c) + m.inset, y: Y(r) + m.inset, w: m.inner, h: m.inner, r: m.radius, fill, ...extra }
      : { op: 'rect', x: X(c), y: Y(r), w: U, h: U, fill, ...extra });

    model.cells.forEach((row, r) => row.forEach((cell, c) => {
      const x = X(c), y = Y(r);
      if (cell.type === 'out' || cell.type === 'hint' || cell.type === 'label' || cell.type === 'sym') return;
      if (cell.type === 'void') {
        if (inBand(r)) return; // bande libre : couleur du cadre (déjà peinte) ou fond de l'affiche
        if (d.voids === 'frame' && shaped) ops.push({ op: 'rect', x, y, w: U, h: U, fill: C.frame });
        else if (d.voids === 'light') ops.push(tile(r, c, C.void));
        else if (d.voids === 'hatch') { ops.push(tile(r, c, C.letter)); ops.push(tile(r, c, { type: 'hatch', color: C.line })); }
        // Forme + cases transparentes : silhouette légère pour que la forme reste lisible
        else if (d.voids === 'transparent' && shaped) ops.push(tile(r, c, C.letter, { opacity: 0.35 }));
        if (interactive && opts.photoMarks) {
          top.push({ op: 'group', opacity: 0.55, cls: 'photo-cell', children: [
            { op: 'rect', x: x + 14, y: y + 14, w: U - 28, h: U - 28, r: 10, fill: 'none', stroke: '#ffffff', sw: 2.5, dash: '6 5' },
            { op: 'path', d: `M${x + 30} ${y + 66}l13-15 9 10 7-7 11 12Z`, fill: '#ffffff' },
            { op: 'circle', cx: x + 62, cy: y + 38, r: 5, fill: '#ffffff' },
          ] });
        }
        return;
      }
      if (cell.type === 'block') { ops.push(tile(r, c, C.frame, m.gap > 0 && d.cell.shadow ? { shadow: true } : {})); return; }

      if (m.gap === 0 && m.line > 0) ops.push({ op: 'rect', x, y, w: U, h: U, fill: C.line });
      const MC = ctx.MC;
      let fill = cell.type === 'clue' ? (MC ? MC.clueFill(r, c) : C.clue) : (MC ? MC.cellFill(r, c) : C.letter);
      // Diagonales du sudoku X, lettres du mot mystère (solution)
      if (cell.tint || (cell.left && opts.letters)) fill = MF.util.mix(fill, C.frame, 0.16);
      // Sol d'une pièce (7 différences)
      if (cell.bg) fill = cell.bg;
      const meta = interactive ? { cls: `cell ${cell.type}`, data: { r, c } } : {};
      const shadow = m.gap > 0 && d.cell.shadow;
      if (cell.type === 'letter' && d.cell.letterShape === 'circle') ops.push({ op: 'circle', cx: x + U / 2, cy: y + U / 2, r: m.inner / 2, fill, shadow, ...meta });
      else ops.push({ op: 'rect', x: x + m.inset, y: y + m.inset, w: m.inner, h: m.inner, r: m.radius, fill, shadow, ...meta });
    }));
    return { base: ops, marks: top };
  }

  function contentOps(model, puzzle, ctx) {
    const { d, C, m, ox, oy, opts, MC } = ctx;
    const ops = [];
    // Multicolore : couleur d'une case, ou couleur normale si l'option est coupée
    const letterInk = (r, c, base) => (MC ? MC.letter(r, c, base) : base);
    const inkAt = (r, c, base) => (MC ? MC.ink(r, c, base) : base);
    const X = c => ox + c * U, Y = r => oy + r * U;
    const letterText = (x, y, ch, fill, size = U * 0.56, dy = 0.69) => ({
      op: 'text', x: x + U / 2, y: y + U * dy, text: ch, size, font: m.letterFont, weight: m.letterWeight, fill, anchor: 'middle', cls: opts.forExport ? undefined : 'sol',
    });
    const arrowW = 3.2 * d.arrows.size;

    // Mots mêlés : capsules autour des mots trouvés (solution)
    if (model.game === 'meles' && opts.letters) {
      for (const [key, s] of model.slots) {
        const wc = MC?.word(key), col = wc ? MF.design.readable(wc, C.letter, 2) : C.arrow;
        const [r0, c0] = s.cells[0], [r1, c1] = s.cells[s.cells.length - 1];
        const x0 = X(c0) + U / 2, y0 = Y(r0) + U / 2, x1 = X(c1) + U / 2, y1 = Y(r1) + U / 2;
        const len = Math.hypot(x1 - x0, y1 - y0) + U * 0.8;
        ops.push({ op: 'group', tx: (x0 + x1) / 2, ty: (y0 + y1) / 2, rot: (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI, children: [
          { op: 'rect', x: -len / 2, y: -U * 0.36, w: len, h: U * 0.72, r: U * 0.36, fill: col, opacity: 0.16 },
          { op: 'rect', x: -len / 2, y: -U * 0.36, w: len, h: U * 0.72, r: U * 0.36, fill: 'none', stroke: col, sw: 5 },
        ] });
      }
    }

    model.cells.forEach((row, r) => row.forEach((cell, c) => {
      const x = X(c), y = Y(r);
      if (cell.type === 'clue') {
        if (cell.split) {
          const a = m.inset, b = U - m.inset, mid = U / 2;
          const sw = Math.max(1.6, (m.line || 2.5) * 0.7);
          ops.push(cell.split === 'v'
            ? { op: 'line', x1: x + mid, y1: y + a, x2: x + mid, y2: y + b, stroke: C.line, sw }
            : { op: 'line', x1: x + a, y1: y + mid, x2: x + b, y2: y + mid, stroke: C.line, sw });
        }
        const clueInk = MC ? MC.clueInk(r, c) : C.clueInk;
        for (const cl of cell.clues) {
          const { size: fs, lines, sx = 1 } = cl.fit;
          const blockH = lines.length * fs * m.lineH;
          const t = y + cl.box.y + (cl.box.h - blockH) / 2;
          lines.forEach((text, k) => ops.push({
            op: 'text', x: x + cl.box.x + cl.box.w / 2, y: t + k * fs * m.lineH + (fs * m.lineH - fs) / 2 + fs * 0.8,
            text, size: fs, font: m.clueFont, weight: m.clueWeight, fill: clueInk, anchor: 'middle', ...(sx < 1 ? { sx } : {}),
          }));
          if (cl.missing && !opts.forExport) {
            const narrow = cl.box.w < U / 2;
            const cx = x + cl.box.x + cl.box.w / 2, cy = y + cl.box.y + cl.box.h / 2;
            const bw = cl.box.w - 10, bh = narrow ? 44 : 26;
            // Case étroite : le libellé passe sur deux lignes (premier mot, puis le reste)
            const todo = MF.i18n.t('à définir'), cut = todo.indexOf(' ');
            const label = narrow && cut > 0
              ? [{ op: 'text', x: cx, y: cy - 3, text: todo.slice(0, cut), size: 11, font: m.clueFont, weight: 700, fill: C.arrow, anchor: 'middle' }, { op: 'text', x: cx, y: cy + 11, text: todo.slice(cut + 1), size: 11, font: m.clueFont, weight: 700, fill: C.arrow, anchor: 'middle' }]
              : [{ op: 'text', x: cx, y: cy + 5, text: todo, size: 13, font: m.clueFont, weight: 700, fill: C.arrow, anchor: 'middle' }];
            ops.push({ op: 'group', cls: 'missing', data: { key: cl.wid }, children: [{ op: 'rect', x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, r: 13, fill: '#ffffff', stroke: C.arrow, sw: 2, dash: '5 4' }, ...label] });
          }
        }
        return;
      }
      if (cell.type === 'block' && cell.sums) {
        const ink = MF.util.onColor(C.frame), a = m.inset + 4, b = U - m.inset - 4;
        ops.push({ op: 'line', x1: x + a, y1: y + a, x2: x + b, y2: y + b, stroke: ink, sw: 2.5, opacity: 0.6 });
        if (cell.sums.a) ops.push({ op: 'text', x: x + U - m.inset - 9, y: y + m.inset + 34, text: String(cell.sums.a), size: 30, font: m.letterFont, weight: 700, fill: ink, anchor: 'end' });
        if (cell.sums.d) ops.push({ op: 'text', x: x + m.inset + 9, y: y + U - m.inset - 10, text: String(cell.sums.d), size: 30, font: m.letterFont, weight: 700, fill: ink });
        return;
      }
      if (cell.type === 'block' && cell.text) {
        ops.push({ op: 'text', x: x + U / 2, y: y + U * 0.67, text: cell.text, size: U * 0.5, font: m.letterFont, weight: 800, fill: MF.util.onColor(C.frame), anchor: 'middle' });
        return;
      }
      if (cell.type === 'icon') { ops.push(...glyph(cell.icon, x, y, C.ink, '#3f8f4a')); return; }
      // Meuble (emoji) ou personnage (pion de couleur) d'un plan
      if (cell.item?.emoji) ops.push({ op: 'text', x: x + U / 2, y: y + U / 2 + 2, text: cell.item.emoji, size: U * 0.58, emoji: true, anchor: 'middle', baseline: 'middle', fill: '#000000' });
      else if (cell.item?.token) ops.push({ op: 'circle', cx: x + U / 2, cy: y + U * 0.62, r: U * 0.22, fill: cell.item.token, stroke: '#ffffff', sw: 4 }, { op: 'circle', cx: x + U / 2, cy: y + U * 0.3, r: U * 0.13, fill: cell.item.token, stroke: '#ffffff', sw: 4 });
      if (cell.type === 'scene') return;
      if (cell.type === 'hint') { ops.push({ op: 'text', x: x + U / 2, y: y + U * 0.66, text: cell.text, size: U * 0.44, font: m.letterFont, weight: 700, fill: C.list, anchor: 'middle' }); return; }
      if (cell.type === 'sym') { ops.push({ op: 'text', x: x + U / 2, y: y + U * 0.7, text: cell.ch, size: U * 0.6, font: m.letterFont, weight: 700, fill: C.list, anchor: 'middle' }); return; }
      if (cell.type === 'label') {
        const len = cell.span * U - 16;
        const size = Math.min(U * 0.4, (U * 0.4 * len) / Math.max(1, MF.text.measure(cell.text, U * 0.4, m.clueFont, 700)));
        ops.push(cell.rot
          ? { op: 'group', tx: x + U / 2, ty: y + cell.span * U - 8, rot: -90, children: [{ op: 'text', x: 0, y: size * 0.36, text: cell.text, size, font: m.clueFont, weight: 700, fill: C.list }] }
          : { op: 'text', x: x + cell.span * U - 8, y: y + U / 2 + size * 0.36, text: cell.text, size, font: m.clueFont, weight: 700, fill: C.list, anchor: 'end' });
        return;
      }
      if (cell.type !== 'letter') return;

      if (model.game === 'meles') { ops.push({ ...letterText(x, y, cell.ch, letterInk(r, c, cell.left && opts.letters ? C.solution : C.ink), U * 0.52, 0.68), cls: undefined }); return; }
      // Picross (case pleine) et logigramme (rond) : la solution, et les cases données
      if (cell.mark) {
        const on = cell.ch === '1' || cell.ch === 'O';
        const show = opts.letters || cell.given;
        const cross = () => ops.push({ op: 'path', d: `M${x + 34} ${y + 34}L${x + 66} ${y + 66}M${x + 66} ${y + 34}L${x + 34} ${y + 66}`, fill: 'none', stroke: C.ink, sw: 5, cap: 'round', opacity: 0.55 });
        const label = (fill = inkAt(r, c, C.ink)) => cell.label && ops.push({ op: 'text', x: x + U / 2, y: y + U * 0.67, text: cell.label, size: U * (cell.mark === 'paint' ? 0.4 : 0.5), font: m.letterFont, weight: 700, fill, anchor: 'middle' });
        const box = fill => ({ op: 'rect', x: x + m.inset + 4, y: y + m.inset + 4, w: m.inner - 8, h: m.inner - 8, r: Math.min(m.radius, 14), fill });
        switch (cell.mark) {
          case 'fill': if (on && show) ops.push(box(letterInk(r, c, C.ink))); else if (!on && cell.given) cross(); break;
          case 'dot': if (on && opts.letters) ops.push({ op: 'circle', cx: x + U / 2, cy: y + U / 2, r: U * 0.22, fill: letterInk(r, c, C.solution) }); break;
          case 'binary': if (show) ops.push(letterText(x, y, cell.ch, letterInk(r, c, cell.given ? C.ink : C.solution), U * 0.56, 0.7)); break;
          case 'star': case 'lamp': case 'tent': case 'ship':
            if (on && show) ops.push(...glyph(cell.mark, x, y, letterInk(r, c, cell.given ? C.ink : C.solution)));
            else if (!on && cell.given) cross();
            break;
          case 'shade':
            if (on && show) { ops.push(box(letterInk(r, c, C.ink))); label(MF.util.onColor(C.ink)); } else label();
            break;
          case 'paint': {
            const col = model.palette?.[parseInt(cell.ch, 36)];
            if (opts.letters && col && cell.ch !== '0') ops.push(box(col));
            if (!opts.letters) label();
            break;
          }
          case 'diff':
            if (on && opts.letters) ops.push({ op: 'circle', cx: x + U / 2, cy: y + U / 2, r: U * 0.46, fill: 'none', stroke: '#e4405f', sw: 8 });
            break;
          case 'path':
            if (on && opts.letters && !cell.icon) ops.push({ op: 'circle', cx: x + U / 2, cy: y + U / 2, r: U * 0.2, fill: letterInk(r, c, C.solution) });
            break;
          default: break;
        }
        if (cell.icon) ops.push(...glyph(cell.icon, x, y, C.ink, C.arrow));
        return;
      }
      if (LETTER_GAMES.has(model.game)) {
        if (cell.corner) ops.push({ op: 'text', x: x + m.inset + 7, y: y + m.inset + 24, text: cell.corner, size: 22, font: m.letterFont, weight: 700, fill: inkAt(r, c, C.ink), opacity: 0.85 });
        if (opts.letters || cell.given) {
          const long = cell.ch.length > 1 ? 0.78 : 1;
          const tx = letterText(x, y, cell.ch, letterInk(r, c, cell.given ? C.ink : C.solution), U * (cell.corner ? 0.5 : 0.56) * long, cell.corner ? 0.78 : 0.7 - (1 - long) * 0.2);
          ops.push(cell.given ? { ...tx, weight: Math.max(700, m.letterWeight), cls: undefined } : tx);
        }
        return;
      }
      if (model.game === 'croises' || model.game === 'codes') {
        const label = model.game === 'codes' ? cell.code : cell.num;
        if (label) ops.push({ op: 'text', x: x + m.inset + 7, y: y + m.inset + 23, text: String(label), size: model.game === 'codes' ? 22 : 21, font: m.letterFont, weight: 700, fill: inkAt(r, c, C.ink), opacity: 0.8 });
        const given = (model.game === 'codes' && model.givens?.has(cell.ch)) || cell.given;
        if (opts.letters || given) ops.push(letterText(x, y, cell.ch, letterInk(r, c, given && !opts.letters ? C.ink : C.solution), U * 0.5, 0.76));
        return;
      }
      if (opts.letters) ops.push(letterText(x, y, cell.ch, letterInk(r, c, C.solution)));
      for (const a of cell.arrows) {
        const arrowC = MC ? MC.arrow(r, c, a.arrow, C.arrow) : C.arrow;
        const g = MF.gridModel.arrowShape(a.arrow, a.at, d.arrows.style, d.arrows.size);
        const dx = a.arrow === 'right' || a.arrow === 'rightDown' ? m.inset - 1.5 : 0;
        const dy = a.arrow === 'down' || a.arrow === 'downRight' ? m.inset - 1.5 : 0;
        const mv = list => list.map(([p, q]) => [x + dx + p, y + dy + q]);
        if (g.line) ops.push({ op: 'polyline', pts: mv(g.line), stroke: arrowC, sw: arrowW, join: 'round', cap: 'round' });
        if (g.line2) ops.push({ op: 'polyline', pts: mv(g.line2), stroke: arrowC, sw: arrowW, join: 'round', cap: 'round' });
        if (g.poly) ops.push({ op: 'poly', pts: mv(g.poly), fill: arrowC });
        if (g.dot) ops.push({ op: 'circle', cx: x + dx + g.dot[0], cy: y + dy + g.dot[1], r: g.dot[2], fill: arrowC });
      }
    }));

    // Traits épais (régions du sudoku, cages du calcudoku, blocs du logigramme, repères du picross)
    const wallW = Math.max(5, (m.line || 2.5) * 2.4);
    for (const w of model.walls || []) ops.push({ op: 'line', x1: ox + w.x1 * U, y1: oy + w.y1 * U, x2: ox + w.x2 * U, y2: oy + w.y2 * U, stroke: w.color || C.frame, sw: w.thin ? wallW * 0.45 : wallW, cap: 'round' });
    // 7 différences en 3D : les deux images, puis les différences entourées (solution)
    for (const ph of model.photos || []) {
      ops.push({ op: 'image', src: ph.src, x: X(ph.x), y: Y(ph.y), w: ph.w * U, h: ph.h * U, fit: 'fill', r: 24 });
      ops.push({ op: 'rect', x: X(ph.x), y: Y(ph.y), w: ph.w * U, h: ph.h * U, r: 24, fill: 'none', stroke: C.frame, sw: 6 });
    }
    if (opts.letters) for (const sp of model.spots || []) for (const dy of [0, -(model.offset3d || 0)]) ops.push({ op: 'circle', cx: X(sp.x), cy: Y(sp.y + dy), r: sp.r * U, fill: 'none', stroke: '#e4405f', sw: 9 });
    // Boucle : points aux coins des cases, et la boucle elle-même (solution)
    if (model.lattice) {
      for (let r = 0; r <= model.rows; r++) for (let c = 0; c <= model.cols; c++) ops.push({ op: 'circle', cx: X(c), cy: Y(r), r: 7, fill: C.ink });
    }
    if (opts.letters) for (const w of model.solLines || []) ops.push({ op: 'line', x1: ox + w.x1 * U, y1: oy + w.y1 * U, x2: ox + w.x2 * U, y2: oy + w.y2 * U, stroke: C.solution, sw: wallW * 1.3, cap: 'round' });
    // Points à relier : la solution (tracé fermé), puis les points et leurs numéros
    if (model.dots?.length) {
      const P = model.dots.map(p => [ox + p.x * U, oy + p.y * U]);
      if (opts.letters) ops.push({ op: 'poly', pts: P, fill: 'none', stroke: C.solution, sw: 6, join: 'round', cls: 'sol' });
      const big = model.dots.length > 45 ? 0.8 : 1;
      const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
      model.dots.forEach((p, i) => {
        const [px, py] = P[i];
        // Numéro posé vers l'extérieur du dessin
        const a = Math.atan2(py - cy, px - cx), d = 30 * big;
        ops.push({ op: 'circle', cx: px, cy: py, r: 9 * big, fill: i === 0 ? C.arrow : C.ink, cls: 'dot', data: { n: p.n } });
        ops.push({ op: 'text', x: px + Math.cos(a) * d, y: py + Math.sin(a) * d + 10 * big, text: String(p.n), size: 30 * big, font: m.letterFont, weight: 700, fill: C.ink, anchor: 'middle' });
      });
    }
    // Signes du futoshiki, posés à cheval sur deux cases
    for (const sg of model.signs || []) {
      const cx = sg.dir === 'H' ? X(sg.c + 1) : X(sg.c) + U / 2, cy = sg.dir === 'H' ? Y(sg.r) + U / 2 : Y(sg.r + 1);
      ops.push({ op: 'circle', cx, cy, r: U * 0.2, fill: C.letter, stroke: C.line, sw: 2 });
      ops.push({ op: 'text', x: cx, y: cy + U * 0.12, text: sg.sym, size: U * 0.34, font: m.letterFont, weight: 800, fill: C.ink, anchor: 'middle' });
    }
    return ops;
  }

  /** Bande libre d'une grille rectangulaire : repère « zone photo » (écran). */
  function bandMark(model, ox, oy) {
    const x = ox + 20, y = oy + 20, bw = model.cols * U - 40, bh = model.band * U - 40;
    const cx = x + bw / 2, cy = y + bh / 2;
    return { op: 'group', opacity: 0.6, cls: 'photo-band', children: [
      { op: 'rect', x, y, w: bw, h: bh, r: 24, fill: 'none', stroke: '#ffffff', sw: 4, dash: '14 10' },
      { op: 'path', d: `M${cx - 60} ${cy + 20}l35-40 24 27 18-18 43 31Z`, fill: '#ffffff' },
      { op: 'circle', cx: cx + 30, cy: cy - 30, r: 12, fill: '#ffffff' },
      { op: 'text', x: cx, y: cy + 70, text: MF.i18n.t('Zone libre · {cols} × {rows} cases', { cols: model.cols, rows: model.band }), size: 34, font: MF.design.font('inter').css, weight: 700, fill: '#ffffff', anchor: 'middle' },
    ] };
  }

  function gridBlock(model, puzzle, d, C, m, opts, MC) {
    const shaped = model.shape && model.shape !== 'rect';
    const fw = shaped ? 0 : d.frame.width;
    const w = model.cols * U + fw * 2, h = model.rows * U + fw * 2;
    return {
      w, h, fw,
      draw(gx, gy) {
        const ox = gx + fw, oy = gy + fw;
        const ops = [];
        if (!shaped) {
          if (d.voids === 'frame') ops.push({ op: 'rect', x: gx, y: gy, w, h, r: d.frame.radius, fill: C.frame });
          else if (fw > 0) ops.push({ op: 'rect', x: gx + fw / 2, y: gy + fw / 2, w: w - fw, h: h - fw, r: Math.max(0, d.frame.radius - fw / 2), fill: 'none', stroke: C.frame, sw: fw });
        }
        const ctx = { d, C, m, ox, oy, opts, MC };
        const { base, marks } = cellOps(model, puzzle, ctx);
        ops.push(...base, ...contentOps(model, puzzle, ctx), ...marks);
        if (!opts.forExport && opts.photoMarks && model.band) ops.push(bandMark(model, ox, oy));
        return { ops, ox, oy };
      },
    };
  }

  /* ---------------- Listes sous la grille ---------------- */
  function textLines(lines, x, y, size, family, weight, fill, lh, anchor = 'start') {
    return lines.map((text, i) => ({ op: 'text', x, y: y + size * 0.85 + i * size * lh, text, size, font: family, weight, fill, anchor }));
  }

  function asideBlock(model, puzzle, d, C, width, MC = null) {
    const fam = font(d.lists.font).css;
    const fs = d.lists.size;
    const lh = 1.3;
    const wN = weightFor(d.lists.font, 500), wB = weightFor(d.lists.font, 800);
    const parts = [];

    // Listes de textes : croisés (horizontalement / verticalement), mots casés, indices, étapes…
    const lists = model.lists || (model.game === 'croises' && (model.across?.length || model.down?.length)
      ? [{ title: MF.i18n.t('Horizontalement'), items: model.across }, { title: MF.i18n.t('Verticalement'), items: model.down }] : null);
    if (lists?.length) {
      const twoCols = width >= 900 && lists.length > 1;
      const colGap = 60;
      const colW = twoCols ? (width - colGap) / 2 : width;
      const column = (title, list) => {
        const items = [];
        let h = fs * 1.2 * lh;
        for (const e of list) {
          const text = e.num !== undefined ? `${e.num}. ${e.text || '…'}` : e.text || '';
          const lines = MF.text.wrap(text, fs, colW, fam, wN) || [''];
          items.push({ lines, y: h });
          h += lines.length * fs * lh + fs * 0.25;
        }
        return { title, items, h: h + fs * 0.6 };
      };
      // Deux colonnes : chaque liste va dans la colonne la moins remplie
      const cols = [[], []], heights = [0, 0];
      for (const b of lists.map(l => column(l.title, l.items))) {
        const k = twoCols && heights[1] < heights[0] ? 1 : 0;
        cols[k].push(b);
        heights[k] += b.h;
      }
      parts.push({
        h: Math.max(...heights) - fs * 0.6,
        draw(x, y) {
          const ops = [];
          cols.forEach((col, i) => {
            let cy = y;
            const cx = x + i * (colW + colGap);
            for (const b of col) {
              ops.push(...textLines([b.title], cx, cy, fs * 1.2, fam, wB, C.list, lh));
              b.items.forEach(it => ops.push(...textLines(it.lines, cx, cy + it.y, fs, fam, wN, C.list, lh)));
              cy += b.h;
            }
          });
          return ops;
        },
      });
    }

    if (model.game === 'meles' && model.words?.length) {
      const size = fs * 1.05, gap = size * 1.4;
      const rows = [];
      let cur = [], curW = 0;
      for (const { label, key } of model.words) {
        const l = label.toUpperCase();
        const lw = MF.text.measure(l, size, fam, wB);
        if (cur.length && curW + gap + lw > width) { rows.push({ items: cur, w: curW }); cur = []; curW = 0; }
        curW += (cur.length ? gap : 0) + lw;
        // Multicolore : chaque mot de la liste dans la couleur de sa capsule
        const wc = MC?.word(key);
        cur.push({ l, lw, key, fill: wc ? MF.design.readable(wc, MF.design.backgroundTone(d), 3) : C.list });
      }
      if (cur.length) rows.push({ items: cur, w: curW });
      parts.push({
        h: rows.length * size * 1.55,
        draw(x, y) {
          const ops = [];
          rows.forEach((row, i) => {
            let cx = x + (width - row.w) / 2;
            for (const it of row.items) {
              ops.push({ op: 'text', x: cx, y: y + size * 0.9 + i * size * 1.55, text: it.l, size, font: fam, weight: wB, fill: it.fill, ls: 2, cls: 'ws-word', data: { key: it.key } });
              cx += it.lw + gap;
            }
          });
          return ops;
        },
      });
    }

    // Mot mystère : une case par lettre (le joueur l'écrit en jeu)
    if (model.mystery?.word) {
      const n = model.mystery.word.length;
      const label = MF.i18n.t('Mot mystère');
      const lw = MF.text.measure(label, fs, fam, wB) + fs;
      const bw = Math.min(110, (width - lw) / n);
      const total = lw + n * bw;
      parts.push({
        h: bw,
        draw(x, y, opts) {
          const x0 = x + Math.max(0, (width - total) / 2);
          /** @type {any[]} */
          const ops = [{ op: 'text', x: x0, y: y + bw * 0.62, text: label, size: fs, font: fam, weight: wB, fill: C.list }];
          [...model.mystery.word].forEach((ch, i) => {
            const bx = x0 + lw + i * bw;
            ops.push({ op: 'rect', x: bx + 3, y, w: bw - 6, h: bw - 6, r: Math.min(12, d.cell.radius), fill: C.letter, stroke: C.line, sw: 2.5, ...(opts.forExport ? {} : { cls: 'mys-box', data: { i } }) });
            if (opts.letters) ops.push({ op: 'text', x: bx + bw / 2, y: y + bw * 0.66, text: ch, size: bw * 0.5, font: font(d.font.letter).css, weight: 700, fill: C.solution, anchor: 'middle' });
          });
          return ops;
        },
      });
    }

    if (model.game === 'codes' && model.codes) {
      const per = 13, bw = width / per, bh = bw * 1.3;
      const inv = Object.fromEntries(Object.entries(model.codes).map(([l, n]) => [n, l]));
      parts.push({
        h: bh * 2 + 12,
        draw(x, y, opts) {
          const ops = [];
          for (let n = 1; n <= 26; n++) {
            const i = n - 1, bx = x + (i % per) * bw, by = y + Math.floor(i / per) * (bh + 12);
            const l = inv[n];
            ops.push({ op: 'rect', x: bx + 3, y: by, w: bw - 6, h: bh, r: Math.min(12, d.cell.radius), fill: C.letter, stroke: C.line, sw: 2.5 });
            ops.push({ op: 'text', x: bx + bw / 2, y: by + bh - 12, text: String(n), size: Math.min(26, bw * 0.3), font: fam, weight: wB, fill: C.ink, anchor: 'middle', opacity: 0.75 });
            if (opts.letters || model.givens.has(l)) ops.push({ op: 'text', x: bx + bw / 2, y: by + bh * 0.52, text: l, size: bw * 0.46, font: font(d.font.letter).css, weight: 700, fill: model.givens.has(l) ? C.ink : C.solution, anchor: 'middle' });
          }
          return ops;
        },
      });
    }

    // Lettres à placer (wordoku)
    if (model.bank?.length) {
      const bw = Math.min(110, width / model.bank.length);
      parts.push({
        h: bw - 8,
        draw(x, y) {
          const x0 = x + (width - bw * model.bank.length) / 2;
          return model.bank.flatMap((ch, i) => [
            { op: 'rect', x: x0 + i * bw + 4, y, w: bw - 8, h: bw - 8, r: Math.min(14, d.cell.radius), fill: C.letter, stroke: C.line, sw: 2.5 },
            { op: 'text', x: x0 + i * bw + bw / 2, y: y + bw * 0.6, text: ch, size: bw * 0.48, font: font(d.font.letter).css, weight: 700, fill: C.ink, anchor: 'middle' },
          ]);
        },
      });
    }

    // Couleurs du coloriage magique : numéro et pastille
    if (model.legend?.length) {
      const n = model.legend.length, perRow = Math.min(n, width >= 900 ? 6 : 4);
      const bw = width / perRow, rows = Math.ceil(n / perRow), rad = Math.min(46, Math.max(fs * 0.7, bw * 0.12)), bh = rad * 2.8;
      parts.push({
        h: rows * bh,
        draw(x, y) {
          return model.legend.flatMap((e, i) => {
            const cx = x + (i % perRow) * bw + bw / 2, cy = y + Math.floor(i / perRow) * bh + bh / 2;
            return [
              { op: 'circle', cx: cx - rad * 0.7, cy, r: rad, fill: e.color, stroke: C.line, sw: 3 },
              { op: 'text', x: cx + rad * 0.6, y: cy + rad * 0.5, text: String(e.num), size: rad * 1.4, font: fam, weight: wB, fill: C.list, anchor: 'start' },
            ];
          });
        },
      });
    }

    // Remarque (auteur d'une citation, mot caché du wordoku)
    if (model.note) {
      const lines = MF.text.wrap(model.note, fs, width, fam, wN) || [model.note];
      parts.push({ h: lines.length * fs * lh, draw: (x, y) => textLines(lines, x + width / 2, y, fs, fam, wN, C.list, lh, 'middle') });
    }

    if (!parts.length) return null;
    const gap = fs * 1.2;
    return {
      h: parts.reduce((s, p) => s + p.h, 0) + gap * (parts.length - 1),
      draw(x, y, opts) {
        const ops = [];
        let cy = y;
        for (const p of parts) { ops.push(...p.draw(x, cy, opts)); cy += p.h + gap; }
        return ops;
      },
    };
  }

  /* ---------------- Titre ---------------- */
  function titleBlock(d, C, width) {
    const t = d.title;
    if (!t.show || !(t.text || t.subtitle)) return null;
    const fam = font(t.font).css, wt = weightFor(t.font, 700);
    const ts = t.size, ss = ts * 0.42;
    const lines = t.text ? MF.text.wrap(t.text, ts, width, fam, wt) || [t.text] : [];
    const subs = t.subtitle ? MF.text.wrap(t.subtitle, ss, width, fam, weightFor(t.font, 500)) || [t.subtitle] : [];
    const h = lines.length * ts * 1.1 + (subs.length ? (lines.length ? ss * 0.6 : 0) + subs.length * ss * 1.3 : 0);
    return {
      h,
      draw(x, y) {
        const anchor = t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle';
        const ax = t.align === 'left' ? x : t.align === 'right' ? x + width : x + width / 2;
        const ops = textLines(lines, ax, y - ts * 0.08, ts, fam, wt, C.title, 1.1, anchor);
        const sy = y + lines.length * ts * 1.1 + (lines.length ? ss * 0.6 : 0);
        ops.push(...textLines(subs, ax, sy, ss, fam, weightFor(t.font, 500), C.title, 1.3, anchor).map(o => ({ ...o, opacity: 0.85 })));
        return ops;
      },
    };
  }

  /* ---------------- Stickers ---------------- */
  function stickerOps(st, W, H, opts) {
    const w = st.w * W, h = w * st.ar;
    const children = [];
    if (!opts.forExport) children.push({ op: 'rect', x: -w / 2, y: -h / 2, w, h, fill: 'transparent' });
    if (st.kind === 'emoji') {
      children.push({ op: 'text', x: 0, y: h * 0.04, text: st.emoji, size: h * 0.86, emoji: true, anchor: 'middle', baseline: 'middle', fill: '#000000' });
    } else if (st.kind === 'shape') {
      const def = MF.stickers.SHAPES[st.shape];
      const col = c => (c === 'none' ? null : c === 'main' ? st.color : c === 'second' ? st.color2 : c);
      children.push({ op: 'group', tx: -w / 2, ty: -h / 2, sx: w / 100, sy: h / 100, children: def.paths.map(p => ({
        op: 'path', d: p.d, fill: col(p.fill), stroke: p.stroke ? col(p.stroke) : undefined, sw: p.sw, cap: p.cap, join: p.join, dash: p.dash, opacity: p.opacity,
      })) });
    } else if (st.kind === 'image') {
      const src = opts.assetUrl?.(st.imageId);
      const clip = st.mask !== 'none' ? st.mask : undefined;
      if (src) children.push({ op: 'image', x: -w / 2, y: -h / 2, w, h, src, fit: 'cover', clip });
      else children.push({ op: 'rect', x: -w / 2, y: -h / 2, w, h, r: 12, fill: '#e9e6f2', stroke: '#9b94b3', sw: 3, dash: '10 8' });
      if (st.border > 0) children.push({ op: 'path', d: MF.renderers.clipPath(clip || 'rect', -w / 2, -h / 2, w, h), fill: null, stroke: st.borderColor, sw: (st.border / 100) * w, join: 'round' });
    } else if (st.kind === 'text') {
      const lines = st.text.split('\n');
      const fs = (h * 100) / (lines.length * 118 + 20);
      const fam = font(st.font).css;
      if (st.bg !== 'none') children.push({ op: 'rect', x: -w / 2, y: -h / 2, w, h, r: fs * 0.3, fill: st.bg });
      const anchor = st.align === 'left' ? 'start' : st.align === 'right' ? 'end' : 'middle';
      const ax = st.align === 'left' ? -w / 2 + fs * 0.15 : st.align === 'right' ? w / 2 - fs * 0.15 : 0;
      lines.forEach((l, i) => children.push({ op: 'text', x: ax, y: -h / 2 + fs * (0.1 + 1.18 * i + 0.93), text: l, size: fs, font: fam, weight: weightFor(st.font, st.weight), fill: st.color, anchor }));
    }
    return { op: 'group', tx: st.x * W, ty: st.y * H, rot: st.rot, sx: st.flip ? -1 : 1, sy: 1, opacity: st.opacity, shadow: st.shadow, cls: 'sticker', data: { sticker: st.id }, children };
  }

  /* ---------------- Affiche complète ---------------- */
  /**
   * @param {any} model    modèle de dessin (MF.gridModel.from)
   * @param {any} puzzle
   * @param {{ letters?: boolean, forExport?: boolean, assetUrl?: (id: string) => string | null, stickers?: boolean, title?: boolean, photoMarks?: boolean }} [opts]
   *   letters : afficher la solution ; forExport : pas d'éléments d'interface (repères, zones cliquables) ;
   *   assetUrl : id d'image -> URL ; stickers / title : false pour ne pas les dessiner
   */
  function compose(model, puzzle, opts = {}) {
    const d = puzzle.design;
    const C = MF.design.resolve(d);
    const m = MF.design.metrics(d);
    const MC = MF.design.multiColors(d, C, model, { solution: !!opts.letters });
    const grid = gridBlock(model, puzzle, d, C, m, opts, MC);
    const width = grid.w;
    const title = opts.title === false ? null : titleBlock(d, C, width);
    const aside = asideBlock(model, puzzle, d, C, width, MC);
    const contentW = width;
    const contentH = (title ? title.h + GAP : 0) + grid.h + (aside ? GAP + aside.h : 0);

    // Taille de l'affiche : ajustée au contenu, ou format fixe avec la grille placée selon l'ancrage
    const pad = d.poster.padding;
    const R = MF.design.formatRatio(d.poster);
    let W, H, cx, cy;
    if (!R) {
      W = contentW + pad * 2; H = contentH + pad * 2; cx = pad; cy = pad;
    } else {
      const s = d.poster.scale;
      const needW = contentW / s, needH = contentH / s;
      W = needW + pad * 2; H = W / R;
      if (H - pad * 2 < needH) { H = needH + pad * 2; W = H * R; }
      const a = d.poster.anchor;
      const ax = a.includes('w') ? 0 : a.includes('e') ? 1 : 0.5;
      const ay = a.includes('n') ? 0 : a.includes('s') ? 1 : 0.5;
      cx = pad + (W - pad * 2 - contentW) * ax;
      cy = pad + (H - pad * 2 - contentH) * ay;
    }

    const ops = [];
    const bgSize = d.background.imageId ? MF.assets.size(d.background.imageId) : null;
    ops.push(...MF.backgrounds.ops(d.background, 0, 0, W, H, { assetUrl: opts.assetUrl, radius: d.poster.radius }).map(o => (o.op === 'image' ? { ...o, iw: bgSize?.w, ih: bgSize?.h } : o)));
    const stickers = opts.stickers === false ? [] : puzzle.stickers || [];
    stickers.filter(s => s.layer === 'below').forEach(s => ops.push(stickerOps(s, W, H, opts)));

    let y = cy;
    if (title) { ops.push(...title.draw(cx, y)); y += title.h + GAP; }
    const gy = y;
    const g = grid.draw(cx, gy);
    ops.push(...g.ops);
    y += grid.h;
    if (aside) ops.push(...aside.draw(cx, y + GAP, opts));

    // Décor au premier plan (top) : il reste au-dessus des textes nets de l'effet impression
    stickers.filter(s => s.layer !== 'below').forEach(s => ops.push({ ...stickerOps(s, W, H, opts), top: true }));
    // print : intensité de l'effet « impression » (0 = coupé), appliqué par les rendus (MF.printEffect)
    return { W, H, ops, print: MF.printEffect.strengthOf(d), grid: { x: cx, y: gy, w: grid.w, h: grid.h, ox: g.ox, oy: g.oy, U } };
  }

  return { compose, stickerOps };
})();
