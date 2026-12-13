/* G.ia — Estudos & Assistente (base de conhecimento do SOP).
 * Responde perguntas com trechos reais dos documentos (sem inventar), mostra as fotos do passo a passo,
 * tem trilha de estudo, quiz do glossário e aprende com o 👍/👎 e com as perguntas sem resposta.
 * A base fica no Firebase (giaKb / giaKbImg), NUNCA no repositório público. Importação: só ADMIN/GESTOR. */
(function (global) {
  'use strict';
  const doc = global.document;
  const $ = (id) => doc.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = () => global.GIA_FM || {};
  const user = () => { try { return global.currentUser || null; } catch (_) { return null; } };
  const isManager = () => { const u = user(); return !u || ['ADMIN', 'GESTOR'].includes(String(u.role || '').toUpperCase()); };
  const S = { kb: null, idx: null, img: {}, boost: {}, tab: 'ask', answer: null, loading: false, err: '', quiz: null, open: null, progress: null, ops: '' };


  /* ---------- operação: FM e LM têm SOPs diferentes e nunca se misturam ---------- */
  const docOps = (id) => ((S.kb && S.kb.docs[id]) || {}).ops || 'FM';
  const opsAvail = () => [...new Set(Object.keys((S.kb && S.kb.docs) || {}).map(docOps))].sort();
  function hubKind() { try { const n = String((user() && user().hubName) || (global.db && global.db.config && global.db.config.hubName) || ''); return /^FM/i.test(n) ? 'FM' : (/^LM/i.test(n) ? 'LM' : ''); } catch (_) { return ''; } }
  function curOps() { const av = opsAvail(); if (S.ops && av.includes(S.ops)) return S.ops; const k = hubKind(); S.ops = av.includes(k) ? k : (av[0] || ''); return S.ops; }
  const inOps = (c) => docOps(c.doc) === curOps();

  /* ---------- busca (BM25 simples, em português) ---------- */
  const STOP = new Set('a o as os um uma uns umas de da do das dos em na no nas nos por para com sem sob sobre entre e ou que qual quais como quando onde quem porque porquê se ao aos à às pelo pela pelos pelas isso isto esse essa este esta aquele aquela ser são foi está estão tem têm ter fazer faz feito deve devem pode podem mais menos muito muita já não sim ele ela eles elas seu sua seus suas meu minha nosso nossa fazer preciso quero saber'.split(' '));
  const SYN = { descarga: 'descarregamento', descarregar: 'descarregamento', carregar: 'carregamento', carga: 'carregamento', receber: 'recebimento', recebe: 'recebimento', separar: 'separacao', separa: 'separacao', embalar: 'packed', packing: 'packed', lacrar: 'lacre', expedir: 'expedicao', inventariar: 'inventario', bipar: 'bipagem', bipe: 'bipagem', divergencia: 'divergencias', faltante: 'divergencias', sobra: 'divergencias', patio: 'patio', doca: 'doca', esteira: 'esteira', gaiola: 'cage', unitizador: 'unitizadores' };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function stem(w) { w = SYN[w] || w; return w.replace(/(coes|oes|aes)$/, 'ao').replace(/(mente)$/, '').replace(/(s)$/, '').slice(0, 9); }
  const toks = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map(stem);
  function buildIndex(kb) {
    const docsN = kb.chunks.length; const df = {}; const rows = kb.chunks.map((c) => {
      const tf = {}; const t = toks(c.path).map((w) => [w, 3]).concat(toks(c.text).map((w) => [w, 1]));
      let len = 0; t.forEach(([w, wt]) => { tf[w] = (tf[w] || 0) + wt; len += wt; });
      Object.keys(tf).forEach((w) => { df[w] = (df[w] || 0) + 1; });
      return { c, tf, len };
    });
    const avg = rows.reduce((s, r) => s + r.len, 0) / Math.max(1, docsN);
    return { rows, df, N: docsN, avg };
  }
  /* Índice por operação: o peso das palavras é calculado só dentro do SOP escolhido (FM e LM não se influenciam). */
  const idxCache = { kb: null, map: {} };
  function idxFor() {
    if (!S.kb) return null; if (idxCache.kb !== S.kb) { idxCache.kb = S.kb; idxCache.map = {}; }
    const o = curOps(); if (!idxCache.map[o]) idxCache.map[o] = buildIndex({ ...S.kb, chunks: S.kb.chunks.filter((c) => docOps(c.doc) === o) });
    return idxCache.map[o];
  }
  function search(q, k) {
    const ix = idxFor(); if (!ix) return [];
    const qt = [...new Set(toks(q))]; if (!qt.length) return [];
    const out = ix.rows.map((r) => {
      if (!inOps(r.c)) return null;                                                  // só o SOP da operação escolhida
      let sc = 0, hit = 0;
      qt.forEach((w) => { const f = r.tf[w]; if (!f) return; hit++; const idf = Math.log(1 + (ix.N - (ix.df[w] || 0) + 0.5) / ((ix.df[w] || 0) + 0.5)); sc += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * r.len / ix.avg)); });
      if (!sc) return null;
      sc *= (0.6 + 0.4 * hit / qt.length);                                         // premia cobrir mais termos da pergunta
      const d = S.kb.docs[r.c.doc] || {}; if (d.obsolete) sc *= 0.55;                // documento obsoleto pesa menos
      const b = S.boost[r.c.id]; if (b) sc *= 1 + 0.15 * Math.max(-2, Math.min(3, (b.up || 0) - (b.down || 0)));
      return { c: r.c, sc, hit, obsolete: !!d.obsolete };
    }).filter(Boolean).sort((a, b) => b.sc - a.sc);
    return out.slice(0, k || 4);
  }
  function excerpt(text, q) {
    const qt = new Set(toks(q)); const lines = String(text).split(/\n+/).filter(Boolean);
    const scored = lines.map((l, i) => ({ l, i, s: toks(l).filter((w) => qt.has(w)).length }));
    const best = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).sort((a, b) => a.i - b.i);
    return (best.length ? best : scored.slice(0, 3)).map((x) => x.l);
  }

  /* ---------- carga da base ---------- */
  async function load(force) {
    if (S.kb && !force) return S.kb; if (S.loading) return null;
    S.loading = true; S.err = '';
    try {
      const f = F(); const kb = await f.fbGet('giaKb/text');
      if (kb && kb.chunks) { S.kb = { ...kb, chunks: Array.isArray(kb.chunks) ? kb.chunks : Object.values(kb.chunks), glossary: Array.isArray(kb.glossary) ? kb.glossary : Object.values(kb.glossary || {}) }; S.idx = buildIndex(S.kb); }
      const bo = await f.fbGet('giaKbBoost'); S.boost = bo || {};
    } catch (e) { S.err = String(e.message || e); }
    S.loading = false; return S.kb;
  }
  async function getImg(key) {
    if (S.img[key]) return S.img[key];
    try { const v = await F().fbGet(`giaKbImg/${key}`); if (v) { S.img[key] = `data:image/jpeg;base64,${v}`; return S.img[key]; } } catch (_) {}
    return '';
  }
  function hydrateImages(root) {
    root.querySelectorAll('img[data-k]').forEach(async (im) => { const src = await getImg(im.dataset.k); if (src) { im.src = src; im.style.display = ''; } else im.closest('.kb-img') && (im.closest('.kb-img').style.display = 'none'); });
  }

  /* ---------- visual ---------- */
  function css() {
    if ($('kb-css')) return; const s = doc.createElement('style'); s.id = 'kb-css';
    s.textContent = `
    .kb-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}.kb-tabs button{padding:8px 14px;border-radius:999px;border:1px solid var(--border,#26405f);background:transparent;color:var(--text,#e8f0fa);cursor:pointer;font-weight:600}
    .kb-tabs button.on{background:linear-gradient(135deg,#0ea5e9,#2563eb);border-color:transparent;color:#fff}
    .kb-ask{display:flex;gap:8px;flex-wrap:wrap}.kb-ask input{flex:1;min-width:240px}
    .kb-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.kb-chips button{font-size:12px;padding:5px 10px;border-radius:999px;border:1px dashed var(--border,#26405f);background:transparent;color:var(--text-muted,#8ea5c2);cursor:pointer}
    .kb-card{border:1px solid var(--border,#1b3358);border-left:3px solid #38bdf8;border-radius:12px;padding:12px 14px;margin:10px 0;background:rgba(255,255,255,.03)}
    .kb-card.old{border-left-color:#eab308}.kb-path{font-size:12px;color:var(--text-muted,#8ea5c2);margin-bottom:6px}
    .kb-badge{display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;margin-left:6px;background:rgba(234,179,8,.16);color:#eab308}
    .kb-badge.ok{background:rgba(16,185,129,.16);color:#10b981}.kb-text p{margin:4px 0;line-height:1.5}
    .kb-imgs{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.kb-img img{max-height:150px;border-radius:8px;border:1px solid var(--border,#26405f);cursor:zoom-in;background:#0b1727}
    .kb-fb{display:flex;gap:6px;align-items:center;margin-top:8px;font-size:12px;color:var(--text-muted,#8ea5c2)}.kb-fb button{border:1px solid var(--border,#26405f);background:transparent;border-radius:8px;cursor:pointer;color:inherit;padding:2px 8px}
    .kb-prog{height:8px;border-radius:6px;background:rgba(255,255,255,.08);overflow:hidden;margin:6px 0 12px}.kb-prog i{display:block;height:100%;background:linear-gradient(90deg,#38bdf8,#ffb800)}
    .kb-sec{border:1px solid var(--border,#1b3358);border-radius:10px;margin:6px 0}.kb-sec>summary{cursor:pointer;padding:9px 12px;font-weight:600}.kb-sec .in{padding:4px 14px 12px}
    .kb-q button.opt{display:block;width:100%;text-align:left;margin:6px 0;padding:9px 12px;border-radius:9px;border:1px solid var(--border,#26405f);background:transparent;color:inherit;cursor:pointer}
    .kb-q button.opt.good{border-color:#10b981;background:rgba(16,185,129,.14)}.kb-q button.opt.bad{border-color:#ef4444;background:rgba(239,68,68,.14)}
    .kb-zoom{position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:99999;display:flex;align-items:center;justify-content:center;cursor:zoom-out}.kb-zoom img{max-width:94vw;max-height:92vh;border-radius:10px}`;
    doc.head.appendChild(s);
  }
  const lmMissing = () => S.kb && !opsAvail().includes('LM');
  const header = () => `<div class="panel-box"><div class="panel-title"><span>🧠 Estudos & Assistente G.ia</span><span style="font-size:12px;color:var(--text-muted)">${S.kb ? `${S.kb.chunks.length} seções · ${Object.keys(S.kb.docs).length} documentos · base ${esc(S.kb.version || '')}` : 'base não carregada'}</span></div>
    <div class="kb-tabs">${opsAvail().length ? `<select id="kb-ops" class="form-control" style="width:auto" title="SOP da operação">${opsAvail().map((o) => `<option value="${o}" ${curOps() === o ? 'selected' : ''}>SOP ${o === 'FM' ? 'FM (First Mile)' : (o === 'LM' ? 'LM (Last Mile)' : o)}</option>`).join('')}</select>` : ''}${[['ask', '💬 Pergunte ao G.ia'], ['study', '📚 Trilha de estudo'], ['quiz', '🎯 Quiz do glossário']].concat(isManager() ? [['admin', '⚙️ Base de conhecimento']] : []).map(([k, n]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${lmMissing() ? '<div class="kb-card old" style="margin:0 0 10px">O <b>SOP do LM (Last Mile)</b> ainda não foi importado — por enquanto só há o SOP do FM. As respostas do FM nunca se misturam com as do LM.</div>' : ''}<div id="kb-body"></div></div>`;
  function sourceBadge(d) { const o = d && d.ops ? `<span class="kb-badge ok">${esc(d.ops)}</span>` : ''; return o + (d && d.obsolete ? `<span class="kb-badge">OBSOLETO — consultar SOP V2</span>` : `<span class="kb-badge ok">${esc(d ? d.title.split('—')[0].trim() : '')}</span>`); }
  const paras = (arr) => arr.map((l) => `<p>${esc(l)}</p>`).join('');
  const imgs = (c) => (c.img || []).length ? `<div class="kb-imgs">${[...new Set(c.img)].slice(0, 6).map((k) => `<span class="kb-img"><img data-k="${esc(k)}" alt="foto do procedimento" style="display:none"></span>`).join('')}</div>` : '';

  function renderAsk(body) {
    const ex = ['Como funciona o descarregamento?', 'O que é Packed?', 'Como carregar com doca?', 'O que é CPT?', 'O que fazer em divergência no recebimento?', 'Como é feito o inventário?'];
    body.innerHTML = `<div class="kb-ask"><input id="kb-q" class="form-control" placeholder="Pergunte algo do SOP (ex.: como lacrar a carreta?)" value="${esc((S.answer && S.answer.q) || '')}"><button class="btn btn-primary" id="kb-go">Perguntar</button></div>
      <div class="kb-chips">${ex.map((e) => `<button data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div><div id="kb-ans"></div>
      <small style="color:var(--text-muted)">As respostas são trechos reais do SOP e dos manuais, com as fotos do passo a passo. O G.ia não inventa: se não achar, registra a pergunta para o gestor completar a base.</small>`;
    const go = () => ask($('kb-q').value);
    $('kb-go').onclick = go; $('kb-q').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    body.querySelectorAll('[data-ex]').forEach((b) => { b.onclick = () => { $('kb-q').value = b.dataset.ex; go(); }; });
    if (S.answer) showAnswer();
  }
  function ask(q) {
    q = String(q || '').trim(); if (!q) return; const res = search(q, 4);
    S.answer = { q, res, weak: !res.length || res[0].hit < Math.min(2, [...new Set(toks(q))].length) };
    if (S.answer.weak) { try { const u = user() || {}; F().fbSet && F().fbSet(`giaKbGaps/${Date.now()}`, { q: q.slice(0, 200), by: u.id || '', at: new Date().toISOString() }); } catch (_) {} }
    showAnswer();
  }
  function showAnswer() {
    const box = $('kb-ans'); if (!box || !S.answer) return; const a = S.answer;
    if (!a.res.length) { box.innerHTML = `<div class="kb-card old"><b>Não encontrei isso no SOP.</b><br>Registrei sua pergunta para o gestor completar a base. Tente com outras palavras (ex.: "descarregamento", "lacre", "divergência").</div>`; return; }
    box.innerHTML = (a.weak ? `<div class="kb-card old">Não tenho certeza — estes são os trechos mais próximos. Registrei a pergunta para o gestor revisar.</div>` : '') +
      a.res.map((r, i) => { const d = S.kb.docs[r.c.doc]; const ex = excerpt(r.c.text, a.q);
        return `<div class="kb-card ${r.obsolete ? 'old' : ''}"><div class="kb-path">${i === 0 ? '✅ Melhor resposta · ' : ''}${esc(r.c.path)} ${sourceBadge(d)}</div><div class="kb-text">${paras(ex)}</div>${imgs(r.c)}
          <details style="margin-top:6px"><summary style="cursor:pointer;color:var(--text-muted);font-size:12px">Ler a seção completa</summary><div class="kb-text">${paras(String(r.c.text).split(/\n+/))}</div></details>
          <div class="kb-fb">Isso respondeu? <button data-fb="up" data-id="${esc(r.c.id)}">👍</button><button data-fb="down" data-id="${esc(r.c.id)}">👎</button></div></div>`; }).join('');
    hydrateImages(box); bindZoom(box);
    box.querySelectorAll('[data-fb]').forEach((b) => { b.onclick = async () => { const id = b.dataset.id, up = b.dataset.fb === 'up'; const cur = S.boost[id] || { up: 0, down: 0 }; cur[up ? 'up' : 'down'] = (cur[up ? 'up' : 'down'] || 0) + 1; S.boost[id] = cur; try { await F().fbSet(`giaKbBoost/${id}`, cur); } catch (_) {} b.parentElement.textContent = 'Obrigado! O G.ia aprendeu com isso.'; }; });
  }
  function bindZoom(root) {
    root.querySelectorAll('.kb-img img').forEach((im) => { im.onclick = () => { const z = doc.createElement('div'); z.className = 'kb-zoom'; z.innerHTML = `<img src="${im.src}">`; z.onclick = () => z.remove(); doc.body.appendChild(z); }; });
  }

  /* ---------- trilha de estudo ---------- */
  const progKey = () => `gia_estudo_${(user() || {}).id || 'anon'}`;
  function loadProg() { try { return JSON.parse(localStorage.getItem(progKey()) || '{}'); } catch (_) { return {}; } }
  function saveProg(p) { try { localStorage.setItem(progKey(), JSON.stringify(p)); } catch (_) {} }
  function renderStudy(body) {
    if (!S.kb) { body.innerHTML = '<p>Base ainda não carregada.</p>'; return; }
    const prog = loadProg(); const order = Object.keys(S.kb.docs).filter((d) => docOps(d) === curOps()).sort((a, b) => (S.kb.docs[a].obsolete ? 1 : 0) - (S.kb.docs[b].obsolete ? 1 : 0));
    body.innerHTML = order.map((d) => {
      const cs = S.kb.chunks.filter((c) => c.doc === d); const done = cs.filter((c) => prog[c.id]).length; const pct = Math.round(done / Math.max(1, cs.length) * 100);
      return `<div style="margin-bottom:18px"><h4 style="margin:0">${esc(S.kb.docs[d].title)} ${sourceBadge(S.kb.docs[d])}</h4><div class="kb-prog"><i style="width:${pct}%"></i></div><small style="color:var(--text-muted)">${done}/${cs.length} seções estudadas (${pct}%)</small>
        ${cs.map((c) => `<details class="kb-sec" data-id="${esc(c.id)}"><summary>${prog[c.id] ? '✅ ' : ''}${esc(c.path)}</summary><div class="in"><div class="kb-text">${paras(String(c.text).split(/\n+/))}</div>${imgs(c)}<div style="margin-top:8px"><button class="btn btn-secondary btn-sm" data-done="${esc(c.id)}">${prog[c.id] ? 'Desmarcar' : 'Marcar como estudado'}</button></div></div></details>`).join('')}</div>`;
    }).join('');
    body.querySelectorAll('details.kb-sec').forEach((d) => { d.addEventListener('toggle', () => { if (d.open) { hydrateImages(d); bindZoom(d); } }); });
    body.querySelectorAll('[data-done]').forEach((b) => { b.onclick = () => { const p = loadProg(); if (p[b.dataset.done]) delete p[b.dataset.done]; else p[b.dataset.done] = 1; saveProg(p); renderStudy(body); }; });
  }

  /* ---------- quiz do glossário ---------- */
  function newQuiz() {
    const g = (S.kb && S.kb.glossary || []).filter((x) => x.t && x.d && docOps(x.doc) === curOps() && !(S.kb.docs[x.doc] || {}).obsolete); const pool = g.length >= 4 ? g : (S.kb ? S.kb.glossary.filter((x) => docOps(x.doc) === curOps()) : []);
    const sh = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    const qs = sh(pool).slice(0, Math.min(6, pool.length)).map((it) => ({ t: it.t, d: it.d, opts: sh([it.d, ...sh(pool.filter((x) => x.d !== it.d)).slice(0, 3).map((x) => x.d)]) }));
    S.quiz = { qs, i: 0, score: 0, done: false, picked: null };
  }
  function renderQuiz(body) {
    if (!S.kb || !(S.kb.glossary || []).length) { body.innerHTML = '<p>O SOP desta operação ainda não tem glossário para o quiz.</p>'; return; }
    if (!S.quiz) newQuiz(); const z = S.quiz;
    if (z.done) { body.innerHTML = `<h3>Resultado: ${z.score} de ${z.qs.length}</h3><p>${z.score === z.qs.length ? 'Perfeito! 🎉' : 'Revise a trilha de estudo e tente de novo.'}</p><button class="btn btn-primary" id="kb-again">Novo quiz</button>`; $('kb-again').onclick = () => { newQuiz(); renderQuiz(body); }; return; }
    const q = z.qs[z.i];
    body.innerHTML = `<div class="kb-q"><small>Pergunta ${z.i + 1} de ${z.qs.length}</small><h4>O que significa <b>${esc(q.t)}</b>?</h4>${q.opts.map((o, k) => `<button class="opt ${z.picked == null ? '' : (o === q.d ? 'good' : (k === z.picked ? 'bad' : ''))}" data-k="${k}">${esc(o)}</button>`).join('')}${z.picked != null ? '<button class="btn btn-primary" id="kb-next">Próxima</button>' : ''}</div>`;
    body.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { if (z.picked != null) return; z.picked = Number(b.dataset.k); if (q.opts[z.picked] === q.d) z.score++; renderQuiz(body); }; });
    const n = $('kb-next'); if (n) n.onclick = () => { z.i++; z.picked = null; if (z.i >= z.qs.length) z.done = true; renderQuiz(body); };
  }

  /* ---------- administração: importar base + perguntas sem resposta ---------- */
  function renderAdmin(body) {
    body.innerHTML = `<p style="font-size:13px">Importe os dois arquivos gerados para o G.ia: <b>kb_text.json</b> (textos) e <b>kb_img.json</b> (fotos). Isso grava no Firebase (giaKb / giaKbImg). Documentos internos: importe somente quando as regras de segurança do banco estiverem fechadas.</p>
      <div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label>Textos <input type="file" id="kb-f1" accept=".json"></label><label>Fotos <input type="file" id="kb-f2" accept=".json"></label><button class="btn btn-primary btn-sm" id="kb-imp">Importar</button></div>
      <div id="kb-imp-msg" style="margin:8px 0;font-size:13px"></div><h4>Perguntas sem resposta (para completar a base)</h4><div id="kb-gaps">carregando…</div>`;
    $('kb-imp').onclick = importKb;
    F().fbGet('giaKbGaps').then((g) => { const arr = Object.entries(g || {}).sort((a, b) => b[0] - a[0]).slice(0, 30); $('kb-gaps') && ($('kb-gaps').innerHTML = arr.length ? `<ul>${arr.map(([, v]) => `<li>${esc(v.q)} <small style="color:var(--text-muted)">· ${esc(v.by)} · ${esc((v.at || '').slice(0, 10))}</small></li>`).join('')}</ul>` : '<small>Nenhuma por enquanto.</small>'); }).catch(() => {});
  }
  const readJson = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { try { res(JSON.parse(r.result)); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsText(file); });
  async function importKb() {
    const m = $('kb-imp-msg'); const f1 = $('kb-f1').files[0], f2 = $('kb-f2').files[0];
    if (!f1) { m.textContent = 'Escolha o kb_text.json.'; return; }
    try {
      m.textContent = 'Lendo textos…'; const t = await readJson(f1); await F().fbSet('giaKb/text', t);
      if (f2) { const im = await readJson(f2); const keys = Object.keys(im.images || {}); for (let i = 0; i < keys.length; i++) { await F().fbSet(`giaKbImg/${keys[i]}`, im.images[keys[i]]); m.textContent = `Enviando fotos ${i + 1}/${keys.length}…`; } }
      S.kb = null; S.idx = null; S.img = {}; await load(true); m.textContent = `Importado: ${S.kb ? S.kb.chunks.length : 0} seções.`; paint();
    } catch (e) { m.textContent = 'Falhou: ' + String(e.message || e); }
  }

  /* ---------- tela ---------- */
  function paint() {
    const root = $('kb-root'); if (!root) return; css(); root.innerHTML = header();
    root.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { S.tab = b.dataset.t; paint(); }; });
    const sel = $('kb-ops'); if (sel) sel.onchange = () => { S.ops = sel.value; S.answer = null; S.quiz = null; paint(); };
    const body = $('kb-body');
    if (S.loading) { body.innerHTML = '<p>Carregando a base de conhecimento…</p>'; return; }
    if (!S.kb && S.tab !== 'admin') { body.innerHTML = `<div class="kb-card old"><b>A base de conhecimento ainda não foi importada.</b><br>${isManager() ? 'Abra a aba "Base de conhecimento" e importe os arquivos kb_text.json e kb_img.json.' : 'Peça ao gestor para importar a base.'}${S.err ? `<br><small>${esc(S.err)}</small>` : ''}</div>`; return; }
    ({ ask: renderAsk, study: renderStudy, quiz: renderQuiz, admin: renderAdmin }[S.tab] || renderAsk)(body);
  }
  async function render() { const root = $('kb-root'); if (!root) return; if (!S.kb && !S.loading) { await load(); } paint(); }
  global.GIA_KB = { render, search, toks, norm, buildIndex, _S: S, ask, load, version: '1.0' };
})(window);
