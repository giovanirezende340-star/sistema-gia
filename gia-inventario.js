/* G.ia (LM) — aba "Inventário": Visão do mês + sub-abas por grupo (somente leitura do que a extensão grava).
 * Liga agora: Visão do mês (Recebidos) e Missort. As demais sub-abas mostram "aguardando captura da fonte" + a tela do SPX a capturar.
 * Regras: BRs únicos como número principal (ocorrências à parte); sem dado ≠ zero; uma sub-aba nunca soma outra; horário de Campo Grande. */
(function (global) {
  'use strict';
  if (global.GIA_INV) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var COR = { atraso: '#f59e0b', avaria: '#ef4444', sumido: '#a855f7', bipe: '#3b82f6', retido: '#64748b', outroHub: '#06b6d4', ok: '#22c55e' };
  var S = { ym: '', sub: 'visao', rec: {}, recAt: 0, miss: {}, missAt: 0, missBusy: false, unsubs: [], bound: '' };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var cgDate = function (ms) { var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; }); return p.year + '-' + p.month + '-' + p.day; };
  var hm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var nf = function (n) { return n == null ? '—' : Number(n).toLocaleString('pt-BR'); };
  var daysOf = function (ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), a = []; for (var i = 1; i <= n; i++) a.push(ym + '-' + String(i).padStart(2, '0')); return a; };
  var prevYm = function (ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var ymLabel = function (ym) { return MESES[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4); };
  var nowYm = function () { return cgDate(Date.now()).slice(0, 7); };

  /* ---------- sub-abas ---------- */
  var GRUPOS = [
    ['Visão do mês', [['visao', 'Visão do mês']]],
    ['A. Fluxo do pacote no hub', [['atrasados', 'Pacotes atrasados'], ['backlog', 'Backlog (piso)'], ['bipe', 'Só primeiro bipe'], ['sweeper', 'Parcel Sweeper']]],
    ['B. Qualidade', [['avarias', 'Avarias'], ['reemb', 'Reembalados'], ['missort', 'Missort'], ['dupl', 'Duplicados']]],
    ['C. Tratativa e destino', [['trat', 'Tratativas'], ['retidos', 'Retidos'], ['outrohub', 'Outro hub'], ['reversa', 'Reversa'], ['liquidez', 'Liquidez'], ['descarte', 'Descarte'], ['lost', 'Lost']]],
    ['D. Entrega', [['endereco', 'Endereço errado e tentativas'], ['espera', 'Em espera / reentrega'], ['coube', 'Não coube no veículo'], ['autoadd', 'Auto-add']]]
  ];
  var FONTE = {
    atrasados: ['F2 Rastreio de pedidos + F4 Detalhes de ocorrências', 'Pedidos › Rastreio de pedidos (#/orderTracking), Station Atual = LM Campo Grande'],
    backlog: ['F5 Parcel Sweeper Report + F9 bipes vermelhos', 'Parcel Sweeper › Report (#/parcelSweeperManagement/parcelSweeperReport)'],
    bipe: ['F2 Rastreio + F3 Detalhe do pedido', 'Detalhe do pedido (#/orderDetail/<BR>/order_info)'],
    sweeper: ['F6 Parcel Sweeper + F5 Report', 'Parcel Sweeper (#/parcelSweeperManagement/parcelSweeper)'],
    avarias: ['F1 Pedido de Exceção + F2 + F3', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    reemb: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    dupl: ['F1 Pedido de Exceção + F9 bipe repetido', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    trat: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    retidos: ['F1 + F2', 'Pedido de Exceção e Rastreio de pedidos'],
    outrohub: ['F2 Rastreio + F1', 'Rastreio de pedidos (Estação destino ≠ Campo Grande)'],
    reversa: ['F2 Rastreio + F1', 'Rastreio de pedidos (canal SPX Reverse Logistics)'],
    liquidez: ['F2 + F1', 'Rastreio de pedidos e Pedido de Exceção'],
    descarte: ['F1 + F2', 'Pedido de Exceção e Rastreio de pedidos'],
    lost: ['F2 + F1', 'Rastreio de pedidos (status Lost) e Pedido de Exceção'],
    endereco: ['F1 + F2 + F4', 'Pedido de Exceção, Rastreio e Detalhes de ocorrências (#/exceptionOnholdList)'],
    espera: ['F4 Detalhes de ocorrências', 'Tratativa de exceção › Detalhes de ocorrências (#/exceptionOnholdList)'],
    coube: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    autoadd: ['F3 Detalhe do pedido + F9 captura do recebimento', 'Detalhe do pedido (operador "Polygon Auto Add") e bipes verdes do recebimento']
  };
  var EXPLICA = {
    visao: 'Resumo do mês corrente (dia 1 até hoje), só LM 5838. Cada cartão conta o seu próprio número; nada é somado entre si.',
    missort: 'Pacotes que a conferência marcou como incorretos (rota errada), BRs únicos. Vem da auditoria do SPX, lida pela extensão.'
  };

  /* ---------- Firebase ---------- */
  function bind() {
    var d = fbdb(); if (!d) return; var ym = S.ym || nowYm(); if (S.bound === ym) return;
    S.unsubs.forEach(function (u) { try { u(); } catch (_) {} }); S.unsubs = []; S.rec = {}; S.bound = ym;
    [ym, prevYm(ym)].forEach(function (m) { var r = d.ref('giaFm/invResumo/' + m), h = r.on('value', function (sn) { S.rec[m] = sn.val() || {}; S.recAt = Date.now(); render(); }, function () {}); S.unsubs.push(function () { r.off('value', h); }); });
    S.miss = {}; S.missAt = 0;
  }
  function loadMiss(ym) {
    var d = fbdb(); if (!d || S.missBusy || Date.now() - S.missAt < 300000) return; S.missBusy = true;
    var hoje = cgDate(Date.now()), dias = daysOf(ym).filter(function (x) { return x <= hoje; }), out = {}, n = 0;
    dias.forEach(function (dia) { d.ref('giaFm/incorretos/' + dia).once('value').then(function (sn) { out[dia] = sn.val() || null; }).catch(function () { out[dia] = null; }).then(function () { if (++n === dias.length) { S.miss = out; S.missAt = Date.now(); S.missBusy = false; render(); } }); });
  }
  /* mês: melhor leitura de recebidos por dia (a mais recente entre PCs); dia ausente = null (sem dado, nunca 0) */
  function recMes(ym) {
    var devs = S.rec[ym] || {}, dias = {}, at = 0, ult = 0;
    Object.keys(devs).forEach(function (pc) { var v = devs[pc]; if (!v || !v.dias) return; var t = Date.parse(v.at || 0) || 0; if (t > ult) ult = t; Object.keys(v.dias).forEach(function (d) { var x = v.dias[d]; if (!dias[d] || t >= dias[d].__t) { dias[d] = { rec: x.rec, tarefas: x.tarefas, tt: x.tt, fwd: x.fwd, ret: x.ret, liq: x.liq, dsp: x.dsp, semDet: x.semDet, __t: t }; } }); });
    return { dias: dias, at: ult };
  }
  function missMes() {
    var porDia = {}, rotas = {}, uniq = {}, ocorr = 0;
    Object.keys(S.miss).forEach(function (dia) { var o = S.miss[dia]; if (o == null) { porDia[dia] = null; return; } var set = {}; Object.keys(o).forEach(function (k) { var r = o[k]; if (!r || !r.br) return; ocorr++; set[r.br] = 1; if (!uniq[r.br]) { uniq[r.br] = 1; var rt = r.achadoEm || '—'; rotas[rt] = (rotas[rt] || 0) + 1; } }); porDia[dia] = Object.keys(set).length; });
    return { porDia: porDia, rotas: rotas, unicos: Object.keys(uniq).length, ocorr: ocorr, lidos: Object.keys(S.miss).length > 0 };
  }

  /* ---------- gráficos SVG (sem biblioteca; mesmas cores em todo o G.ia) ---------- */
  function lineChart(dias, vals, cor, media) {
    var W = 720, H = 190, L = 40, B = 24, T = 10, R = 10, max = Math.max.apply(null, vals.filter(function (v) { return v != null; }).concat([1])), n = dias.length;
    var x = function (i) { return L + (n > 1 ? i * (W - L - R) / (n - 1) : 0); }, y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var seg = [], cur = []; vals.forEach(function (v, i) { if (v == null) { if (cur.length) seg.push(cur); cur = []; } else cur.push([x(i), y(v)]); }); if (cur.length) seg.push(cur);
    var paths = seg.map(function (s) { return '<polyline fill="none" stroke="' + cor + '" stroke-width="2" points="' + s.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' + (s.length === 1 ? '<circle cx="' + s[0][0] + '" cy="' + s[0][1] + '" r="3" fill="' + cor + '"/>' : ''); }).join('');
    var grid = [0, .5, 1].map(function (f) { var v = max * f; return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(148,163,184,.2)"/><text x="' + (L - 4) + '" y="' + (y(v) + 3) + '" text-anchor="end" font-size="10" fill="#94a3b8">' + nf(Math.round(v)) + '</text>'; }).join('');
    var xl = dias.map(function (d, i) { return (i % 5 === 0 || i === n - 1) ? '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10" fill="#94a3b8">' + d.slice(8) + '</text>' : ''; }).join('');
    var md = media ? '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(media) + '" y2="' + y(media) + '" stroke="' + cor + '" stroke-dasharray="5 4" opacity=".6"/>' : '';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">' + grid + md + paths + xl + '</svg>';
  }
  function hbars(items, cor) {
    var max = Math.max.apply(null, items.map(function (i) { return i[1]; }).concat([1]));
    return items.map(function (i) { return '<div style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:12px"><span style="width:150px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(i[0]) + '">' + esc(i[0]) + '</span><div style="flex:1;background:rgba(148,163,184,.12);border-radius:6px;height:14px"><div style="width:' + (i[1] / max * 100) + '%;background:' + cor + ';height:14px;border-radius:6px"></div></div><b style="width:36px;text-align:right">' + i[1] + '</b></div>'; }).join('');
  }
  var kpi = function (t, v, sub, cor) { return '<div class="stat-card" style="min-width:170px;flex:1;border-top:3px solid ' + cor + '"><div style="font-size:11px;color:var(--text-muted)">' + t + '</div><div style="font-size:26px;font-weight:700">' + v + '</div><div style="font-size:11px;color:var(--text-muted)">' + sub + '</div></div>'; };
  var wait = function (t, fonte) { return kpi(t, '—', 'aguardando captura (' + fonte + ')', '#475569'); };

  /* ---------- telas ---------- */
  function visao() {
    var ym = S.ym || nowYm(), dias = daysOf(ym), hoje = cgDate(Date.now()), rm = recMes(ym), rp = recMes(prevYm(ym)), ms = missMes();
    var vals = dias.map(function (d) { return d > hoje ? null : (rm.dias[d] ? rm.dias[d].rec : null); });
    var tem = vals.filter(function (v) { return v != null; }), total = tem.length ? tem.reduce(function (a, b) { return a + b; }, 0) : null, media = tem.length ? total / tem.length : 0;
    var totPrev = null; Object.keys(rp.dias).forEach(function (d) { totPrev = (totPrev || 0) + rp.dias[d].rec; });
    var sum = function (k) { var t = 0, ok = false; Object.keys(rm.dias).forEach(function (d) { if (rm.dias[d][k] != null) { t += rm.dias[d][k]; ok = true; } }); return ok ? t : null; };
    var fwd = sum('fwd'), ret = sum('ret'), liq = sum('liq'), dsp = sum('dsp'), pendDet = sum('semDet');
    var detSub = fwd == null ? 'forward/return: aguardando extensão 1.9.30' : 'entrega ' + nf(fwd) + ' · devolução ' + nf(ret) + (pendDet ? ' · detalhe pendente em ' + pendDet + ' tarefa(s)' : '') + ' · liquidação ' + nf(liq) + ' · descarte ' + nf(dsp) + ' (à parte)';
    var semDados = dias.filter(function (d) { return d <= hoje && !rm.dias[d]; }).length;
    var pior = tem.length ? vals.indexOf(Math.max.apply(null, tem)) : -1;
    var vari = total != null && totPrev ? ((total - totPrev) / totPrev * 100).toFixed(1).replace('.', ',') + '% vs mês anterior (parcial)' : 'sem mês anterior para comparar';
    var temMiss = ms.lidos, missSub = temMiss ? (ms.ocorr !== ms.unicos ? ms.ocorr + ' ocorrências' : 'BRs únicos') : 'carregando…';
    return '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">' +
      kpi('Recebidos no mês', nf(total), total == null ? 'sem dados (receive_task) — extensão 1.9.30 no PC do LM' : detSub + '<br>' + vari, COR.ok) +
      wait('Atrasados', 'F2+F5') + wait('Avariados', 'F1+F2') + wait('Sumidos (Lost + Missing)', 'F2+F1') + wait('Só primeiro bipe', 'F2+F3') + wait('% de perda', 'precisa de avariados e sumidos') +
      kpi('Incorretos na conferência (Missort)', temMiss ? nf(ms.unicos) : '—', missSub, COR.bipe) + '</div>' +
      '<div class="panel-box"><div class="panel-title"><span>Recebidos por dia</span><span style="font-size:12px;color:var(--text-muted)">média ' + (media ? nf(Math.round(media)) : '—') + '/dia · linha tracejada</span></div>' + (tem.length ? lineChart(dias, vals, COR.ok, media) : '<div style="padding:14px;color:var(--text-muted)">Sem dados de recebimento neste mês ainda.</div>') +
      '<div style="font-size:12px;color:var(--text-muted)">' + (semDados ? semDados + ' dia(s) sem leitura (ficam vazios no gráfico, não zero). ' : '') + (rm.at ? 'Última leitura: ' + hm(rm.at) + ' (' + new Date(rm.at).toLocaleDateString('pt-BR', { timeZone: TZ }) + ')' : '') + (pior >= 0 ? ' · Melhor dia: ' + dias[pior].slice(8) + ' com ' + nf(vals[pior]) : '') + '</div></div>' +
      '<div class="panel-box" style="margin-top:12px"><div class="panel-title"><span>Missort por dia (BRs únicos)</span></div>' + (temMiss ? lineChart(dias, dias.map(function (d) { return d > hoje ? null : (ms.porDia[d] == null ? null : ms.porDia[d]); }), COR.bipe, 0) : '<div style="padding:10px;color:var(--text-muted)">Carregando…</div>') + '</div>' +
      '<div class="panel-box" style="margin-top:12px;background:rgba(245,158,11,.08)"><div style="font-size:12px;color:#fcd34d">Os cartões "aguardando captura" ligam sozinhos depois que a tela do SPX correspondente for capturada pelo modo aprender (Pedido de Exceção, Rastreio, Detalhe do pedido, Parcel Sweeper). Até lá mostram "—", nunca zero. Gráficos de barras por tipo, rosca, ranking de motivos e taxa por 1.000 recebidos entram junto com essas fontes.</div></div>';
  }
  function missort() {
    var ym = S.ym || nowYm(), ms = missMes(), dias = daysOf(ym), hoje = cgDate(Date.now());
    if (!ms.lidos) return '<div style="padding:12px;color:var(--text-muted)">Carregando incorretos do mês…</div>';
    var rotas = Object.keys(ms.rotas).map(function (k) { return [k, ms.rotas[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
    var hojeN = ms.porDia[hoje];
    return '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">' + kpi('BRs incorretos no mês', nf(ms.unicos), 'BRs únicos', COR.bipe) + kpi('Ocorrências', nf(ms.ocorr), 'um BR pode repetir em VTs diferentes', '#64748b') + kpi('Hoje', hojeN == null ? '—' : nf(hojeN), hojeN == null ? 'sem dados' : 'BRs únicos', COR.bipe) + '</div>' +
      '<div class="panel-box"><div class="panel-title"><span>Por dia</span></div>' + lineChart(dias, dias.map(function (d) { return d > hoje ? null : (ms.porDia[d] == null ? null : ms.porDia[d]); }), COR.bipe, 0) + '</div>' +
      '<div class="panel-box" style="margin-top:12px"><div class="panel-title"><span>Rotas onde mais apareceu (top 10)</span></div>' + (rotas.length ? hbars(rotas, COR.bipe) : '<div style="color:var(--text-muted);padding:8px">Nenhum no mês.</div>') + '</div>' +
      '<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">Quem buscou / quem não buscou está na aba <b>Incorretos na conferência</b>. Os motivos de tratativa "Miss Sorting 3PL" (F1) entram quando a fonte for capturada.</div>';
  }
  function aguardando(id, nome) {
    var f = FONTE[id] || ['—', '—'];
    return '<div class="panel-box"><div style="padding:14px"><div style="font-size:18px;font-weight:700;margin-bottom:6px">' + esc(nome) + '</div><div style="color:#fcd34d;margin-bottom:8px">Aguardando captura da fonte.</div><div style="font-size:13px;line-height:1.7">Fonte: <b>' + esc(f[0]) + '</b><br>Tela do SPX a abrir no modo aprender: <b>' + esc(f[1]) + '</b><br>Enquanto isso esta sub-aba não mostra números (nunca zero) e não soma nada de outras sub-abas.</div></div></div>';
  }
  function nomeSub(id) { var n = id; GRUPOS.forEach(function (g) { g[1].forEach(function (s) { if (s[0] === id) n = s[1]; }); }); return n; }
  function render() {
    var root = $('inv-root'), v = $('view-inventario'); if (!root || !v || !v.classList.contains('active')) return;
    var ym = S.ym || nowYm();
    var menu = GRUPOS.map(function (g) { return '<div style="margin-bottom:6px"><span style="font-size:11px;color:var(--text-muted);margin-right:8px">' + esc(g[0]) + '</span>' + g[1].map(function (s) { var on = S.sub === s[0]; return '<button class="btn btn-sm ' + (on ? 'btn-primary' : 'btn-secondary') + '" style="margin:0 4px 4px 0' + (FONTE[s[0]] && s[0] !== 'missort' ? ';opacity:.8' : '') + '" onclick="GIA_INV.sub(\'' + s[0] + '\')">' + esc(s[1]) + '</button>'; }).join('') + '</div>'; }).join('');
    var body = S.sub === 'visao' ? visao() : S.sub === 'missort' ? missort() : aguardando(S.sub, nomeSub(S.sub));
    root.innerHTML = '<div class="panel-box"><div class="panel-title"><span>Inventário</span><span style="display:flex;gap:8px;align-items:center"><label style="font-size:12px">Mês <input type="month" value="' + esc(ym) + '" onchange="GIA_INV.mes(this.value)" class="form-control" style="width:auto;display:inline-block"></label></span></div>' + menu +
      '<div style="font-size:12px;color:var(--text-muted);margin:6px 0 10px"><b>' + esc(nomeSub(S.sub)) + '</b> — ' + esc(EXPLICA[S.sub] || 'Cada sub-aba conta o seu próprio número; um BR pode aparecer em mais de uma (nunca some sub-abas).') + ' · ' + esc(ymLabel(ym)) + '</div>' + body + '</div>';
    if (S.sub === 'visao' || S.sub === 'missort') { try { loadMiss(ym); } catch (e) { S.missBusy = false; console.warn('[GIA-INV]', e); } }
  }
  global.GIA_INV = {
    sub: function (id) { S.sub = id; render(); },
    mes: function (v) { if (v) { S.ym = v; S.bound = ''; S.miss = {}; S.missAt = 0; bind(); render(); } },
    state: S, recMes: recMes, missMes: missMes, daysOf: daysOf
  };

  function canSee() { var u = curUser(); if (!u || isMesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  function inject() {
    if (!$('view-inventario')) { var holder = doc.querySelector('.content-scroll'); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-inventario" class="view-section"><div id="inv-root"></div></section>'); }
    var btn = doc.querySelector('[data-inv-nav]'), anchor = doc.querySelector('[data-xpt-nav]') || doc.querySelector('.nav-item[onclick*="view-recebimento"]');
    if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-inv-nav', '1'); btn.setAttribute('onclick', "openView('view-inventario','Inventário',this)"); btn.textContent = 'Inventário'; anchor.parentNode.insertBefore(btn, anchor.nextSibling); }
    if (btn) btn.style.display = canSee() ? '' : 'none';
    if (typeof global.openView === 'function' && !global.openView.__inv) {
      var p0 = global.openView, w = function (v) { var r = p0.apply(this, arguments); if (v === 'view-inventario') { try { bind(); render(); } catch (e) { console.warn('[GIA-INV]', e); } } return r; };
      w.__inv = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  setInterval(function () { try { inject(); } catch (_) {} try { if (fbdb() && canSee()) bind(); } catch (_) {} }, 5000); setTimeout(function () { try { inject(); } catch (_) {} }, 2800);
  setInterval(function () { try { var v = $('view-inventario'); if (v && v.classList.contains('active')) render(); } catch (_) {} }, 20000);
})(typeof window !== 'undefined' ? window : globalThis);
