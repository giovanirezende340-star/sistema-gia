/* G.ia — barra de dúvidas do processo, nas mesas e nos 4 módulos. Responde com trechos do SOP (gia-estudos.js, sem inventar) e com as
 * respostas que a gestão adicionou, sempre com o nome de quem escreveu.
 * Nas mesas: o que ficou sem resposta vai para o líder e o Parcel, e a resposta volta para a mesa.
 *   giaFm/duvidas/<dia>/<nº do OPS>/<id> {q, ops, nome, mesa, at, sop (trecho que respondeu), resp:{texto, nome, ops, at}, vista}
 * Líder do LM e Parcel veem tudo em Estudos, aba "Dúvidas das mesas".
 * Nos módulos: administrador, gestor e analista adicionam a resposta que falta ou mandam para o administrador; os outros cargos só mandam.
 * "Processos da equipe", ao lado da barra: eles também escrevem ali, passo a passo, como um processo é feito, e a barra responde com esse texto.
 *   giaKb/respostas/<id> {q, texto, ops: LM|FM, hub, por:{nome, ops}, at, editada:{nome, ops, at}, tirada:{nome, ops, at},
 *                         modulo: módulo em que foi escrita, tipo: 'processo' quando veio de "Processos da equipe"}
 *                         Texto de analista nasce em proposta:{q, texto, por, at, volta:{motivo, nome, ops, at}} e só entra na barra quando um
 *                         gestor ou o administrador aprova (aprovada:{nome, ops, at}). Enquanto isso continua valendo o texto anterior, se houver.
 *   giaKb/respostasAntes/<id>/<hora da versão> {q, texto, por}: o texto de antes de cada correção. Ninguém baixa isso no uso normal
 *   giaKb/pedidos/<id>   {q, ops: LM|FM, hub, modulo, por, at}: perguntas sem resposta. O administrador vê em Estudos, aba "Respostas do G.ia";
 *                         gestor e analista veem em "Processos da equipe" e escrevem a resposta
 *   giaKb/regras/<id>    {ops, errado (uma frase por linha), certo, motivo, fonte, por, at, tirada}: texto contra uma regra não vira resposta.
 *                         O SOP vem sempre na frente. Só o administrador cadastra; a primeira já vem em gia-estudos.js (REGRAS)
 * "Como puxamos os dados" (pedido do Giovani, 29/12/2026): segunda parte da mesma lista, tipo: 'dado'. O analista explica de onde tira cada número, com o
 *                         texto em linhas "Nome do campo: valor" (tabela DADO). Mesma aprovação dos processos, mas a barra não responde com ele: serve para
 *                         a gestão copiar tudo e conferir a conta do G.ia. Mudar a conta é trabalho de programação, nunca automático.
 * Usado por mesa.html (mesa) e pelo index.html (líder). Só OPS, nome, mesa e hora; texto com BR, telefone, CEP ou documento não é enviado. */
