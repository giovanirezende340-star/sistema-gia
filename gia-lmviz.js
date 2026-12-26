/* G.ia (LM) — biblioteca visual: MESMOS gráficos, cartões de vidro e layout do FM (copiados do gia-fm.js, sem alterá-lo).
 * Usa as classes fm-* que o gia-fm.js já injeta na página; se não estiverem presentes, injeta o mínimo aqui. */
(function (global) {
  'use strict';
  if (global.GIA_VIZ) return;
  var doc = document;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => Number(v || 0).toLocaleString('pt-BR');
  let fmUid = 0;
  const fmShade = (hex, k) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255, m = (x) => Math.max(0, Math.min(255, Math.round(x * k))); return `rgb(${m(r)},${m(g)},${m(bl)})`; };
  function fmBars(items, color, unit) {
    if (!items || !items.length) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const id = 'fb' + (++fmUid), col = color && color[0] === '#' ? color : '#38bdf8';
    const n = items.length, bw = 38, gap = 16, L = Math.max(...items.map((i) => Number(i.v) || 0)) >= 10000 ? 46 : 34, W = Math.max(340, n * (bw + gap) + 16 + L), H = 230, T = 22, B = 34, meio = (W - L - 6 - n * (bw + gap) + gap) / 2;
    const mx = Math.max(1, ...items.map((i) => Number(i.v) || 0)), nice = Math.pow(10, Math.floor(Math.log10(mx))), top = Math.ceil(mx / nice) * nice;
    const Y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="fm-svg" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fmShade(col, 1.25)}"/><stop offset="1" stop-color="${col}"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) { const v = top * k / 4, y = Y(v); s += `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.1)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#9fb3d1" font-size="10">${num(Math.round(v))}</text>`; }
    items.forEach((it, i) => { const v = Number(it.v) || 0, x = L + meio + i * (bw + gap), y = Y(v), h = Math.max(2, H - B - y); const lab = String(it.l || '').slice(0, 11);
      s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="8" fill="${it.c || `url(#${id})`}"><title>${esc(it.l)}: ${num(v)}${unit ? ' ' + unit : ''}</title></rect><text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${num(v)}</text><text x="${x + bw / 2}" y="${H - 14}" text-anchor="middle" fill="#9fb3d1" font-size="10">${esc(lab)}</text>`; });
    return s + '</svg>';
  }
  function fmLine(items, color, unit, goal) {
    if (!items || items.length < 1) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const id = 'fl' + (++fmUid), col = color && color[0] === '#' ? color : '#38bdf8';
    const n = items.length, W = 560, H = 240, L = 44, R = 16, T = 26, B = 32;
    goal = Number(goal) || 0;
    const mx0 = Math.max(1, goal, ...items.map((i) => Number(i.v) || 0)), nice = Math.pow(10, Math.floor(Math.log10(mx0))), top = Math.ceil(mx0 * 1.1 / (nice / 2)) * (nice / 2);
    const X = (i) => (n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1)), Y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="fm-svg" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".5"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) { const v = top * k / 4, y = Y(v); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.1)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#9fb3d1" font-size="10">${num(Math.round(v))}</text>`; }
    const step = n > 12 ? 2 : 1; items.forEach((it, i) => { if (i % step === 0) s += `<text x="${X(i)}" y="${H - 10}" text-anchor="middle" fill="#9fb3d1" font-size="10">${esc(it.l)}</text>`; });
    const pts = items.map((it, i) => [X(i), Y(Number(it.v) || 0)]), path = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
    s += `<path d="${path} L${pts[n - 1][0]},${H - B} L${pts[0][0]},${H - B}Z" fill="url(#${id})"/>`;
    if (goal > 0) s += `<line x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="#fde047" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - R}" y="${Y(goal) - 5}" text-anchor="end" fill="#fde047" font-size="10" font-weight="700">meta ${num(goal)}</text>`;
    s += `<path d="${path}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
    items.forEach((it, i) => { const v = Number(it.v) || 0, prev = i ? Number(items[i - 1].v) || 0 : 0, down = i && prev > 0 && v < prev, last = i === n - 1;
      s += `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="${last ? 6 : 4.5}" fill="${down ? '#fb7185' : col}" stroke="#0b1230" stroke-width="2"><title>${esc(it.l)}: ${num(v)}${unit ? ' ' + unit : ''}${i && prev > 0 ? ' (' + (v >= prev ? '+' : '') + Math.round((v / prev - 1) * 100) + '% vs hora anterior)' : ''}</title></circle>`;
      if (down) s += `<text x="${pts[i][0]}" y="${pts[i][1] - 11}" text-anchor="middle" fill="#fb7185" font-size="10" font-weight="800">▼ ${Math.abs(Math.round((v / prev - 1) * 100))}%</text>`; });
    return s + '</svg>';
  }
  function fmDonut(parts, centerLabel, meio) {
    const tot = parts.reduce((s, p) => s + (Number(p.v) || 0), 0);
    if (!tot) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const cx = 150, cy = 118, r = 82, w = 28; let a = -Math.PI / 2, s = `<svg viewBox="0 0 300 ${Math.max(250, 230 + parts.length * 22)}" class="fm-svg" role="img"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${w}"/>`;
    parts.filter((p) => p.v > 0).forEach((p) => { const sweep = p.v / tot * 2 * Math.PI, gap = Math.min(sweep / 2, parts.filter((x) => x.v > 0).length > 1 ? 0.07 : 0.001), a2 = a + sweep - gap, x1 = cx + r * Math.cos(a), y1 = cy + r * Math.sin(a), x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
      s += `<path d="M${x1},${y1} A${r},${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x2},${y2}" fill="none" stroke="${p.c}" stroke-width="${w}" stroke-linecap="round"><title>${esc(p.l)}: ${num(p.v)}</title></path>`; a += sweep; });
    s += `<text x="${cx}" y="${cy + 6}" text-anchor="middle" fill="#fff" font-size="34" font-weight="800">${meio == null ? num(tot) : esc(meio)}</text><text x="${cx}" y="${cy + 26}" text-anchor="middle" fill="#9fb3d1" font-size="11">${esc(centerLabel || '')}</text>`;
    parts.forEach((p, i) => { const y = 240 + i * 22; s += `<rect x="60" y="${y - 10}" width="12" height="12" rx="3" fill="${p.c}"/><text x="80" y="${y}" fill="#dbeafe" font-size="12">${esc(p.l)} · ${num(p.v)}</text>`; });
    return s + '</svg>';
  }
  function fmGauges(list) {
    const W = 300 * list.length; let s = `<svg viewBox="0 0 ${W} 250" class="fm-svg" role="img">`;
    list.forEach((g, i) => { const cx = 150 + i * 300, cy = 120, r = 78, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, has = g.goal > 0, pct = has ? Math.min(1.2, g.cur / g.goal) : 0, col = !has ? '#64748b' : pct >= 1 ? '#34d399' : pct >= 0.7 ? '#fbbf24' : '#fb7185';
      const P = (ang) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)], arc = (x, y, c) => { const [x1, y1] = P(x), [x2, y2] = P(y); return `<path d="M${x1},${y1} A${r},${r} 0 ${y - x > Math.PI ? 1 : 0} 1 ${x2},${y2}" fill="none" stroke="${c}" stroke-width="22" stroke-linecap="round"/>`; };
      s += arc(a0, a1, 'rgba(255,255,255,.1)') + (pct > 0.01 ? arc(a0, a0 + (a1 - a0) * Math.min(1, pct), col) : '');
      s += `<text x="${cx}" y="${cy + 8}" text-anchor="middle" fill="#fff" font-size="32" font-weight="800">${has ? Math.round(pct * 100) + '%' : '—'}</text><text x="${cx}" y="${cy + 28}" text-anchor="middle" fill="#9fb3d1" font-size="11">${has ? (g.sub || 'da meta desta hora') : 'defina a meta'}</text><text x="${cx}" y="${cy + 70}" text-anchor="middle" fill="${g.c}" font-size="14" font-weight="700">${esc(g.l)}</text><text x="${cx}" y="${cy + 88}" text-anchor="middle" fill="#9fb3d1" font-size="11">${has ? `${num(g.cur)} de ${num(g.goal)}${g.un == null ? '/h' : g.un}` : `${num(g.cur)} na hora atual`}</text>`; });
    return s + '</svg>';
  }
  const fmChart = (title, inner) => `<div class="fm-glass fm-zoomable" title="Clique para ampliar"><div class="fm-gt">${esc(title)} <span>⤢</span></div>${inner}</div>`;
  const kpi = (t, v, sub, cls) => `<div class="fm-kpi ${cls || ''}"><small>${t}</small><b>${v}</b><span>${sub || ''}</span></div>`;
  const chip = (t, cls) => `<span class="fm-chip ${cls || 'on'}">${esc(t)}</span>`;
  /* menu lateral de vidro (igual ao do FM): tabs = [[id, rótulo, badge?]] */
  const side = (tabs, cur, fn) => `<div class="fm-side">${tabs.map((t) => t.sep ? `<div style="font-size:11px;color:var(--text-muted);margin:8px 4px 0">${esc(t.sep)}</div>` : `<button type="button" class="fm-tabbtn ${t[0] === cur ? 'on' : ''}" onclick="${fn}('${t[0]}')"><b>${esc(t[1])}</b>${t[2] ? `<i>${t[2]}</i>` : ''}</button>`).join('')}</div>`;
  const CSS = `.fm-layout{display:grid;grid-template-columns:210px 1fr;gap:14px;align-items:start}.fm-side{display:flex;flex-direction:column;gap:8px;position:sticky;top:8px}
.fm-tabbtn{display:flex;align-items:center;gap:10px;text-align:left;padding:11px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);backdrop-filter:blur(10px);color:inherit;cursor:pointer}.fm-tabbtn:hover{background:rgba(255,255,255,.12)}
.fm-tabbtn.on{background:linear-gradient(135deg,rgba(56,189,248,.28),rgba(167,139,250,.28));border-color:rgba(125,211,252,.6);box-shadow:0 0 18px rgba(56,189,248,.25)}.fm-tabbtn b{font-size:13px}.fm-tabbtn i{margin-left:auto;background:#ef4444;color:#fff;border-radius:999px;font-style:normal;font-size:11px;padding:1px 7px;font-weight:800}
.fm-glass{background:linear-gradient(135deg,rgba(255,255,255,.14),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.2);border-radius:20px;padding:14px 16px;backdrop-filter:blur(18px) saturate(140%);box-shadow:0 10px 36px rgba(0,0,0,.32),inset 0 1px 0 rgba(255,255,255,.32)}
.fm-gt{font-weight:700;font-size:13px;display:flex;justify-content:space-between;gap:8px}.fm-gt span{opacity:.5}.fm-svg{display:block;width:100%;height:auto;max-height:340px}
.fm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:12px 0}.fm-kpi{background:rgba(17,25,46,.9);border:1px solid var(--border);border-radius:14px;padding:14px}
.fm-kpi small{display:block;color:var(--text-muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em}.fm-kpi b{display:block;font-size:26px;margin:4px 0;color:#38bdf8}.fm-kpi.ok b{color:#10b981}.fm-kpi.warn b{color:#eab308}.fm-kpi.bad b{color:#ef4444}.fm-kpi span{font-size:12px;color:var(--text-muted)}
.fm-gridc2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-top:12px}.fm-zoomable{cursor:zoom-in;transition:transform .15s}.fm-zoomable:hover{transform:translateY(-2px);border-color:rgba(125,211,252,.5)}
.fm-chip{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid var(--border)}.fm-chip.on{background:rgba(16,185,129,.16);color:#10b981;border-color:rgba(16,185,129,.4)}.fm-chip.wait{background:rgba(234,179,8,.14);color:#eab308}.fm-chip.err{background:rgba(239,68,68,.16);color:#ef4444}.fm-chip.sync{background:rgba(56,189,248,.14);color:#38bdf8}
.fm-main{position:relative;border-radius:22px;padding:2px;background:radial-gradient(520px 320px at 12% 0,rgba(56,189,248,.20),transparent 70%),radial-gradient(620px 380px at 92% 85%,rgba(167,139,250,.22),transparent 70%)}
@media (max-width:820px){.fm-layout{grid-template-columns:1fr}.fm-side{flex-direction:row;overflow:auto;position:static}.fm-tabbtn{white-space:nowrap}}`;
  function ensureCss() { var tem = false; try { tem = [].some.call(doc.styleSheets, function (s) { try { return [].some.call(s.cssRules, function (r) { return r.selectorText && r.selectorText.indexOf('.fm-glass') >= 0; }); } catch (e) { return false; } }); } catch (e) {} if (!tem && !doc.getElementById('gia-viz-css')) { var st = doc.createElement('style'); st.id = 'gia-viz-css'; st.textContent = CSS; doc.head.appendChild(st); } if (!doc.getElementById('gia-viz-css2')) { var s2 = doc.createElement('style'); s2.id = 'gia-viz-css2'; s2.textContent = '.fm-layout{grid-template-columns:210px 1fr}.gia-viz-live{font-variant-numeric:tabular-nums}'; doc.head.appendChild(s2); } }
  ensureCss();
  function zoomOpen(z) {
    const old = doc.getElementById('gia-viz-zv'); if (old) old.remove();
    const ttl = z.querySelector('.fm-gt'), title = ttl ? ttl.textContent.replace('⤢', '').trim() : '';
    const bodyH = Array.from(z.children).filter((c) => !c.classList.contains('fm-gt')).map((c) => c.outerHTML).join('');
    const v = doc.createElement('div'); v.id = 'gia-viz-zv'; v.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:3vh 3vw;background:rgba(6,14,34,.38);backdrop-filter:blur(9px)';
    v.innerHTML = '<div class="fm-glass" style="width:100%;max-width:1500px;height:min(86vh,760px);display:flex;flex-direction:column;border-radius:24px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:20px">' + esc(title) + '</b><button type="button" data-close style="border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;border-radius:12px;width:38px;height:38px;font-size:18px;cursor:pointer">✕</button></div><div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden" class="gia-viz-zb">' + bodyH + '</div></div>';
    doc.body.appendChild(v); var zs = v.querySelector('.fm-svg'); if (zs) { zs.style.maxHeight = 'none'; zs.style.height = '100%'; }
    const close = () => { v.remove(); doc.removeEventListener('keydown', onKey); }; const onKey = (e) => { if (e.key === 'Escape') close(); };
    doc.addEventListener('keydown', onKey); v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-close]')) close(); });
  }

  /* ---------- peça comum dos módulos: cartão que abre o detalhe ao toque (igual ao da Visão Geral) e gráficos sem número inventado ----------
   * Uso, em qualquer módulo:
   *   GIA_VIZ.registra('inv', function (id) { return { t: 'Parados', hora: 'última leitura 08:40', v: '12', sub: 'pacotes', corpo: html, ir: function () { GIA_INV.sub('parados'); } }; });
   *   GIA_VIZ.cartao('inv:parados', 'Parados', '12', 'pacotes', 'warn')   -> cartão do FM; o toque abre a tela com o que a função acima devolver
   *   GIA_VIZ.atualiza('inv')                                             -> chamar no fim do render do módulo: o detalhe aberto acompanha a leitura
   *   GIA_VIZ.graficos([GIA_VIZ.barras('Rotas por hora', itens, '#38bdf8'), GIA_VIZ.rosca('Veículos', partes, 'rotas')])
   * `ir` é opcional (sem ele não aparece "Ver tudo na aba"). Item com v null fica fora do gráfico; sem nenhum item com leitura o gráfico não aparece. */
  const donos = {}; let aberto = '', voltaFoco = '';
  const comLeitura = (l) => (l || []).filter((i) => i && i.v != null && isFinite(i.v));
  const cartao = (id, t, v, sub, cls) => `<button type="button" class="fm-kpi gx-c ${cls || ''}" data-gx="${esc(id)}"><small>${t}</small><b>${v}</b><span>${sub || ''}</span></button>`;
  const barras = (t, l, cor, un) => { const i = comLeitura(l); return i.length ? fmChart(t, fmBars(i, cor, un)) : ''; };
  const linha = (t, l, cor, un, meta) => { const i = comLeitura(l); return i.length ? fmChart(t, fmLine(i, cor, un, meta)) : ''; };
  /* meio: texto no lugar do total, por exemplo a porcentagem */
  const rosca = (t, l, centro, meio) => { const i = comLeitura(l).filter((x) => x.v > 0); return i.length ? fmChart(t, fmDonut(i, centro, meio)) : ''; };
  /* barras deitadas: para nome de pessoa, cidade ou rota, que não cabe embaixo de barra em pé. Item: {l, v, tx texto do valor, de total da barra, c cor} */
  const deitadas = (t, l, cor) => { const i = comLeitura(l), mx = Math.max(1, ...i.map((x) => Number(x.v))); return i.length ? `<div class="fm-glass"><div class="fm-gt">${esc(t)}</div><div class="gx-d">${i.map((x) => `<div><span>${esc(x.l)}</span><b>${esc(x.tx == null ? num(x.v) : x.tx)}</b><i><u style="width:${Math.min(100, Math.max(1, x.v / (x.de || mx) * 100))}%;background:${x.c || cor || '#38bdf8'}"></u></i></div>`).join('')}</div></div>` : ''; };
  const graficos = (l) => { const g = l.filter(Boolean); return g.length ? `<div class="gx-g">${g.join('')}</div>` : ''; };
  function pinta() {
    const o = doc.getElementById('gx-tela'); if (!o || !aberto) return; const k = aberto.indexOf(':'), f = donos[aberto.slice(0, k)]; let c = null;
    try { c = f && f(aberto.slice(k + 1)); } catch (e) { console.warn('[GIA-VIZ]', e); } if (!c) return fechaTela();
    o.querySelector('h2').textContent = c.t || ''; o.querySelector('.gx-hora').textContent = c.hora || ''; o.querySelector('[data-gx-ir]').style.display = c.ir ? '' : 'none'; o.__ir = c.ir;
    const b = o.querySelector('.gx-corpo'), h = (c.v == null ? '' : `<div class="gx-n"><b>${c.v}</b><span>${c.sub || ''}</span></div>`) + (c.corpo || ''); if (b.__h === h) return;
    const y = b.scrollTop, x = Array.from(b.querySelectorAll('.aud-tab,.gx-rola')).map((e) => [e.scrollLeft, e.scrollTop]); b.innerHTML = b.__h = h; b.scrollTop = y; Array.from(b.querySelectorAll('.aud-tab,.gx-rola')).forEach((e, i) => { if (x[i]) { e.scrollLeft = x[i][0]; e.scrollTop = x[i][1]; } });
  }
  function abreTela(id) {
    fechaTela(); aberto = id; voltaFoco = id;
    doc.body.insertAdjacentHTML('beforeend', '<div id="gx-tela" role="dialog" aria-modal="true" aria-labelledby="gx-t" data-gia-no-translate><div class="gx-h"><h2 id="gx-t"></h2><span class="gx-hora"></span><button type="button" class="btn btn-secondary btn-sm" data-gx-ir>Ver tudo na aba</button><button type="button" class="btn btn-primary btn-sm" data-gx-fecha>Fechar</button></div><div class="gx-corpo"></div></div>');
    doc.body.style.overflow = 'hidden'; pinta(); const f = doc.querySelector('#gx-tela [data-gx-fecha]'); if (f) f.focus();
  }
  function fechaTela() { const o = doc.getElementById('gx-tela'); aberto = ''; if (!o) return; o.remove(); doc.body.style.overflow = ''; const c = Array.from(doc.querySelectorAll('[data-gx]')).filter((e) => e.dataset.gx === voltaFoco)[0]; if (c) c.focus({ preventScroll: true }); }
  doc.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null; if (!t) return; const c = t.closest('[data-gx]'); if (c) return abreTela(c.dataset.gx);
    if (t.closest('[data-gx-fecha]')) return fechaTela(); if (t.closest('[data-gx-ir]')) { const f = doc.getElementById('gx-tela').__ir; fechaTela(); if (f) f(); }
  });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto && !doc.getElementById('fm-zv') && !doc.getElementById('gia-viz-zv')) fechaTela(); });
  const CSS_GX = `.gx-c{display:flex;flex-direction:column;align-items:flex-start;font:inherit;color:inherit;text-align:left;cursor:pointer;position:relative;min-width:0;transition:transform .15s}.gx-c::after{content:'';position:absolute;right:14px;top:17px;width:6px;height:6px;border:solid var(--text-muted);border-width:1.5px 1.5px 0 0;transform:rotate(45deg)}.gx-c small{padding-right:14px}.gx-c:hover,.gx-c:focus-visible{border-color:rgba(125,211,252,.6);transform:translateY(-2px);outline:none}.gx-c.gia-sem-atalho::after{display:none}.gx-c.gia-sem-atalho:hover{transform:none;border-color:rgba(255,255,255,.18)}
.gx-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px;margin-top:12px}.gx-g>*{min-width:0}.gx-g .fm-svg{max-height:270px;margin-top:6px}
.gx-d{display:grid;gap:9px;margin-top:10px}.gx-d>div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;font-size:13px}.gx-d span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gx-d b{font-variant-numeric:tabular-nums}.gx-d i{grid-column:1/-1;height:7px;border-radius:7px;background:rgba(255,255,255,.08);overflow:hidden}.gx-d u{display:block;height:100%;border-radius:7px}
#gx-tela{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;color:var(--text-main);background:radial-gradient(620px 380px at 12% 0,rgba(56,189,248,.16),transparent 70%),radial-gradient(700px 420px at 92% 90%,rgba(167,139,250,.16),transparent 70%),var(--bg-main,#050914)}.gx-h{display:flex;gap:10px 12px;align-items:center;padding:12px 20px;border-bottom:1px solid var(--border)}.gx-h h2{font-size:20px;margin:0}.gx-hora{margin-right:auto;font-size:12.5px;color:var(--text-muted)}.gx-corpo{flex:1;overflow:auto;padding:16px 20px 40px}.gx-corpo>*{max-width:1280px;margin-left:auto;margin-right:auto}.gx-n{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.gx-n b{font-size:34px;font-variant-numeric:tabular-nums}.gx-n span{color:var(--text-muted);font-size:14px}
@media(max-width:700px){.gx-h{padding:10px 12px;flex-wrap:wrap}.gx-h h2{font-size:17px;flex:1 1 100%}.gx-corpo{padding:12px}.gx-n b{font-size:28px}}@media(prefers-reduced-motion:reduce){.gx-c{transition:none}}`;
  if (!doc.getElementById('gx-css')) { const s = doc.createElement('style'); s.id = 'gx-css'; s.textContent = CSS_GX; doc.head.appendChild(s); }

  /* o clique para ampliar já é tratado pelo gia-fm.js (classe fm-zoomable, em toda a página); aqui só expomos zoom() para uso direto */
  global.GIA_VIZ = { bars: fmBars, line: fmLine, donut: fmDonut, gauges: fmGauges, chart: fmChart, kpi: kpi, chip: chip, side: side, esc: esc, num: num, zoom: zoomOpen,
    cartao: cartao, registra: (d, f) => { donos[d] = f; }, atualiza: (d) => { if (aberto.indexOf(d + ':') === 0) pinta(); }, abre: abreTela, fecha: fechaTela, barras: barras, linha: linha, rosca: rosca, deitadas: deitadas, graficos: graficos };
})(typeof window !== 'undefined' ? window : globalThis);
