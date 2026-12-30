/* G.ia — acesso por módulos. Cada função já vem com o seu módulo; o Giovani soma extras (módulo inteiro ou aba avulsa).
 *
 * No cadastro (giaProfiles/<chave>/acesso): { v: 2, funcao, modulos: [...], telas: [...] }. "telas" são as abas avulsas:
 * 'view-rotas' libera a tela inteira; 'view-auditoria/vivo' libera só aquela sub-aba (quem tem só ela não vê as outras). As sub-abas vêm de abas().
 * v 1 é de antes de a Gestão de Auditoria sair de Produtividade: quem tem Produtividade nele continua com a Auditoria.
 * Cadastro SEM esse campo é de antes dos módulos: abre o que já abria (allowedViews) e mais os módulos, até o Giovani
 * tirar em Permissões (decisão dele, 25/12/2026). O FM só vai para quem é do setor FM (doFM). Vale só para analista, líder e gestor de Campo Grande: ver liberado().
 * Para criar módulo: uma linha em MODULOS e as abas dele em TELAS. Para criar função: uma linha em FUNCOES.
 * Isto organiza a tela. Quem protege o dado de verdade são as regras do Firebase. */
(function (global) {
  'use strict';
  if (global.GIA_MODULOS) return;
  const doc = global.document;

  const MODULOS = { INVENTARIO: 'Inventário', AUDITORIA: 'Gestão de Auditoria', PRODUTIVIDADE: 'Produtividade', FM: 'FM (First Mile)' };
  /* [aba, nome, módulo]. COMUM = todos com acesso por módulo têm. AVULSA = só quando o Giovani marca. */
  const TELAS = [
    ['view-inventario', 'Inventário', 'INVENTARIO'], ['view-erros', 'Erros de Sorting e Etiqueta', 'INVENTARIO'],
    ['view-dashboard', 'Visão Geral do Dia', 'PRODUTIVIDADE'], ['view-rotas', 'Rotas & Gaiolas', 'PRODUTIVIDADE'], ['view-recebimento', 'Recebimento (Meta & Ritmo)', 'PRODUTIVIDADE'],
    ['view-descarga', 'Descarregamento', 'PRODUTIVIDADE'], ['view-xpt', 'XPT expedido', 'PRODUTIVIDADE'], ['view-escalas', 'Escalas & Produção', 'PRODUTIVIDADE'],
    ['view-coleta', 'Coleta de Volumosos', 'PRODUTIVIDADE'], ['view-salvamento', 'Salvamento / Etiqueta PDF', 'PRODUTIVIDADE'], ['view-mapa', 'Mapa Estilo Circuit', 'PRODUTIVIDADE'],
    ['view-auditoria', 'Gestão de Auditoria', 'AUDITORIA'], ['view-auditoria-live', 'Mesas & Rotas ao Vivo', 'AUDITORIA'], ['view-auditoria-operadores', 'Operadores & Histórico', 'AUDITORIA'],
    ['view-auditoria-alertas', 'Alertas de Tempo & Pacotes', 'AUDITORIA'], ['view-incorretos', 'Incorretos na conferência', 'AUDITORIA'], ['view-salvamento-pacotes', 'Salvamento de Pacotes', 'AUDITORIA'],
    ['view-logs', 'Histórico & Rastreabilidade', 'AUDITORIA'], ['view-historico', 'Histórico por Data', 'PRODUTIVIDADE'],
    ['view-fm', 'FM (todas as abas)', 'FM'], ['view-fm-ritmo', 'Ritmo FM', 'FM'], ['view-radar', 'Radar G.ia (alertas)', 'FM'], ['view-reportes-ia', 'Reportes IA', 'FM'], ['view-reporte-diario', 'Reporte Diário', 'FM'], ['view-fm-extensao', 'Extensão & Instruções', 'FM'],
    ['view-romaneio', 'Importar / Exportar Dia', 'COMUM'], ['view-estudos', 'Estudos & Assistente', 'COMUM'], ['view-idioma', 'Idioma', 'COMUM'], ['view-pcs', 'PCs das mesas', 'COMUM'],
    ['view-config', 'Configurações (raio, capacidade)', 'AVULSA']
  ];
  /* abas que a própria tela só abre para certos perfis: não oferecer para os outros, senão o botão aparece e não funciona */
  const SO_PERFIL = { 'view-escalas': ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR'], 'view-reportes-ia': ['ADMIN', 'GESTOR'], 'view-historico': ['ADMIN'], 'view-pcs': ['ADMIN', 'GESTOR', 'LIDER', 'SUPERVISOR'] };
  const FORA_DO_CURSO = ['view-inventario', 'view-erros', 'view-descarga', 'view-xpt', 'view-incorretos', 'view-fm'];
  /* role = perfil que o banco e as telas já conhecem (não criar perfil novo: as regras do Firebase não o conhecem).
   * fixos = módulos que já vêm marcados. solto = o Giovani escolhe tudo. especial = não usa módulo, segue como sempre foi. */
  /* líder e Parcel vêm só com Produtividade; da Auditoria e do Inventário o Giovani libera as abas que quiser (decisão dele, 25/12/2026). */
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

  /* sub-abas de cada tela: { 'view-auditoria': [['vivo', 'Ao vivo'], ...] }. Quem informa é o arquivo dono da tela, com abas(). Aba nova lá aparece sozinha em Permissões. */
  const ABAS = {};
  const abas = (view, l) => { ABAS[view] = l; };
  const base = (v) => String(v).split('/')[0];
  const maius = (v) => String(v || '').toUpperCase();
  const lista = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
  const linha = (v) => TELAS.find((t) => t[0] === base(v)) || [v, v];
  const nomeSub = (v) => { const id = String(v).split('/')[1]; return ((ABAS[base(v)] || []).find((x) => x[0] === id) || [id, id])[1]; };
  const nomeTela = (v) => (String(v).includes('/') ? `${linha(v)[1].replace(' (todas as abas)', '')}: ${nomeSub(v)}` : linha(v)[1]);
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const porCargo = (cargo) => Object.keys(FUNCOES).find((k) => semAcento(FUNCOES[k].nome) === semAcento(cargo)) || '';
  const pessoa = () => { try { return currentUser; } catch (_) { return null; } };
  const porModulo = (u) => Boolean(u && u.acesso && u.acesso.v);
  const modulosDe = (a) => { const m = lista(a && a.modulos); return a && a.v === 1 && m.includes('PRODUTIVIDADE') && !m.includes('AUDITORIA') ? [...m, 'AUDITORIA'] : m; };
  const perfilAbre = (tela, role) => { const v = base(tela), r = maius(role); if (r === 'OPERADOR_CURSO' && FORA_DO_CURSO.includes(v)) return false; return !SO_PERFIL[v] || SO_PERFIL[v].includes(r); };
  /* cadastro antigo que recebe todos os módulos. Outro hub, curso, conta técnica e operador ficam de fora */
  const hubCG = (n) => ['lmhubmscampogrande', 'fmhubmscampogrande02'].includes(semAcento(n).replace(/[^a-z0-9]/g, ''));
  /* Cada hub com seus dados (regra do Giovani, 23/12/2026): quem é de outro hub não vê Campo Grande, tenha o módulo que tiver; só administrador e gestor veem.
   * Cadastro sem hub (contas antigas do PC e mesas) continua valendo como Campo Grande. Só a tela: a trava de gravação é GIA_CENTRAL.outroHub() e quem protege o banco são as regras do Firebase. */
  const deOutroHub = (u) => { const r = maius(u && u.role); if (!u || r === 'ADMIN' || r === 'GESTOR') return false; return r === 'EXTERNO' || Boolean(semAcento(u.hubName)) && !hubCG(u.hubName); };
  global.giaOutroHub = () => deOutroHub(pessoa());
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
    const a = u.acesso || {}, ms = modulosDe(a), soltas = lista(a.telas);
    return TELAS.filter((t) => (t[2] === 'COMUM' || ms.includes(t[2]) || soltas.some((s) => base(s) === t[0])) && perfilAbre(t[0], u.role)).map((t) => t[0]);
  }
  /* sub-abas liberadas numa tela. null = a tela inteira; [] = nenhuma */
  function partes(u, view) {
    if (!porModulo(u) || maius(u.role) === 'ADMIN' || linha(view)[2] === 'COMUM') return null;
    const soltas = lista(u.acesso.telas); if (modulosDe(u.acesso).includes(linha(view)[2]) || soltas.includes(view)) return null;
    return soltas.filter((s) => s.startsWith(view + '/')).map((s) => s.split('/')[1]);
  }
  /* sub-aba liberada para quem está logado? */
  const podeAba = (view, id) => { const p = partes(pessoa(), view); return !p || p.includes(id); };
  /* tira o clique do que leva a uma sub-aba que a pessoa não tem: o número continua, o atalho não. alvo(onclick) devolve a sub-aba ou '' */
  function semAtalho(raiz, view, alvo) {
    if (!partes(pessoa(), view)) return;
    raiz.querySelectorAll('[onclick]').forEach((e) => { const id = alvo(e.getAttribute('onclick')); if (id && !podeAba(view, id)) { e.removeAttribute('onclick'); e.style.cursor = 'default'; if (e.tagName === 'BUTTON') e.tabIndex = -1; if (e.classList.contains('btn')) e.style.display = 'none'; e.classList.add('gia-sem-atalho'); } });
  }
  /* abas que a pessoa abre hoje, novo ou antigo: usado para mostrar o que ganha e o que perde na troca */
  function abre(u) {
    const r = maius(u.role), todas = TELAS.map((t) => t[0]), av = lista(u.allowedViews);
    if (r === 'ADMIN') return todas;
    if (deOutroHub(u) && r !== 'OPERADOR_CURSO') return TELAS_EXTERNO.filter((v) => perfilAbre(v, r));
    if (r === 'OPERADOR_CURSO') return todas.filter((v) => v === 'view-estudos' || (av.includes(v) && perfilAbre(v, r)));
    if (porModulo(u)) return telas(u);
    const tudo = !u.allowedViews || u.allowedViews === 'ALL' || av.includes('ALL');
    const extra = liberado(u) ? TELAS.filter((t) => modulosGerais(u).includes(t[2]) || t[2] === 'COMUM').map((t) => t[0]) : [];
    return todas.filter((v) => (tudo || av.includes(v) || SEMPRE_ANTIGO.includes(v) || extra.includes(v)) && perfilAbre(v, r) && !(semFM(u) && doModuloFM(v)));
  }
  /* o acesso de um cadastro antigo escrito como módulos: abre exatamente as mesmas telas de abre(u) */
  const atual = (u) => { const ms = modulosGerais(u); return { v: 2, funcao: 'ATUAL', modulos: ms, telas: abre(u).filter((v) => { const m = (TELAS.find((t) => t[0] === v) || [])[2]; return !ms.includes(m) && m !== 'COMUM'; }) }; };
  /* telas e sub-abas de cada um, para comparar: a tela inteira vira a lista das sub-abas dela */
  const nomes = (u) => abre(u).map((v) => { const p = partes(u, v); return p ? `${nomeTela(v).replace(' (todas as abas)', '')} (só ${p.map((id) => nomeSub(`${v}/${id}`)).join(', ')})` : nomeTela(v); });
  function diferenca(antes, depois) {
    const a = abre(antes), d = abre(depois), ids = (u, l, v) => (!l.includes(v) ? [] : partes(u, v) || ABAS[v].map((x) => x[0]));
    const falta = (u1, l1, u2, l2) => l1.flatMap((v) => {
      if (!l2.includes(v) && !partes(u1, v)) return [nomeTela(v)];
      if (!ABAS[v]) return l2.includes(v) ? [] : [nomeTela(v)];
      const outro = ids(u2, l2, v); return ids(u1, l1, v).filter((id) => !outro.includes(id)).map((id) => nomeTela(`${v}/${id}`));
    });
    return { ganha: falta(depois, d, antes, a), perde: falta(antes, a, depois, d) };
  }

  /* monta o que vai para o cadastro. extras = { modulos, telas } marcados à mão. acesso null = apaga o campo (função especial) */
  function montar(funcao, ops, extras, papel) {
    const f0 = FUNCOES[funcao], f = f0 && f0.soAntigo ? { ...f0, role: papel } : f0; if (!f || !f.role) return { erro: 'Escolha a função da pessoa.' };
    const ex = extras || {}, marcadas = lista(ex.telas).filter((v) => perfilAbre(v, f.role));
    /* todas as sub-abas marcadas = a tela inteira */
    const inteira = (v) => marcadas.includes(v) || Boolean(ABAS[v] && ABAS[v].length && ABAS[v].every((x) => marcadas.includes(`${v}/${x[0]}`)));
    const soltas = [...new Set(marcadas.map((v) => (inteira(base(v)) ? base(v) : v)))];
    if (f.especial) return { role: f.role, acesso: null, allowedViews: f.role === 'ADMIN' ? ['ALL'] : f.role === 'EXTERNO' ? TELAS_EXTERNO.slice() : f.role === 'EXT' ? ['view-fm'] : ['view-estudos', ...soltas.filter((v) => v !== 'view-estudos')] };
    const modulos = Object.keys(MODULOS).filter((m) => f.fixos(ops || '').includes(m) || lista(ex.modulos).includes(m));
    const dentro = (v) => modulos.includes(linha(v)[2]);
    const acesso = { v: 2, funcao, modulos, telas: soltas.filter((v) => !dentro(v)) };
    if (!modulos.length && !acesso.telas.length) return { erro: 'Marque pelo menos um módulo ou uma aba.' };
    return { role: f.role, acesso, allowedViews: telas({ role: f.role, acesso }).filter((v) => !partes({ role: f.role, acesso }, v)) };       // allowedViews: para PC que ainda está com a versão antiga aberta (que não conhece sub-aba e mostraria a tela toda)
  }
  /* resumo curto para a lista de acessos */
  function resumo(u) {
    if (liberado(u)) u = { ...u, acesso: atual(u) };
    if (!porModulo(u)) return '';
    const ms = modulosDe(u.acesso).map((m) => MODULOS[m] || m), n = lista(u.acesso.telas).length;
    return [ms.join(' + '), n ? `${n} aba${n > 1 ? 's' : ''} avulsa${n > 1 ? 's' : ''}` : ''].filter(Boolean).join(' + ');
  }
  const nomeFuncao = (u) => (porModulo(u) && FUNCOES[u.acesso.funcao] && !FUNCOES[u.acesso.funcao].soAntigo ? FUNCOES[u.acesso.funcao].nome : '');

  /* ---------- menu ---------- */
  const botao = (v) => (v === 'view-historico' ? doc.getElementById('gia-nav-hist') : v === 'view-fm' && (partes(pessoa(), v) || []).length ? doc.querySelector(`[data-fm-tabnav="${partes(pessoa(), v)[0]}"]`) : doc.querySelector(`.nav-item[onclick*="'${v}'"]`));
  /* esconde por CSS o que a pessoa não abre: os módulos recolocam o próprio botão a cada 5 s, e aqui não há disputa nem pisca-pisca */
  function esconder(permitidas) {
    let s = doc.getElementById('gia-escopo'); if (!s) { s = doc.createElement('style'); s.id = 'gia-escopo'; doc.head.appendChild(s); }
    const fora = permitidas === 'ALL' ? [] : TELAS.map((t) => t[0]).filter((v) => !permitidas.includes(v));
    const css = fora.length ? `${fora.map((v) => (v === 'view-historico' ? '#gia-nav-hist' : `.nav-item[onclick*="'${v}'"]`)).join(',')}{display:none!important}` : '';
    const semFm = permitidas === 'ALL' ? [] : (ABAS['view-fm'] || []).filter((x) => !podeAba('view-fm', x[0])).map((x) => `[data-fm-tabnav="${x[0]}"]`);      // o FM tem um botão por sub-aba
    const tudo = css + (semFm.length ? `${semFm.join(',')}{display:none!important}` : '');
    if (s.textContent !== tudo) s.textContent = tudo;
    grupos();
  }
  /* menu: Produtividade, Inventário, Gestão de Auditoria, FM e Configurações (subir arquivos, idioma e o resto). Só muda botão de lugar, nunca apaga.
   * As telas de Produtividade são as de sempre; o módulo só reúne os botões. O que entra na página depois (estudos, histórico) é levado para lá aqui. */
  const DA_PRODUTIVIDADE = ['view-historico', 'view-estudos'];
  function grupos() {
    const menu = doc.querySelector('#mainSidebar .nav-menu'), grupo = (v) => { const b = botao(v); return b && b.closest('.nav-group'); };
    const gProd = grupo('view-dashboard'), gConf = grupo('view-romaneio'), gAud = grupo('view-auditoria'), gFm = doc.getElementById('fm-nav-group'); if (!menu || !gProd || !gConf) return;
    const doInv = ['view-inventario', 'view-erros'].map(botao).filter(Boolean);
    let gInv = doc.getElementById('gia-mod-inv');
    if (!gInv && doInv.length) {
      gInv = doc.createElement('div'); gInv.className = 'nav-group'; gInv.id = 'gia-mod-inv';
      gInv.innerHTML = '<button class="nav-parent" onclick="toggleSub(this)"><span>📦 Inventário</span><span>▾</span></button><div class="nav-sub"></div>'; menu.appendChild(gInv);
    }
    const leva = (b, g) => { const sub = g.querySelector('.nav-sub'); if (b && b.parentNode !== sub) sub.appendChild(b); };
    if (gInv) doInv.forEach((b) => leva(b, gInv));
    DA_PRODUTIVIDADE.forEach((v) => leva(botao(v), gProd));
    const ordem = [gProd, gInv, gAud, gFm, gConf].filter(Boolean);
    ordem.forEach((g, i) => { if (i && ordem[i - 1].nextElementSibling !== g) menu.insertBefore(g, ordem[i - 1].nextElementSibling); });
    /* quem tem só uma sub-aba vê o nome dela no botão */
    ['view-inventario', 'view-auditoria'].forEach((v) => {
      const b = botao(v); if (!b) return; const p = partes(pessoa(), v), n = p && p.length === 1 ? nomeSub(`${v}/${p[0]}`) : '';
      if ((b.dataset.giaAba || '') === n) return; if (!b.dataset.giaAba) b.dataset.giaNome = b.textContent; b.dataset.giaAba = n; b.textContent = n || b.dataset.giaNome;
    });
    /* grupo sem nenhum botão visível some; volta quando o módulo coloca o botão dele */
    const visivel = (x) => [...x.querySelectorAll('.nav-item')].some((b) => global.getComputedStyle(b).display !== 'none');
    menu.querySelectorAll('.nav-group').forEach((x) => { const d = visivel(x) ? '' : 'none'; if (x.style.display !== d) x.style.display = d; });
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

  global.GIA_MODULOS = { deOutroHub, MODULOS, TELAS, FUNCOES, CARGOS, TELAS_EXTERNO, telas, abre, liberado, semFM, doModuloFM, atual, diferenca, montar, resumo, nomeFuncao, nomeTela, nomes, ABAS, abas, partes, podeAba, semAtalho, modulosDe, porCargo, porModulo, perfilAbre, telasDoModulo, botao, esconder, abrirInicio };
})(window);
