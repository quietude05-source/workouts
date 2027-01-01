/*
 * 48 card backgrounds in 8 collections, all generated as code (SVG gradients, noise, patterns).
 * No image files, so the whole library is a few KB and stays sharp at any size.
 * Locked backgrounds (★) are earned through consistency milestones (see stats.milestones).
 */
(function (DB) {
  const W = 400; const H = 500;
  const INK_DARK = '#2B2A28';
  const INK_LIGHT = '#FFFDF9';

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedOf(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const la = luminance(a); const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function mixHex(list) {
    const rgbs = list.map(hexToRgb);
    const avg = [0, 1, 2].map((i) => Math.round(rgbs.reduce((s, c) => s + c[i], 0) / rgbs.length));
    return `#${avg.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  /** Picks light or dark ink by contrast against the background's average colour. */
  function inkFor(spec) {
    const base = mixHex(spec.colors.slice(0, spec.inkColors || 2));
    return contrast(base, INK_DARK) >= contrast(base, INK_LIGHT) ? INK_DARK : INK_LIGHT;
  }

  const GRAIN = (op) => `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0"/></filter><rect width="100%" height="100%" filter="url(#grain)" opacity="${op}"/>`;

  function svgDoc(inner, o = {}) {
    const w = o.w || W; const h = o.h || H;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;
  }
  const lg = (id, c, angle = 160) => {
    const a = (angle * Math.PI) / 180;
    const x2 = (50 + 50 * Math.sin(a)).toFixed(1); const y2 = (50 - 50 * Math.cos(a)).toFixed(1);
    const stops = c.map((col, i) => `<stop offset="${((i / (c.length - 1)) * 100).toFixed(0)}%" stop-color="${col}"/>`).join('');
    return `<linearGradient id="${id}" x1="${(100 - x2).toFixed(1)}%" y1="${(100 - y2).toFixed(1)}%" x2="${x2}%" y2="${y2}%">${stops}</linearGradient>`;
  };

  // ---------- generators ----------
  const gen = {
    dawn(s) {
      const [a, b, c] = s.colors;
      return svgDoc(`<defs>${lg('g', [a, b, c], 165)}<radialGradient id="r" cx="78%" cy="14%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#r)"/>
        <circle cx="318" cy="92" r="46" fill="#fff" opacity=".28"/>${GRAIN(0.07)}`);
    },
    water(s) {
      const [a, b, c] = s.colors;
      let waves = '';
      for (let i = 0; i < 4; i++) {
        const y = 250 + i * 62; const amp = 16 + i * 4;
        waves += `<path d="M0 ${y} C 90 ${y - amp}, 160 ${y + amp}, 250 ${y} S 360 ${y - amp}, 400 ${y - 6} V ${H} H0Z" fill="${c}" opacity="${0.14 + i * 0.07}"/>`;
      }
      return svgDoc(`<defs>${lg('g', [a, b], 180)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>
        <ellipse cx="300" cy="90" rx="120" ry="70" fill="#fff" opacity=".12"/>${waves}${GRAIN(0.05)}`);
    },
    paper(s) {
      const [a, b, c] = s.colors;
      const r = rng(seedOf(s.id));
      let art = '';
      switch (s.variant) {
        case 'notebook': {
          for (let y = 70; y < H; y += 28) art += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="${b}" stroke-opacity=".35"/>`;
          art += `<line x1="46" x2="46" y1="0" y2="${H}" stroke="${c}" stroke-opacity=".45"/>`;
          return svgDoc(`<rect width="${W}" height="${H}" fill="${a}"/>${art}${GRAIN(0.08)}`);
        }
        case 'kraft':
          return svgDoc(`<defs>${lg('g', [a, b], 150)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>${GRAIN(0.22)}`);
        case 'watercolor':
          for (let i = 0; i < 5; i++) {
            art += `<circle cx="${r() * W}" cy="${r() * H}" r="${90 + r() * 90}" fill="${[b, c, a][i % 3]}" opacity=".5"/>`;
          }
          return svgDoc(`<defs><filter id="bl"><feGaussianBlur stdDeviation="34"/></filter></defs><rect width="${W}" height="${H}" fill="#FBF7F0"/><g filter="url(#bl)">${art}</g>${GRAIN(0.07)}`);
        case 'linen':
          return svgDoc(`<defs><pattern id="p" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0H6M0 0V6" stroke="${b}" stroke-width=".8" opacity=".5"/></pattern></defs><rect width="${W}" height="${H}" fill="${a}"/><rect width="${W}" height="${H}" fill="url(#p)"/>${GRAIN(0.1)}`);
        case 'blueprint': {
          for (let x = 0; x <= W; x += 20) art += `<line x1="${x}" x2="${x}" y1="0" y2="${H}" stroke="#fff" stroke-opacity="${x % 100 === 0 ? 0.28 : 0.1}"/>`;
          for (let y = 0; y <= H; y += 20) art += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#fff" stroke-opacity="${y % 100 === 0 ? 0.28 : 0.1}"/>`;
          return svgDoc(`<defs>${lg('g', [a, b], 160)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>${art}${GRAIN(0.07)}`);
        }
        default: // gold leaf
          for (let i = 0; i < 70; i++) {
            art += `<polygon points="${[0, 1, 2].map(() => `${(r() * W).toFixed(0)},${(r() * H).toFixed(0)}`).join(' ')}" fill="${r() > 0.5 ? c : '#fff'}" opacity="${(0.04 + r() * 0.12).toFixed(2)}"/>`;
          }
          return svgDoc(`<defs>${lg('g', [a, b, c], 140)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>${art}${GRAIN(0.18)}`);
      }
    },
    earth(s) {
      const [a, b, c] = s.colors;
      if (s.variant === 'marble') {
        const r = rng(seedOf(s.id));
        let veins = '';
        for (let i = 0; i < 7; i++) {
          let d = `M ${r() * W} 0`;
          for (let y = 70; y <= H + 70; y += 70) d += ` S ${r() * W} ${y - 35}, ${r() * W} ${y}`;
          veins += `<path d="${d}" stroke="${b}" stroke-opacity="${(0.12 + r() * 0.3).toFixed(2)}" stroke-width="${(0.8 + r() * 2.5).toFixed(1)}" fill="none"/>`;
        }
        return svgDoc(`<rect width="${W}" height="${H}" fill="${a}"/><g filter="url(#sm)">${veins}</g><defs><filter id="sm"><feGaussianBlur stdDeviation="1.2"/></filter></defs>${GRAIN(0.06)}`);
      }
      return svgDoc(`<defs>${lg('g', [a, b], 170)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>
        <path d="M0 330 C 90 280, 190 360, 400 300 V ${H} H0Z" fill="${c}" opacity=".35"/>
        <path d="M0 400 C 120 360, 240 430, 400 380 V ${H} H0Z" fill="${c}" opacity=".35"/>
        <path d="M0 450 C 100 430, 260 480, 400 440 V ${H} H0Z" fill="#000" opacity=".12"/>${GRAIN(0.2)}`);
    },
    night(s) {
      const [a, b, c] = s.colors;
      const r = rng(seedOf(s.id));
      let sky = '';
      const stars = (n, lim = 1.4) => {
        let out = '';
        for (let i = 0; i < n; i++) out += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(0.3 + r() * lim).toFixed(2)}" fill="#fff" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`;
        return out;
      };
      const blur = (n) => `<defs><filter id="bl"><feGaussianBlur stdDeviation="${n}"/></filter></defs>`;
      switch (s.variant) {
        case 'aurora':
          sky = `${blur(22)}<g filter="url(#bl)"><path d="M-20 200 C 100 90, 220 260, 420 120 L 420 230 C 240 340, 120 200, -20 330Z" fill="${b}" opacity=".7"/><path d="M-20 290 C 120 200, 250 330, 420 230 L 420 300 C 250 420, 100 300, -20 400Z" fill="${c}" opacity=".5"/></g>${stars(70)}`;
          break;
        case 'nebula':
          sky = `${blur(40)}<g filter="url(#bl)"><circle cx="110" cy="150" r="120" fill="${b}" opacity=".6"/><circle cx="300" cy="320" r="140" fill="${c}" opacity=".5"/><circle cx="200" cy="260" r="80" fill="#fff" opacity=".08"/></g>${stars(90)}`;
          break;
        case 'constellation': {
          const pts = Array.from({ length: 9 }, () => [30 + r() * 340, 30 + r() * 440]);
          const lines = pts.slice(1).map((p, i) => `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${p[0]}" y2="${p[1]}" stroke="#fff" stroke-opacity=".28"/>`).join('');
          sky = `${lines}${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${c}"/><circle cx="${p[0]}" cy="${p[1]}" r="9" fill="${c}" opacity=".18"/>`).join('')}${stars(60, 1)}`;
          break;
        }
        case 'eclipse':
          sky = `${blur(10)}<circle cx="270" cy="150" r="78" fill="${c}" opacity=".5" filter="url(#bl)"/><circle cx="270" cy="150" r="58" fill="${a}"/><circle cx="270" cy="150" r="58" fill="none" stroke="${b}" stroke-width="3" opacity=".9"/>${stars(60)}`;
          break;
        case 'meteor': {
          let streaks = '';
          for (let i = 0; i < 7; i++) {
            const x = 60 + r() * 340; const y = r() * 280; const len = 60 + r() * 90;
            streaks += `<line x1="${x}" y1="${y}" x2="${x - len * 0.7}" y2="${y + len * 0.7}" stroke="${c}" stroke-width="${(1 + r() * 1.5).toFixed(1)}" stroke-linecap="round" opacity="${(0.4 + r() * 0.5).toFixed(2)}"/>`;
          }
          sky = `${streaks}${stars(80)}`;
          break;
        }
        default: // midnight ink
          sky = `${blur(30)}<ellipse cx="90" cy="410" rx="180" ry="120" fill="${c}" opacity=".18" filter="url(#bl)"/>${stars(110)}`;
      }
      return svgDoc(`<defs>${lg('g', [a, b], 175)}</defs><rect width="${W}" height="${H}" fill="url(#g)"/>${sky}${GRAIN(0.1)}`);
    },
    botanical(s) {
      const [bg, stroke, tint] = s.colors;
      const r = rng(seedOf(s.id));
      const leaf = (x, y, len, ang, w = 0.32, fill = 'none') => {
        const wd = len * w;
        return `<g transform="translate(${x} ${y}) rotate(${ang})"><path d="M0 0 C ${wd} ${-len * 0.3} ${wd} ${-len * 0.75} 0 ${-len} C ${-wd} ${-len * 0.75} ${-wd} ${-len * 0.3} 0 0Z" fill="${fill}" stroke="${stroke}"/><line x1="0" y1="0" x2="0" y2="${-len * 0.9}" stroke="${stroke}" stroke-opacity=".6"/></g>`;
      };
      const branch = (x, y, ang, n, len, lw = 0.3, fill = 'none') => {
        let out = `<path d="M${x} ${y} q ${Math.sin((ang * Math.PI) / 180) * len * n * 0.5} ${-len * n * 0.5} ${Math.sin((ang * Math.PI) / 180) * len * 0.4} ${-len * n * 0.92}" fill="none" stroke="${stroke}"/>`;
        for (let i = 1; i <= n; i++) {
          const t = i / (n + 1);
          const px = x + Math.sin((ang * Math.PI) / 180) * len * n * 0.4 * t;
          const py = y - len * n * 0.92 * t;
          out += leaf(px, py, len, ang - 55 - r() * 15, lw, fill) + leaf(px, py, len, ang + 55 + r() * 15, lw, fill);
        }
        return out;
      };
      const blossom = (x, y, rad, petals = 5) => {
        let out = '';
        for (let i = 0; i < petals; i++) {
          out += `<ellipse cx="${x}" cy="${y - rad * 0.6}" rx="${rad * 0.38}" ry="${rad * 0.6}" transform="rotate(${(360 / petals) * i} ${x} ${y})" fill="${tint}" fill-opacity=".55" stroke="${stroke}"/>`;
        }
        return `${out}<circle cx="${x}" cy="${y}" r="${rad * 0.12}" fill="${stroke}"/>`;
      };
      let art = '';
      switch (s.variant) {
        case 'monstera':
          art = leaf(70, 520, 330, 14, 0.5, tint) + leaf(330, 540, 300, -22, 0.5, tint) + leaf(210, 560, 250, 4, 0.45, tint) + leaf(30, 330, 120, 50, 0.4) + leaf(380, 300, 110, -50, 0.4);
          break;
        case 'eucalyptus':
          art = branch(90, 520, 10, 8, 38, 0.5, tint) + branch(310, 540, -12, 7, 34, 0.5, tint);
          break;
        case 'cherry':
          art = `<path d="M-10 470 C 120 400, 240 330, 420 190" stroke="${stroke}" stroke-width="3" fill="none"/>` +
            [[120, 420, 22], [210, 360, 26], [300, 290, 20], [360, 220, 24], [170, 330, 16], [270, 220, 16], [90, 380, 14]].map((p) => blossom(p[0], p[1], p[2])).join('');
          break;
        case 'fern':
          art = branch(110, 530, 6, 14, 30, 0.22) + branch(300, 540, -8, 12, 28, 0.22);
          break;
        case 'olive':
          art = branch(60, 520, 14, 9, 36, 0.18, tint) + branch(340, 540, -14, 8, 34, 0.18, tint);
          break;
        default: // lotus
          for (let i = -3; i <= 3; i++) art += `<ellipse cx="200" cy="360" rx="34" ry="112" transform="rotate(${i * 20} 200 450)" fill="${tint}" fill-opacity="${i === 0 ? 0.5 : 0.35}" stroke="${stroke}"/>`;
          art += `<path d="M20 450 Q 200 410 380 450" fill="none" stroke="${stroke}"/><path d="M60 480 Q 200 445 340 480" fill="none" stroke="${stroke}" stroke-opacity=".6"/>`;
      }
      return svgDoc(`<defs>${lg('g', [bg, tint], 170)}</defs><rect width="${W}" height="${H}" fill="${bg}"/><rect width="${W}" height="${H}" fill="url(#g)" opacity=".28"/><g fill="none" stroke-width="1.6" stroke-linecap="round" opacity=".6">${art}</g>${GRAIN(0.06)}`);
    },
    geometric(s) {
      const [bg, c1, c2] = s.colors;
      let art = '';
      switch (s.variant) {
        case 'bauhaus':
          art = `<g opacity=".5"><circle cx="120" cy="150" r="90" fill="${c1}"/><rect x="190" y="230" width="190" height="190" fill="${c2}"/><polygon points="40,470 160,300 240,470" fill="#2B2A28" opacity=".85"/></g><circle cx="320" cy="80" r="30" fill="none" stroke="#2B2A28" stroke-width="6" opacity=".6"/>`;
          break;
        case 'grid':
          for (let x = 0; x < 6; x++) for (let y = 0; y < 8; y++) {
            art += `<rect x="${24 + x * 62}" y="${24 + y * 58}" width="50" height="46" rx="14" fill="${(x + y) % 3 === 0 ? c1 : c2}" opacity="${(0.25 + ((x * 7 + y * 3) % 5) * 0.12).toFixed(2)}"/>`;
          }
          break;
        case 'contour':
          for (let i = 0; i < 16; i++) {
            const k = i * 22;
            art += `<path d="M ${-40 + k * 0.2} ${130 + k} C 100 ${40 + k}, 260 ${230 + k}, ${440 - k * 0.2} ${120 + k}" fill="none" stroke="${c1}" stroke-opacity=".5" stroke-width="1.5"/>`;
          }
          break;
        case 'dots':
          for (let x = 0; x < 14; x++) for (let y = 0; y < 18; y++) {
            const d = Math.hypot(x - 10, y - 5);
            art += `<circle cx="${18 + x * 28}" cy="${18 + y * 28}" r="${Math.max(1.2, 11 - d * 1.1).toFixed(1)}" fill="${c1}" opacity=".75"/>`;
          }
          break;
        case 'ripple':
          for (let i = 1; i <= 12; i++) art += `<circle cx="${W * 0.72}" cy="${H * 0.28}" r="${i * 32}" fill="none" stroke="${i % 2 ? c1 : c2}" stroke-opacity=".55" stroke-width="2"/>`;
          break;
        default: { // golden spiral
          let x = 20; let y = 40; let sz = 340; let dir = 0; let arcs = '';
          const phi = 1.618;
          for (let i = 0; i < 8; i++) {
            const e = sz / phi;
            arcs += `<rect x="${x}" y="${y}" width="${sz}" height="${sz}" fill="none" stroke="${c1}" stroke-opacity=".35"/>`;
            const pts = [[x + sz, y + sz, x, y + sz, x + sz, y], [x, y + sz, x, y, x + sz, y + sz], [x, y, x + sz, y, x, y + sz], [x + sz, y, x + sz, y + sz, x, y]][dir % 4];
            arcs += `<path d="M ${pts[2]} ${pts[3]} A ${sz} ${sz} 0 0 1 ${pts[4]} ${pts[5]}" fill="none" stroke="${c2}" stroke-width="2.5"/>`;
            x += dir % 4 === 0 ? sz - e : 0; y += dir % 4 === 3 ? sz - e : 0; sz = e; dir++;
          }
          art = arcs;
        }
      }
      return svgDoc(`<rect width="${W}" height="${H}" fill="${bg}"/>${art}${GRAIN(0.05)}`);
    },
    motion(s) {
      const [a, b, c, d] = s.colors;
      const r = rng(seedOf(s.id));
      let blobs = '';
      [a, b, c, d, b, c].forEach((col, i) => {
        blobs += `<ellipse cx="${(r() * 2 * W).toFixed(0)}" cy="${(r() * 2 * H).toFixed(0)}" rx="${180 + r() * 160}" ry="${200 + r() * 180}" fill="${col}" opacity="${(0.55 + r() * 0.4).toFixed(2)}"/>`;
        void i;
      });
      return svgDoc(`<defs><filter id="bl" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${s.variant === 'holo' ? 70 : 55}"/></filter></defs>
        <rect width="${2 * W}" height="${2 * H}" fill="${a}"/><g filter="url(#bl)">${blobs}</g>${GRAIN(0.2)}`, { w: 2 * W, h: 2 * H });
    }
  };

  // ---------- catalogue ----------
  const COLLECTIONS = [
    { id: 'dawn', name: 'Dawn Gradients', feel: 'Soft, warm, morning light', gen: 'dawn', items: [
      ['Peach Haze', ['#FFD8C2', '#FFB9A0', '#F7E3CF']], ['Apricot Sky', ['#FFE2B8', '#FFC4A1', '#F9A98F']],
      ['Rose Quartz', ['#F9D5DC', '#E8B4C4', '#FBE9E7']], ['Honey Mist', ['#FBEBB8', '#F2CC8F', '#FFF4DD']],
      ['Coral Dawn', ['#FFC6B3', '#F4978E', '#FDE0D2']], ['First Light', ['#FFE9C9', '#F8B7A0', '#C9B6E4'], true]] },
    { id: 'water', name: 'Calm Water', feel: 'Cool blues and teals, gentle motion', gen: 'water', items: [
      ['Lagoon', ['#CDEFF0', '#7EC8CE', '#2F8F9D']], ['Sea Glass', ['#D8F0E6', '#A5D6C5', '#4E9E8A']],
      ['Tidepool', ['#BFE3EC', '#6FB0C9', '#2B6F8E']], ['Glacier Melt', ['#E4F3F8', '#B5DBE9', '#6AA6C4']],
      ['Moonlit Bay', ['#3C5A80', '#1D3557', '#A8C7E6'], false, 2], ['Deep Current', ['#2C6E8F', '#134A6B', '#7CC0D8'], true, 2]] },
    { id: 'paper', name: 'Paper and Ink', feel: 'Tactile textures, journal-like', gen: 'paper', items: [
      ['Cream Notebook', ['#F6EBD5', '#B9C7D6', '#E3A59A'], false, 1, 'notebook'], ['Kraft Paper', ['#D2B48C', '#BE9A6E', '#A9835A'], false, 2, 'kraft'],
      ['Watercolor Wash', ['#F7C6C0', '#BFD8EA', '#F4E1A8'], false, 1, 'watercolor'], ['Linen', ['#EAE3D4', '#BDB4A0', '#CFC6B3'], false, 1, 'linen'],
      ['Blueprint', ['#2B5C9E', '#1B3F73', '#fff'], false, 2, 'blueprint'], ['Gold Leaf', ['#E8C874', '#C9973F', '#F7E7B0'], true, 3, 'gold']] },
    { id: 'earth', name: 'Earth and Stone', feel: 'Grounded, natural textures', gen: 'earth', items: [
      ['Terracotta', ['#E39A7B', '#C9674A', '#8E3E2B']], ['Sandstone', ['#EBD5B0', '#D3B58A', '#A98558']],
      ['Slate', ['#6C7683', '#454E5A', '#2E353F'], false, 2], ['Moss', ['#A6B38A', '#7C9163', '#4E6140']],
      ['Desert Dune', ['#F2D9B0', '#E0B380', '#B9824F']], ['Marble Vein', ['#F2F0EC', '#8D8A87', '#ccc'], true, 1, 'marble']] },
    { id: 'night', name: 'Night Sky', feel: 'Dark, starry, glowing', gen: 'night', items: [
      ['Midnight Ink', ['#12162B', '#232A4F', '#6B77C9'], false, 2, 'ink'], ['Aurora', ['#0E1B2E', '#143C45', '#6FE3B5'], false, 2, 'aurora'],
      ['Nebula', ['#1A1033', '#2D1B55', '#E58BC4'], false, 2, 'nebula'], ['Constellation', ['#0F1530', '#1D2A52', '#F2CC8F'], false, 2, 'constellation'],
      ['Lunar Eclipse', ['#1A0F1E', '#3A1D3F', '#F08C70'], false, 2, 'eclipse'], ['Meteor Shower', ['#0B1026', '#1F2C5C', '#FFE3A3'], true, 2, 'meteor']] },
    { id: 'botanical', name: 'Botanicals', feel: 'Line-art leaves and flowers on soft color', gen: 'botanical', items: [
      ['Monstera', ['#DDE9D3', '#3F6B4A', '#A9CDA0'], false, 1, 'monstera'], ['Eucalyptus', ['#E1ECE6', '#51786A', '#B7D2C6'], false, 1, 'eucalyptus'],
      ['Cherry Blossom', ['#FBE3E6', '#9A5A68', '#F3B6C3'], false, 1, 'cherry'], ['Fern Shadow', ['#D3E0C8', '#2F5A3A', '#9BBF8C'], false, 1, 'fern'],
      ['Olive Branch', ['#EEE9D2', '#6B7440', '#C5CC93'], false, 1, 'olive'], ['Lotus Bloom', ['#F8E1EA', '#8F4B6A', '#F0A8C4'], true, 1, 'lotus']] },
    { id: 'geometric', name: 'Geometric', feel: 'Clean shapes, modern and bold', gen: 'geometric', items: [
      ['Bauhaus', ['#F3E9D2', '#E4572E', '#2E6F95'], false, 1, 'bauhaus'], ['Soft Grid', ['#F4EEF8', '#B8B5E0', '#F2CC8F'], false, 1, 'grid'],
      ['Contour Lines', ['#E6EFE9', '#5C8F7B', '#A5C9B8'], false, 1, 'contour'], ['Dot Matrix', ['#FBE8D8', '#E07A5F', '#F2CC8F'], false, 1, 'dots'],
      ['Ripple Rings', ['#E1EEF7', '#4E8DB5', '#9CC5E0'], false, 1, 'ripple'], ['Golden Spiral', ['#2B2A33', '#F2CC8F', '#E07A5F'], true, 1, 'spiral']] },
    { id: 'motion', name: 'Motion and Grain', feel: 'Slow animated gradients and film grain', gen: 'motion', animated: true, items: [
      ['Lava Lamp', ['#F9C3A6', '#E86A5A', '#F7D56E', '#B8527E'], false, 3, 'lava'], ['Silk Flow', ['#EAD7F2', '#B8B5E0', '#F4C6D6', '#9FD3E0'], false, 3, 'silk'],
      ['Mesh Drift', ['#BDE7DD', '#81B29A', '#F2CC8F', '#E07A5F'], false, 3, 'mesh'], ['Neon Fog', ['#1B1236', '#7A3FD1', '#27D1C4', '#F25CA8'], false, 3, 'neon'],
      ['Holographic', ['#CFE8FF', '#F5C6EA', '#C6F5DA', '#FFF1B8'], false, 4, 'holo'], ['Prism', ['#27293D', '#FF6F91', '#5CE1E6', '#FFD166'], true, 3, 'prism']] }
  ];

  const all = [];
  for (const col of COLLECTIONS) {
    for (const [name, colors, locked, inkColors, variant] of col.items) {
      const spec = { id: DB.exercises.slug(name), collection: col.id, name, colors, locked: !!locked,
        inkColors: inkColors || 2, variant, animated: !!col.animated, gen: col.gen };
      spec.ink = inkFor(spec);
      spec.inkSoft = spec.ink === INK_DARK ? '#5E5A55' : '#D8D3CA';
      all.push(spec);
    }
  }
  const cache = new Map();

  // ---------- photo cards: unlocked by giving feedback ----------
  // [name, file, how far down the picture the card should look (0 top, 1 bottom)]
  const PHOTO_SETS = [
    { id: 'gym', name: 'Gym Mode', items: [['Gym Floor', 'gym-floor', 0.5], ['Iron and Lime', 'iron-and-lime', 0.5],
      ['Morning Weights', 'morning-weights', 0.5], ['Bag Work', 'bag-work', 0.65], ['Spotlight Push-ups', 'spotlight-push-ups', 0.6],
      ['Iron Pair', 'iron-pair', 0.5], ['Friday Night Lights', 'friday-night-lights', 0.45], ['Old Court', 'old-court', 0.3]] },
    { id: 'outdoors', name: 'Great Outdoors', items: [['Sunset Rider', 'sunset-rider', 0.55], ['Summit', 'summit', 0.55],
      ['Open Water', 'open-water', 0.4], ['Campfire', 'campfire', 0.85],
      ['Morning Swim', 'morning-swim', 0.6], ['Road Bike', 'road-bike', 0.5],
      ['Beach Run', 'beach-run', 0.6], ['Golden Surfer', 'golden-surfer', 0.75], ['Inside the Wave', 'inside-the-wave', 0.5],
      ['Top of the World', 'top-of-the-world', 0.6], ['Sunrise Ridge', 'sunrise-ridge', 0.5], ['Misty Road', 'misty-road', 0.6],
      ['Forest Light', 'forest-light', 0.5]] },
    { id: 'night', name: 'Night Sky and Winter', items: [['Shooting Star', 'shooting-star', 0.2], ['Cloud Sea', 'cloud-sea', 0.5],
      ['Snow Lanterns', 'snow-lanterns', 0.55], ['Chimney Santa', 'chimney-santa', 0.6],
      ['Blue Aurora', 'blue-aurora', 0.6],
      ['Tent Under Stars', 'tent-under-stars', 0.75], ['Purple Milky Way', 'purple-milky-way', 0.6],
      ['Crescent Moon', 'crescent-moon', 0.75]] },
    { id: 'mood', name: 'Music and Mood', items: [['City Earphones', 'city-earphones', 0.25], ['Mixtape', 'mixtape', 0.6],
      ['Vinyl', 'vinyl', 0.55], ['Rainy Window', 'rainy-window', 0.4], ['Warm Lamp', 'warm-lamp', 0.25],
      ['Spotlight Solo', 'spotlight-solo', 0.5]] },
    { id: 'fun', name: 'Just for Fun', items: [['Hamster Lifts', 'hamster-lifts', 0.65], ['Paris Dreamer', 'paris-dreamer', 0.8],
      ['Pixel Dino', 'pixel-dino', 0]] },
    { id: 'cars', name: 'Fast Cars', items: [['Pit Stop', 'pit-stop', 0.4], ['Race Day', 'race-day', 0.5], ['Chrome at Sunset', 'chrome-at-sunset', 0.5]] }
  ];
  const LIGHT_PHOTOS = ['morning-weights', 'beach-run']; // pale pictures take dark writing
  /** Writing colours for a picture, and a soft wash so the words stay readable over it: top, middle, bottom. */
  const photoLook = (pale) => ({
    ink: pale ? INK_DARK : INK_LIGHT, inkSoft: pale ? '#47433F' : '#EAE6DF',
    scrim: pale ? ['rgba(255,255,255,.62)', 'rgba(255,255,255,.55)', 'rgba(255,255,255,.74)'] : ['rgba(0,0,0,.5)', 'rgba(0,0,0,.28)', 'rgba(0,0,0,.6)']
  });
  const photoSets = PHOTO_SETS.map((set) => ({
    id: set.id,
    name: set.name,
    items: set.items.map(([name, file, focus]) => ({
      ...photoLook(LIGHT_PHOTOS.includes(file)),
      id: `photo-${file}`, collection: `photo-${set.id}`, name, photo: `cards/${set.id}/${file}.jpg`, focus, locked: false, animated: false
    }))
  }));
  const photos = photoSets.flatMap((set) => set.items);

  function byId(id) { return all.find((b) => b.id === id) || photos.find((b) => b.id === id) || null; }
  // ---------- the person's own photo ----------
  const OWN_ID = 'own-photo';
  /** The background of one card. An own photo lives on its entry ({ src, pale }), not in the catalogue. */
  function forEntry(entry) {
    const own = entry.ownPhoto;
    if (entry.backgroundId === OWN_ID && own && /^data:image\/[a-z]+;base64,[\w+/=]+$/.test(own.src)) {
      return { ...photoLook(own.pale), id: OWN_ID, collection: OWN_ID, name: 'Your photo', photo: own.src, focus: 0.5, locked: false, animated: false };
    }
    return byId(entry.backgroundId) || all[0];
  }
  function svg(bg) {
    if (!cache.has(bg.id)) cache.set(bg.id, gen[bg.gen](bg));
    return cache.get(bg.id);
  }
  function dataUri(bg) {
    if (bg.photo) {
      const [top, mid, bottom] = bg.scrim;
      // a full address: a relative one would be read from the stylesheet's folder
      return `linear-gradient(180deg,${top},${mid} 50%,${bottom}),url('${new URL(bg.photo, document.baseURI).href}')`;
    }
    // Unquoted url() with ( ) and ' escaped, so the value is safe inside inline style attributes too.
    const enc = encodeURIComponent(svg(bg)).replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/'/g, '%27');
    return `url(data:image/svg+xml;utf8,${enc})`;
  }
  /** Smart default: Calm Water for runs and swims, Earth and Stone for gym days, Botanicals for yoga. */
  function suggest(entry, favoriteId, isUnlocked) {
    if (favoriteId && byId(favoriteId) && (!isUnlocked || isUnlocked(favoriteId))) return favoriteId;
    const cat = DB.stats ? DB.stats.primaryCategory(entry) : 'strength';
    const names = entry.items.map((i) => i.name);
    const seed = seedOf(entry.date);
    const pick = (collection) => {
      const pool = all.filter((b) => b.collection === collection && !b.locked);
      return pool[seed % pool.length].id;
    };
    if (cat === 'rest') return pick('dawn');
    if (names.some((n) => n === 'Swim' || n === 'Run' || n === 'Trail Run' || n === 'Rowing')) return pick('water');
    if (cat === 'mobility') return pick('botanical');
    if (cat === 'cardio' || cat === 'outdoor') return pick('water');
    if (cat === 'sport') return pick('geometric');
    return pick('earth');
  }

  DB.backgrounds = { all, collections: COLLECTIONS.map((c) => ({ id: c.id, name: c.name, feel: c.feel })), byId, forEntry, OWN_ID, svg, dataUri, suggest, photoSets,
    INK_DARK, INK_LIGHT, contrast, luminance };
})(globalThis.DB = globalThis.DB || {});
