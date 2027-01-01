/* G.ia — Segurança, etapa 1 (aprovada pelo Giovani em 01/01/2027): SÓ registra e avisa. Nunca bloqueia, apaga nem muda permissão.
 * Plano completo: Doc "Plano de segurança do G.ia por camadas".
 *
 * Registro em giaSeg (regra própria no console, texto em /firebase fora do repositório). Sem a regra, o banco recusa em silêncio e nada muda:
 *   giaSeg/entradas/<dia>/<id>  {at, k, nome, role, ap, nav, ok}   ok=false = senha errada; k = o que foi digitado no usuário (máx. 40). Nunca a senha.
 *   giaSeg/export/<dia>/<id>    {at, k, nome, role, arq, linhas, tela}
 *   giaSeg/perm/<dia>/<id>      {at, por, o, k, antes, depois}     só o administrador grava, quando o vigia de permissões vê mudança
 *   giaSeg/marcas/<aviso>       {v: 'certo'|'falso', r, at, por}    o Giovani marca cada aviso; é assim que os limites são ajustados
 * Este arquivo só é carregado pelo index.html (via gia-central.js). mesa.html e curso.html não o carregam: mesa e notificações não mudam.
 * Nada aqui chama login: só grava quando o Firebase já tem uma conta (a página cuida do login, como sempre).
 *
 * Bots (regras fixas; os números estão em LIMITES e só mudam com o APROVADO do Giovani):
 *   coordenador  = a tela Configurações / Segurança (lê sozinho de hora em hora no G.ia do administrador, com o número de avisos no botão): junta os avisos, do mais grave ao mais leve, com a fonte; mostra as marcações e sugere ajuste
 *   entradas     = senhas erradas seguidas, muitos aparelhos no mesmo dia, aparelho novo
 *   exportação   = arquivo grande, muitas exportações no dia
 *   permissões   = cadastro novo, perfil/ativo/módulos/liberaPc mudados, administrador novo, PC liberado ou tirado, link da extensão trocado
 *   extensão     = PC numa versão diferente da configurada, PC sem gravar há muito tempo */
