/* G.ia (LM) — Erros avisados x corrigidos: o aviso de pacote incorreto está fazendo menos pacote ficar para trás?
 * Só lê. É desenhado dentro da Gestão de Auditoria (gia-auditoria.js), grupo "Erros": Avisos e correções, Quem corrigiu, Antes e depois.
 * A lista BR por BR com os botões continua em "Incorretos" (gia-incorretos.js); aqui fica só o resultado.
 *
 * De onde vem: giaFm/incorretos/<dia>/<VT>__<BR>
 *   detectado, ops, nome, achadoEm, rotaCerta, rotaCertaSpx, resultado{tipo, por, em, rotaFinalizadaEm}   extensão (já gravava)
 *   avisado{at, mesa, ops, nome}      mesa da rota certa: 1.ª vez que o aviso chegou na tela dela (mesa.html e gia-incorretos.js, hora do servidor)
 *   avisoOrigem{at, mesa, ops, nome}  mesa que bipou errado: idem
 *   resultado.aprox                   extensão nova: lido depois que a VT fechou, sem a hora exata; fica fora do tempo
 *   piso{at, s}                       extensão nova: a varredura do fim do dia ainda viu o BR no hub (s = situação) ou não (s = '')
 *
 * Contas, sempre por erro (o mesmo BR em duas VTs são dois erros, igual à tela Incorretos):
 *   ok     o SPX mostra o BR conferido na rota certa. "Peguei" sozinho não conta como corrigido.
 *   ficou  a rota certa fechou sem ele, ou foi levado ao salvamento
 *   tarde  a rota certa já tinha fechado quando o erro apareceu: nenhum aviso resolveria
 *   sem    sem rota certa conhecida · aberto  hoje, ainda em andamento · semres  dia passado sem resultado lido
 *   % corrigidos = ok / (ok + ficou + tarde). O que não teve resultado fica de fora e é dito na tela.
 * "Depois" começa no primeiro dia em que alguma mesa registrou aviso. Hoje não entra na comparação, porque ainda não acabou. */
