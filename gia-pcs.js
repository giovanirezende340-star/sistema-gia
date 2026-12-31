/* G.ia — PCs das mesas. A mesa entra sem senha; em troca, cada computador é liberado uma única vez por quem tem acesso.
 * O PC mostra um código de 6 números (mesa.html); o líder digita esse código aqui e o banco passa a reconhecer aquele navegador.
 *   giaPcsPedidos/<uid>  {codigo, mesa, at}               o próprio PC grava; some quando é liberado
 *   giaPcs/<uid>         {nome, hub, por:{nome, ops}, at}  grava administrador, gestor, líder, supervisor e quem foi marcado. Apagar = tirar a liberação
 *   giaProfiles/<chave>/liberaPc  {por, at}  pessoa marcada pelo administrador para liberar PC (pedido do Giovani, 30/12/2026). Só abre esta tela, nada mais de Configurações
 * O código é digitado, nunca escolhido numa lista: assim ninguém libera sem querer o pedido de um aparelho de fora.
 * A trava de verdade é a regra do Firebase; aqui é só a tela. */
(function (global) {
  'use strict';
  if (global.GIA_PCS) return;
  const doc = global.document, VIEW = 'view-pcs', $ = (id) => doc.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
  const CHEFIA = ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR'], papel = (u) => String((u || {}).role || '').toUpperCase(), admin = () => papel(pessoa()) === 'ADMIN';
  const daqui = (u) => { const c = global.GIA_CENTRAL; return Boolean(u && u.cloud && !(c && c.outroHub && c.outroHub())); };
  const pode = () => { const u = pessoa(); return daqui(u) && (CHEFIA.includes(papel(u)) || eu.sim); };
  /* esta pessoa foi marcada? Escuta só o próprio campo (uma leitura pequena): marcar ou tirar vale na hora, sem sair e entrar */
  const eu = { id: '', sim: false, solta: null };
  function vigia() {
    const u = pessoa(), id = daqui(u) && papel(u) === 'ANALISTA' ? String(u.id || '') : '';
    if (id === eu.id) return; if (eu.solta) eu.solta(); eu.id = id; eu.sim = false; eu.solta = null; if (!id) return;
    const falhou = () => { if (eu.id === id) { eu.id = ''; eu.sim = false; eu.solta = null; } };      // tenta de novo na próxima volta
    global.GIA_FM.fb().then(async (db) => {
      const c = global.firebase.auth().currentUser, k = c && (await prazo(db.ref('giaUid/' + c.uid).once('value'))).val(); if (eu.id !== id) return; if (!k) { falhou(); return; }
      const r = db.ref('giaProfiles/' + k + '/liberaPc'), f = (s) => { if (eu.id !== id) return; const antes = eu.sim; eu.sim = s.exists(); if (antes !== eu.sim) { try { const M = global.GIA_MODULOS; M.esconder(M.abre(pessoa())); } catch (_) {} coloca(); const v = $(VIEW); if (v && !eu.sim) v.innerHTML = '<div class="panel-box"><p>Você não está mais marcado para liberar computador. Fale com o administrador.</p></div>'; else if (v && v.classList.contains('active')) abre(); } };
      eu.solta = () => r.off('value', f); r.on('value', f, falhou);
    }).catch(falhou);
  }
  const prazo = (p) => Promise.race([p, new Promise((_, erro) => setTimeout(() => erro(new Error('sem internet')), 15000))]);
  const motivo = (e) => (/sem internet/.test(e.message) ? 'Sem internet agora. Confira a lista antes de tentar de novo.' : 'O banco recusou e nada mudou. Avise o administrador.');
  const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  let pcs = {};

  async function ler() {
    const l = $('pcs-lista'); if (!l) return;
    try { pcs = (await prazo((await global.GIA_FM.fb()).ref('giaPcs').once('value'))).val() || {}; lista(); } catch (e) { l.innerHTML = `<p>Não consegui ler a lista agora. ${/sem internet/.test(e.message) ? 'Confira a internet.' : 'O banco recusou a leitura.'}</p>`; }
  }
  function lista() {
    const ps = Object.entries(pcs).sort((a, b) => String(a[1].nome).localeCompare(String(b[1].nome), 'pt-BR', { numeric: true }));
    $('pcs-n').textContent = `Computadores liberados: ${ps.length}`;
    $('pcs-lista').innerHTML = ps.length ? `<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Computador</th><th>Liberado por</th><th>Data</th><th></th></tr></thead><tbody>${ps.map(([k, x]) => `<tr><td><b>${esc(x.nome)}</b></td><td>${esc((x.por || {}).nome || '—')} (${esc((x.por || {}).ops || '—')})</td><td>${quando(x.at)}</td><td><button class="btn btn-secondary btn-sm" data-tira="${esc(k)}">Tirar</button></td></tr>`).join('')}</tbody></table></div>` : '<p>Nenhum computador liberado ainda.</p>';
  }
  async function liberar(ev) {
    ev.preventDefault(); const c = $('pcs-codigo').value.replace(/\D/g, ''), nome = $('pcs-nome').value.trim().replace(/\s+/g, ' '), ms = $('pcs-ms'), b = $('pcs-ok'), u = pessoa() || {};
    if (c.length !== 6) { ms.textContent = 'O código tem 6 números. Ele aparece na tela do computador da mesa.'; return; }
    if (nome.length < 3) { ms.textContent = 'Dê um nome ao computador, por exemplo Mesa 05.'; return; }
    b.disabled = true; ms.textContent = 'Procurando o código…';
    try {
      const db = await global.GIA_FM.fb(), v = (await prazo(db.ref('giaPcsPedidos').orderByChild('codigo').equalTo(c).once('value'))).val() || {}, ids = Object.keys(v);
      if (ids.length !== 1) { ms.textContent = ids.length ? 'Dois computadores estão com esse código. Recarregue a página da mesa para gerar outro.' : 'Código não encontrado. Confira os números na tela da mesa.'; b.disabled = false; return; }
      await prazo(db.ref().update({ ['giaPcs/' + ids[0]]: { nome, hub: u.hubName || '', por: { nome: u.name || '', ops: String(u.id || '') }, at: Date.now() }, ['giaPcsPedidos/' + ids[0]]: null }));
      try { registrarLog('PC_LIBERADO', '-', `Computador liberado: ${nome}`); } catch (_) {}
      $('pcs-codigo').value = $('pcs-nome').value = ''; ms.textContent = `Computador ${nome} liberado. A tela da mesa entra sozinha.`; await ler();
    } catch (e) { ms.textContent = motivo(e); }
    b.disabled = false;
  }
  async function tirar(ev) {
    const b = ev.target.closest('[data-tira]'); if (!b) return; const k = b.dataset.tira;
    if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Confirmar: tirar'; return; }
    b.disabled = true; try { await prazo((await global.GIA_FM.fb()).ref('giaPcs/' + k).remove()); try { registrarLog('PC_TIRADO', '-', `Computador sem liberação: ${(pcs[k] || {}).nome || ''}`); } catch (_) {} $('pcs-ms').textContent = 'Liberação tirada. Esse computador passa a pedir um código.'; await ler(); } catch (e) { $('pcs-ms').textContent = motivo(e); b.disabled = false; }
  }
  /* ---------- quem pode liberar: só o administrador vê e marca ---------- */
  let gente = {};
  const podeMarcar = (x) => Boolean(x && papel(x) === 'ANALISTA' && x.active !== false && /^(lm|fm)hubmscampogrande(02)?$/.test(String(x.hubName || '').toLowerCase().replace(/[^a-z0-9]/g, '')));
  async function lerGente() {
    const l = $('pcs-gente'); if (!l) return;
    try { gente = (await prazo((await global.GIA_FM.fb()).ref('giaProfiles').once('value'))).val() || {}; } catch (e) { l.innerHTML = `<p>Não consegui ler as pessoas agora. ${/sem internet/.test(e.message) ? 'Confira a internet.' : 'O banco recusou a leitura.'}</p>`; return; }
    const todos = Object.entries(gente).filter(([, x]) => x && x.name).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), 'pt-BR')), sim = todos.filter(([, x]) => x.liberaPc);
    const s = $('pcs-quem'), livres = todos.filter(([, x]) => podeMarcar(x) && !x.liberaPc);
    s.innerHTML = `<option value="">${livres.length ? 'Escolha a pessoa' : 'Ninguém para marcar'}</option>` + livres.map(([k, x]) => `<option value="${esc(k)}">${esc(x.name)} (${esc(x.id)})</option>`).join('');
    l.innerHTML = sim.length ? `<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Pessoa</th><th>Marcada em</th><th></th></tr></thead><tbody>${sim.map(([k, x]) => `<tr><td><b>${esc(x.name)}</b> (${esc(x.id)})</td><td>${x.liberaPc.at ? quando(x.liberaPc.at) : '—'}</td><td><button class="btn btn-secondary btn-sm" data-desmarca="${esc(k)}">Tirar permissão</button></td></tr>`).join('')}</tbody></table></div>` : '<p>Ninguém marcado ainda.</p>';
  }
  async function marca(k, sim) {
    const ms = $('pcs-ms2'), x = gente[k], u = pessoa() || {}; if (!x || !admin()) return;
    ms.textContent = 'Salvando…';
    try {
      /* confere de novo: gravar em cadastro removido criaria um pela metade */
      const db = await global.GIA_FM.fb(); if (sim && !(await prazo(db.ref('giaProfiles/' + k + '/id').once('value'))).exists()) { ms.textContent = 'Esse cadastro não existe mais.'; await lerGente(); return; }
      await prazo(db.ref('giaProfiles/' + k + '/liberaPc').set(sim ? { por: String(u.name || ''), at: Date.now() } : null));
      try { registrarLog(sim ? 'PC_PERMISSAO' : 'PC_PERMISSAO_TIRADA', '-', `${x.name} (${x.id})`); } catch (_) {}
      ms.textContent = sim ? `${x.name} já pode liberar computador.` : `${x.name} não libera mais computador.`; await lerGente();
    } catch (e) { ms.textContent = motivo(e); }
  }
  function abre() {
    const v = $(VIEW); if (!v || !pode()) return;
    if (!$('pcs-f') || Boolean($('pcs-adm')) !== admin()) {
      v.innerHTML = `<div class="panel-box" data-gia-no-translate><div class="panel-title"><span>PCs das mesas</span></div>
        <p style="font-size:14px;line-height:1.5;color:var(--text-muted);margin-bottom:12px">A mesa entra sem senha. Cada computador é liberado uma única vez: abra a página da mesa nele, veja o código e digite aqui.</p>
        <form id="pcs-f" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1 1 170px"><label style="display:block;font-size:14px;margin-bottom:6px" for="pcs-codigo">Código na tela da mesa</label><input id="pcs-codigo" class="form-control" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="000 000"></div><div style="flex:1 1 170px"><label style="display:block;font-size:14px;margin-bottom:6px" for="pcs-nome">Nome do computador</label><input id="pcs-nome" class="form-control" maxlength="40" autocomplete="off" placeholder="Mesa 05"></div><button class="btn btn-primary" id="pcs-ok">Liberar computador</button></form>
        <p id="pcs-ms" role="status" style="font-size:14px;min-height:22px;margin-top:10px"></p></div>
        <div class="panel-box" data-gia-no-translate><div class="panel-title"><span id="pcs-n">Computadores liberados: —</span></div><div id="pcs-lista"><p>Lendo…</p></div></div>
        ${admin() ? `<div class="panel-box" data-gia-no-translate id="pcs-adm"><div class="panel-title"><span>Quem pode liberar</span></div>
        <p style="font-size:14px;line-height:1.5;color:var(--text-muted);margin-bottom:12px">Gestor, líder e supervisor já podem. Marque aqui quem mais cuida disso no turno. A pessoa só ganha esta tela, sem o resto das Configurações.</p>
        <form id="pcs-f2" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1 1 240px"><label style="display:block;font-size:14px;margin-bottom:6px" for="pcs-quem">Pessoa</label><select id="pcs-quem" class="form-control"><option value="">Lendo…</option></select></div><button class="btn btn-primary">Dar permissão</button></form>
        <p id="pcs-ms2" role="status" style="font-size:14px;min-height:22px;margin-top:10px"></p><div id="pcs-gente"><p>Lendo…</p></div></div>` : ''}`;
      if (admin()) {
        $('pcs-f2').onsubmit = (ev) => { ev.preventDefault(); const k = $('pcs-quem').value; if (k) marca(k, true); else $('pcs-ms2').textContent = 'Escolha a pessoa na lista.'; };
        $('pcs-gente').onclick = (ev) => { const b = ev.target.closest('[data-desmarca]'); if (b) marca(b.dataset.desmarca, false); };
      }
      $('pcs-f').onsubmit = liberar; $('pcs-lista').onclick = tirar;
    }
    $('pcs-ms').textContent = ''; ler(); if (admin()) lerGente();
  }
  function coloca() {
    vigia();
    if (!$(VIEW)) { const h = doc.querySelector('.content-scroll'); if (h) h.insertAdjacentHTML('beforeend', `<section id="${VIEW}" class="view-section"></section>`); }
    const idioma = $('menu-language-btn'); let b = doc.querySelector('[data-pcs-nav]');
    if (idioma && !b) { b = doc.createElement('button'); b.className = 'nav-item'; b.setAttribute('data-pcs-nav', ''); b.setAttribute('onclick', `openView('${VIEW}', 'Configurações / PCs das mesas', this)`); b.textContent = 'PCs das mesas'; idioma.after(b); }
    if (b) { const d = pode() ? '' : 'none'; if (b.style.display !== d) b.style.display = d; }
    if (typeof global.openView === 'function' && !global.openView.__pcs) {
      const antes = global.openView, w = function (v) { const r = antes.apply(this, arguments); if (v === VIEW) abre(); return r; };
      Object.keys(antes).forEach((k) => { w[k] = antes[k]; }); w.__pcs = true; global.openView = w;
    }
  }
  global.GIA_PCS = { pode, marcada: () => eu.sim };
  coloca(); setInterval(coloca, 3000);
})(window);
