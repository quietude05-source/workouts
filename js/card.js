/*
 * The daily card. It shows exactly what was typed, one bullet per line or comma.
 * Two renderers share one data model (cardModel):
 *  - cardEl(): DOM card used inside the app (animated backgrounds, CSS shadows)
 *  - exportCanvas(): canvas renderer used for Share / Save as image (1080 wide, 4:5, 1:1 or 9:16)
 * A long entry gets smaller type and then a taller card / image, so words are never cut off.
 */
(function (DB) {
  const F = DB.format;
  const FONT = {
    display: '"Fraunces", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
    ui: '"Manrope", "Nunito Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    hand: '"Caveat", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
    mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
  };
  const LAYOUTS = [
    { id: 'classic', name: 'Classic' }, { id: 'poster', name: 'Poster' },
    { id: 'receipt', name: 'Receipt' }, { id: 'minimal', name: 'Minimal' }
  ];
  // Type sizes and space for the words, in units of a 400-wide card.
  const TYPE = {
    classic: { max: 17, min: 10.5, height: 280, width: 344, weight: 700, font: 'ui', em: 0.56 },
    poster: { max: 24, min: 11, height: 250, width: 344, weight: 500, font: 'display', em: 0.52 },
    receipt: { max: 13.5, min: 10, height: 250, width: 284, weight: 400, font: 'mono', em: 0.61 },
    minimal: { max: 24, min: 11, height: 290, width: 344, weight: 500, font: 'display', em: 0.52 }
  };
  const LINE = 1.35; const GAP = 0.42; const INDENT = 1.05;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function cardModel(entry, settings) {
    const d = F.parseKey(entry.date);
    const bg = DB.backgrounds.byId(entry.backgroundId) || DB.backgrounds.all[0];
    const firstEx = entry.items[0] ? DB.store.exerciseById(entry.items[0].exerciseId) : null;
    return {
      bg,
      bullets: F.bullets(entry.rawText),
      day: String(d.getDate()), weekdayName: F.WEEKDAYS[d.getDay()], monthName: F.MONTHS[d.getMonth()],
      year: d.getFullYear(), weekDayNum: (d.getDay() - settings.weekStart + 7) % 7 + 1,
      glyph: entry.isRest ? 'moon' : firstEx ? DB.exercises.glyphFor(firstEx) : 'pulse',
      mood: entry.mood || '', note: entry.note || '',
      initials: settings.initials || '', photo: entry.photo
    };
  }

  /** Estimated font size (design units) at which the bullets fit the card. */
  function fitSize(bullets, layout, hasPhoto) {
    const t = TYPE[layout] || TYPE.classic;
    const height = t.height - (hasPhoto ? 90 : 0);
    for (let size = t.max; size > t.min; size -= 0.5) {
      const perLine = Math.floor((t.width - size * INDENT) / (size * t.em));
      const lines = bullets.reduce((n, b) => n + Math.max(1, Math.ceil(b.length / perLine)), 0);
      if (size * (lines * LINE + (bullets.length - 1) * GAP) <= height) return size;
    }
    return t.min;
  }

  // ---------------- DOM renderer ----------------
  function cardEl(entry, opts = {}) {
    const settings = opts.settings || DB.store.settings;
    const m = cardModel(entry, settings);
    const layout = opts.layout || entry.layout || 'classic';
    const el = document.createElement('div');
    el.className = `card layout-${layout}${m.bg.animated ? ' is-motion' : ''}${m.bg.ink === DB.backgrounds.INK_LIGHT ? ' ink-light' : ' ink-dark'}${opts.compact ? ' compact' : ''}`;
    el.style.setProperty('--card-bg', DB.backgrounds.dataUri(m.bg));
    if (m.bg.photo) {
      el.classList.add('is-photo');
      el.style.setProperty('--card-pos', `center, 50% ${Math.round(m.bg.focus * 100)}%`);
    }
    el.style.setProperty('--ink', m.bg.ink);
    el.style.setProperty('--ink-soft', m.bg.inkSoft);
    const hasPhoto = !!m.photo && (layout === 'classic' || layout === 'poster');
    el.style.setProperty('--fs', `${fitSize(m.bullets, layout, hasPhoto) / 4}cqw`);
    el.dataset.date = entry.date;
    el.dataset.bg = m.bg.id;

    const dateBlock = `<div class="c-date"><span class="c-day">${esc(m.day)}</span><span class="c-dm"><b>${esc(m.weekdayName.slice(0, 3))}</b>${esc(m.monthName.slice(0, 3))}</span></div>`;
    const glyph = `<div class="c-glyph">${DB.icon(m.glyph, 22)}<span>Day ${m.weekDayNum}</span></div>`;
    const list = `<ul class="c-bullets">${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`;
    const photo = hasPhoto ? `<img class="c-photo" alt="" src="${m.photo}">` : '';
    const sign = `<div class="c-sign"><span class="mark">${DB.logo.svg(40)}</span><span>${esc(m.initials)}</span></div>`;
    const note = m.note ? `<div class="c-note">${esc(m.note)}</div>` : '';
    // a longer signature gets a line of its own under the note, so the two never overlap
    const footer = `<div class="c-foot${note && m.initials.length > 3 ? ' wide-sign' : ''}"><div class="c-meta">${esc(m.mood)}</div>${note}${sign}</div>`;

    if (layout === 'receipt') {
      el.innerHTML = `<div class="c-receipt"><div class="r-head">${esc(DB.config.APP_NAME.toUpperCase())}</div><div class="r-sub">${esc(m.weekdayName.toUpperCase())} ${esc(m.day)} ${esc(m.monthName.toUpperCase())} ${m.year}</div><div class="r-rule"></div>
        ${list}<div class="r-rule"></div><div class="r-foot">${esc(m.mood.toUpperCase())}</div>${note}
        <div class="r-thanks">THANK YOU FOR SHOWING UP ${esc(m.initials ? '· ' + m.initials : '')}</div></div>`;
    } else if (layout === 'minimal') {
      el.innerHTML = `<div class="c-top">${dateBlock}${glyph}</div>${list}${sign}`;
    } else {
      el.innerHTML = `<div class="c-top">${dateBlock}${glyph}</div>${list}${photo}${footer}`;
    }
    // the content sits in its own box so that a long entry can make the card taller than 4:5
    el.innerHTML = `<div class="c-inner">${el.innerHTML}</div>`;
    return el;
  }

  // ---------------- canvas export ----------------
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }
  function svgToUrl(svg, w, h) {
    const sized = svg.replace('<svg ', `<svg width="${w}" height="${h}" `);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  /** Wraps to maxW, breaking words that are longer than a whole line. Nothing is dropped. */
  function wrapText(ctx, text, maxW) {
    const lines = []; let cur = '';
    for (let word of text.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width <= maxW) { cur = next; continue; }
      if (cur) lines.push(cur);
      while (word.length > 1 && ctx.measureText(word).width > maxW) {
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > maxW) n--;
        lines.push(word.slice(0, n)); word = word.slice(n);
      }
      cur = word;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  /** Largest size at which the bullets fit `height`; at the minimum size they may be taller than it. */
  function layoutBullets(ctx, bullets, t, height, u) {
    for (let size = t.max; ; size -= 0.5) {
      ctx.font = `${t.weight} ${size * u}px ${FONT[t.font]}`;
      const wrapped = bullets.map((b) => wrapText(ctx, b, (t.width - size * INDENT) * u));
      const total = size * (wrapped.reduce((n, l) => n + l.length, 0) * LINE + Math.max(0, bullets.length - 1) * GAP);
      if (total <= height || size <= t.min) return { size, wrapped, total };
    }
  }
  function drawBullets(ctx, block, t, x, y, u, color, dash) {
    const { size, wrapped } = block;
    ctx.font = `${t.weight} ${size * u}px ${FONT[t.font]}`;
    ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const lines of wrapped) {
      ctx.globalAlpha = 0.6;
      if (dash) ctx.fillRect(x, y + size * LINE * 0.5 * u, size * 0.55 * u, size * 0.08 * u);
      else { ctx.beginPath(); ctx.arc(x + size * 0.28 * u, y + size * LINE * 0.5 * u, size * 0.18 * u, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (const line of lines) {
        ctx.fillText(line, x + size * INDENT * u, y + size * LINE * 0.5 * u);
        y += size * LINE * u;
      }
      y += size * GAP * u;
    }
    ctx.textBaseline = 'alphabetic';
  }

  /** Renders the card as a canvas. format: '4:5' | '1:1' | '9:16'. Resolves to an HTMLCanvasElement. */
  async function exportCanvas(entry, format = '4:5', opts = {}) {
    const settings = opts.settings || DB.store.settings;
    const layout = opts.layout || entry.layout || 'classic';
    const m = cardModel(entry, settings);
    const t = TYPE[layout] || TYPE.classic;
    const w = 1080;
    const u = w / 400; // 400-unit design width, same as the SVG backgrounds
    const baseH = format === '9:16' ? 1920 : format === '1:1' ? 1080 : 1350;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = baseH;
    const ctx = canvas.getContext('2d');
    const ink = m.bg.ink; const soft = m.bg.inkSoft;

    // measure first, so the image can grow when the words need more room (all values in design units)
    const contentBase = Math.min(baseH / u, 500);
    const pad = 28;
    ctx.font = `500 ${19 * u}px ${FONT.hand}`;
    const noteLines = m.note ? wrapText(ctx, m.note, (layout === 'receipt' ? 290 : 300) * u) : [];
    const hasPhoto = !!m.photo && (layout === 'classic' || layout === 'poster');
    const photoH = hasPhoto ? 80 : 0;
    const top = { classic: 116, poster: 184, receipt: 122, minimal: 116 }[layout] || 116;
    const bottom = { classic: 70, poster: 70, receipt: 118, minimal: 56 }[layout] || 70;
    const extra = (hasPhoto ? photoH + 14 : 0) + (layout === 'minimal' ? 0 : noteLines.length * 20);
    const block = layoutBullets(ctx, m.bullets, t, contentBase - top - bottom - extra, u);
    const content = Math.max(contentBase, top + block.total + bottom + extra);
    const h = Math.max(baseH, Math.ceil(content * u));
    canvas.height = h; // also resets the drawing state
    const ch = content * u;
    const oy = (h - ch) / 2;

    // background (cover), animated backgrounds export as a still
    if (m.bg.photo) {
      const img = await loadImage(m.bg.photo);
      const scale = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * scale) / 2, (h - img.height * scale) * m.bg.focus, img.width * scale, img.height * scale);
      const wash = ctx.createLinearGradient(0, 0, 0, h);
      m.bg.scrim.forEach((colour, i) => wash.addColorStop(i / 2, colour));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);
    } else {
      const bgSvg = DB.backgrounds.svg(m.bg);
      const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(bgSvg);
      const bw = +vb[1]; const bh = +vb[2];
      const img = await loadImage(svgToUrl(bgSvg, bw * 3, bh * 3));
      const scale = Math.max(w / (bw * 3), h / (bh * 3));
      ctx.drawImage(img, (w - bw * 3 * scale) / 2, (h - bh * 3 * scale) / 2, bw * 3 * scale, bh * 3 * scale);
    }

    const x0 = pad * u; const x1 = w - pad * u;
    const at = (y) => oy + y * u; // design units from the top of the content area
    const T = (size, family, weight = 400) => { ctx.font = `${weight} ${size * u}px ${family}`; };
    const text = (str, x, y, color, align = 'left') => { ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y); ctx.textAlign = 'left'; };

    const sign = () => {
      // logo mark + initials, bottom right
      const [bx, by0, bw, bh] = DB.logo.box;
      const markW = 26 * u; const markH = markW * (bh / bw);
      const by = at(content - pad + 4);
      let right = x1;
      if (m.initials) {
        T(11, FONT.ui, 800); ctx.globalAlpha = 0.8;
        text(m.initials, right, by, ink, 'right'); right -= ctx.measureText(m.initials).width + 8 * u;
      }
      // drawn solid on its own layer, because the outline overlaps the fill and would show through at 80%
      const layer = document.createElement('canvas');
      layer.width = Math.ceil(markW); layer.height = Math.ceil(markH);
      const lx = layer.getContext('2d');
      lx.scale(markW / bw, markW / bw); lx.translate(-bx, -by0);
      lx.fillStyle = ink; lx.strokeStyle = ink; lx.lineWidth = DB.logo.bold; lx.lineJoin = 'round';
      const mark = new Path2D(DB.logo.path);
      lx.fill(mark); lx.stroke(mark);
      ctx.globalAlpha = 0.8; ctx.drawImage(layer, right - markW, by - markH + 2 * u); ctx.globalAlpha = 1;
    };
    const header = (daySize) => {
      T(daySize, FONT.display, 600); text(m.day, x0, at(pad + daySize * 0.8), ink);
      const dx = x0 + ctx.measureText(m.day).width + 10 * u;
      T(13, FONT.ui, 800); text(m.weekdayName.slice(0, 3).toUpperCase(), dx, at(pad + daySize * 0.8 - 20), soft);
      T(13, FONT.ui, 500); text(m.monthName.slice(0, 3).toUpperCase(), dx, at(pad + daySize * 0.8 - 2), soft);
      T(12, FONT.ui, 600); text(`Day ${m.weekDayNum}`, x1, at(pad + 14), soft, 'right');
      drawGlyph(ctx, m.glyph, x1 - 12 * u, at(pad + 34), 22 * u, ink);
    };
    const noteAt = (x, y) => { T(19, FONT.hand, 500); noteLines.forEach((ln, i) => text(ln, x, y + i * 20 * u, layout === 'receipt' ? '#2B2A28' : ink)); };

    if (layout === 'receipt') {
      const rw = 328 * u; const rx = (w - rw) / 2; const rink = '#2B2A28';
      const paperH = block.total + noteLines.length * 20 + 170;
      const ry = at((content - paperH) / 2);
      const py = (y) => ry + y * u;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 30 * u; ctx.shadowOffsetY = 10 * u;
      ctx.fillStyle = '#FFFDF9'; roundRect(ctx, rx, ry, rw, paperH * u, 6 * u); ctx.fill(); ctx.restore();
      T(17, FONT.mono, 700); text(DB.config.APP_NAME.toUpperCase(), w / 2, py(38), rink, 'center');
      T(11, FONT.mono); text(`${m.weekdayName.toUpperCase()} ${m.day} ${m.monthName.toUpperCase()} ${m.year}`, w / 2, py(58), rink, 'center');
      const rule = (y) => { ctx.globalAlpha = 0.5; T(11, FONT.mono); text('-'.repeat(44), w / 2, py(y), rink, 'center'); ctx.globalAlpha = 1; };
      rule(78);
      drawBullets(ctx, block, t, rx + 22 * u, py(90), u, rink);
      let y = 90 + block.total + 20;
      rule(y);
      if (m.mood) { T(11, FONT.mono); text(m.mood.toUpperCase(), rx + 22 * u, py(y + 20), rink); }
      noteAt(rx + 22 * u, py(y + 42));
      T(10, FONT.mono); text(`THANK YOU FOR SHOWING UP ${m.initials}`.trim(), w / 2, py(paperH - 14), rink, 'center');
      return canvas;
    }

    if (layout === 'poster') header(160); else header(88);
    if (layout === 'minimal') {
      const free = content - top - bottom;
      drawBullets(ctx, block, t, x0, at(top + Math.max(0, (free - block.total) / 2)), u, ink, true);
      sign();
      return canvas;
    }
    drawBullets(ctx, block, t, x0, at(top), u, ink);
    if (hasPhoto) {
      const pimg = await loadImage(m.photo);
      const py = at(top + block.total + 14); const pw = x1 - x0; const ph = photoH * u;
      ctx.save(); roundRect(ctx, x0, py, pw, ph, 16 * u); ctx.clip();
      const s = Math.max(pw / pimg.width, ph / pimg.height);
      ctx.drawImage(pimg, x0 + (pw - pimg.width * s) / 2, py + (ph - pimg.height * s) / 2, pimg.width * s, pimg.height * s);
      ctx.restore();
    }
    const fy = content - pad - 16;
    T(12, FONT.ui, 600); text(m.mood, x0, at(fy + 16), soft);
    noteAt(x0, at(fy - 8 - (noteLines.length - 1) * 20));
    sign();
    return canvas;
  }

  /** Draws one of the line icons from DB.iconPaths into the canvas (via Path2D). */
  function drawGlyph(ctx, name, cx, cy, size, color) {
    const tmp = DB.iconPaths[name] || DB.iconPaths.pulse;
    const paths = [...tmp.matchAll(/<(path|circle|rect|ellipse|line)\b([^>]*)\/>/g)];
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = 1.75; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const attr = (s, k) => { const mm = new RegExp(`${k}="([^"]*)"`).exec(s); return mm ? mm[1] : null; };
    for (const [, tag, a] of paths) {
      if (tag === 'path') ctx.stroke(new Path2D(attr(a, 'd')));
      else if (tag === 'circle') { ctx.beginPath(); ctx.arc(+attr(a, 'cx'), +attr(a, 'cy'), +attr(a, 'r'), 0, 7); ctx.stroke(); }
      else if (tag === 'rect') {
        ctx.beginPath(); roundRect(ctx, +attr(a, 'x'), +attr(a, 'y'), +attr(a, 'width'), +attr(a, 'height'), +(attr(a, 'rx') || 0)); ctx.stroke();
      } else if (tag === 'ellipse') { ctx.beginPath(); ctx.ellipse(+attr(a, 'cx'), +attr(a, 'cy'), +attr(a, 'rx'), +attr(a, 'ry'), 0, 0, 7); ctx.stroke(); }
    }
    ctx.restore();
  }

  function canvasToBlob(canvas, type = 'image/png') {
    return new Promise((resolve) => canvas.toBlob(resolve, type));
  }

  DB.card = { cardEl, cardModel, exportCanvas, canvasToBlob, LAYOUTS, FONT, esc };
})(globalThis.DB = globalThis.DB || {});
