/* G.ia — barra de dúvidas do processo, nas mesas e nos 4 módulos. Responde com trechos do SOP (gia-estudos.js, sem inventar) e com as
 * respostas que a gestão adicionou, sempre com o nome de quem escreveu.
 * Nas mesas: o que ficou sem resposta vai para o líder e o Parcel, e a resposta volta para a mesa.
 *   giaFm/duvidas/<dia>/<nº do OPS>/<id> {q, ops, nome, mesa, at, sop (trecho que respondeu), resp:{texto, nome, ops, at}, vista}
 * Líder do LM e Parcel veem tudo em Estudos, aba "Dúvidas das mesas".
 * Nos módulos: administrador e gestor adicionam a resposta que falta ou mandam para o administrador; os outros cargos só mandam.
 *   giaKb/respostas/<id> {q, texto, ops: LM|FM, hub, por:{nome, ops}, at, editada:{nome, ops, at}, tirada:{nome, ops, at}}
 *   giaKb/pedidos/<id>   {q, ops: LM|FM, hub, por, at}: a lista do administrador (Estudos, aba "Respostas do G.ia")
 * Usado por mesa.html (mesa) e pelo index.html (líder). Só OPS, nome, mesa e hora; texto com BR, telefone, CEP ou documento não é enviado. */