(function (global) {
  'use strict';
  if (global.GIA_SEG) return;
  const doc = global.document, VIEW = 'view-seguranca', TZ = 'America/Campo_Grande', $ = (id) => doc.getElementById(id);
  const LIMITES = { errosSeguidos: 5, errosJanelaMin: 15, aparelhosDia: 3, linhasGrande: 5000, exportsDia: 10, extParadoMin: 20, diasLidos: 7, falsoParaAjuste: 5, leituraMin: 60 };
  const NOME_REGRA = { erros: 'senhas erradas seguidas', aparelhos: 'muitos aparelhos no mesmo dia', novoAp: 'aparelho novo', grande: 'arquivo grande', muitos: 'muitas exportações no dia',
    perm: 'mudança de permissão', admin: 'administrador novo', pc: 'PC liberado ou tirado', link: 'link da extensão trocado', extVer: 'extensão em outra versão', extParado: 'extensão sem gravar' };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
  const papel = (u) => String((u || {}).role || '').toUpperCase();
  const admin = () => { const u = pessoa(); return Boolean(u && u.cloud && papel(u) === 'ADMIN'); };
  const dia = (ms) => new Date(ms == null ? Date.now() : ms).toLocaleDateString('en-CA', { timeZone: TZ });
  const hora = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const corta = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const chaveOk = (v) => corta(v, 60).replace(/[.#$/\[\]]/g, '_');

  /* banco só se o Firebase já tem conta: nunca provoca login anônimo */
  function banco() {
    try { const f = global.firebase; if (!f || !f.apps || !f.apps.length) return null; const c = f.auth().currentUser; return c ? f.database() : null; } catch (_) { return null; }
  }
  const TS = () => { try { return global.firebase.database.ServerValue.TIMESTAMP; } catch (_) { return Date.now(); } };
  function grava(tipo, dados) {
    const d = banco(); if (!d) return false;
    try { d.ref('giaSeg/' + tipo + '/' + dia()).push(Object.assign({ at: TS() }, dados)).catch(() => {}); return true; } catch (_) { return false; }
  }
  const aparelho = () => { try { let a = localStorage.getItem('GIA_SEG_AP'); if (!a) { a = Math.random().toString(36).slice(2, 10); localStorage.setItem('GIA_SEG_AP', a); } return a; } catch (_) { return 'sem'; } };
  const navegador = () => { const u = navigator.userAgent || ''; const b = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Outro';
    const s = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Outro'; return b + '/' + s; };
  const quem = () => { const u = pessoa() || {}; return { k: corta(u.id, 40), nome: corta(u.name, 60), role: corta(papel(u), 20) }; };

  /* ---------- registro: entradas ---------- */
  let entrou = '';
  function entrada() {
    const u = pessoa(); if (!u || !u.cloud) { entrou = ''; return; }
    const marca = dia() + '|' + String(u.id || ''); if (entrou === marca) return;
    let ja = ''; try { ja = sessionStorage.getItem('GIA_SEG_ENTROU') || ''; } catch (_) {}
    if (ja === marca) { entrou = marca; return; }
    if (grava('entradas', Object.assign(quem(), { ap: aparelho(), nav: navegador(), ok: true }))) { entrou = marca; try { sessionStorage.setItem('GIA_SEG_ENTROU', marca); } catch (_) {} }
  }
  /* senha errada: cada tentativa (botão Entrar ou Enter na senha) é olhada 6 s depois; se ninguém entrou e a página mostra #login-error,
   * conta como erro. Só observa: o login continua o mesmo. "Seu login caiu" não conta. */
  function tentativa() {
    const k = corta(($('login-user') || {}).value, 40); if (!k) return;
    setTimeout(() => {
      const u = pessoa(), e = $('login-error'); if (u || !e || e.style.display !== 'block' || /caiu/i.test(e.textContent || '')) return;
      grava('entradas', { k, nome: '', role: '', ap: aparelho(), nav: navegador(), ok: false });
    }, 6000);
  }
  let ouvindo = false;
  function olhaErro() {
    if (ouvindo) return; ouvindo = true;
    doc.addEventListener('click', (ev) => { try { const b = ev.target.closest && ev.target.closest('button'); if (b && /fazerLogin/.test(b.getAttribute('onclick') || '')) tentativa(); } catch (_) {} }, true);
    doc.addEventListener('keydown', (ev) => { try { if (ev.key === 'Enter' && ev.target && ev.target.id === 'login-pass') tentativa(); } catch (_) {} }, true);
  }

  /* ---------- registro: exportação (a página continua baixando igual; aqui só se anota) ---------- */
  let ultimo = { arq: '', at: 0 };
  const telaAgora = () => { const v = doc.querySelector('.view-section.active'); return v ? corta(v.id, 40) : ''; };
  function exportou(arq, linhas) {
    const a = corta(arq, 80), agora = Date.now(); if (!a || !pessoa()) return;
    if (ultimo.arq === a && agora - ultimo.at < 3000) return; ultimo = { arq: a, at: agora };
    grava('export', Object.assign(quem(), { arq: a, linhas: linhas == null ? -1 : Math.max(0, Math.floor(linhas)), tela: telaAgora() }));
  }
  function ganchos() {
    try {
      const P = global.HTMLAnchorElement && global.HTMLAnchorElement.prototype;
      if (P && P.click && !P.click.__seg) { const antes = P.click, w = function () { try { if (this.download) exportou(this.download, null); } catch (_) {} return antes.apply(this, arguments); }; w.__seg = true; P.click = w; }
    } catch (_) {}
    try {
      const X = global.XLSX;
      if (X && typeof X.writeFile === 'function' && !X.writeFile.__seg) {
        const antes = X.writeFile, w = function (wb, nome) {
          try { let n = 0; (wb && wb.SheetNames || []).forEach((s) => { const ws = wb.Sheets[s], r = ws && ws['!ref']; if (r) n += X.utils.decode_range(r).e.r; }); exportou(nome, n); } catch (_) {}
          return antes.apply(this, arguments);
        }; w.__seg = true; X.writeFile = w;
      }
    } catch (_) {}
  }

  /* ---------- vigias (só na tela do administrador, só leitura) ---------- */
  const prazo = (p) => Promise.race([p, new Promise((_, erro) => setTimeout(() => erro(new Error('sem internet')), 15000))]);
  const ler = (d, p) => prazo(d.ref(p).once('value')).then((s) => s.val()).catch(() => undefined);
  const diasAtras = (n) => { const l = []; for (let i = 0; i < n; i++) l.push(dia(Date.now() - i * 86400000)); return l; };
  const junta = (porDia) => { const l = []; Object.keys(porDia || {}).forEach((d) => { const v = porDia[d] || {}; Object.keys(v).forEach((id) => l.push(Object.assign({ id, dia: d }, v[id]))); }); return l.sort((a, b) => (a.at || 0) - (b.at || 0)); };
  const GRAV = { grave: 0, medio: 1, leve: 2 }, GNOME = { grave: 'Grave', medio: 'Médio', leve: 'Leve' };
  const aviso = (r, g, chave, texto, fonte, at) => ({ id: chaveOk(r + '_' + chave), r, g, texto, fonte, at: at || 0 });

  function vigiaEntradas(l) {
    const av = [], falhas = {}, dias = {}, visto = {};
    l.forEach((x) => {
      const k = String(x.k || '').toLowerCase() || '?';
      if (x.ok === false) {
        const c = (falhas[(x.ap || '?') + '|' + k] = falhas[(x.ap || '?') + '|' + k] || []); c.push(x.at || 0);
        const j = c.filter((t) => (x.at || 0) - t <= LIMITES.errosJanelaMin * 60000);
        if (j.length >= LIMITES.errosSeguidos) av.push(aviso('erros', 'grave', x.dia + '_' + x.ap + '_' + k, `${j.length} senhas erradas em ${LIMITES.errosJanelaMin} min no usuário "${k}", no mesmo aparelho (${x.nav || '—'}).`, 'Entradas', x.at));
        return;
      }
      const dk = x.dia + '|' + k; (dias[dk] = dias[dk] || {})[x.ap || '?'] = 1;
      const n = Object.keys(dias[dk]).length; if (n >= LIMITES.aparelhosDia) av.push(aviso('aparelhos', 'medio', dk, `${x.nome || k} entrou em ${n} aparelhos diferentes em ${x.dia}.`, 'Entradas', x.at));
      visto[k] = visto[k] || {}; if (Object.keys(visto[k]).length && !visto[k][x.ap]) av.push(aviso('novoAp', 'leve', k + '_' + x.ap, `${x.nome || k} entrou num aparelho novo (${x.nav || '—'}) em ${hora(x.at)}.`, 'Entradas', x.at));
      visto[k][x.ap || '?'] = 1;
    });
    return ultimoPorId(av);
  }
  function vigiaExport(l) {
    const av = [], cont = {};
    l.forEach((x) => {
      const k = String(x.k || '?'), dk = x.dia + '|' + k;
      if (x.linhas >= LIMITES.linhasGrande) av.push(aviso('grande', 'medio', x.id, `${x.nome || k} baixou "${x.arq}" com ${Number(x.linhas).toLocaleString('pt-BR')} linhas em ${hora(x.at)}.`, 'Exportação', x.at));
      cont[dk] = (cont[dk] || 0) + 1;
      if (cont[dk] >= LIMITES.exportsDia) av.push(aviso('muitos', 'medio', dk, `${x.nome || k} fez ${cont[dk]} exportações em ${x.dia}.`, 'Exportação', x.at));
    });
    return ultimoPorId(av);
  }
  const ultimoPorId = (av) => { const m = {}; av.forEach((a) => { m[a.id] = a; }); return Object.keys(m).map((k) => m[k]); };

  /* foto dos cadastros guardada só neste PC (sem nome, só o que muda acesso); mudança vira aviso e registro */
  const resumoPerfil = (p) => { p = p || {}; const a = p.acesso ? JSON.stringify(p.acesso) : ''; let h = 0; for (let i = 0; i < a.length; i++) h = (h * 31 + a.charCodeAt(i)) | 0;
    return [papel(p), p.active === false ? 'inativo' : 'ativo', corta(p.hubName, 30), p.liberaPc ? 'liberaPc' : '', a ? 'm' + (h >>> 0).toString(36) : ''].join('|'); };
  function vigiaPermissoes(perfis, pcs, ext) {
    const av = [], agora = { p: {}, pcs: Object.keys(pcs || {}).sort(), link: corta((ext || {}).extLink, 200) };
    Object.keys(perfis || {}).forEach((k) => { agora.p[k] = resumoPerfil(perfis[k]); });
    let antes = null; try { antes = JSON.parse(localStorage.getItem('GIA_SEG_FOTO') || 'null'); } catch (_) {}
    if (!antes) { try { localStorage.setItem('GIA_SEG_FOTO', JSON.stringify(agora)); } catch (_) {} return { av, primeira: true }; }
    const por = quem().nome || quem().k, reg = (o, k, a, d) => grava('perm', { por: corta(por, 60), o, k: corta(k, 60), antes: corta(a, 120), depois: corta(d, 120) });
    Object.keys(agora.p).forEach((k) => {
      const a = antes.p[k], d = agora.p[k]; if (a === d) return;
      const nome = corta((perfis[k] || {}).name || k, 60), virouAdmin = d.split('|')[0] === 'ADMIN' && (!a || a.split('|')[0] !== 'ADMIN');
      av.push(aviso(virouAdmin ? 'admin' : 'perm', virouAdmin ? 'grave' : 'medio', k + '_' + d, a ? `${nome}: acesso mudou (${a.replace(/\|m\w+$/, '|módulos')} → ${d.replace(/\|m\w+$/, '|módulos')}).` : `Cadastro novo: ${nome} (${d.split('|')[0] || 'sem perfil'}).`, 'Permissões', Date.now()));
      reg(a ? 'mudou' : 'novo', k, a || '', d);
    });
    Object.keys(antes.p).forEach((k) => { if (!(k in agora.p)) { av.push(aviso('perm', 'medio', k + '_saiu', `Cadastro ${k} não existe mais.`, 'Permissões', Date.now())); reg('saiu', k, antes.p[k], ''); } });
    const novos = agora.pcs.filter((k) => antes.pcs.indexOf(k) < 0), saiu = antes.pcs.filter((k) => agora.pcs.indexOf(k) < 0);
    if (novos.length || saiu.length) { av.push(aviso('pc', 'leve', novos.concat(saiu).join('_').slice(0, 50), `PCs das mesas: ${novos.length} liberado(s) e ${saiu.length} tirado(s) desde a última olhada.`, 'Permissões', Date.now())); reg('pcs', '-', String(antes.pcs.length), String(agora.pcs.length)); }
    if (antes.link !== agora.link) { av.push(aviso('link', 'grave', agora.link.slice(-40), `O link "Baixar extensão" mudou para ${agora.link || '(vazio)'}.`, 'Permissões', Date.now())); reg('link', '-', antes.link, agora.link); }
    try { localStorage.setItem('GIA_SEG_FOTO', JSON.stringify(agora)); } catch (_) {}
    return { av, primeira: false };
  }
  function vigiaExtensao(estado, ext) {
    const av = [], quer = corta((ext || {}).extVersion, 20);
    Object.keys(estado || {}).forEach((pc) => {
      const e = estado[pc] || {}, at = Date.parse(e.at || '') || Number(e.at) || 0, fim = String(pc).slice(-4), ver = corta(e.ver, 20);
      if (quer && ver && ver !== quer) av.push(aviso('extVer', 'leve', pc + '_' + ver, `PC …${fim} está na extensão ${ver}; a configurada é ${quer}.`, 'Extensão', at));
      if (at && Date.now() - at > LIMITES.extParadoMin * 60000) av.push(aviso('extParado', 'medio', pc + '_' + dia(), `PC …${fim} não grava desde ${hora(at)}.`, 'Extensão', at));
    });
    return av;
  }

  /* ---------- coordenador: a tela ---------- */
  const S = { av: [], marcas: {}, lendo: false, msg: '', primeira: false, lido: 0 };
  async function olhar() {
    const d = banco(); if (!d || !admin() || S.lendo) return; S.lendo = true; S.msg = 'Lendo…'; desenha();
    const dias = diasAtras(LIMITES.diasLidos), porDia = async (tipo) => { const o = {}; await Promise.all(dias.map(async (x) => { o[x] = await ler(d, 'giaSeg/' + tipo + '/' + x); })); return o; };
    const [ent, exp, perfis, pcs, ext, est, marcas] = await Promise.all([porDia('entradas'), porDia('export'), ler(d, 'giaProfiles'), ler(d, 'giaPcs'), ler(d, 'giaAccess/ext'), ler(d, 'giaFm/lmApiEstado/' + dia()), ler(d, 'giaSeg/marcas')]);
    const semSeg = Object.keys(ent).every((x) => ent[x] === undefined) && marcas === undefined;
    const P = perfis === undefined ? { av: [], primeira: false } : vigiaPermissoes(perfis || {}, pcs || {}, ext || {});
    S.av = [].concat(vigiaEntradas(junta(ent)), vigiaExport(junta(exp)), P.av, vigiaExtensao(est || {}, ext || {}))
      .sort((a, b) => GRAV[a.g] - GRAV[b.g] || (b.at || 0) - (a.at || 0));
    S.marcas = marcas || {}; S.primeira = P.primeira; S.lendo = false;
    S.msg = semSeg ? 'O banco ainda não deixa ler giaSeg: cole a regra do giaSeg no console para os registros começarem. Permissões e extensão já são vigiados.' : `Lido às ${hora(Date.now())}, últimos ${LIMITES.diasLidos} dias.`;
    S.lido = Date.now(); desenha(); selo();
  }
  /* número no botão Segurança: avisos ainda não marcados como certo ou alarme falso */
  function selo() {
    const b = doc.querySelector('[data-seg-nav]'); if (!b) return;
    const n = S.av.filter((a) => !(S.marcas[a.id] || {}).v).length, t = n ? `Segurança (${n})` : 'Segurança';
    if (b.textContent !== t) b.textContent = t;
  }
  /* leitura sozinha de hora em hora (decisão do Giovani, 01/01/2027), só no G.ia aberto do administrador; a primeira logo depois de entrar */
  function deHora() { if (admin() && banco() && !S.lendo && Date.now() - (S.lido || 0) >= LIMITES.leituraMin * 60000) olhar(); }
  function ajustes() {
    const c = {}; Object.keys(S.marcas).forEach((id) => { const m = S.marcas[id] || {}; if (!m.r) return; c[m.r] = c[m.r] || { certo: 0, falso: 0 }; if (m.v === 'falso') c[m.r].falso++; else if (m.v === 'certo') c[m.r].certo++; });
    return Object.keys(c).filter((r) => c[r].falso >= LIMITES.falsoParaAjuste && c[r].falso / (c[r].falso + c[r].certo) >= 0.6)
      .map((r) => `${NOME_REGRA[r] || r}: ${c[r].falso} alarmes falsos e ${c[r].certo} certos. Sugiro mudar o limite desta regra; só muda com o seu APROVADO.`);
  }
  function desenha() {
    const v = $(VIEW); if (!v) return;
    if (!admin()) { v.innerHTML = '<div class="panel-box"><p>Só o administrador vê esta tela.</p></div>'; return; }
    const linha = (a) => { const m = S.marcas[a.id] || {}; return `<tr><td><b>${GNOME[a.g]}</b></td><td>${esc(a.texto)}</td><td>${esc(a.fonte)}</td><td style="white-space:nowrap">${m.v ? (m.v === 'certo' ? 'Marcado: certo' : 'Marcado: alarme falso') : `<button class="btn" data-seg="certo" data-id="${esc(a.id)}" data-r="${esc(a.r)}">Certo</button> <button class="btn" data-seg="falso" data-id="${esc(a.id)}" data-r="${esc(a.r)}">Alarme falso</button>`}</td></tr>`; };
    const aj = ajustes();
    v.innerHTML = `<div class="panel-box" data-gia-no-translate><div class="panel-title"><span>Segurança</span><button class="btn" id="seg-ler" style="margin-left:auto">Ler agora</button></div>
      <p style="font-size:14px;line-height:1.5;color:var(--text-muted);margin-bottom:12px">Os vigias só avisam: nada é bloqueado, apagado ou mudado aqui. Marque cada aviso como certo ou alarme falso; com as marcações, o coordenador sugere qual limite mudar.</p>
      <p role="status" style="font-size:14px;margin-bottom:10px">${esc(S.msg)}${S.primeira ? ' Primeira foto dos cadastros guardada neste PC: as mudanças aparecem a partir da próxima leitura.' : ''}</p>
      ${S.av.length ? `<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Nível</th><th>Aviso</th><th>Vigia</th><th></th></tr></thead><tbody>${S.av.map(linha).join('')}</tbody></table></div>` : (S.lendo ? '' : '<p>Nenhum aviso agora.</p>')}</div>
      <div class="panel-box" data-gia-no-translate><div class="panel-title"><span>Ajustes sugeridos pelo coordenador</span></div>${aj.length ? '<ul>' + aj.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '<p>Nenhum ainda. Aparece quando uma regra junta alarmes falsos demais.</p>'}
      <p style="font-size:13px;color:var(--text-muted);margin-top:8px">Limites de hoje: ${LIMITES.errosSeguidos} senhas erradas em ${LIMITES.errosJanelaMin} min, ${LIMITES.aparelhosDia} aparelhos no dia, ${LIMITES.linhasGrande.toLocaleString('pt-BR')} linhas, ${LIMITES.exportsDia} exportações no dia, extensão parada há ${LIMITES.extParadoMin} min.</p></div>`;
    $('seg-ler').onclick = olhar;
    v.querySelectorAll('[data-seg]').forEach((b) => { b.onclick = () => marcar(b.dataset.id, b.dataset.r, b.dataset.seg); });
  }
  function marcar(id, r, val) {
    const d = banco(); if (!d || !admin()) return;
    const m = { v: val === 'falso' ? 'falso' : 'certo', r: corta(r, 20), at: TS(), por: corta(quem().nome || quem().k, 60) };
    d.ref('giaSeg/marcas/' + chaveOk(id)).set(m).then(() => { S.marcas[id] = m; desenha(); selo(); }).catch(() => { S.msg = 'O banco não aceitou a marcação. Confira a regra do giaSeg.'; desenha(); });
  }

  /* ---------- botão em Configurações, ao lado de "PCs das mesas" (só o administrador vê) ---------- */
  function coloca() {
    if (!$(VIEW)) { const h = doc.querySelector('.content-scroll'); if (h) h.insertAdjacentHTML('beforeend', `<section id="${VIEW}" class="view-section"></section>`); }
    const idioma = $('menu-language-btn'); let b = doc.querySelector('[data-seg-nav]');
    if (idioma && !b) { b = doc.createElement('button'); b.className = 'nav-item'; b.setAttribute('data-seg-nav', ''); b.setAttribute('onclick', `openView('${VIEW}', 'Configurações / Segurança', this)`); b.textContent = 'Segurança'; idioma.after(b); }
    if (b) { const d = admin() ? '' : 'none'; if (b.style.display !== d) b.style.display = d; }
    if (typeof global.openView === 'function' && !global.openView.__seg) {
      const antes = global.openView, w = function (v) { const r = antes.apply(this, arguments); if (v === VIEW) { desenha(); olhar(); } return r; };
      Object.keys(antes).forEach((k) => { w[k] = antes[k]; }); w.__seg = true; global.openView = w;
    }
  }
  function volta() { try { ganchos(); entrada(); olhaErro(); coloca(); deHora(); } catch (_) {} }
  global.GIA_SEG = { LIMITES, registra: grava, vigias: { entradas: vigiaEntradas, export: vigiaExport, permissoes: vigiaPermissoes, extensao: vigiaExtensao }, olhar };
  volta(); setInterval(volta, 3000);
})(window);