(function (global) {
  'use strict';
  if (global.GIA_AVISOS) return;
  var TZ = 'America/Campo_Grande', DIAS = 45, NO_GRAFICO = 14, POUCOS = 3, GUARDA = 'giaAvcDias1';
  var AZUL = '#38bdf8', VERDE = '#34d399', AMARELO = '#fbbf24', VERMELHO = '#fb7185', LILAS = '#a78bfa', CINZA = '#64748b';
  var S = { dia: '', recs: null, neg: false, solta: null, dias: null, lendo: false, lidoEm: 0, falhas: 0, cart: {}, t: 0 };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var nf = function (n) { return n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 }); };
  var plural = function (n, um, varios) { return nf(n) + ' ' + (n === 1 ? um : varios); };
  var hm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var diaDe = function (ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ }); };
  var hoje = function () { return diaDe(Date.now()); };
  var diaBR = function (d) { return d.slice(8) + '/' + d.slice(5, 7); };
  var dur = function (ms) { if (ms == null || !(ms >= 0)) return '—'; var s = Math.round(ms / 1000), m = Math.round(s / 60); return s < 60 ? s + ' s' : m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  var meio = function (l) { if (!l.length) return null; var a = l.slice().sort(function (x, y) { return x - y; }), k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
  var pct = function (a, b) { return b > 0 ? Math.round(a / b * 100) : null; };
  var pc = function (v) { return v == null ? '—' : v + '%'; };
  var dig = function (v) { return String(v || '').replace(/\D/g, ''); };
  var banco = function () { try { return global.firebase && firebase.apps && firebase.apps.length ? firebase.database() : null; } catch (_) { return null; } };

  /* ---------- um erro ---------- */
  function le(k, r, dia) {
    var res = r.resultado || {}, det = Date.parse(r.detectado || '') || 0, em = Date.parse(res.em || '') || 0, fim = (Number(res.rotaFinalizadaEm) || 0) * 1000;
    var o = { k: k, r: r, det: det, certa: r.rotaCertaSpx || r.rotaCerta || '', av: 0, avPor: null };
    [r.avisado, r.avisoOrigem].forEach(function (a) { var t = a && Number(a.at); if (t > 0 && (!o.av || t < o.av)) o.av = t; });
    if (r.avisado) o.avPor = r.avisado;
    o.t = res.tipo === 'BUSCADO' ? 'ok' : r.salvamento ? 'ficou' : res.tipo ? (fim && det && fim <= det ? 'tarde' : 'ficou') : !o.certa ? 'sem' : dia === hoje() ? 'aberto' : 'semres';
    o.tempo = o.t === 'ok' && !res.aprox && det && em >= det ? em - det : null;                                // as duas horas são da extensão: mesmo relógio
    var p = /^\[?(?:ops)?\s*(\d+)\]?\s*(.*)$/i.exec(String(res.por || '')), g = r.peguei && /ops\s*(\d+)/i.exec(String(r.peguei.by || ''));
    o.ops = p ? p[1] : o.avPor && dig(o.avPor.ops) || (g ? g[1] : ''); o.nome = p && p[2] || (o.avPor && dig(o.avPor.ops) === o.ops && o.avPor.nome) || '';
    return o;
  }
  var lista = function (recs, dia) { return Object.keys(recs || {}).filter(function (k) { return recs[k] && recs[k].br; }).map(function (k) { return le(k, recs[k], dia); }); };
  function soma(l) {
    var c = { n: l.length, ok: 0, ficou: 0, tarde: 0, sem: 0, aberto: 0, semres: 0, av: 0, okAv: 0, ficAv: 0, peg: 0, pisoLido: 0, piso: 0 };
    l.forEach(function (o) {
      c[o.t]++; if (o.av) c.av++; if (o.t === 'ok' && o.av) c.okAv++; if (o.t === 'ficou' && o.av) c.ficAv++; if (o.t === 'ficou' && o.r.peguei) c.peg++;
      if ((o.t === 'ficou' || o.t === 'tarde') && o.r.piso) { c.pisoLido++; if (o.r.piso.s && o.r.piso.s !== 'v') c.piso++; }
    });
    c.fim = c.ok + c.ficou + c.tarde; return c;
  }
  /* corrigidos com e sem aviso, só entre os que ainda davam tempo */
  function lados(c) { var s = { ok: c.ok - c.okAv, fic: c.ficou - c.ficAv }; return { com: { v: pct(c.okAv, c.okAv + c.ficAv), a: c.okAv, b: c.okAv + c.ficAv }, sem: { v: pct(s.ok, s.ok + s.fic), a: s.ok, b: s.ok + s.fic } }; }

  /* ---------- leitura ---------- */
  function pinta() { clearTimeout(S.t); S.t = setTimeout(function () { try { global.GIA_AUD.render(); GIA_VIZ.atualiza('avc'); } catch (e) { console.warn('[GIA-AUD]', e); } }, 300); }
  function larga() { if (S.solta) S.solta(); S.solta = null; S.dia = ''; S.recs = null; S.neg = false; }
  function ligaDia(dia) {
    if (S.dia === dia || !banco()) return; larga(); S.dia = dia;
    var r = banco().ref('giaFm/incorretos/' + dia), h = r.on('value', function (s) { if (S.dia !== dia) return; S.recs = s.val() || {}; S.neg = false; pinta(); }, function () { if (S.dia === dia) { S.neg = true; S.solta = null; pinta(); } });
    S.solta = function () { r.off('value', h); };
  }
  /* dias passados: um de cada vez; dia fechado há mais de um dia fica guardado neste aparelho e não é lido de novo */
  function leDias() {
    if (S.lendo || !banco() || (S.dias && Date.now() - S.lidoEm < 600000)) return; S.lendo = true;
    var g = {}, out = {}, h = hoje(), base = Date.parse(h + 'T12:00:00-04:00'), fila = [], falhas = 0; try { g = JSON.parse(localStorage.getItem(GUARDA) || '{}') || {}; } catch (_) {}
    for (var i = 1; i <= DIAS; i++) { var d = diaDe(base - i * 86400000); if (i > 2 && g[d]) out[d] = g[d]; else fila.push([d, i > 2]); }
    (function anda() {
      var x = fila.shift();
      if (!x) { S.lendo = false; S.lidoEm = Date.now(); S.dias = out; S.falhas = falhas; var n = {}; Object.keys(out).forEach(function (d) { if (d < diaDe(base - 2 * 86400000)) n[d] = out[d]; }); try { localStorage.setItem(GUARDA, JSON.stringify(n)); } catch (_) {} pinta(); return; }
      banco().ref('giaFm/incorretos/' + x[0]).once('value').then(function (s) { out[x[0]] = soma(lista(s.val(), x[0])); }).catch(function () { falhas++; }).then(anda);
    })();
  }

  /* ---------- peças ---------- */
  var nota = function (t) { return '<div class="aud-nota">' + t + '</div>'; };
  var caixa = function (t, h, n) { return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + t + '</div>' + (n ? nota(n) : '') + h + '</div>'; };
  var tab = function (cab, l, vazio) { return l.length ? '<div class="aud-tab"><table class="data-table"><thead><tr>' + cab.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + l.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : nota(vazio); };
  var cartao = function (id, t, v, sub, cls, corpo) { S.cart[id] = { t: t, v: v, sub: sub, corpo: corpo }; return GIA_VIZ.cartao('avc:' + id, t, v, sub, cls); };
  var kpis = function (l) { return '<div class="fm-kpis">' + l.filter(Boolean).join('') + '</div>'; };
  var espera = function (t) { return '<div class="fm-glass" style="margin-top:12px">' + t + '</div>'; };
  var quem = function (ops, nome) { return ops || nome ? esc((ops ? '[' + dig(ops) + '] ' : '') + (nome || 'nome não informado')) : 'não informado'; };
  var ROT = { ok: ['Corrigido', VERDE], ficou: ['Ficou para trás', VERMELHO], tarde: ['Rota já tinha saído', AMARELO], sem: ['Sem rota certa', CINZA], aberto: ['Em andamento', AZUL], semres: ['Sem resultado lido', CINZA] };
  function tabErros(l, vazio) {
    var a = l.slice().sort(function (x, y) { return y.det - x.det; });
    return tab(['BR', 'Bipado em', 'Quem bipou', 'Rota certa', 'Achado', 'Aviso na mesa', 'Resultado', 'Tempo'], a.slice(0, 150).map(function (o) {
      var x = ROT[o.t]; return [global.GIA_INV_PISO && GIA_INV_PISO.br ? GIA_INV_PISO.br(o.r.br) : '<b>' + esc(o.r.br) + '</b>', esc(o.r.achadoEm || '—'), quem(o.r.ops, o.r.nome), esc(o.certa || '—') + (o.ops ? '<br><small>' + quem(o.ops, o.nome) + '</small>' : ''), hm(o.det), o.av ? hm(o.av) : '—', '<span style="color:' + x[1] + ';font-weight:700">' + (o.r.salvamento && o.t === 'ficou' ? 'Levado ao salvamento' : x[0]) + '</span>' + ((o.t === 'ficou' || o.t === 'tarde') && o.r.piso ? '<br><small>' + (o.r.piso.s === 'v' ? 'voltou da rota e o hub ainda não recebeu' : o.r.piso.s ? 'ainda no hub na varredura' : 'não estava no hub na varredura: localizar') + '</small>' : '') + (o.t === 'ficou' && o.r.peguei ? '<br><small>marcou Peguei, o SPX não confirmou</small>' : ''), dur(o.tempo)];
    }), vazio) + (a.length > 150 ? nota('Mostrando os 150 mais recentes de ' + nf(a.length) + '. A lista inteira está em Incorretos.') : '');
  }

  /* ---------- telas ---------- */
  function prontas(dia) {
    ligaDia(dia); if (S.neg) return espera('O banco não liberou esta leitura para o seu acesso.'); if (!S.recs) return espera('Lendo os erros do dia…');
    return Object.keys(S.recs).length ? '' : espera('Nenhum erro registrado pela conferência ' + (dia === hoje() ? 'hoje até agora' : 'em ' + diaBR(dia)) + '. Pode não ter havido operação ou leitura do SPX.');
  }
  function telaDia(dia) {
    S.cart = {}; var f = prontas(dia); if (f) return f;
    var l = lista(S.recs, dia), c = soma(l), so = function (t) { return l.filter(function (o) { return t.indexOf(o.t) >= 0; }); }, tempos = l.map(function (o) { return o.tempo; }).filter(function (x) { return x != null; }), L = lados(c), pe = pessoas(l);
    var fora = c.sem + c.semres + c.aberto;
    return kpis([
      cartao('n', 'Erros achados', nf(c.n), 'bipados na rota errada', '', tabErros(l, '')),
      c.av ? cartao('av', 'Avisados na mesa', nf(c.av), pc(pct(c.av, c.n)) + ' dos erros', '', nota('O aviso chegou na tela de pelo menos uma das duas mesas. Não prova que a pessoa leu.') + tabErros(l.filter(function (o) { return o.av; }), '')) : '',
      cartao('ok', 'Corrigidos', c.fim ? nf(c.ok) : '—', c.fim ? pc(pct(c.ok, c.fim)) + ' dos que já têm resultado' : 'nenhum resultado ainda', 'ok', nota('O SPX mostrou o pacote conferido na rota certa.') + tabErros(so(['ok']), 'Nenhum até agora.')),
      cartao('fic', 'Ficaram para trás', c.fim ? nf(c.ficou + c.tarde) : '—', !c.fim ? 'nenhum resultado ainda' : c.pisoLido ? nf(c.piso) + ' ainda no hub na varredura' : c.tarde ? nf(c.tarde) + ' já não davam tempo' : 'a rota certa fechou sem eles', 'bad', nota('Toque no BR para ver onde ele está no SPX. Pode ter ido com o motorista da rota em que foi bipado, ou ainda estar no hub. ') + nota('Resultado provisório: diz que a rota certa fechou sem o pacote. ' + (c.tarde ? 'Em ' + nf(c.tarde) + ', a rota certa já tinha saído quando o erro apareceu. ' : '') + (c.peg ? 'Em ' + nf(c.peg) + ', alguém marcou Peguei, mas o SPX não mostrou o pacote na rota certa.' : '')) + tabErros(so(['ficou', 'tarde']), 'Nenhum até agora.')),
      tempos.length ? cartao('tempo', 'Tempo até corrigir', dur(meio(tempos)), 'valor do meio, em ' + plural(tempos.length, 'pacote', 'pacotes'), '', nota('Do momento em que o SPX acusou o erro até o pacote aparecer na rota certa. Pode variar cerca de 1 minuto, que é o intervalo da leitura.') + tabErros(l.filter(function (o) { return o.tempo != null; }), '')) : '',
      fora ? cartao('fora', dia === hoje() ? 'Ainda sem resultado' : 'Sem resultado', nf(fora), [c.aberto ? nf(c.aberto) + ' em andamento' : '', c.sem ? nf(c.sem) + ' sem rota certa' : '', c.semres ? nf(c.semres) + ' não lidos' : ''].filter(Boolean).join(' · '), 'warn', nota('Não entram na porcentagem.') + tabErros(so(['aberto', 'sem', 'semres']), '')) : ''
    ]) + (c.av ? '' : nota('Neste dia nenhuma mesa registrou aviso. Os números valem como "antes".')) + GIA_VIZ.graficos([
      GIA_VIZ.rosca('O que aconteceu com os erros', [{ l: c.av ? 'Corrigidos com aviso' : 'Corrigidos', v: c.av ? c.okAv : c.ok, c: VERDE }, { l: 'Corrigidos sem aviso', v: c.av ? c.ok - c.okAv : 0, c: AZUL }, { l: 'Ficaram para trás', v: c.ficou, c: VERMELHO }, { l: 'Rota já tinha saído', v: c.tarde, c: AMARELO }, { l: 'Ainda sem resultado', v: fora, c: CINZA }], 'erros'),
      L.com.b && L.sem.b ? comSem('O aviso fez diferença neste dia?', L) : '',
      GIA_VIZ.deitadas('Quem mais corrigiu', pe.filter(function (p) { return p.ok; }).slice(0, 8).map(function (p) { return { l: (p.ops ? '[' + p.ops + '] ' : '') + (p.nome || 'nome não informado'), v: p.ok, tx: plural(p.ok, 'pacote', 'pacotes') }; }), VERDE)
    ]);
  }
  var comSem = function (t, L) { return GIA_VIZ.deitadas(t, [{ l: 'Com aviso: ' + nf(L.com.a) + ' de ' + nf(L.com.b) + ' corrigidos', v: L.com.v, de: 100, tx: L.com.v + '%', c: VERDE }, { l: 'Sem aviso: ' + nf(L.sem.a) + ' de ' + nf(L.sem.b) + ' corrigidos', v: L.sem.v, de: 100, tx: L.sem.v + '%', c: CINZA }]); };
  function pessoas(l) {
    var m = {}; l.forEach(function (o) {
      if (!o.ops && !o.nome) return; var p = m[o.ops || o.nome] || (m[o.ops || o.nome] = { ops: o.ops, nome: '', av: 0, ok: 0, okAv: 0, fic: 0, t: [] }); p.nome = p.nome || o.nome;
      if (o.r.avisado) p.av++; if (o.t === 'ok') { p.ok++; if (o.av) p.okAv++; if (o.tempo != null) p.t.push(o.tempo); } else if (o.t === 'ficou') p.fic++;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.ok - a.ok || a.fic - b.fic; });
  }
  function telaPessoas(dia) {
    var f = prontas(dia); if (f) return f; var l = lista(S.recs, dia), semNome = l.filter(function (o) { return (o.t === 'ok' || o.t === 'ficou') && !o.ops && !o.nome; }).length;
    return caixa('Quem estava com a rota certa', tab(['OPS e nome', 'Avisos recebidos', 'Corrigidos', 'Com aviso', 'Ficaram', 'Tempo até corrigir'], pessoas(l).filter(function (p) { return p.av || p.ok || p.fic; }).map(function (p) { return ['<b>' + quem(p.ops, p.nome) + '</b>', nf(p.av), nf(p.ok), nf(p.okAv), nf(p.fic), dur(meio(p.t))]; }), 'Ninguém corrigiu erro neste dia até agora.'),
      'Quem bipou errado está em Incorretos.' + (semNome ? ' Em ' + plural(semNome, 'erro', 'erros') + ' a leitura não trouxe quem estava com a rota.' : ''));
  }
  function junta(l, D) { var t = { dias: l.length }; l.forEach(function (d) { Object.keys(D[d]).forEach(function (k) { t[k] = (t[k] || 0) + D[d][k]; }); }); return t; }
  function telaAntes() {
    S.cart = {}; leDias(); if (!S.dias) return espera('Lendo os últimos ' + DIAS + ' dias…');
    var D = S.dias, todos = Object.keys(D).sort(), com = todos.filter(function (d) { return D[d].fim > 0; }), ini = todos.filter(function (d) { return D[d].av > 0; })[0] || '';
    if (!com.length) return espera(S.falhas ? 'O banco não liberou os dias anteriores para o seu acesso.' : 'Ainda não há dia fechado com resultado de erro lido.');
    var a = com.filter(function (d) { return !ini || d < ini; }), p = com.filter(function (d) { return ini && d >= ini; }), A = junta(a, D), P = junta(p, D), pa = pct(A.ok, A.fim), pp = pct(P.ok, P.fim), fa = a.length ? (A.ficou + A.tarde) / a.length : null, fp = p.length ? (P.ficou + P.tarde) / p.length : null, L = lados(P);
    var poucos = function (n) { return n < POUCOS ? ' · ainda poucos dias' : ''; }, tabela = function (l) { return tab(['Dia', 'Erros', 'Avisados', 'Corrigidos', '%', 'Ficaram', 'Sem rota certa'], l.slice().reverse().map(function (d) { var x = D[d]; return ['<b>' + diaBR(d) + '</b>', nf(x.n), ini && d >= ini ? nf(x.av) : '—', nf(x.ok), pc(pct(x.ok, x.fim)), nf(x.ficou + x.tarde), nf(x.sem)]; }), 'Nenhum dia.'); };
    var g = com.slice(-NO_GRAFICO), cor = function (d) { return ini && d >= ini ? VERDE : CINZA; };
    return kpis([
      a.length ? cartao('antes', 'Corrigidos antes do aviso', pc(pa), plural(a.length, 'dia', 'dias') + poucos(a.length), '', tabela(a)) : '',
      p.length ? cartao('depois', 'Corrigidos com o aviso', pc(pp), plural(p.length, 'dia', 'dias') + poucos(p.length), 'ok', tabela(p)) : '',
      fa != null ? cartao('fa', 'Ficavam por dia, antes', nf(Math.round(fa)), 'média de ' + plural(a.length, 'dia', 'dias'), '', tabela(a)) : '',
      fp != null ? cartao('fp', 'Ficam por dia, com o aviso', nf(Math.round(fp)), 'média de ' + plural(p.length, 'dia', 'dias'), 'ok', tabela(p)) : ''
    ]) + nota((ini ? 'O aviso começou a chegar nas mesas em ' + diaBR(ini) + '. ' : 'Nenhuma mesa registrou aviso ainda: tudo aqui é o "antes". ') + 'Hoje não entra, porque ainda não acabou.' + (!a.length ? ' Não há dia anterior com resultado para comparar.' : '') + (S.falhas ? ' Não foi possível ler ' + plural(S.falhas, 'dia', 'dias') + '.' : '')) + GIA_VIZ.graficos([
      GIA_VIZ.barras('Corrigidos de cada 100 erros, por dia', g.map(function (d) { return { l: diaBR(d), v: pct(D[d].ok, D[d].fim), c: cor(d) }; }), VERDE, '%'),
      GIA_VIZ.barras('Ficaram para trás, por dia', g.map(function (d) { return { l: diaBR(d), v: D[d].ficou + D[d].tarde, c: ini && d >= ini ? VERMELHO : CINZA }; }), VERMELHO, 'pacotes'),
      p.length && L.com.b && L.sem.b ? comSem('Nos mesmos dias, com e sem aviso', L) : ''
    ]) + nota((ini && a.length ? 'Nos gráficos, cinza é antes do aviso. ' : '') + 'Mede só pacote bipado na rota errada na conferência. Pacote que chega de outro hub, avaria e falta de motorista não entram aqui.');
  }

  global.GIA_AVISOS = {
    tela: function (qual, dia) { GIA_VIZ.registra('avc', function (id) { var c = S.cart[id]; return c ? { t: c.t, v: c.v, sub: c.sub, corpo: c.corpo } : null; }); return qual === 'antes' ? telaAntes() : qual === 'pessoas' ? telaPessoas(dia) : telaDia(dia); },
    le: le, soma: soma, lista: lista, state: S
  };
  /* saiu da tela: para de ouvir o banco */
  setInterval(function () { if (!S.dia) return; var v = document.getElementById('view-auditoria'), a = global.GIA_AUD; if (!v || !v.classList.contains('active') || !a || !/^avc/.test(a.state.sub)) larga(); }, 15000);
})(typeof window !== 'undefined' ? window : globalThis);
