/* G.ia — Estudos & Assistente (base de conhecimento do SOP).
 * Responde perguntas com trechos reais dos documentos (sem inventar), mostra as fotos do passo a passo,
 * tem trilha de estudo, quiz do glossário e aprende com o "Isso respondeu?" e com as perguntas sem resposta.
 * A base fica no Firebase (giaKb / giaKbImg), NUNCA no repositório público. Importação: só ADMIN/GESTOR. */
(function (global) {
  'use strict';
  const doc = global.document;
  const $ = (id) => doc.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = () => global.GIA_FM || {};
  const user = () => { try { return (typeof currentUser !== 'undefined' && currentUser) || global.currentUser || null; } catch (_) { return null; } };
  const dbRef = () => { try { return (typeof db !== 'undefined' && db) || global.db || null; } catch (_) { return null; } };
  const isManager = () => { const u = user(); return !!u && ['ADMIN', 'GESTOR', 'LIDER'].includes(String(u.role || '').toUpperCase()); };
  /* quem acompanha os auxiliares: gestão e Parcel (Parcel não ganha os outros poderes de gestor) */
  const veAlunos = () => isManager() || ((user() || {}).acesso || {}).funcao === 'PARCEL';
  const S = { extra: null, kb: null, idx: null, img: {}, boost: {}, tab: 'ask', answer: null, loading: false, err: '', quiz: null, open: null, progress: null, ops: '' };


  /* ---------- operação: FM e LM têm SOPs diferentes e nunca se misturam ---------- */
  const docOps = (id) => ((S.kb && S.kb.docs[id]) || {}).ops || 'FM';
  const allowedOps = () => { try { const u = user(); if (!u || u.role === 'ADMIN') return ['LM', 'FM']; const v = String(u.opsAccess || '').split(',').map((x) => x.trim().toUpperCase()).filter((x) => x === 'LM' || x === 'FM'); return v.length ? v : ['LM', 'FM']; } catch (_) { return ['LM', 'FM']; } };
  const opsAvail = () => [...new Set(Object.keys((S.kb && S.kb.docs) || {}).map(docOps))].filter((o) => allowedOps().includes(o)).sort();
  function hubKind() { try { const n = String((user() && user().hubName) || (dbRef() && dbRef().config && dbRef().config.hubName) || ''); return /^FM/i.test(n) ? 'FM' : (/^LM/i.test(n) ? 'LM' : ''); } catch (_) { return ''; } }
  function curOps() { const av = opsAvail(); if (isCourse()) { const k = String((C.prof && C.prof.course) || ''); if ((k === 'FM' || k === 'LM') && allowedOps().includes(k)) return k; return ''; } if (S.ops && av.includes(S.ops)) return S.ops; const k = hubKind(); S.ops = av.includes(k) ? k : (av[0] || ''); return S.ops; }
  const inOps = (c) => docOps(c.doc) === curOps();

  /* ---------- busca (BM25 simples, em português) ---------- */
  const STOP = new Set('a o as os um uma uns umas de da do das dos em na no nas nos por para com sem sob sobre entre e ou que qual quais como quando onde quem porque porquê se ao aos à às pelo pela pelos pelas isso isto esse essa este esta aquele aquela ser são foi está estão tem têm ter fazer faz feito deve devem pode podem mais menos muito muita já não sim ele ela eles elas seu sua seus suas meu minha nosso nossa fazer preciso quero saber'.split(' '));
  const SYN = { descarga: 'descarregamento', descarregar: 'descarregamento', carregar: 'carregamento', carga: 'carregamento', receber: 'recebimento', recebe: 'recebimento', separar: 'separacao', separa: 'separacao', embalar: 'packed', packing: 'packed', lacrar: 'lacre', expedir: 'expedicao', expedido: 'expedicao', expede: 'expedicao', atribuir: 'atribuicao', atribuo: 'atribuicao', atribuido: 'atribuicao', inventariar: 'inventario', bipar: 'bipagem', bipe: 'bipagem', divergencia: 'divergencias', faltante: 'divergencias', sobra: 'divergencias', patio: 'patio', doca: 'doca', esteira: 'esteira', gaiola: 'cage', unitizador: 'unitizadores' };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function stem(w) { w = SYN[w] || w; return w.replace(/(coes|oes|aes)$/, 'ao').replace(/(mente)$/, '').replace(/(s)$/, '').slice(0, 9); }
  const toks = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map(stem);
  function buildIndex(kb) {
    const docsN = kb.chunks.length; const df = {}; const rows = kb.chunks.map((c) => {
      const tf = {}; const t = toks(c.path).map((w) => [w, 3]).concat(toks(c.text).map((w) => [w, 1]));
      let len = 0; t.forEach(([w, wt]) => { tf[w] = (tf[w] || 0) + wt; len += wt; });
      Object.keys(tf).forEach((w) => { df[w] = (df[w] || 0) + 1; });
      return { c, tf, len };
    });
    const avg = rows.reduce((s, r) => s + r.len, 0) / Math.max(1, docsN);
    return { rows, df, N: docsN, avg };
  }
  /* Índice por operação: o peso das palavras é calculado só dentro do SOP escolhido (FM e LM não se influenciam). */
  const idxCache = { kb: null, map: {} };
  function idxFor() {
    if (!S.kb) return null; if (idxCache.kb !== S.kb) { idxCache.kb = S.kb; idxCache.map = {}; }
    const o = curOps(); if (!idxCache.map[o]) idxCache.map[o] = buildIndex({ ...S.kb, chunks: S.kb.chunks.filter((c) => docOps(c.doc) === o) });
    return idxCache.map[o];
  }
  function search(q, k) {
    const ix = idxFor(); if (!ix) return [];
    const qt = [...new Set(toks(q))]; if (!qt.length) return [];
    const out = ix.rows.map((r) => {
      if (!inOps(r.c)) return null;                                                  // só o SOP da operação escolhida
      let sc = 0, hit = 0;
      qt.forEach((w) => { const f = r.tf[w]; if (!f) return; hit++; const idf = Math.log(1 + (ix.N - (ix.df[w] || 0) + 0.5) / ((ix.df[w] || 0) + 0.5)); sc += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * r.len / ix.avg)); });
      if (!sc) return null;
      sc *= (0.6 + 0.4 * hit / qt.length);                                         // premia cobrir mais termos da pergunta
      const d = S.kb.docs[r.c.doc] || {}; if (d.obsolete) sc *= 0.55;                // documento obsoleto pesa menos
      const b = S.boost[r.c.id]; if (b) sc *= 1 + 0.15 * Math.max(-2, Math.min(3, (b.up || 0) - (b.down || 0)));
      return { c: r.c, sc, hit, obsolete: !!d.obsolete };
    }).filter(Boolean).sort((a, b) => b.sc - a.sc);
    return out.slice(0, k || 4);
  }
  function excerpt(text, q) {
    const qt = new Set(toks(q)); const lines = String(text).split(/\n+/).filter(Boolean);
    const scored = lines.map((l, i) => ({ l, i, s: toks(l).filter((w) => qt.has(w)).length }));
    const best = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).sort((a, b) => a.i - b.i);
    return (best.length ? best : scored.slice(0, 3)).map((x) => x.l);
  }

  /* ---------- barra das mesas: entende a pergunta do jeito que o auxiliar escreve ----------
   * Sem IA externa e sem custo: tudo roda no próprio PC, em cima do texto do SOP.
   * 1) tira gíria e abreviação; 2) junta as formas da mesma palavra (expedir, expedição, expedido); 3) corrige erro de digitação
   * comparando com as palavras que existem no SOP; 4) usa sinônimos do hub. Só responde quando o trecho cobre a maior parte do
   * que foi perguntado; palavra que o SOP não conhece pesa contra. Na dúvida, a pergunta vai para o líder. */
  const FRASES = [[/\bn(ao|aum)?\s+(ta\s+|esta\s+|quer\s+|consigo\s+)?(le|ler|lendo|bipa|bipar|bipando|passa|passando|escaneia)\b/g, ' ilegivel '], [/\bn(ao)?\s+(coube|cabe|coub|cabeu|ta cabendo|cabendo)\b/g, ' volumoso '], [/\ba mais\b/g, ' sobra '], [/\bde volta\b/g, ' devolucao '], [/\bn(ao)?\s+(acho|achei|encontro|encontrei|ta aqui|apareceu|veio|chegou)\b/g, ' faltante '], [/\boutr[ao]s?\s+(rota|gaiola|cage|cidade)\b/g, ' incorreto rota ']];
  const VAZIAS = new Set(`vc vcs voce voces q oq oque pq pra pro pras pros ta to tou tava estou estava n nao nem tb tbm tambem ai la aqui ali agora hoje ontem la entao tipo assim mano cara amigo chefe lider parcel favor pfv pfvr por gentileza ajuda ajudar me mim mi eu nos gente alguem ninguem duvida duvidas pergunta sobre processo sabe sabem saber sei fala falar diz dizer explica explicar ensina ensinar funciona funcionar certo certa correto jeito maneira forma modo vou vai vamos ir devo deveria posso podemos consigo conseguir tenho tinha tenha ter tem quando qdo onde aonde cade ond como cm km ser era sao fazer faz faco fasso fiz fica ficar ficou deu dar acontece aconteceu caso coisa negocio esse essa isso desse dessa nesse nessa meu minha todo toda todos todas so ja ainda depois antes bom boa dia tarde noite oi ola obrigado qual quais quem mesmo muito pouco um uma dois duas ate ne eh e usar uso vem veio quero queria precisa precisar preciso melhor primeiro lugar`.split(/\s+/).concat([...STOP].map(norm)));
  const GRUPOS = ['expedir expedicao despachar despacho embarcar', 'atribuir atribuicao designar vincular', 'bipar bipe bipagem escanear scanear scan leitura leitor scanner coletor', 'conferir conferencia checar verificar auditoria auditar', 'avaria avariado quebrado quebrou amassado rasgado molhado danificado dano estragado aberto violado furado vazando', 'faltante falta faltando sumiu sumido perdido desaparecido missing divergencia', 'sobra sobrando excedente divergencia', 'ilegivel apagada borrada rasurada', 'etiqueta label adesivo', 'reimprimir reimpressao imprimir impressao', 'devolucao devolver retorno retornar devolvido voltou insucesso', 'motorista entregador driver', 'gaiola cage carrinho', 'volumoso grande pesado bulky', 'finalizar fechar encerrar terminar concluir finalizado', 'separar separacao triagem triar sorting classificar', 'receber recebimento', 'descarregar descarga descarregamento', 'carregar carregamento carga', 'caminhao carreta veiculo truck', 'lacre lacrar', 'incorreto errado errada trocado erro', 'inventario contagem contar', 'pacote pct pcte pacotinho encomenda volume mercadoria caixa', 'mesa bancada estacao', 'rota at itinerario', 'epi luva bota colete seguranca', 'salvamento salvar recuperar'];
  const rad = (w) => { const m = /^(.{3,}?)(?:amentos?|imentos?|icoes|acoes|icao|acao|encias?|ancias?|adores|adoras?|ador|ando|endo|indo|aram|eram|iram|ados?|adas?|idos?|idas?|ar|er|ir|ou|ei|iu|eu|am|em|as|es|os|a|e|o|s)$/.exec(w); return m ? m[1] : w; };
  /* como a palavra soa: resolve "espedir", "conferensia", "xegou", "gaiolla" */
  const som = (w) => w.replace(/ch/g, 'x').replace(/ph/g, 'f').replace(/qu(?=[ei])/g, 'k').replace(/[cq](?![ei])/g, 'k').replace(/c|z|ss/g, 's').replace(/^h|(?<![ln])h/g, '').replace(/x(?=[pctk])/g, 's').replace(/sx|xs/g, 's').replace(/y/g, 'i').replace(/w/g, 'v').replace(/n(?=[pb])/g, 'm').replace(/(.)\1+/g, '$1');
  const CONCEITO = {}; GRUPOS.forEach((g) => { const r = [...new Set(g.split(' ').map(rad))]; r.forEach((x) => { CONCEITO[x] = [...new Set([...(CONCEITO[x] || [x]), ...r])]; }); });
  function distancia(a, b, max) {      // letras trocadas, faltando, sobrando ou invertidas
    if (Math.abs(a.length - b.length) > max) return max + 1; let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const l = [i]; for (let j = 1; j <= b.length; j++) { const c = a[i - 1] === b[j - 1] ? 0 : 1; l[j] = Math.min(p[j] + 1, l[j - 1] + 1, p[j - 1] + c); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) l[j] = Math.min(l[j], p2[j - 2] + 1); } p2 = p; p = l; }
    return p[b.length];
  }
  const separa = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const ent = { kb: null, op: '', extra: null, linhas: [], df: {}, palavras: new Map() };
  /* respostas que a gestão adicionou (giaKb/respostas): entram na busca junto com o SOP, e a tela diz de quem são */
  const daGestao = (op) => Object.entries(S.extra || {}).filter(([, x]) => x && x.texto && !x.tirada && !x.contra && x.tipo !== 'dado' && x.ops === op).map(([id, x]) => ({ id, doc: '', path: x.q, text: x.texto, img: [], de: { nome: (x.por || {}).nome || '', ops: (x.por || {}).ops || '', at: x.at, modulo: x.modulo || '', editada: x.editada || null, aprovada: x.aprovada || null, id } }));
  function preparar(op) {
    if (ent.kb === S.kb && ent.op === op && ent.extra === S.extra) return; ent.kb = S.kb; ent.op = op; ent.extra = S.extra; ent.df = {}; ent.palavras = new Map();
    ent.linhas = ((S.kb && S.kb.chunks) || []).filter((c) => docOps(c.doc) === op).concat(daGestao(op)).map((c) => {
      const w = {}; const poe = (t, peso) => separa(t).forEach((x) => { if (VAZIAS.has(x)) return; const r = rad(x); w[r] = Math.max(w[r] || 0, 0) + peso; ent.palavras.set(x, r); });
      poe(c.path, 4); poe(c.text, 1); Object.keys(w).forEach((r) => { ent.df[r] = (ent.df[r] || 0) + 1; }); return { c, w, n: Object.values(w).reduce((a, x) => a + x, 0) };
    });
    GRUPOS.join(' ').split(' ').forEach((x) => { if (!ent.palavras.has(x)) ent.palavras.set(x, rad(x)); });
  }
  function interpretar(q) {      // devolve as ideias da pergunta: cada uma com as formas aceitas
    let t = ' ' + norm(q).replace(/[^a-z0-9]+/g, ' ') + ' '; FRASES.forEach(([de, para]) => { t = t.replace(de, para); });
    const ideias = new Map();
    separa(t).forEach((w) => {
      if (VAZIAS.has(w)) return; let r = rad(w);
      if (!ent.df[r] && !CONCEITO[r]) {
        let melhor = null, nota = 9; const s = som(w), max = w.length < 5 ? 1 : w.length < 8 ? 2 : 3;
        ent.palavras.forEach((rr, p) => { if (p.length < 4 || w.length < 4) return; const sp = som(p), d = (rad(sp) === rad(s) ? 0 : distancia(s, sp, max)) + (s[0] === sp[0] ? 0 : 0.6); if (d < nota) { nota = d; melhor = rr; } });
        if (melhor && nota <= (w.length < 6 ? 1 : w.length < 9 ? 1.6 : 2.6)) r = melhor;
      }
      const formas = CONCEITO[r] || [r], ch = formas.slice().sort().join(' '); if (!ideias.has(ch)) ideias.set(ch, { r, formas });
    });
    return [...ideias.values()];
  }
  function responder(q, op, modulo) {      // op: 'LM' ou 'FM'; sem ela, a operação escolhida em Estudos
    preparar(op || curOps()); const ids = interpretar(q), N = ent.linhas.length; if (!ids.length || !N) return { certo: false, trechos: [] };
    const media = ent.linhas.reduce((a, l) => a + l.n, 0) / N;
    ids.forEach((i) => { const df = Math.max(0, ...i.formas.map((f) => ent.df[f] || 0)); i.peso = Math.log(1 + (N - df + 0.5) / (df + 0.5)) + 0.15; });
    const total = ids.reduce((a, i) => a + i.peso, 0);
    const res = ent.linhas.map((l) => {
      let sc = 0, cobre = 0;
      ids.forEach((i) => { let v = 0; i.formas.forEach((f) => { const tf = l.w[f]; if (tf) v = Math.max(v, (f === i.r ? 1 : 0.85) * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * l.n / media))); }); if (v) { sc += i.peso * v; cobre += i.peso; } });
      const velho = Boolean((((S.kb || {}).docs || {})[l.c.doc] || {}).obsolete); return { c: l.c, cobre: cobre / total, sc: sc * (0.4 + 0.6 * cobre / total) * (velho ? 0.55 : 1), velho };
    }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
    /* ordem da busca (decisão do Giovani, 26/12/2026): 1) SOP; 2) textos da equipe, primeiro os do módulo aberto. Nada sai do G.ia.
     * Se o SOP e a equipe falam do assunto, vai o SOP na frente e o texto da equipe junto. */
    const trecho = (r) => { const p = passos(r.c.text, ids); return { path: r.c.path, linhas: r.c.de ? p.todas : p.linhas, todas: p.todas, img: r.c.img || [], obsoleto: r.velho, de: r.c.de || null }; };
    const bons = res.filter((x) => x.cobre >= 0.62), sop = bons.find((x) => !x.c.de), daEquipe = bons.filter((x) => x.c.de);
    const equipe = daEquipe.find((x) => x.c.de.modulo === modulo && x.sc >= 0.6 * daEquipe[0].sc) || daEquipe[0], topo = sop || equipe;
    return { certo: !!topo, trechos: (topo ? [topo] : res.slice(0, 1)).map(trecho), sop: sop ? trecho(sop) : null, equipe: equipe ? trecho(equipe) : null };
  }
  /* ---------- regras: o que não pode ser ensinado ----------
   * Sem IA: cada regra tem as frases erradas; o texto é barrado quando uma linha tem as palavras de uma delas, em qualquer forma
   * (receber, recebimento, receba). "Não receber em massa" passa. O que não estiver cadastrado o G.ia não percebe. */
  const REGRAS = { massa: { ops: 'LM', errado: 'receber em massa\nreceber em lote\nreceber tudo de uma vez\nreceber todos de uma vez', certo: 'Receba um por um: bipe cada pacote no recebimento.', motivo: 'Recebendo em massa, o pacote que faltar fica por conta do hub.', fonte: 'SOP LM, item 4.6 (recebimento unitário)' } };
  const NEGA = new Set('nao nunca jamais proibido proibida evite evitar sem'.split(' '));
  const raizes = (t) => norm(t).split(/[^a-z0-9]+/).filter(Boolean).map((w) => ({ w, r: som(rad(w)) }));
  const vigentes = (op) => Object.values({ ...REGRAS, ...(S.regras || {}) }).filter((r) => r && !r.tirada && r.ops === op && r.errado);
  function achaRegra(t, op, pergunta) {
    const ws = raizes(t);
    return vigentes(op).find((g) => String(g.errado).split(/\n+/).some((f) => {
      const alvo = raizes(f).filter((x) => x.w.length > 2 && x.w !== 'uma' && x.w !== 'com'); if (!alvo.length) return false;
      const pos = alvo.map((x) => ws.findIndex((y) => y.r === x.r)); if (pos.some((i) => i < 0)) return false;
      const ini = Math.min(...pos); return pergunta || !ws.slice(Math.max(0, ini - 4), ini).some((x) => NEGA.has(x.w));
    })) || null;
  }
  function contraRegra(titulo, texto, op) {      // devolve { regra, linha } da primeira linha errada, ou null
    for (const l of [titulo, ...String(texto || '').split(/\n+/)]) { const g = l && (achaRegra(l, op) || (l !== titulo && !raizes(l).some((x) => NEGA.has(x.w)) && !raizes(titulo).some((x) => NEGA.has(x.w)) && achaRegra(`${titulo} ${l}`, op))); if (g) return { regra: g, linha: l.trim() }; }
    return null;
  }

  /* até 5 passos seguidos, começando na linha que mais fala do assunto. O texto é o do SOP, sem mudar nada */
  function passos(texto, ids) {
    const ls = String(texto).replace(/[;.]?\s+(?=\d{1,2}\)\s*[A-ZÀ-Ú\[])/g, '\n').split(/\n+/).map((l) => l.replace(/^\s*(?:\d+[.)ºª-]|[-•*–])\s*/, '').trim()).filter(Boolean); if (ls.length <= 6) return { linhas: ls, todas: ls };
    const nota = ls.map((l) => { const w = new Set(separa(l).map(rad)); return ids.filter((i) => i.formas.some((f) => w.has(f))).length; });
    let ini = 0, melhor = -1; for (let i = 0; i + 5 <= ls.length; i++) { const n = nota[i] * 1.5 + nota.slice(i, i + 5).reduce((a, x) => a + x, 0); if (n > melhor) { melhor = n; ini = i; } }
    return { linhas: ls.slice(ini, ini + 5), todas: ls };
  }

  /* ---------- carga da base ---------- */
  async function load(force) {
    if (S.kb && !force) return S.kb; if (S.loading) return null;
    S.loading = true; S.err = '';
    try {
      const f = F(); const kb = await f.fbGet('giaKb/text');
      if (kb && kb.chunks) { S.kb = { ...kb, chunks: Array.isArray(kb.chunks) ? kb.chunks : Object.values(kb.chunks), glossary: Array.isArray(kb.glossary) ? kb.glossary : Object.values(kb.glossary || {}) }; S.idx = buildIndex(S.kb); }
      const bo = await f.fbGet('giaKbBoost'); S.boost = bo || {};
    } catch (e) { S.err = String(e.message || e); }
    S.loading = false; return S.kb;
  }
  async function getImg(key) {
    if (S.img[key]) return S.img[key];
    try { const v = await F().fbGet(`giaKbImg/${key}`); if (v) { S.img[key] = `data:image/jpeg;base64,${v}`; return S.img[key]; } } catch (_) {}
    return '';
  }
  function hydrateImages(root) {
    root.querySelectorAll('img[data-k]').forEach(async (im) => { const src = await getImg(im.dataset.k); if (src) { im.src = src; im.style.display = ''; } else im.closest('.kb-img') && (im.closest('.kb-img').style.display = 'none'); });
  }

  /* ---------- visual ---------- */
  function css() {
    if ($('kb-css')) return; const s = doc.createElement('style'); s.id = 'kb-css';
    s.textContent = `
    .ls-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--text-muted)}
    .ls-card{border:1px solid var(--border,#26405f);border-left:4px solid #ffb800;border-radius:12px;padding:16px;margin:10px 0;background:rgba(255,255,255,.03)}
    .ls-card h3{margin:0 0 8px;font-size:19px}.ls-card p{margin:8px 0;line-height:1.55;font-size:16px}
    .ls-tip{margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(255,184,0,.12);font-size:14px}
    .ls-imgs{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.ls-imgs img{max-width:100%;max-height:260px;border-radius:10px;cursor:zoom-in}
    .ls-opt,.ls-it{display:block;width:100%;text-align:left;margin:8px 0;padding:14px;border-radius:12px;border:1px solid var(--border,#26405f);background:transparent;color:inherit;font-size:16px;cursor:pointer}
    .ls-opt.good,.ls-it.good{border-color:#10b981;background:rgba(16,185,129,.16)}.ls-opt.bad,.ls-it.bad{border-color:#ef4444;background:rgba(239,68,68,.14)}
    .ls-case{font-size:12px;font-weight:700;color:#ffb800;text-transform:uppercase;letter-spacing:.5px}
    .ls-fb{margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(16,185,129,.12);font-size:15px}.ls-fb.no{background:rgba(239,68,68,.12)}
    .ls-nav .btn:disabled{opacity:.4;cursor:not-allowed}.ls-nav{display:flex;gap:10px;margin-top:12px}.ls-nav .btn{flex:1;padding:14px;font-size:16px}
    .ls-mod{border:1px solid var(--border,#26405f);border-radius:14px;padding:14px;margin:10px 0}.ls-mod.lock{opacity:.55}
    .ls-mod h4{margin:0 0 4px}.ls-mod .btn{margin:8px 8px 0 0}
    .ls-ord{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.ls-ord span{background:rgba(16,185,129,.18);border-radius:999px;padding:6px 12px;font-size:14px}
    .kb-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}.kb-tabs button{padding:8px 14px;border-radius:999px;border:1px solid var(--border,#26405f);background:transparent;color:var(--text,#e8f0fa);cursor:pointer;font-weight:600}
    .kb-tabs button.on{background:linear-gradient(135deg,#0ea5e9,#2563eb);border-color:transparent;color:#fff}
    .kb-ask{display:flex;gap:8px;flex-wrap:wrap}.kb-ask input{flex:1;min-width:240px}
    .kb-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.kb-chips button{font-size:12px;padding:5px 10px;border-radius:999px;border:1px dashed var(--border,#26405f);background:transparent;color:var(--text-muted,#8ea5c2);cursor:pointer}
    .kb-card{border:1px solid var(--border,#1b3358);border-left:3px solid #38bdf8;border-radius:12px;padding:12px 14px;margin:10px 0;background:rgba(255,255,255,.03)}
    .kb-card.old{border-left-color:#eab308}.kb-path{font-size:12px;color:var(--text-muted,#8ea5c2);margin-bottom:6px}
    .kb-badge{display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;margin-left:6px;background:rgba(234,179,8,.16);color:#eab308}
    .kb-badge.ok{background:rgba(16,185,129,.16);color:#10b981}.kb-text p{margin:4px 0;line-height:1.5}
    .kb-imgs{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.kb-img img{max-height:150px;border-radius:8px;border:1px solid var(--border,#26405f);cursor:zoom-in;background:#0b1727}
    .kb-fb{display:flex;gap:6px;align-items:center;margin-top:8px;font-size:12px;color:var(--text-muted,#8ea5c2)}.kb-fb button{border:1px solid var(--border,#26405f);background:transparent;border-radius:8px;cursor:pointer;color:inherit;padding:2px 8px}
    .kb-prog{height:8px;border-radius:6px;background:rgba(255,255,255,.08);overflow:hidden;margin:6px 0 12px}.kb-prog i{display:block;height:100%;background:linear-gradient(90deg,#38bdf8,#ffb800)}
    .kb-sec{border:1px solid var(--border,#1b3358);border-radius:10px;margin:6px 0}.kb-sec>summary{cursor:pointer;padding:9px 12px;font-weight:600}.kb-sec .in{padding:4px 14px 12px}
    .kb-q button.opt{display:block;width:100%;text-align:left;margin:6px 0;padding:9px 12px;border-radius:9px;border:1px solid var(--border,#26405f);background:transparent;color:inherit;cursor:pointer}
    .kb-q button.opt.good{border-color:#10b981;background:rgba(16,185,129,.14)}.kb-q button.opt.bad{border-color:#ef4444;background:rgba(239,68,68,.14)}
    .kb-zoom{position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:99999;display:flex;align-items:center;justify-content:center;cursor:zoom-out}.kb-zoom img{max-width:94vw;max-height:92vh;border-radius:10px}
    @media (max-width:720px){
      body.gia-course #app-shell{display:block!important}
      body.gia-course .sidebar,body.gia-course aside,body.gia-course #menu-toggle{display:none!important}
      body.gia-course .main-content,body.gia-course main,body.gia-course .content{margin-left:0!important;width:100%!important;max-width:100%!important;padding:10px!important}
      #kb-root{padding:0 2px}
      .kb-tabs{flex-wrap:nowrap;overflow-x:auto;gap:6px;padding-bottom:6px;-webkit-overflow-scrolling:touch}.kb-tabs button{white-space:nowrap;flex:0 0 auto;padding:10px 14px;font-size:14px}
      .kb-card{padding:12px;margin:8px 0}
      .kb-q h4{font-size:17px;line-height:1.4}.kb-q button.opt{padding:14px;font-size:16px;line-height:1.35;margin:8px 0}
      .kb-q .btn,#kb-back,#kb-next{width:100%;padding:14px;font-size:16px;margin-top:10px}
      .kb-sec>summary{padding:12px;font-size:15px}.kb-text p{font-size:15px;line-height:1.6}.kb-img img{max-height:200px;max-width:100%}
      table.kb-mods,table.kb-mods tbody,table.kb-mods tr,table.kb-mods td{display:block;width:100%}table.kb-mods thead{display:none}
      table.kb-mods tr{border:1px solid var(--border,#1b3358);border-radius:12px;padding:10px 12px;margin:8px 0;background:rgba(255,255,255,.03)}
      table.kb-mods td{border:0!important;padding:3px 0!important}table.kb-mods td:first-child{font-weight:700;font-size:15px}
      table.kb-mods td[data-l]::before{content:attr(data-l) ": ";color:var(--text-muted,#8ea5c2);font-size:12px}
      table.kb-mods .btn{width:100%;padding:12px;margin-top:6px}
      .kb-zoom .kb-card{max-width:92vw!important}.kb-zoom input{font-size:16px}
      .fm-row input,.fm-row textarea{width:100%!important;min-width:0!important}
    }`;
    doc.head.appendChild(s);
  }
  const lmMissing = () => S.kb && !opsAvail().includes('LM');
  const header = () => `<div class="panel-box"><div class="panel-title"><span>${isCourse() ? 'Curso G.ia' : 'Estudos & Assistente G.ia'}</span><span style="font-size:12px;color:var(--text-muted)">${isCourse() ? '' : S.kb ? `${S.kb.chunks.length} seções · ${Object.keys(S.kb.docs).length} documentos · base ${esc(S.kb.version || '')}` : 'base não carregada'}</span></div>
    <div class="kb-tabs">${opsAvail().length && !isCourse() ? `<select id="kb-ops" class="form-control" style="width:auto" title="SOP da operação">${opsAvail().map((o) => `<option value="${o}" ${curOps() === o ? 'selected' : ''}>SOP ${o === 'FM' ? 'FM (First Mile)' : (o === 'LM' ? 'LM (Last Mile)' : o)}</option>`).join('')}</select>` : ''}${(isCourse() ? [['quiz', 'Meu curso']] : [['ask', 'Pergunte ao G.ia'], ['study', 'SOP (consulta)'], ['quiz', 'Curso']]).concat(global.GIA_DUVIDAS && global.GIA_DUVIDAS.recebe && global.GIA_DUVIDAS.recebe() ? [['duv', 'Dúvidas das mesas']] : []).concat(isAdmin() && global.GIA_DUVIDAS && global.GIA_DUVIDAS.banco ? [['resp', 'Respostas do G.ia']] : []).concat((veAlunos() ? [['rank', 'Quem fez o curso']] : []).concat(isAdmin() ? [['admin', 'Base de conhecimento']] : [])).map(([k, n]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${lmMissing() ? '<div class="kb-card old" style="margin:0 0 10px">O <b>SOP do LM (Last Mile)</b> ainda não foi importado — por enquanto só há o SOP do FM. As respostas do FM nunca se misturam com as do LM.</div>' : ''}<div id="kb-body"></div></div>`;
  function sourceBadge(d) { const o = d && d.ops ? `<span class="kb-badge ok">${esc(d.ops)}</span>` : ''; return o + (d && d.obsolete ? `<span class="kb-badge">OBSOLETO — consultar SOP V2</span>` : `<span class="kb-badge ok">${esc(d ? d.title.split('—')[0].trim() : '')}</span>`); }
  const paras = (arr) => arr.map((l) => `<p>${esc(l)}</p>`).join('');
  const imgs = (c) => (c.img || []).length ? `<div class="kb-imgs">${[...new Set(c.img)].slice(0, 6).map((k) => `<span class="kb-img"><img data-k="${esc(k)}" alt="foto do procedimento" style="display:none"></span>`).join('')}</div>` : '';

  function renderAsk(body) {
    const ex = ['Como funciona o descarregamento?', 'O que é Packed?', 'Como carregar com doca?', 'O que é CPT?', 'O que fazer em divergência no recebimento?', 'Como é feito o inventário?'];
    body.innerHTML = `<div class="kb-ask"><input id="kb-q" class="form-control" placeholder="Pergunte algo do SOP (ex.: como lacrar a carreta?)" value="${esc((S.answer && S.answer.q) || '')}"><button class="btn btn-primary" id="kb-go">Perguntar</button></div>
      <div class="kb-chips">${ex.map((e) => `<button data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div><div id="kb-ans"></div>
      <small style="color:var(--text-muted)">As respostas são trechos reais do SOP e dos manuais, com as fotos do passo a passo. O G.ia não inventa: se não achar, registra a pergunta para o gestor completar a base.</small>`;
    const go = () => ask($('kb-q').value);
    $('kb-go').onclick = go; $('kb-q').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    body.querySelectorAll('[data-ex]').forEach((b) => { b.onclick = () => { $('kb-q').value = b.dataset.ex; go(); }; });
    if (S.answer) showAnswer();
  }
  function ask(q) {
    q = String(q || '').trim(); if (!q) return; const res = search(q, 4);
    S.answer = { q, res, weak: !res.length || res[0].hit < Math.min(2, [...new Set(toks(q))].length) };
    if (S.answer.weak) { try { const u = user() || {}; F().fbSet && F().fbSet(`giaKbGaps/${Date.now()}`, { q: q.slice(0, 200), by: u.id || '', at: new Date().toISOString() }); } catch (_) {} }
    showAnswer();
  }
  function showAnswer() {
    const box = $('kb-ans'); if (!box || !S.answer) return; const a = S.answer;
    if (!a.res.length) { box.innerHTML = `<div class="kb-card old"><b>Não encontrei isso no SOP.</b><br>Registrei sua pergunta para o gestor completar a base. Tente com outras palavras (ex.: "descarregamento", "lacre", "divergência").</div>`; return; }
    box.innerHTML = (a.weak ? `<div class="kb-card old">Não tenho certeza — estes são os trechos mais próximos. Registrei a pergunta para o gestor revisar.</div>` : '') +
      a.res.map((r, i) => { const d = S.kb.docs[r.c.doc]; const ex = excerpt(r.c.text, a.q);
        return `<div class="kb-card ${r.obsolete ? 'old' : ''}"><div class="kb-path">${i === 0 ? 'Melhor resposta · ' : ''}${esc(r.c.path)} ${sourceBadge(d)}</div><div class="kb-text">${paras(ex)}</div>${imgs(r.c)}
          <details style="margin-top:6px"><summary style="cursor:pointer;color:var(--text-muted);font-size:12px">Ler a seção completa</summary><div class="kb-text">${paras(String(r.c.text).split(/\n+/))}</div></details>
          <div class="kb-fb">Isso respondeu? <button data-fb="up" data-id="${esc(r.c.id)}">Sim</button><button data-fb="down" data-id="${esc(r.c.id)}">Não</button></div></div>`; }).join('');
    hydrateImages(box); bindZoom(box);
    box.querySelectorAll('[data-fb]').forEach((b) => { b.onclick = async () => { const id = b.dataset.id, up = b.dataset.fb === 'up'; const cur = S.boost[id] || { up: 0, down: 0 }; cur[up ? 'up' : 'down'] = (cur[up ? 'up' : 'down'] || 0) + 1; S.boost[id] = cur; try { await F().fbSet(`giaKbBoost/${id}`, cur); } catch (_) {} b.parentElement.textContent = 'Obrigado! O G.ia aprendeu com isso.'; }; });
  }
  function bindZoom(root) {
    root.querySelectorAll('.kb-img img').forEach((im) => { im.onclick = () => { const z = doc.createElement('div'); z.className = 'kb-zoom'; z.innerHTML = `<img src="${im.src}">`; z.onclick = () => z.remove(); doc.body.appendChild(z); }; });
  }

  /* ---------- trilha de estudo ---------- */
  const progKey = () => `gia_estudo_${(user() || {}).id || 'anon'}`;
  function loadProg() { try { return JSON.parse(localStorage.getItem(progKey()) || '{}'); } catch (_) { return {}; } }
  function saveProg(p) { try { localStorage.setItem(progKey(), JSON.stringify(p)); } catch (_) {} }
  function renderStudy(body) {
    if (!S.kb) { body.innerHTML = '<p>Base ainda não carregada.</p>'; return; }
    const prog = loadProg(); const order = Object.keys(S.kb.docs).filter((d) => docOps(d) === curOps()).sort((a, b) => (S.kb.docs[a].obsolete ? 1 : 0) - (S.kb.docs[b].obsolete ? 1 : 0));
    body.innerHTML = order.map((d) => {
      const cs = S.kb.chunks.filter((c) => c.doc === d); const done = cs.filter((c) => prog[c.id]).length; const pct = Math.round(done / Math.max(1, cs.length) * 100);
      return `<div style="margin-bottom:18px"><h4 style="margin:0">${esc(S.kb.docs[d].title)} ${sourceBadge(S.kb.docs[d])}</h4><div class="kb-prog"><i style="width:${pct}%"></i></div><small style="color:var(--text-muted)">${done}/${cs.length} seções estudadas (${pct}%)</small>
        ${cs.map((c) => `<details class="kb-sec" data-id="${esc(c.id)}"><summary>${prog[c.id] ? 'Estudado: ' : ''}${esc(c.path)}</summary><div class="in"><div class="kb-text">${paras(String(c.text).split(/\n+/))}</div>${imgs(c)}<div style="margin-top:8px"><button class="btn btn-secondary btn-sm" data-done="${esc(c.id)}">${prog[c.id] ? 'Desmarcar' : 'Marcar como estudado'}</button></div></div></details>`).join('')}</div>`;
    }).join('');
    body.querySelectorAll('details.kb-sec').forEach((d) => { d.addEventListener('toggle', () => { if (d.open) { hydrateImages(d); bindZoom(d); } }); });
    body.querySelectorAll('[data-done]').forEach((b) => { b.onclick = () => { const p = loadProg(); if (p[b.dataset.done]) delete p[b.dataset.done]; else p[b.dataset.done] = 1; saveProg(p); renderStudy(body); }; });
  }

  /* ---------- quiz do glossário ---------- */
  function newQuiz() {
    const g = (S.kb && S.kb.glossary || []).filter((x) => x.t && x.d && docOps(x.doc) === curOps() && !(S.kb.docs[x.doc] || {}).obsolete); const pool = g.length >= 4 ? g : (S.kb ? S.kb.glossary.filter((x) => docOps(x.doc) === curOps()) : []);
    const sh = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    const qs = sh(pool).slice(0, Math.min(6, pool.length)).map((it) => ({ t: it.t, d: it.d, opts: sh([it.d, ...sh(pool.filter((x) => x.d !== it.d)).slice(0, 3).map((x) => x.d)]) }));
    S.quiz = { qs, i: 0, score: 0, done: false, picked: null };
  }
  function renderQuiz(body) {
    if (!S.kb || !(S.kb.glossary || []).length) { body.innerHTML = '<p>O SOP desta operação ainda não tem glossário para o quiz.</p>'; return; }
    if (!S.quiz) newQuiz(); const z = S.quiz;
    if (z.done) { body.innerHTML = `<h3>Resultado: ${z.score} de ${z.qs.length}</h3><p>${z.score === z.qs.length ? 'Perfeito! ' : 'Revise a trilha de estudo e tente de novo.'}</p><button class="btn btn-primary" id="kb-again">Novo quiz</button>`; $('kb-again').onclick = () => { newQuiz(); renderQuiz(body); }; return; }
    const q = z.qs[z.i];
    body.innerHTML = `<div class="kb-q"><small>Pergunta ${z.i + 1} de ${z.qs.length}</small><h4>O que significa <b>${esc(q.t)}</b>?</h4>${q.opts.map((o, k) => `<button class="opt ${z.picked == null ? '' : (o === q.d ? 'good' : (k === z.picked ? 'bad' : ''))}" data-k="${k}">${esc(o)}</button>`).join('')}${z.picked != null ? '<button class="btn btn-primary" id="kb-next">Próxima</button>' : ''}</div>`;
    body.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { if (z.picked != null) return; z.picked = Number(b.dataset.k); if (q.opts[z.picked] === q.d) z.score++; renderQuiz(body); }; });
    const n = $('kb-next'); if (n) n.onclick = () => { z.i++; z.picked = null; if (z.i >= z.qs.length) z.done = true; renderQuiz(body); };
  }

  /* ---------- administração: importar base + perguntas sem resposta ---------- */
  function renderAdmin(body) {
    body.innerHTML = `<p style="font-size:13px">Importe os dois arquivos gerados para o G.ia: <b>kb_text.json</b> (textos) e <b>kb_img.json</b> (fotos). Isso grava no Firebase (giaKb / giaKbImg). Documentos internos: importe somente quando as regras de segurança do banco estiverem fechadas.</p>
      <div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label>Textos <input type="file" id="kb-f1" accept=".json"></label><label>Fotos <input type="file" id="kb-f2" accept=".json"></label><button class="btn btn-primary btn-sm" id="kb-imp">Importar</button></div>
      <div id="kb-imp-msg" style="margin:8px 0;font-size:13px"></div><h4>Banco de perguntas do curso</h4><div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label>curso_bank.json <input type="file" id="kb-bank-f" accept=".json"></label><button class="btn btn-primary btn-sm" id="kb-bank-go">Importar perguntas</button></div><div id="kb-bank-msg" style="margin:8px 0;font-size:13px"></div><h4>Perguntas sem resposta (para completar a base)</h4><div id="kb-gaps">carregando…</div>`;
    $('kb-imp').onclick = importKb; $('kb-bank-go').onclick = importBank;
    F().fbGet('giaKbGaps').then((g) => { const arr = Object.entries(g || {}).sort((a, b) => b[0] - a[0]).slice(0, 30); $('kb-gaps') && ($('kb-gaps').innerHTML = arr.length ? `<ul>${arr.map(([, v]) => `<li>${esc(v.q)} <small style="color:var(--text-muted)">· ${esc(v.by)} · ${esc((v.at || '').slice(0, 10))}</small></li>`).join('')}</ul>` : '<small>Nenhuma por enquanto.</small>'); }).catch(() => {});
  }
  const readJson = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { try { res(JSON.parse(r.result)); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsText(file); });
  async function importKb() {
    const m = $('kb-imp-msg'); const f1 = $('kb-f1').files[0], f2 = $('kb-f2').files[0];
    if (!f1) { m.textContent = 'Escolha o kb_text.json.'; return; }
    try {
      m.textContent = 'Lendo textos…'; const t = await readJson(f1); await F().fbSet('giaKb/text', t);
      if (f2) { const im = await readJson(f2); const keys = Object.keys(im.images || {}); for (let i = 0; i < keys.length; i++) { await F().fbSet(`giaKbImg/${keys[i]}`, im.images[keys[i]]); m.textContent = `Enviando fotos ${i + 1}/${keys.length}…`; } }
      S.kb = null; S.idx = null; S.img = {}; await load(true); m.textContent = `Importado: ${S.kb ? S.kb.chunks.length : 0} seções.`; paint();
    } catch (e) { m.textContent = 'Falhou: ' + String(e.message || e); }
  }


  /* =================== CURSO: quiz no fim de cada módulo + camiseta (só Auxiliar de Logística) =================== */
  const isCourse = () => String((user() || {}).role || '').toUpperCase() === 'OPERADOR_CURSO';
  const eligible = () => isCourse();
  const DEF = { cut: 97, qPerModule: 10, maxTry: 2, maxLeave: 3, start: '', end: '', prizeEnabled: false };
  const isAdmin = () => { const u = user(); return !!u && String(u.role || '').toUpperCase() === 'ADMIN'; };
  const todayCG = () => { try { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Campo_Grande' }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  const roundId = () => C.cfg.start || '';
  const isOpen = () => !!(C.cfg.start && C.cfg.end && todayCG() >= C.cfg.start && todayCG() <= C.cfg.end);
  const brDate = (d) => (d ? String(d).split('-').reverse().join('/') : '—');
  const closedMsg = () => (C.cfg.end && todayCG() > C.cfg.end ? `O curso encerrou em <b>${brDate(C.cfg.end)}</b>. Aguarde o aviso do próximo período.` : (C.cfg.start ? `O curso abre em <b>${brDate(C.cfg.start)}</b> e vai até <b>${brDate(C.cfg.end)}</b>.` : 'O curso ainda não foi liberado. Aguarde o aviso do seu líder no grupo.'));
  const C = { bank: null, cfg: { ...DEF }, prof: {}, sess: null, loaded: false, msg: '', err: '' };
  const idKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const me = () => { const u = user() || {}; return { id: String(u.id || 'anon'), key: idKey(u.id || 'anon'), name: String(u.name || u.id || 'Operador') }; };
  const arr = (v) => (Array.isArray(v) ? v : Object.values(v || {}));
  const shuf = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const pct1 = (ok, n) => (n ? Math.round(ok / n * 1000) / 10 : 0);
  async function cursoLoad(force) {
    if (C.loaded && !force) return;
    C.err = '';
    try {
      const f = F();
      const [b, cfg, prof] = await Promise.all([f.fbGet('giaCurso/bank'), f.fbGet('giaCurso/config'), f.fbGet(`giaCurso/profile/${me().key}`)]);
      C.bank = b && b.questions ? { ...b, questions: arr(b.questions), topics: arr(b.topics), modules: arr(b.modules) } : null;
      C.cfg = { ...DEF, ...(cfg || {}) }; C.prof = prof || {}; C.loaded = true;
      if ((C.prof.round || '') !== roundId()) { const old = C.prof; C.prof = { id: me().id, name: me().name, hub: String((user() || {}).hubName || ''), round: roundId(), course: '' }; if (old && old.round) { try { await f.fbSet(`giaCurso/history/${me().key}/${idKey(old.round)}`, old); } catch (_) {} } }
    } catch (e) { C.err = String((e && e.message) || e || 'erro'); }
  }
  /* carrega uma vez; se falhar, mostra o motivo e espera a pessoa tocar, em vez de ficar tentando sem parar */
  function esperaCurso(body) {
    if (C.err) { body.innerHTML = `<div class="kb-card old"><b>Não consegui abrir o curso agora.</b><br>${esc(C.err)}</div><button class="btn btn-primary" id="kb-reler">Tentar de novo</button>`; $('kb-reler').onclick = () => { C.err = ''; paint(); }; return; }
    body.innerHTML = '<p>Carregando o curso…</p>'; cursoLoad().then(() => paint());
  }
  const topicsOf = (o) => (C.bank ? C.bank.topics.filter((t) => t.o === o) : []);
  const qsOf = (topicId) => (C.bank ? C.bank.questions.filter((q) => q.t === topicId) : []);
  const hasBank = () => !!(C.bank && topicsOf(curOps()).length);
  const modOf = (tid) => (C.prof.mods || {})[tid] || { tries: 0, best: null, seen: [] };
  function score(o) {
    const ts = topicsOf(o); let ok = 0, tot = 0, done = 0;
    ts.forEach((t) => { const m = modOf(t.id); if (m.best) { ok += m.best.ok; tot += m.best.total; done++; } });
    return { ok, tot, done, n: ts.length, pct: pct1(ok, tot), complete: done === ts.length && ts.length > 0 };
  }
  function prep(q) { const opts = shuf(q.c.map((t, i) => ({ t, ok: i === q.a }))); return { id: q.id, q: q.q, opts, why: q.w || '', src: q.s || '', t: q.t, l: q.l, pick: null }; }
  function guardOn() {
    guardOff();
    C.guard = { vis: () => { const s = C.sess; if (s && !s.done && doc.hidden) { s.leaves++; if (s.leaves >= C.cfg.maxLeave) finishSession(); } }, blk: (e) => { if (C.sess && !C.sess.done) e.preventDefault(); } };
    doc.addEventListener('visibilitychange', C.guard.vis); ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach((ev) => doc.addEventListener(ev, C.guard.blk));
  }
  function guardOff() { if (!C.guard) return; doc.removeEventListener('visibilitychange', C.guard.vis); ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach((ev) => doc.removeEventListener(ev, C.guard.blk)); C.guard = null; }
  function startSession(tid) {
    const o = curOps(), m = modOf(tid); if (m.tries >= C.cfg.maxTry) return; if (isCourse() && !isOpen()) { paint(); return; }
    const all = qsOf(tid), seen = new Set(m.seen || []);
    const qs = shuf(all.filter((q) => !seen.has(q.id))).concat(shuf(all.filter((q) => seen.has(q.id)))).slice(0, C.cfg.qPerModule);
    C.sess = { tid, o, qs: shuf(qs).map(prep), i: 0, start: Date.now(), leaves: 0, done: false };
    guardOn(); S.tab = 'quiz'; paint();
  }
  async function saveResult(sess, ok, total) {
    const m = me(), pct = pct1(ok, total), prof = { ...C.prof };
    prof.round = roundId(); prof.id = m.id; prof.name = m.name; prof.hub = String((user() || {}).hubName || ''); prof.course = prof.course || sess.o; prof.elig = eligible();
    prof.mods = { ...(prof.mods || {}) }; const old = prof.mods[sess.tid] || { tries: 0, best: null, seen: [] };
    const better = !old.best || ok / total > old.best.ok / old.best.total;
    prof.mods[sess.tid] = { tries: old.tries + 1, best: better ? { ok, total } : old.best, seen: Array.from(new Set([...(old.seen || []), ...sess.qs.map((q) => q.id)])), leaves: (old.leaves || 0) + sess.leaves, secs: (old.secs || 0) + Math.round((Date.now() - sess.start) / 1000) };
    C.prof = prof; const sc = score(sess.o); prof.score = sc.pct; prof.complete = sc.complete; prof.leavesTotal = Object.values(prof.mods).reduce((a, x) => a + (x.leaves || 0), 0); prof.secsTotal = Object.values(prof.mods).reduce((a, x) => a + (x.secs || 0), 0);
    try { await Promise.all([F().fbSet(`giaCurso/profile/${m.key}`, prof), F().fbSet(`giaCurso/results/${m.key}/${Date.now()}`, { topic: sess.tid, ops: sess.o, ok, total, pct, secs: Math.round((Date.now() - sess.start) / 1000), leaves: sess.leaves, elig: eligible(), round: roundId(), at: new Date().toISOString() })]); } catch (e) { C.msg = 'Não foi possível gravar a nota: ' + String(e.message || e); }
    return pct;
  }
  function modal(html) { const z = doc.createElement('div'); z.className = 'kb-zoom'; z.style.cursor = 'default'; z.innerHTML = `<div class="kb-card" style="max-width:460px;background:#0b1727;color:#e8f0fa;cursor:default">${html}</div>`; doc.body.appendChild(z); return z; }
  function shirtModal(pct) {
    const m = me(); const z = modal(`<h3 style="margin:0 0 6px">Parabéns, ${esc(m.name)}!</h3><p>Sua nota geral no curso foi <b>${pct}%</b> — <b>você merece!</b> Conquistou a camiseta personalizada G.ia.</p>
      <label>Digite o tamanho da sua camiseta</label><input id="kb-size" class="form-control" maxlength="12" placeholder="Ex.: M, G, G1, G2, G3, G4" autocomplete="off">
      <div style="margin-top:10px"><button class="btn btn-primary" id="kb-size-ok">Confirmar tamanho</button></div>`);
    z.querySelector('#kb-size-ok').onclick = async () => {
      const size = String(z.querySelector('#kb-size').value || '').trim().toUpperCase().slice(0, 12); if (!size) { z.querySelector('#kb-size').focus(); return; } C.prof.shirt = { size, status: 'EM_PRODUCAO', at: new Date().toISOString(), pct };
      try { await F().fbSet(`giaCurso/profile/${me().key}`, C.prof); } catch (_) {}
      z.querySelector('.kb-card').innerHTML = `<h3>Tamanho ${esc(size)} registrado!</h3><p>Sua camiseta <b>está em produção</b> e será entregue em breve.</p><p>Muito obrigado por participar e por fazer a diferença na nossa operação! </p><button class="btn btn-primary" id="kb-size-x">Fechar</button>`;
      z.querySelector('#kb-size-x').onclick = () => { z.remove(); paint(); };
    };
  }
  function shirtBanner() {
    const sh = C.prof.shirt; if (!sh) return '';
    return `<div class="kb-card" style="border-left-color:#10b981"><b>Camiseta tamanho ${esc(sh.size)}</b> — ${sh.status === 'ENTREGUE' ? 'entregue. Obrigado por participar!' : 'em produção, será entregue em breve. Você merece! '}</div>`;
  }
  async function finishSession() {
    const s = C.sess; if (!s || s.done) return; s.done = true; guardOff();
    const ok = s.qs.filter((q) => q.pick != null && q.opts[q.pick].ok).length, total = s.qs.length;
    s.ok = ok; s.pct = await saveResult(s, ok, total); paint();
    const sc = score(s.o);
    if (eligible() && C.cfg.prizeEnabled && sc.complete && sc.pct >= C.cfg.cut && !C.prof.shirt) shirtModal(sc.pct);
  }
  function renderSession(body) {
    const s = C.sess; body.style.userSelect = !s.done ? 'none' : ''; body.style.webkitUserSelect = body.style.userSelect;
    const title = (topicsOf(s.o).find((x) => x.id === s.tid) || {}).title || s.tid;
    if (s.done) {
      const sc = score(s.o), bad = s.qs.filter((q) => q.pick == null || !q.opts[q.pick].ok), left = C.cfg.maxTry - modOf(s.tid).tries;
      body.innerHTML = `<h3>${esc(title)}: ${s.ok} de ${s.qs.length} (${s.pct}%)</h3>
        <div class="kb-card ${s.pct === 100 ? '' : 'old'}">${s.pct === 100 ? 'Perfeito! Módulo gabaritado.' : `Você errou ${bad.length}. Revise abaixo${left > 0 ? ` — você ainda tem ${left} tentativa(s) neste módulo.` : '.'}`}${s.leaves ? `<br><small>Saídas da tela nesta prova: ${s.leaves}</small>` : ''}</div>
        <div class="kb-card" style="border-left-color:#ffb800"><b>Nota geral do curso: ${sc.pct}%</b> (${sc.done}/${sc.n} módulos feitos). Meta para a camiseta: <b>${C.cfg.cut}%</b>${eligible() ? '' : ' <small>(sem prêmio para líderes, analistas e gestores)</small>'}</div>
        ${C.msg ? `<p style="color:#ef4444">${esc(C.msg)}</p>` : ''}
        ${bad.length ? `<h4>Para revisar</h4>${bad.map((q) => `<div class="kb-card old"><div class="kb-text"><p><b>${esc(q.q)}</b></p><p>Resposta certa: ${esc((q.opts.find((o) => o.ok) || {}).t)}</p><p>${esc(q.why)}</p></div></div>`).join('')}` : ''}
        <button class="btn btn-primary" id="kb-back">Voltar ao curso</button>`;
      $('kb-back').onclick = () => { C.sess = null; C.msg = ''; paint(); }; return;
    }
    const q = s.qs[s.i];
    body.innerHTML = `<div class="kb-q"><small>${esc(title)} · Pergunta ${s.i + 1} de ${s.qs.length} ${q.l === 'D' ? '· difícil' : '· médio'} · saídas da tela: ${s.leaves}/${C.cfg.maxLeave}</small>
      <h4>${esc(q.q)}</h4>${q.opts.map((o, k) => `<button class="opt ${q.pick == null ? '' : (o.ok ? 'good' : (k === q.pick ? 'bad' : ''))}" data-k="${k}">${esc(o.t)}</button>`).join('')}
      ${q.pick != null ? `<div class="kb-card" style="margin-top:8px"><div class="kb-text"><p>${q.opts[q.pick].ok ? 'Correto!' : 'Não foi dessa vez.'} ${esc(q.why)}</p></div></div><button class="btn btn-primary" id="kb-next">${s.i + 1 >= s.qs.length ? 'Finalizar' : 'Próxima'}</button>` : ''}</div>`;
    body.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { if (q.pick != null) return; q.pick = Number(b.dataset.k); renderSession(body); }; });
    const nx = $('kb-next'); if (nx) nx.onclick = () => { if (s.i + 1 >= s.qs.length) finishSession(); else { s.i++; renderSession(body); } };
  }
  const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const modsOf = (o) => (C.bank && C.bank.modules ? C.bank.modules.filter((m) => m.o === o) : []);
  const lessonDone = (tid) => !!((C.prof.lesson || {})[tid] || {}).done;
  const unlocked = (ms, k) => k === 0 || isManager() || (modOf(ms[k - 1].id).tries >= 1);
  async function saveProf() { try { await F().fbSet(`giaCurso/profile/${me().key}`, C.prof); } catch (_) {} }
  function openLesson(tid) {
    const m = C.bank.modules.find((x) => x.id === tid); if (!m) return;
    C.les = { tid, i: 0, st: m.cards.map(() => ({})) }; S.tab = 'quiz'; paint();
  }
  function renderLesson(body) {
    const L = C.les, m = C.bank.modules.find((x) => x.id === L.tid), n = m.cards.length, c = m.cards[L.i], st = L.st[L.i];
    const last = L.i === n - 1; let canNext = true;
    let h = `<div class="ls-top"><span>${esc(m.title)}</span><span>Cartão ${L.i + 1} de ${n}</span></div><div class="kb-prog"><i style="width:${Math.round((L.i + 1) / n * 100)}%"></i></div><div class="ls-card">`;
    if (c.t === 'learn') {
      h += `<h3>${esc(c.h)}</h3>${(c.p || []).map((x) => `<p>${fmt(x)}</p>`).join('')}${c.tip ? `<div class="ls-tip">${fmt(c.tip)}</div>` : ''}${(c.img || []).length ? `<div class="ls-imgs">${c.img.map((k) => `<span class="kb-img"><img data-k="${esc(k)}" alt="foto do procedimento" style="display:none"></span>`).join('')}</div>` : ''}`;
    } else if (c.t === 'check') {
      if (!st.o) st.o = shuf(c.c.map((t, k) => ({ t, ok: k === c.a })));
      canNext = !!st.done;
      h += `${c.case ? '<div class="ls-case">Situação do dia a dia</div>' : '<div class="ls-case">Pergunta rápida</div>'}<h3>${esc(c.q)}</h3>${st.o.map((o, k) => `<button class="ls-opt ${st.tried && st.tried.includes(k) ? (o.ok ? 'good' : 'bad') : (st.done && o.ok ? 'good' : '')}" data-k="${k}">${esc(o.t)}</button>`).join('')}${st.fb ? `<div class="ls-fb ${st.done ? '' : 'no'}">${st.done ? 'Isso mesmo! ' : 'Quase. Tente de novo. '}${st.done ? fmt(c.w) : ''}</div>` : ''}`;
    } else if (c.t === 'order') {
      if (!st.o) { st.o = shuf(c.items.map((t, k) => ({ t, k }))); st.pos = []; }
      canNext = !!st.done;
      h += `<div class="ls-case">Monte na ordem certa</div><h3>${esc(c.h)}</h3><small>Toque nos passos, do primeiro ao último.</small><div class="ls-ord">${st.pos.map((k) => `<span>${st.pos.indexOf(k) + 1}. ${esc(c.items[k])}</span>`).join('')}</div>${st.o.filter((x) => !st.pos.includes(x.k)).map((x) => `<button class="ls-it ${st.bad === x.k ? 'bad' : ''}" data-k="${x.k}">${esc(x.t)}</button>`).join('')}${st.done ? `<div class="ls-fb">Ordem certa! ${fmt(c.w)}</div>` : (st.bad != null ? '<div class="ls-fb no">Esse ainda não é o próximo passo. Tente outro.</div>' : '')}`;
    }
    h += `</div><div class="ls-nav"><button class="btn btn-secondary" id="ls-prev" ${L.i === 0 ? 'disabled' : ''}>← Voltar</button>${last ? `<button class="btn btn-primary" id="ls-end" ${canNext ? '' : 'disabled'}>Terminei, fazer o quiz</button>` : `<button class="btn btn-primary" id="ls-next" ${canNext ? '' : 'disabled'}>Próximo →</button>`}</div><p style="text-align:center"><button class="btn btn-secondary btn-sm" id="ls-exit">Sair da lição</button></p>`;
    body.innerHTML = h; hydrateImages(body); bindZoom(body);
    body.querySelectorAll('.ls-opt').forEach((b) => { b.onclick = () => { if (st.done) return; const k = Number(b.dataset.k); st.tried = st.tried || []; if (!st.tried.includes(k)) st.tried.push(k); st.fb = true; if (st.o[k].ok) st.done = true; renderLesson(body); }; });
    body.querySelectorAll('.ls-it').forEach((b) => { b.onclick = () => { if (st.done) return; const k = Number(b.dataset.k); if (k === st.pos.length) { st.pos.push(k); st.bad = null; if (st.pos.length === c.items.length) st.done = true; } else st.bad = k; renderLesson(body); }; });
    $('ls-prev').onclick = () => { L.i = Math.max(0, L.i - 1); renderLesson(body); global.scrollTo && global.scrollTo(0, 0); };
    if ($('ls-next')) $('ls-next').onclick = () => { L.i++; renderLesson(body); global.scrollTo && global.scrollTo(0, 0); };
    $('ls-exit').onclick = () => { C.les = null; paint(); };
    if ($('ls-end')) $('ls-end').onclick = async () => { C.prof.lesson = { ...(C.prof.lesson || {}), [L.tid]: { done: true, at: new Date().toISOString() } }; C.prof.id = me().id; C.prof.name = me().name; C.prof.round = roundId(); C.prof.hub = String((user() || {}).hubName || ''); C.prof.course = C.prof.course || m.o; C.prof.elig = eligible(); await saveProf(); C.les = null; if (isCourse() && !isOpen()) { paint(); return; } startSession(L.tid); };
  }
  function renderCurso(body) {
    if (!C.loaded) return esperaCurso(body);
    if (C.sess) return renderSession(body);
    if (!hasBank()) { if (isCourse()) { body.innerHTML = '<div class="kb-card old"><b>O curso ainda não foi carregado.</b><br>Avise o administrador.</div>'; return; } renderQuiz(body); return; }
    if (C.les) return renderLesson(body);
    const o = curOps(), ts = topicsOf(o), cfg = C.cfg, sc = score(o), ms = modsOf(o);
    const head = `${shirtBanner()}<div class="kb-card" style="border-left-color:#ffb800"><b>Curso G.ia — ${o === 'FM' ? 'First Mile' : 'Last Mile'}</b><br>${eligible() ? (cfg.prizeEnabled ? `Termine os módulos com nota geral de <b>${cfg.cut}% ou mais</b> e ganhe uma camiseta personalizada G.ia!` : 'Modo treino (o prêmio ainda não foi ativado).') : 'A camiseta é só para Auxiliares de Logística. Líderes, analistas e gestores fazem o curso para treinar.'}<br><small>Em cada módulo: <b>1)</b> faça a lição, <b>2)</b> responda o quiz do módulo (${cfg.maxTry} tentativas, vale a melhor).</small></div>
      <div class="kb-card"><b>Nota geral: ${sc.pct}%</b> · módulos concluídos ${sc.done}/${sc.n}<div class="kb-prog"><i style="width:${Math.min(100, sc.pct)}%"></i></div></div>`;
    if (!ms.length) { // banco antigo, sem lições
      body.innerHTML = head + `<table class="data-table kb-mods" style="width:100%"><thead><tr><th>Módulo</th><th>Melhor nota</th><th>Tentativas</th><th></th></tr></thead><tbody>${ts.map((t) => { const m = modOf(t.id), left = cfg.maxTry - m.tries; return `<tr><td>${esc(t.title)}</td><td data-l="Melhor nota">${m.best ? `${m.best.ok}/${m.best.total} (${pct1(m.best.ok, m.best.total)}%)` : '—'}</td><td data-l="Tentativas">${m.tries}/${cfg.maxTry}</td><td>${left > 0 ? `<button class="btn btn-secondary btn-sm" data-qt="${esc(t.id)}">${m.tries ? 'Tentar de novo' : 'Fazer quiz'}</button>` : '<small>concluído</small>'}</td></tr>`; }).join('')}</tbody></table>`;
      body.querySelectorAll('[data-qt]').forEach((b) => { b.onclick = () => startSession(b.dataset.qt); }); return;
    }
    body.innerHTML = head + ms.map((m, k) => {
      const mo = modOf(m.id), left = cfg.maxTry - mo.tries, ok = unlocked(ms, k), done = lessonDone(m.id);
      const st = mo.best ? `Nota: <b>${mo.best.ok}/${mo.best.total}</b> (${pct1(mo.best.ok, mo.best.total)}%) · tentativas ${mo.tries}/${cfg.maxTry}` : (done ? 'Lição feita. Falta o quiz.' : `${m.cards.length} cartões · ~${m.min || 10} min`);
      return `<div class="ls-mod ${ok ? '' : 'lock'}"><h4>${esc(m.title)}</h4><small>${esc(m.goal || '')}</small><div style="margin-top:6px;font-size:14px">${ok ? st : 'Termine o quiz do módulo anterior para abrir.'}</div>${ok ? `<button class="btn ${done ? 'btn-secondary' : 'btn-primary'}" data-ls="${esc(m.id)}">${done ? 'Rever a lição' : 'Começar a lição'}</button>${done && left > 0 ? `<button class="btn btn-primary" data-qt="${esc(m.id)}">${mo.tries ? 'Tentar o quiz de novo' : 'Fazer o quiz'}</button>` : ''}${done && left <= 0 ? '<small>quiz concluído</small>' : ''}` : ''}</div>`;
    }).join('');
    body.querySelectorAll('[data-ls]').forEach((b) => { b.onclick = () => openLesson(b.dataset.ls); });
    body.querySelectorAll('[data-qt]').forEach((b) => { b.onclick = () => startSession(b.dataset.qt); });
  }
  /* ----- competição (gestor): ranking, camisetas, configuração, banco de perguntas ----- */
  async function renderRank(body) {
    body.innerHTML = '<p>Carregando ranking…</p>';
    let profs = {}, alunos = {}; try { [profs, alunos] = (await Promise.all([F().fbGet('giaCurso/profile'), F().fbGet('giaCurso/alunos')])).map((x) => x || {}); } catch (_) { body.innerHTML = '<div class="kb-card old">Não consegui ler o curso agora. Abra a aba de novo.</div>'; return; }
    await cursoLoad(); const cfg = C.cfg;
    const list = Object.entries(profs).map(([k, v]) => ({ k, ...v })).filter((p) => (p.round || '') === roundId() && p.elig !== false).sort((a, b) => (b.score || 0) - (a.score || 0));
    const semComecar = Object.entries(alunos).filter(([k]) => !list.some((p) => p.k === k)).map(([, a]) => a);      // cadastrou-se e ainda não abriu nenhum módulo
    const winners = list.filter((p) => p.complete && (p.score || 0) >= cfg.cut);
    const sizes = {}; list.forEach((p) => { if (p.shirt) sizes[p.shirt.size] = (sizes[p.shirt.size] || 0) + 1; });
    let reqs = {}; try { reqs = (await F().fbGet('giaCurso/requests')) || {}; } catch (_) {}
    const rl = Object.entries(reqs).map(([k, v]) => ({ k, ...v })).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    const stat = isOpen() ? `<b style="color:#10b981">ABERTO</b> de ${brDate(cfg.start)} até ${brDate(cfg.end)} (encerra sozinho)` : (cfg.start ? `<b style="color:#ef4444">FECHADO</b> (período ${brDate(cfg.start)} a ${brDate(cfg.end)})` : '<b>Sem período definido</b>');
    const reqBox = `<h4>Pedidos de curso ${isAdmin() ? '(aprovação do administrador)' : ''}</h4>
      ${isAdmin() ? '' : `<div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label style="font-size:12px">Início<br><input id="rq-s" type="date" class="form-control"></label><label style="font-size:12px">Fim<br><input id="rq-e" type="date" class="form-control"></label><label style="font-size:12px">Observação<br><input id="rq-n" class="form-control" style="width:220px" placeholder="Ex.: curso LM e FM"></label><button class="btn btn-primary btn-sm" id="rq-go">Pedir início do curso</button></div><small style="color:var(--text-muted)">O administrador aprova e o curso abre sozinho na data de início e fecha sozinho na data final.</small>`}
      <div style="overflow:auto"><table class="data-table"><thead><tr><th>Pedido por</th><th>Início</th><th>Fim</th><th>Obs.</th><th>Status</th><th></th></tr></thead><tbody>${rl.length ? rl.map((q) => `<tr><td>${esc(q.name)} (${esc(q.by)})</td><td>${brDate(q.start)}</td><td>${brDate(q.end)}</td><td>${esc(q.note || '')}</td><td>${esc(q.status)}</td><td>${isAdmin() && q.status === 'PENDENTE' ? `<button class="btn btn-primary btn-sm" data-rq="ok|${esc(q.k)}">Aprovar</button> <button class="btn btn-secondary btn-sm" data-rq="no|${esc(q.k)}">Recusar</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="6">Nenhum pedido.</td></tr>'}</tbody></table></div>`;
    body.innerHTML = `<h4>Curso agora: ${stat}</h4>${isAdmin() ? `<div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
      <label style="font-size:12px">Início<br><input id="cf-start" type="date" class="form-control" value="${esc(cfg.start)}"></label><label style="font-size:12px">Fim (inclusive)<br><input id="cf-end" type="date" class="form-control" value="${esc(cfg.end)}"></label>
      ${[['cut', 'Nota geral para ganhar (%)'], ['qPerModule', 'Perguntas por módulo'], ['maxTry', 'Tentativas por módulo'], ['maxLeave', 'Saídas da tela permitidas']].map(([k, n]) => `<label style="font-size:12px">${n}<br><input id="cf-${k}" type="number" class="form-control" style="width:130px" value="${cfg[k]}"></label>`).join('')}
      <label style="font-size:12px"><input type="checkbox" id="cf-prize" ${cfg.prizeEnabled ? 'checked' : ''}> <b>Ativar prêmio</b></label><button class="btn btn-primary btn-sm" id="cf-save">Salvar</button></div>` : `<p style="font-size:13px">Nota para ganhar: <b>${cfg.cut}%</b> · ${cfg.qPerModule} perguntas por módulo · ${cfg.maxTry} tentativas · prêmio ${cfg.prizeEnabled ? 'ativo' : 'em modo treino'}. Só o administrador altera.</p>`}
      <small style="color:var(--text-muted)">Todos que atingirem a nota ganham a camiseta (sem limite de pessoas). Só Auxiliar de Logística (perfil "Operador (somente curso)") ganha. Ative o prêmio só depois do login real.</small>
      ${cfg.start && cfg.end ? (() => { const link = `${global.location.origin}${global.location.pathname.replace(/[^/]*$/, '')}curso.html#cadastro`; const post = `CURSO G.ia: de ${brDate(cfg.start)} a ${brDate(cfg.end)}\n\nEstude pelo G.ia e faça o quiz no fim de cada módulo.${cfg.prizeEnabled ? ` Auxiliar que fechar o curso com ${cfg.cut}% ou mais ganha uma camiseta personalizada!` : ''}\n\n1. Abra o link: ${link}\n2. Coloque o seu OPS e crie uma senha. Entra na hora.\n3. Escolha o curso da sua equipe (LM ou FM), estude e responda os quizzes.\n\nO curso fecha sozinho em ${brDate(cfg.end)}. Bons estudos!`; return `<h4>Link do curso para divulgar</h4><div class="fm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="cl-link" class="form-control" style="flex:1;min-width:260px" readonly value="${esc(link)}"><button class="btn btn-primary btn-sm" id="cl-copy">Copiar link</button></div><textarea id="cl-post" class="form-control" rows="9" readonly style="margin-top:8px">${esc(post)}</textarea><button class="btn btn-secondary btn-sm" id="cl-copy2" style="margin-top:6px">Copiar texto do post</button>`; })() : '<small>Defina o período do curso para gerar o link de divulgação.</small>'}
      ${reqBox}
      <h4>Participantes (${list.length}) · ${winners.length} com ${cfg.cut}% ou mais</h4><div style="overflow:auto"><table class="data-table"><thead><tr><th>#</th><th>OPS</th><th>Nome</th><th>Hub</th><th>Curso</th><th>Nota geral</th><th>Módulos</th><th>Saídas</th><th>Camiseta</th></tr></thead><tbody>
      ${list.length ? list.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${esc(p.hub)}</td><td>${esc(p.course || '')}</td><td>${p.score != null ? p.score + '%' : '—'}${p.complete && p.score >= cfg.cut ? ' ' : ''}</td><td>${Object.keys(p.mods || {}).length}</td><td>${p.leavesTotal || 0}</td><td>${p.shirt ? `${esc(p.shirt.size)} · <select data-sh="${esc(p.k)}"><option value="EM_PRODUCAO" ${p.shirt.status === 'EM_PRODUCAO' ? 'selected' : ''}>Em produção</option><option value="ENTREGUE" ${p.shirt.status === 'ENTREGUE' ? 'selected' : ''}>Entregue</option></select>` : '—'}</td></tr>`).join('') : '<tr><td colspan="9">Ninguém participou ainda.</td></tr>'}${semComecar.map((a) => `<tr><td>—</td><td>${esc(a.id)}</td><td>${esc(a.name)}</td><td colspan="6">cadastrado, ainda não começou</td></tr>`).join('')}</tbody></table></div>
      <p><b>Camisetas a produzir:</b> ${Object.keys(sizes).length ? Object.entries(sizes).map(([k, v]) => `${k}: ${v}`).join(' · ') : 'nenhuma'}</p><button class="btn btn-secondary btn-sm" id="cf-csv">Baixar CSV</button>`;
    const cpy = (id, btn) => { const b = $(btn); if (!b) return; b.onclick = async () => { const el = $(id); try { await global.navigator.clipboard.writeText(el.value); b.textContent = 'Copiado '; } catch (_) { el.select(); doc.execCommand('copy'); b.textContent = 'Copiado '; } }; };
    cpy('cl-link', 'cl-copy'); cpy('cl-post', 'cl-copy2');
    if ($('cf-save')) $('cf-save').onclick = async () => { const g = (k) => Number($(`cf-${k}`).value); const st = $('cf-start').value, en = $('cf-end').value; if (st && en && en < st) { global.alert('A data final não pode ser antes da inicial.'); return; } const n = { cut: g('cut'), qPerModule: g('qPerModule'), maxTry: g('maxTry'), maxLeave: g('maxLeave'), start: st, end: en, prizeEnabled: $('cf-prize').checked }; await F().fbSet('giaCurso/config', n); C.cfg = { ...DEF, ...n }; renderRank(body); };
    if ($('rq-go')) $('rq-go').onclick = async () => { const st = $('rq-s').value, en = $('rq-e').value; if (!st || !en || en < st) { global.alert('Informe início e fim válidos.'); return; } const u = user() || {}; await F().fbSet(`giaCurso/requests/${Date.now()}`, { by: String(u.id || ''), name: String(u.name || ''), role: String(u.role || ''), start: st, end: en, note: $('rq-n').value.trim(), status: 'PENDENTE', at: new Date().toISOString() }); renderRank(body); };
    body.querySelectorAll('[data-rq]').forEach((b) => { b.onclick = async () => { const [act, k] = b.dataset.rq.split('|'); const q = reqs[k]; if (!q) return; q.status = act === 'ok' ? 'APROVADO' : 'RECUSADO'; q.decidedBy = String((user() || {}).id || ''); q.decidedAt = new Date().toISOString(); await F().fbSet(`giaCurso/requests/${k}`, q); if (act === 'ok') { const n = { ...C.cfg, start: q.start, end: q.end }; await F().fbSet('giaCurso/config', n); C.cfg = { ...DEF, ...n }; } renderRank(body); }; });
    body.querySelectorAll('[data-sh]').forEach((sel) => { sel.onchange = async () => { const p = profs[sel.dataset.sh]; p.shirt.status = sel.value; await F().fbSet(`giaCurso/profile/${sel.dataset.sh}`, p); }; });
    $('cf-csv').onclick = () => { const rows = [['OPS', 'Nome', 'Hub', 'Curso', 'Nota geral', 'Saídas', 'Camiseta', 'Status']].concat(list.map((p) => [p.id, p.name, p.hub, p.course || '', p.score ?? '', p.leavesTotal || 0, p.shirt ? p.shirt.size : '', p.shirt ? p.shirt.status : ''])); const blob = new Blob(['﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' }); const a = doc.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'curso-gia.csv'; a.click(); };
  }
  async function importBank() {
    const m = $('kb-bank-msg'); const f = $('kb-bank-f').files[0]; if (!f) { m.textContent = 'Escolha o curso_bank.json.'; return; }
    try { const b = await readJson(f); await F().fbSet('giaCurso/bank', b); C.loaded = false; await cursoLoad(true); m.textContent = `Curso importado: ${b.topics.length} módulos, ${(b.modules || []).length} com lição, ${b.questions.length} perguntas.`; } catch (e) { m.textContent = 'Falhou: ' + String(e.message || e); }
  }

  /* ---------- tela ---------- */
  function paint() {
    const root = $('kb-root'); if (!root) return; css(); root.innerHTML = header();
    root.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { S.tab = b.dataset.t; paint(); }; });
    const sel = $('kb-ops'); if (sel) sel.onchange = () => { S.ops = sel.value; S.answer = null; S.quiz = null; paint(); };
    const body = $('kb-body');
    if (S.loading) { body.innerHTML = '<p>Carregando a base de conhecimento…</p>'; return; }
    if (!S.kb && !['admin', 'duv', 'rank', 'resp'].includes(S.tab) && !isCourse()) { body.innerHTML = `<div class="kb-card old"><b>A base de conhecimento ainda não foi importada.</b><br>${isManager() ? 'Abra a aba "Base de conhecimento" e importe os arquivos kb_text.json e kb_img.json.' : 'Peça ao gestor para importar a base.'}${S.err ? `<br><small>${esc(S.err)}</small>` : ''}</div>`; return; }
    if (isCourse()) S.tab = 'quiz';
    doc.body.classList.toggle('gia-course', isCourse());
    if (isCourse()) {
      if (!C.loaded) return esperaCurso(body);
      if (!isOpen()) { body.innerHTML = `<div class="kb-card old"><b>Curso fechado.</b><br>${closedMsg()} </div>`; return; }
      if (!C.prof.course && allowedOps().length === 1) { C.prof.course = allowedOps()[0]; try { F().fbSet(`giaCurso/profile/${me().key}`, C.prof); } catch (_) {} }
      if (!C.prof.course) {
        body.innerHTML = `<div class="kb-card"><b>Qual curso você vai fazer?</b><br><small>Cada equipe faz o seu curso. Escolha o da sua equipe — depois de começar não dá para trocar.</small><div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap">${allowedOps().includes('LM') ? '<button class="btn btn-primary" data-pc="LM">Last Mile (LM)</button>' : ''}${allowedOps().includes('FM') ? '<button class="btn btn-primary" data-pc="FM">First Mile (FM)</button>' : ''}</div></div>`;
        body.querySelectorAll('[data-pc]').forEach((b) => { b.onclick = async () => { C.prof.course = b.dataset.pc; try { await F().fbSet(`giaCurso/profile/${me().key}`, C.prof); } catch (_) {} paint(); }; });
        return;
      }
    }
    ({ ask: renderAsk, study: renderStudy, quiz: renderCurso, rank: renderRank, duv: (b) => global.GIA_DUVIDAS.painel(b), resp: (b) => global.GIA_DUVIDAS.banco(b), admin: renderAdmin }[S.tab] || renderAsk)(body);
  }
  async function render() { const root = $('kb-root'); if (!root) return; if (!S.kb && !S.loading && !isCourse()) { await load(); } paint(); }      // quem é só do curso não baixa a base do SOP
  global.GIA_KB = { _C: C, cursoLoad, startSession, finishSession, render, search, responder, achaRegra, contraRegra, REGRAS, toks, norm, buildIndex, _S: S, ask, load, version: '1.0' };
})(window);