(function (global) {
  'use strict';
  const doc = global.document, $ = (id) => doc.getElementById(id), TZ = 'America/Campo_Grande';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const diaCal = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
  const diaDe = (ms) => (window.GIA_VIRADA ? window.GIA_VIRADA.dia(ms) : diaCal(ms));          // dia da operação do LM: vira às 21:00 (gia-virada.js)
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
    .dv-c.ok{border-left-color:#10b981}.dv-c.am{border-left-color:#f59e0b}.dv-c.er{border-left-color:#ef4444;background:rgba(239,68,68,.1)}.dv-p{margin:8px 0 8px 22px}.dv-p li{margin:5px 0}#dv-abrir{display:flex;align-items:center;gap:10px;text-align:left;cursor:text;color:#94a3b8;font-size:16px}.dv-c small{color:#94a3b8;display:block}.dv-c p{margin:4px 0}.dv-c .btn{margin:8px 8px 0 0}.dv-c img{max-width:100%;max-height:240px;border-radius:10px;margin:8px 8px 0 0}
    #dv-bipe{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:99999;width:min(680px,94vw);padding:18px 20px;border-radius:14px;background:#7f1d1d;border:2px solid #ef4444;color:#fff;font-size:18px;font-weight:700;line-height:1.4}
    #dv-pilula{position:fixed;right:16px;bottom:16px;z-index:9000;border:1px solid #f59e0b;background:#3a2c12;color:#fff;border-radius:999px;padding:11px 18px;font-size:15px;font-weight:700;cursor:pointer}
    #gia-barra{margin-bottom:16px}#gia-barra h2{display:none}#gia-barra #dv-abrir{border-radius:14px;padding:12px 16px;font-size:15px}#gia-barra[hidden],#dv-f[hidden],#dv-abrir[hidden]{display:none!important}.dv-n{color:#94a3b8;font-size:12px;display:block;margin-top:6px}
    @media(max-width:820px){#dv-pilula{bottom:88px}.dv-topo{flex-wrap:wrap}.dv-topo #dv-abrir{flex-basis:100%}}
    .dv-topo{display:flex;gap:8px}.dv-topo #dv-abrir{flex:1;min-width:0}.dv-topo .btn{white-space:nowrap}#gia-barra #dv-abrir[hidden]+.btn{display:none}
    #gia-barra label{display:block;margin-top:10px;font-size:14px}#gia-barra .dv-c input{width:100%;font-size:15px;margin-top:6px}
    #dv-banco label{display:block;margin-top:10px;font-size:14px}#dv-banco details{margin-top:12px}#dv-banco summary{cursor:pointer;font-weight:700}
    .dv-ab{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}#dv-proc details{border-top:1px solid rgba(186,230,253,.15);padding:10px 0}#dv-proc summary{cursor:pointer;font-weight:700}#dv-proc summary small{font-weight:400}
    #gia-barra textarea,#dv-banco textarea,#dv-lista textarea{width:100%;min-height:64px;margin-top:8px;font-size:15px}`;
    doc.head.appendChild(s);
  }

  const temBR = (t) => /\bBR[\s\-]*\d{3,}/i.test(t);
  const doHub = (n) => String(n || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const passos = (l) => (l.length > 1 ? `<ol class="dv-p">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p class="dv-p">${esc(l[0] || '')}</p>`);
  const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const data = (ms) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' });

  /* de quem é o texto da equipe: nome, OPS, data e, se houve, quem corrigiu por último */
  const nomeMod = (m) => { const M = global.GIA_MODULOS; return (M && M.MODULOS[m]) || { INVENTARIO: 'Inventário', AUDITORIA: 'Gestão de Auditoria', PRODUTIVIDADE: 'Produtividade', FM: 'FM' }[m] || ''; };
  const assina = (x) => `${esc(x.nome || x.ops || '—')} (${esc(x.ops || '—')}), ${data(x.at)}`;
  const credito = (d) => `${d.modulo ? `${esc(nomeMod(d.modulo))}. ` : ''}Resposta de ${assina(d)}.${d.editada ? ` Corrigida por ${assina(d.editada)}.` : ''}${d.aprovada ? ` Aprovada por ${assina(d.aprovada)}.` : ''}`;

  const cartaoRegra = (g) => `${g.motivo ? `<p>${esc(g.motivo)}</p>` : ''}${g.fonte ? `<small>Fonte: ${esc(g.fonte)}</small>` : ''}`;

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
      try { await cx.carregar(); if (vez !== minha) return; r = global.GIA_KB.responder(q, cx.op(), cx.modulo ? cx.modulo() : ''); } catch (_) { if (vez === minha) saida('<div class="dv-c am">Não consegui responder agora. Confira a internet e pergunte de novo.</div>'); return; }
      atual = { q, r }; const g = global.GIA_KB.achaRegra(q, cx.op(), true), regra = g ? `<div class="dv-c am"><p><b>${esc(g.certo)}</b></p>${cartaoRegra(g)}</div>` : '';
      if (!r.certo && g) { saida(regra + '<button class="btn btn-success btn-sm" data-dv="ok">Entendi</button>'); return; }
      if (!r.certo) { await cx.semResposta(q); return; }
      const c = r.trechos[0], junto = r.sop && r.equipe; fotos = [...new Set(c.img || [])].slice(0, 3);
      saida(`${regra}<div class="dv-c ok"><small>Você perguntou: ${esc(q)}</small>${r.sop ? `<small><b>SOP oficial</b>${cx.modulo ? `: ${esc(c.path)}` : ''}</small>` : ''}${passos(c.linhas)}${c.de ? `<small>${credito(c.de)} Não é do SOP oficial.</small>` : ''}${c.obsoleto ? `<small>Essa instrução é antiga. ${cx.confirme}</small>` : ''}<div id="dv-fotos"></div>
        ${c.todas.length > c.linhas.length ? '<button class="btn btn-secondary btn-sm" data-dv="tudo">Ver tudo</button>' : ''}${fotos.length ? '<button class="btn btn-secondary btn-sm" data-dv="fotos">Ver fotos</button>' : ''}
        ${junto ? `<div class="dv-c"><small><b>Como a equipe faz</b>: ${esc(r.equipe.path)}</small>${passos(r.equipe.todas)}<small>${credito(r.equipe.de)} Se estiver diferente, vale o SOP.</small></div>` : ''}<button class="btn btn-secondary btn-sm" data-dv="nao">${cx.naoRespondeu}</button><button class="btn btn-success btn-sm" data-dv="ok">Entendi</button></div>`);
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
    const [v, regras] = await Promise.all([global.GIA_FM.fbGet('giaKb/respostas'), global.GIA_FM.fbGet('giaKb/regras')]), h = doHub(hub), K = global.GIA_KB; K._S.regras = regras || {};
    /* regra cadastrada depois: o texto antigo que vai contra ela para de responder (contra) até alguém corrigir */
    K._S.extra = Object.fromEntries(Object.entries(v || {}).filter(([, x]) => x && (!h || !x.hub || doHub(x.hub) === h)).map(([k, x]) => [k, { ...x, contra: x.texto && !x.tirada ? K.contraRegra(x.q, x.texto, x.ops) : null }])); lidaEm = Date.now();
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
        if (!global.GIA_KB) await new Promise((ok, erro) => { const s = doc.createElement('script'); s.src = 'gia-estudos.js?v=13'; s.onload = ok; s.onerror = () => { s.remove(); erro(new Error('sem internet')); }; doc.head.appendChild(s); });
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
      const l = $('dv-lista'), ls = outroDia ? antigas : lista, data = (ms) => (outroDia || diaCal(ms) !== diaCal(Date.now()) ? new Date(ms).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }) + ' ' : '') + hora(ms); if (!l) return; const rasc = {}, foco = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.tx : ''; l.querySelectorAll('textarea').forEach((t) => { rasc[t.dataset.tx] = t.value; });
      l.innerHTML = (erro ? `<div class="dv-c am">${esc(erro)}</div>` : '') + (ls.map((x) => `<div class="dv-c ${x.feita ? 'ok' : 'am'}"><small>${esc(x.mesa)} · ${esc(x.nome || '—')} (${esc(x.ops)}) · ${data(x.at)}</small><p><b>${esc(x.q)}</b></p>${x.sop ? `<small>Respondida pelo SOP: ${esc(x.sop)}</small>` : x.resp ? `<p>${esc(x.resp.texto)}</p><small>${esc(x.resp.nome || x.resp.ops)} (${esc(x.resp.ops)}), ${hora(x.resp.at)}${x.vista ? ' · lida' : ''}</small>` : `<textarea class="form-control" maxlength="600" data-tx="${esc(x.cam)}" placeholder="Escreva a resposta"></textarea><button class="btn btn-primary btn-sm" data-re="${esc(x.cam)}">Responder</button><small data-ms="${esc(x.cam)}"></small>`}</div>`).join('') || `<p style="margin-top:10px">${outroDia ? 'Nenhuma pergunta nesse dia.' : dono ? (vistas ? 'Nenhuma pergunta hoje.' : 'Lendo as perguntas…') : '—'}</p>`);
      l.querySelectorAll('textarea').forEach((t) => { if (rasc[t.dataset.tx]) t.value = rasc[t.dataset.tx]; if (t.dataset.tx === foco) t.focus(); });      // chegou pergunta nova: não perde o que estava escrevendo
    }
    async function clique(ev) {
      const b = ev.target.closest('[data-re]'); if (!b) return; const cam = b.dataset.re, cx = b.parentNode, t = cx.querySelector('textarea').value.trim(), ms = cx.querySelector('[data-ms]'), u = pessoa();
      if (t.length < 2) { ms.textContent = 'Escreva a resposta.'; return; } if (dadoPessoal(t)) { ms.textContent = NAO_ENVIAR; return; } const fere = contra('', t, 'LM'); if (fere) { ms.textContent = fere; return; }
      b.disabled = true; ms.textContent = 'Enviando…'; const dia = outroDia;
      try {
        const db = await global.GIA_FM.fb(), r = await prazo(db.ref(`giaFm/duvidas/${cam}/resp`).transaction((v) => (v ? undefined : { texto: t, nome: u.name || '', ops: String(u.id || ''), at: Date.now() })));      // dois respondendo juntos: vale o primeiro
        if (!r.committed) ms.textContent = 'Outra pessoa já respondeu.'; else if (dia) verDia(dia);
      } catch (e) { b.disabled = false; ms.textContent = /sem internet/.test(e.message) ? 'Sem internet agora. Deixe a página aberta: a resposta sai quando a conexão voltar.' : 'O banco recusou a resposta.'; }
    }
    /* ---- a barra dentro dos módulos: responde LM ou FM conforme a tela aberta e a operação da pessoa ---- */
    const papel = () => String((pessoa() || {}).role || '').toUpperCase(), chefia = () => ['ADMIN', 'GESTOR'].includes(papel());
    /* quem escreve: administrador, gestor e analista. Parcel e auxiliar de inventário usam o perfil ANALISTA no banco, mas só leem */
    const ensina = () => chefia() || (papel() === 'ANALISTA' && !['PARCEL', 'AUX_INV'].includes(((pessoa() || {}).acesso || {}).funcao));
    const usaBarra = () => { const u = pessoa(), s = $('app-shell'); return Boolean(u && u.cloud && ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR', 'ANALISTA'].includes(papel()) && !(s && s.classList.contains('mesa-only'))); };
    function moduloAberto() { const v = doc.querySelector('.content-scroll > .view-section.active'), M = global.GIA_MODULOS, t = v && M && M.TELAS.find((x) => x[0] === v.id); return t && M.MODULOS[t[2]] ? t[2] : ''; }
    function opAtual() {
      const m = moduloAberto() === 'FM' ? 'FM' : 'LM', tem = papel() === 'ADMIN' ? [] : ['LM', 'FM'].filter((x) => String((pessoa() || {}).opsAccess || '').toUpperCase().includes(x));
      return !tem.length || tem.includes(m) ? m : tem[0];
    }
    const meuHub = () => (papel() === 'ADMIN' ? '' : (pessoa() || {}).hubName || '');
    let peca = null, opBarra = '', oferta = null;
    async function carregarBase() {
      if (!global.GIA_KB._S.kb) { await global.GIA_KB.load(); if (global.GIA_KB._S.err || global.GIA_KB._S.loading) throw new Error('sem leitura'); }
      await lerRespostas(meuHub());
    }
    function barraNosModulos() {
      const casa = doc.querySelector('.content-scroll'); let el = $('gia-barra'); if (!casa) return;
      const op = usaBarra() && moduloAberto() ? opAtual() : '';
      if (!el) {
        if (!op) return; el = doc.createElement('section'); el.id = 'gia-barra'; casa.insertBefore(el, casa.firstChild);
        peca = barra(el, { rotulo: 'Alguma dúvida sobre o processo?', op: opAtual, modulo: moduloAberto, confirme: 'Confirme antes de usar.', naoRespondeu: 'Não respondeu', semResposta: oferecer, carregar: carregarBase });
        const topo = doc.createElement('div'), abre = $('dv-abrir'); topo.className = 'dv-topo'; abre.before(topo); topo.append(abre);
        topo.insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-secondary" data-pr="lista">Processos da equipe</button>');
        el.addEventListener('click', cliqueProcesso);
        if (ensina()) lerRespostas(meuHub()).then(contaEspera).catch(() => {});      // uma leitura pequena por login, para o gestor saber que tem texto esperando
        el.addEventListener('click', cliqueOferta);
      }
      if (op !== opBarra) { opBarra = op; el.hidden = !op; peca.fechar(); peca.saida(''); }      // mudou de LM para FM: a resposta que estava na tela não vale mais
    }
    /* sem resposta: a gestão pode ensinar o G.ia; os outros mandam para o administrador */
    function oferecer(q) {
      oferta = { q, op: opAtual(), modulo: moduloAberto() };
      peca.saida(`<div class="dv-c am"><small>Você perguntou: ${esc(q)}</small><p><b>Ainda não tenho isso no meu banco de dados.</b></p>${/\b(quant[oa]s?|total|porcentagem|percentual)\b|%/i.test(q) ? '<p>Pergunta de número eu ainda não respondo: veja nos cartões do módulo.</p>' : ''}<p>${ensina() ? 'Quer adicionar a resposta ou deixar para a equipe responder?' : 'Quer enviar para a equipe responder?'} Da próxima vez eu já respondo.</p>
        ${ensina() ? '<button class="btn btn-primary btn-sm" data-of="abrir">Adicionar resposta</button>' : ''}<button class="btn btn-secondary btn-sm" data-of="admin">${ensina() ? 'Deixar para a equipe' : 'Enviar para a equipe'}</button><button class="btn btn-secondary btn-sm" data-dv="ok">Agora não</button><small id="dv-ms"></small></div>`);
    }
    const autor = () => { const u = pessoa() || {}; return { nome: u.name || '', ops: String(u.id || '') }; };
    const falhou = (e) => (/sem internet/.test(e.message) ? 'Sem internet agora. Deixe a página aberta: o envio sai sozinho quando a conexão voltar.' : 'O banco recusou e nada foi gravado.');
    const grava = async (cam, v) => prazo((await global.GIA_FM.fb()).ref('giaKb/' + cam).set(v));
    const ruim = (t) => (t.length < 5 ? 'Escreva a resposta.' : dadoPessoal(t) || temBR(t) ? NAO_ENVIAR : '');
    /* em uma linha, para os campos pequenos; em Processos da equipe o aviso é completo */
    const contra = (q, t, op) => { const c = global.GIA_KB && global.GIA_KB.contraRegra(q, t, op); return c ? `Isso vai contra ${c.regra.fonte || 'uma regra do G.ia'}. ${c.regra.certo}` : ''; };
    async function adicionar(x, texto) { await grava('respostas/' + novoId(), { q: x.q, texto, ops: x.op, hub: x.hub || '', modulo: x.modulo || '', por: autor(), at: Date.now() }); lidaEm = 0; await lerRespostas(meuHub()).catch(() => {}); }
    async function cliqueOferta(ev) {
      const b = ev.target.closest('[data-of]'); if (!b || !oferta) return; const a = b.dataset.of, o = { ...oferta, hub: (pessoa() || {}).hubName || '' };
      if (a === 'abrir' && !chefia()) { if (ocupada()) { $('dv-ms').textContent = 'Você tem um processo começado. Termine ou descarte em Processos da equipe.'; return; } ficha = nova(o.q, o.op, o.modulo); abrirFicha(); return; }
      if (a === 'abrir') { peca.saida(`<div class="dv-c"><small>Pergunta: ${esc(o.q)}</small><textarea class="form-control" id="dv-nova" maxlength="1500" placeholder="Escreva a resposta. Um passo por linha." aria-label="Resposta"></textarea><small>Vale para o ${o.op}. Fica com o seu nome, separada do SOP oficial. Não escreva dado de cliente.</small><button class="btn btn-primary btn-sm" data-of="salvar">Salvar resposta</button><button class="btn btn-secondary btn-sm" data-dv="ok">Cancelar</button><small id="dv-ms"></small></div>`); $('dv-nova').oninput = () => { $('dv-ms').textContent = ''; }; $('dv-nova').focus(); return; }
      const t = a === 'salvar' ? $('dv-nova').value.trim() : '', erro = a === 'salvar' && (ruim(t) || contra(o.q, t, o.op)); if (erro) { $('dv-ms').textContent = erro; return; }
      b.disabled = true; $('dv-ms').textContent = 'Enviando…';
      try {
        if (a === 'salvar') await adicionar(o, t); else await grava('pedidos/' + novoId(), { q: o.q, ops: o.op, hub: o.hub, modulo: o.modulo, por: autor(), at: Date.now() });
        peca.saida(`<div class="dv-c ok">${a === 'salvar' ? 'Resposta guardada. Da próxima vez eu já respondo.' : 'Enviado. A pergunta fica na lista dos analistas, dos gestores e do administrador. Quando tiver resposta, eu passo a responder.'}</div>`);
      } catch (e) { b.disabled = !/recusou/.test(falhou(e)); if ($('dv-ms')) $('dv-ms').textContent = falhou(e); }      // sem internet já está na fila: não deixa enviar em dobro
    }

    /* ---- "Processos da equipe": o analista escreve como o processo é feito e a barra responde com o texto dele ----
     * Vale para a operação inteira (LM ou FM) do hub, e diz de qual módulo é. Quem escreveu, o gestor e o administrador corrigem e tiram. */
    let ficha = null;      // o que está sendo escrito: fica na memória se a pessoa trocar de tela ou fechar sem querer
    const meu = (x) => chefia() || (ensina() && String((x.por || {}).ops || '') === String((pessoa() || {}).id || ''));
    const doOp = () => Object.entries(global.GIA_KB._S.extra || {}).filter(([, x]) => x.texto && !x.tirada && x.ops === opAtual());
    const btP = (cor, a, t) => `<button class="btn btn-${cor} btn-sm" data-pr="${esc(a)}">${t}</button>`;
    const nova = (q, op, modulo) => ({ q, texto: '', op, modulo, id: novoId() });
    const ocupada = () => Boolean(ficha && (ficha.texto || ficha.k));
    const espera = () => Object.entries(global.GIA_KB._S.extra || {}).filter(([, x]) => x.proposta && !x.tirada && x.ops === opAtual() && (chefia() ? !x.proposta.volta : String((x.proposta.por || {}).ops || '') === String((pessoa() || {}).id || '')));
    function contaEspera() { const b = doc.querySelector('.dv-topo [data-pr="lista"]'), n = global.GIA_KB && ensina() ? espera().length : 0; if (b) b.textContent = 'Processos da equipe' + (n ? ` (${n} ${chefia() ? 'para aprovar' : 'em aprovação'})` : ''); }
    /* ---- como puxamos os dados: campos fixos, guardados no texto, uma linha por campo ---- */
    const DADO = [['tela', 'Tela do SPX', 'Em que tela do SPX você entra', 'Ex.: Pedido, Lista de pedidos', 1], ['filtro', 'Filtros', 'Que filtros você coloca', 'Ex.: estação LM Campo Grande, situação Recebido, sem data', 1],
      ['conta', 'Conta', 'Como você chega no número: o que entra, o que soma e o que tira', 'Ex.: total da lista menos os que têm tratativa aberta', 1], ['hora', 'Horário', 'A que horas você puxa', 'Ex.: 08:50, depois da última rota', 0], ['deu', 'Quanto deu', 'Quanto deu da última vez, e em que dia', 'Ex.: 1.096 em 29/12', 0]];
    let parte = 'processo';      // qual das duas partes está aberta
    const ehDado = (x) => x.tipo === 'dado', daParte = (x) => ehDado(x) === (parte === 'dado');
    const junta = (c) => DADO.map(([k, n]) => [n, String(c[k] || '').trim().replace(/\s*\n+\s*/g, '; ')]).filter((x) => x[1]).map((x) => x.join(': ')).join('\n');
    const separa = (t) => { const o = {}; String(t || '').split('\n').forEach((l) => { const d = DADO.find((x) => l.startsWith(x[1] + ': ')); if (d) o[d[0]] = l.slice(d[1].length + 2); }); return o; };
    /* data, hora e milhar com ponto são normais aqui; telefone, CPF, CEP e BR continuam barrados */
    const limpaNum = (t) => t.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\d{1,2}[:h]\d{2}\b|(?<![\d.])\d{1,3}\.\d{3}(?![.\-\d])/g, '#');
    const corpo = (x, t) => (ehDado(x) ? Object.entries(separa(t)).map(([k, v]) => `<p class="dv-p"><b>${esc(DADO.find((d) => d[0] === k)[2])}</b><br>${esc(v)}</p>`).join('') : linhas(t));
    function textoDados() {
      const l = Object.values(global.GIA_KB._S.extra || {}).filter((x) => ehDado(x) && !x.tirada && x.ops === opAtual() && (x.texto || x.proposta)).sort((a, b) => String(a.modulo).localeCompare(String(b.modulo)) || String(a.q).localeCompare(String(b.q), 'pt-BR'));
      return `Como a equipe puxa os dados, ${opAtual()}, em ${data(Date.now())}\n\n` + l.map((x) => { const p = x.proposta || x, a = p.por || {}; return `${p.q}${x.modulo ? ` (${nomeMod(x.modulo)})` : ''}\n${p.texto}\nEscrito por ${a.nome || a.ops || '—'} (${a.ops || '—'}), ${data(p.at)}${x.proposta ? ', ainda sem aprovação' : ''}`; }).join('\n\n');
    }
    const linhas = (t) => passos(String(t).split(/\n+/).filter(Boolean));
    /* o que espera aprovação: o gestor vê o texto novo ao lado do SOP e do texto que vale hoje */
    function cartaoEspera([k, x]) {
      const p = x.proposta, r = global.GIA_KB._S.kb && !ehDado(x) ? global.GIA_KB.responder(p.q, x.ops) : null, sop = r && r.sop;
      return `<div class="dv-c am"><small>${p.volta ? `Devolvido por ${assina(p.volta)}` : 'Esperando aprovação do gestor'}${x.modulo ? ` · ${esc(nomeMod(x.modulo))}` : ''}</small><p><b>${esc(p.q)}</b></p>${corpo(x, p.texto)}<small>${x.texto ? 'Correção' : 'Texto'} de ${assina({ ...p.por, at: p.at })}</small>${p.volta ? `<p><b>O que mudar:</b> ${esc(p.volta.motivo)}</p>` : ''}
        ${x.texto ? `<details><summary>Texto que vale hoje</summary>${corpo(x, x.texto)}</details>` : ''}${sop ? `<details open><summary>O SOP oficial fala disso. Compare antes${chefia() ? ' de aprovar' : ''}</summary><small>${esc(sop.path)}</small>${passos(sop.todas)}</details>` : ''}
        ${chefia() ? btP('success', 'aprova|' + k, 'Aprovar') + btP('secondary', 'devolve|' + k, 'Devolver') : btP('secondary', 'edita|' + k, 'Corrigir') + btP('secondary', 'desiste|' + k, 'Desistir')}</div>`;
    }
    /* perguntas que ficaram sem resposta: as iguais viram uma só, as do módulo aberto primeiro */
    let faltam = [];
    async function lerFaltam() {
      let v = null; try { v = await global.GIA_FM.fbGet('giaKb/pedidos'); } catch (_) { return []; } const m = {}, h = doHub(meuHub()), aqui = moduloAberto();
      Object.entries(v || {}).filter(([, x]) => x && x.q && x.ops === opAtual() && (!h || !x.hub || doHub(x.hub) === h)).sort((a, b) => a[1].at - b[1].at).forEach(([k, x]) => { const c = global.GIA_KB.norm(x.q).replace(/[^a-z0-9]+/g, ' ').trim(), y = m[c]; m[c] = { ...x, n: (y ? y.n : 0) + 1, ks: [...(y ? y.ks : []), k] }; });
      return Object.values(m).sort((a, b) => (b.modulo === aqui) - (a.modulo === aqui) || b.n - a.n || a.at - b.at);
    }
    async function listaProcessos(aviso) {
      peca.fechar(); peca.saida('<div class="dv-c">Lendo os processos…</div>'); const op = opAtual();
      try { await carregarBase().catch(() => {}); await lerRespostas(meuHub(), true); } catch (_) { peca.saida('<div class="dv-c am">Não consegui ler os processos agora. Confira a internet e tente de novo.</div>'); return; }
      if (op !== opAtual()) return; contaEspera(); const dado = parte === 'dado'; faltam = ensina() && !dado ? await lerFaltam() : []; if (op !== opAtual()) return; const todas = ensina() ? espera() : [], ee = todas.filter(([, x]) => daParte(x)), aqui = moduloAberto(), vale = doOp(), l = vale.filter(([, x]) => daParte(x)).sort((a, b) => (b[1].modulo === aqui) - (a[1].modulo === aqui) || String(a[1].q).localeCompare(String(b[1].q), 'pt-BR'));
      peca.saida(`<div class="dv-c" id="dv-proc">${aviso ? `<p><b>${esc(aviso)}</b></p>` : ''}<p><b>Processos da equipe, ${op}</b></p><div class="dv-ab">${[['processo', 'Como fazemos'], ['dado', 'Como puxamos os dados']].map(([k, n]) => { const c = (z) => z.filter(([, x]) => ehDado(x) === (k === 'dado')).length, e = c(todas); return `<button type="button" class="btn btn-sm btn-${parte === k ? 'primary' : 'secondary'}" data-pr="parte|${k}" aria-pressed="${parte === k}">${n} (${c(vale)})${e ? ` · ${e} ${chefia() ? 'para aprovar' : 'em aprovação'}` : ''}</button>`; }).join('')}</div><small>${dado ? 'De onde a equipe tira cada número do SPX. Serve para conferir se o G.ia faz a mesma conta.' : 'Escritos pela equipe do hub, separados do SOP oficial. Você também acha perguntando na barra.'}</small>
        ${ee.map(cartaoEspera).join('')}${faltam.length ? `<details class="dv-falta"><summary>Perguntas sem resposta: ${faltam.length}<small>O que perguntaram na barra e o G.ia ainda não sabe</small></summary>${faltam.map((x, i) => `<p><b>${esc(x.q)}</b><small>${x.modulo ? `${esc(nomeMod(x.modulo))} · ` : ''}${x.n > 1 ? `perguntada ${x.n} vezes, a última por` : 'de'} ${assina({ ...x.por, at: x.at })}</small></p>${btP('secondary', 'responde|' + i, 'Escrever a resposta')}`).join('')}</details>` : ''}${l.map(([k, x]) => `<details><summary>${esc(x.q)}<small>${x.modulo ? `${esc(nomeMod(x.modulo))} · ` : ''}${assina({ ...x.por, at: x.at })}</small></summary>${x.contra ? `<div class="dv-c am"><b>${dado ? 'Parado: vai contra uma regra.' : 'Parado: a barra não usa este texto.'}</b> ${esc(contra(x.q, x.texto, x.ops))}</div>` : ''}${corpo(x, x.texto)}${x.editada ? `<small>Corrigida por ${assina(x.editada)}.</small>` : ''}${x.aprovada ? `<small>Aprovada por ${assina(x.aprovada)}.</small>` : ''}${x.proposta ? '<small>Tem uma correção esperando aprovação.</small>' : meu(x) ? btP('secondary', 'edita|' + k, 'Corrigir') + btP('secondary', 'tira|' + k, 'Tirar') : ''}</details>`).join('') || '<p>Nenhum ainda.</p>'}
        ${ensina() ? btP('primary', 'novo', ficha ? 'Continuar o que eu estava escrevendo' : dado ? 'Explicar um dado' : 'Escrever processo') : ''}${dado && chefia() && (l.length || ee.length) ? btP('secondary', 'copia', 'Copiar tudo') : ''}<button class="btn btn-secondary btn-sm" data-dv="ok">Fechar</button><small id="dv-ms"></small></div>`);
    }
    function abrirDado() {
      const f = ficha; peca.saida(`<div class="dv-c"><p><b>${f.k ? 'Corrigir a explicação' : 'Explicar como puxo um dado'}</b></p>
        <label for="dv-pt">Nome do dado</label><input class="form-control" id="dv-pt" maxlength="120" autocomplete="off" placeholder="Ex.: Backlog do reporte" value="${esc(f.q)}">
        ${DADO.map(([k, , rot, ex, ob]) => `<label for="dv-d-${k}">${rot}${ob ? '' : ' (se souber)'}</label><textarea class="form-control" id="dv-d-${k}" data-dado="${k}" maxlength="600" rows="2" placeholder="${ex}">${esc(f.c[k] || '')}</textarea>`).join('')}
        <small><b>Não escreva senha nem dado de cliente:</b> nome, endereço, CEP, telefone, documento ou BR.</small><small>Módulo: ${esc(nomeMod(f.modulo))}. Fica com o seu nome e a data${chefia() ? '' : ', depois que um gestor aprovar'}. A conta do G.ia não muda sozinha.</small><div id="dv-av"></div>
        ${btP('primary', 'salva', chefia() ? 'Salvar' : 'Enviar para aprovação')}${btP('secondary', 'lista', 'Voltar')}${btP('secondary', 'descarta', 'Descartar')}<small id="dv-ms"></small></div>`);
      const guarda = () => { f.q = $('dv-pt').value; doc.querySelectorAll('#dv-r [data-dado]').forEach((c) => { f.c[c.dataset.dado] = c.value; }); f.texto = junta(f.c); $('dv-ms').textContent = ''; };
      $('dv-pt').oninput = guarda; doc.querySelectorAll('#dv-r [data-dado]').forEach((c) => { c.oninput = guarda; }); $(f.q ? 'dv-d-tela' : 'dv-pt').focus();
    }
    function abrirFicha() {
      if (ficha.tipo === 'dado') { abrirDado(); return; }
      const f = ficha; peca.saida(`<div class="dv-c"><p><b>${f.k ? 'Corrigir processo' : 'Escrever processo'}</b></p>
        <label for="dv-pt">Nome do processo</label><input class="form-control" id="dv-pt" maxlength="120" autocomplete="off" placeholder="Ex.: como tratar pacote avariado" value="${esc(f.q)}">
        <label for="dv-px">Como fazer, um passo por linha</label><textarea class="form-control" id="dv-px" maxlength="3000" rows="7" placeholder="Separe o pacote.&#10;Tire foto da embalagem.&#10;Leve para a área de tratativas.">${esc(f.texto)}</textarea>
        <small><b>Não escreva dado de cliente:</b> nome, endereço, CEP, telefone, documento ou BR.</small><small>Módulo: ${esc(nomeMod(f.modulo))}. A barra responde com este texto em todo o ${f.op}, com o seu nome e a data${chefia() ? '' : ', depois que um gestor aprovar'}.</small><div id="dv-av"></div>
        ${btP('primary', 'salva', chefia() ? 'Salvar processo' : 'Enviar para aprovação')}${btP('secondary', 'lista', 'Voltar')}${btP('secondary', 'descarta', 'Descartar')}<small id="dv-ms"></small></div>`);
      const guarda = () => { f.q = $('dv-pt').value; f.texto = $('dv-px').value; f.visto = false; $('dv-ms').textContent = ''; $('dv-av').innerHTML = ''; clearTimeout(f.t); f.t = setTimeout(() => { if (f === ficha && $('dv-av')) corrigeNaHora(f); }, 600); };
      $('dv-pt').oninput = guarda; $('dv-px').oninput = guarda; $(f.q ? 'dv-px' : 'dv-pt').focus();
    }
    /* contra uma regra do SOP: o G.ia corrige enquanto a pessoa escreve e não deixa enviar */
    function corrigeNaHora(f) {
      const c = global.GIA_KB.contraRegra(f.q, f.texto, f.op); if (!c) return false;
      $('dv-av').innerHTML = `<div class="dv-c er"><p><b>Isso não pode ser ensinado assim.</b></p><small>Você escreveu: ${esc(c.linha)}</small><p><b>O certo:</b> ${esc(c.regra.certo)}</p>${cartaoRegra(c.regra)}</div>`; return true;
    }
    /* antes de salvar: o SOP ou outro colega já escreveu sobre isso? A pessoa confere e decide */
    async function parecidos(f) {
      try { await carregarBase(); } catch (_) { return ''; } const r = global.GIA_KB.responder(f.q, f.op, f.modulo), sop = r.sop, outro = r.equipe && r.equipe.de.id !== f.k ? r.equipe : null;
      return (sop ? `<div class="dv-c am"><small>O SOP oficial já fala disso: ${esc(sop.path)}</small>${passos(sop.linhas)}<small>Confira. Se o seu texto estiver diferente, vale o SOP.</small></div>` : '') + (outro ? `<div class="dv-c am"><small>Já existe um processo parecido: ${esc(outro.path)}. ${credito(outro.de)}</small></div>` : '');
    }
    const antes = (k, x) => grava(`respostasAntes/${k}/${(x.editada || x).at}`, { q: x.q, texto: x.texto, por: x.editada || x.por || null });
    /* se outra pessoa corrigiu enquanto eu escrevia, não passa por cima */
    async function corrige(k, x, muda) {
      if (x.texto && 'texto' in muda) await antes(k, x); const v0 = (x.editada || x).at, p0 = (x.proposta || {}).at || 0;
      const r = await prazo((await global.GIA_FM.fb()).ref('giaKb/respostas/' + k).transaction((v) => (v === null ? null : v.tirada || (v.editada || v).at !== v0 || ((v.proposta || {}).at || 0) !== p0 ? undefined : { ...v, ...('texto' in muda ? { editada: { ...autor(), at: Date.now() } } : {}), ...muda })));
      if (!r.committed || !r.snapshot.exists()) throw new Error('mudou');
    }
    const motivo = (e) => (e.message === 'mudou' ? 'Outra pessoa mudou este processo agora. Copie o seu texto, toque em Voltar e abra de novo.' : falhou(e));
    async function cliqueProcesso(ev) {
      const b = ev.target.closest('[data-pr]'); if (!b) return; const [a, k] = b.dataset.pr.split('|'), x = k && (global.GIA_KB._S.extra || {})[k], ms = (t) => { if ($('dv-ms')) $('dv-ms').textContent = t; };
      if (a === 'parte') { parte = k; await listaProcessos(); return; }
      if (a === 'lista') { await listaProcessos(); return; } if (!ensina()) return;
      if (a === 'copia') {
        const t = textoDados(); let ok = false; try { await global.navigator.clipboard.writeText(t); ok = true; } catch (_) {}
        if (ok) ms('Copiado. Agora é só colar na conversa.'); else { b.insertAdjacentHTML('beforebegin', '<textarea class="form-control" rows="6" readonly aria-label="Texto para copiar"></textarea>'); const c = b.previousElementSibling; c.value = t; c.select(); b.remove(); ms('Segure no texto e toque em Copiar.'); } return;
      }
      if (a === 'descarta') { if (!b.dataset.certeza && (ficha.q || ficha.texto)) { b.dataset.certeza = 1; b.textContent = 'Confirmar: apagar o que escrevi'; return; } ficha = null; await listaProcessos(); return; }
      if (a === 'novo') { ficha = ficha || { ...nova('', opAtual(), moduloAberto()), ...(parte === 'dado' ? { tipo: 'dado', c: {} } : {}) }; abrirFicha(); return; }
      if (a === 'responde') { const f = faltam[+k]; if (!f) return; if (ocupada()) { ms('Você tem um processo começado. Termine ou descarte antes.'); return; } ficha = { ...nova(f.q, opAtual(), f.modulo || moduloAberto()), peds: f.ks }; abrirFicha(); return; }
      if (a === 'edita') { if (!x) return; const p = x.proposta || x; ficha = { k, x, q: p.q, texto: p.texto, op: x.ops, modulo: x.modulo || '', id: k, ...(ehDado(x) ? { tipo: 'dado', c: separa(p.texto) } : {}) }; abrirFicha(); return; }
      if (a === 'tira') {
        if (!x) return; if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = ehDado(x) ? 'Confirmar: tirar a explicação' : 'Confirmar: tirar o processo'; return; } b.disabled = true;
        try { await grava(`respostas/${k}/tirada`, { ...autor(), at: Date.now() }); await listaProcessos(ehDado(x) ? 'Explicação tirada.' : 'Processo tirado. A barra não usa mais.'); } catch (e) { b.disabled = false; ms(falhou(e)); } return;
      }
      if (['aprova', 'devolve', 'desiste'].includes(a)) {
        if (!x || !x.proposta || (a !== 'desiste' && !chefia())) return; const p = x.proposta, cx = b.parentNode; let muda, ok; if (a === 'aprova' && contra(p.q, p.texto, x.ops)) { ms(contra(p.q, p.texto, x.ops) + ' Devolva para corrigir.'); return; }
        if (a === 'aprova') { muda = { q: p.q, texto: p.texto, proposta: null, aprovada: { ...autor(), at: Date.now() }, ...(x.texto ? { editada: { ...p.por, at: p.at } } : { por: p.por, at: p.at, editada: null }) }; ok = ehDado(x) ? 'Aprovado.' : 'Aprovado. A barra já responde com este processo.'; }
        else if (a === 'devolve') {
          const c = cx.querySelector('[data-motivo]'); if (!c) { b.insertAdjacentHTML('beforebegin', '<input class="form-control" data-motivo maxlength="200" placeholder="O que precisa mudar" aria-label="O que precisa mudar">'); b.textContent = 'Enviar devolução'; cx.querySelector('[data-motivo]').focus(); return; }
          const m = c.value.trim(); if (m.length < 5 || ruim(m)) { ms(m.length < 5 ? 'Escreva o que precisa mudar.' : NAO_ENVIAR); return; }
          muda = { proposta: { ...p, volta: { motivo: m, ...autor(), at: Date.now() } } }; ok = 'Devolvido para quem escreveu.';
        } else { if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Confirmar: desistir do envio'; return; } muda = { proposta: null, ...(x.texto ? {} : { tirada: { ...autor(), at: Date.now() } }) }; ok = 'Envio cancelado.'; }
        b.disabled = true; ms('Gravando…'); try { await corrige(k, x, muda); await listaProcessos(ok); } catch (e) { b.disabled = false; ms(motivo(e)); } return;
      }
      const f = ficha, dado = f.tipo === 'dado', q = f.q.trim().replace(/\s+/g, ' '), texto = f.texto.trim(), falta = dado && DADO.find((d) => d[4] && String(f.c[d[0]] || '').trim().length < 3), num = limpaNum(q + '\n' + texto);
      const erro = dado ? (q.length < 3 ? 'Escreva o nome do dado.' : falta ? `Falta preencher: ${falta[2]}.` : dadoPessoal(num) || temBR(num) ? NAO_ENVIAR : '') : q.length < 6 ? 'Escreva o nome do processo.' : dadoPessoal(q) || temBR(q) ? NAO_ENVIAR : texto.length < 5 ? 'Escreva como fazer.' : ruim(texto); if (erro) { ms(erro); return; }
      await lerRespostas(meuHub()).catch(() => {}); if (f !== ficha || !$('dv-av')) return; if (corrigeNaHora(f)) { ms('Corrija o texto para continuar.'); return; }
      b.disabled = true;
      if (!f.visto && !dado) { ms('Conferindo com o SOP…'); const p = await parecidos({ ...f, q }); if (f !== ficha || !$('dv-av')) return; f.visto = true; if (p) { $('dv-av').innerHTML = p; ms(''); b.textContent = 'Salvar assim mesmo'; b.disabled = false; return; } }
      ms('Gravando…');
      try {
        const at = Date.now(), base = { q, ops: f.op, hub: (pessoa() || {}).hubName || '', modulo: f.modulo, tipo: dado ? 'dado' : 'processo', por: autor(), at }, p = { q, texto, por: autor(), at };
        if (chefia()) { if (f.k) await corrige(f.k, f.x, { q, texto }); else await grava('respostas/' + f.id, { ...base, texto }); }
        else if (f.k) await corrige(f.k, f.x, { proposta: p }); else await grava('respostas/' + f.id, { ...base, texto: '', proposta: p });
        for (const p of f.peds || []) await grava('pedidos/' + p, null).catch(() => {});      // a pergunta sai da fila
        ficha = null; parte = dado ? 'dado' : 'processo'; await listaProcessos(dado ? (chefia() ? 'Explicação salva.' : 'Enviado. Um gestor vai conferir e aprovar.') : chefia() ? 'Processo salvo. A barra já responde com ele.' : 'Enviado. A barra passa a responder com ele quando um gestor aprovar.');
      } catch (e) { b.disabled = /sem internet/.test(e.message); ms(motivo(e)); if (b.disabled) ficha = null; }      // sem internet já está na fila: não envia em dobro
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
      const l = $('dv-banco'); if (!l) return; const antigo = $('dv-regra'), guardaRegra = antigo && Object.fromEntries([['aberta', antigo.open], ...[...antigo.querySelectorAll('[data-rg]')].map((c) => [c.dataset.rg, c.value])]);
      const rasc = {}, foco = (doc.activeElement && doc.activeElement.dataset || {}).k; l.querySelectorAll('textarea[data-k]').forEach((t) => { rasc[t.dataset.k] = t.value; });
      const quem = (x) => `${esc((x.por || {}).nome || '—')} (${esc((x.por || {}).ops || '—')}), ${data(x.at)}`, bt = (cor, a, k, t) => `<button class="btn btn-${cor} btn-sm" data-bk="${a}|${esc(k)}">${t}</button>`;
      const caixa = (k, v) => `<textarea class="form-control" maxlength="1500" data-k="${esc(k)}" placeholder="Escreva a resposta. Um passo por linha." aria-label="Resposta">${esc(rasc[k] != null ? rasc[k] : v)}</textarea>`;
      const rs = Object.entries(global.GIA_KB._S.extra || {}).filter(([, x]) => x.texto && !x.tirada && x.tipo !== 'dado').sort((a, b) => b[1].at - a[1].at);
      l.innerHTML = `<h4>Falta responder: ${pedidos.length}</h4>${pedidos.map(([k, x]) => `<div class="dv-c am"><small>${esc(x.ops)} · ${quem(x)}</small><p><b>${esc(x.q)}</b></p>${caixa(k, '')}${bt('primary', 'por', k, 'Adicionar ao banco')}${bt('secondary', 'nao', k, 'Descartar')}<small data-ms></small></div>`).join('') || '<p>Nada pendente.</p>'}
        <h4 style="margin-top:20px">Respostas adicionadas: ${rs.length}</h4><p class="dv-n">Separadas do SOP oficial. O G.ia usa nas mesas e nos módulos.</p>${rs.map(([k, x]) => `<div class="dv-c"><small>${esc(x.ops)}${x.modulo ? ` · ${esc(nomeMod(x.modulo))}` : ''} · ${quem(x)}${x.editada ? ` · corrigida por ${esc(x.editada.nome || x.editada.ops)}, ${data(x.editada.at)}` : ''}</small><p><b>${esc(x.q)}</b></p>${x.contra ? `<p><b>Parado:</b> ${esc(contra(x.q, x.texto, x.ops))}</p>` : ''}${editando === k ? caixa(k, x.texto) + bt('primary', 'salva', k, 'Salvar') + bt('secondary', 'volta', k, 'Cancelar') : passos(String(x.texto).split(/\n+/).filter(Boolean)) + bt('secondary', 'edita', k, 'Corrigir') + bt('secondary', 'tira', k, 'Tirar')}<small data-ms></small></div>`).join('') || '<p>Nenhuma ainda.</p>'}`;
      const gs = Object.entries({ ...global.GIA_KB.REGRAS, ...(global.GIA_KB._S.regras || {}) }).filter(([, g]) => g && !g.tirada), cp = (n, r, ex) => `<label>${r}<${n === 'errado' ? 'textarea' : 'input'} class="form-control" data-rg="${n}" maxlength="300" placeholder="${ex}">${n === 'errado' ? '</textarea>' : ''}</label>`;
      l.insertAdjacentHTML('beforeend', `<h4 style="margin-top:20px">Regras que o G.ia corrige: ${gs.length}</h4><p class="dv-n">Texto da equipe que for contra uma regra não vira resposta. O G.ia só percebe as frases cadastradas aqui.</p>${gs.map(([k, g]) => `<div class="dv-c"><small>${esc(g.ops)}${g.por ? ` · ${quem(g)}` : ' · já vem no G.ia'}</small><p><b>Errado:</b> ${esc(String(g.errado).split(/\n+/).join('; '))}</p><p><b>Certo:</b> ${esc(g.certo)}</p>${cartaoRegra(g)}${g.por ? bt('secondary', 'semregra', k, 'Tirar regra') : ''}<small data-ms></small></div>`).join('')}
        <details id="dv-regra"><summary>Cadastrar regra</summary>${cp('errado', 'O que está errado, uma frase por linha', 'receber em massa')}${cp('certo', 'O certo', 'Receba um por um.')}${cp('motivo', 'Por quê', 'O pacote que faltar fica por conta do hub.')}${cp('fonte', 'Onde está no SOP', 'SOP LM, item 4.6')}<label>Operação<select class="form-control" data-rg="ops"><option>LM</option><option>FM</option></select></label>${bt('primary', 'regra', '', 'Salvar regra')}<small data-ms></small></details>`);
      const rr = $('dv-regra'); if (guardaRegra) { rr.open = guardaRegra.aberta; rr.querySelectorAll('[data-rg]').forEach((c) => { if (guardaRegra[c.dataset.rg]) c.value = guardaRegra[c.dataset.rg]; }); }
      if (foco) l.querySelectorAll('textarea').forEach((t) => { if (t.dataset.k === foco) t.focus(); });
    }
    async function cliqueBanco(ev) {
      const b = ev.target.closest('[data-bk]'); if (!b) return; const [a, k] = b.dataset.bk.split('|'), cx = b.parentNode, ms = cx.querySelector('[data-ms]'), t = ((cx.querySelector('textarea') || {}).value || '').trim();
      if (a === 'edita' || a === 'volta') { editando = a === 'edita' ? k : ''; desenhaBanco(); return; }
      const alvo = a === 'por' ? (pedidos.find((p) => p[0] === k) || [])[1] : (global.GIA_KB._S.extra || {})[k], erro = (a === 'por' || a === 'salva') && (ruim(t) || (alvo && contra(alvo.q, t, alvo.ops))); if (erro) { ms.textContent = erro; return; }
      const rg = {}; if (a === 'regra') { cx.querySelectorAll('[data-rg]').forEach((c) => { rg[c.dataset.rg] = c.value.trim(); }); const e = rg.errado.split(/\n+/).some((f) => f.trim().split(/\s+/).length < 2) ? 'Escreva o errado com pelo menos duas palavras por linha.' : rg.certo.length < 5 ? 'Escreva o que é certo.' : ''; if (e) { ms.textContent = e; return; } }
      if (a === 'semregra' && !b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Confirmar: tirar a regra'; return; }
      if ((a === 'tira' || a === 'nao') && !b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = a === 'tira' ? 'Confirmar: tirar a resposta' : 'Confirmar: descartar a pergunta'; return; }
      b.disabled = true; ms.textContent = 'Gravando…'; const quem = { ...autor(), at: Date.now() };
      try {
        if (a === 'por') { const x = pedidos.find((p) => p[0] === k)[1]; await adicionar({ ...x, op: x.ops }, t); await grava('pedidos/' + k, null); }
        else if (a === 'regra') { await grava('regras/' + novoId(), { ...rg, por: autor(), at: Date.now() }); $('dv-regra').remove(); }
        else if (a === 'semregra') await grava(`regras/${k}/tirada`, quem);
        else if (a === 'nao') await grava('pedidos/' + k, null);
        else if (a === 'tira') await grava(`respostas/${k}/tirada`, quem);      // fica guardada no banco, mas o G.ia para de usar
        else { await corrige(k, global.GIA_KB._S.extra[k], { texto: t }); editando = ''; }
        await lerRespostas('', true); desenhaBanco();
      } catch (e) { b.disabled = false; ms.textContent = motivo(e); }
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
