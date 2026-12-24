/* G.ia (FM) — Conta das 3 etapas: Recebido × Separado × Em TO, hora a hora e por auxiliar.
 * Só faz conta com o que a extensão já gravou em giaFmDay (leitura do SPX). Não lê nem grava nada a mais no Firebase.
 * Regra do Giovani (23/12): no fim do turno os três têm que bater. Dois iguais mostram em qual etapa o pacote se perdeu.
 * "Em TO" = pacote dentro de TO (saca). Não prova que subiu na carreta.
 * Etapa sem leitura = null, mostrada como "—": nunca zero. */
(function (global) {
  'use strict';
  const LIMITE_TAREFAS = 200;                       // extensão até a 1.9.47 lê no máximo 4 páginas de 50 tarefas de separação
  const ORDEM = Array.from({ length: 24 }, (_, i) => (i + 10) % 24);   // dia de produção do FM: das 10h às 10h
  const n0 = (v) => Number(v) || 0;
  const num = (v) => n0(v).toLocaleString('pt-BR');
  const val = (v) => (v == null ? '—' : num(v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nome = (s) => { const p = String(s || '—').trim().toLowerCase().split(/\s+/).map((x) => x.charAt(0).toUpperCase() + x.slice(1)); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0]; };
  const plural = (q, s) => `${num(q)} ${s}${q === 1 ? '' : 's'}`;

  /* o: { live, hora (0-23), min } */
  function calc(d, o) {
    if (!d) return null;
    o = o || {};
    const rec = d.receiving || {}, so = d.sorting || null, pk = d.packing || {}, hv = d.handovers || {}, s2 = (so && so.stage2) || null;
    const fb = d._fb || {};
    const live = !!o.live && !d.closed;
    // Zero só vale quando nenhuma outra etapa prova que houve pacote.
    let R = d.receiving ? n0(rec.total) : null, S = so ? n0(so.stage1 ? so.stage1.orders : so.orders) : null, T = d.packing ? n0(pk.total) : null;
    if (R === 0 && n0(hv.recv) > 0) R = null;
    if (T === 0 && s2 && n0(s2.tos) > 0) T = null;
    if (S === 0 && so && !so.stage1 && n0(so.tos) > 0) S = null;

    /* hora a hora, acumulado */
    const arr = (x) => (h) => n0((x || {})[h]);
    const rh = arr(rec.teamByHour), sh = arr(so && so.teamByHour), th = arr(pk.teamByHour);
    let ini = -1, fim = -1;
    ORDEM.forEach((h, i) => { if (rh(h) || sh(h) || th(h)) { if (ini < 0) ini = i; fim = i; } });
    if (live && ini >= 0) fim = Math.max(fim, ORDEM.indexOf(o.hora));
    const horas = []; let ar = 0, as = 0, at = 0;
    if (ini >= 0) for (let i = ini; i <= fim; i++) {
      const h = ORDEM[i]; ar += rh(h); as += sh(h); at += th(h);
      horas.push({ h, r: R == null ? null : rh(h), s: S == null ? null : sh(h), t: T == null ? null : th(h), ar: R == null ? null : ar, as: S == null ? null : as, at: T == null ? null : at });
    }
    /* TO feita antes do 1º recebimento do dia: esse pacote não entrou no "recebido" de hoje */
    let antes = 0;
    if (R > 0 && T != null) for (const x of horas) { if (x.r > 0) break; antes += x.t; }

    /* por auxiliar: recebeu × separou. "Em andamento" = até o que a pessoa recebeu na última hora */
    const janela = live ? [o.hora].concat(n0(o.min) < 30 ? [(o.hora + 23) % 24] : []) : [];
    const gente = {};
    const soma = (lista, k) => Object.values(lista || {}).forEach((x) => {
      if (!x) return; const id = x.o || x.n, g = gente[id] || (gente[id] = { o: x.o || '', n: x.n || x.o || '', r: 0, s: 0, novo: 0 });
      g[k] += n0(x.total); if (k === 'r') janela.forEach((h) => { g.novo += n0((x.h || {})[h]); });
    });
    if (R != null && S != null) { soma(rec.operators, 'r'); soma(so.operators, 's'); }
    /* 2ª separação maior que a 1ª: teve pacote que foi para TO sem contar na 1ª. A diferença por pessoa deixa de valer e ninguém é apontado. */
    const sep2 = s2 ? n0(s2.orders) : null, pulou = S != null && sep2 > S && R !== S ? sep2 - S : 0;
    const pessoas = Object.values(gente).map((g) => { const dif = g.r - g.s, anda = Math.max(0, Math.min(dif, g.novo)); return { ...g, dif, anda, parado: pulou ? 0 : Math.max(0, dif - anda) }; })
      .sort((a, b) => b.parado - a.parado || b.dif - a.dif);

    const difRS = R == null || S == null ? null : R - S, difST = S == null || T == null ? null : S - T, difRT = R == null || T == null ? null : R - T;
    const parado = difRS > 0 ? Math.min(difRS, pessoas.reduce((a, p) => a + p.parado, 0)) : 0;
    const anda = difRS > 0 ? difRS - parado : 0;

    /* desconfiar do número antes de desconfiar da equipe */
    const duvidas = [];
    if (so && n0(so.tasks) >= LIMITE_TAREFAS && so.lidas !== 'todas') duvidas.push(`A separação tem ${num(so.tasks)} tarefas: a extensão até a 1.9.47 lê só as ${LIMITE_TAREFAS} mais novas, então pode faltar pacote no Separado.`);
    Object.values((d.health && d.health.anomalias) || {}).filter((x) => /limite|lidos de|lidas de/.test(x)).forEach((x) => duvidas.push(String(x)));
    if (fb.rc) duvidas.push('Recebimento: mostrando a última leitura boa, não a de agora.');
    if (fb.pack) duvidas.push('TOs: mostrando a última leitura boa, não a de agora.');
    const errs = Object.values(d.apiErrors || {}).map((x) => String(x).split(':')[0]).filter((x) => /^(recebimento|separação|TOs)$/.test(x));
    if (errs.length) duvidas.push(`Leitura do SPX falhou agora em: ${errs.join(', ')}.`);
    const desc = d.handovers ? n0(hv.recv) : null;

    const c = { R, S, T, desc, sep2, pulou, exc: d.excRecv ? n0(d.excRecv.total) : null, difRS, difST, difRT, horas, antes, pessoas, parado, anda, duvidas, live };
    c.v = veredito(c);
    c.agora = o.agora || Date.now();
    c.confs = conferencias(d, horas, c.agora);
    return c;
  }

  /* Conferência de hora em hora (extensão 1.9.49, giaFmDay/.../horas/<HH>): a hora só vale como conferida se houve releitura completa do SPX DEPOIS que ela terminou. */
  const hm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Campo_Grande' });
  const fimDaHora = (dia, h) => Date.parse(`${dia}T00:00:00-04:00`) + ((h < 10 ? h + 24 : h) + 1) * 3600000;
  function conferencias(d, horas, agora) {
    const lista = Object.values(d.horas || {}).filter((x) => x && n0(x.at)).sort((a, b) => a.at - b.at);
    horas.forEach((x) => {
      const fim = fimDaHora(d.day, x.h);
      if (!lista.length) { x.conf = null; return; }                       // extensão antiga: não há conferência para mostrar
      if (agora < fim) { x.conf = { st: 'anda', tx: 'em andamento' }; return; }
      const c = lista.find((k) => k.ok && k.at >= fim);
      x.conf = c ? { st: 'ok', tx: `conferida ${hm(c.at)}` } : { st: 'ver', tx: 'não conferida' };
    });
    return lista;
  }
  const dif2 = (a, b) => (a == null || b == null ? null : a - b);
  /* em qual etapa não bate, com os dois números do próprio SPX */
  function etapas(x) {
    const out = [], f = (v, a, b) => { if (v) out.push(v > 0 ? `${num(v)} a menos ${a}` : `${num(-v)} a mais ${b || a}`); };
    if (x.s != null && x.r != null && n0(x.s2) > Math.max(x.r, x.s)) { f(dif2(x.desc || x.r, x.t), 'em TO que no recebido', 'em TO que no recebido'); return out; }   // separação repetida: compara direto com a TO
    const s = x.s == null ? null : Math.max(x.s, n0(x.s2));   // 2ª maior que a 1ª: vale a maior, o pacote foi separado
    f(dif2(x.r, s), 'na separação'); f(dif2(s, x.t), 'em TO');
    return out;
  }
  function corrigiu(x) {
    const a = x.antes || {}, out = [];
    [['Recebido', a.r, x.r], ['Separado', a.s, x.s], ['Em TO', a.t, x.t]].forEach(([n, v, w]) => { if (v != null && w != null && v !== w) out.push(`${n} ${num(v)} → ${num(w)}`); });
    return out;
  }

  function veredito(c) {
    const { R, S, T, live } = c;
    const falta = [R == null && 'Recebimento', S == null && 'Separação', T == null && 'Carregamento'].filter(Boolean);
    if (falta.length) return { st: 'sem', tx: `Sem leitura de ${falta.join(' e ')}: não dá para fechar a conta.` };
    if (!R && !S && !T) return { st: 'sem', tx: 'Sem produção ainda.' };
    if (R === S && S === T) return { st: 'ok', tx: `Bateu: ${num(R)} nas três etapas.` };
    if (c.pulou && c.sep2 > R) {      // 2ª separação maior que o recebido: o SPX conta o mesmo pacote mais de uma vez. A separação não serve para a conta.
      const base = c.desc > 0 ? c.desc : R, f = base - T;
      return { st: live && f >= 0 ? 'anda' : 'ver', tx: `A separação do SPX não serve para fechar a conta: a 1ª tem ${num(S)} e a 2ª ${num(c.sep2)}, mais que o recebido (${num(R)}), sinal de pacote contado mais de uma vez. ${c.desc > 0 ? 'Descarga dos motoristas' : 'Recebido'} ${num(base)} × em TO ${num(T)}: ${f > 0 ? `faltam ${num(f)}` : f < 0 ? `${num(-f)} a mais em TO` : 'bate'}.` };
    }
    if (c.pulou) {
      const f = R - c.sep2, g = c.sep2 - T;
      return { st: live && f >= 0 ? 'anda' : 'ver', tx: `A 1ª separação está contada a menos: ${num(S)}, e a 2ª já tem ${num(c.sep2)}. ${f > 0 ? `Falta separar no máximo ${num(f)}` : f < 0 ? `A 2ª separação passa o recebido em ${num(-f)}` : 'A 2ª separação bate com o recebido'}${g > 0 ? ` · faltam ${num(g)} em TO` : g < 0 ? ` · TO passa a 2ª separação em ${num(-g)}` : ' · em TO bate'}.` };
    }
    const quem = c.pessoas.filter((p) => p.parado > 0).slice(0, 3).map((p) => `${nome(p.n)} ${num(p.parado)}`).join(', ');
    if (live) {
      const p = [];
      if (c.difRS > 0) p.push(`Falta separar ${num(c.difRS)}` + (c.parado ? `: ${c.anda ? num(c.anda) + ' recém-recebidos e ' : ''}${num(c.parado)} para verificar (${quem})` : ', recém-recebidos'));
      if (c.difRS < 0) p.push(`Separado passa o recebido em ${num(-c.difRS)}`);
      if (c.difST > 0) p.push(`falta colocar em TO ${num(c.difST)}`);
      if (c.difST < 0) p.push(`TO passa o separado em ${num(-c.difST)}`);
      const tx = p.join(' · ');
      return { st: c.parado || c.difRS < 0 || c.difST < 0 ? 'ver' : 'anda', tx: tx.charAt(0).toUpperCase() + tx.slice(1) + '.' };
    }
    const sobra = (q, a, b) => (q > 0 ? `${plural(q, 'pacote')} a menos ${a}` : `${plural(-q, 'pacote')} a mais ${b}`);
    if (S === T) return { st: 'ver', tx: `Separado e carregado batem (${num(S)}). A diferença está entre receber e separar: ${sobra(c.difRS, 'na separação', 'na separação')}${quem ? ' (' + quem + ')' : ''}.` };
    if (R === S) return { st: 'ver', tx: `Recebido e separado batem (${num(R)}). A diferença está entre separar e montar TO: ${sobra(c.difST, 'em TO', 'em TO')}.` };
    if (R === T) return { st: 'ver', tx: `Recebido e carregado batem (${num(R)}). Só a separação está diferente: provável bipagem ou leitura da separação, não pacote perdido.` };
    return { st: 'ver', tx: `Nenhum dos três bate. Receber para separar: ${sobra(c.difRS, 'na separação', 'na separação')}. Separar para TO: ${sobra(c.difST, 'em TO', 'em TO')}.` };
  }

  const difTx = (v) => (v == null ? '—' : v === 0 ? '✔' : (v > 0 ? '−' : '+') + num(Math.abs(v)));
  const COR = { ok: '#34d399', anda: '#38bdf8', ver: '#fbbf24', sem: '#94a3b8' };

  function seloSpx(c) {
    if (!c.confs.length) return '';
    const u = c.confs.filter((x) => x.ok).pop(), velha = c.live && (!u || c.agora - u.at > 75 * 60000);
    return ` <small${velha ? '' : ' class="ok"'}>${velha ? '⚠ ' : '✔ '}${u ? 'SPX conferido às ' + hm(u.at) : 'SPX ainda não conferido'}</small>`;
  }
  /* Na TV do galpão não aparece nome ao lado de diferença: a conta aponta a etapa, não prova quem errou. Os nomes ficam na aba. */
  const semNomes = (c) => c.pessoas.filter((p) => p.parado > 0).slice(0, 3).reduce((t, p, i, l) => (i ? t : t.replace(` (${l.map((q) => `${nome(q.n)} ${num(q.parado)}`).join(', ')})`, '')), c.v.tx);
  /* faixa do Modo TV */
  function tira(c) {
    if (!c) return '';
    const et = (t, v) => `<span class="ct-e"><small>${t}</small><b>${val(v)}</b></span>`, sg = (v) => `<i class="${v === 0 ? 'ok' : ''}">${difTx(v)}</i>`;
    return `<div class="ct-l">${et('Recebido', c.R)}${sg(c.difRS)}${et('Separado', c.S)}${sg(c.difST)}${et('Em TO', c.T)}</div><div class="ct-v" style="color:${COR[c.v.st]}">${esc(semNomes(c))}${seloSpx(c)}${c.duvidas.length ? ` <small>⚠ ${esc(c.duvidas[0])}</small>` : ''}</div>`;
  }

  /* aba completa */
  function painel(c) {
    if (!c) return '';
    const cel = (v, forte) => `<td${v ? ` style="color:${forte && v !== 0 ? '#fbbf24' : 'inherit'}"` : ''}>${forte ? difTx(v) : val(v)}</td>`;
    const card = (t, v, s) => `<div class="fm-glass fm-gk"><small>${t}</small><b>${v}</b><span>${s || ''}</span></div>`;
    const tab = (th, linhas) => `<div style="overflow:auto"><table class="data-table"><thead><tr>${th.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${linhas || `<tr><td colspan="${th.length}">Sem dados ainda.</td></tr>`}</tbody></table></div>`;
    const sub = (a, b) => (a == null || b == null ? null : a - b);
    return `<div class="fm-glass" style="border-left:4px solid ${COR[c.v.st]};margin-bottom:12px"><div style="font-size:16px;font-weight:700;color:${COR[c.v.st]}">${esc(c.v.tx)}</div>
        ${c.duvidas.map((x) => `<div style="margin-top:6px;color:#fcd34d">⚠ ${esc(x)}</div>`).join('')}</div>
      <div class="fm-gridk">
        ${card('Recebido', val(c.R), c.desc == null ? '' : `descarga dos motoristas: ${num(c.desc)}${c.R != null && c.desc !== c.R ? ` (diferença ${num(Math.abs(c.R - c.desc))})` : ' (bate)'}`)}
        ${card('Separado', val(c.S), c.sep2 == null ? '1ª separação' : `1ª separação · na 2ª (montagem de TO): ${num(c.sep2)}`)}
        ${card('Em TO', val(c.T), 'dentro de TO; não prova que subiu na carreta')}
        ${card('Em TO antes do 1º recebimento', val(c.R == null || c.T == null ? null : c.antes), 'não entrou no recebido de hoje')}
        ${card('Exceções recebidas', val(c.exc), 'pacotes com problema no recebimento')}</div>
      <div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Hora a hora (acumulado do turno)</div>
        ${tab(['Até', 'Recebido', 'Separado', 'Em TO', 'Receb. → Separ.', 'Separ. → TO', 'SPX'], c.horas.map((x, i) => `<tr><td>${c.live && i === c.horas.length - 1 ? 'agora' : x.h + 'h59'}</td>${cel(x.ar)}${cel(x.as)}${cel(x.at)}${cel(sub(x.ar, x.as), true)}${cel(sub(x.as, x.at), true)}<td style="color:${x.conf ? COR[x.conf.st] : 'inherit'}">${x.conf ? esc(x.conf.tx) : '—'}</td></tr>`).join(''))}
        <small style="color:var(--text-muted)">"−" = faltam na etapa seguinte · "+" = a etapa seguinte tem mais · ✔ = bateu. A hora é a de conclusão da tarefa no SPX.${c.confs.length ? '' : ' A coluna SPX precisa da extensão 1.9.49.'}</small></div>
      ${c.confs.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Conferências com o SPX, de hora em hora</div>
        ${tab(['Hora', 'Recebido', 'Descarga', 'Separado', '2ª separação', 'Em TO', 'Em carga que saiu', 'Onde não bate', 'Número atualizado'], c.confs.slice().reverse().map((x) => `<tr><td>${hm(x.at)}${x.fecho ? '<br><small>fecho do dia</small>' : ''}</td>${[x.r, x.desc, x.s, x.s2, x.t, x.saiu].map((v) => cel(v)).join('')}<td style="color:${x.ok ? (etapas(x).length ? COR.ver : COR.ok) : COR.ver}">${x.ok ? esc(etapas(x).join(' · ') || '✔ bateu') : '⚠ leitura incompleta: ' + esc(x.falta || '')}</td><td>${esc(corrigiu(x).join(' · ') || '—')}</td></tr>`).join(''))}
        <small style="color:var(--text-muted)">Uma vez por hora a extensão relê o turno inteiro no SPX e o número dele passa a valer. "Número atualizado" mostra o que o G.ia tinha antes. Durante o turno é normal a etapa seguinte ter menos.</small></div>` : ''}
      <div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Por auxiliar: recebeu × separou</div>
        ${tab(['OPS', 'Nome', 'Recebeu', 'Separou', 'Diferença', 'Para verificar'], c.pessoas.map((p) => `<tr><td>${esc(p.o || '—')}</td><td>${esc(p.n || '—')}</td>${cel(p.r)}${cel(p.s)}${cel(p.dif, true)}<td>${p.parado ? `<b style="color:#fbbf24">${num(p.parado)}</b>` : '—'}</td></tr>`).join(''))}
        <small style="color:var(--text-muted)">"+" = separou mais do que recebeu, ou seja, separou pacote recebido por outra pessoa. "Para verificar" tira o que a pessoa recebeu na última hora, que ainda pode estar em andamento.${c.pulou ? ' <b style="color:#fcd34d">Hoje a 2ª separação passa a 1ª, então a diferença por pessoa não indica pacote perdido.</b>' : ''}</small></div>`;
  }
  /* ===== Proteção contra extensão antiga (23/12): a 1.9.18, sem aba do SPX, regravava o dia com zero a cada 2-3 min =====
     Só olha a gravação que veio de versão anterior à 1.9.47 com as 7 consultas falhando juntas (a 1.9.47 em diante não grava nesse caso).
     Não apaga nem corrige o banco: só a tela deixa de acreditar nela. A hora mostrada volta a ser a da última leitura de verdade. */
  const SETE = ['viagens', 'docas', 'fila', 'docas-operação', 'descarga', 'separação', 'coleta'];
  const antiga = (v) => { const n = String(v || '').split('.').map(Number); return !v || n.some(Number.isNaN) || ((n[0] - 1) || (n[1] - 9) || ((n[2] || 0) - 47)) < 0; };
  const ultimaBoa = {};
  function guarda(d) {
    if (!d || !d.day || d.closed) return d;
    const k = `${(d.station || {}).id}_${d.day}`, h = d.health || {}, em = Date.parse(d.updatedAt || '') || 0;
    const nomes = Object.values(d.apiErrors || {}).map((x) => String(x).split(':')[0]);
    if (!antiga(h.ver) || !SETE.every((x) => nomes.includes(x))) { ultimaBoa[k] = Math.max(ultimaBoa[k] || 0, em); return d; }
    d._ig = { ver: String(h.ver || ''), pc: String(d.sourceDeviceId || '').slice(-6) };
    d.apiErrors = [];
    // Recebimento quase ao vivo grava só o bloco e a hora: aí a hora é boa, mesmo com o resto marcado pela antiga.
    if (n0((d.receiving || {}).total) > 0 && em - n0(h.at) > 3000) { ultimaBoa[k] = Math.max(ultimaBoa[k] || 0, em); return d; }
    const provas = [ultimaBoa[k], (d.pickup || {}).at, (d.pickupDrivers || {}).at, ...Object.values(d.horas || {}).map((x) => x && x.ok && x.at)].map(n0).filter((t) => t > 0 && t <= Date.now() + 300000);
    d.updatedAt = provas.length ? new Date(Math.max(...provas)).toISOString() : null;
    return d;
  }
  const avisoIgnorada = (d) => (d && d._ig ? `Extensão antiga${d._ig.ver ? ' ' + d._ig.ver : ''} no PC final ${d._ig.pc || '?'} está gravando sem ler o SPX. O G.ia está ignorando; atualize ou desative nesse PC` : '');
  global.GIA_FM_CONTA = { calc, tira, painel, guarda, avisoIgnorada, antiga };
})(typeof window !== 'undefined' ? window : globalThis);
