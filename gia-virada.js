/* G.ia: em que dia da OPERAÇÃO do LM estamos (pedido do Giovani, 30/12/2026). A operação começa perto das 22h e termina cedo: o dia vira às 21:00, e não à meia-noite.
 * O dia 31 vai das 21:00 do dia 30 às 21:00 do dia 31. Nada é apagado: cada dia continua guardado na data dele.
 * Só vira quando a extensão avisa que já grava assim, em giaFm/lmVirada/dia = { h: 21, desde: 'AAAA-MM-DD' } (extensão 1.9.95). Sem o aviso, tudo continua à meia-noite; dia antes de "desde" também.
 * Vale para o MOVIMENTO do dia: recebimento, conferência, mesas, erros, escalas, romaneio, XPT e backlog bipado. FM, piso, reporte de turno, varredura, devolução e tratativas usam o dia do calendário (cal). */
(function (global) {
  'use strict';
  var TZ = 'America/Campo_Grande', GUARDA = 'GIA_LM_VIRADA', H3 = 3600000, V = null, ligado = false, tentou = 0;
  var F = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  var vale = function (v) { return v && Number(v.h) > 12 && Number(v.h) < 24 && /^\d{4}-\d\d-\d\d$/.test(v.desde || '') ? { h: Number(v.h), desde: v.desde } : null; };
  try { V = vale(JSON.parse(localStorage.getItem(GUARDA) || 'null')); } catch (_) {}
  var ms = function (v) { return v === undefined ? Date.now() : new Date(v).getTime(); };
  function cal(v) { return F.format(new Date(ms(v))); }
  function vira(day) { return !!V && String(day) >= V.desde; }
  function dia(v) { var t = ms(v), c = cal(t); if (!V) return c; var d = cal(t + (24 - V.h) * H3); return vira(d) ? d : c; }
  var zero = function (day) { return Date.parse(day + 'T00:00:00-04:00'); };
  /* começo do dia, em ms */
  function ini(day) { return zero(day) - (vira(day) ? (24 - V.h) * H3 : 0); }
  /* fim do dia, em ms: o dia seguinte começa aí (o último dia antes da troca é mais curto) */
  function fim(day) { return ini(cal(zero(day) + 36 * H3)); }
  /* hora do relógio (0 a 23) dentro desse dia, em ms: às 22h do dia 31 é a noite do dia 30 */
  function hora(day, h) { return zero(day) + Number(h) * H3 - (vira(day) && Number(h) >= V.h ? 24 * H3 : 0); }
  /* lugar da hora no dia: com a virada às 21h, 21, 22 e 23 vêm antes de 0 */
  function pos(day, h) { return vira(day) ? (Number(h) + 24 - V.h) % 24 : Number(h); }
  function horas(day) { var l = []; for (var i = 0; i < 24; i++) l.push(vira(day) ? (i + V.h) % 24 : i); return l; }
  function noite(day) { return vira(day) ? V.h : 24; }
  function aplica(v) {
    var n = vale(v); if (JSON.stringify(n) === JSON.stringify(V)) return; V = n;
    try { if (n) localStorage.setItem(GUARDA, JSON.stringify(n)); else localStorage.removeItem(GUARDA); } catch (_) {}
  }
  /* uma escuta só; recusada (sem login), tenta de novo depois de 1 min */
  function ligar(db) {
    if (ligado || !db || Date.now() - tentou < 60000) return; ligado = true; tentou = Date.now();
    try { db.ref('giaFm/lmVirada/dia').on('value', function (s) { aplica(s.val()); }, function () { ligado = false; }); } catch (_) { ligado = false; }
  }
  global.GIA_VIRADA = { cal: cal, dia: dia, ini: ini, fim: fim, hora: hora, pos: pos, horas: horas, noite: noite, vira: vira, aplica: aplica, ligar: ligar };
})(window);
