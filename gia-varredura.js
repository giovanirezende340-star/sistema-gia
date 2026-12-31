/* G.ia — o que a varredura corrigiu (pedido do Giovani, 28/12/2026).
 * A extensão 1.9.76 relê o dia no SPX no começo de toda varredura (20:00 ou botão) e grava giaFm/lmPend/conf:
 *   { dia, ped, ini, at, fase 0 relendo · 1 dia relido · 2 hub lido, passo, passos, furos: [[de, até]], itens: [{ k, a antes, d no SPX, at, ok 1 lido · 0 não deu · 2 segue lendo, m }] }
 * Aqui só mostra. O número certo já foi gravado no lugar dele pela extensão, então os cartões se corrigem sozinhos. Nada é calculado nem estimado.
 * Varredura de um módulo só (Giovani, 28/12): o pedido leva giaFm/lmVarrPedido/mod (inv, aud, prod; '' = completa) e a conferência sai em giaFm/lmPend/confMod/<mod> (extensão 1.9.78).
 *   barra(mod) desenha a linha com a última varredura e o botão, só para o ADMIN; na Auditoria e na Visão Geral ela entra sozinha no alto da tela. FM fica de fora.
 * Uso: GIA_VARR.painel(redesenha) devolve o HTML; redesenha é chamada quando a conferência muda. */