(function (global) {
  'use strict';
  const doc = global.document, $ = (id) => doc.getElementById(id), TZ = 'America/Campo_Grande';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const diaDe = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
  const dias = () => [diaDe(Date.now()), diaDe(Date.now() - 86400000)];      // a operação vira a noite: hoje e ontem
  const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const dadoPessoal = (t) => /\d(?:[\s.\-/()]*\d){6,}/.test(t) || /@\w/.test(t);
  const NAO_ENVIAR = 'Tire o número ou contato do texto. Aqui não vai BR, telefone, CEP nem documento.';
  /* sem internet o Firebase espera calado: vira erro em 15 s. A gravação continua na fila e sai quando a conexão voltar */
  const prazo = (p) => Promise.race([p, new Promise((_, erro) => setTimeout(() => erro(new Error('sem internet')), 15000))]);
  /* uma leitura ao vivo por dia; troca sozinha na virada */
  function ouvirDias(banco, caminho, mudou, falhou) {
    let chave = '', off = [];
    const parar = () => { off.forEach((f) => f()); off = []; chave = ''; };
    return { parar, ligar() {
      const ds = dias(); if (chave === ds[0]) return; parar(); chave = ds[0]; const v = {};
      off = ds.map((d) => { const r = banco.ref(caminho(d)), h = (s) => { v[d] = s.val() || {}; mudou(v); }; r.on('value', h, falhou); return () => r.off('value', h); });
    } };
  }
  function estilo() {
    if ($('dv-css')) return; const s = doc.createElement('style'); s.id = 'dv-css';
    s.textContent = `
    .dv-l{display:flex;gap:8px;flex-wrap:wrap}.dv-l input{flex:1;min-width:200px;font-size:16px}
    .dv-c{border:1px solid rgba(186,230,253,.2);border-left:4px solid #38bdf8;border-radius:12px;padding:12px 14px;margin-top:10px;background:rgba(255,255,255,.03);font-size:15px;line-height:1.5}
    .dv-c.ok{border-left-color:#10b981}.dv-c.am{border-left-color:#f59e0b}.dv-p{margin:8px 0 8px 22px}.dv-p li{margin:5px 0}#dv-abrir{display:flex;align-items:center;gap:10px;text-align:left;cursor:text;color:#94a3b8;font-size:16px}.dv-c small{color:#94a3b8;display:block}.dv-c p{margin:4px 0}.dv-c .btn{margin:8px 8px 0 0}.dv-c img{max-width:100%;max-height:240px;border-radius:10px;margin:8px 8px 0 0}
    #dv-bipe{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:99999;width:min(680px,94vw);padding:18px 20px;border-radius:14px;background:#7f1d1d;border:2px solid #ef4444;color:#fff;font-size:18px;font-weight:700;line-height:1.4}
    #dv-pilula{position:fixed;right:16px;bottom:16px;z-index:9000;border:1px solid #f59e0b;background:#3a2c12;color:#fff;border-radius:999px;padding:11px 18px;font-size:15px;font-weight:700;cursor:pointer}
    #gia-barra{margin-bottom:16px}#gia-barra h2{display:none}#gia-barra #dv-abrir{border-radius:14px;padding:12px 16px;font-size:15px}#gia-barra[hidden],#dv-f[hidden],#dv-abrir[hidden]{display:none!important}.dv-n{color:#94a3b8;font-size:12px;display:block;margin-top:6px}
    @media(max-width:820px){#dv-pilula{bottom:88px}}
    #gia-barra textarea,#dv-banco textarea,#dv-lista textarea{width:100%;min-height:64px;margin-top:8px;font-size:15px}`;
    doc.head.appendChild(s);
  }

  const temBR = (t) => /\bBR[\s\-]*\d{3,}/i.test(t);
  const doHub = (n) => String(n || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const passos = (l) => (l.length > 1 ? `<ol class="dv-p">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p class="dv-p">${esc(l[0] || '')}</p>`);
  const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const data = (ms) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' });

  /* ================= A BARRA: uma peça só, nas mesas e nos módulos =================
   * cx: { carregar(), op() -> LM|FM, confirme, naoRespondeu (texto do botão), semResposta(q), respondeu(q, r), bipe() } */
  function barra(el, cx) {
    const SO_PROCESSO = '<div class="dv-c am">Aqui é só para dúvidas do processo. BR não é pesquisado nem enviado.</div>';
    let ocioso = 0, fotos = [], atual = null, vez = 0; estilo();
    el.innerHTML = `<h2>Alguma dúvida sobre o processo?</h2>
      <button type="button" class="form-control" id="dv-abrir"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/></svg>${cx.rotulo || 'Escreva a sua dúvida'}</button>
      <form id="dv-f" hidden><div class="dv-l"><input id="dv-q" class="form-control" maxlength="200" autocomplete="off" placeholder="Ex.: como expedir um pacote" aria-label="Alguma dúvida sobre o processo?"><button class="btn btn-primary">Perguntar</button><button type="button" class="btn btn-secondary" id="dv-fechar">Fechar</button></div><small class="dv-n">Pode escrever do seu jeito. Não pesquisa BR nem dado de cliente.</small></form>
      <div id="dv-r" aria-live="polite"></div>`;
    const campo = $('dv-q'), saida = (h) => { vez++; $('dv-r').innerHTML = h; };
    /* o campo nunca fica esperando: abre só no clique e solta o foco depois da pergunta, ao parar de digitar ou ao trocar de janela */
    function fechar() { clearTimeout(ocioso); campo.value = ''; campo.blur(); $('dv-f').hidden = true; $('dv-abrir').hidden = false; }
    const conta = () => { clearTimeout(ocioso); ocioso = setTimeout(fechar, 20000); };
    $('dv-abrir').onclick = () => { saida(''); $('dv-f').hidden = false; $('dv-abrir').hidden = true; campo.focus(); conta(); cx.carregar().catch(() => {}); };
    $('dv-fechar').onclick = () => { fechar(); saida(''); };
    global.addEventListener('blur', () => campo.blur());
    campo.oninput = () => { conta(); if (!/\bBR\d{8,}/i.test(campo.value)) return; if (cx.bipe) cx.bipe(); else { fechar(); saida(SO_PROCESSO); } };
    $('dv-f').onsubmit = async (ev) => {
      ev.preventDefault(); const q = campo.value.trim().replace(/\s+/g, ' ');
      if (q.length < 6) { saida('<div class="dv-c am">Escreva a pergunta com mais palavras.</div>'); return; }
      if (temBR(q)) { campo.value = ''; saida(SO_PROCESSO); return; }
      if (dadoPessoal(q)) { saida(`<div class="dv-c am">${NAO_ENVIAR}</div>`); return; }
      fechar(); saida('<div class="dv-c">Procurando a resposta…</div>'); const minha = vez; let r = null;
      try { await cx.carregar(); if (vez !== minha) return; r = global.GIA_KB.responder(q, cx.op()); } catch (_) { if (vez === minha) saida('<div class="dv-c am">Não consegui responder agora. Confira a internet e pergunte de novo.</div>'); return; }
      atual = { q, r }; if (!r.certo) { await cx.semResposta(q); return; }
      const c = r.trechos[0]; fotos = [...new Set(c.img || [])].slice(0, 3);
      saida(`<div class="dv-c ok"><small>Você perguntou: ${esc(q)}</small>${passos(c.linhas)}${c.de ? `<small>Resposta de ${esc(c.de.nome || c.de.ops)} (${esc(c.de.ops)}), ${data(c.de.at)}. Não é do SOP oficial.</small>` : ''}${c.obsoleto ? `<small>Essa instrução é antiga. ${cx.confirme}</small>` : ''}<div id="dv-fotos"></div>
        ${c.todas.length > c.linhas.length ? '<button class="btn btn-secondary btn-sm" data-dv="tudo">Ver tudo</button>' : ''}${fotos.length ? '<button class="btn btn-secondary btn-sm" data-dv="fotos">Ver fotos</button>' : ''}<button class="btn btn-secondary btn-sm" data-dv="nao">${cx.naoRespondeu}</button><button class="btn btn-success btn-sm" data-dv="ok">Entendi</button></div>`);
      if (cx.respondeu) cx.respondeu(q, r);
    };
    $('dv-r').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-dv]'); if (!b) return; const a = b.dataset.dv;
      if (a === 'ok') saida('');
      else if (a === 'nao') { b.disabled = true; await cx.semResposta(atual.q); }
      else if (a === 'tudo') { b.remove(); $('dv-r').querySelector('.dv-p').outerHTML = passos(atual.r.trechos[0].todas); }
      else { b.remove(); for (const k of fotos) { try { const v = await global.GIA_FM.fbGet('giaKbImg/' + k); if (v && $('dv-fotos')) { const i = doc.createElement('img'); i.src = 'data:image/jpeg;base64,' + v; i.alt = 'Foto do SOP'; $('dv-fotos').appendChild(i); } } catch (_) {} } }
    });
    return { fechar, saida };
  }
  /* respostas adicionadas pela gestão: lista pequena, relida no máximo a cada 5 min. Cada hub usa as suas (hub vazio = lê todas) */
  let lidaEm = 0;
  async function lerRespostas(hub, ja) {
    if (!ja && Date.now() - lidaEm < 300000) return;
    const v = (await global.GIA_FM.fbGet('giaKb/respostas')) || {}, h = doHub(hub);
    global.GIA_KB._S.extra = Object.fromEntries(Object.entries(v).filter(([, x]) => x && (!h || !x.hub || doHub(x.hub) === h))); lidaEm = Date.now();
  }

  /* ================= MESA ================= */
  function mesa(cx) {      // cx: { banco(), quem() -> {ops, d, nome, mesa} ou null, som(n) }
    let dono = '', ouvinte = null, minhas = [], kb = null, avisadas = {}, ultEnvio = 0;
    $('duvida').innerHTML = '<div id="dv-b"></div><div id="dv-m" aria-live="polite"></div>';
    const { fechar, saida } = barra($('dv-b'), { carregar, op: () => 'LM', confirme: 'Confirme com o líder.', naoRespondeu: 'Não respondeu, perguntar ao líder', bipe, semResposta: enviar,
      respondeu: (q, r) => { const t = r.trechos[0]; gravar(q, { sop: t.de ? `resposta de ${t.de.nome || t.de.ops}` : t.path }).catch(() => {}); } });      // o líder também vê quem perguntou

    /* ---- bipe no lugar errado: o leitor digita na janela que está em foco. Se cair aqui, não vira pergunta e a pessoa é avisada ---- */
    let rajada = '', ultTecla = 0, fimRajada = 0;
    function bipe() {
      rajada = ''; clearTimeout(fimRajada); fechar();
      let a = $('dv-bipe'); if (!a) { a = doc.createElement('div'); a.id = 'dv-bipe'; a.setAttribute('role', 'alert'); doc.body.appendChild(a); }
      a.textContent = 'O bipe caiu no G.ia e NÃO entrou na conferência. Clique na tela do SPX e bipe de novo.'; cx.som(); clearTimeout(a.t); a.t = setTimeout(() => a.remove(), 10000);
    }
    const ehBipe = (t) => t.length >= 8 && (t.match(/\d/g) || []).length >= 6;
    doc.addEventListener('keydown', (e) => {
      if (!cx.quem()) return; const agora = Date.now(); if (agora - ultTecla > 80) rajada = ''; ultTecla = agora; clearTimeout(fimRajada);
      if (e.key === 'Enter' || e.key === 'Tab') { if (ehBipe(rajada)) { e.preventDefault(); e.stopPropagation(); bipe(); } rajada = ''; return; }
      if (e.key.length === 1) { rajada += e.key; if (ehBipe(rajada)) fimRajada = setTimeout(bipe, 150); }      // leitor sem Enter no fim
    }, true);

    /* ---- SOP: baixa só na primeira pergunta e guarda no PC; depois confere só a versão ---- */
    async function carregar() {
      if (!global.GIA_FM) global.GIA_FM = { fbGet: async (p) => (await prazo(cx.banco().ref(p).once('value'))).val(), fbSet: (p, v) => prazo(cx.banco().ref(p).set(v)) };
      if (!kb) {
        global.currentUser = { id: 'mesa', role: 'MESA', opsAccess: 'LM' };      // a mesa é do LM: nunca responde com o SOP do FM
        if (!global.GIA_KB) await new Promise((ok, erro) => { const s = doc.createElement('script'); s.src = 'gia-estudos.js?v=11'; s.onload = ok; s.onerror = () => { s.remove(); erro(new Error('sem internet')); }; doc.head.appendChild(s); });
        const CH = 'GIA_SOP_LM', v = await global.GIA_FM.fbGet('giaKb/text/version'); let g = null;
        try { g = JSON.parse(localStorage.getItem(CH) || 'null'); } catch (_) {}
        if (!v || !g || g.version !== v) {
          const t = await global.GIA_FM.fbGet('giaKb/text'), docs = {}; Object.entries((t && t.docs) || {}).forEach(([k, d]) => { if (d && d.ops === 'LM') docs[k] = d; });
          g = { version: v || '', docs, chunks: Object.values((t && t.chunks) || {}).filter((c) => c && docs[c.doc]), glossary: [] };
          try { localStorage.setItem(CH, JSON.stringify(g)); } catch (_) {}
        }
        global.GIA_KB._S.kb = g; kb = g;
      }
      try { await lerRespostas('LM Hub_MS_Campo Grande'); } catch (_) {}      // sem elas, o SOP ainda responde
    }
    function gravar(q, mais) {
      const u = cx.quem(), at = Date.now(), id = novoId();
      return prazo(cx.banco().ref(`giaFm/duvidas/${diaDe(at)}/${u.d}/${id}`).set({ q, ops: u.ops, nome: u.nome || '', mesa: u.mesa, at, ...mais }));
    }
    async function enviar(q) {
      const u = cx.quem(); if (!u) return;
      if (minhas.some((x) => !x.resp && x.q.toLowerCase() === q.toLowerCase())) { saida('<div class="dv-c am">Essa pergunta já foi enviada. Aguarde a resposta.</div>'); return; }
      if (Date.now() - ultEnvio < 15000) { saida('<div class="dv-c am">Espere alguns segundos para enviar outra pergunta.</div>'); return; }
      ultEnvio = Date.now(); saida('<div class="dv-c">Enviando ao líder e ao Parcel…</div>');
      try { await gravar(q); saida('<div class="dv-c">Ainda não tenho essa resposta. Mandei a pergunta para o líder e o Parcel. A resposta aparece aqui.</div>'); }
      catch (e) { saida(`<div class="dv-c am">${/sem internet/.test(e.message) ? 'Sem internet agora. Deixe a página aberta: a pergunta sai sozinha quando a conexão voltar.' : 'A pergunta NÃO foi enviada: o banco recusou. Chame o líder.'}</div>`); }
    }
    /* ---- respostas que voltam ---- */
    function pintar(v) {
      minhas = Object.keys(v).flatMap((d) => Object.entries(v[d]).map(([id, x]) => ({ ...x, id, d }))).filter((x) => x.q && !x.sop && !x.vista).sort((a, b) => b.at - a.at);
      $('dv-m').innerHTML = minhas.map((x) => (x.resp ? `<div class="dv-c ok"><small>Você perguntou às ${hora(x.at)}: ${esc(x.q)}</small><p><b>${esc(x.resp.texto)}</b></p><small>Resposta de ${esc(x.resp.nome || x.resp.ops)} (${esc(x.resp.ops)}), ${hora(x.resp.at)}</small><button class="btn btn-success btn-sm" data-vi="${esc(x.d + '/' + dono + '/' + x.id)}">Entendi</button></div>`
        : `<div class="dv-c am"><small>Enviada às ${hora(x.at)}</small><p>${esc(x.q)}</p><small>Aguardando o líder ou o Parcel.</small></div>`)).join('');
      const novas = minhas.filter((x) => x.resp && !avisadas[x.id]); if (novas.length) { novas.forEach((x) => { avisadas[x.id] = 1; }); saida(''); cx.som(1); }
    }
    $('dv-m').onclick = (ev) => { const b = ev.target.closest('[data-vi]'); if (!b) return; b.disabled = true; cx.banco().ref('giaFm/duvidas/' + b.dataset.vi + '/vista').set(true).catch(() => { b.disabled = false; }); };
    return function atualiza() {      // chamado pela mesa a cada mudança de tela: só age quando muda a pessoa ou o dia
      const u = cx.quem(), d = u ? u.d : '';
      if (d !== dono) { if (ouvinte) ouvinte.parar(); ouvinte = null; dono = d; minhas = []; avisadas = {}; saida(''); $('dv-m').innerHTML = ''; fechar(); }
      if (d && cx.banco()) { if (!ouvinte) ouvinte = ouvirDias(cx.banco(), (dia) => `giaFm/duvidas/${dia}/${d}`, pintar, () => {}); ouvinte.ligar(); }
    };
  }

  /* ================= LÍDER E PARCEL (dentro do G.ia) ================= */
  function lider() {
    const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
    function recebe(u) {      // líder do LM, Parcel e o administrador
      if (!u || !u.cloud) return false; const r = String(u.role || '').toUpperCase(); if (r === 'ADMIN') return true;
      const ops = String(u.opsAccess || ''); if (doHub(u.hubName) !== 'lmhubmscampogrande' || (ops && !/LM/.test(ops))) return false;
      return r === 'LIDER' || r === 'SUPERVISOR' || Boolean(u.acesso && u.acesso.funcao === 'PARCEL');
    }
    let dono = '', ouvinte = null, lista = [], vistas = null, erro = '', ligando = false;
    let outroDia = '', antigas = [];
    const abertas = () => lista.filter((x) => !x.feita);
    function pilula() {
      let b = $('dv-pilula'); const n = abertas().length, m = pedidos.length;
      if (!dono || !(n + m)) { if (b) b.remove(); return; }
      if (!b) { estilo(); b = doc.createElement('button'); b.id = 'dv-pilula'; b.type = 'button'; b.onclick = ir; doc.body.appendChild(b); }
      b.textContent = n ? `${n} dúvida${n > 1 ? 's' : ''} das mesas sem resposta` : `${m} pergunta${m > 1 ? 's' : ''} para colocar no banco`;
    }
    function mudou(v) {
      erro = ''; lista = montar(v);
      const ids = abertas().map((x) => x.id); if (vistas && ids.some((i) => !vistas.has(i))) tocar(); vistas = new Set([...(vistas || []), ...ids]);
      pilula(); if ($('dv-lista') && !outroDia) desenha();
    }
    function tocar() { try { const A = global.AudioContext || global.webkitAudioContext, c = tocar.c = tocar.c || new A(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 740; g.gain.setValueAtTime(0.2, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.3); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.32); } catch (_) {} }
    /* as perguntas moram em Estudos, no módulo Produtividade; o botão flutuante só leva até lá */
    function ir() { global.openView('view-estudos', 'Estudos & Assistente G.ia', doc.querySelector('[data-fm-view="view-estudos"]')); if (global.GIA_KB) { global.GIA_KB._S.tab = abertas().length ? 'duv' : 'resp'; global.GIA_KB.render(); } }
    function painel(el) {
      estilo(); outroDia = '';
      el.innerHTML = `<p style="font-size:13px;color:#94a3b8">O que as mesas perguntaram. Quando o SOP não responde, a sua resposta aparece na mesa de quem perguntou.</p><div class="dv-l" style="align-items:center;margin-top:8px"><label for="dv-dia" style="font-size:13px">Ver outro dia</label><input type="date" id="dv-dia" class="form-control" style="flex:0 1 180px;min-width:0" max="${diaDe(Date.now())}"></div><div id="dv-lista"></div>`;
      el.onclick = clique; $('dv-dia').onchange = (e) => verDia(e.target.value); desenha();
    }
    async function verDia(d) {
      outroDia = d && !dias().includes(d) ? d : ''; antigas = []; if (!outroDia) { desenha(); return; }
      $('dv-lista').innerHTML = '<p>Lendo…</p>';
      try { const v = (await prazo((await global.GIA_FM.fb()).ref('giaFm/duvidas/' + d).once('value'))).val(); if (outroDia !== d) return; antigas = montar({ [d]: v || {} }); desenha(); }
      catch (_) { if (outroDia === d && $('dv-lista')) $('dv-lista').innerHTML = '<div class="dv-c am">Não consegui ler esse dia agora. Tente de novo.</div>'; }
    }
    /* sem resposta primeiro, a mais antiga em cima; depois as resolvidas, da mais nova para a mais velha */
    const montar = (v) => Object.keys(v).flatMap((d) => Object.keys(v[d]).flatMap((o) => Object.entries(v[d][o] || {}).map(([id, x]) => ({ ...x, id, cam: `${d}/${o}/${id}`, feita: Boolean(x.resp || x.sop) })))).filter((x) => x.q).sort((a, b) => a.feita - b.feita || (a.feita ? b.at - a.at : a.at - b.at));
    function desenha() {
      const l = $('dv-lista'), ls = outroDia ? antigas : lista, data = (ms) => (outroDia || diaDe(ms) !== diaDe(Date.now()) ? new Date(ms).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }) + ' ' : '') + hora(ms); if (!l) return; const rasc = {}, foco = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.tx : ''; l.querySelectorAll('textarea').forEach((t) => { rasc[t.dataset.tx] = t.value; });
      l.innerHTML = (erro ? `<div class="dv-c am">${esc(erro)}</div>` : '') + (ls.map((x) => `<div class="dv-c ${x.feita ? 'ok' : 'am'}"><small>${esc(x.mesa)} · ${esc(x.nome || '—')} (${esc(x.ops)}) · ${data(x.at)}</small><p><b>${esc(x.q)}</b></p>${x.sop ? `<small>Respondida pelo SOP: ${esc(x.sop)}</small>` : x.resp ? `<p>${esc(x.resp.texto)}</p><small>${esc(x.resp.nome || x.resp.ops)} (${esc(x.resp.ops)}), ${hora(x.resp.at)}${x.vista ? ' · lida' : ''}</small>` : `<textarea class="form-control" maxlength="600" data-tx="${esc(x.cam)}" placeholder="Escreva a resposta"></textarea><button class="btn btn-primary btn-sm" data-re="${esc(x.cam)}">Responder</button><small data-ms="${esc(x.cam)}"></small>`}</div>`).join('') || `<p style="margin-top:10px">${outroDia ? 'Nenhuma pergunta nesse dia.' : dono ? (vistas ? 'Nenhuma pergunta hoje.' : 'Lendo as perguntas…') : '—'}</p>`);
      l.querySelectorAll('textarea').forEach((t) => { if (rasc[t.dataset.tx]) t.value = rasc[t.dataset.tx]; if (t.dataset.tx === foco) t.focus(); });      // chegou pergunta nova: não perde o que estava escrevendo
    }
    async function clique(ev) {
      const b = ev.target.closest('[data-re]'); if (!b) return; const cam = b.dataset.re, cx = b.parentNode, t = cx.querySelector('textarea').value.trim(), ms = cx.querySelector('[data-ms]'), u = pessoa();
      if (t.length < 2) { ms.textContent = 'Escreva a resposta.'; return; } if (dadoPessoal(t)) { ms.textContent = NAO_ENVIAR; return; }
      b.disabled = true; ms.textContent = 'Enviando…'; const dia = outroDia;
      try {
        const db = await global.GIA_FM.fb(), r = await prazo(db.ref(`giaFm/duvidas/${cam}/resp`).transaction((v) => (v ? undefined : { texto: t, nome: u.name || '', ops: String(u.id || ''), at: Date.now() })));      // dois respondendo juntos: vale o primeiro
        if (!r.committed) ms.textContent = 'Outra pessoa já respondeu.'; else if (dia) verDia(dia);
      } catch (e) { b.disabled = false; ms.textContent = /sem internet/.test(e.message) ? 'Sem internet agora. Deixe a página aberta: a resposta sai quando a conexão voltar.' : 'O banco recusou a resposta.'; }
    }
    /* ---- a barra dentro dos módulos: responde LM ou FM conforme a tela aberta e a operação da pessoa ---- */
    const papel = () => String((pessoa() || {}).role || '').toUpperCase(), ensina = () => ['ADMIN', 'GESTOR'].includes(papel());
    const usaBarra = () => { const u = pessoa(), s = $('app-shell'); return Boolean(u && u.cloud && ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR', 'ANALISTA'].includes(papel()) && !(s && s.classList.contains('mesa-only'))); };
    function moduloAberto() { const v = doc.querySelector('.content-scroll > .view-section.active'), M = global.GIA_MODULOS, t = v && M && M.TELAS.find((x) => x[0] === v.id); return t && M.MODULOS[t[2]] ? t[2] : ''; }
    function opAtual() {
      const m = moduloAberto() === 'FM' ? 'FM' : 'LM', tem = papel() === 'ADMIN' ? [] : ['LM', 'FM'].filter((x) => String((pessoa() || {}).opsAccess || '').toUpperCase().includes(x));
      return !tem.length || tem.includes(m) ? m : tem[0];
    }
    const meuHub = () => (papel() === 'ADMIN' ? '' : (pessoa() || {}).hubName || '');
    let peca = null, opBarra = '', oferta = null;
    function barraNosModulos() {
      const casa = doc.querySelector('.content-scroll'); let el = $('gia-barra'); if (!casa) return;
      const op = usaBarra() && moduloAberto() ? opAtual() : '';
      if (!el) {
        if (!op) return; el = doc.createElement('section'); el.id = 'gia-barra'; casa.insertBefore(el, casa.firstChild);
        peca = barra(el, { rotulo: 'Alguma dúvida sobre o processo?', op: opAtual, confirme: 'Confirme antes de usar.', naoRespondeu: 'Não respondeu', semResposta: oferecer, carregar: async () => {
          if (!global.GIA_KB._S.kb) { await global.GIA_KB.load(); if (global.GIA_KB._S.err || global.GIA_KB._S.loading) throw new Error('sem leitura'); }
          await lerRespostas(meuHub());
        } });
        el.addEventListener('click', cliqueOferta);
      }
      if (op !== opBarra) { opBarra = op; el.hidden = !op; peca.fechar(); peca.saida(''); }      // mudou de LM para FM: a resposta que estava na tela não vale mais
    }
    /* sem resposta: a gestão pode ensinar o G.ia; os outros mandam para o administrador */
    function oferecer(q) {
      oferta = { q, op: opAtual() };
      peca.saida(`<div class="dv-c am"><small>Você perguntou: ${esc(q)}</small><p><b>Ainda não tenho isso no meu banco de dados.</b></p><p>${ensina() ? 'Quer adicionar a resposta ou enviar para o administrador colocar?' : 'Quer enviar para o administrador colocar?'} Da próxima vez eu já respondo.</p>
        ${ensina() ? '<button class="btn btn-primary btn-sm" data-of="abrir">Adicionar resposta</button>' : ''}<button class="btn btn-secondary btn-sm" data-of="admin">Enviar ao administrador</button><button class="btn btn-secondary btn-sm" data-dv="ok">Agora não</button><small id="dv-ms"></small></div>`);
    }
    const autor = () => { const u = pessoa() || {}; return { nome: u.name || '', ops: String(u.id || '') }; };
    const falhou = (e) => (/sem internet/.test(e.message) ? 'Sem internet agora. Deixe a página aberta: o envio sai sozinho quando a conexão voltar.' : 'O banco recusou e nada foi gravado.');
    const grava = async (cam, v) => prazo((await global.GIA_FM.fb()).ref('giaKb/' + cam).set(v));
    const ruim = (t) => (t.length < 5 ? 'Escreva a resposta.' : dadoPessoal(t) || temBR(t) ? NAO_ENVIAR : '');
    async function adicionar(x, texto) { await grava('respostas/' + novoId(), { q: x.q, texto, ops: x.op, hub: x.hub || '', por: autor(), at: Date.now() }); lidaEm = 0; await lerRespostas(meuHub()).catch(() => {}); }
    async function cliqueOferta(ev) {
      const b = ev.target.closest('[data-of]'); if (!b || !oferta) return; const a = b.dataset.of, o = { ...oferta, hub: (pessoa() || {}).hubName || '' };
      if (a === 'abrir') { peca.saida(`<div class="dv-c"><small>Pergunta: ${esc(o.q)}</small><textarea class="form-control" id="dv-nova" maxlength="1500" placeholder="Escreva a resposta. Um passo por linha." aria-label="Resposta"></textarea><small>Vale para o ${o.op}. Fica com o seu nome, separada do SOP oficial. Não escreva dado de cliente.</small><button class="btn btn-primary btn-sm" data-of="salvar">Salvar resposta</button><button class="btn btn-secondary btn-sm" data-dv="ok">Cancelar</button><small id="dv-ms"></small></div>`); $('dv-nova').oninput = () => { $('dv-ms').textContent = ''; }; $('dv-nova').focus(); return; }
      const t = a === 'salvar' ? $('dv-nova').value.trim() : '', erro = a === 'salvar' && ruim(t); if (erro) { $('dv-ms').textContent = erro; return; }
      b.disabled = true; $('dv-ms').textContent = 'Enviando…';
      try {
        if (a === 'salvar') await adicionar(o, t); else await grava('pedidos/' + novoId(), { q: o.q, ops: o.op, hub: o.hub, por: autor(), at: Date.now() });
        peca.saida(`<div class="dv-c ok">${a === 'salvar' ? 'Resposta guardada. Da próxima vez eu já respondo.' : 'Enviado ao administrador. Quando ele colocar a resposta, eu passo a responder.'}</div>`);
      } catch (e) { b.disabled = !/recusou/.test(falhou(e)); if ($('dv-ms')) $('dv-ms').textContent = falhou(e); }      // sem internet já está na fila: não deixa enviar em dobro
    }

    /* ---- administrador: o que falta responder e o que já foi adicionado (Estudos, aba "Respostas do G.ia") ---- */
    let pedidos = [], pedOff = null, editando = '';
    async function ouvirPedidos() {
      const adm = papel() === 'ADMIN' && pessoa().cloud;
      if (!adm) { if (pedOff) { pedOff(); pedOff = null; pedidos = []; pilula(); } return; }
      if (pedOff || !global.GIA_FM || !global.GIA_FM.fb) return; pedOff = () => {};
      try {
        const ref = (await global.GIA_FM.fb()).ref('giaKb/pedidos'), h = (s) => { pedidos = Object.entries(s.val() || {}).filter(([, x]) => x && x.q).sort((a, b) => a[1].at - b[1].at); pilula(); desenhaBanco(); };
        pedOff = () => ref.off('value', h); ref.on('value', h, () => { pedOff = null; });
      } catch (_) { pedOff = null; }
    }
    async function banco(el) {
      estilo(); editando = ''; el.innerHTML = '<div id="dv-banco"><p>Lendo…</p></div>'; el.onclick = cliqueBanco;
      try { await lerRespostas('', true); desenhaBanco(); } catch (_) { if ($('dv-banco')) $('dv-banco').innerHTML = '<div class="dv-c am">Não consegui ler as respostas agora. Abra a aba de novo.</div>'; }
    }
    function desenhaBanco() {
      const l = $('dv-banco'); if (!l) return; const rasc = {}, foco = (doc.activeElement && doc.activeElement.dataset || {}).k; l.querySelectorAll('textarea').forEach((t) => { rasc[t.dataset.k] = t.value; });
      const quem = (x) => `${esc((x.por || {}).nome || '—')} (${esc((x.por || {}).ops || '—')}), ${data(x.at)}`, bt = (cor, a, k, t) => `<button class="btn btn-${cor} btn-sm" data-bk="${a}|${esc(k)}">${t}</button>`;
      const caixa = (k, v) => `<textarea class="form-control" maxlength="1500" data-k="${esc(k)}" placeholder="Escreva a resposta. Um passo por linha." aria-label="Resposta">${esc(rasc[k] != null ? rasc[k] : v)}</textarea>`;
      const rs = Object.entries(global.GIA_KB._S.extra || {}).filter(([, x]) => x.texto && !x.tirada).sort((a, b) => b[1].at - a[1].at);
      l.innerHTML = `<h4>Falta responder: ${pedidos.length}</h4>${pedidos.map(([k, x]) => `<div class="dv-c am"><small>${esc(x.ops)} · ${quem(x)}</small><p><b>${esc(x.q)}</b></p>${caixa(k, '')}${bt('primary', 'por', k, 'Adicionar ao banco')}${bt('secondary', 'nao', k, 'Descartar')}<small data-ms></small></div>`).join('') || '<p>Nada pendente.</p>'}
        <h4 style="margin-top:20px">Respostas adicionadas: ${rs.length}</h4><p class="dv-n">Separadas do SOP oficial. O G.ia usa nas mesas e nos módulos.</p>${rs.map(([k, x]) => `<div class="dv-c"><small>${esc(x.ops)} · ${quem(x)}${x.editada ? ` · corrigida por ${esc(x.editada.nome || x.editada.ops)}, ${data(x.editada.at)}` : ''}</small><p><b>${esc(x.q)}</b></p>${editando === k ? caixa(k, x.texto) + bt('primary', 'salva', k, 'Salvar') + bt('secondary', 'volta', k, 'Cancelar') : passos(String(x.texto).split(/\n+/).filter(Boolean)) + bt('secondary', 'edita', k, 'Corrigir') + bt('secondary', 'tira', k, 'Tirar')}<small data-ms></small></div>`).join('') || '<p>Nenhuma ainda.</p>'}`;
      if (foco) l.querySelectorAll('textarea').forEach((t) => { if (t.dataset.k === foco) t.focus(); });
    }
    async function cliqueBanco(ev) {
      const b = ev.target.closest('[data-bk]'); if (!b) return; const [a, k] = b.dataset.bk.split('|'), cx = b.parentNode, ms = cx.querySelector('[data-ms]'), t = ((cx.querySelector('textarea') || {}).value || '').trim();
      if (a === 'edita' || a === 'volta') { editando = a === 'edita' ? k : ''; desenhaBanco(); return; }
      const erro = (a === 'por' || a === 'salva') && ruim(t); if (erro) { ms.textContent = erro; return; }
      if ((a === 'tira' || a === 'nao') && !b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = a === 'tira' ? 'Confirmar: tirar a resposta' : 'Confirmar: descartar a pergunta'; return; }
      b.disabled = true; ms.textContent = 'Gravando…'; const quem = { ...autor(), at: Date.now() };
      try {
        if (a === 'por') { const x = pedidos.find((p) => p[0] === k)[1]; await adicionar({ ...x, op: x.ops }, t); await grava('pedidos/' + k, null); }
        else if (a === 'nao') await grava('pedidos/' + k, null);
        else if (a === 'tira') await grava(`respostas/${k}/tirada`, quem);      // fica guardada no banco, mas o G.ia para de usar
        else { await prazo((await global.GIA_FM.fb()).ref('giaKb/respostas/' + k).update({ texto: t, editada: quem })); editando = ''; }
        await lerRespostas('', true); desenhaBanco();
      } catch (e) { b.disabled = false; ms.textContent = falhou(e); }
    }

    async function confere() {
      const u = pessoa(), quem = recebe(u) ? String(u.id) : '';
      if (quem !== dono) { if (ouvinte) ouvinte.parar(); ouvinte = null; dono = quem; lista = []; vistas = null; erro = ''; pilula(); if ($('dv-lista')) desenha(); }
      if (!dono || ligando || !global.GIA_FM || !global.GIA_FM.fb) return;
      ligando = true;
      try { const db = await global.GIA_FM.fb(); if (dono === quem) { if (!ouvinte) ouvinte = ouvirDias(db, (d) => 'giaFm/duvidas/' + d, mudou, () => { erro = 'O banco recusou a leitura das dúvidas.'; if ($('dv-lista')) desenha(); }); ouvinte.ligar(); } } catch (_) {}
      ligando = false;
    }
    setInterval(() => { confere(); ouvirPedidos(); }, 5000); setInterval(barraNosModulos, 700);
    global.GIA_DUVIDAS.painel = painel; global.GIA_DUVIDAS.banco = banco; global.GIA_DUVIDAS.recebe = () => recebe(pessoa());
  }

  global.GIA_DUVIDAS = { mesa, dadoPessoal };
  if (!$('mesa-form')) lider();
})(window);
