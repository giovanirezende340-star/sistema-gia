/* G.ia — acesso por módulos. Cada função já vem com o seu módulo; o Giovani soma extras (módulo inteiro ou aba avulsa).
 *
 * No cadastro (giaProfiles/<chave>/acesso): { v: 1, funcao, modulos: [...], telas: [...] }. "telas" são as abas avulsas.
 * Cadastro SEM esse campo é de antes dos módulos: abre o que já abria (allowedViews) e mais os módulos, até o Giovani
 * tirar em Permissões (decisão dele, 25/12/2026). O FM só vai para quem é do setor FM (doFM). Vale só para analista, líder e gestor de Campo Grande: ver liberado().
 * Para criar módulo: uma linha em MODULOS e as abas dele em TELAS. Para criar função: uma linha em FUNCOES.
 * Isto organiza a tela. Quem protege o dado de verdade são as regras do Firebase. */
(function (global) {
  'use strict';
  if (global.GIA_MODULOS) return;
  const doc = global.document;

  const MODULOS = { INVENTARIO: 'Inventário', PRODUTIVIDADE: 'Produtividade', FM: 'FM (First Mile)' };
  /* [aba, nome, módulo]. COMUM = todos com acesso por módulo têm. AVULSA = só quando o Giovani marca. */
  const TELAS = [
    ['view-inventario', 'Inventário', 'INVENTARIO'], ['view-erros', 'Erros de Sorting e Etiqueta', 'INVENTARIO'],
    ['view-dashboard', 'Visão Geral do Dia', 'PRODUTIVIDADE'], ['view-rotas', 'Rotas & Gaiolas', 'PRODUTIVIDADE'], ['view-recebimento', 'Recebimento (Meta & Ritmo)', 'PRODUTIVIDADE'],
    ['view-descarga', 'Descarregamento', 'PRODUTIVIDADE'], ['view-xpt', 'XPT expedido', 'PRODUTIVIDADE'], ['view-escalas', 'Escalas & Produção', 'PRODUTIVIDADE'],
    ['view-coleta', 'Coleta de Volumosos', 'PRODUTIVIDADE'], ['view-realocar', 'Realocar (Não Coube)', 'PRODUTIVIDADE'], ['view-salvamento', 'Salvamento / Etiqueta PDF', 'PRODUTIVIDADE'], ['view-mapa', 'Mapa Estilo Circuit', 'PRODUTIVIDADE'],
    ['view-auditoria', 'Monitor VT e Mesas', 'PRODUTIVIDADE'], ['view-auditoria-live', 'Mesas & Rotas ao Vivo', 'PRODUTIVIDADE'], ['view-auditoria-operadores', 'Operadores & Histórico', 'PRODUTIVIDADE'],
    ['view-auditoria-alertas', 'Alertas de Tempo & Pacotes', 'PRODUTIVIDADE'], ['view-incorretos', 'Incorretos na conferência', 'PRODUTIVIDADE'], ['view-salvamento-pacotes', 'Salvamento de Pacotes', 'PRODUTIVIDADE'],
    ['view-logs', 'Histórico & Rastreabilidade', 'PRODUTIVIDADE'], ['view-historico', 'Histórico por Data', 'PRODUTIVIDADE'],
    ['view-fm', 'FM (todas as abas)', 'FM'], ['view-fm-ritmo', 'Ritmo FM', 'FM'], ['view-radar', 'Radar G.ia (alertas)', 'FM'], ['view-reportes-ia', 'Reportes IA', 'FM'], ['view-reporte-diario', 'Reporte Diário', 'FM'], ['view-fm-extensao', 'Extensão & Instruções', 'FM'],
    ['view-romaneio', 'Importar / Exportar Dia', 'COMUM'], ['view-estudos', 'Estudos & Assistente', 'COMUM'], ['view-idioma', 'Idioma', 'COMUM'],
    ['view-config', 'Configurações (raio, capacidade)', 'AVULSA']
  ];
  /* abas que a própria tela só abre para certos perfis: não oferecer para os outros, senão o botão aparece e não funciona */
  const SO_PERFIL = { 'view-escalas': ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR'], 'view-reportes-ia': ['ADMIN', 'GESTOR'], 'view-historico': ['ADMIN'] };
  const FORA_DO_CURSO = ['view-inventario', 'view-erros', 'view-descarga', 'view-xpt', 'view-incorretos', 'view-fm'];
  /* role = perfil que o banco e as telas já conhecem (não criar perfil novo: as regras do Firebase não o conhecem).
   * fixos = módulos que já vêm marcados. solto = o Giovani escolhe tudo. especial = não usa módulo, segue como sempre foi. */
  const FUNCOES = {
    LIDER: { nome: 'Líder', role: 'LIDER', fixos: (ops) => [...(/LM/.test(ops) || !ops ? ['PRODUTIVIDADE'] : []), ...(/FM/.test(ops) ? ['FM'] : [])] },
    PARCEL: { nome: 'Parcel', role: 'ANALISTA', fixos: () => ['PRODUTIVIDADE'], ops: 'LM' },
    ANALISTA_INV: { nome: 'Analista de Inventário', role: 'ANALISTA', fixos: () => ['INVENTARIO'], ops: 'LM' },
    AUX_INV: { nome: 'Auxiliar de Inventário', role: 'ANALISTA', fixos: () => ['INVENTARIO'], ops: 'LM' },
    ANALISTA_FM: { nome: 'Analista de FM', role: 'ANALISTA', fixos: () => ['FM'], ops: 'FM' },
    GESTOR: { nome: 'Gestor', role: 'GESTOR', fixos: () => [], solto: true },
    /* cadastro antigo ajustado à mão: mantém o perfil que a pessoa já tinha */
    ATUAL: { nome: 'Como está hoje', role: '', fixos: () => [], solto: true, soAntigo: true },
    CURSO: { nome: 'Auxiliar de Logística', nota: 'somente curso', role: 'OPERADOR_CURSO', especial: true },
    EXTERNO: { nome: 'Outro hub', nota: 'sem dados de Campo Grande', role: 'EXTERNO', especial: true },
    EXT: { nome: 'Conta técnica', nota: 'extensão ou PC de mesa', role: 'EXT', especial: true },
    ADMIN: { nome: 'Administrador', nota: 'vê e altera tudo', role: 'ADMIN', especial: true }
  };
  /* o que a pessoa pode escolher no pedido de acesso */
  const CARGOS = ['ANALISTA_FM', 'ANALISTA_INV', 'AUX_INV', 'LIDER', 'PARCEL', 'GESTOR', 'CURSO'].map((k) => FUNCOES[k].nome);
  const TELAS_EXTERNO = ['view-romaneio', 'view-historico', 'view-idioma', 'view-estudos'];
  const SEMPRE_ANTIGO = ['view-fm', 'view-fm-ritmo', 'view-radar', 'view-reportes-ia', 'view-estudos'];

  const maius = (v) => String(v || '').toUpperCase();
  const lista = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
  const nomeTela = (v) => (TELAS.find((t) => t[0] === v) || [v, v])[1];
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const porCargo = (cargo) => Object.keys(FUNCOES).find((k) => semAcento(FUNCOES[k].nome) === semAcento(cargo)) || '';
  const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
  const porModulo = (u) => Boolean(u && u.acesso && u.acesso.v);
  const perfilAbre = (v, role) => { const r = maius(role); if (r === 'OPERADOR_CURSO' && FORA_DO_CURSO.includes(v)) return false; return !SO_PERFIL[v] || SO_PERFIL[v].includes(r); };
  /* cadastro antigo que recebe todos os módulos. Outro hub, curso, conta técnica e operador ficam de fora */
  const hubCG = (n) => ['lmhubmscampogrande', 'fmhubmscampogrande02'].includes(semAcento(n).replace(/[^a-z0-9]/g, ''));
  const liberado = (u) => Boolean(u && !porModulo(u) && u.active !== false && ['ANALISTA', 'LIDER', 'SUPERVISOR', 'GESTOR'].includes(maius(u.role)) && hubCG(u.hubName));
  /* o módulo FM é só de quem é do setor FM pelo cadastro, do administrador e de quem o Giovani marcar em Permissões (decisão dele, 25/12/2026) */
  const doFM = (u) => (u.opsAccess ? /FM/.test(maius(u.opsAccess)) : /^\s*FM/i.test(u.hubName || ''));
  const modulosGerais = (u) => Object.keys(MODULOS).filter((m) => m !== 'FM' || doFM(u));
  /* cadastro antigo de fora do setor FM: não abre o FM nem se o "sistema inteiro" estava marcado */
  const semFM = (u) => Boolean(u && !porModulo(u) && ['ANALISTA', 'LIDER', 'SUPERVISOR', 'GESTOR'].includes(maius(u.role)) && !doFM(u));
  const doModuloFM = (v) => (TELAS.find((t) => t[0] === v) || [])[2] === 'FM';
  const telasDoModulo = (m, role) => TELAS.filter((t) => t[2] === m && perfilAbre(t[0], role)).map((t) => t[0]);

  /* abas de quem está no acesso por módulo */
  function telas(u) {
    const a = u.acesso || {}, ms = lista(a.modulos), soltas = lista(a.telas);
    return TELAS.filter((t) => (t[2] === 'COMUM' || ms.includes(t[2]) || soltas.includes(t[0])) && perfilAbre(t[0], u.role)).map((t) => t[0]);
  }
  /* abas que a pessoa abre hoje, novo ou antigo: usado para mostrar o que ganha e o que perde na troca */
  function abre(u) {
    const r = maius(u.role), todas = TELAS.map((t) => t[0]), av = lista(u.allowedViews);
    if (r === 'ADMIN') return todas;
    if (r === 'EXTERNO') return TELAS_EXTERNO.filter((v) => perfilAbre(v, r));
    if (r === 'OPERADOR_CURSO') return todas.filter((v) => v === 'view-estudos' || (av.includes(v) && perfilAbre(v, r)));
    if (porModulo(u)) return telas(u);
    const tudo = !u.allowedViews || u.allowedViews === 'ALL' || av.includes('ALL');
    const extra = liberado(u) ? TELAS.filter((t) => modulosGerais(u).includes(t[2]) || t[2] === 'COMUM').map((t) => t[0]) : [];
    return todas.filter((v) => (tudo || av.includes(v) || SEMPRE_ANTIGO.includes(v) || extra.includes(v)) && perfilAbre(v, r) && !(semFM(u) && doModuloFM(v)));
  }
  /* o acesso de um cadastro antigo escrito como módulos: abre exatamente as mesmas telas de abre(u) */
  const atual = (u) => { const ms = modulosGerais(u); return { v: 1, funcao: 'ATUAL', modulos: ms, telas: abre(u).filter((v) => { const m = (TELAS.find((t) => t[0] === v) || [])[2]; return !ms.includes(m) && m !== 'COMUM'; }) }; };
  const diferenca = (antes, depois) => { const a = abre(antes), d = abre(depois); return { ganha: d.filter((v) => !a.includes(v)).map(nomeTela), perde: a.filter((v) => !d.includes(v)).map(nomeTela) }; };

  /* monta o que vai para o cadastro. extras = { modulos, telas } marcados à mão. acesso null = apaga o campo (função especial) */
  function montar(funcao, ops, extras, papel) {
    const base = FUNCOES[funcao], f = base && base.soAntigo ? { ...base, role: papel } : base; if (!f || !f.role) return { erro: 'Escolha a função da pessoa.' };
    const ex = extras || {}, soltas = lista(ex.telas).filter((v) => perfilAbre(v, f.role));
    if (f.especial) return { role: f.role, acesso: null, allowedViews: f.role === 'ADMIN' ? ['ALL'] : f.role === 'EXTERNO' ? TELAS_EXTERNO.slice() : f.role === 'EXT' ? ['view-fm'] : ['view-estudos', ...soltas.filter((v) => v !== 'view-estudos')] };
    const modulos = Object.keys(MODULOS).filter((m) => f.fixos(ops || '').includes(m) || lista(ex.modulos).includes(m));
    const dentro = (v) => modulos.includes((TELAS.find((t) => t[0] === v) || [])[2]);
    const acesso = { v: 1, funcao, modulos, telas: soltas.filter((v) => !dentro(v)) };
    if (!modulos.length && !acesso.telas.length) return { erro: 'Marque pelo menos um módulo ou uma aba.' };
    return { role: f.role, acesso, allowedViews: telas({ role: f.role, acesso }) };       // allowedViews: para PC que ainda está com a versão antiga aberta
  }
  /* resumo curto para a lista de acessos */
  function resumo(u) {
    if (liberado(u)) u = { ...u, acesso: atual(u) };
    if (!porModulo(u)) return '';
    const ms = lista(u.acesso.modulos).map((m) => MODULOS[m] || m), n = lista(u.acesso.telas).length;
    return [ms.join(' + '), n ? `${n} aba${n > 1 ? 's' : ''} extra` : ''].filter(Boolean).join(' + ');
  }
  const nomeFuncao = (u) => (porModulo(u) && FUNCOES[u.acesso.funcao] && !FUNCOES[u.acesso.funcao].soAntigo ? FUNCOES[u.acesso.funcao].nome : '');

  /* ---------- menu ---------- */
  const botao = (v) => (v === 'view-historico' ? doc.getElementById('gia-nav-hist') : doc.querySelector(`.nav-item[onclick*="'${v}'"]`));
  /* esconde por CSS o que a pessoa não abre: os módulos recolocam o próprio botão a cada 5 s, e aqui não há disputa nem pisca-pisca */
  function esconder(permitidas) {
    let s = doc.getElementById('gia-escopo'); if (!s) { s = doc.createElement('style'); s.id = 'gia-escopo'; doc.head.appendChild(s); }
    const fora = permitidas === 'ALL' ? [] : TELAS.map((t) => t[0]).filter((v) => !permitidas.includes(v));
    const css = fora.length ? `${fora.map((v) => (v === 'view-historico' ? '#gia-nav-hist' : `.nav-item[onclick*="'${v}'"]`)).join(',')}{display:none!important}` : '';
    if (s.textContent !== css) s.textContent = css;
    grupos();
  }
  /* nomes dos módulos no menu e o grupo Inventário. Só muda botão de lugar, nunca apaga.
   * Ordem: FM, Inventário, PRODUTIVIDADE (o que já existia) e GERAL (romaneio e configurações). */
  function rotulo(id, texto, antes) {
    let r = doc.getElementById(id); if (!r) { r = doc.createElement('div'); r.id = id; r.textContent = texto; r.style.cssText = 'margin:14px 0 6px;padding:0 10px;font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--text-muted)'; }
    if (r.nextElementSibling !== antes) antes.parentNode.insertBefore(r, antes);
    return r;
  }
  function grupos() {
    const menu = doc.querySelector('#mainSidebar .nav-menu'), grupo = (v) => { const b = botao(v); return b && b.closest('.nav-group'); };
    const gTorre = grupo('view-dashboard'), gDados = grupo('view-romaneio'), gFm = doc.getElementById('fm-nav-group'); if (!menu || !gTorre || !gDados) return;
    const rProd = rotulo('gia-mod-prod', 'PRODUTIVIDADE', gTorre), rGeral = rotulo('gia-mod-geral', 'GERAL', gDados);
    const soltos = ['view-inventario', 'view-erros'].map(botao).filter(Boolean);
    let g = doc.getElementById('gia-mod-inv');
    if (!g && soltos.length) {
      g = doc.createElement('div'); g.className = 'nav-group'; g.id = 'gia-mod-inv';
      g.innerHTML = '<button class="nav-parent" onclick="toggleSub(this)"><span>📦 Inventário</span><span>▾</span></button><div class="nav-sub"></div>';
    }
    if (g && g.nextElementSibling !== rProd) menu.insertBefore(g, rProd);
    if (gFm && gFm.nextElementSibling !== (g || rProd)) menu.insertBefore(gFm, g || rProd);
    if (g) soltos.forEach((b) => { const sub = g.querySelector('.nav-sub'); if (b.parentNode !== sub) sub.appendChild(b); });
    /* Estudos mora no grupo do FM; para quem é de módulo e não tem o FM, vai para o Geral */
    const est = botao('view-estudos'), u = pessoa(), casa = est && gFm && ((porModulo(u) || semFM(u)) && !abre(u).includes('view-fm') ? gDados : gFm).querySelector('.nav-sub');
    if (casa && est.parentNode !== casa) casa.appendChild(est);
    /* grupo sem nenhum botão visível some; volta quando o módulo coloca o botão dele */
    const visivel = (x) => [...x.querySelectorAll('.nav-item')].some((b) => global.getComputedStyle(b).display !== 'none');
    menu.querySelectorAll('.nav-group').forEach((x) => { const d = visivel(x) ? '' : 'none'; if (x.style.display !== d) x.style.display = d; });
    const temVisivel = (r, fim) => { for (let x = r.nextElementSibling; x && x !== fim; x = x.nextElementSibling) if (x.style.display !== 'none') return true; return false; };
    rProd.style.display = temVisivel(rProd, rGeral) ? '' : 'none'; rGeral.style.display = temVisivel(rGeral, null) ? '' : 'none';
  }
  setInterval(() => { try { const s = doc.getElementById('app-shell'); if (s && global.getComputedStyle(s).display !== 'none') grupos(); } catch (_) {} }, 3000);

  /* primeira tela: a do módulo da pessoa. As telas de módulo entram na página uns segundos depois; espera sem mostrar a de outro. */
  let espera = 0;
  function abrirInicio(u) {
    clearTimeout(espera); const minhas = abre(u), v = ['view-dashboard', 'view-fm', 'view-inventario', ...minhas].find((x) => minhas.includes(x)); let n = 0;
    const tenta = () => {
      const ativa = doc.querySelector('.view-section.active');
      if (n && ativa) return;                                                         // a pessoa já abriu outra tela
      const b = botao(v);
      if (b && doc.getElementById(v)) { const sub = b.closest('.nav-sub'), p = sub && sub.previousElementSibling; if (sub) sub.classList.remove('collapsed'); if (p) p.classList.add('active'); b.click(); return; }
      if (ativa) ativa.classList.remove('active');
      if (n++ < 40) espera = setTimeout(tenta, 300);
    };
    tenta();
  }

  global.GIA_MODULOS = { MODULOS, TELAS, FUNCOES, CARGOS, TELAS_EXTERNO, telas, abre, semFM, doModuloFM, liberado, atual, diferenca, montar, resumo, nomeFuncao, nomeTela, porCargo, porModulo, perfilAbre, telasDoModulo, botao, esconder, abrirInicio };
})(window);
