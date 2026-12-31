/* G.ia — Privacidade: apaga do Firebase o endereço, o CEP e a localização (latitude e longitude) dos romaneios já enviados. Só o dono vê e usa (Configurações).
 * Mexe em quatro posições de cada pacote (13 = latitude, 14 = longitude, 15 = CEP, 16 = endereço) e em mais nada. Cada parte é trocada em transação e lida de novo para conferir. */
(function (global) {
  'use strict';
  if (global.GIA_PRIV) return;
  var doc = document, ONDAS = ['AM1', 'AM2', 'PM'], RAIZ = 'giaLive/romaneio', S = { ocupado: false, partes: null, uid: '', dono: false };
  var $ = function (id) { return doc.getElementById(id); };
  var nf = function (n) { return Number(n || 0).toLocaleString('pt-BR'); };
  var br = function (d) { return d.split('-').reverse().slice(0, 2).join('/'); };
  var eu = function () { try { return firebase.auth().currentUser; } catch (_) { return null; } };
  var ref = function (p) { return firebase.database().ref(RAIZ + '/' + p); };

  /* texto da parte -> texto sem endereço, CEP e localização + quantos pacotes tinham */
  function limpar(txt) {
    var o = JSON.parse(txt), n = 0, vazio, uso = {}, cep = {}, COLS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 17, 18];
    if (!o || !Array.isArray(o.d) || !Array.isArray(o.p)) throw new Error('formato desconhecido');
    o.p.forEach(function (r) { COLS.forEach(function (c) { uso[r[c]] = 1; }); if (r[16] || o.d[r[15]] || r[13] || r[14]) { n++; if (o.d[r[15]]) cep[r[15]] = 1; } });
    if (!n) return { txt: txt, n: 0 };
    vazio = o.d.indexOf(''); if (vazio < 0) vazio = o.d.push('') - 1;
    o.p.forEach(function (r) { r[13] = null; r[14] = null; r[15] = vazio; r[16] = ''; });
    Object.keys(cep).forEach(function (i) { if (!uso[i]) o.d[i] = ''; });   // tira o CEP também da lista de textos
    return { txt: JSON.stringify(o), n: n };
  }
  async function chaves(p) {   // só os nomes, sem baixar o conteúdo
    var t = await eu().getIdToken(), r = await fetch(GIA_FIREBASE_CONFIG.databaseURL + '/' + RAIZ + p + '.json?shallow=true&auth=' + encodeURIComponent(t));
    if (!r.ok) throw new Error('HTTP ' + r.status); return Object.keys((await r.json()) || {});
  }
  async function listar(diz) {
    var out = [], i, j;
    try {
      var dias = (await chaves('')).sort();
      for (i = 0; i < dias.length; i++) { var on = await chaves('/' + dias[i]); for (j = 0; j < on.length; j++) (await chaves('/' + dias[i] + '/' + on[j] + '/chunks')).forEach(function (k) { out.push({ dia: dias[i], onda: on[j], k: k }); }); }
      return { partes: out, tudo: true };
    } catch (_) { out = []; }
    /* o banco não deixou listar: procura dia a dia, 180 dias para trás e 7 para a frente */
    var hoje = Date.parse(giaDayKey() + 'T12:00:00Z'), erro = null, leu = 0;
    for (i = 7; i > -180; i -= 10) {
      diz('Procurando romaneios antigos…'); var pend = [];
      for (j = i; j > i - 10 && j > -180; j--) ONDAS.forEach(function (o) { var d = new Date(hoje + j * 86400000).toISOString().slice(0, 10); pend.push(ref(d + '/' + o + '/meta/chunks').once('value').then(function (s) { leu++; for (var c = 0; c < Number(s.val() || 0); c++) out.push({ dia: d, onda: o, k: String(c) }); }).catch(function (e) { erro = e; })); });
      await Promise.all(pend);
    }
    if (!leu && erro) throw erro;
    return { partes: out, tudo: false, falhou: !!erro };
  }
  function grupos(l) { var g = {}; l.forEach(function (x) { g[x.dia + '|' + x.onda] = 1; }); return Object.keys(g).sort(); }
  function diz(t, cor) { var e = $('gia-priv-msg'); if (e) { e.textContent = t; e.style.color = cor || 'var(--text-muted)'; } }
  function trava(v) { S.ocupado = v; ['gia-priv-ver', 'gia-priv-ok'].forEach(function (i) { var b = $(i); if (b) b.disabled = v; }); }
  async function verificar() {
    if (S.ocupado || !(await souDono())) return; trava(true); $('gia-priv-ok').style.display = 'none'; S.partes = null; diz('Procurando romaneios no Firebase…');
    try {
      var r = await listar(diz), g = grupos(r.partes); S.partes = r.partes;
      if (!g.length) diz(r.falhou ? 'O banco recusou parte da leitura e nada foi encontrado.' : 'Nenhum romaneio guardado no Firebase.');
      else { diz(nf(g.length) + ' romaneio(s) no Firebase, de ' + br(g[0].split('|')[0]) + ' a ' + br(g[g.length - 1].split('|')[0]) + '. Nada foi apagado ainda.' + (r.tudo ? '' : ' Busca limitada aos últimos 180 dias.')); $('gia-priv-ok').style.display = ''; }
    } catch (e) { diz('Não consegui ler o Firebase: ' + (e && (e.code || e.message) || e), 'var(--red-realoc)'); }
    trava(false);
  }
  async function apagar() {
    if (S.ocupado || !S.partes || !S.partes.length || !(await souDono())) return;
    if (!confirm('Apagar o endereço, o CEP e a localização de ' + grupos(S.partes).length + ' romaneio(s) guardados no Firebase?\n\nBR, rota, gaiola, cidade, bairro e LH continuam.\nIsto não pode ser desfeito.')) return;
    trava(true); var pac = 0, ja = 0, falhas = [], motivo = '', i;
    for (i = 0; i < S.partes.length; i++) {
      var x = S.partes[i], n = 0, erro = null; diz('Limpando ' + x.onda + ' de ' + br(x.dia) + '… ' + (i + 1) + '/' + S.partes.length + '. Não feche o G.ia.');
      try {
        var rf = ref(x.dia + '/' + x.onda + '/chunks/' + x.k);
        /* transação: se alguém reenviar o romaneio no mesmo instante, limpa o que está lá, nunca volta o antigo */
        await rf.transaction(function (v) { n = 0; erro = null; if (typeof v !== 'string') return v; try { var r = limpar(v); n = r.n; return n ? r.txt : undefined; } catch (e) { erro = e; return undefined; } }, undefined, false);
        if (erro) throw erro;
        var s = (await rf.once('value')).val(); if (typeof s === 'string' && limpar(s).n) throw new Error('ainda tem endereço ou localização');
        if (n) pac += n; else ja++;
      } catch (e) { falhas.push(x); motivo = String(e && (e.code || e.message) || e); console.warn('[GIA-PRIV] ' + x.dia + '/' + x.onda + '/' + x.k, e && (e.code || e.message)); }
    }
    try { registrarLog('PRIVACIDADE', '-', 'Endereço, CEP e localização apagados do Firebase: ' + pac + ' pacotes, ' + falhas.length + ' partes com falha'); } catch (_) {}
    S.partes = falhas; trava(false); $('gia-priv-ok').style.display = falhas.length ? '' : 'none';
    diz(falhas.length ? 'Limpei ' + nf(pac) + ' pacotes, mas ' + falhas.length + ' parte(s) falharam. Clique de novo para tentar só as que faltam. Motivo: ' + motivo + '.' : pac ? 'Pronto: endereço, CEP e localização apagados de ' + nf(pac) + ' pacotes e conferidos.' : 'Já estava limpo: nenhum endereço, CEP ou localização encontrado.', falhas.length ? 'var(--yellow-vol)' : 'var(--green-ok)');
  }
  async function souDono() { var u = eu(); if (!u || !global.GIA_FM || !global.GIA_FM.ehDono) return false; if (S.uid !== u.uid) { S.dono = await global.GIA_FM.ehDono(u); S.uid = u.uid; } return S.dono; }
  async function painel() {
    var v = $('view-config'); if (!v || !v.classList.contains('active') || S.ocupado) return;
    var ok = await souDono(), b = $('gia-priv'); if (!ok) { if (b) b.remove(); return; } if (b) return;
    v.insertAdjacentHTML('beforeend', '<div class="panel-box" id="gia-priv" data-gia-no-translate><div class="panel-title"><span>Privacidade: endereços no Firebase</span></div><p style="font-size:13px;color:var(--text-muted);margin:0 0 12px">Apaga o endereço, o CEP e a localização no mapa dos clientes nos romaneios já enviados. BR, rota, gaiola, cidade, bairro e LH não mudam.</p><button type="button" class="btn btn-secondary" id="gia-priv-ver">1. Verificar romaneios</button> <button type="button" class="btn btn-danger" id="gia-priv-ok" style="display:none">2. Apagar endereço, CEP e localização</button><div id="gia-priv-msg" role="status" style="font-size:13px;margin-top:12px"></div></div>');
    $('gia-priv-ver').onclick = verificar; $('gia-priv-ok').onclick = apagar;
  }
  global.GIA_PRIV = { limpar: limpar };
  setInterval(function () { painel().catch(function () {}); }, 1500);
})(window);
