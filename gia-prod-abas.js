/* G.ia — abas curtas dentro das telas compridas da Produtividade, no visual do FM (decisão do Giovani, 25/12/2026).
 *
 * Não calcula nem muda número: só separa em abas os blocos que cada tela já desenha, deixa os cartões abrirem a aba do detalhe
 * e soma gráficos feitos com os mesmos números que estão na tabela da tela. Bloco novo que ninguém classificou aparece na primeira aba.
 *
 * Os blocos são escondidos por classe (nunca removidos), porque as telas se redesenham sozinhas e outras partes do G.ia escrevem neles.
 * Tela nova: uma entrada em TELAS.
 *   abas     [[id, nome]]
 *   blocos   lista de [elemento, id da aba]; '' = aparece em todas
 *   cartoes  [seletor, posição do cartão na tela ou id do número, aba, ação opcional] (nunca pelo texto: ele muda com o idioma)
 *   graficos [[id, aba, elemento que vem depois, função que devolve o HTML]] */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc || global.GIA_ABAS) return;
  var $ = function (id) { return doc.getElementById(id); };
  var lista = function (x) { return [].slice.call(x || []); };
  var filhos = function (e) { return e ? lista(e.children) : []; };
  var texto = function (e) { return String((e && e.textContent) || '').replace(/\s+/g, ' ').trim(); };
  var titulo = function (e) { return texto(e.querySelector('.fm-gt, .panel-title')); };
  var painelDe = function (id) { var e = $(id); return e && e.closest('.panel-box'); };
  /* número como está escrito na tela; traço ou vazio = sem leitura, fica fora do gráfico */
  var numero = function (t) { var d = String(t || '').replace(/[^\d]/g, ''); return d ? Number(d) : null; };
  var filtro = function (v) { return function () { var s = $('filter-status-aud'); if (s && s.value !== v) { s.value = v; try { global.renderRotas(); } catch (_) {} } }; };

  /* ---------- gráficos ---------- */
  function horas(id) {
    return lista(doc.querySelectorAll('#' + id + ' tbody tr')).map(function (r) { var h = /^(\d{1,2})h/.exec(texto(r.cells[0])); return h ? { l: h[1] + 'h', v: numero(texto(r.cells[1])) } : null; })
      .filter(function (x) { return x && x.v != null; });
  }
  function grade() { return lista(arguments).filter(Boolean).join(''); }
  /* a hora que ainda está correndo fica fora: incompleta, ela apareceria como queda da produção */
  function linhaHoras(id, hoje) {
    var h = horas(id), Z = global.GIA_VIZ, agora = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit' }).format(new Date()).slice(0, 2) + 'h';
    if (hoje) h = h.filter(function (x) { return x.l !== agora; });
    return h.length ? Z.chart('Pacotes por hora' + (hoje ? ' (horas fechadas)' : ''), Z.line(h, '#38bdf8', 'pacotes')) : '';
  }
  function pessoas(id) {
    var ls = lista(doc.querySelectorAll('#' + id + ' tbody tr')).map(function (r) { var c = r.cells, n = c && c.length > 3 ? c[1].querySelector('strong, b') : null, v = c && numero(texto(c[c.length - 1])); return n && numero(texto(c[0])) != null && v != null ? { l: texto(n).split(' ')[0], v: v } : null; }).filter(Boolean).slice(0, 10), Z = global.GIA_VIZ;
    return ls.length ? Z.chart('Pacotes por pessoa' + (ls.length === 10 ? ' (10 primeiros)' : ''), Z.bars(ls, '#22c55e', 'pacotes')) : '';
  }
  function rotas() {
    var rs = [], Z = global.GIA_VIZ, ats = [];
    try { rs = db.rotas || []; ats = global.GIA_ROTAS ? global.GIA_ROTAS.rotas() : []; } catch (_) {}
    var conta = function (s) { return rs.filter(function (r) { return r.auditStatus === s; }).length; }, val = conta('VALIDATED'), and = conta('IN_PROGRESS');
    var ondas = ['AM1', 'AM2', 'PM'].map(function (o) { return { l: o, v: ats.reduce(function (t, r) { return t + (r.onda === o ? r.p.length : 0); }, 0) }; }).filter(function (x) { return x.v; });
    return grade(rs.length && Z.chart('Rotas por situação', Z.donut([{ l: 'Validadas', v: val, c: '#22c55e' }, { l: 'Em andamento', v: and, c: '#38bdf8' }, { l: 'Abertas', v: rs.length - val - and, c: '#94a3b8' }], 'rotas')),
      ondas.length && Z.chart('Pacotes por onda', Z.bars(ondas, '#38bdf8', 'pacotes')));
  }

  /* ---------- telas ---------- */
  var TELAS = {
    'view-rotas': {
      abas: [['resumo', 'Resumo'], ['at', 'Separação por AT'], ['gaiolas', 'Rotas e gaiolas']],
      blocos: function (v) { return filhos(v).map(function (e) { return [e, e.id === 'gia-rt' ? 'at' : e.querySelector('#routes-grid') ? 'gaiolas' : 'resumo']; }); },
      cartoes: [['.kpi-card', '#kpi-rotas', 'gaiolas', filtro('ALL')], ['.kpi-card', '#kpi-azuis', 'at'], ['.kpi-card', '#kpi-validadas', 'gaiolas', filtro('VALIDATED')]],
      botoes: [['[onclick="irParaRotas()"]', 'gaiolas']],
      graficos: [['gx-rotas', 'resumo', function () { return painelDe('dashboard-alerts'); }, rotas]]
    },
    'view-recebimento': {
      abas: [['ondas', 'Ondas do dia'], ['meta', 'Meta e ritmo'], ['hora', 'Por hora'], ['pessoas', 'Por pessoa'], ['matriz', 'Pessoa por hora']],
      blocos: function (v) {
        return filhos(v).filter(function (e) { return e.id !== 'gia-hourly-root'; }).map(function (e) { return [e, e.id === 'gia-rec-ondas' ? 'ondas' : e.querySelector('#recOperatorsBody') ? 'pessoas' : e.id === 'gia-rec-waves' || e.querySelector('#recFraction, #kpiGoal') ? 'meta' : 'ondas']; })
          .concat(filhos($('gia-hourly-root')).map(function (e) { return [e, e.querySelector('#gia-op-hour') ? 'matriz' : 'hora']; }));
      },
      cartoes: [['.kpi-card', '#kpiDone', 'hora'], ['.kpi-card', '#kpiLeft', 'ondas'], ['.kpi-card', '#kpiTotalRate', 'pessoas']],
      graficos: [['gx-rec-hora', 'hora', function () { return $('gia-hourly-root'); }, function () { return linhaHoras('gia-team-hour', true); }],
        ['gx-rec-pessoas', 'pessoas', function () { return painelDe('recOperatorsBody'); }, function () { return pessoas('gia-op-hour'); }]]
    },
    'view-escalas': {
      sem: function () { return !doc.querySelector('#escalas-root .fm-main'); },   // quem só preenche as ruas vê um quadro só
      abas: [['producao', 'Produção do turno'], ['montar', 'Montar a escala']],
      blocos: function () { return filhos(doc.querySelector('#escalas-root .fm-main')).map(function (e, i) { return [e, !i ? '' : i === 2 ? 'montar' : 'producao']; }); }
    },
    'view-descarga': {
      abas: [['resumo', 'Resumo'], ['volume', 'Planejamento de volume'], ['carretas', 'Carretas da produção'], ['agora', 'No pátio agora'], ['fim', 'Descarregadas'], ['estrada', 'Na estrada'], ['quem', 'Quem descarregou']],
      blocos: function (v) {
        var m = filhos(v.querySelector('#desc-root .fm-main')), od = $('gia-od-desc');
        var bs = filhos(m[m.length - 1]).filter(function (e) { return e.classList.contains('fm-glass'); }), ultimo = bs[bs.length - 1];   // o ranking é o último painel
        return filhos(m[m.length - 1]).map(function (e) { var t = titulo(e); return [e, e.id === 'gia-carga-volume' ? 'volume' : e.id === 'gia-carga-lista' ? 'carretas' : e.classList.contains('fm-kpis') ? (/^(volume|carretas)$/.test(atual['view-descarga']) ? 'resumo' : '') : !e.className ? '' : /^1\./.test(t) ? 'fim' : /^[23]\./.test(t) ? 'agora' : /^4\./.test(t) ? 'estrada' : e === ultimo ? 'quem' : 'resumo']; }).concat(od ? [[od, 'resumo']] : []);
      },
      cartoes: [['.fm-kpi', 0, 'fim'], ['.fm-kpi', 1, 'agora'], ['.fm-kpi', 2, 'agora'], ['.fm-kpi', 3, 'estrada']]
    },
    'view-xpt': {
      abas: [['resumo', 'Resumo'], ['cidades', 'Por cidade'], ['previsto', 'Previsto × feito']],
      blocos: function (v) {
        var od = $('gia-od-xpt');                                              // cada bloco do gia-xpt.js diz a sua aba
        return lista(v.querySelectorAll('#xpt-root [data-aba], #xpt-conf')).map(function (e) { return [e, e.getAttribute('data-aba')]; }).concat(od ? [[od, 'previsto']] : []);
      }
    },
    'view-historico': {
      abas: [['hora', 'Por hora'], ['pessoas', 'Por pessoa']],
      blocos: function (v) { return filhos(v).map(function (e) { return [e, e.querySelector('#gia-hist-team') ? 'hora' : e.querySelector('#gia-hist-ops') ? 'pessoas' : '']; }); },
      graficos: [['gx-hist-hora', 'hora', function () { return painelDe('gia-hist-team'); }, function () { return linhaHoras('gia-hist-team', ($('gia-hist-date') || {}).value === giaDayKey()); }],
        ['gx-hist-pessoas', 'pessoas', function () { return painelDe('gia-hist-ops'); }, function () { return pessoas('gia-hist-ops'); }]]
    }
  };

  /* ---------- montagem ---------- */
  var atual = {}, ligadas = {};
  function aplica(id) {
    var v = $(id), T = TELAS[id]; if (!v || !v.classList.contains('active') || !global.GIA_VIZ) return;
    var aba = atual[id] = atual[id] || T.abas[0][0], barra = v.querySelector('.gia-abas');
    if (T.sem && T.sem()) { if (barra) barra.remove(); return; }
    if (!barra) {
      barra = doc.createElement('div'); barra.className = 'gia-abas'; barra.setAttribute('role', 'tablist');
      barra.innerHTML = T.abas.map(function (a) { return '<button type="button" role="tab" data-aba="' + a[0] + '">' + a[1] + '</button>'; }).join('');
    }
    if (v.firstElementChild !== barra) v.insertBefore(barra, v.firstChild);
    filhos(barra).forEach(function (b) { var on = b.getAttribute('data-aba') === aba; if (b.classList.contains('on') !== on) b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    (T.graficos || []).forEach(function (g) {
      var antes = g[2](), e = $(g[0]); if (!antes || !antes.parentNode) return;
      if (!e) { e = doc.createElement('div'); e.id = g[0]; e.className = 'fm-gridc2 gia-gx'; antes.parentNode.insertBefore(e, antes); }
      e.classList.toggle('gia-aba-fora', g[1] !== aba);
      if (g[1] !== aba) return;                                               // só desenha o que está à vista
      var h = ''; try { h = g[3](); } catch (_) {}
      /* os desenhos numeram os degradês a cada chamada: compara sem esse número para não redesenhar à toa */
      var k = h.replace(/\bf[a-z]\d+\b/g, ''); if (e.__k !== k) { e.__k = k; e.innerHTML = h; }
    });
    T.blocos(v).forEach(function (b) { if (b[0] === barra || b[0].classList.contains('gia-gx')) return; b[0].classList.toggle('gia-aba-fora', !!b[1] && b[1] !== aba); });
    (T.cartoes || []).forEach(function (c) {
      var e = typeof c[1] === 'number' ? v.querySelectorAll(c[0])[c[1]] : (v.querySelector(c[1]) || v).closest(c[0]);
      if (!e || e.__abre) return;
      e.__abre = c; e.classList.add('gia-abre'); e.tabIndex = 0; e.setAttribute('role', 'button');
    });
  }
  function vai(id, aba) {
    if (!TELAS[id] || !TELAS[id].abas.some(function (a) { return a[0] === aba; })) return;
    atual[id] = aba; aplica(id);
    var r = doc.querySelector('.content-scroll'); if (r) r.scrollTop = 0;
    var b = $(id) && $(id).querySelector('.gia-abas .on'); if (b && b.parentNode.scrollWidth > b.parentNode.clientWidth) b.parentNode.scrollLeft = b.offsetLeft - 40;
  }
  function clique(e) {
    var v = e.target.closest && e.target.closest('.view-section'), T = v && TELAS[v.id]; if (!T) return;
    var b = e.target.closest('.gia-abas button'); if (b) { vai(v.id, b.getAttribute('data-aba')); return; }
    (T.botoes || []).forEach(function (x) { if (e.target.closest(x[0])) vai(v.id, x[1]); });
    var c = e.target.closest('.gia-abre'); if (c && c.__abre) { if (c.__abre[3]) c.__abre[3](); vai(v.id, c.__abre[2]); }
  }
  doc.addEventListener('click', clique);
  doc.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('gia-abre')) { e.preventDefault(); clique(e); } });

  /* as telas se redesenham sozinhas: a separação volta no mesmo instante, antes de aparecer */
  function liga() {
    Object.keys(TELAS).forEach(function (id) {
      var v = $(id); if (!v || ligadas[id] === v) return; ligadas[id] = v;
      var f = function () { try { aplica(id); } catch (e) { console.warn('[GIA-ABAS]', e); } };
      new MutationObserver(f).observe(v, { attributes: true, attributeFilter: ['class'] });
      new MutationObserver(f).observe(v, { childList: true, subtree: true });
      f();
    });
  }
  global.GIA_ABAS = { ir: vai, atual: function (id) { return atual[id] || (TELAS[id] && TELAS[id].abas[0][0]) || ''; } };
  liga(); setInterval(liga, 600);
})(window);
