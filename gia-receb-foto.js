/* G.ia — foto do recebimento para o grupo do Telegram (pedido do Giovani, 31/12/2026): numa imagem só, cada pessoa com o que recebeu e o backlog que bipou
 * ("João 3.145 + backlog 1.234"). Não é automática: ele abre em Recebimento, "Por pessoa", confere a imagem e toca em Enviar quando o recebimento acaba.
 * Só usa o que a página já tem na memória: GIA_CENTRAL.hourlyModel() (tarefas RT) e GIA_ONDAS.bipStats() (bipe do backlog). São contagens diferentes: ficam lado a lado, sem somar.
 * Quem envia é o Worker gia-telegram, que confere o login no banco (só administrador). A chave do robô fica na Cloudflare, nunca aqui. */
(function (global) {
  'use strict';
  if (global.GIA_RECEB_FOTO) return;
  var doc = document, TZ = 'America/Campo_Grande', URL_ROBO = 'https://gia-telegram.giovanirezende340.workers.dev/enviar', MAX = 40;
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var hora = function (ms) { return new Date(ms).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); };
  var chave = function (v) { return (String(v || '').match(/ops\s*(\d+)/i) || [])[1] || ''; };
  var pode = function () { try { return String((currentUser || {}).role || '').toUpperCase() === 'ADMIN'; } catch (_) { return false; } };

  var bonito = function (n) { return String(n || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/(^|[\s'-])([^\s'-])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (D[aeo]s?|E) /g, function (m) { return m.toLowerCase(); }); };
  /* { dia, rec, bk, l: [{nome, ops, rec, bk}], avisos }. Sem leitura = null, nunca zero */
  function modelo() {
    var hm = null, st = null, P = {}, av = []; try { hm = global.GIA_CENTRAL.hourlyModel(); } catch (_) {} try { st = global.GIA_ONDAS.bipStats(); } catch (_) {}
    var ops = hm && hm.operators || [], temR = ops.length > 0, temB = !!st, pega = function (id, nome) { var k = chave(id) || 'n:' + String(nome || id).trim().toLowerCase(); return P[k] || (P[k] = { nome: '', ops: chave(id) ? 'Ops' + chave(id) : '', rec: temR ? 0 : null, bk: temB ? 0 : null }); };
    ops.forEach(function (o) { var p = pega(o.ops, o.name); p.rec += Number(o.total) || 0; p.nome = bonito(o.name) || p.nome; });
    Object.keys(st && st.ops || {}).forEach(function (k) { var nome = k.replace(/[[_]?ops\s*\d+[\]_]?/i, '').replace(/^[\s·_-]+/, '').trim(), p = pega(k, nome); p.bk += Number(st.ops[k]) || 0; p.nome = p.nome || bonito(nome); });
    if (hm && hm.opAte) av.push('Nomes do recebimento lidos até ' + hora(hm.opAte) + '.');
    if (hm && !temR) av.push('Esta leitura do recebimento não traz o nome de quem bipou.');
    if (!temB) av.push('Backlog sem leitura.');
    else { var k = st.spx, t = k && Date.parse(k.at) || 0; if (k && Date.now() - t > 20 * 60000) av.push((k.naVolta || 0) > (k.conferidos || 0) ? 'Backlog parcial, conferido até ' + hora(t) + '.' : 'Backlog lido às ' + hora(t) + '.'); }
    return { dia: hm && hm.day || new Date().toLocaleDateString('en-CA', { timeZone: TZ }), rec: hm ? hm.total : null, bk: temB ? st.n : null, avisos: av,
      l: Object.keys(P).map(function (k) { return P[k]; }).filter(function (p) { return p.rec || p.bk; }).sort(function (a, b) { return (b.rec || 0) - (a.rec || 0) || (b.bk || 0) - (a.bk || 0); }) };
  }

  function desenha(M) {
    var l = M.l.slice(0, MAX), A = 86, H = 440 + Math.max(1, l.length) * A + (M.l.length > MAX ? 44 : 0) + M.avisos.length * 36 + 60, c = doc.createElement('canvas'), x = c.getContext('2d'); c.width = 1080; c.height = H;
    var T = function (t, px, py, tam, cor, al, peso, larg) { t = String(t); x.font = (peso || 400) + ' ' + tam + 'px system-ui, "Segoe UI", Roboto, Arial, sans-serif'; if (larg && x.measureText(t).width > larg) { while (t && x.measureText(t + '…').width > larg) t = t.slice(0, -1); t += '…'; } x.fillStyle = cor; x.textAlign = al || 'left'; x.fillText(t, px, py); };
    x.fillStyle = '#111827'; x.fillRect(0, 0, 1080, H); x.fillStyle = '#fb923c'; x.fillRect(0, 0, 1080, 12);
    T('Recebimento e backlog', 60, 100, 56, '#fff', 'left', 700); T('LM Campo Grande · ' + M.dia.split('-').reverse().join('/') + ' · até ' + hora(Date.now()), 60, 148, 30, '#cbd5e1');
    [['Recebido', M.rec, '#38bdf8', 60], ['Backlog bipado', M.bk, '#fb923c', 550]].forEach(function (k) { x.fillStyle = '#1b2436'; x.fillRect(k[3], 180, 470, 130); T(k[0], k[3] + 22, 220, 26, '#e2e8f0'); T(nf(k[1]), k[3] + 22, 290, 62, k[1] == null ? '#94a3b8' : k[2], 'left', 700); });
    T('Pessoa', 60, 366, 26, '#cbd5e1'); T('recebido', 800, 366, 26, '#cbd5e1', 'right'); T('+ backlog', 1020, 366, 26, '#cbd5e1', 'right');
    var y = 420; l.forEach(function (p, i) {
      T(i + 1 + 'º', 60, y, 28, '#94a3b8'); T(p.nome || p.ops || '—', 122, p.nome ? y - 6 : y, 30, '#fff', 'left', 700, 520); if (p.nome) T(p.ops, 122, y + 22, 21, '#94a3b8');
      T(nf(p.rec), 800, y, 36, '#38bdf8', 'right', 700); T(p.bk ? '+ ' + nf(p.bk) : nf(p.bk), 1020, y, 32, '#fb923c', 'right', 700); x.fillStyle = '#334155'; x.fillRect(60, y + 38, 960, 1); y += A;
    });
    if (!l.length) { T('Sem leitura por pessoa agora.', 60, y, 30, '#cbd5e1'); y += A; }
    if (M.l.length > MAX) { T('e mais ' + (M.l.length - MAX), 60, y, 26, '#cbd5e1'); y += 44; }
    M.avisos.forEach(function (a) { T(a, 60, y, 25, '#fcd34d', 'left', 400, 960); y += 36; });
    T('Lido do SPX pelo G.ia.', 60, H - 30, 24, '#94a3b8'); T('G.ia', 1020, H - 30, 28, '#fb923c', 'right', 700); return c;
  }

  function envia(b) {
    var u = null; try { u = firebase.auth().currentUser; } catch (_) {} if (!u) return Promise.reject(new Error('Entre de novo no G.ia e tente outra vez.'));
    var corta = global.AbortController ? new AbortController() : null, pz = setTimeout(function () { if (corta) corta.abort(); }, 30000), fim = function () { clearTimeout(pz); };
    return u.getIdToken().then(function (t) { return fetch(URL_ROBO, { method: 'POST', headers: { 'content-type': 'image/png', authorization: 'Bearer ' + t }, body: b, signal: corta ? corta.signal : undefined }); })
      .then(function (r) { fim(); return r.text().then(function (t) { if (!r.ok) { var e = new Error(t.slice(0, 160)); e.dito = 1; throw e; } }); }, function (e) { fim(); throw e; });
  }

  function abre() {
    var M = modelo(), velho = doc.getElementById('rf-dlg'); if (velho) velho.remove();
    desenha(M).toBlob(function (b) {
      if (!b) return; var url = URL.createObjectURL(b), d = doc.createElement('div'), estado = '', vazio = !M.l.length; d.id = 'rf-dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Foto do recebimento');
      d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(5,10,20,.92);overflow:auto;padding:14px;text-align:center';
      d.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn btn-primary" data-r="manda"' + (vazio ? ' disabled' : '') + '>Enviar no Telegram</button><a class="btn btn-secondary" style="text-decoration:none" download="recebimento-backlog-' + M.dia + '.png" href="' + url + '">Baixar imagem</a><button class="btn btn-secondary" data-r="fecha">Fechar</button></div><div id="rf-msg" role="status" style="color:#fff;font-size:16px;min-height:24px;margin:10px 0">' + (vazio ? 'Sem leitura por pessoa agora: não há o que enviar.' : 'Confira e toque em Enviar. Vai para o grupo do Telegram.') + '</div><img alt="Recebimento e backlog por pessoa" style="max-width:min(100%,640px);border-radius:12px" src="' + url + '">';
      var msg = function (t, cor) { var e = d.querySelector('#rf-msg'); e.textContent = t; e.style.color = cor; }, bt = d.querySelector('[data-r=manda]');
      d.onclick = function (e) {
        var k = e.target.getAttribute('data-r'); if (k === 'fecha') { d.remove(); URL.revokeObjectURL(url); }
        if (k !== 'manda' || estado) return; estado = 'indo'; bt.disabled = true; msg('Enviando…', '#fff');      // toque duplo não manda duas vezes
        envia(b).then(function () { estado = 'foi'; bt.textContent = 'Enviado'; msg('Enviado no grupo às ' + hora(Date.now()) + '.', '#4ade80'); },
          function (er) { estado = ''; bt.disabled = false; msg(er.dito ? er.message : 'Não consegui confirmar o envio. Veja no grupo antes de tentar de novo.', '#fdba74'); });
      };
      doc.body.appendChild(d);
    }, 'image/png');
  }

  function botao() {
    var c = doc.getElementById('recOperatorsBody'), p = c && c.closest('.panel-box'), t = p && p.querySelector('.panel-title'), b = doc.getElementById('rf-abre'); if (!t) return;
    if (!pode()) { if (b) b.remove(); return; } if (b) return;
    b = doc.createElement('button'); b.id = 'rf-abre'; b.type = 'button'; b.className = 'btn btn-primary btn-sm'; b.textContent = 'Foto para o Telegram'; b.onclick = abre; t.appendChild(b);
  }
  setInterval(function () { if (!doc.hidden) botao(); }, 3000); botao();
  global.GIA_RECEB_FOTO = { modelo: modelo, desenha: desenha, abre: abre };
})(window);