(function (global) {
  'use strict';
  var NOME = { receb: 'Recebido no dia', rotas: 'Rotas conferidas', pacotes: 'Pacotes conferidos', faltantes: 'Faltantes nas rotas', incorretos: 'Pacotes incorretos', carretas: 'Carretas descarregadas', carretasPac: 'Pacotes das carretas descarregadas',
    xpt: 'Pacotes em TO de XPT', xptSaiu: 'XPT que já saiu', piso: 'Rotas que não saíram', backlog: 'Backlog bipado', hub: 'Pacotes no hub inteiro', trat: 'Tratativas abertas', tickets: 'Tickets de avaria não resolvidos', liqSoc: 'Liquidação enviada ao SoC em 7 dias', onhold: 'On hold com recebimento pendente', tratDia: 'Registros de tratativa no dia', semRota: 'Recebidos sem rota', noPiso: 'O que ficou no piso', tos: 'TOs para o SoC', tosPac: 'Pacotes em TO para o SoC', autoadd: 'Auto add atribuídos no dia' };
  var MOD = { inv: 'Inventário', aud: 'Gestão de Auditoria', prod: 'Produtividade', rep: 'Reporte de turno' };
  var S = { v: null, on: false, leu: {}, aberto: false, avisa: null, ped: null, and: null, mod: {}, abMod: {}, pede: false, erro: '' };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }, nf = function (n) { return Number(n).toLocaleString('pt-BR'); };
  var hora = function (v) { var t = typeof v === 'number' ? v : Date.parse(v || 0); return t ? new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }) : '—'; };
  var hoje = function () { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' }); };
  function liga(redesenha) {
    if (redesenha) S.avisa = redesenha;
    if (S.on) return; var d; try { d = global.firebase && global.firebase.apps && global.firebase.apps.length ? global.firebase.database() : null; } catch (_) {} if (!d) return;
    S.on = true;
    [['ped', 'giaFm/lmVarrPedido'], ['and', 'giaFm/lmPend/andamento'], ['mod', 'giaFm/lmPend/confMod']].forEach(function (x) { d.ref(x[1]).on('value', function (s) { S.leu[x[0]] = 1; S[x[0]] = s.val() || (x[0] === 'mod' ? {} : null); if (S.avisa) S.avisa(); poe(); }, function () {}); });
    d.ref('giaFm/lmPend/conf').on('value', function (s) { S.v = s.val() || null; if (S.avisa) S.avisa(); }, function () { S.on = false; });
  }
  /* o motivo vem do SPX ou da extensão; aqui vira frase */
  function motivo(m) {
    m = String(m || '');
    if (/permiss|100301007/i.test(m)) return 'este login do SPX não tem acesso a esse dado';
    if (/retcode|\/api\/|HTTP|spx ignorou/i.test(m)) return 'o SPX recusou a consulta';
    return m || 'sem resposta do SPX';
  }
  function linha(i) {
    var tem = i.a != null, leu = i.ok === 1 && i.d != null, dif = tem && leu ? i.d - i.a : null, cor = !leu ? '' : dif ? 'color:#fbbf24' : 'color:#86efac';
    var fim = leu ? (dif == null ? 'entrou agora' : dif ? 'corrigido, ' + (dif > 0 ? '+' : '−') + nf(Math.abs(dif)) : 'igual') : (i.ok === 2 ? '' : 'não deu para ler: ') + esc(motivo(i.m)) + (i.ok === 2 || !tem ? '' : '. Fica o número anterior');
    return '<tr><td>' + esc(NOME[i.k] || i.k) + '</td><td>' + (tem ? nf(i.a) : '—') + '</td><td><b>' + (leu ? nf(i.d) : '—') + '</b></td><td style="' + cor + '">' + fim + '</td><td>' + hora(i.at) + '</td></tr>';
  }
  function resumo(C) {
    var l = C.itens || [], leu = l.filter(function (i) { return i.ok === 1; }), mud = leu.filter(function (i) { return i.a == null || i.a !== i.d; }).length, nao = l.filter(function (i) { return !i.ok; }).length, p = [];
    p.push(mud + (mud === 1 ? ' número corrigido' : ' números corrigidos')); p.push((leu.length - mud) + (leu.length - mud === 1 ? ' igual ao SPX' : ' iguais ao SPX')); if (nao) p.push(nao + (nao === 1 ? ' não deu para ler' : ' não deram para ler'));
    return p.join(' · ');
  }
  var estado = function (C) { return C.fase === 2 ? 'Terminada às ' + hora(C.at) + '.' : C.fase === 1 ? 'Os números do dia já foram relidos. Falta ler o hub inteiro, que demora mais.' : 'Relendo os números do dia no SPX, parte ' + Math.min((C.passo || 0) + 1, C.passos || 1) + ' de ' + (C.passos || 1) + '.'; };
  function painel(redesenha) {
    liga(redesenha); return quadro(S.v, S.aberto, 'abre()', 'G.ia x SPX, varredura ');
  }
  function quadro(C, aberto, abre, nome) {
    if (!C || !(C.itens || []).length) return '';
    var dia = C.dia === hoje() ? 'de hoje, ' + hora(C.ini) : 'de ' + String(C.dia || '').split('-').reverse().slice(0, 2).join('/') + ', ' + hora(C.ini), F = (C.furos || []).filter(function (f) { return f && f[1] > f[0]; });
    var css = '<style>.vr-t{width:100%;border-collapse:collapse;font-size:14px}.vr-t th{text-align:left;font-size:12px;font-weight:600;color:var(--text-muted);padding:6px 10px 6px 0}.vr-t td{padding:9px 10px 9px 0;border-top:1px solid rgba(255,255,255,.08);vertical-align:top}.vr-t td:nth-child(2),.vr-t td:nth-child(3),.vr-t td:nth-child(5){white-space:nowrap;font-variant-numeric:tabular-nums}'
      + '@media(max-width:640px){.vr-t thead{display:none}.vr-t tr{display:grid;grid-template-columns:1fr 1fr;padding:10px 0;border-top:1px solid rgba(255,255,255,.08)}.vr-t td{border:0;padding:2px 0}.vr-t td:nth-child(1),.vr-t td:nth-child(4){grid-column:1/-1}.vr-t td:nth-child(1){font-weight:600}.vr-t td:nth-child(2)::before{content:"G.ia tinha ";color:var(--text-muted)}.vr-t td:nth-child(3)::before{content:"SPX ";color:var(--text-muted);font-weight:400}.vr-t td:nth-child(5){display:none}}</style>';
    return '<div class="fm-glass" style="margin-bottom:12px">' + css + '<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><b style="font-size:15px">' + esc(nome + dia) + '</b><div style="font-size:13px;margin-top:4px">' + resumo(C) + '</div><div style="font-size:12px;color:var(--text-muted);margin-top:4px">' + estado(C) + '</div></div>'
      + '<button type="button" class="btn btn-secondary btn-sm" aria-expanded="' + aberto + '" onclick="GIA_VARR.' + abre + '">' + (aberto ? 'Fechar' : 'Ver número por número') + '</button></div>'
      + (aberto ? '<table class="vr-t" style="margin-top:10px"><thead><tr><th>Número</th><th>G.ia tinha</th><th>SPX</th><th>Resultado</th><th>Lido às</th></tr></thead><tbody>' + C.itens.map(linha).join('') + '</tbody></table>'
        + (F.length ? '<div style="font-size:13px;line-height:1.6;margin-top:10px"><b>A extensão ficou sem ler:</b> ' + F.map(function (f) { return hora(f[0]) + ' às ' + hora(f[1]); }).join(', ') + '. Os totais acima foram relidos. O que o SPX não guarda desse tempo é a ocupação das mesas, que não volta.</div>' : '') : '') + '</div>';
  }
  /* ---------- pedir a varredura de um módulo ---------- */
  var dia = function (t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' }); };
  var ms = function (v) { return typeof v === 'number' ? v : Date.parse(v || 0) || 0; };
  var admin = function () { try { return typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'ADMIN'; } catch (_) { return false; } };
  /* um pedido por vez: enquanto o anterior não termina (até 30 min), nenhum módulo pede outro, senão o primeiro se perderia */
  function espera() { var p = S.ped, a = S.and; return !!p && ms(p.at) > 0 && !(a && a.pronto && ms(a.at) >= ms(p.at)) && Date.now() - ms(p.at) < 1800000; }
  /* reporte de turno (pedido do Giovani, 29/12/2026): quem fecha o turno também pede, e a extensão 1.9.82 passa este pedido na frente de uma varredura que já começou */
  var fechaTurno = function () { try { return typeof currentUser !== 'undefined' && !!currentUser && ['ADMIN', 'GESTOR', 'ANALISTA'].indexOf(String(currentUser.role || '').toUpperCase()) >= 0; } catch (_) { return false; } };
  var correndo = function () { var p = S.ped, a = S.and; return !!(p && a && a.ok && !a.pronto && ms(a.at) >= ms(p.at)); };
  function rep(redesenha) {
    liga(redesenha); var p = S.ped, C = S.mod.rep, a = S.and, meu = !!p && p.mod === 'rep', t = meu ? ms(p.at) : 0, r = { st: '', at: 0, ped: t, nao: [], passo: 0, passos: 0, err: S.erro, ocupado: !meu && espera() && !correndo() };
    var pronta = C && C.fase === 2 && C.dia === hoje(), desta = C && ms(C.ped) >= t;
    if (S.pede || t && !(pronta && desta) && Date.now() - t < 900000) { r.st = 'indo'; if (desta && t) { r.passo = C.passo || 0; r.passos = C.passos || 0; } r.falha = !!(a && !a.ok && ms(a.at) >= t && t); return r; }
    if (t && !(pronta && desta) && dia(t) === hoje()) { r.st = 'mudo'; return r; }
    if (pronta) { r.st = 'ok'; r.at = ms(C.at); r.nao = (C.itens || []).filter(function (i) { return !i.ok; }).map(function (i) { return NOME[i.k] || i.k; }); }
    return r;
  }
  /* auto: o robô do Inventário (pedido do Giovani, 31/12/2026) pede sozinho, no lugar de alguém tocar no botão. Quem decide a hora é rele(), em gia-robo-dia.js */
  function pede(mod, auto) {
    var ehRep = mod === 'rep', d; try { d = global.firebase.database(); } catch (_) {} if (!d || !(ehRep || auto ? fechaTurno() : admin()) || S.pede || (ehRep ? rep().st === 'indo' || espera() && !correndo() : espera())) return Promise.resolve(false);
    S.pede = true; S.erro = ''; poe(); if (ehRep && S.avisa) S.avisa(); var u = currentUser, por = auto ? 'Robô do G.ia' : String(u.name || u.username || u.id || '').slice(0, 60), b = 'giaFm/lmVarrPedido/';
    /* um campo por vez, a hora por último: a extensão só age quando vê a hora nova */
    return d.ref(b + 'mod').set(MOD[mod] ? mod : '').then(function () { return d.ref(b + 'por').set(por); }).then(function () { return d.ref(b + 'at').set(firebase.database.ServerValue.TIMESTAMP); }).then(function () { S.pede = false; poe(); return true; })
      .catch(function (e) { S.pede = false; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'O banco não aceitou o pedido. Entre de novo no G.ia e tente outra vez.' : 'Sem conexão com o banco. Tente de novo.'; poe(); return false; });
  }
  function andando(mod) {
    var p = S.ped, a = S.and; if (!espera()) return ''; var meu = (p.mod || '') === mod, viva = a && a.ok && ms(a.at) >= ms(p.at);
    if (!meu) return 'O PC do LM está fazendo outra varredura' + (MOD[p.mod] ? ', a de ' + MOD[p.mod] : '') + '. Espere terminar.';
    return 'Pedida às ' + hora(p.at) + (!viva ? ': esperando o PC do LM.' : a.esp ? ': lendo o hub, ' + nf(a.lidos) + ' de ' + nf(a.esp) + '.' : ': lendo os números no SPX.');
  }
  var botao = function (mod, nome) { var t = S.pede || espera(); return '<button type="button" class="btn btn-primary btn-sm" ' + (t ? 'disabled ' : '') + 'onclick="GIA_VARR.pede(\'' + mod + '\')">' + (S.pede ? 'Pedindo…' : t && (S.ped.mod || '') === mod ? 'Varredura pedida' : nome) + '</button>'; };
  function barra(mod) {
    liga(); var C = S.mod[mod], t = andando(mod) || (C && C.fase === 2 ? 'Última varredura deste módulo: ' + (C.dia === hoje() ? 'hoje' : String(C.dia || '').split('-').reverse().slice(0, 2).join('/')) + ' às ' + hora(C.at) + '.' : 'Relê no SPX só os números deste módulo. A completa roda todo dia às 20:00.');
    return '<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:12px;color:var(--text-muted);margin-bottom:10px"><span>' + esc(t) + (S.erro ? ' <b style="color:#fca5a5">' + esc(S.erro) + '</b>' : '') + '</span>' + botao(mod, 'Varredura deste módulo') + '</div>' + quadro(C, !!S.abMod[mod], "abre('" + mod + "')", MOD[mod] + ', G.ia x SPX, varredura ');
  }
  /* Auditoria e Visão Geral: a linha entra no alto da tela, sem mexer no código dela. Só redesenha quando muda */
  var CASA = { aud: ['view-auditoria', function (v) { return v.firstElementChild; }], prod: ['view-dashboard', function (v) { var h = v.querySelector('.day-heading'); return h ? h.nextElementSibling : v.firstElementChild; }] };
  function poe() {
    var doc = global.document; if (!doc || !doc.getElementById) return;
    Object.keys(CASA).forEach(function (m) {
      var v = doc.getElementById(CASA[m][0]), id = 'gia-varr-' + m, e = doc.getElementById(id); if (!v) return;
      if (!admin()) { if (e) e.remove(); return; }
      if (!v.classList.contains('active')) return;
      if (!e) { e = doc.createElement('div'); e.id = id; v.insertBefore(e, CASA[m][1](v)); }
      var h = barra(m); if (e.__h !== h) e.innerHTML = e.__h = h;
    });
  }
  if (global.document && global.document.getElementById) setInterval(function () { if (!global.document.hidden) poe(); }, 3000);
  global.GIA_VARR = { rep: rep, painel: painel, barra: barra, botao: botao, pede: pede, espera: espera, andando: andando, liga: liga, podeAuto: fechaTurno, feito: function (mod) { liga(); return quadro(S.mod[mod], !!S.abMod[mod], "abre('" + mod + "')", 'O que a releitura corrigiu, '); }, estado: S,
    abre: function (m) { if (m) { S.abMod[m] = !S.abMod[m]; poe(); } else S.aberto = !S.aberto; if (S.avisa) S.avisa(); } };
})(typeof window !== 'undefined' ? window : globalThis);
