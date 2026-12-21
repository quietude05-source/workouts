/*
 * The daily card. Two renderers share one data model (cardModel):
 *  - cardEl(): DOM card used inside the app (animated backgrounds, CSS shadows)
 *  - exportCanvas(): canvas renderer used for Share / Save as image (1080 wide, 4:5, 1:1 or 9:16)
 */
(function (DB) {
  const F = DB.format;
  const MAX_LINES = 6;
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

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function cardModel(entry, settings, pbs = {}) {
    const d = F.parseKey(entry.date);
    const bg = DB.backgrounds.byId(entry.backgroundId) || DB.backgrounds.all[0];
    const hero = DB.stats.heroStat(entry, settings);
    const pbList = pbs[entry.date] || [];
    const pbIds = new Set(pbList.map((p) => DB.store.resolveId(p.exerciseId)));
    const lines = entry.items.map((it) => {
      const ex = DB.store.exerciseById(it.exerciseId);
      return {
        name: ex ? ex.name : it.name,
        detail: F.itemSummary(it, settings),
        star: pbIds.has(DB.store.resolveId(it.exerciseId))
      };
    });
    const shown = lines.slice(0, MAX_LINES);
    const t = DB.stats.entryTotals(entry);
    const primary = DB.stats.primaryCategory(entry);
    const firstEx = entry.items[0] ? DB.store.exerciseById(entry.items[0].exerciseId) : null;
    const weekday = (d.getDay() - settings.weekStart + 7) % 7 + 1;
    const volume = Math.round(F.weightIn(t.volumeKg, 'kg', settings.weightUnit));
    return {
      bg, hero, lines: shown, more: Math.max(0, lines.length - MAX_LINES), count: lines.length,
      day: String(d.getDate()), weekdayName: F.WEEKDAYS[d.getDay()], monthName: F.MONTHS[d.getMonth()],
      year: d.getFullYear(), weekDayNum: weekday,
      glyph: entry.isRest ? 'moon' : DB.exercises.glyphFor(firstEx || { category: primary }),
      duration: entry.durationMin ? F.duration(entry.durationMin * 60) : '',
      mood: entry.mood || '', note: entry.note || '', hasPB: pbList.length > 0,
      label: entry.label || '', isRest: entry.isRest,
      totalLine: volume > 0 ? `TOTAL VOLUME ${volume.toLocaleString('en-US')} ${settings.weightUnit}` :
        t.distanceKm > 0 ? `TOTAL DISTANCE ${F.distance(t.distanceKm, settings.distanceUnit).toUpperCase()}` :
          t.durationSec > 0 ? `TOTAL TIME ${F.duration(t.durationSec).toUpperCase()}` : 'TOTAL  —',
      initials: settings.initials || '', photo: entry.photo
    };
  }

  // ---------------- DOM renderer ----------------
  function cardEl(entry, opts = {}) {
    const settings = opts.settings || DB.store.settings;
    const pbs = opts.pbs || DB.stats.personalBests(DB.store.data.entries, DB.store.resolveId);
    const m = cardModel(entry, settings, pbs);
    const layout = opts.layout || entry.layout || 'classic';
    const el = document.createElement('div');
    el.className = `card layout-${layout}${m.bg.animated ? ' is-motion' : ''}${m.bg.ink === DB.backgrounds.INK_LIGHT ? ' ink-light' : ' ink-dark'}${opts.compact ? ' compact' : ''}`;
    el.style.setProperty('--card-bg', DB.backgrounds.dataUri(m.bg));
    el.style.setProperty('--ink', m.bg.ink);
    el.style.setProperty('--ink-soft', m.bg.inkSoft);
    el.dataset.date = entry.date;
    el.dataset.bg = m.bg.id;

    const dateBlock = `<div class="c-date"><span class="c-day">${esc(m.day)}</span><span class="c-dm"><b>${esc(m.weekdayName.slice(0, 3))}</b>${esc(m.monthName.slice(0, 3))}</span></div>`;
    const glyph = `<div class="c-glyph">${DB.icon(m.glyph, 22)}<span>Day ${m.weekDayNum}</span></div>`;
    const heroHtml = `<div class="c-hero${m.hasPB ? ' foil' : ''}"><span class="c-hero-num">${esc(m.hero.value)}</span><span class="c-hero-unit">${esc(m.hero.unit)}</span><span class="c-hero-label">${esc(m.hero.label)}</span></div>`;
    const lineHtml = m.lines.map((l) => `<li><span class="l-name">${l.star ? DB.icon('star', 13) : ''}${esc(l.name)}</span><span class="l-detail">${esc(l.detail)}</span></li>`).join('') +
      (m.more ? `<li class="more">+${m.more} more</li>` : '');
    const list = m.lines.length ? `<ul class="c-lines">${lineHtml}</ul>` :
      `<p class="c-empty">${m.isRest ? 'A quiet day. Rest counts.' : esc(entry.rawText.slice(0, 120))}</p>`;
    const photo = m.photo && (layout === 'classic' || layout === 'poster') ? `<img class="c-photo" alt="" src="${m.photo}">` : '';
    const footBits = [m.duration, m.mood, m.hasPB ? '★ personal best' : ''].filter(Boolean).map(esc).join(' · ');
    const footer = `<div class="c-foot"><div class="c-meta">${footBits}</div>${m.note ? `<div class="c-note">${esc(m.note)}</div>` : ''}<div class="c-sign"><span class="mark">${DB.logo.svg(40)}</span><span>${esc(m.initials)}</span></div></div>`;

    if (layout === 'receipt') {
      el.innerHTML = `<div class="c-receipt"><div class="r-head">${esc(DB.config.APP_NAME.toUpperCase())}</div><div class="r-sub">${esc(m.weekdayName.toUpperCase())} ${esc(m.day)} ${esc(m.monthName.toUpperCase())} ${m.year}</div><div class="r-rule"></div>
        <ul class="r-lines">${m.lines.map((l) => `<li><span>${l.star ? '* ' : ''}${esc(l.name.toUpperCase())}</span><span>${esc(l.detail)}</span></li>`).join('') || `<li><span>${m.isRest ? 'REST' : 'SESSION'}</span><span></span></li>`}${m.more ? `<li><span>+${m.more} MORE</span><span></span></li>` : ''}</ul>
        <div class="r-rule"></div><div class="r-total">${esc(m.totalLine)}</div>
        <div class="r-foot">${esc([m.duration, m.mood].filter(Boolean).join(' · ').toUpperCase())}</div>${m.note ? `<div class="c-note">${esc(m.note)}</div>` : ''}
        <div class="r-thanks">THANK YOU FOR SHOWING UP ${esc(m.initials ? '· ' + m.initials : '')}</div></div>`;
    } else if (layout === 'poster') {
      el.innerHTML = `<div class="c-top">${dateBlock}${glyph}</div>${heroHtml}${photo}${list}${footer}`;
    } else if (layout === 'minimal') {
      el.innerHTML = `<div class="c-top">${dateBlock}${glyph}</div><div class="c-min-line">${esc(m.lines.length ? m.lines.map((l) => l.name).slice(0, 2).join(' · ') + (m.count > 2 ? ` +${m.count - 2}` : '') : (m.isRest ? 'Rest day' : 'Showed up'))}<small>${esc([m.hero.value + ' ' + m.hero.unit, m.duration].filter((x) => x && x.trim()).join(' · '))}</small></div><div class="c-sign"><span class="mark">${DB.logo.svg(40)}</span><span>${esc(m.initials)}</span></div>`;
    } else {
      el.innerHTML = `<div class="c-top">${dateBlock}${glyph}</div>${heroHtml}${photo}${list}${footer}`;
    }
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
  function fit(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
    return `${t}…`;
  }
  function wrapText(ctx, text, maxW, maxLines) {
    const words = text.split(/\s+/); const lines = []; let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  }

  /** Renders the card as a canvas. format: '4:5' | '1:1' | '9:16'. Resolves to an HTMLCanvasElement. */
  async function exportCanvas(entry, format = '4:5', opts = {}) {
    const settings = opts.settings || DB.store.settings;
    const pbs = opts.pbs || DB.stats.personalBests(DB.store.data.entries, DB.store.resolveId);
    const layout = opts.layout || entry.layout || 'classic';
    const m = cardModel(entry, settings, pbs);
    const w = 1080;
    const h = format === '9:16' ? 1920 : format === '1:1' ? 1080 : 1350;
    const u = w / 400; // 400-unit design width, same as the SVG backgrounds
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const ink = m.bg.ink; const soft = m.bg.inkSoft;

    // background (cover), animated backgrounds export as a still
    const bgSvg = DB.backgrounds.svg(m.bg);
    const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(bgSvg);
    const bw = +vb[1]; const bh = +vb[2];
    const img = await loadImage(svgToUrl(bgSvg, bw * 3, bh * 3));
    const scale = Math.max(w / (bw * 3), h / (bh * 3));
    ctx.drawImage(img, (w - bw * 3 * scale) / 2, (h - bh * 3 * scale) / 2, bw * 3 * scale, bh * 3 * scale);

    // content area: 4:5 block centred vertically for taller formats
    const ch = Math.min(h, w * 1.25);
    const oy = (h - ch) / 2;
    const pad = 28 * u; const x0 = pad; const x1 = w - pad;
    const T = (size, family, weight = 400) => { ctx.font = `${weight} ${size * u}px ${family}`; };
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;

    const sign = () => {
      // logo mark + initials, bottom right
      const markW = 26 * u; const markH = markW * (86 / 168);
      const by = oy + ch - pad + 4 * u;
      let right = x1;
      if (m.initials) {
        T(11, FONT.ui, 800); ctx.fillStyle = ink; ctx.globalAlpha = 0.8; ctx.textAlign = 'right';
        ctx.fillText(m.initials, right, by); right -= ctx.measureText(m.initials).width + 8 * u;
        ctx.textAlign = 'left';
      }
      ctx.globalAlpha = 0.8;
      ctx.save(); ctx.translate(right - markW, by - markH + 2 * u); ctx.scale(markW / 168, markW / 168);
      ctx.translate(-DB.logo.box[0], -DB.logo.box[1]); ctx.fillStyle = ink; ctx.fill(new Path2D(DB.logo.path));
      ctx.restore(); ctx.globalAlpha = 1;
    };
    const header = () => {
      T(88, FONT.display, 600); ctx.fillStyle = ink; ctx.fillText(m.day, x0, oy + pad + 70 * u);
      const dw = ctx.measureText(m.day).width;
      T(13, FONT.ui, 700); ctx.fillStyle = soft;
      ctx.fillText(m.weekdayName.slice(0, 3).toUpperCase(), x0 + dw + 10 * u, oy + pad + 38 * u);
      T(13, FONT.ui, 500); ctx.fillText(m.monthName.slice(0, 3).toUpperCase(), x0 + dw + 10 * u, oy + pad + 56 * u);
      T(12, FONT.ui, 600); ctx.textAlign = 'right'; ctx.fillStyle = soft;
      ctx.fillText(`Day ${m.weekDayNum}`, x1, oy + pad + 20 * u); ctx.textAlign = 'left';
      drawGlyph(ctx, m.glyph, x1 - 24 * u, oy + pad + 36 * u, 22 * u, ink);
    };
    const hero = (y, size) => {
      let fill = ink;
      if (m.hasPB) {
        const g = ctx.createLinearGradient(x0, y - size * u, x0 + 220 * u, y);
        g.addColorStop(0, '#C79A3B'); g.addColorStop(0.45, '#F7E3A1'); g.addColorStop(0.7, '#E2B85A'); g.addColorStop(1, '#C79A3B');
        fill = g;
      }
      T(size, FONT.display, 600); ctx.fillStyle = fill; ctx.fillText(m.hero.value, x0, y);
      const nw = ctx.measureText(m.hero.value).width;
      T(Math.max(14, size * 0.24), FONT.ui, 700); ctx.fillStyle = soft; ctx.fillText(m.hero.unit, x0 + nw + 8 * u, y);
      T(12, FONT.ui, 600); ctx.fillText(m.hero.label.toUpperCase(), x0, y + 20 * u);
    };
    const list = (y, size = 15) => {
      ctx.fillStyle = ink;
      if (!m.lines.length) {
        T(15, FONT.ui, 500); ctx.fillStyle = soft;
        const msg = m.isRest ? 'A quiet day. Rest counts.' : entry.rawText.slice(0, 120);
        wrapText(ctx, msg, x1 - x0, 3).forEach((ln, i) => ctx.fillText(ln, x0, y + i * 22 * u));
        return y + 60 * u;
      }
      for (const l of m.lines) {
        T(size, FONT.ui, 700); ctx.fillStyle = ink;
        const star = l.star ? '★ ' : '';
        ctx.textAlign = 'right'; T(size - 1, FONT.ui, 500); ctx.fillStyle = soft;
        const dw = ctx.measureText(l.detail).width;
        ctx.fillText(l.detail, x1, y);
        ctx.textAlign = 'left'; T(size, FONT.ui, 700); ctx.fillStyle = ink;
        ctx.fillText(fit(ctx, star + l.name, x1 - x0 - dw - 14 * u), x0, y);
        y += (size + 12) * u;
      }
      if (m.more) { T(size - 1, FONT.ui, 600); ctx.fillStyle = soft; ctx.fillText(`+${m.more} more`, x0, y); y += (size + 12) * u; }
      return y;
    };
    const footer = () => {
      const fy = oy + ch - pad - 16 * u;
      const bits = [m.duration, m.mood, m.hasPB ? '★ personal best' : ''].filter(Boolean).join(' · ');
      T(12, FONT.ui, 600); ctx.fillStyle = soft; ctx.fillText(bits, x0, fy);
      if (m.note) { T(19, FONT.hand, 500); ctx.fillStyle = ink; wrapText(ctx, m.note, x1 - x0 - 40 * u, 2).forEach((ln, i) => ctx.fillText(ln, x0, fy - 26 * u + i * 20 * u - (i ? 0 : 0))); }
    };
    const drawPhoto = async (y, ph) => {
      if (!m.photo) return y;
      const pimg = await loadImage(m.photo);
      const pw = x1 - x0; const phh = ph * u;
      ctx.save(); roundRect(ctx, x0, y, pw, phh, 16 * u); ctx.clip();
      const s = Math.max(pw / pimg.width, phh / pimg.height);
      ctx.drawImage(pimg, x0 + (pw - pimg.width * s) / 2, y + (phh - pimg.height * s) / 2, pimg.width * s, pimg.height * s);
      ctx.restore();
      return y + phh + 14 * u;
    };

    if (layout === 'receipt') {
      const rw = 320 * u; const rx = (w - rw) / 2; const ry = oy + 36 * u; const rh = ch - 72 * u;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 30 * u; ctx.shadowOffsetY = 10 * u;
      ctx.fillStyle = '#FFFDF9'; roundRect(ctx, rx, ry, rw, rh, 6 * u); ctx.fill(); ctx.restore();
      const rink = '#2B2A28'; ctx.fillStyle = rink; ctx.textAlign = 'center';
      T(17, FONT.mono, 700); ctx.fillText(DB.config.APP_NAME.toUpperCase(), w / 2, ry + 40 * u);
      T(11, FONT.mono, 400); ctx.fillText(`${m.weekdayName.toUpperCase()} ${m.day} ${m.monthName.toUpperCase()} ${m.year}`, w / 2, ry + 60 * u);
      ctx.textAlign = 'left';
      const rule = (y) => { ctx.fillStyle = rink; ctx.globalAlpha = 0.5; T(11, FONT.mono); ctx.fillText('-'.repeat(38), rx + 14 * u, y); ctx.globalAlpha = 1; };
      rule(ry + 80 * u);
      let y = ry + 104 * u;
      T(12, FONT.mono, 400);
      const rows = m.lines.length ? m.lines : [{ name: m.isRest ? 'Rest' : 'Session', detail: '' }];
      for (const l of rows) {
        ctx.fillStyle = rink; ctx.textAlign = 'left';
        ctx.fillText(fit(ctx, (l.star ? '* ' : '') + l.name.toUpperCase(), rw - 28 * u), rx + 14 * u, y);
        y += 16 * u;
        if (l.detail) { ctx.globalAlpha = 0.7; ctx.fillText(`   ${l.detail}`, rx + 14 * u, y); ctx.globalAlpha = 1; y += 18 * u; }
        y += 4 * u;
      }
      rule(y); y += 22 * u; T(12, FONT.mono, 700); ctx.fillStyle = rink; ctx.fillText(m.totalLine, rx + 14 * u, y);
      y += 22 * u; T(11, FONT.mono, 400); ctx.fillText([m.duration, m.mood].filter(Boolean).join(' · ').toUpperCase(), rx + 14 * u, y);
      if (m.note) { y += 26 * u; T(18, FONT.hand, 500); ctx.fillText(fit(ctx, m.note, rw - 28 * u), rx + 14 * u, y); }
      ctx.textAlign = 'center'; T(10, FONT.mono, 400); ctx.fillText(`THANK YOU FOR SHOWING UP ${m.initials}`, w / 2, ry + rh - 18 * u);
      ctx.textAlign = 'left';
    } else if (layout === 'minimal') {
      header();
      T(30, FONT.display, 500); ctx.fillStyle = ink;
      const txt = m.lines.length ? m.lines.map((l) => l.name).slice(0, 2).join(' · ') : (m.isRest ? 'Rest day' : 'Showed up');
      ctx.fillText(fit(ctx, txt, x1 - x0), x0, oy + ch / 2 + 20 * u);
      T(14, FONT.ui, 600); ctx.fillStyle = soft;
      ctx.fillText([`${m.hero.value} ${m.hero.unit}`.trim(), m.duration].filter(Boolean).join(' · '), x0, oy + ch / 2 + 48 * u);
      sign();
    } else if (layout === 'poster') {
      header();
      hero(oy + pad + 250 * u, 176);
      let y = oy + pad + 300 * u;
      y = await drawPhoto(y, 70);
      list(Math.max(y + 10 * u, oy + ch - 190 * u), 14);
      footer(); sign();
    } else {
      header();
      hero(oy + pad + 168 * u, 96);
      let y = oy + pad + 214 * u;
      y = await drawPhoto(y, 80);
      list(y + 8 * u);
      footer(); sign();
    }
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
