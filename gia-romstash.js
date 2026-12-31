/* G.ia — Romaneio do próximo dia sem apagar o de hoje.
 * O G.ia guarda 1 romaneio por turno (AM1/AM2/PM) no dia de hoje. Se o arquivo é de outro dia (data da expedição na dashboard
 * ou o dia escolhido em "Dia da operação"), ele NÃO entra agora: fica guardado neste navegador e entra sozinho quando o dia da operação chegar (21:00 da véspera, gia-virada.js).
 * Hoje continua intacto. Cada PC guarda o seu (igual ao romaneio normal). */
(function (global) {
  'use strict';
  if (global.GIA_ROMSTASH) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var $ = function (id) { return doc.getElementById(id); };
  var today = function () { return GIA_VIRADA.dia(); };
  var HORA = function (day) { return GIA_VIRADA.vira(day) ? 'às ' + GIA_VIRADA.noite(day) + 'h do dia ' + br(addDays(day, -1)) : 'às 00h'; };          // quando o dia da operação começa
  var addDays = function (day, n) { var d = new Date(day + 'T12:00:00-04:00'); d.setUTCDate(d.getUTCDate() + n); return d.toLocaleDateString('en-CA', { timeZone: TZ }); };
  var br = function (day) { var p = String(day || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : day; };
  var KEY = function (day, shift) { return 'giaRomStash_' + day + '_' + shift; };

  var quem = function () { try { return currentUser ? { id: String(currentUser.id || ''), name: String(currentUser.name || ''), outroHub: !!(global.GIA_CENTRAL && GIA_CENTRAL.outroHub && GIA_CENTRAL.outroHub()) } : null; } catch (_) { return null; } };

  function idb() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('IndexedDB não disponível'));
      var r = indexedDB.open('GIA_LARGE_DATA_V1', 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains('state')) r.result.createObjectStore('state'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function op(mode, fn) {
    return idb().then(function (c) {
      return new Promise(function (res, rej) {
        var tx = c.transaction('state', mode), st = tx.objectStore('state'), out;
        var rq = fn(st); if (rq) rq.onsuccess = function () { out = rq.result; };
        tx.oncomplete = function () { c.close(); res(out); }; tx.onerror = function () { c.close(); rej(tx.error); }; tx.onabort = function () { c.close(); rej(tx.error || new Error('abortado')); };
      });
    });
  }
  var put = function (k, v) { return op('readwrite', function (s) { return s.put(v, k); }); };
  var get = function (k) { return op('readonly', function (s) { return s.get(k); }); };
  var del = function (k) { return op('readwrite', function (s) { return s.delete(k); }); };
  var keys = function () { return op('readonly', function (s) { return s.getAllKeys(); }); };

  /* seletor "Dia da operação" ao lado do turno */
  function ensureSelect() {
    var turno = $('romaneio-turno'); if (!turno) return null;
    var sel = $('romaneio-dia'), t = today();
    if (!sel) {
      sel = doc.createElement('select'); sel.id = 'romaneio-dia'; sel.className = 'form-control'; sel.style.maxWidth = '210px';
      sel.title = 'Dia em que este romaneio vai ser trabalhado. Se for amanhã, ele fica guardado e entra sozinho quando o dia da operação virar, sem apagar o de hoje.';
      turno.parentNode.insertBefore(sel, turno.nextSibling);
    }
    if (sel.dataset.day !== t) {
      var keep = sel.value;
      sel.innerHTML = '<option value="' + t + '">Dia: hoje (' + br(t) + ')</option><option value="' + addDays(t, 1) + '">Dia: amanhã (' + br(addDays(t, 1)) + ') — guarda e entra ' + HORA(addDays(t, 1)) + '</option>';
      sel.dataset.day = t; if (keep && keep > t && keep <= addDays(t, 1)) sel.value = keep;
    }
    return sel;
  }
  /* chamado pelo leitor da dashboard (gia-ondas) quando acha a data da expedição no arquivo */
  function sugerirDia(expedicao) {
    var sel = ensureSelect(); if (!sel || !expedicao) return;
    var t = today();
    if (expedicao > t) {
      if (![].some.call(sel.options, function (o) { return o.value === expedicao; })) { var o = doc.createElement('option'); o.value = expedicao; o.textContent = 'Dia: ' + br(expedicao) + ' — guarda e entra no dia'; sel.appendChild(o); }
      sel.value = expedicao;
      aviso('Este arquivo é da expedição de ' + br(expedicao) + '. Ele vai ficar guardado e entra sozinho no dia ' + br(expedicao) + ', ' + HORA(expedicao) + '. O romaneio de hoje não muda.', 'warn');
    } else if (expedicao === t) { sel.value = t; aviso('', ''); }
  }
  function aviso(txt, cls) {
    var turno = $('romaneio-turno'); if (!turno) return;
    var box = $('gia-romstash-aviso');
    if (!box) { box = doc.createElement('div'); box.id = 'gia-romstash-aviso'; box.style.cssText = 'margin-top:10px;font-size:13px;padding:8px 12px;border-radius:8px'; var host = turno.closest('div'); if (host && host.parentNode) host.parentNode.insertBefore(box, host.nextSibling); }
    box.textContent = txt || ''; box.style.display = txt ? '' : 'none';
    box.style.background = cls === 'warn' ? 'rgba(245,158,11,.12)' : 'rgba(16,185,129,.12)'; box.style.border = '1px solid ' + (cls === 'warn' ? 'rgba(245,158,11,.5)' : 'rgba(16,185,129,.5)');
  }
  async function listar() {
    var t = today(), ks = (await keys().catch(function () { return []; })) || [];
    return ks.filter(function (k) { return /^giaRomStash_\d{4}-\d{2}-\d{2}_(AM1|AM2|PM)$/.test(k); }).map(function (k) { var p = k.split('_'); return { k: k, day: p[1], shift: p[2] }; }).filter(function (x) { return x.day >= t; });
  }
  async function mostrarGuardados() {
    var l = await listar(); if (!l.length) return;
    var box = $('gia-romstash-aviso'); if (box && box.textContent) return;
    aviso('Guardado para entrar no dia: ' + l.map(function (x) { return x.shift + ' de ' + br(x.day); }).join(', ') + '. Entra sozinho quando o dia da operação virar (com o G.ia aberto) ou na próxima vez que abrir.', 'ok');
  }

  /* importação: se o dia escolhido é futuro, prepara e guarda; senão, segue a importação normal */
  function wrap() {
    var orig = global.importarArquivoRomaneio;
    if (typeof orig !== 'function' || orig.__stash) return false;
    var novo = async function () {
      var sel = ensureSelect(), t = today(), alvo = sel && sel.value;
      if (!alvo || alvo <= t) return orig.apply(this, arguments);
      var shift = ($('romaneio-turno') || {}).value || 'AM1', file = $('file-romaneio') && $('file-romaneio').files && $('file-romaneio').files[0];
      if (!file) { alert('Selecione o arquivo do romaneio primeiro.'); return null; }
      if (!global.GIA_FAST_IMPORT || !global.GIA_FAST_IMPORT.prepare) { alert('O leitor de romaneio ainda está carregando. Tente de novo em alguns segundos.'); return null; }
      var btn = $('gia-import-button'), nuvem = global.GIA_CENTRAL && GIA_CENTRAL.guardados; if (btn) btn.disabled = true;
      try {
        /* já guardaram este dia e esta onda (aqui ou em outro PC): pergunta antes. "Não" = nada muda */
        var meu = await get(KEY(alvo, shift)).catch(function () { return null; });
        if (nuvem && !(await nuvem.confere(shift, alvo, meu ? { quem: meu.savedBy, em: meu.savedAt, n: meu.rows && meu.rows.length } : null))) return null;
        aviso('Lendo o arquivo para guardar…', 'ok');
        var prep = await global.GIA_FAST_IMPORT.prepare(file, shift);
        if (!prep.rows || !prep.rows.length) throw new Error('Arquivo sem linhas válidas.');
        await put(KEY(alvo, shift), { day: alvo, shift: prep.shift || shift, rows: prep.rows, importStats: prep.importStats || null, fileName: String(file.name || '').slice(0, 80), savedAt: new Date().toISOString(), savedBy: quem() });
        try { global.GIA_ONDAS.gravarDash(file, shift, alvo); } catch (_) {}
        if (nuvem) nuvem.marca(shift, alvo, prep.rows.length);
        aviso('Romaneio ' + shift + ' de ' + br(alvo) + ' guardado (' + prep.rows.length.toLocaleString('pt-BR') + ' linhas). Entra sozinho em ' + br(alvo) + ', ' + HORA(alvo) + '. O de hoje continua igual.', 'ok');
        alert('Romaneio ' + shift + ' de ' + br(alvo) + ' guardado.\n\nEle entra sozinho no dia ' + br(alvo) + ', ' + HORA(alvo) + ' (com o G.ia aberto) ou quando você abrir o G.ia nesse dia.\nO romaneio de hoje NÃO mudou.');
        return { stashed: true, day: alvo, shift: shift, rows: prep.rows.length };
      } catch (e) { aviso('Não foi possível guardar: ' + (e && e.message || e), 'warn'); alert('Não foi possível guardar o romaneio: ' + (e && e.message || e)); return null; }
      finally { if (btn) btn.disabled = false; }
    };
    novo.__stash = true; global.importarArquivoRomaneio = novo; return true;
  }

  /* ativação: quando o dia chega, importa o guardado como o romaneio do turno */
  var ativando = false;
  async function ativar() {
    if (ativando || typeof global.parseRowsToDB !== 'function') return;
    if (global.GIA_IMPORT_STATE && global.GIA_IMPORT_STATE.busy) return;
    ativando = true;
    try {
      var t = today(), ks = (await keys().catch(function () { return []; })) || [];
      for (var i = 0; i < ks.length; i++) {
        var k = ks[i], m = /^giaRomStash_(\d{4}-\d{2}-\d{2})_(AM1|AM2|PM)$/.exec(k); if (!m) continue;
        if (m[1] < t) { await del(k).catch(function () {}); continue; }   // ficou para trás: descarta
        if (m[1] !== t) continue;
        var rec = await get(k); if (!rec || !rec.rows) { await del(k).catch(function () {}); continue; }
        try {
          await global.parseRowsToDB(rec.rows, m[2], { day: t, importStats: rec.importStats || undefined, silent: true, guardado: { em: rec.savedAt || '', por: rec.savedBy || null } });
          await del(k);
          try { if (typeof global.registrarLog === 'function') global.registrarLog('ROMANEIO_AGENDADO', m[2], 'Romaneio ' + m[2] + ' guardado entrou no dia ' + t + ' (' + rec.fileName + ')'); } catch (_) {}
          aviso('Romaneio ' + m[2] + ' guardado entrou hoje (' + br(t) + ').', 'ok');
        } catch (e) { console.warn('[GIA-ROMSTASH] ativação', e); }
      }
    } finally { ativando = false; }
  }

  function tick() { try { ensureSelect(); wrap(); } catch (_) {} ativar().catch(function () {}); }
  global.GIA_ROMSTASH = { sugerirDia: sugerirDia, listar: listar, ativar: ativar };
  setTimeout(function () { tick(); mostrarGuardados(); }, 2500);
  setInterval(tick, 60000);
})(window);
