/* G.ia — PCs das mesas. A mesa entra sem senha; em troca, cada computador é liberado uma única vez por quem tem acesso.
 * O PC mostra um código de 6 números (mesa.html); o líder digita esse código aqui e o banco passa a reconhecer aquele navegador.
 *   giaPcsPedidos/<uid>  {codigo, mesa, at}               o próprio PC grava; some quando é liberado
 *   giaPcs/<uid>         {nome, hub, por:{nome, ops}, at}  grava só administrador, gestor, líder e supervisor. Apagar = tirar a liberação
 * O código é digitado, nunca escolhido numa lista: assim ninguém libera sem querer o pedido de um aparelho de fora.
 * A trava de verdade é a regra do Firebase; aqui é só a tela. */
(function (global) {
  'use strict';
  if (global.GIA_PCS) return;
  const doc = global.document, VIEW = 'view-pcs', $ = (id) => doc.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
  const pode = () => { const u = pessoa(), c = global.GIA_CENTRAL; return Boolean(u && u.cloud && ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR'].includes(String(u.role || '').toUpperCase()) && !(c && c.outroHub && c.outroHub())); };
  const prazo = (p) => Promise.race([p, new Promise((_, erro) => setTimeout(() => erro(new Error('sem internet')), 15000))]);
  const motivo = (e) => (/sem internet/.test(e.message) ? 'Sem internet agora. Confira a lista antes de tentar de novo.' : 'O banco recusou e nada mudou. Avise o administrador.');
  const quando = (ms) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', year: '2-digit' });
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
  function abre() {
    const v = $(VIEW); if (!v || !pode()) return;
    if (!$('pcs-f')) {
      v.innerHTML = `<div class="panel-box" data-gia-no-translate><div class="panel-title"><span>PCs das mesas</span></div>
        <p style="font-size:14px;line-height:1.5;color:var(--text-muted);margin-bottom:12px">A mesa entra sem senha. Cada computador é liberado uma única vez: abra a página da mesa nele, veja o código e digite aqui.</p>
        <form id="pcs-f" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1 1 170px"><label style="display:block;font-size:14px;margin-bottom:6px" for="pcs-codigo">Código na tela da mesa</label><input id="pcs-codigo" class="form-control" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="000 000"></div><div style="flex:1 1 170px"><label style="display:block;font-size:14px;margin-bottom:6px" for="pcs-nome">Nome do computador</label><input id="pcs-nome" class="form-control" maxlength="40" autocomplete="off" placeholder="Mesa 05"></div><button class="btn btn-primary" id="pcs-ok">Liberar computador</button></form>
        <p id="pcs-ms" role="status" style="font-size:14px;min-height:22px;margin-top:10px"></p></div>
        <div class="panel-box" data-gia-no-translate><div class="panel-title"><span id="pcs-n">Computadores liberados: —</span></div><div id="pcs-lista"><p>Lendo…</p></div></div>`;
      $('pcs-f').onsubmit = liberar; $('pcs-lista').onclick = tirar;
    }
    $('pcs-ms').textContent = ''; ler();
  }
  function coloca() {
    if (!$(VIEW)) { const h = doc.querySelector('.content-scroll'); if (h) h.insertAdjacentHTML('beforeend', `<section id="${VIEW}" class="view-section"></section>`); }
    const idioma = $('menu-language-btn'); let b = doc.querySelector('[data-pcs-nav]');
    if (idioma && !b) { b = doc.createElement('button'); b.className = 'nav-item'; b.setAttribute('data-pcs-nav', ''); b.setAttribute('onclick', `openView('${VIEW}', 'Configurações / PCs das mesas', this)`); b.textContent = 'PCs das mesas'; idioma.after(b); }
    if (b) { const d = pode() ? '' : 'none'; if (b.style.display !== d) b.style.display = d; }
    if (typeof global.openView === 'function' && !global.openView.__pcs) {
      const antes = global.openView, w = function (v) { const r = antes.apply(this, arguments); if (v === VIEW) abre(); return r; };
      Object.keys(antes).forEach((k) => { w[k] = antes[k]; }); w.__pcs = true; global.openView = w;
    }
  }
  global.GIA_PCS = { pode };
  coloca(); setInterval(coloca, 3000);
})(window);
