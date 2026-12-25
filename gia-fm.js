/* G.ia — Módulo FM (First Mile), acesso por Hub, extensão e Reporte Diário.
 * SOMA ao sistema existente: não remove nem reescreve nada. Carregado pelo gia-central.js (ou por <script src="gia-fm.js">).
 * Só leitura do SPX. Dados do FM: romaneio das ondas (LH Trip) + bipagem de BR + dados ao vivo recebidos por postMessage/API. */
(function (global) {
  'use strict';
  if (global.GIA_FM) return;
  const doc = document;
  const CFG_KEY = 'gia_fm_cfg_v1';
  const WAVES = ['AM1', 'AM2', 'PM'];
  const MOD = global.GIA_MODULOS;      // módulos, funções e nomes das telas: gia-modulos.js

  /* ---------------- utilitários ---------------- */
  const $ = (id) => doc.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => Number(v || 0).toLocaleString('pt-BR');
  const noAccent = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const normHub = (s) => noAccent(s).trim().replace(/\s+/g, ' ');                       // nome padrão (sem acento, espaços colapsados)
  const hubKey = (s) => normHub(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'hub';
  const idKey = (s) => noAccent(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  const compact = (s) => String(s || '').toUpperCase().replace(/\s/g, '');
  const dayKey = () => { try { return typeof giaDayKey === 'function' ? giaDayKey() : new Date().toISOString().slice(0, 10); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  const nowIso = () => new Date().toISOString();
  const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Campo_Grande' }) : '—');
  const fmtDur = (ms) => { if (!(ms >= 0)) return '—'; const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const safeLog = (a, b, c) => { try { if (typeof registrarLog === 'function') registrarLog(a, b || '-', c || '', true); } catch (_) {} };
  const user = () => { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  const dbRef = () => { try { return typeof db !== 'undefined' ? db : null; } catch (_) { return null; } };

  function loadCfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (_) { return {}; } }
  function saveCfg(patch) { const c = { ...loadCfg(), ...patch }; try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (_) {} return c; }
  const cfg = () => ({ limitMin: 90, targetMin: 60, syncSec: 0, apiUrl: '', apiHeaders: '', webhook: '', reportPhone: '', extVersion: '', extLink: '', extNotes: '', extUrls: '', ...loadCfg() });

  async function sha256(text) {
    const bytes = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const randHex = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); };
  function tempPassword() {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const a = new Uint8Array(8); crypto.getRandomValues(a);
    return [...a].map((b) => chars[b % chars.length]).join('');
  }

  /* ---------------- Firebase (mesmo projeto do G.ia; login anônimo) ---------------- */
  let fbReady = null;
  /* a tela diz uma pessoa e o banco vê outra conta (ou nenhuma): volta ao login e explica, em vez de seguir sem permissão */
  let vigiando = false;
  function vigiaConta(au) {
    if (vigiando || typeof au.onAuthStateChanged !== 'function') return; vigiando = true;
    au.onAuthStateChanged((us) => {
      const u = user(); if (!u || !u.cloud || (us && !us.isAnonymous)) return;
      try { global.sair(); } catch (_) { return; }
      const m = $('login-error'); if (m) { m.textContent = 'Seu login caiu neste navegador. Entre de novo.'; m.style.display = 'block'; }
    });
  }
  function fb() {
    if (fbReady) return fbReady;
    fbReady = (async () => {
      if (!global.firebase) throw new Error('Firebase indisponível');
      if (!firebase.apps.length) firebase.initializeApp(GIA_FIREBASE_CONFIG);
      /* espera o Firebase restaurar o login guardado, sem prazo, antes de decidir entrar como anônimo.
       * Com prazo de 6 s, PC lento (medido: 20 s) trocava a conta da pessoa por uma anônima. */
      const au0 = firebase.auth(); if (typeof au0.onAuthStateChanged === 'function') await new Promise((res) => { let off = null, foi = false; off = au0.onAuthStateChanged(() => { if (foi) return; foi = true; setTimeout(() => { try { off(); } catch (_) {} }, 0); res(); }); });
      vigiaConta(au0);
      if (!firebase.auth().currentUser) await firebase.auth().signInAnonymously();
      return firebase.database();
    })().catch((e) => { fbReady = null; throw e; });
    return fbReady;
  }
  /* marca no erro o que estava sendo feito (só o nome da área, nunca o OPS), para a mensagem dizer onde o banco recusou */
  const comEtapa = (oque, path) => (e) => { try { e.etapa = `${oque} ${String(path).split('/')[0]}`; } catch (_) {} throw e; };
  async function fbGet(path) { const d = await fb(); return (await d.ref(path).once('value').catch(comEtapa('ler', path))).val(); }
  async function fbSet(path, value) { const d = await fb(); await d.ref(path).set(value).catch(comEtapa('gravar', path)); }
  async function fbUpdate(path, value) { const d = await fb(); await d.ref(path).update(value).catch(comEtapa('gravar', path)); }
  /* quando o banco recusa: mostra como ele enxerga a conta de quem está na tela. Só leitura; não mostra e-mail, OPS nem senha */
  async function diagnostico(e) {
    if (!/permission.?denied/i.test(((e && e.code) || '') + ' ' + ((e && e.message) || ''))) return '';
    const tenta = (p) => Promise.race([p.then((v) => ({ v }), () => ({ negado: true })), new Promise((ok) => setTimeout(() => ok({ demorou: true }), 5000))]);
    const diz = (x, f) => (x.negado ? 'leitura negada' : x.demorou ? 'sem resposta' : f(x.v));
    let us = null; try { us = firebase.auth().currentUser; } catch (_) {}
    const dono = us && !us.isAnonymous && await ehDono(us);
    const conta = !us ? 'sem login no banco' : us.isAnonymous ? 'anônima' : dono ? 'e-mail do dono' : 'OPS';
    let perfil = '—', admin = false;
    if (us && !us.isAnonymous) {
      const k = await tenta(fbGet(`giaUid/${us.uid}`));
      if (k.v) { const p = await tenta(fbGet(`giaProfiles/${k.v}`)); admin = !!(p.v && p.v.role === 'ADMIN'); perfil = diz(p, (v) => (v ? roleLabel(v.role) : 'não existe')); } else perfil = diz(k, () => 'não existe');
    }
    const lista = diz(await tenta(fbGet('giaProfiles')), () => 'ok');
    const dica = !us || us.isAnonymous ? 'O login do banco caiu: saia e entre de novo.' : admin ? 'A conta é de administrador, mas a regra do banco recusou.' : 'O banco não reconhece esta conta como administrador.';
    return `${dica} Mande um print desta mensagem. [conta: ${conta} · perfil no banco: ${perfil} · lista de acessos: ${lista} · parou ao ${(e && e.etapa) || '—'}]`;
  }
  async function fbListen(path, cb, erro) { const d = await fb(); d.ref(path).on('value', (s) => cb(s.val()), erro || (() => {})); }

  /* ---------------- Contas reais (Firebase Authentication) ----------------
   * Cada pessoa tem uma conta de e-mail/senha derivada do OPS (ops123 -> ops123@gia.local).
   * giaUid/<uid> = chave do OPS; giaProfiles/<chave> = perfil e permissões (só o ADMIN grava);
   * giaLogin/<chave> = {v} versão da conta (sobe quando a senha é redefinida). */
  const loginEmail = (key, v, dominio) => `${key}${v > 1 ? '.' + v : ''}@${dominio || 'gia.local'}`;
  /* conta feita sozinha pelo auxiliar em curso.html: endereço próprio e cadastro em giaCurso/alunos, nunca em giaProfiles. Só abre o curso */
  const DOMINIO_CURSO = 'curso.gia.local';
  async function secondaryAuth() {
    let app; try { app = firebase.app('gia-sec'); } catch (_) { app = firebase.initializeApp(GIA_FIREBASE_CONFIG, 'gia-sec'); }
    return app.auth();
  }
  /* cria a conta sem derrubar o login do admin; se o e-mail já existe, sobe a versão */
  async function createAuthUser(key, startV, password, dominio) {
    const a = await secondaryAuth(); let v = startV || 1, last = null;
    for (let i = 0; i < 12; i += 1, v += 1) {
      try { const cred = await a.createUserWithEmailAndPassword(loginEmail(key, v, dominio), password); const uid = cred.user.uid; try { await a.signOut(); } catch (_) {} return { uid, v }; }
      catch (e) { last = e; if (!e || e.code !== 'auth/email-already-in-use') break; }
    }
    throw last || new Error('Falha ao criar a conta');
  }
  async function provisionAccount(key, password) {
    let cur = 1; try { const l = await fbGet(`giaLogin/${key}`); cur = ((l && l.v) || 0) + 1; } catch (_) {}
    const { uid, v } = await createAuthUser(key, Math.max(1, cur), password);
    await fbSet(`giaUid/${uid}`, key); await fbSet(`giaLogin/${key}`, { v, at: nowIso() });
    return { uid, v };
  }


  /* ---------- identidade visual do login (mantém a animação de fundo; só troca logo e subtítulo) ---------- */
  const LOGO_SVG = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-label="G.ia"><defs><linearGradient id="gialg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a1c44"/><stop offset="1" stop-color="#1d5fb8"/></linearGradient></defs><rect width="100" height="100" rx="22" fill="url(#gialg)"/><path d="M69 69.2A28 28 0 1 1 69 36.8" fill="none" stroke="#fff" stroke-width="11.5" stroke-linecap="butt"/><rect x="47" y="48.5" width="21" height="11" fill="#fff"/><circle cx="70.5" cy="54" r="6.4" fill="#ffb800"/><rect x="66" y="27" width="5" height="9" rx="1.5" fill="#38bdf8"/><rect x="74" y="21" width="5" height="15" rx="1.5" fill="#38bdf8"/><rect x="82" y="14" width="5" height="22" rx="1.5" fill="#ffb800"/></svg>';
  function brandLogin() {
    const box = doc.getElementById('login-logo-box');
    if (box && !box.dataset.gia) { box.dataset.gia = '1'; box.innerHTML = LOGO_SVG; box.style.padding = '0'; box.style.background = 'transparent'; box.style.border = '0'; box.style.boxShadow = 'none'; box.style.overflow = 'hidden'; }
    const sub = doc.querySelector('#login-screen .login-card .sub');
    if (sub && !sub.dataset.gia) { sub.dataset.gia = '1'; sub.textContent = 'Gestão Inteligente · Last Mile & First Mile'; }
    if (sub && /[?&]curso=/.test(global.location.search) && !doc.getElementById('gia-curso-banner')) { const b = doc.createElement('div'); b.id = 'gia-curso-banner'; b.style.cssText = 'margin:8px 0;padding:8px 10px;border-radius:8px;background:rgba(255,184,0,.15);border:1px solid rgba(255,184,0,.5);font-size:13px'; b.innerHTML = '🏆 <b>Curso G.ia</b> — entre com seu OPS e senha. Se ainda não tem acesso, use <b>Solicitar acesso</b> e aguarde a aprovação.'; sub.parentNode.insertBefore(b, sub.nextSibling); }
  }

  /* ---------------- hub e perfil ---------------- */
  const isManager = () => { const u = user(); return !!u && ['ADMIN', 'GESTOR'].includes(String(u.role || '').toUpperCase()); };
  const defaultHub = () => { const d = dbRef(); return (d && d.config && d.config.hubName) || 'LM Hub_MS_Campo Grande'; };
  const myHubName = () => { const u = user(); return (u && u.hubName) || defaultHub(); };
  const myHubKey = () => hubKey(myHubName());
  const st = { hub: '', consolidated: false, hubs: {}, requests: {}, pedidosLidos: {}, pedidosErro: {}, fmState: { loads: {}, scans: {}, notes: '' }, live: { status: 'AGUARDANDO', lastSyncAt: '', error: '' }, ext: {}, timer: null, syncTimer: null, unsub: null, summaries: {} };
  const activeHub = () => st.hub || myHubKey();
  const isCourse = () => String((user() || {}).role || '').toUpperCase() === 'OPERADOR_CURSO';
  /* Outro hub: não vê dados de Campo Grande nem Reportes IA; só sobe romaneio, baixa relatórios, curso e Idioma (pedidos técnicos ficam com o admin) */
  const isExterno = () => String((user() || {}).role || '').toUpperCase() === 'EXTERNO';
  const EXT_VIEWS = MOD.TELAS_EXTERNO;
  const strictViews = () => isCourse() || isExterno();
  const CG_HUBS = ['LM Hub_MS_Campo Grande', 'FM Hub_MS_CampoGrande_02'];
  function allowedViews() {
    const u = user();
    if (isExterno()) return EXT_VIEWS.slice();
    if (isCourse()) return ['view-estudos', ...((u && Array.isArray(u.allowedViews) ? u.allowedViews : []).filter((x) => x !== 'view-fm' && x !== 'ALL' && x !== 'view-estudos'))];
    if (u && String(u.role || '').toUpperCase() === 'ADMIN') return 'ALL';
    if (MOD.porModulo(u)) return MOD.telas(u);
    const a = u && u.allowedViews;
    if (!a || a === 'ALL' || (Array.isArray(a) && a.includes('ALL'))) return 'ALL';
    return MOD.liberado(u) ? MOD.abre(u) : Array.isArray(a) ? a : ['view-fm'];
  }
  const viewAllowed = (alvo) => { const [v, aba] = String(alvo).split('/'); if (aba && !MOD.podeAba(v, aba)) return false; if (MOD.semFM(user()) && MOD.doModuloFM(v)) return false; if (strictViews() || MOD.porModulo(user())) return allowedViews().includes(v); const a = allowedViews(); return a === 'ALL' || a.includes(v) || v === 'view-fm' || v === 'view-fm-ritmo' || v === 'view-radar' || v === 'view-reportes-ia' || v === 'view-estudos'; };

  /* ---------------- CSS ---------------- */
  function injectCss() {
    if ($('gia-fm-css')) return;
    const s = doc.createElement('style'); s.id = 'gia-fm-css';
    s.textContent = `
    /* campos de data/hora legíveis no tema escuro: texto claro e ícone do calendário branco */
    input[type=date],input[type=time],input[type=datetime-local],input[type=month]{color:#e6f1ff;color-scheme:dark}
    input[type=date]::-webkit-calendar-picker-indicator,input[type=time]::-webkit-calendar-picker-indicator,input[type=datetime-local]::-webkit-calendar-picker-indicator,input[type=month]::-webkit-calendar-picker-indicator{opacity:1;cursor:pointer}

    @media (max-width:760px){#gia-fm-tv .tv-top>div:first-child{min-width:0;flex:1}#gia-fm-tv .tv-title{font-size:17px!important;line-height:1.25;overflow-wrap:anywhere}#gia-fm-tv .tv-sub{font-size:12px!important}#gia-fm-tv .tv-clock{font-size:22px!important;flex:none}#gia-fm-tv .tv-x{flex:none}#gia-fm-tv .tv-alerts b{font-size:14px!important}}
    #gia-fm-tv{position:fixed;inset:0;z-index:99999;background:radial-gradient(circle at 20% 0,#13203f,#070b17 70%);color:#e6f1ff;display:flex;flex-direction:column;padding:1.4vh 1.6vw;font-family:inherit;overflow:hidden}
    #gia-fm-tv .tv-top{display:flex;align-items:center;justify-content:space-between;gap:2vw}
    #gia-fm-tv .tv-title{font-size:3.4vh;font-weight:800}#gia-fm-tv .tv-sub{font-size:1.8vh;color:#9fb3d1}
    #gia-fm-tv .tv-clock{font-size:5vh;font-weight:800;margin-left:auto;font-variant-numeric:tabular-nums}
    #gia-fm-tv .tv-x{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:10px;width:4.4vh;height:4.4vh;font-size:2vh;cursor:pointer;opacity:.5}
    #gia-fm-tv .tv-alerts{margin:1vh 0;border-radius:14px;padding:1.1vh 1.4vw;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);font-size:2.3vh;display:flex;gap:1vw;align-items:center;min-height:5vh}
    #gia-fm-tv .tv-alerts .ok{color:#6ee7b7;font-weight:700}
    #gia-fm-tv .tv-alerts.on{background:rgba(239,68,68,.18);border-color:#ef4444;animation:tvp 1.6s ease-in-out infinite}
    #gia-fm-tv .tv-alerts.on div{display:flex;flex-wrap:wrap;gap:.6vh 2vw}#gia-fm-tv .tv-alerts.on span{font-size:3.2vh}
    @keyframes tvp{50%{background:rgba(239,68,68,.34)}}
    #gia-fm-tv .tv-conta:empty{display:none}
    #gia-fm-tv .tv-conta{display:flex;flex-wrap:wrap;align-items:center;gap:.4vh 1.6vw;margin:0 0 1vh;padding:.7vh 1.4vw;border-radius:14px;background:rgba(17,25,46,.78);border:1px solid rgba(255,255,255,.14)}
    #gia-fm-tv .ct-l{display:flex;align-items:center;gap:.8vw;white-space:nowrap}#gia-fm-tv .ct-e small{font-size:max(11px,1.5vh);color:#9fb3d1;margin-right:.4vw}#gia-fm-tv .ct-e b{font-size:max(14px,2.4vh);font-variant-numeric:tabular-nums}
    #gia-fm-tv .ct-l i{font-style:normal;font-weight:800;font-size:max(12px,1.9vh);color:#fbbf24}#gia-fm-tv .ct-l i.ok{color:#34d399}
    #gia-fm-tv .ct-v{font-size:max(12px,2vh);font-weight:700;flex:1;min-width:260px}#gia-fm-tv .ct-v small{color:#fcd34d;font-weight:400}#gia-fm-tv .ct-v small.ok{color:#6ee7b7}
    #gia-fm-tv .tv-body{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,1fr);gap:1.2vw}
    #gia-fm-tv .tv-col{display:flex;flex-direction:column;min-height:0;background:rgba(17,25,46,.78);border:1px solid rgba(255,255,255,.1);border-top:.6vh solid var(--c);border-radius:18px;padding:1.4vh 1vw;backdrop-filter:blur(8px)}
    #gia-fm-tv .tv-s-warn{border-color:#f59e0b;border-top-color:#f59e0b}#gia-fm-tv .tv-s-bad{border-color:#ef4444;border-top-color:#ef4444}
    #gia-fm-tv .tv-col header{display:flex;justify-content:space-between;align-items:center}
    #gia-fm-tv h2{margin:0;font-size:3vh;color:var(--c)}
    #gia-fm-tv .tv-flag{background:#ef4444;color:#fff;border-radius:8px;padding:.3vh .8vw;font-size:1.6vh;font-weight:800}.tv-s-warn .tv-flag{background:#f59e0b;color:#111}
    #gia-fm-tv .tv-big b{display:block;font-size:8.5vh;line-height:1;font-variant-numeric:tabular-nums}
    #gia-fm-tv .tv-big span{font-size:1.9vh;color:#9fb3d1}#gia-fm-tv .neg{color:#fb7185;text-decoration:none;font-weight:800}#gia-fm-tv .pos{color:#6ee7b7;text-decoration:none;font-weight:800}
    #gia-fm-tv .tv-chart{display:flex;align-items:flex-end;gap:.4vw;height:11vh;margin:1vh 0}
    #gia-fm-tv .tv-b{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
    #gia-fm-tv .tv-b i{width:100%;background:var(--c);opacity:.45;border-radius:4px 4px 0 0}#gia-fm-tv .tv-b.now i{opacity:1}
    #gia-fm-tv .tv-b small{font-size:1.3vh;color:#9fb3d1}
    #gia-fm-tv .tv-r{position:relative;display:flex;justify-content:space-between;align-items:center;gap:.6vw;padding:.9vh .7vw;margin-bottom:.6vh;border-radius:10px;background:rgba(255,255,255,.05);overflow:hidden;font-size:2.3vh}
    #gia-fm-tv .tv-r i{position:absolute;left:0;bottom:0;height:.5vh;background:var(--c);opacity:.8}
    #gia-fm-tv .tv-n{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#gia-fm-tv .tv-n em{font-style:normal;font-size:1.5vh;font-weight:800;margin-left:.4vw}
    #gia-fm-tv .tv-v{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}#gia-fm-tv .tv-v small{font-size:1.4vh;color:#9fb3d1;margin-left:.5vw;font-weight:600}
    #gia-fm-tv .tv-warn{background:rgba(245,158,11,.22)}#gia-fm-tv .tv-warn em{color:#fbbf24}
    #gia-fm-tv .tv-bad{background:rgba(239,68,68,.28)}#gia-fm-tv .tv-bad em{color:#fecaca}
    #gia-fm-tv .tv-list{flex:1;min-height:0;overflow-y:auto;margin-top:.4vh;scrollbar-width:thin}
    #gia-fm-tv .tv-empty{color:#9fb3d1;font-size:2vh}
    #gia-fm-tv .tv-chart{position:relative}
    #gia-fm-tv .tv-goal{position:absolute;left:0;right:0;border-top:2px dashed #fde047;z-index:2;pointer-events:none}#gia-fm-tv .tv-goal em{position:absolute;right:0;top:-2.2vh;font-style:normal;font-size:1.4vh;color:#fde047;font-weight:800}
    #gia-fm-tv .tv-end{display:block}
    #gia-fm-tv .tv-alerts:empty{display:none}
    @media (max-width:760px){#gia-fm-tv .tv-body:not(.tv-end){display:block!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch}#gia-fm-tv .tv-col{height:auto!important;max-height:none!important;min-height:0!important;margin-bottom:12px;overflow:visible!important;backdrop-filter:none}#gia-fm-tv .tv-head,#gia-fm-tv .tv-list{flex:none!important;height:auto!important;max-height:none!important;overflow:visible!important}}
    #gia-fm-tv .tv-thanks{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2vh;padding:0 6vw;animation:tvin 1s ease}
    #gia-fm-tv .tv-emoji{font-size:9vh}#gia-fm-tv .tv-thanks h1{margin:0;font-size:9vh;background:linear-gradient(90deg,#38bdf8,#a78bfa,#34d399);-webkit-background-clip:text;background-clip:text;color:transparent}
    #gia-fm-tv .tv-thanks p{margin:0;font-size:3.6vh;max-width:70vw;line-height:1.35;color:#dbeafe}#gia-fm-tv .tv-thanks h3{margin:0;font-size:4vh}
    #gia-fm-tv .tv-kcs{display:flex;gap:2vw;flex-wrap:wrap;justify-content:center}
    #gia-fm-tv .tv-kc{background:rgba(17,25,46,.85);border:1px solid rgba(255,255,255,.12);border-top:.6vh solid var(--c);border-radius:16px;padding:1.6vh 2.4vw;min-width:16vw}
    #gia-fm-tv .tv-kc small{display:block;font-size:2vh;color:#9fb3d1}#gia-fm-tv .tv-kc b{font-size:7vh;color:var(--c);font-variant-numeric:tabular-nums}
    #gia-fm-tv .tv-dur{font-size:2.4vh;color:#9fb3d1}
    @keyframes tvin{from{opacity:0;transform:scale(.96)}}
    @media (orientation:portrait){#gia-fm-tv .tv-body{grid-template-columns:1fr;grid-template-rows:repeat(3,1fr)}#gia-fm-tv .tv-chart{display:none}#gia-fm-tv .tv-big b{font-size:6vh}#gia-fm-tv .tv-r{font-size:1.9vh;padding:.5vh .7vw}}
    #gia-fm-tv .tv-big,#gia-fm-tv .tv-col header,#gia-fm-tv .tv-chart,#gia-fm-tv .tv-head{flex:none}

    .fm-modl{display:flex!important;align-items:center;gap:10px;margin:6px 0!important;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);cursor:pointer}.fm-modl.on{border-color:#38bdf8;background:rgba(56,189,248,.16)}
    .fm-modl input,.fm-abal input{width:20px;height:20px;flex:none;margin:0}.fm-modl small{margin-left:auto;color:var(--text-muted)}.fm-abal{display:flex!important;align-items:center;gap:10px;min-height:36px;margin:0!important}
    #fm-acesso details{margin:10px 0}#fm-acesso summary{cursor:pointer;padding:8px 0;color:#7dd3fc}
    .fm-muda{display:flex;flex-direction:column;gap:4px;margin:10px 0;padding:10px 12px;border-radius:12px;background:rgba(17,25,46,.8);font-size:13px;line-height:1.45}.fm-muda .g{color:#6ee7b7}.fm-muda .p{color:#fca5a5}
    .fm-layout{display:grid;grid-template-columns:200px 1fr;gap:14px;align-items:start}
    .fm-side{display:flex;flex-direction:column;gap:8px;position:sticky;top:8px}
    .fm-tabbtn{display:flex;align-items:center;gap:10px;text-align:left;padding:11px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);backdrop-filter:blur(10px);color:inherit;cursor:pointer;position:relative}
    .fm-tabbtn:hover{background:rgba(255,255,255,.12)}.fm-tabbtn.on{background:linear-gradient(135deg,rgba(56,189,248,.28),rgba(167,139,250,.28));border-color:rgba(125,211,252,.6);box-shadow:0 0 18px rgba(56,189,248,.25)}
    .fm-tabbtn b{font-size:13px}.fm-tabbtn i{margin-left:auto;background:#ef4444;color:#fff;border-radius:999px;font-style:normal;font-size:11px;padding:1px 7px;font-weight:800}
    .fm-main{min-width:0}
    .fm-nbadge{background:#ef4444;color:#fff;border-radius:999px;font-size:10px;padding:1px 6px;font-weight:800;margin-left:4px}
    .fm-glass{background:rgba(17,25,46,.62);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:12px 14px;backdrop-filter:blur(12px);box-shadow:0 6px 24px rgba(0,0,0,.25)}
    .fm-gt{font-weight:700;font-size:13px;display:flex;justify-content:space-between;gap:8px}.fm-gt span{opacity:.5}
    .fm-gridk{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:12px}
    /*visual*/
    .fm-glass{background:linear-gradient(135deg,rgba(255,255,255,.14),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.2);border-radius:20px;padding:14px 16px;backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);box-shadow:0 10px 36px rgba(0,0,0,.32),inset 0 1px 0 rgba(255,255,255,.32)}
    .fm-main{position:relative;border-radius:22px;padding:2px;background:radial-gradient(520px 320px at 12% 0,rgba(56,189,248,.20),transparent 70%),radial-gradient(620px 380px at 92% 85%,rgba(167,139,250,.22),transparent 70%)}
    .fm-svg{display:block;width:100%;height:auto;max-height:340px}
    .fm-gridc2 .fm-glass:last-child .fm-svg{max-height:290px}
    #fm-zv{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:3vh 3vw;background:rgba(6,14,34,.38);backdrop-filter:blur(9px) saturate(130%);-webkit-backdrop-filter:blur(9px) saturate(130%);animation:fmzin .18s ease}
    @keyframes fmzin{from{opacity:0}}
    .fm-zv-card{width:100%;max-width:1500px;height:min(86vh,760px);display:flex;flex-direction:column;border-radius:24px;padding:16px 22px 20px;background:linear-gradient(135deg,rgba(255,255,255,.17),rgba(255,255,255,.05));border:1px solid rgba(255,255,255,.28);box-shadow:0 30px 80px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.4);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);color:#eaf2ff;overflow:hidden}
    .fm-zv-h{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}.fm-zv-h b{font-size:20px}
    .fm-zv-h button{border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;border-radius:12px;width:38px;height:38px;font-size:18px;cursor:pointer}.fm-zv-h button:hover{background:rgba(255,255,255,.25)}
    .fm-zv-b{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
    .fm-zv-b .fm-svg{width:100%;height:100%;max-height:none}
    .fm-zv-b>:not(svg){max-width:100%;max-height:100%}
    .fm-zoom{min-width:0;width:min(1100px,90vw)}
    .fm-modal .box{max-height:94vh;overflow:hidden}
    .fm-extbar{margin:0 0 12px;padding:11px 16px;border-radius:14px;background:linear-gradient(135deg,rgba(239,68,68,.45),rgba(127,29,29,.4));border:1.5px solid #f87171;color:#fff;font-weight:700;font-size:14px;box-shadow:0 0 0 4px rgba(239,68,68,.14),0 0 24px rgba(239,68,68,.35)}
    .fm-glass.fm-zoomable:hover{box-shadow:0 14px 44px rgba(0,0,0,.4),0 0 24px rgba(56,189,248,.22),inset 0 1px 0 rgba(255,255,255,.4)}
    #fm-toasts{position:fixed;top:14px;right:14px;z-index:99990;display:flex;flex-direction:column;gap:14px;width:min(380px,92vw);pointer-events:none}
    .fm-toast{pointer-events:auto;position:relative;color:#eaf2ff;animation:fmtin .35s ease;cursor:pointer}
    @keyframes fmtin{from{opacity:0;transform:translateX(40px)}}
    .fm-toast b{display:block;font-size:15px;margin-bottom:3px}.fm-toast span{font-size:13px;opacity:.92}.fm-toast small{position:absolute;right:12px;top:10px;opacity:.6;font-size:11px}
    .fm-toast.m1{padding:12px 16px 12px 20px;border-radius:18px;background:linear-gradient(135deg,rgba(255,255,255,.18),rgba(255,255,255,.06));border:1px solid rgba(255,255,255,.22);border-left:6px solid #f59e0b;backdrop-filter:blur(16px);box-shadow:0 10px 30px rgba(0,0,0,.4)}
    .fm-toast.m2{padding:15px 16px;border-radius:22px;background:linear-gradient(145deg,rgba(52,211,153,.45),rgba(14,116,144,.38));border:1px solid rgba(255,255,255,.4);backdrop-filter:blur(16px);box-shadow:0 22px 38px rgba(0,0,0,.5),0 0 26px rgba(52,211,153,.4),inset 0 2px 0 rgba(255,255,255,.5);transform:perspective(600px) rotateX(3deg)}
    .fm-toast.m3{padding:15px 16px;border-radius:20px;background:linear-gradient(135deg,rgba(239,68,68,.42),rgba(127,29,29,.34));border:1.5px solid #f87171;backdrop-filter:blur(14px);box-shadow:0 0 0 5px rgba(239,68,68,.15),0 0 32px rgba(239,68,68,.55);animation:fmtin .35s ease,fmtp 1.6s ease-in-out infinite .4s}
    /* No Modo TV: embaixo à direita (não cobre relógio nem ✕), letra para ler de longe, sem desfoque nem pulso (PC de 2 GB). */
    #gia-fm-tv #fm-toasts{top:auto;bottom:2.4vh;right:1.6vw;z-index:5;gap:1.2vh;width:min(31vw,640px)}
    #gia-fm-tv .fm-toast{padding:1.6vh 1.2vw;transform:none;animation:fmtin .35s ease;backdrop-filter:none;-webkit-backdrop-filter:none}
    #gia-fm-tv .fm-toast b{font-size:max(15px,2.3vh);padding-right:4em}#gia-fm-tv .fm-toast span{font-size:max(13px,2vh);opacity:1}#gia-fm-tv .fm-toast small{font-size:max(11px,1.5vh);opacity:.8}
    #gia-fm-tv .fm-toast.m1{background:#3a2c12}#gia-fm-tv .fm-toast.m2{background:linear-gradient(145deg,#12805f,#0c4a5a)}#gia-fm-tv .fm-toast.m3{background:linear-gradient(135deg,#a32a2f,#5c1719)}
    @media (max-width:760px),(orientation:portrait){#gia-fm-tv #fm-toasts{width:min(420px,92vw)}}
    @keyframes fmtp{50%{box-shadow:0 0 0 9px rgba(239,68,68,.25),0 0 44px rgba(239,68,68,.75)}}
    .fm-gk small{display:block;color:var(--text-muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em}.fm-gk b{display:block;font-size:28px;margin:4px 0;color:#38bdf8}.fm-gk span{font-size:12px;color:var(--text-muted)}
    .fm-gk.ok b{color:#10b981}.fm-gk.warn b{color:#f59e0b}
    .fm-gridc{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px}.fm-gridc>*,.fm-gridc2>*{min-width:0}.fm-gridc2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px}
    .fm-zoomable{cursor:zoom-in;transition:transform .15s}.fm-zoomable:hover{transform:translateY(-2px);border-color:rgba(125,211,252,.5)}
    .fm-bars{display:flex;gap:4px;align-items:flex-end;margin-top:8px}.fm-bar{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;text-align:center}
    .fm-bar div{width:100%;border-radius:4px 4px 0 0;min-height:2px}.fm-bar em{font-style:normal;font-size:10px;color:var(--text-muted)}.fm-bar small{font-size:10px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
    .fm-zoom{min-width:min(900px,86vw)}.fm-zoom .fm-bar em{font-size:14px}.fm-zoom .fm-bar small{font-size:13px}
    @media (max-width:820px){.fm-layout{grid-template-columns:1fr}.fm-side{flex-direction:row;overflow:auto;position:static}.fm-tabbtn{white-space:nowrap}}
    .fm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:12px 0}
    .fm-kpi{background:rgba(17,25,46,.9);border:1px solid var(--border);border-radius:14px;padding:14px}
    .fm-kpi small{display:block;color:var(--text-muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em}
    .fm-kpi b{display:block;font-size:26px;margin:4px 0;color:#38bdf8}.fm-kpi.ok b{color:#10b981}.fm-kpi.warn b{color:#eab308}.fm-kpi.bad b{color:#ef4444}
    .fm-kpi span{font-size:12px;color:var(--text-muted)}
    .fm-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}.fm-row .form-control{width:auto;min-width:150px}
    .fm-chip{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid var(--border)}
    .fm-chip.on{background:rgba(16,185,129,.16);color:#10b981;border-color:rgba(16,185,129,.4)}.fm-chip.sync{background:rgba(56,189,248,.14);color:#38bdf8}
    .fm-chip.wait{background:rgba(234,179,8,.14);color:#eab308}.fm-chip.err{background:rgba(239,68,68,.16);color:#ef4444}
    .fm-st-AGUARDANDO{color:#94a3b8}.fm-st-EM_DESCARGA{color:#38bdf8}.fm-st-DIVERGENCIA{color:#ef4444}.fm-st-CONCLUIDO{color:#10b981}
    .fm-late{color:#ef4444;font-weight:800;animation:fmblink 1s infinite}@keyframes fmblink{50%{opacity:.45}}
    .fm-scan{font-size:22px;padding:14px;letter-spacing:.05em}.fm-msg{margin:6px 0;font-weight:700}
    .fm-msg.ok{color:#10b981}.fm-msg.bad{color:#ef4444}.fm-msg.warn{color:#eab308}
    .fm-modal{position:fixed;inset:0;background:rgba(2,6,23,.82);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px}
    .fm-modal .box{background:#0f172a;border:1px solid var(--border);border-radius:16px;padding:22px;max-width:480px;width:100%;max-height:92vh;overflow:auto}
    .fm-modal h3{margin:0 0 12px}.fm-modal label{display:block;font-size:12px;color:var(--text-muted);margin:10px 0 4px}
    .fm-link{background:none;border:0;color:#38bdf8;cursor:pointer;text-decoration:underline;font-size:13px;margin-top:10px}
    .fm-pre{white-space:pre-wrap;background:rgba(6,11,24,.78);border:1px solid var(--border);border-radius:10px;padding:12px;font-size:13px}
    .fm-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
    .fm-scroll{overflow:auto;max-height:420px}`;
    doc.head.appendChild(s);
  }

  /* ---------------- modal simples ---------------- */
  function modal(html, onMount) {
    const m = doc.createElement('div'); m.className = 'fm-modal'; m.innerHTML = `<div class="box">${html}</div>`;
    doc.body.appendChild(m);
    const close = () => m.remove();
    if (onMount) onMount(m, close);
    return { el: m, close };
  }

  /* ================= 1) SOLICITAR ACESSO (tela de login) ================= */
  function webhookPost(payload) {
    const url = cfg().webhook; if (!url) return Promise.resolve(false);
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), mode: 'no-cors' }).then(() => true).catch(() => false);
  }
  const waLink = (phone, text) => { const p = String(phone || '').replace(/\D/g, ''); const full = p.length <= 11 ? `55${p}` : p; return `https://wa.me/${full}?text=${encodeURIComponent(text)}`; };

  async function registerHub(name) {
    const clean = normHub(name), key = hubKey(clean);
    const d = dbRef();
    if (d) { d.hubs = d.hubs || {}; if (!d.hubs[key]) d.hubs[key] = { key, name: clean }; }
    try { const cur = await fbGet(`giaAccess/hubs/${key}`); if (!cur) await fbSet(`giaAccess/hubs/${key}`, { key, name: clean, createdAt: nowIso() }); else return { key, name: cur.name || clean }; } catch (_) { /* quem pede acesso não cria hub; o admin cria ao aprovar */ }
    return { key, name: clean };
  }

  const protocolo = (id) => String(id || '').slice(-6).toUpperCase();
  /* grava um pedido feito na tela de login. Só devolve null (deu certo) depois que o banco confirma; senão devolve o motivo.
   * Sem internet o Firebase fica esperando sem dar erro: avisa a pessoa para não fechar a tela. */
  async function gravarPedido(path, dados, msg, btn) {
    btn.disabled = true; msg.className = 'fm-msg warn'; msg.textContent = 'Enviando…';
    const lento = setTimeout(() => { msg.textContent = 'A internet está lenta e o pedido ainda NÃO foi enviado. Não feche esta tela.'; }, 8000);
    try { await fbSet(path, dados); return null; }
    catch (e) {
      const codigo = String((e && (e.code || e.message)) || 'erro');
      const motivo = /permission.?denied/i.test(codigo) ? 'O banco recusou o pedido.' : /network/i.test(codigo) ? 'Sem internet agora.' : 'O banco não respondeu como deveria.';
      msg.className = 'fm-msg bad'; btn.disabled = false;
      return { codigo, texto: `O pedido NÃO foi enviado. ${motivo} Toque de novo para tentar outra vez. (${codigo})` };
    } finally { clearTimeout(lento); }
  }

  function openRequestAccess() {
    const reqId = `req_${Date.now()}_${randHex(3)}`;      // o mesmo em toda tentativa: tentar de novo não duplica o pedido
    const hubs = Object.values(st.hubs || {}), d = dbRef();
    if (d && d.hubs) Object.values(d.hubs).forEach((h) => { if (!hubs.some((x) => x.key === h.key)) hubs.push(h); });
    modal(`<h3>Solicitar acesso</h3>
      <label>Nome completo</label><input id="fm-rq-nome" class="form-control">
      <label>Cargo</label><select id="fm-rq-cargo" class="form-control">${MOD.CARGOS.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <label>Hub / Local / Unidade</label>
      <select id="fm-rq-hubsel" class="form-control"><option value="">— escolher hub —</option>${CG_HUBS.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}${hubs.filter((h) => !CG_HUBS.some((n) => normHub(n).toLowerCase() === normHub(h.name).toLowerCase())).map((h) => `<option value="${esc(h.name)}">${esc(h.name)}</option>`).join('')}<option value="__novo">Outro hub (digitar o nome)</option></select>
      <input id="fm-rq-hubnew" class="form-control" placeholder="Nome do seu hub (ex.: LM Hub_MS_Dourados)" style="display:none;margin-top:6px">
      <small id="fm-rq-hubinfo" style="display:none;color:var(--text-muted)">Acesso de outro hub: sem dados de Campo Grande; você poderá subir romaneio, baixar relatórios, ver o curso e trocar o idioma.</small>
      <label>WhatsApp (com DDD)</label><input id="fm-rq-wpp" class="form-control" placeholder="67999999999">
      <label>Matrícula / OPS</label><input id="fm-rq-ops" class="form-control" placeholder="ops12345">
      <label>Em qual operação você trabalha?</label><select id="fm-rq-opsx" class="form-control"><option value="">— escolha —</option><option value="LM">LM (Last Mile)</option><option value="FM">FM (First Mile)</option><option value="LM,FM">LM e FM (os dois)</option></select>
      <div id="fm-rq-msg" class="fm-msg"></div>
      <div class="fm-row"><button class="btn btn-primary" id="fm-rq-send">Enviar solicitação</button><button class="btn btn-secondary" id="fm-rq-cancel">Cancelar</button></div>`,
    (m, close) => {
      m.querySelector('#fm-rq-hubsel').onchange = (e) => { const novo = e.target.value === '__novo'; m.querySelector('#fm-rq-hubnew').style.display = novo ? 'block' : 'none'; m.querySelector('#fm-rq-hubinfo').style.display = novo ? 'block' : 'none'; };
      m.querySelector('#fm-rq-cancel').onclick = close;
      m.querySelector('#fm-rq-send').onclick = async () => {
        const g = (id) => m.querySelector(id).value.trim();
        const sel = g('#fm-rq-hubsel'); const hubName = sel === '__novo' ? g('#fm-rq-hubnew') : sel;
        const msg = m.querySelector('#fm-rq-msg');
        const wpp = g('#fm-rq-wpp').replace(/\D/g, '');
        if (!g('#fm-rq-nome') || !hubName || wpp.length < 10 || !g('#fm-rq-ops') || !g('#fm-rq-opsx')) { msg.className = 'fm-msg bad'; msg.textContent = 'Preencha nome, hub, WhatsApp com DDD, matrícula e a operação (LM ou FM).'; return; }
        msg.className = 'fm-msg warn'; msg.textContent = 'Enviando…';
        /* só monta o nome do hub; quem cria o hub no banco é o admin, ao aprovar */
        const chave = hubKey(hubName), hub = { key: chave, name: ((st.hubs || {})[chave] || {}).name || normHub(hubName) };
        const req = { id: reqId, nome: g('#fm-rq-nome'), cargo: g('#fm-rq-cargo'), hubKey: hub.key, hubName: hub.name, whatsapp: wpp, ops: g('#fm-rq-ops'), opsAccess: g('#fm-rq-opsx'), externo: !CG_HUBS.some((n) => normHub(n).toLowerCase() === normHub(hubName).toLowerCase()), status: 'PENDENTE', createdAt: nowIso() };
        const avisar = (texto) => `<a class="btn btn-success" target="_blank" rel="noopener" href="${esc(`https://wa.me/?text=${encodeURIComponent(texto)}`)}">Avisar o administrador no WhatsApp</a>`;
        const erro = await gravarPedido(`giaAccess/requests/${reqId}`, req, msg, m.querySelector('#fm-rq-send'));
        if (erro) {      // o formulário continua preenchido para tentar de novo
          msg.innerHTML = `${esc(erro.texto)}<div class="fm-row">${avisar(`Tentei pedir acesso ao G.ia (${req.hubName}) e o pedido NÃO foi enviado. Nome: ${req.nome}. OPS: ${req.ops}. Erro: ${erro.codigo}.`)}</div>`;
          return;
        }
        webhookPost({ type: 'ACCESS_REQUEST', ...req });
        safeLog('ACCESS_REQUEST', req.ops, `Solicitação de acesso: ${req.nome} (${req.hubName})`);
        const prot = protocolo(reqId);
        m.querySelector('.box').innerHTML = `<h3>Solicitação enviada</h3><p>Protocolo: <b>${esc(prot)}</b><br>Status: <b>PENDENTE</b>. O pedido já está na lista do administrador, que vai liberar seu acesso e mandar o login e a senha provisória no seu WhatsApp.</p>
          <div class="fm-row">${avisar(`Pedi acesso ao G.ia (${req.hubName}). Nome: ${req.nome}. OPS: ${req.ops}. Protocolo: ${prot}.`)}<button class="btn btn-secondary" id="fm-rq-ok">Fechar</button></div>`;
        m.querySelector('#fm-rq-ok').onclick = close;
      };
    });
  }

  function addLoginLink() {
    const card = doc.querySelector('#login-screen .login-card');
    if (!card || $('fm-login-req')) return;
    const b = doc.createElement('button'); b.id = 'fm-login-req'; b.className = 'fm-link'; b.type = 'button'; b.textContent = 'Solicitar acesso';
    b.onclick = openRequestAccess; card.appendChild(b);
    if (!$('fm-login-forgot')) { const f = doc.createElement('button'); f.id = 'fm-login-forgot'; f.className = 'fm-link'; f.type = 'button'; f.textContent = 'Esqueci a senha'; f.onclick = openForgot; card.appendChild(f); }
    fbListen('giaAccess/hubs', (v) => { st.hubs = v || {}; }).catch(() => {});
  }

  /* ================= 2) LOGIN NA NUVEM, SENHA PROVISÓRIA ================= */
  function startSession(u) {
    try { currentUser = u; } catch (_) {}
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(u)); } catch (_) {}
    safeLog('LOGIN', '-', `Acesso ao painel G.ia (${u.role} · ${u.hubName || ''})`);
    iniciarApp();
    if (String(u.role || '').toUpperCase() === 'EXTERNO') setTimeout(() => { try { global.openView('view-romaneio'); } catch (_) {} }, 600);
  }
  function askNewPassword(record, done, provisoria) {
    modal(`<h3>Crie sua senha definitiva</h3><p style="color:var(--text-muted);font-size:13px">Você entrou com uma senha provisória. Defina uma senha nova para continuar.</p>
      <label>Nova senha (mín. 6 caracteres)</label><input type="password" id="fm-np1" class="form-control">
      <label>Repetir senha</label><input type="password" id="fm-np2" class="form-control">
      <div id="fm-np-msg" class="fm-msg bad"></div><button class="btn btn-primary" id="fm-np-ok">Salvar e entrar</button>`,
    (m, close) => {
      m.querySelector('#fm-np-ok').onclick = async () => {
        const a = m.querySelector('#fm-np1').value, b = m.querySelector('#fm-np2').value, msg = m.querySelector('#fm-np-msg');
        if (a.length < 6) { msg.textContent = 'A senha precisa ter ao menos 6 caracteres.'; return; }
        if (a !== b) { msg.textContent = 'As senhas não conferem.'; return; }
        const btn = m.querySelector('#fm-np-ok'); btn.disabled = true; msg.textContent = 'Salvando…';
        const user = firebase.auth().currentUser;
        if (!user) { btn.disabled = false; msg.textContent = 'Sua sessão caiu. Entre de novo com a senha provisória.'; return; }
        try {
          /* entra de novo com a senha provisória antes de trocar (o Firebase recusa a troca se o login não for recente) */
          if (provisoria && user.email) { try { await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, provisoria)); } catch (_) {} }
          await user.updatePassword(a);
        } catch (e) {
          btn.disabled = false; const c = (e && e.code) || '';
          msg.textContent = c === 'auth/requires-recent-login' ? 'Sua sessão expirou. Saia e entre de novo com a senha provisória.'
            : /weak-password|password-does-not-meet/.test(c) ? 'Senha fraca: use 8 ou mais caracteres, com letras e números.'
            : c === 'auth/network-request-failed' ? 'Sem internet agora. Tente de novo.'
            : 'Não foi possível salvar a senha (' + (c || 'erro') + '). Envie este código ao administrador.';
          return;
        }
        /* a senha já foi trocada: marca no perfil; se a regra do banco não deixar, marca num lugar que todo usuário logado pode gravar */
        try { await fbUpdate(`giaProfiles/${idKey(record.id)}`, { mustChangePassword: false, passChangedAt: nowIso() }); }
        catch (_) { try { await firebase.database().ref(`giaFm/senhaTrocada/${user.uid}`).set({ at: nowIso(), id: String(record.id || '') }); } catch (_) {} }
        safeLog('SENHA_DEFINITIVA', record.id, 'Senha definitiva criada no primeiro acesso');
        close(); done();
      };
    });
  }
  /* dono do sistema: controle total. Só vale depois que o Firebase confere e-mail e senha; aqui fica só o resumo do e-mail, não o e-mail. */
  const DONO = '31e230480bcc06b8359d520908f93126778c33b4220e107955fc04e17cbe3611';
  async function ehDono(us) { try { return !!(us && us.email) && (await sha256(us.email.trim().toLowerCase())) === DONO; } catch (_) { return false; } }
  async function cloudLogin(u, p) {
    const isMail = /@/.test(u); const key = idKey(u); await fb();
    let v = 1; if (!isMail) { try { const l = await fbGet(`giaLogin/${key}`); v = (l && l.v) || 1; } catch (_) {} }
    /* o admin pode entrar com o e-mail real; as demais pessoas entram com o OPS */
    let cred; try { cred = await firebase.auth().signInWithEmailAndPassword(isMail ? u.trim() : loginEmail(key, v), p); } catch (_) { return null; }
    let rec = null;
    try { const k = await fbGet(`giaUid/${cred.user.uid}`); if (k) rec = await fbGet(`giaProfiles/${k}`); } catch (_) {}
    if (await ehDono(cred.user)) rec = { id: 'giovani', name: 'Giovani Rezende', hubName: defaultHub(), hubKey: hubKey(defaultHub()), ...(rec || {}), role: 'ADMIN', allowedViews: 'ALL', hubScope: 'ALL', opsAccess: '', active: true };
    if (!rec || rec.active === false) { try { await firebase.auth().signOut(); } catch (_) {} fbReady = null; return null; }
    return rec;
  }
  function hookLogin() {
    const orig = global.fazerLogin;
    if (typeof orig !== 'function' || orig.__fm) return;
    const wrapped = function () {
      const uEl = $('login-user'), pEl = $('login-pass');
      const u = ((uEl && uEl.value) || '').trim(), p = ((pEl && pEl.value) || '').trim();
      if (!u || !p) return orig.apply(this, arguments);
      const self = this, args = arguments;
      cloudLogin(u, p).then((rec) => {
        if (!rec) return orig.apply(self, args);
        const go = () => startSession({ id: rec.id, name: rec.name, role: rec.role, hubName: rec.hubName, hubKey: rec.hubKey, allowedViews: rec.allowedViews || ['view-fm'], ...(rec.acesso ? { acesso: rec.acesso } : {}), opsAccess: rec.opsAccess || '', hubScope: rec.hubScope || 'HUB', cloud: true });
        if (rec.mustChangePassword !== true) return go();
        const uid = firebase.auth().currentUser && firebase.auth().currentUser.uid;
        firebase.database().ref(`giaFm/senhaTrocada/${uid}`).once('value').then((sn) => { if (sn.exists()) go(); else askNewPassword(rec, go, p); }).catch(() => askNewPassword(rec, go, p));
      }).catch(() => orig.apply(self, args));
    };
    wrapped.__fm = true; global.fazerLogin = wrapped;
    /* ao sair do sistema, encerra também a sessão do Firebase */
    doc.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('button, a'); if (!b) return;
      const t = (b.textContent || '').trim().toLowerCase(), oc = String(b.getAttribute('onclick') || '').toLowerCase();
      if (/^(🚪\s*)?(sair|logout|encerrar sess)/.test(t) || /logout|sair\(/.test(oc)) setTimeout(() => { try { firebase.auth().signOut(); fbReady = null; } catch (_) {} }, 400);
    }, true);
  }

  /* ================= 3) MENU, VIEWS, ESCOPO POR PERFIL ================= */
  function sectionHtml() {
    return `
    <section id="view-fm" class="view-section"><div id="fm-root"></div></section>
    <section id="view-fm-ritmo" class="view-section"><div id="fm-ritmo-root"></div></section>
    <section id="view-estudos" class="view-section"><div id="kb-root"></div></section>
    <section id="view-reporte-diario" class="view-section"><div id="fm-report-root"></div></section>
    <section id="view-fm-extensao" class="view-section"><div id="fm-ext-root"></div></section>`;
  }
  function injectViews() {
    if ($('view-fm')) return;
    const holder = doc.querySelector('.content-scroll') || ($('view-recebimento') && $('view-recebimento').parentElement);
    if (!holder) return;
    holder.insertAdjacentHTML('beforeend', sectionHtml());
  }
  const fmAba = (t) => (FM_TABS.some((x) => x[0] === t) && MOD.podeAba('view-fm', t) ? t : (FM_TABS.find((x) => MOD.podeAba('view-fm', x[0])) || FM_TABS[0])[0]);      // aba pedida ou a primeira que a pessoa tem
  global.giaFmTab = (t) => { try { st.ops.tab = t; } catch (_) {} };
  function injectMenu() {
    if ($('fm-nav-group')) return;
    const firstGroup = doc.querySelector('.nav-group');
    if (!firstGroup) return;
    const g = doc.createElement('div'); g.className = 'nav-group'; g.id = 'fm-nav-group';
    g.innerHTML = `<button class="nav-parent active" onclick="toggleSub(this)"><span>🚚 FM (First Mile)</span><span>▾</span></button>
      <div class="nav-sub">
        ${FM_TABS.map((t) => `<button class="nav-item" data-fm-view="view-fm" data-fm-tabnav="${t[0]}" onclick="giaFmTab('${t[0]}');openView('view-fm','FM / ${t[1].replace(/&/g, '&amp;')}',this)">${t[1]}</button>`).join('\n        ')}
        <button class="nav-item" data-fm-view="view-fm-ritmo" onclick="openView('view-fm-ritmo','FM / Ritmo',this)">Ritmo (Recebimento &amp; Carregamento)</button>
        <button class="nav-item" data-fm-view="view-estudos" onclick="openView('view-estudos','Estudos &amp; Assistente G.ia',this)">🧠 Estudos &amp; Assistente</button>
        <button class="nav-item" data-fm-view="view-reporte-diario" onclick="openView('view-reporte-diario','FM / Reporte Diário',this)">Reporte Diário</button>
        <button class="nav-item" data-fm-view="view-fm-extensao" onclick="openView('view-fm-extensao','FM / Extensão & Instruções',this)">Extensão &amp; Instruções</button>
      </div>`;
    firstGroup.parentElement.insertBefore(g, firstGroup);
  }
  function applyScope() {
    const a = allowedViews(), chip = $('current-user-label');
    if (MOD.porModulo(user()) && !strictViews()) {
      if (chip) chip.textContent = `${user().name} [${MOD.nomeFuncao(user()) || roleLabel(user().role)}]`;
      doc.querySelectorAll('.nav-item').forEach((b) => { if (b.id !== 'menu-users-btn') b.style.display = ''; });      // limpa o que sobrou de quem usou este PC antes
      const ub = $('menu-users-btn'); if (ub) ub.style.display = user().role === 'ADMIN' ? '' : 'none';
      MOD.esconder(a); return;
    }
    doc.querySelectorAll('.nav-item').forEach((b) => {
      const m = /openView\('([^']+)'/.exec(b.getAttribute('onclick') || '');
      const v = b.dataset.fmView || (m && m[1]);
      b.style.display = strictViews() ? (v && allowedViews().includes(v) ? '' : 'none') : (!v || viewAllowed(v) ? '' : 'none');
    });
    doc.querySelectorAll('.nav-group').forEach((g) => {
      const visible = [...g.querySelectorAll('.nav-item')].some((b) => b.style.display !== 'none');
      g.style.display = visible ? '' : 'none';
    });
    const usersBtn = $('menu-users-btn'); // controle de acessos só para ADMIN (regra existente do sistema)
    if (usersBtn && user() && user().role !== 'ADMIN') usersBtn.style.display = 'none';
    MOD.esconder(a === 'ALL' && !MOD.semFM(user()) ? 'ALL' : MOD.abre(user()));
    if (isExterno()) doc.querySelectorAll('.sidebar button, .sidebar .nav-item').forEach((b) => { const t = b.getAttribute('onclick') || '', v = b.dataset.fmView || ((/openView\('([^']+)'/.exec(t) || [])[1]); if (v && !EXT_VIEWS.includes(v)) b.style.display = 'none'; });
    if (isCourse() && allowedViews().length === 1) doc.querySelectorAll('button, .badge, .chip, span, div').forEach((e) => { if (e.children.length > 1) return; const t = (e.textContent || '').trim(); if (/^(Modo Operador|Sincronizar$|Raio:)/.test(t) || /^Unidade Ativa/i.test(t)) e.style.display = 'none'; });
    if (isCourse() && allowedViews().length === 1) doc.querySelectorAll('.sidebar button, .sidebar .nav-item, header button').forEach((b) => { const t = b.getAttribute('onclick') || ''; if (/openView\(/.test(t) && !/view-estudos/.test(t)) b.style.display = 'none'; });
  }
  /* adiciona o perfil "Auxiliar de Logística (somente curso)" em qualquer seletor de perfil do cadastro de usuários */
  function addCourseRole() {
    try {
      if (!user() || String(user().role || '').toUpperCase() !== 'ADMIN') return;
      doc.querySelectorAll('select').forEach((sel) => {
        const vals = [...sel.options].map((o) => String(o.value || o.text).toUpperCase());
        if (vals.includes('GESTOR') && vals.includes('ADMIN') && !vals.includes('OPERADOR_CURSO')) { const o = doc.createElement('option'); o.value = 'OPERADOR_CURSO'; o.textContent = 'Auxiliar de Logística (somente curso)'; sel.appendChild(o); }
      });
    } catch (_) {}
  }
  setInterval(addCourseRole, 1500);
  function hookOpenView() {
    const prev = global.openView;
    if (typeof prev !== 'function' || prev.__fm) return;
    const wrapped = function (viewId) {
      if (viewId && !viewAllowed(viewId)) return;
      const r = prev.apply(this, arguments);
      try {
        if (viewId === 'view-fm') fmRender();
        if (viewId === 'view-fm-ritmo') ritmoRender();
        if (viewId === 'view-estudos' && global.GIA_KB) global.GIA_KB.render();
        if (viewId === 'view-reporte-diario') reportRender();
        if (viewId === 'view-fm-extensao') extRender();
        if (viewId === 'view-usuarios') accessPanelRender();
      } catch (e) { console.warn('[GIA-FM]', e); }
      return r;
    };
    wrapped.__fm = true; global.openView = wrapped;
  }
  function hookIniciarApp() {
    const prev = global.iniciarApp;
    if (typeof prev !== 'function' || prev.__fm) return;
    const wrapped = function () {
      const r = prev.apply(this, arguments);
      try {
        injectCss(); injectViews(); injectMenu(); applyScope();
        st.hub = ''; st.consolidated = false;
        bindHubState();
        if (/[?&]curso=/.test(global.location.search) && !isCourse()) { global.openView('view-estudos', 'Estudos', doc.querySelector('[data-fm-view="view-estudos"]')); if (global.GIA_KB && global.GIA_KB._S) global.GIA_KB._S.tab = 'quiz'; return r; }
        if (isCourse()) { global.openView('view-estudos', 'Estudos', doc.querySelector('[data-fm-view="view-estudos"]')); return r; }
        if (MOD.porModulo(user()) || MOD.semFM(user())) { MOD.abrirInicio(user()); return r; }
        const btn = doc.querySelector('[data-fm-view="view-fm"]');
        global.openView('view-fm', 'FM / First Mile', btn);
      } catch (e) { console.warn('[GIA-FM] iniciarApp', e); }
      return r;
    };
    wrapped.__fm = true; global.iniciarApp = wrapped;
  }

  /* ================= 4) FM: dados, bipagem, KPIs ================= */
  const statePath = () => `giaFm/${activeHub()}/${dayKey()}`;
  /* lista de pedidos do admin: se a leitura cair, a tela diz, em vez de mostrar lista velha ou "0 pendente" */
  function ouvirPedidos(so) {
    [['requests', 'giaAccess/requests'], ['resets', 'giaAccess/resets']].filter(([nome]) => !so || so.includes(nome)).forEach(([nome, path]) => {
      const falhou = (e) => { st.pedidosErro[nome] = String((e && (e.code || e.message)) || 'erro'); accessPanelRender(); };
      fbListen(path, (v) => { st[nome] = v || {}; st.pedidosLidos[nome] = true; delete st.pedidosErro[nome]; accessPanelRender(); }, falhou).catch(falhou);
    });
  }
  function bindHubState() {
    if (st.unsub) { try { st.unsub(); } catch (_) {} st.unsub = null; }
    const path = statePath();
    fb().then((d) => {
      const ref = d.ref(path);
      const h = ref.on('value', (s) => {
        const v = s.val() || {};
        st.fmState = { loads: v.loads || {}, scans: v.scans || {}, notes: v.notes || '', live: v.live || null };
        if (v.live && v.live.lastSyncAt) st.live = { ...st.live, ...v.live };
        const vf = $('view-fm'); if (vf && vf.offsetParent !== null && !st.consolidated) fmRender(true);
      });
      st.unsub = () => ref.off('value', h);
    }).catch(() => setLive('ERRO', 'Sem conexão com o banco'));
    fbListen('giaAccess/hubs', (v) => { st.hubs = v || {}; }).catch(() => {});
    if ((user() || {}).role === 'ADMIN') {
      ouvirPedidos();
    }
    fbListen('giaAccess/ext', (v) => { st.ext = v || {}; }).catch(() => {});
  }
  function saveFm(patch) {
    return fbUpdate(statePath(), patch).catch(() => { setLive('ERRO', 'Falha ao gravar no banco'); });
  }

  /* LHs previstas = romaneio das ondas (db.pacotes agrupado por lhTrip) */
  function plannedLoads() {
    const d = dbRef(); const out = {};
    const today = dayKey();
    ((d && d.pacotes) || []).forEach((p) => {
      const lh = String(p.lhTrip || '').trim(); if (!lh) return;
      const wave = p.turno || '';
      const od = d.turnos && d.turnos[wave] && d.turnos[wave].operationDay;     // só romaneio do dia de hoje (não mistura arquivo de outro dia)
      if (od && String(od).slice(0, 10) !== today) return;
      const key = `${wave}|${lh}`;
      const e = out[key] || (out[key] = { key, lh, wave, hub: p.destino || p.cidade || '', dock: '', expected: 0 });
      e.expected += 1;
    });
    return out;
  }
  const lhKey = (s) => String(s).replace(/[.#$\[\]\/]/g, '_');
  function brIndex() {
    const d = dbRef(); const map = new Map();
    ((d && d.pacotes) || []).forEach((p) => { const br = compact(p.spxTn); if (br) map.set(br, p); });
    return map;
  }
  function buildLoads() {
    const planned = plannedLoads(), over = st.fmState.loads || {}, scans = st.fmState.scans || {};
    const received = {}, wrong = {};
    Object.values(scans).forEach((s) => {
      if (s.type === 'OK' || s.type === 'DIV_LH' || s.type === 'DIV_ONDA') { const k = lhKey(s.lhKey || ''); received[k] = (received[k] || 0) + 1; if (s.type !== 'OK') wrong[k] = (wrong[k] || 0) + 1; }
    });
    const loads = {};
    Object.values(planned).forEach((p) => { loads[lhKey(p.key)] = { ...p }; });
    Object.entries(over).forEach(([k, o]) => { loads[k] = { ...(loads[k] || { key: o.key || k, lh: o.lh || k, wave: o.wave || '', hub: o.hub || '', dock: '', expected: 0 }), ...o }; });
    const list = Object.entries(loads).map(([k, l]) => {
      const rec = Math.max(Number(l.received || 0), received[k] || 0);
      const exp = Number(l.expected || 0);
      let status = l.status || '';
      if (!status) status = l.endedAt ? 'CONCLUIDO' : (l.startedAt || rec > 0 ? 'EM_DESCARGA' : 'AGUARDANDO');
      if ((rec > exp && exp > 0) || wrong[k] || (l.endedAt && rec < exp)) status = 'DIVERGENCIA';
      if (l.endedAt && rec >= exp && !wrong[k]) status = 'CONCLUIDO';
      return { ...l, k, rec, exp, status, wrong: wrong[k] || 0 };
    });
    list.sort((a, b) => WAVES.indexOf(a.wave) - WAVES.indexOf(b.wave) || String(a.lh).localeCompare(String(b.lh)));
    return list;
  }
  /* Sem romaneio importado, os cartões de conferência vêm da descarga lida no SPX (só hoje, só o FM selecionado). */
  function fmSpxKpis(base, cons) {
    try {
      const d = !cons && st.ops && st.ops.data, hv = d && d.handovers;
      if (!hv || base.totalLh > 0) return base;
      const day = hv.items || [];
      const durs = day.filter((x) => x.st === 3 && x.end > x.at && x.at > 0).map((x) => x.end - x.at);
      return { ...base, spx: true, totalLh: hv.drivers || 0, doneLh: (hv.drivers || 0) - (hv.open || 0), exp: hv.qty || 0, rec: hv.recv || 0, going: hv.open || 0, div: 0, missing: hv.hold || 0, avg: durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null };
    } catch (_) { return base; }
  }
  function kpis(list) {
    const c = cfg();
    const totalLh = list.length, doneLh = list.filter((l) => l.status === 'CONCLUIDO').length;
    const exp = list.reduce((s, l) => s + l.exp, 0), rec = list.reduce((s, l) => s + l.rec, 0);
    const going = list.filter((l) => l.status === 'EM_DESCARGA').length;
    const div = list.reduce((s, l) => s + l.wrong + Math.max(0, l.rec - l.exp > 0 && l.exp ? l.rec - l.exp : 0), 0)
      + Object.values(st.fmState.scans || {}).filter((s) => ['SEM_VINCULO', 'DUPLICADO'].includes(s.type)).length;
    const missing = list.filter((l) => l.endedAt).reduce((s, l) => s + Math.max(0, l.exp - l.rec), 0);
    const durs = list.filter((l) => l.startedAt && l.endedAt).map((l) => Date.parse(l.endedAt) - Date.parse(l.startedAt)).filter((x) => x > 0);
    const avg = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null;
    return { totalLh, doneLh, exp, rec, going, div, missing, avg, target: c.targetMin };
  }

  function setLive(status, error) {
    st.live = { ...st.live, status, error: error || '' };
    if (status === 'ONLINE') st.live.lastSyncAt = nowIso();
    const chip = $('fm-live-chip'); if (chip) paintLive();
  }
  function paintLive() {
    const chip = $('fm-live-chip'); if (!chip) return;
    const cls = { ONLINE: 'on', SINCRONIZANDO: 'sync', AGUARDANDO: 'wait', ERRO: 'err' }[st.live.status] || 'wait';
    chip.className = `fm-chip ${cls}`;
    chip.textContent = { ONLINE: 'Online', SINCRONIZANDO: 'Sincronizando', AGUARDANDO: 'Aguardando', ERRO: 'Erro' }[st.live.status] || st.live.status;
    chip.title = st.live.error || '';
    const l = $('fm-live-last'); if (l) l.textContent = st.live.lastSyncAt ? `última atualização ${hhmm(st.live.lastSyncAt)}` : 'sem atualização ainda';
  }

  /* camada de ingestão ao vivo: aceita {loads:[{lh,hub,wave,dock,expected,received,status,startedAt,endedAt}]} */
  function fmIngestLiveData(payload) {
    const arr = Array.isArray(payload) ? payload : (payload && (payload.loads || payload.list || payload.data)) || [];
    if (!Array.isArray(arr) || !arr.length) { setLive('AGUARDANDO', 'Fonte sem cargas'); return 0; }
    const patch = {};
    arr.forEach((x) => {
      const lh = String(x.lh || x.lhTrip || x.trip || x.id || '').trim(); if (!lh) return;
      const wave = String(x.wave || x.onda || x.turno || '').toUpperCase();
      const key = lhKey(`${wave}|${lh}`);
      const o = { key: `${wave}|${lh}`, lh, wave, hub: x.hub || x.origin || '', dock: x.dock || x.doca || '' };
      if (x.expected != null || x.previsto != null) o.expected = Number(x.expected ?? x.previsto);
      if (x.received != null || x.recebido != null) o.received = Number(x.received ?? x.recebido);
      ['status', 'startedAt', 'endedAt'].forEach((f) => { if (x[f]) o[f] = x[f]; });
      patch[`loads/${key}`] = o;
    });
    if (!Object.keys(patch).length) return 0;
    patch.live = { status: 'ONLINE', lastSyncAt: nowIso() };
    saveFm(patch); setLive('ONLINE');
    return Object.keys(patch).length - 1;
  }
  async function fmSyncApi() {
    const c = cfg(); setLive('SINCRONIZANDO');
    global.postMessage({ source: 'GIA_WEB_APP', type: 'REQUEST_FM_DATA', hub: activeHub() }, '*');       // extensão/ponte
    if (!c.apiUrl) { setTimeout(() => { if (st.live.status === 'SINCRONIZANDO') setLive('AGUARDANDO', 'Nenhuma fonte configurada ou enviando dados'); fmRender(); }, 1500); return; }
    try {
      const headers = {}; String(c.apiHeaders || '').split('\n').forEach((ln) => { const i = ln.indexOf(':'); if (i > 0) headers[ln.slice(0, i).trim()] = ln.slice(i + 1).trim(); });
      const r = await fetch(c.apiUrl, { headers });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const n = fmIngestLiveData(await r.json());
      if (!n) setLive('AGUARDANDO', 'A fonte respondeu sem cargas');
    } catch (e) { setLive('ERRO', String(e.message || e)); }
    fmRender();
  }
  function restartAutoSync() {
    if (st.syncTimer) clearInterval(st.syncTimer); st.syncTimer = null;
    const s = Number(cfg().syncSec || 0); if (s >= 10) st.syncTimer = setInterval(fmSyncApi, s * 1000);
  }
  global.addEventListener('message', (ev) => {
    const d = ev.data; if (!d || d.source !== 'GIA_EXTENSION') return;
    if (d.type === 'FM_DATA' && d.payload) { fmIngestLiveData(d.payload); fmRender(); }
  });


  /* ================= 3b) FM ao vivo (SPX, gravado pela extensão) — separado do Last Mile ================= */
  st.ops = { stations: {}, sel: '', date: '', data: null, unsubStations: null, unsubDay: null, listening: false };
  /* Dia de produção do FM: vira às 10:00 (Campo Grande). O turno que passa da meia-noite fica no dia em que começou. */
  const fmShiftDay = (t) => new Date((t || Date.now()) - 14 * 3600000).toISOString().slice(0, 10);   // UTC-4 menos 10h de corte
  const todayStr = () => fmShiftDay();
  const SHIFT_HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  function opsListen() {
    const o = st.ops;
    if (!o.listening) {
      o.listening = true;
      fbListen('giaFmStations', (v) => { o.stations = v || {}; if (!o.sel) { const k = Object.keys(o.stations)[0]; if (k) { o.sel = k; opsBindDay(); } } fmOpsRender(); }).catch(() => {});
    }
  }
  /* Status da operação FM: Ao vivo / Desatualizado (dados pararam) / Finalizada (botão do usuário). Nunca mostra "Ao vivo" com dado congelado. */
  const fmDur = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
  /* Aviso de extensão parada: lê o diagnóstico que a extensão publica a cada ~1 min (giaFmStations/<estação>/diag) */
  function fmExtProblem(o) {
    const C = global.GIA_FM_CONTA, ig = C && o ? C.avisoIgnorada(o.data) : ''; if (ig) return ig;
    const g = o && o.diag; if (!g) return '';
    if (C && C.antiga(g.ver) && g.tabsSpx === 0) return '';              // diagnóstico da extensão antiga não fala pela que está lendo
    const age = g.at ? Date.now() - Date.parse(g.at) : Infinity;
    if (age > 4 * 60000) return `Extensão sem sinal há ${Math.round(age / 60000)} min — confira se o PC do FM está ligado, com o Chrome aberto`;
    const a = g.guarda; if (a && a.estado && a.estado !== 'ok' && a.estado !== 'iniciando') return `Leitura parada: ${a.motivo || a.estado}${a.acao ? ' → ' + a.acao : ''}`;
    return '';
  }
  const fmExtBanner = (o, isToday) => { const t = isToday ? fmExtProblem(o) : ''; return t ? `<div class="fm-extbar">⚠ ${esc(t)}</div>` : ''; };
  /* Piso (estimativa que tem de bater com os números da tela): falta descarregar = previsto − recebido; aguardando separação = descarregado − separado (1ª etapa). Nunca soma as 2 etapas da separação. */
  function fmFloor(d) {
    const hv = (d && d.handovers) || {}, so = (d && d.sorting) || {}, rec = Number(hv.recv) || 0, prev = Number(hv.qty) || 0, s1 = Number(so.stage1 ? so.stage1.orders : so.orders) || 0;
    /* As cargas vêm das mesmas TOs do "embalado": subtrair uma da outra dá sempre zero. O que ainda não saiu vem da situação da carga no SPX. */
    const pkg = (d && d.packing) || {}, lds = d && d.loads ? Object.values(d.loads) : null, fora = lds ? lds.reduce((x, l) => x + (l.status !== 'SAIU' ? Number(l.qty) || 0 : 0), 0) : null;
    return { previsto: prev, recebido: rec, falta: Math.max(0, prev - rec), separado: s1, aguardando: Math.max(0, rec - s1), embalado: Number(pkg.total) || 0, carregado: fora == null ? null : Math.max(0, (Number(pkg.total) || 0) - fora), naoCarregado: fora };
  }
  /* Conta das 3 etapas (gia-fm-conta.js): recebido × separado × em TO */
  const fmConta = (d, isToday) => global.GIA_FM_CONTA.calc(d, { live: isToday, hora: fmHourNow(), min: new Date().getMinutes() });
  const soPk = (so) => (so ? Number(so.stage1 ? so.stage1.orders : so.orders) || 0 : 0);
  function opStatusHtml(d, isToday) {
    if (!d) return '<span class="fm-chip wait">Sem dados</span>';
    const t0 = d.opStart ? Date.parse(d.opStart) : 0;                   // início = 1ª atividade do dia no SPX (nada digitado)
    if (d.closed) {
      const t1 = Date.parse(d.closed.at);
      return `<span class="fm-chip wait" style="background:#555;color:#fff">Turno finalizado ${esc(hhmm(d.closed.at))}${d.closed.by ? ' · ' + esc(d.closed.by) : ''}</span> <small style="color:var(--text-muted)">${t0 ? `operação ${esc(hhmm(t0))}–${esc(hhmm(t1))} · ${fmDur(t1 - t0)} · ` : ''}dados congelados</small>`;
    }
    const age = d.updatedAt ? Date.now() - Date.parse(d.updatedAt) : Infinity;
    const turno = t0 ? ` · operação iniciada ${esc(hhmm(t0))} no SPX (${fmDur(Date.now() - t0)})` : '';
    if (isToday && age > 4 * 60000) {
      const min = Number.isFinite(age) ? Math.round(age / 60000) : null;
      return `<span class="fm-chip wait" style="background:#c62828;color:#fff">Dados parados${min ? ' há ' + min + ' min' : ''}</span> <small style="color:var(--text-muted)">não confie nos números · última leitura ${esc(hhmm(d.updatedAt))}${turno}</small>`;
    }
    return `<span class="fm-chip on">${isToday ? 'Ao vivo' : 'Histórico'}</span> <small style="color:var(--text-muted)">atualizado ${esc(hhmm(d.updatedAt))}${turno}</small>`;
  }
  function opCloseBtn(d, isToday) {
    if (!d || !isToday) return '';
    if (d.closed) return '<button class="btn btn-secondary btn-sm" id="fm-op-reopen">Reabrir turno</button>';
    return '<button class="btn btn-secondary btn-sm" id="fm-op-close">Finalizar turno</button>';
  }
  document.addEventListener('click', async (ev) => {
    const t = ev.target && ev.target.closest ? ev.target.closest('#fm-op-close,#fm-op-reopen') : null; if (!t) return;
    const o = st.ops; if (!o || !o.sel) return;
    const day = o.date || todayStr(), base = `giaFmDay/${o.sel}/${day}`, by = String((user() || {}).name || (user() || {}).id || '');
    try {
      if (t.id === 'fm-op-close') {
        if (!confirm('Finalizar o turno agora? Os números ficam congelados até você reabrir, mesmo passando da 00h.')) return;
        await fbSet(`${base}/closed`, { at: nowIso(), by, fechamento: fmFloor(o.data) });                  // o que ficou no piso fica registrado
      } else {
        if (!confirm('Reabrir o turno? A leitura volta a atualizar os números.')) return;
        await fbSet(`${base}/closed`, null);
      }
    } catch (e) { alert('Não foi possível salvar: ' + (e && e.message || e)); }
  });
  setInterval(() => { try { if (st.ops && st.ops.data && !document.hidden) { if (typeof ritmoRender === 'function') ritmoRender(); if (typeof fmOpsRender === 'function') fmOpsRender(); } } catch (_) {} }, 30000);
  async function opsBindDay() {
    const o = st.ops; if (o.unsubDay) { try { o.unsubDay(); } catch (_) {} o.unsubDay = null; }
    if (!o.sel) return;
    const day = o.date || todayStr();
    try {
      const d = await fb(); const ref = d.ref(`giaFmDay/${o.sel}/${day}`);
      const h = ref.on('value', (sn) => { o.data = fmLimpa(sn.val() || null); fmOpsRender(); try { ritmoRender(); } catch (_) {}
        /* cartões de conferência (fora do bloco SPX) acompanham a descarga do SPX; só redesenha quando esses números mudam */
        try { const hv = o.data && o.data.handovers, sig = hv ? [hv.drivers, hv.open, hv.recv, hv.qty, hv.hold, (hv.items || []).filter((x) => x.st === 3).length].join('|') : ''; if (sig !== o.kSig) { o.kSig = sig; const root = $('fm-ops'); if (root && typeof fmRender === 'function') fmRender(true); } } catch (_) {} });
      const mref = d.ref(`giaFm/cfg_${o.sel}/meta`);
      const mh = mref.on('value', (sn) => { o.meta = sn.val() || null; try { if (TV.open) tvRender(); } catch (_) {} });
      const dref = d.ref(`giaFmStations/${o.sel}/diag`);
      const dh = dref.on('value', (sn) => { o.diag = sn.val() || null; try { fmOpsRender(); if (TV.open) tvRender(); } catch (_) {} });
      o.unsubDay = () => { ref.off('value', h); mref.off('value', mh); dref.off('value', dh); };
    } catch (_) { o.data = null; }
  }
  setInterval(() => { try { const o = st.ops; if (o && o.sel && !o.date && o.lastDay && o.lastDay !== todayStr()) { o.lastDay = todayStr(); o.data = null; opsBindDay(); } else if (o) o.lastDay = o.lastDay || todayStr(); } catch (_) {} }, 60000);
  setInterval(() => { try { const o = st.ops; if (o && o.diag && !o.date && o.diag.at && Date.now() - Date.parse(o.diag.at) > 4 * 60000) fmOpsRender(); } catch (_) {} }, 30000);
  const mm = (min) => { const m = Math.round(Number(min) || 0); return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const hm = (ms) => (ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Campo_Grande' }) : '—');

  /* Viagens LH, docas e totais (dados da API do SPX gravados pela extensão). Tudo opcional: sem dado, nada aparece. */
  function fmTripsBlock(d) {
    const allTrips = (d && d.trips) || [], docks = (d && d.docks) || [];
    /* Só viagens do dia de produção: a lista do SPX traz ±36 h (viagens de ontem e dos próximos dias não entram nos totais). */
    const dayId = d && d.day ? String(d.day).replace(/-/g, '') : '';
    const tripDay = (t) => { const m = /^(\d{8})/.exec(String(t.name || '')); return m ? m[1] : (t.updatedAt ? fmShiftDay(t.updatedAt).replace(/-/g, '') : ''); };
    const trips = dayId ? allTrips.filter((t) => tripDay(t) === dayId) : allTrips;
    const other = allTrips.length - trips.length;
    const sumT = (f) => trips.reduce((s, t) => s + (f(t) || 0), 0);
    const tt = d && d.totals ? { ...d.totals, loadedTrips: sumT((t) => (t.dir === 'CARREGAMENTO' ? t.loaded : 0)), packedTrips: sumT((t) => (t.dir === 'CARREGAMENTO' ? t.packed : 0)), unloadedTrips: sumT((t) => (t.dir === 'DESCARGA' ? t.inbound : 0)), tripsOpen: trips.filter((t) => t.status !== 50).length, tripsEnded: trips.filter((t) => t.status === 50).length } : null;
    if (!trips.length && !docks.length) return '';
    const q = (v) => (v == null ? '—' : num(v));
    const tripSt = (t) => (t.status === 50 ? '<span class="fm-chip on">Encerrada</span>' : (t.status === 40 ? '<span class="fm-chip on">Carga fechada (cód. 40)</span>' : (t.status === 10 ? '<span class="fm-chip wait">Em andamento</span>' : '<span class="fm-chip wait">Pendente</span>')));
    const dirTx = { CARREGAMENTO: 'Carregamento', DESCARGA: 'Descarga', SEM_DADOS: 'Sem dados ainda' };
    const dest = tt && tt.byDest ? Object.entries(tt.byDest).sort((a, b) => b[1] - a[1]) : [];
    return `<div style="margin:10px 0">
      <div class="fm-kpis">
        <div class="fm-kpi"><small>Total carregado (carretas do dia)</small><b>${q(tt && tt.loadedTrips)}</b><span>${tt && tt.packedTrips ? `${num(tt.packedTrips)} embalados ainda não carregados` : 'soma das viagens de saída do dia'}${other ? ` · ${num(other)} viagens de outros dias fora da conta` : ''}</span></div>
        <div class="fm-kpi"><small>Total descarregado</small><b>${q(tt && tt.unloadedTrips)}</b><span>soma das viagens de entrada</span></div>
        <div class="fm-kpi"><small>Viagens</small><b>${num(tt ? tt.tripsEnded : 0)} encerradas</b><span>${num(tt ? tt.tripsOpen : 0)} pendentes/em andamento</span></div>
        <div class="fm-kpi"><small>Docas</small><b>${num(docks.filter((x) => !x.status && !x.tripStatus).length)} livres / ${num(docks.length)}</b><span>${num(docks.filter((x) => x.status || x.tripStatus).length)} em uso</span></div></div>
      ${dest.length ? `<div style="font-size:12px;color:var(--text-muted);margin:8px 0 2px">Carregado por destino (TOs)</div><div style="display:flex;flex-wrap:wrap;gap:6px">${dest.map(([k, v]) => `<span class="fm-chip on">${esc(k)}: ${num(v)}</span>`).join('')}</div>` : ''}
      ${docks.length ? `<div style="font-size:12px;color:var(--text-muted);margin:8px 0 2px">Docas</div><div style="display:flex;flex-wrap:wrap;gap:6px">${docks.map((x) => `<span class="fm-chip ${x.status || x.tripStatus ? 'wait' : 'on'}">${esc(x.name)}: ${x.status || x.tripStatus ? `em uso (cód. ${x.status}/${x.tripStatus})` : 'livre'}</span>`).join('')}</div>` : ''}
      ${trips.length ? `<div style="overflow:auto;margin-top:8px"><table class="data-table"><thead><tr><th>Viagem</th><th>Tipo</th><th>De</th><th>Para</th><th>Embalado</th><th>Carregado</th><th>Recebido</th><th>Veículo</th><th>Chegada</th><th>Status</th></tr></thead><tbody>
        ${trips.map((t) => `<tr><td>${esc(t.trip)}</td><td>${dirTx[t.dir] || ''}</td><td>${esc(t.pre || '—')}</td><td>${esc((t.next || []).join(' / ') || '—')}</td><td>${q(t.packed)}</td><td>${q(t.loaded)}</td><td>${q(t.inbound)}</td><td>${esc(t.vehicle || '—')}</td><td>${t.arrivedAt ? hm(t.arrivedAt) : '—'}</td><td>${tripSt(t)}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
      ${d && d.apiErrors && d.apiErrors.length ? `<small style="color:var(--text-muted)">Leitura parcial: ${esc(d.apiErrors.join(' · '))}</small>` : ''}
    </div>`;
  }

  /* Fluxo do dia no FM: coleta → descarga → recebimento → separação → carregamento. Só mostra o que o SPX entregou; códigos ainda não confirmados aparecem crus. */
  function fmFlowBlock(d) {
    if (!d) return '';
    const hv = d.handovers || null, so = d.sorting || null, pk = d.pickup || null, rec = d.receiving || {}, pkg = d.packing || {};
    const start = d.shiftStart || 0, now = d.closed && d.closed.at ? Date.parse(d.closed.at) : Date.now();   // turno finalizado: tempos contam até o fim, não até agora
    const q = (d.queue || []).filter((x) => !d.shiftStart || x.at >= d.shiftStart).sort((a, b) => (b.at || 0) - (a.at || 0)); /* só o dia de produção */
    const dockTx = (x) => (x.status === 2 ? '<span class="fm-chip on">Vazia</span>' : `<span class="fm-chip wait">Ocupada (cód. ${x.status})</span>`);
    const dur = (ms) => (ms > 0 ? mm(ms / 60000) : '—');
    const pkChips = pk && pk.byStatus ? Object.entries(pk.byStatus).filter(([, v]) => v > 0).map(([k, v]) => `<span class="fm-chip on">${esc(PK_ST[k] || ('status ' + k))}: ${num(v)}</span>`).join(' ') : '';
    return `<div style="margin:10px 0">
      <div class="fm-kpis">
        <div class="fm-kpi"><small>1 · Coleta (pedidos criados hoje)</small><b>${pk ? num(pk.total) : '—'}</b><span>pedidos de coleta; pacotes por pedido não vêm do SPX</span></div>
        <div class="fm-kpi"><small>2 · Descarga dos motoristas</small><b>${hv ? num(hv.drivers) + ' motoristas' : '—'}</b><span>${hv ? `${num(hv.qty)} pacotes · ${num(hv.recv)} recebidos · ${num(hv.hold)} retidos${hv.open ? ` · ${num(hv.open)} em andamento` : ''}` : 'sem dado'}</span></div>
        <div class="fm-kpi"><small>3 · Recebimento (ao vivo)</small><b>${num(rec.total || 0)}</b><span>${num(rec.done || 0)} RTs${rec.doing ? ` · ${num(rec.doing)} em andamento` : ''}</span></div>
        <div class="fm-kpi"><small>4 · Separação (1ª etapa)</small><b>${so ? num(soPk(so)) : '—'}</b><span>${so ? (so.stage1 ? `1ª etapa (por destino) · ${num(so.stage1.tasks)} tarefas, ${num(so.stage1.open)} abertas<br>2ª etapa (montagem de TOs): ${num(so.stage2.orders)} pedidos · ${num(so.stage2.tasks)} tarefas, ${num(so.stage2.open)} abertas · ${num(so.stage2.tos)} TOs` : `${num(so.tasks)} tarefas · ${num(so.open)} abertas · ${num(so.tos)} TOs`) : 'sem dado'}</span></div>
        <div class="fm-kpi"><small>5 · Carregamento (TOs)</small><b>${num(pkg.total || 0)}</b><span>${num(pkg.tos || 0)} TOs com pacotes</span></div></div>
      ${pkChips ? `<div style="font-size:12px;color:var(--text-muted);margin:6px 0 2px">Pedidos de coleta por situação no SPX</div><div style="display:flex;flex-wrap:wrap;gap:6px">${pkChips}</div>` : ''}
      ${q.length ? `<div style="font-size:12px;color:var(--text-muted);margin:10px 0 2px">Fila de motoristas (chegada no hub)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Veículo</th><th>Viagem</th><th>Chegada</th><th>Esperando</th></tr></thead><tbody>
        ${q.map((x) => { const old = start && x.at < start - 3 * 3600000; return `<tr><td>${esc(x.name)}</td><td>${esc(x.veh)}</td><td>${esc(x.lh || '—')}</td><td>${hm(x.at)}${old ? ' <span class="fm-chip wait">antigo</span>' : ''}</td><td>${old ? '—' : dur(now - x.at)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
      ${hv && hv.items && hv.items.length ? `<div style="font-size:12px;color:var(--text-muted);margin:10px 0 2px">Descarga por motorista (hoje)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Pacotes</th><th>Recebidos</th><th>Retidos</th><th>Início</th><th>Fim</th><th>Duração</th><th>Quem recebeu</th><th>Status</th></tr></thead><tbody>
        ${hv.items.map((x) => `<tr><td>${esc(x.driver)}</td><td>${num(x.qty)}</td><td>${num(x.act)}</td><td>${x.hold ? `<b style="color:#f59e0b">${num(x.hold)}</b>` : '0'}</td><td>${hm(x.at)}</td><td>${hm(x.end)}</td><td>${dur((x.end || now) - x.at)}</td><td>${esc(x.n)}</td><td><span class="fm-chip ${x.st === 3 ? 'on' : 'wait'}">${x.st === 3 ? 'Concluída' : 'Em andamento'}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${d.docksOps && d.docksOps.length ? `<div style="font-size:12px;color:var(--text-muted);margin:10px 0 2px">Docas (operação)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Doca</th><th>Status</th><th>Veículo</th><th>Motorista</th><th>Ocupada há</th><th>Ociosa há</th><th>Esperando</th></tr></thead><tbody>
        ${d.docksOps.map((x) => `<tr><td>${esc(x.name)}</td><td>${dockTx(x)}</td><td>${esc(x.vehicle || '—')}</td><td>${esc(x.driver || '—')}</td><td>${x.status === 2 ? '—' : dur(x.occSec * 1000)}</td><td>${x.status === 2 ? dur(x.idleSec * 1000) : '—'}</td><td>${num(x.waiting)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${so && so.recent && so.recent.length ? `<div style="font-size:12px;color:var(--text-muted);margin:10px 0 2px">Últimas tarefas de separação</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Tarefa</th><th>Operador</th><th>TOs</th><th>Pedidos</th><th>Destinos</th><th>Início</th><th>Fim</th><th>Status</th></tr></thead><tbody>
        ${so.recent.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(x.n)}</td><td>${num(x.to)}</td><td>${num(x.ord)}</td><td>${num(x.dest)}</td><td>${hm(x.at)}</td><td>${hm(x.end)}</td><td><span class="fm-chip ${x.end ? 'on' : 'wait'}">${esc(x.st || '—')}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${d.history && d.history.length > 1 ? `<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;color:var(--text-muted)">Linha do tempo (a cada ~5 min) — para estudar o que cada número significa</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>Hora</th><th>Coleta (total)</th><th>Descarga (pacotes)</th><th>Separados</th><th>Recebido</th><th>TOs</th><th>Fila</th><th>Docas ocup.</th></tr></thead><tbody>
        ${d.history.slice(-24).reverse().map((p) => `<tr><td>${hm(p.t)}</td><td>${p.pkT == null ? '—' : num(p.pkT)}</td><td>${p.hv == null ? '—' : num(p.hv)}</td><td>${p.ss == null ? '—' : num(p.ss)}</td><td>${p.rc == null ? '—' : num(p.rc)}</td><td>${p.pack == null ? '—' : num(p.pack)}</td><td>${p.q == null ? '—' : p.q}</td><td>${p.dk == null ? '—' : p.dk}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    </div>`;
  }
  /* ================= Painel FM em abas (menu lateral estilo vidro) ================= */

  /* ===== 1.9.43: coleta por motorista, espera do motorista, devolução, exceção e presença — sempre com QUEM fez ===== */
  const PK_ST = { 0: 'Criado (sem motorista)', 2: 'Atribuído ao motorista', 4: 'Coletado — a caminho do hub', 7: 'Recebido no FM Hub', 9: 'Cancelado' };
  const opsNum = (o) => String(o || '').replace(/\D/g, '');
  function fmColetaBlock(d) {
    const pd = d.pickupDrivers, bs = (d.pickup && d.pickup.byStatus) || {};
    if (!pd && !d.pickup) return '';
    const nm = {}; (d.queue2 || []).forEach((x) => { if (x.id && x.n) nm[x.id] = x.n; }); (d.returns || []).forEach((x) => { if (x.drvId && x.drv) nm[x.drvId] = x.drv; });
    const rows = ((pd && pd.drivers) || []).map((r) => ({ ...r, n: r.n || nm[r.id] || '' }));
    return `<div class="fm-gridk" style="margin-top:12px">
        ${fmCard('Coletado hoje pelos motoristas', pd ? num(pd.picked) : '—', pd ? `${num(rows.length)} motoristas bipando no vendedor` : 'aguardando a extensão 1.9.43')}
        ${fmCard('A caminho do hub', pd ? num(pd.onWay) : '—', pd && pd.onWayOld ? `+ ${num(pd.onWayOld)} coletados antes do turno e ainda não chegaram` : 'bipado no vendedor, ainda não entregue', pd && pd.onWay ? 'warn' : '')}
        ${fmCard('Já recebido no FM Hub', pd ? num(pd.inHub) : '—', 'dos coletados hoje')}
        ${fmCard('Sem motorista', bs[0] != null ? num(bs[0]) : '—', 'pedidos de coleta criados e não atribuídos', bs[0] ? 'warn' : 'ok')}
        ${fmCard('Atribuídos, ainda não coletados', bs[2] != null ? num(bs[2]) : '—', 'motorista já tem o pedido')}</div>
      ${pd && pd.teamByHour ? `<div class="fm-gridc2" style="margin-top:12px">${fmChart('Coleta por hora (bipes no vendedor)', fmLine(fmHoursItems(pd.teamByHour), '#f472b6', 'pacotes'))}${fmChart('Coletado por motorista', fmBars(rows.slice(0, 14).map((r) => ({ l: tvShort(r.n || ('ID ' + r.id)), v: r.picked })), '#f472b6', 'pacotes'))}</div>` : ''}
      ${rows.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Coleta por motorista (hoje)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Coletados</th><th>A caminho</th><th>No hub</th><th>1º bipe</th><th>Último bipe</th><th>Ritmo</th></tr></thead><tbody>${rows.map((r) => { const h = Math.max(0.25, ((r.lastAt || 0) - (r.firstAt || 0)) / 3600000); return `<tr><td>${esc(r.n || '—')} <small style="color:var(--text-muted)">ID ${esc(r.id)}</small></td><td>${num(r.picked)}</td><td>${r.onWay ? `<b style="color:#f59e0b">${num(r.onWay)}</b>` : '0'}</td><td>${num(r.inHub)}</td><td>${hm(r.firstAt)}</td><td>${hm(r.lastAt)}</td><td>${num(Math.round(r.picked / h))}/h</td></tr>`; }).join('')}</tbody></table></div><small style="color:var(--text-muted)">Hora do bipe do motorista no vendedor (SPX). "A caminho" = coletado e ainda não recebido no hub.</small></div>` : ''}`;
  }
  /* Espera do motorista: chegada na fila (SPX) → início da descarga (transferência). Casado por motorista. */
  function fmEsperaRows(d) {
    const q = (d.queue2 || []).filter((x) => x.dir === 'E' && (!d.shiftStart || x.at >= d.shiftStart - 2 * 3600000));
    const hv = ((d.handovers && d.handovers.items) || []).slice().sort((a, b) => a.at - b.at);
    const norm = (n) => String(n || '').trim().toUpperCase();
    const used = new Set();
    return q.map((x) => {
      const h = hv.find((y, i) => !used.has(i) && norm(y.driver) === norm(x.n) && y.at >= x.at - 10 * 60000 && y.at - x.at < 8 * 3600000);
      if (h) used.add(hv.indexOf(h));
      return { ...x, hAt: h ? h.at : 0, hEnd: h ? h.end : 0, hBy: h ? h.n : '', espera: h ? Math.max(0, h.at - x.at) : 0 };
    });
  }
  function fmEsperaBlock(d, now) {
    if (!d.queue2) return `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Espera do motorista</div><p style="color:var(--text-muted);margin:6px 0">Aguardando a extensão 1.9.43 (fila de docas do SPX).</p></div>`;
    const rows = fmEsperaRows(d), lim = 30 * 60000;
    const comDesc = rows.filter((r) => r.hAt), aguard = rows.filter((r) => !r.hAt && r.st !== 4);
    const media = comDesc.length ? comDesc.reduce((s, r) => s + r.espera, 0) / comDesc.length : 0;
    const acima = comDesc.filter((r) => r.espera > lim).length + aguard.filter((r) => now - r.at > lim).length;
    const sai = (d.queue2 || []).filter((x) => x.dir === 'S');
    const stTx = { 1: 'Na fila', 2: 'Doca atribuída', 3: 'Na doca', 4: 'Finalizado', 5: 'Em espera' };
    return `<div class="fm-gridk" style="margin-top:12px">
        ${fmCard('Espera média até descarregar', media ? mm(media / 60000) : '—', `chegada na fila → início da descarga (${num(comDesc.length)} motoristas)`, media > lim ? 'warn' : (media ? 'ok' : ''))}
        ${fmCard('Acima de 30 min', num(acima), 'motoristas que esperaram ou estão esperando mais de 30 min', acima ? 'warn' : 'ok')}
        ${fmCard('Esperando agora', num(aguard.length), aguard.length ? `o mais antigo há ${mm((now - Math.min(...aguard.map((r) => r.at))) / 60000)}` : 'ninguém aguardando descarga', aguard.length ? 'warn' : 'ok')}
        ${fmCard('Fila de saída (carga)', num(sai.filter((x) => x.st !== 4).length), `${num(sai.length)} no dia`)}</div>
      ${rows.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Espera do motorista (entrada)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Veículo</th><th>Chegou na fila</th><th>Doca</th><th>Pacotes</th><th>Início descarga</th><th>Espera</th><th>Fim</th><th>Quem recebeu</th><th>Situação</th></tr></thead><tbody>${rows.map((r) => { const w = r.hAt ? r.espera : (r.st !== 4 ? now - r.at : 0); return `<tr><td>${esc(r.n || '—')} <small style="color:var(--text-muted)">ID ${esc(r.id)}</small></td><td>${esc(r.veh || '—')}</td><td>${hm(r.at)}</td><td>${esc(r.dock || '—')}</td><td>${num(r.qty)}</td><td>${hm(r.hAt)}</td><td>${w ? `<b style="color:${w > lim ? '#f59e0b' : '#10b981'}">${mm(w / 60000)}${r.hAt ? '' : ' (esperando)'}</b>` : '—'}</td><td>${hm(r.hEnd)}</td><td>${esc(r.hBy || '—')}</td><td><span class="fm-chip ${r.st === 4 ? 'on' : 'wait'}">${esc(stTx[r.st] || ('status ' + r.st))}</span></td></tr>`; }).join('')}</tbody></table></div><small style="color:var(--text-muted)">Meta: começar a descarregar em até 30 min. O alerta de espera do SPX está desligado (limites em 0), por isso o G.ia controla.</small></div>` : ''}`;
  }
  function fmDetalhesExtra(d) {
    let h = '';
    const rt = d.returns;
    if (rt) {
      const stR = { 1: 'Criada', 2: 'Atribuída', 3: 'Em andamento', 4: 'Concluída', 5: 'Concluída', 6: 'Cancelada' };
      h += `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Devolução ao vendedor (tarefas do FM)</div>${rt.length ? `<div style="overflow:auto"><table class="data-table"><thead><tr><th>Tarefa</th><th>Motorista</th><th>Pedidos</th><th>Atribuídos</th><th>Devolvidos</th><th>Criada</th><th>Fim</th><th>Operador</th><th>Status</th></tr></thead><tbody>${rt.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(x.drv || '—')}${x.drvId ? ` <small style="color:var(--text-muted)">ID ${esc(x.drvId)}</small>` : ''}</td><td>${num(x.ord)}</td><td>${num(x.asg)}</td><td>${x.ret < x.asg && x.end ? `<b style="color:#f59e0b">${num(x.ret)}</b>` : num(x.ret)}</td><td>${hm(x.at)}</td><td>${hm(x.end)}</td><td>${esc(x.n)}</td><td><span class="fm-chip ${x.end ? 'on' : 'wait'}">${esc(stR[x.st] || ('status ' + x.st))}</span></td></tr>`).join('')}</tbody></table></div>` : '<p style="color:var(--text-muted)">Nenhuma tarefa de devolução aberta ou de hoje.</p>'}</div>`;
    }
    const ex = d.excRecv;
    if (ex) {
      const why = {}, by = {};
      (ex.list || []).forEach((x) => { why[x.why || '—'] = (why[x.why || '—'] || 0) + 1; by[x.n] = (by[x.n] || 0) + 1; });
      h += `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Exceções recebidas hoje · ${num(ex.total)}</div>${ex.total ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0">${Object.entries(why).map(([k, v]) => `<span class="fm-chip wait">${esc(k)}: ${num(v)}</span>`).join('')}</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>BR</th><th>Motivo</th><th>Veio de</th><th>Próxima estação</th><th>Quem recebeu</th><th>Hora</th></tr></thead><tbody>${(ex.list || []).map((x) => `<tr><td>${esc(x.br)}</td><td>${esc(x.why || '—')}</td><td>${esc(x.from || '—')}</td><td>${esc(x.to || '—')}</td><td>${esc(x.n)}</td><td>${hm(x.at)}</td></tr>`).join('')}</tbody></table></div>` : '<p style="color:var(--text-muted)">Nenhuma exceção recebida hoje.</p>'}</div>`;
    }
    const pr = d.presence;
    if (pr) {
      const now = Date.now(); const prod = {};
      const addP = (list, k) => (list || []).forEach((o) => { const n = opsNum(o.o); if (n) { prod[n] = prod[n] || {}; prod[n][k] = (prod[n][k] || 0) + (Number(o.total) || 0); } });
      addP(d.receiving && d.receiving.operators, 'rec'); addP(d.sorting && d.sorting.operators, 'sep'); addP(d.packing && d.packing.operators, 'car');
      const per = {};
      pr.forEach((x) => { const k = opsNum(x.o) || x.n; const r = per[k] || { o: x.o, n: x.n, ws: new Set(), first: x.in, last: x.out || 0, ms: 0, open: false }; r.ws.add(x.ws); if (x.in && (!r.first || x.in < r.first)) r.first = x.in; if (x.out > r.last) r.last = x.out; if (!x.out) r.open = true; r.ms += Math.max(0, (x.out || now) - (x.in || now)); per[k] = r; });
      const rows = Object.entries(per).sort((a, b) => b[1].ms - a[1].ms);
      h += `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Presença nas estações (check-in no SPX) · ${num(rows.length)} auxiliares</div>${rows.length ? `<div style="overflow:auto"><table class="data-table"><thead><tr><th>Auxiliar</th><th>Estação</th><th>Entrada</th><th>Saída</th><th>Horas</th><th>Recebeu</th><th>Separou</th><th>Carregou</th><th>Pacotes/hora</th></tr></thead><tbody>${rows.map(([k, r]) => { const p = prod[k] || {}, tot = (p.rec || 0) + (p.sep || 0) + (p.car || 0), hrs = r.ms / 3600000; return `<tr><td>${esc(r.n)} <small style="color:var(--text-muted)">${esc(r.o)}</small></td><td>${esc([...r.ws].join(', '))}</td><td>${hm(r.first)}</td><td>${r.open ? '<span class="fm-chip on">trabalhando</span>' : hm(r.last)}</td><td>${hrs ? mm(hrs * 60) : '—'}</td><td>${num(p.rec || 0)}</td><td>${num(p.sep || 0)}</td><td>${num(p.car || 0)}</td><td>${hrs >= 0.25 && tot ? num(Math.round(tot / hrs)) : '—'}</td></tr>`; }).join('')}</tbody></table></div><small style="color:var(--text-muted)">Horas = soma dos períodos entre check-in e check-out. Pacotes/hora = (recebido + separado + carregado) ÷ horas. Quem não faz check-in não aparece aqui, mas continua no ritmo por operador.</small>` : '<p style="color:var(--text-muted)">Ninguém fez check-in em estação hoje.</p>'}</div>`;
    }
    return h;
  }
  const FM_TABS = [['geral', 'Visão geral'], ['conta', 'Conta das 3 etapas'], ['descarga', 'Descarga e fila'], ['docas', 'Docas'], ['separacao', 'Separação'], ['carregamento', 'Carregamento'], ['pendencias', 'Pendências'], ['detalhes', 'Detalhes'], ['manual', 'Conferência manual']];
  MOD.abas('view-fm', FM_TABS);
  const fbKey = (s) => String(s || '').replace(/[.#$\[\]\/\s]+/g, '_').slice(0, 80);
  const fmHourNow = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit', hour12: false }).format(new Date())) % 24;
  let fmUid = 0;
  const fmShade = (hex, k) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255, m = (x) => Math.max(0, Math.min(255, Math.round(x * k))); return `rgb(${m(r)},${m(g)},${m(bl)})`; };
  function fmBars(items, color, unit) {
    if (!items || !items.length) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const id = 'fb' + (++fmUid), col = color && color[0] === '#' ? color : '#38bdf8';
    const n = items.length, bw = 38, gap = 16, W = Math.max(340, n * (bw + gap) + 50), H = 230, T = 22, B = 34, L = 34;
    const mx = Math.max(1, ...items.map((i) => Number(i.v) || 0)), nice = Math.pow(10, Math.floor(Math.log10(mx))), top = Math.ceil(mx / nice) * nice;
    const Y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="fm-svg" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fmShade(col, 1.25)}"/><stop offset="1" stop-color="${col}"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) { const v = top * k / 4, y = Y(v); s += `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.1)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#9fb3d1" font-size="10">${num(Math.round(v))}</text>`; }
    items.forEach((it, i) => { const v = Number(it.v) || 0, x = L + 10 + i * (bw + gap), y = Y(v), h = Math.max(2, H - B - y); const lab = String(it.l || '').slice(0, 11);
      s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="8" fill="${it.c || `url(#${id})`}"><title>${esc(it.l)}: ${num(v)}${unit ? ' ' + unit : ''}</title></rect><text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${num(v)}</text><text x="${x + bw / 2}" y="${H - 14}" text-anchor="middle" fill="#9fb3d1" font-size="10">${esc(lab)}</text>`; });
    return s + '</svg>';
  }
  function fmLine(items, color, unit, goal) {
    if (!items || items.length < 1) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const id = 'fl' + (++fmUid), col = color && color[0] === '#' ? color : '#38bdf8';
    const n = items.length, W = 560, H = 240, L = 44, R = 16, T = 26, B = 32;
    goal = Number(goal) || 0;
    const mx0 = Math.max(1, goal, ...items.map((i) => Number(i.v) || 0)), nice = Math.pow(10, Math.floor(Math.log10(mx0))), top = Math.ceil(mx0 * 1.1 / (nice / 2)) * (nice / 2);
    const X = (i) => (n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1)), Y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="fm-svg" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".5"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) { const v = top * k / 4, y = Y(v); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.1)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#9fb3d1" font-size="10">${num(Math.round(v))}</text>`; }
    const step = n > 12 ? 2 : 1; items.forEach((it, i) => { if (i % step === 0) s += `<text x="${X(i)}" y="${H - 10}" text-anchor="middle" fill="#9fb3d1" font-size="10">${esc(it.l)}</text>`; });
    const pts = items.map((it, i) => [X(i), Y(Number(it.v) || 0)]), path = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
    s += `<path d="${path} L${pts[n - 1][0]},${H - B} L${pts[0][0]},${H - B}Z" fill="url(#${id})"/>`;
    if (goal > 0) s += `<line x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="#fde047" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - R}" y="${Y(goal) - 5}" text-anchor="end" fill="#fde047" font-size="10" font-weight="700">meta ${num(goal)}</text>`;
    s += `<path d="${path}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
    items.forEach((it, i) => { const v = Number(it.v) || 0, prev = i ? Number(items[i - 1].v) || 0 : 0, down = i && prev > 0 && v < prev, last = i === n - 1;
      s += `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="${last ? 6 : 4.5}" fill="${down ? '#fb7185' : col}" stroke="#0b1230" stroke-width="2"><title>${esc(it.l)}: ${num(v)}${unit ? ' ' + unit : ''}${i && prev > 0 ? ' (' + (v >= prev ? '+' : '') + Math.round((v / prev - 1) * 100) + '% vs hora anterior)' : ''}</title></circle>`;
      if (down) s += `<text x="${pts[i][0]}" y="${pts[i][1] - 11}" text-anchor="middle" fill="#fb7185" font-size="10" font-weight="800">▼ ${Math.abs(Math.round((v / prev - 1) * 100))}%</text>`; });
    return s + '</svg>';
  }
  function fmDonut(parts, centerLabel) {
    const tot = parts.reduce((s, p) => s + (Number(p.v) || 0), 0);
    if (!tot) return '<p style="color:var(--text-muted);font-size:12px">Sem dados ainda.</p>';
    const cx = 150, cy = 118, r = 82, w = 28; let a = -Math.PI / 2, s = `<svg viewBox="0 0 300 ${Math.max(250, 215 + parts.length * 22)}" class="fm-svg" role="img"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${w}"/>`;
    parts.filter((p) => p.v > 0).forEach((p) => { const sweep = p.v / tot * 2 * Math.PI, gap = parts.filter((x) => x.v > 0).length > 1 ? 0.07 : 0, a2 = a + sweep - gap, x1 = cx + r * Math.cos(a), y1 = cy + r * Math.sin(a), x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
      s += `<path d="M${x1},${y1} A${r},${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x2},${y2}" fill="none" stroke="${p.c}" stroke-width="${w}" stroke-linecap="round"><title>${esc(p.l)}: ${num(p.v)}</title></path>`; a += sweep; });
    s += `<text x="${cx}" y="${cy + 6}" text-anchor="middle" fill="#fff" font-size="34" font-weight="800">${num(tot)}</text><text x="${cx}" y="${cy + 26}" text-anchor="middle" fill="#9fb3d1" font-size="11">${esc(centerLabel || '')}</text>`;
    parts.forEach((p, i) => { const y = 222 + i * 22; s += `<rect x="60" y="${y - 10}" width="12" height="12" rx="3" fill="${p.c}"/><text x="80" y="${y}" fill="#dbeafe" font-size="12">${esc(p.l)} · ${num(p.v)}</text>`; });
    return s + '</svg>';
  }
  function fmGauges(list) {
    const W = 300 * list.length; let s = `<svg viewBox="0 0 ${W} 250" class="fm-svg" role="img">`;
    list.forEach((g, i) => { const cx = 150 + i * 300, cy = 120, r = 78, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, has = g.goal > 0, pct = has ? Math.min(1.2, g.cur / g.goal) : 0, col = !has ? '#64748b' : pct >= 1 ? '#34d399' : pct >= 0.7 ? '#fbbf24' : '#fb7185';
      const P = (ang) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)], arc = (x, y, c) => { const [x1, y1] = P(x), [x2, y2] = P(y); return `<path d="M${x1},${y1} A${r},${r} 0 ${y - x > Math.PI ? 1 : 0} 1 ${x2},${y2}" fill="none" stroke="${c}" stroke-width="22" stroke-linecap="round"/>`; };
      s += arc(a0, a1, 'rgba(255,255,255,.1)') + (pct > 0.01 ? arc(a0, a0 + (a1 - a0) * Math.min(1, pct), col) : '');
      s += `<text x="${cx}" y="${cy + 8}" text-anchor="middle" fill="#fff" font-size="32" font-weight="800">${has ? Math.round(pct * 100) + '%' : '—'}</text><text x="${cx}" y="${cy + 28}" text-anchor="middle" fill="#9fb3d1" font-size="11">${has ? 'da meta desta hora' : 'defina a meta'}</text><text x="${cx}" y="${cy + 70}" text-anchor="middle" fill="${g.c}" font-size="14" font-weight="700">${esc(g.l)}</text><text x="${cx}" y="${cy + 88}" text-anchor="middle" fill="#9fb3d1" font-size="11">${has ? `${num(g.cur)} de ${num(g.goal)}/h` : `${num(g.cur)} na hora atual`}</text>`; });
    return s + '</svg>';
  }
  function fmZoomOpen(z) {
    const old = doc.getElementById('fm-zv'); if (old) old.remove();
    const ttl = z.querySelector('.fm-gt'), title = ttl ? ttl.textContent.replace('⤢', '').trim() : '';
    const body = Array.from(z.children).filter((c) => !c.classList.contains('fm-gt')).map((c) => c.outerHTML).join('');
    const v = doc.createElement('div'); v.id = 'fm-zv';
    v.innerHTML = `<div class="fm-zv-card"><div class="fm-zv-h"><b>${esc(title)}</b><button type="button" data-close aria-label="Fechar">✕</button></div><div class="fm-zv-b">${body}</div></div>`;
    doc.body.appendChild(v);
    const close = () => { v.remove(); doc.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    doc.addEventListener('keydown', onKey);
    v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-close]')) close(); });
  }
  const fmChart = (title, inner) => `<div class="fm-glass fm-zoomable" title="Clique para ampliar"><div class="fm-gt">${esc(title)} <span>⤢</span></div>${inner}</div>`;
  /* Zero falso: a etapa veio vazia, mas o próprio dia prova que houve pacote -> usa o último bloco bom guardado neste aparelho (total, horas e auxiliares). */
  const fmLastGood = (d, cur, k) => { const f = d && d._fb && d._fb[k]; return f ? { v: f.v, t: f.t, src: f.src } : null; };
  const fmFbTxt = (g) => (g.src === 'desc' ? `pela descarga dos motoristas · leitura das ${hm(g.t)}` : `última leitura boa às ${hm(g.t)}`);
  /* Recebimento/TOs em 0 mas outra etapa do mesmo dia prova que houve pacote: é falha de leitura -> "—", não 0. */
  const fmRecFail = (d) => !(Number(((d && d.receiving) || {}).total) > 0) && Number(((d && d.handovers) || {}).recv) > 0;
  const fmToFail = (d) => !(Number(((d && d.packing) || {}).total) > 0) && (Number(((((d && d.sorting) || {}).stage2) || {}).tos) > 0 || Object.values((((d && d.totals) || {}).byDest) || {}).some((v) => Number(v && v.qty != null ? v.qty : v) > 0));
  /* Quem gravou a leitura: versão e final do código do PC. A 1.9.47 em diante não grava o dia quando as 7 consultas falham juntas; se isso apareceu, veio de extensão antiga. */
  const FM_SETE = ['viagens', 'docas', 'fila', 'docas-operação', 'descarga', 'separação', 'coleta'];
  function fmQuemLeu(d, errs) {
    const ver = String((d.health && d.health.ver) || ''), pc = String(d.sourceDeviceId || '').slice(-4), nomes = errs.map((x) => String(x).split(':')[0]);
    const n = ver.split('.').map(Number), velha = ver ? (n[0] - 1 || n[1] - 9 || (n[2] || 0) - 47) < 0 : false;
    return ` <small>Gravado pela extensão ${ver ? 'versão ' + esc(ver) : 'de versão não informada'}${pc ? ' · PC final ' + esc(pc) : ''}.${velha || FM_SETE.every((x) => nomes.includes(x)) ? ' Parece uma extensão antiga aberta em outro Chrome ou PC: atualize ou feche.' : ''}</small>`;
  }
  const fmPartialBar = (d, isToday) => { const e = isToday && d && !d.closed ? Object.values(d.apiErrors || {}) : []; if (!e.length) return ''; const aba = e.some((x) => /sem script/.test(x)); return `<div class="fm-extbar">⚠ Leitura incompleta do SPX: ${esc(e.map((x) => String(x).split(':')[0]).join(', '))}. ${aba ? 'A aba do SPX parou de responder: aperte F5 nela e deixe-a aberta.' : 'Esses números podem estar atrasados.'}${fmQuemLeu(d, e)}</div>`; };
  const fmCard = (t, v, s, cls) => `<div class="fm-glass fm-gk ${cls || ''}"><small>${t}</small><b>${v}</b><span>${s || ''}</span></div>`;
  const fmHoursItems = (arr) => { const a = (arr || []).map((v) => Number(v) || 0); const first = a.findIndex((v) => v > 0); if (first < 0) return []; const to = Math.max(fmHourNow(), a.length ? a.reduce((m, v, i) => (v > 0 ? i : m), 0) : 0); const out = []; for (let h = first; h <= to; h++) out.push({ l: h + 'h', v: a[h] || 0 }); return out; };
  function fmPending(d) {
    const out = []; if (!d) return out;
    const start = d.shiftStart || 0, dayId = d.day ? String(d.day).replace(/-/g, '') : '';
    const conf = d.confirm || {};
    const push = (key, kind, label, when, qty) => { const c = conf[key]; out.push({ key, kind, label, when, qty: qty || 0, cq: c && c.qty != null ? c.qty : null, v: c ? c.v : '' }); };
    (d.queue || []).forEach((x) => { if (start && x.at < start - 3 * 3600000) push('q' + fbKey(x.at + '_' + x.name), 'fila', `Fila de motoristas: ${x.name || '—'} · veículo ${x.veh || '—'}${x.lh ? ' · viagem ' + x.lh : ''}`, x.at); });
    (d.trips || []).forEach((t) => { const m = /^(\d{8})/.exec(String(t.name || '')); const td = m ? m[1] : ''; if (td && dayId && td < dayId && t.status !== 50) push('t' + fbKey(t.trip), 'viagem', `Viagem ${t.trip || t.name} (${t.dir === 'CARREGAMENTO' ? 'carregamento' : t.dir === 'DESCARGA' ? 'descarga' : 'viagem'}) de ${td.slice(6, 8)}/${td.slice(4, 6)} ainda sem encerrar`, t.updatedAt ? Date.parse(t.updatedAt) || 0 : 0); });
    ((d.handovers && d.handovers.items) || []).forEach((x) => { if (x.st !== 3 && start && x.at < start - 3 * 3600000) push('h' + fbKey(x.driver + '_' + x.at), 'descarga', `Descarga em aberto: ${x.driver || '—'} · ${num(x.qty)} pacotes (${num(x.act)} recebidos)`, x.at); });
    const fz = d.closed && d.closed.fechamento;                          // sobras do fechamento: o líder confere no físico e confirma, ou descarta (erro do sistema)
    if (fz) {
      const at = Date.parse(d.closed.at) || 0;
      if (fz.falta > 0) push('piso_desc', 'piso', `${num(fz.falta)} pacotes sem descarregar (previstos ${num(fz.previsto)} − recebidos ${num(fz.recebido)})`, at, fz.falta);
      if (fz.aguardando > 0) push('piso_sep', 'piso', `${num(fz.aguardando)} pacotes descarregados sem separar (descarregados ${num(fz.recebido)} − separados ${num(fz.separado)})`, at, fz.aguardando);
      if (fz.naoCarregado > 0) push('piso_car', 'piso', `${num(fz.naoCarregado)} pacotes em cargas sem saída no SPX (em TO ${num(fz.embalado)} − em cargas que saíram ${num(fz.carregado)})`, at, fz.naoCarregado);
    }
    return out;
  }
  function fmSecPend(d, day, isToday) {
    const all = fmPending(d), piso = all.filter((x) => x.kind === 'piso'), p = all.filter((x) => x.kind !== 'piso'), todo = p.filter((x) => !x.v), ok = p.filter((x) => x.v === 'ok'), no = p.filter((x) => x.v === 'no');
    const row = (x, acts) => `<tr><td><span class="fm-chip wait">${esc(x.kind)}</span></td><td>${esc(x.label)}</td><td>${x.when ? esc(new Date(x.when).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) : '—'}</td><td style="white-space:nowrap">${acts}</td></tr>`;
    const btn = (k, v, tx, cls) => `<button class="btn btn-sm ${cls || 'btn-secondary'}" data-fm-conf="${esc(k)}" data-v="${v}">${tx}</button>`;
    const pisoHtml = piso.length ? `<div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt">Ficou para trás ao finalizar o turno</div>
      <p style="font-size:12px;color:var(--text-muted);margin:4px 0 8px">Confira no físico. <b>Confirmar</b> = realmente ficou (entra no reporte e na visão geral). <b>Descartar</b> = erro do sistema (é ignorado). Sem confirmação, não entra em nenhum número.</p>
      ${piso.some((x) => !x.v) ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px"><button class="btn btn-sm btn-primary" data-fm-bulk="piso" data-v="ok">✔ Confirmar tudo (${num(piso.filter((x) => !x.v).reduce((n, x) => n + (x.qty || 0), 0))} pacotes)</button><button class="btn btn-sm btn-secondary" data-fm-bulk="piso" data-v="no">Descartar tudo (erro do sistema)</button><span style="font-size:12px;color:var(--text-muted);align-self:center">ou decida item por item abaixo</span></div>` : ''}
      <div style="overflow:auto"><table class="data-table"><thead><tr><th>Situação</th><th>Item</th><th>Estado</th><th>Ação</th></tr></thead><tbody>${piso.map((x) => `<tr><td><span class="fm-chip wait">piso</span></td><td>${esc(x.label)}</td><td>${x.v === 'ok' ? `<b style="color:#10b981">Confirmado${x.cq != null && x.cq !== x.qty ? ' · ' + num(x.cq) + ' pacotes (contados)' : ''}</b>` : x.v === 'no' ? '<span style="color:var(--text-muted)">Descartado</span>' : '<b style="color:#f59e0b">Aguardando você</b>'}</td><td style="white-space:nowrap">${x.v ? btn(x.key, '', 'Desfazer') : btn(x.key, 'ok', 'Confirmar', 'btn-primary') + ' ' + `<button class="btn btn-sm btn-secondary" data-fm-qty="${esc(x.key)}">Outra quantidade</button> ` + btn(x.key, 'no', 'Descartar')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
    return pisoHtml + `<div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt">O que ficou de outro dia</div>
      <p style="font-size:12px;color:var(--text-muted);margin:4px 0 8px"><b>Confirmar</b> = realmente ficou pendente de outro dia (entra no reporte). <b>Descartar</b> = dado velho ou lixo do SPX (é ignorado). Enquanto não for confirmado, o item não entra em nenhum número.</p>
      ${todo.length > 1 ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px"><button class="btn btn-sm btn-primary" data-fm-bulk="out" data-v="ok">✔ Confirmar todas (${todo.length})</button><button class="btn btn-sm btn-secondary" data-fm-bulk="out" data-v="no">Descartar todas</button></div>` : ''}${todo.length ? `<div style="overflow:auto"><table class="data-table"><thead><tr><th>Tipo</th><th>Item</th><th>Data/hora</th><th>Ação</th></tr></thead><tbody>${todo.map((x) => row(x, btn(x.key, 'ok', 'Confirmar', 'btn-primary') + ' ' + btn(x.key, 'no', 'Descartar'))).join('')}</tbody></table></div>` : '<p style="color:var(--text-muted)">✔ Nada aguardando sua confirmação.</p>'}</div>
      ${ok.length ? `<div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt">Confirmadas (vão no reporte)</div><div style="overflow:auto"><table class="data-table"><tbody>${ok.map((x) => row(x, btn(x.key, '', 'Desfazer'))).join('')}</tbody></table></div></div>` : ''}
      ${no.length ? `<details><summary style="cursor:pointer;font-size:12px;color:var(--text-muted)">${no.length} descartada(s)</summary><div style="overflow:auto"><table class="data-table"><tbody>${no.map((x) => row(x, btn(x.key, '', 'Desfazer'))).join('')}</tbody></table></div></details>` : ''}`;
  }
  function fmLoadStatus(l, d, now) {
    if (l.status === 'SAIU') return ['on', 'Saiu'];
    if (d.closed) return ['wait', 'Finalizado'];
    if (l.lastDone && now - l.lastDone >= 30 * 60000) return ['wait', 'Carregado, aguardando saída'];
    return ['wait', 'Carregando'];
  }
  function fmOpsRender() {
    const box = $('fm-ops'); if (!box) return;
    opsListen();
    const o = st.ops, names = Object.entries(o.stations);
    const day = o.date || todayStr(), d = o.data, isToday = day === todayStr();
    const sel = $('fm-ops-station');
    if (sel && document.activeElement === sel) return;
    const tab = fmAba(o.tab || 'geral'), inteiro = MOD.podeAba('view-fm', 'geral');      // Modo TV, avisos e fechamento mostram o FM todo: só para quem tem a Visão geral
    try { const nb = document.querySelector('[data-fm-tabnav="pendencias"]'); if (nb) { const n = d ? fmPending(d).filter((x) => !x.v).length : 0; nb.innerHTML = 'Pendências' + (n ? ` <span class="fm-nbadge">${n}</span>` : ''); } } catch (_) {}
    try { const man = $('fm-manual'); if (man) { man.style.display = tab === 'manual' ? '' : 'none'; if (tab === 'manual') man.open = true; } box.style.display = tab === 'manual' ? 'none' : ''; } catch (_) {}
    if (tab === 'manual') return;
    const now = d && d.closed && d.closed.at ? Date.parse(d.closed.at) : Date.now();
    const pend = d ? fmPending(d).filter((x) => !x.v).length : 0;
    let body = '';
    if (!d) body = `<p style="color:var(--text-muted);margin:8px 0">${names.length ? 'Sem dados salvos para esta data.' : 'A extensão grava aqui quando o SPX estiver na estação FM Hub.'}</p>`;
    else {
      const rec = d.receiving || {}, hv = d.handovers || null, so = d.sorting || null, pkg = d.packing || {}, pk = d.pickup || null;
      const loads = Object.values(d.loads || {}).sort((a, b) => (b.lastDone || b.firstCreate || 0) - (a.lastDone || a.firstCreate || 0));
      const mt = o.meta || {}, nowHour = fmHourNow(), q = (d.queue || []).filter((x) => !d.shiftStart || x.at >= d.shiftStart).sort((a, b) => (b.at || 0) - (a.at || 0));
      const dur = (ms) => (ms > 0 ? mm(ms / 60000) : '—');
      const loadedQty = loads.reduce((s, l) => s + (l.qty || 0), 0), saiu = loads.filter((l) => l.status === 'SAIU');
      const notLoaded = loads.length ? loads.reduce((s, l) => s + (l.status !== 'SAIU' ? l.qty || 0 : 0), 0) : null;   // em cargas que ainda não saíram
      if (tab === 'geral') {
        const tt = d.totals || {};
        const gR = fmLastGood(d, rec.total, 'rc'), gP = fmLastGood(d, pkg.total, 'pack');
        body = `${fmPartialBar(d, !o.date || o.date === todayStr())}<div class="fm-gridk">
          ${fmCard('1 · Coleta (pedidos criados hoje)', pk ? num(pk.total) : '—', 'pedidos de coleta')}
          ${fmCard('2 · Descarga dos motoristas', hv ? num(hv.drivers) : '—', hv ? `${num(hv.recv)} recebidos de ${num(hv.qty)} · ${num(hv.hold)} retidos` : 'sem dado')}
          ${gR ? fmCard('3 · Recebimento', num(gR.v), fmFbTxt(gR), 'warn') : fmRecFail(d) ? fmCard('3 · Recebimento', '—', `leitura falhou · a descarga mostra ${num(d.handovers.recv)} recebidos`, 'warn') : fmCard('3 · Recebimento (ao vivo)', num(rec.total || 0), `${num(rec.done || 0)} RTs${rec.doing ? ` · ${num(rec.doing)} em andamento` : ''}`)}
          ${fmCard('4 · Separação', so ? num(soPk(so)) : '—', so && so.stage2 ? `2ª etapa: ${num(so.stage2.orders)} pedidos · ${num(so.stage2.tos)} TOs` : '1ª etapa')}
          ${gP ? fmCard('5 · Carregamento (TOs)', num(gP.v), fmFbTxt(gP), 'warn') : fmToFail(d) ? fmCard('5 · Carregamento (TOs)', '—', 'leitura falhou · aguardando nova leitura do SPX', 'warn') : fmCard('5 · Carregamento (TOs)', num(pkg.total || 0), `${num(pkg.tos || 0)} TOs com pacotes`)}
          ${fmCard('Total descarregado', hv ? num(hv.recv) : '—', 'recebido na descarga dos motoristas')}
          ${(() => { const f = fmFloor(d); return hv ? fmCard('Falta descarregar', num(f.falta), `${num(f.previsto)} previstos − ${num(f.recebido)} recebidos`, f.falta > 0 ? 'warn' : 'ok') + fmCard('Descarregado aguardando separação', num(f.aguardando), `${num(f.recebido)} descarregados − ${num(f.separado)} separados (1ª etapa)`, f.aguardando > 0 ? 'warn' : 'ok') : ''; })()}
          ${d.closed && d.closed.fechamento ? (() => { const ps = fmPending(d).filter((x) => x.kind === 'piso'), okq = ps.filter((x) => x.v === 'ok').reduce((n, x) => n + (x.cq != null ? x.cq : (x.qty || 0)), 0), wait = ps.filter((x) => !x.v).length; return fmCard('Ficou para trás (confirmado)', num(okq), wait ? `${wait} item(ns) aguardando sua confirmação na aba Pendências` : (ps.length ? 'conferido no físico' : 'nada ficou'), wait ? 'warn' : (okq > 0 ? 'warn' : 'ok')); })() : ''}
          ${fmToFail(d) ? fmCard('Em TO, carga ainda não saiu', '—', 'aguardando nova leitura do SPX') : fmCard('Em TO, carga ainda não saiu', notLoaded == null ? '—' : num(notLoaded), notLoaded == null ? 'sem cargas ainda' : `de ${num(loadedQty)} pacotes em cargas`, notLoaded > 0 ? 'warn' : 'ok')}
          ${fmToFail(d) ? fmCard('Cargas', '—', 'aguardando nova leitura do SPX') : fmCard('Cargas', `${num(saiu.length)} / ${num(loads.length)}`, 'saíram / com pacotes no dia')}
          ${fmCard('Pendências de outro dia', num(pend), pend ? 'aguardando sua confirmação' : 'nada pendente', pend ? 'warn' : 'ok')}</div>
        ${fmColetaBlock(d)}
        <div class="fm-gridc">${fmChart('Recebimento por hora', fmLine(fmHoursItems(rec.teamByHour), '#38bdf8', 'pacotes', mt.rec))}${fmChart('Separação por hora', fmLine(fmHoursItems(so && so.teamByHour), '#a78bfa', 'pedidos', mt.sep))}${fmChart('Carregamento por hora', fmLine(fmHoursItems(pkg.teamByHour), '#34d399', 'pacotes', mt.car))}</div>
        <div class="fm-gridc2" style="margin-top:12px">${fmChart('Meta da hora atual', fmGauges([{ l: 'Recebimento', c: '#38bdf8', cur: (rec.teamByHour || [])[nowHour] || 0, goal: Number(mt.rec) || 0 }, { l: 'Separação', c: '#a78bfa', cur: ((so && so.teamByHour) || [])[nowHour] || 0, goal: Number(mt.sep) || 0 }, { l: 'Carregamento', c: '#34d399', cur: (pkg.teamByHour || [])[nowHour] || 0, goal: Number(mt.car) || 0 }]))}${fmChart('Cargas por situação', fmDonut([{ l: 'Saíram', v: saiu.length, c: '#34d399' }, { l: 'Aguardando saída', v: loads.filter((l) => fmLoadStatus(l, d, now)[1] === 'Carregado, aguardando saída').length, c: '#fbbf24' }, { l: 'Carregando', v: loads.filter((l) => l.status !== 'SAIU' && fmLoadStatus(l, d, now)[1] === 'Carregando').length, c: '#38bdf8' }, { l: 'Finalizadas', v: loads.filter((l) => l.status !== 'SAIU' && fmLoadStatus(l, d, now)[1] === 'Finalizado').length, c: '#94a3b8' }], 'cargas no dia'))}</div>`;
      } else if (tab === 'conta') {
        body = fmPartialBar(d, isToday) + (global.GIA_FM_CONTA ? global.GIA_FM_CONTA.painel(fmConta(d, isToday)) : '<p>Carregando a conta das 3 etapas…</p>');
      } else if (tab === 'descarga') {
        const its = (hv && hv.items) || [], fin = its.filter((x) => x.st === 3 && x.end && x.at), opn = its.filter((x) => x.st !== 3);
        const avg = fin.length ? fin.reduce((s, x) => s + (x.end - x.at), 0) / fin.length : 0;
        const first = its.reduce((m, x) => (x.at && (!m || x.at < m) ? x.at : m), 0), hrs = first ? Math.max(0.25, (now - first) / 3600000) : 0, pace = hrs && hv ? hv.recv / hrs : 0;
        const rest = opn.reduce((s, x) => s + Math.max(0, (x.qty || 0) - (x.act || 0)), 0), eta = pace > 0 && rest > 0 ? now + rest / pace * 3600000 : 0;
        body = `<div class="fm-gridk">
          ${fmCard('Motoristas', hv ? `${num(fin.length)} / ${num(hv.drivers)}` : '—', 'concluídos / total')}
          ${fmCard('Tempo médio de descarga', avg ? mm(avg / 60000) : '—', 'por motorista concluído')}
          ${fmCard('Ritmo da descarga', pace ? num(Math.round(pace)) + '/h' : '—', 'pacotes recebidos por hora')}
          ${fmCard('Previsão de término', eta ? hm(eta) : (opn.length ? '—' : 'Sem descarga aberta'), eta ? `${num(rest)} pacotes restantes (só motoristas já em descarga)` : '')}
          ${fmCard('Na fila agora', num(q.length), 'motoristas aguardando')}</div>
        <div class="fm-gridc2">${fmChart('Duração da descarga por motorista (min)', fmBars(fin.slice(-14).map((x) => ({ l: tvShort(x.driver), v: Math.round((x.end - x.at) / 60000) })), '#38bdf8', 'min'))}${fmChart('Recebimento por hora', fmLine(fmHoursItems(rec.teamByHour), '#38bdf8', 'pacotes', mt.rec))}</div>
        ${fmEsperaBlock(d, now)}
        ${q.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Fila de motoristas (chegada no hub)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Veículo</th><th>Viagem</th><th>Chegada</th><th>Esperando</th></tr></thead><tbody>${q.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.veh)}</td><td>${esc(x.lh || '—')}</td><td>${hm(x.at)}</td><td>${dur(now - x.at)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${its.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Descarga por motorista (hoje)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Motorista</th><th>Pacotes</th><th>Recebidos</th><th>Retidos</th><th>Início</th><th>Fim</th><th>Duração</th><th>Quem recebeu</th><th>Status</th></tr></thead><tbody>${its.map((x) => `<tr><td>${esc(x.driver)}</td><td>${num(x.qty)}</td><td>${num(x.act)}</td><td>${x.hold ? `<b style="color:#f59e0b">${num(x.hold)}</b>` : '0'}</td><td>${hm(x.at)}</td><td>${hm(x.end)}</td><td>${dur((x.end || now) - x.at)}</td><td>${esc(x.n)}</td><td><span class="fm-chip ${x.st === 3 ? 'on' : 'wait'}">${x.st === 3 ? 'Concluída' : 'Em andamento'}</span></td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${ritmoTable('Recebimento — ritmo por operador', 'pacotes por hora', rec.operators, 'pacotes recebidos', nowHour, isToday)}`;
      } else if (tab === 'docas') {
        const dk = d.docksOps || [], used = dk.filter((x) => x.status !== 2), free = dk.filter((x) => x.status === 2);
        const avgOcc = used.length ? used.reduce((s, x) => s + (x.occSec || 0), 0) / used.length : 0;
        body = `<div class="fm-gridk">
          ${fmCard('Docas em uso', `${num(used.length)} / ${num(dk.length)}`, `${num(free.length)} livres`)}
          ${fmCard('Tempo médio de ocupação', avgOcc ? mm(avgOcc / 60) : '—', 'das docas ocupadas agora')}
          ${fmCard('Maior ocupação', used.length ? mm(Math.max(...used.map((x) => x.occSec || 0)) / 60) : '—', 'doca ocupada há mais tempo')}
          ${fmCard('Esperando vaga', num(dk.reduce((s, x) => s + (x.waiting || 0), 0)), 'veículos aguardando doca')}</div>
        <div class="fm-gridc2">${fmChart('Tempo ocupada por doca (min)', fmBars(used.map((x) => ({ l: x.name, v: Math.round((x.occSec || 0) / 60) })), '#f59e0b', 'min'))}${fmChart('Tempo ociosa por doca (min)', fmBars(free.map((x) => ({ l: x.name, v: Math.round((x.idleSec || 0) / 60) })), '#94a3b8', 'min'))}</div>
        ${dk.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Docas (operação)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Doca</th><th>Status</th><th>Veículo</th><th>Motorista</th><th>Ocupada há</th><th>Ociosa há</th><th>Esperando</th></tr></thead><tbody>${dk.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.status === 2 ? '<span class="fm-chip on">Vazia</span>' : `<span class="fm-chip wait">Ocupada (cód. ${x.status})</span>`}</td><td>${esc(x.vehicle || '—')}</td><td>${esc(x.driver || '—')}</td><td>${x.status === 2 ? '—' : dur((x.occSec || 0) * 1000)}</td><td>${x.status === 2 ? dur((x.idleSec || 0) * 1000) : '—'}</td><td>${num(x.waiting)}</td></tr>`).join('')}</tbody></table></div></div>` : '<p style="color:var(--text-muted)">Sem dados de docas ainda.</p>'}`;
      } else if (tab === 'separacao') {
        const rc = (so && so.recent) || [], fin = rc.filter((x) => x.end && x.at);
        const avg = fin.length ? fin.reduce((s, x) => s + (x.end - x.at), 0) / fin.length : 0;
        body = `<div class="fm-gridk">
          ${fmCard('Pedidos separados', so ? num(soPk(so)) : '—', '1ª etapa (por destino)')}
          ${fmCard('2ª etapa (montagem de TOs)', so && so.stage2 ? num(so.stage2.orders) : '—', so && so.stage2 ? `${num(so.stage2.tasks)} tarefas · ${num(so.stage2.tos)} TOs` : '')}
          ${fmCard('Tarefas abertas', so ? num(so.open) : '—', so ? `${num(so.tasks)} tarefas no dia` : '')}
          ${fmCard('Tempo médio por tarefa', avg ? mm(avg / 60000) : '—', `das últimas ${num(fin.length)} concluídas`)}</div>
        <div class="fm-gridc2">${fmChart('Separação por hora (pedidos)', fmLine(fmHoursItems(so && so.teamByHour), '#a78bfa', 'pedidos', mt.sep))}${fmChart('Tempo por tarefa (min) — últimas', fmBars(fin.slice(0, 12).reverse().map((x) => ({ l: String(x.id).slice(-4), v: Math.round((x.end - x.at) / 60000) })), '#a78bfa', 'min'))}</div>
        ${rc.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Últimas tarefas de separação</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Tarefa</th><th>Operador</th><th>TOs</th><th>Pedidos</th><th>Destinos</th><th>Início</th><th>Fim</th><th>Tempo</th><th>Status</th></tr></thead><tbody>${rc.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(x.n)}</td><td>${num(x.to)}</td><td>${num(x.ord)}</td><td>${num(x.dest)}</td><td>${hm(x.at)}</td><td>${hm(x.end)}</td><td>${x.end ? dur(x.end - x.at) : dur(now - x.at)}</td><td><span class="fm-chip ${x.end ? 'on' : 'wait'}">${esc(x.st || '—')}</span></td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${ritmoTable('Separação — ritmo por operador', 'pedidos por hora', (so && so.operators) || [], 'pedidos separados', nowHour, isToday)}`;
      } else if (tab === 'carregamento') {
        const done = saiu, avgLoad = done.length ? Math.round(done.reduce((s, l) => s + (l.loadingMin || 0), 0) / done.length) : null;
        const wait = loads.filter((l) => fmLoadStatus(l, d, now)[1] === 'Carregado, aguardando saída').length;
        const dest = d.totals && d.totals.byDest ? Object.entries(d.totals.byDest).sort((a, b) => b[1] - a[1]) : [];
        const withMin = loads.filter((l) => l.loadingMin);
        body = `<div class="fm-gridk">
          ${fmCard('Cargas', `${num(done.length)} / ${num(loads.length)}`, 'saíram / com pacotes')}
          ${fmCard('Aguardando saída', num(wait), 'sem TO novo há 30 min', wait ? 'warn' : '')}
          ${fmCard('Tempo médio de carregamento', avgLoad == null ? '—' : mm(avgLoad), 'do 1.º ao último TO (cargas que saíram)')}
          ${fmCard('Pacotes carregados', num(loadedQty), `${num(loads.reduce((s, l) => s + (l.tos || 0), 0))} TOs`)}
          ${fmCard('Em TO, carga ainda não saiu', notLoaded == null ? '—' : num(notLoaded), notLoaded == null ? 'sem cargas ainda' : `de ${num(loadedQty)} pacotes em cargas`, notLoaded > 0 ? 'warn' : 'ok')}</div>
        <div class="fm-gridc2">${fmChart('Carregamento por hora (pacotes)', fmLine(fmHoursItems(pkg.teamByHour), '#34d399', 'pacotes', mt.car))}${fmChart('Tempo de carregamento por destino (min)', fmBars(withMin.slice(0, 14).map((l) => ({ l: String(l.dest || l.lh || '').slice(0, 10), v: Math.round(l.loadingMin) })), '#34d399', 'min'))}</div>
        ${dest.length ? `<div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Carregado por destino (TOs)</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${dest.map(([k, v]) => `<span class="fm-chip on">${esc(k)}: ${num(v)}</span>`).join('')}</div></div>` : ''}
        <div class="fm-glass" style="margin:12px 0"><div class="fm-gt">Cargas por destino / doca</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Viagem LH</th><th>Destino</th><th>TOs</th><th>Pacotes</th><th>Início</th><th>Último TO</th><th>Carregamento</th><th>Saída (aprox.)</th><th>Status</th></tr></thead><tbody>
          ${loads.length ? loads.map((l) => { const s = fmLoadStatus(l, d, now); return `<tr><td>${esc(l.lh || '—')}</td><td>${esc(l.dest)}</td><td>${num(l.tos)}</td><td>${num(l.qty)}</td><td>${hm(l.firstDone || l.firstCreate)}</td><td>${hm(l.lastDone)}</td><td>${l.loadingMin ? mm(l.loadingMin) : '—'}</td><td>${hm(l.departAt)}</td><td><span class="fm-chip ${s[0]}">${s[1]}</span></td></tr>`; }).join('') : '<tr><td colspan="9" style="color:var(--text-muted)">Sem cargas ainda.</td></tr>'}</tbody></table></div></div>
        ${ritmoTable('Carregamento — ritmo por operador', 'pacotes por hora', pkg.operators, 'pacotes alocados em TOs', nowHour, isToday)}`;
      } else if (tab === 'pendencias') {
        body = fmSecPend(d, day, isToday);
      } else {
        body = `${fmTripsBlock(d)}
          ${fmDetalhesExtra(d)}
          ${d.history && d.history.length > 1 ? `<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;color:var(--text-muted)">Linha do tempo (a cada ~5 min)</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>Hora</th><th>Coleta (total)</th><th>Descarga (pacotes)</th><th>Separados</th><th>Recebido</th><th>TOs</th><th>Fila</th><th>Docas</th></tr></thead><tbody>${d.history.slice(-24).reverse().map((p) => `<tr><td>${hm(p.t)}</td><td>${p.pkT == null ? '—' : num(p.pkT)}</td><td>${p.hv == null ? '—' : num(p.hv)}</td><td>${p.ss == null ? '—' : num(p.ss)}</td><td>${p.rc == null ? '—' : num(p.rc)}</td><td>${p.pack == null ? '—' : num(p.pack)}</td><td>${p.q == null ? '—' : p.q}</td><td>${p.dk == null ? '—' : p.dk}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
          <details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;color:var(--text-muted)">Pedidos de coleta por status do SPX</summary><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${pk && pk.byStatus ? Object.entries(pk.byStatus).filter(([, v]) => v > 0).map(([k, v]) => `<span class="fm-chip on">${esc(PK_ST[k] || ('status ' + k))}: ${num(v)}</span>`).join('') : '—'}</div></details>`;
      }
    }
    box.innerHTML = fmExtBanner(o, isToday) + `<div class="fm-glass" style="margin-bottom:12px">
      <div class="panel-title"><span>Operação FM no SPX · ${esc(d && d.station ? d.station.name : (o.stations[o.sel] || {}).name || 'sem estação')}</span>
        <span>${inteiro ? '<button class="btn btn-sm" id="fm-tv-open" title="3 processos numa tela, para TV/monitor">Modo TV</button>' : ''} ${opStatusHtml(d, isToday)} ${inteiro ? opCloseBtn(d, isToday) : ''}</span></div>
      <div class="fm-row">
        <select id="fm-ops-station" class="form-control">${names.length ? names.map(([k, v]) => `<option value="${esc(k)}" ${o.sel === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('') : '<option>Nenhuma estação FM enviada pela extensão ainda</option>'}</select>
        <label style="display:flex;gap:6px;align-items:center">Data <input id="fm-ops-date" type="date" class="form-control" value="${esc(day)}" max="${esc(todayStr())}"></label>
        <button class="btn btn-secondary btn-sm" id="fm-ops-today">Hoje</button>
        <small style="color:var(--text-muted)">Cada dia fica salvo por data (não zera no SPX).</small></div></div>
      <div class="fm-main">${body}</div>`;
    if (inteiro) fmNotifyCheck(d, o);
    const s2 = $('fm-ops-station'); if (s2) s2.onchange = () => { o.sel = s2.value; opsBindDay(); };
    const dt = $('fm-ops-date'); if (dt) dt.onchange = () => { o.date = dt.value && dt.value !== todayStr() ? dt.value : ''; o.data = null; opsBindDay(); fmOpsRender(); };
    const bt = $('fm-ops-today'); if (bt) bt.onclick = () => { o.date = ''; o.data = null; opsBindDay(); fmOpsRender(); };
  }
  document.addEventListener('click', async (ev) => {
    const t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
    const tb = t.closest('[data-fm-tab]');
    if (tb) { st.ops.tab = tb.dataset.fmTab; fmOpsRender(); return; }
    const z = t.closest('.fm-zoomable');
    if (z && !t.closest('#gia-fm-tv')) { fmZoomOpen(z); return; }
    const bk = t.closest('[data-fm-bulk]');
    if (bk) {
      const o = st.ops, d = o.data; if (!o.sel || !d) return;
      const grp = bk.dataset.fmBulk, v = bk.dataset.v, list = fmPending(d).filter((x) => !x.v && (grp === 'piso' ? x.kind === 'piso' : x.kind !== 'piso'));
      if (!list.length) return;
      const qtd = list.reduce((n, x) => n + (x.qty || 0), 0);
      if (!confirm(v === 'ok' ? `Confirmar ${list.length} item(ns)${qtd ? ' — ' + num(qtd) + ' pacotes' : ''}? Você conferiu no físico?` : `Descartar ${list.length} item(ns) como erro do sistema? Eles serão ignorados.`)) return;
      const day = o.date || todayStr(), by = String((user() || {}).name || (user() || {}).id || '');
      try { await Promise.all(list.map((p) => fbSet(`giaFmDay/${o.sel}/${day}/confirm/${p.key}`, { v, kind: p.kind, label: p.label, qty: p.qty || 0, by, at: nowIso(), bulk: true }))); } catch (e) { alert('Não foi possível salvar: ' + (e && e.message || e)); }
      return;
    }
    const qb = t.closest('[data-fm-qty]');
    if (qb) {
      const o = st.ops, d = o.data; if (!o.sel || !d) return;
      const p = fmPending(d).find((x) => x.key === qb.dataset.fmQty); if (!p) return;
      const day = o.date || todayStr(), by = String((user() || {}).name || (user() || {}).id || '');
      const m = modal(`<h3>Quantidade confirmada</h3><p style="font-size:13px;color:var(--text-muted)">${esc(p.label)}</p><label>Quantos pacotes você contou no físico?</label><input id="fm-qty-in" type="number" min="0" step="1" value="${p.qty || 0}" style="width:100%"><div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-secondary btn-sm" data-close>Cancelar</button><button class="btn btn-primary btn-sm" id="fm-qty-ok">Confirmar</button></div>`, (mm2, close) => {
        mm2.querySelector('[data-close]').onclick = close;
        mm2.querySelector('#fm-qty-ok').onclick = async () => {
          const q = Math.max(0, Math.round(Number(mm2.querySelector('#fm-qty-in').value) || 0));
          try { await fbSet(`giaFmDay/${o.sel}/${day}/confirm/${p.key}`, { v: 'ok', kind: p.kind, label: p.label, qty: q, qtyOriginal: p.qty || 0, by, at: nowIso() }); close(); } catch (e) { alert('Não foi possível salvar: ' + (e && e.message || e)); }
        };
      });
      return;
    }
    const cf = t.closest('[data-fm-conf]');
    if (cf) {
      const o = st.ops, d = o.data; if (!o.sel || !d) return;
      const p = fmPending(d).find((x) => x.key === cf.dataset.fmConf); if (!p) return;
      const day = o.date || todayStr(), v = cf.dataset.v, by = String((user() || {}).name || (user() || {}).id || '');
      try { await fbSet(`giaFmDay/${o.sel}/${day}/confirm/${p.key}`, v ? { v, kind: p.kind, label: p.label, qty: p.qty || 0, by, at: nowIso() } : null); } catch (e) { alert('Não foi possível salvar: ' + (e && e.message || e)); }
    }
  });

  /* ================= Ritmo FM: ranking por operador (recebimento e carregamento), do que mais bipou ao que menos ================= */
  function ritmoTable(title, sub, rows, unit, nowHour, isToday) {
    const list = (rows || []).map((r) => {
      const h = Object.entries(r.h || {}).map(([k, v]) => [Number(k), Number(v) || 0]).filter(([, v]) => v > 0);
      const active = h.length || 1, best = h.reduce((m, [, v]) => Math.max(m, v), 0);
      const last = isToday ? ((r.h && (r.h[nowHour] || r.h[String(nowHour)])) || 0) : (h.length ? h[h.length - 1][1] : 0);
      return { ...r, avg: Math.round((r.total || 0) / active), best, last, activeH: h.length };
    });
    const max = Math.max(1, ...list.map((r) => r.total || 0)), sum = list.reduce((s, r) => s + (r.total || 0), 0);
    const teamAvg = list.length ? Math.round(sum / list.length) : 0;
    return `<div class="panel-box" style="margin-bottom:12px"><div class="panel-title"><span>${title}</span><small style="color:var(--text-muted)">${sub}</small></div>
      <div class="fm-kpis"><div class="fm-kpi"><small>Total</small><b>${num(sum)}</b><span>${unit}</span></div><div class="fm-kpi"><small>Operadores</small><b>${num(list.length)}</b><span>com produção no dia</span></div><div class="fm-kpi"><small>Média por operador</small><b>${num(teamAvg)}</b><span>${unit}</span></div></div>
      ${list.length ? `<div style="overflow:auto;margin-top:8px"><table class="data-table"><thead><tr><th>#</th><th>Operador</th><th>Total</th><th>% do time</th><th>Média/h ativa</th><th>${isToday ? 'Hora atual' : 'Última hora'}</th><th>Melhor hora</th><th>Diferença p/ líder</th><th style="min-width:140px">Ritmo</th></tr></thead><tbody>
        ${list.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.n)} <small>${esc(r.o)}</small></td><td><b>${num(r.total)}</b></td><td>${sum ? Math.round((r.total || 0) / sum * 100) : 0}%</td><td>${num(r.avg)}</td><td>${num(r.last)}</td><td>${num(r.best)}</td><td>${i === 0 ? '—' : '-' + num(list[0].total - (r.total || 0))}</td><td><div style="background:rgba(148,163,184,.2);border-radius:4px;height:10px"><div style="height:10px;border-radius:4px;width:${Math.round((r.total || 0) / max * 100)}%;background:${i === 0 ? '#10b981' : (i === list.length - 1 && list.length > 2 ? '#f59e0b' : 'var(--primary,#2563eb)')}"></div></div></td></tr>`).join('')}
      </tbody></table></div>` : '<p style="color:var(--text-muted);margin:8px 0">Sem produção neste dia ainda.</p>'}</div>`;
  }
  function ritmoHtml(d, day, isToday) {
    if (!d) return '<p style="color:var(--text-muted)">Sem dados do FM para esta data. A extensão grava aqui quando o SPX estiver na estação FM Hub.</p>';
    const rec = d.receiving || {}, pk = d.packing || {};
    const nowHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit', hour12: false }).format(new Date())) % 24;
    return ritmoTable('Recebimento (descarga) — ritmo por operador', 'pacotes por hora (tarefas concluídas + abertas, ao vivo)', rec.operators, 'pacotes recebidos', nowHour, isToday)
      + ritmoTable('Separação (Sorting / classificação assistida) — ritmo por operador', 'pedidos separados, por hora', (d.sorting && d.sorting.operators) || [], 'pedidos separados', nowHour, isToday)
      + ritmoTable('Carregamento (criação de TOs / alocação) — ritmo por operador', 'TOs com pacotes, por hora', pk.operators, 'pacotes alocados em TOs', nowHour, isToday);
  }
  function ritmoRender() {
    const box = $('fm-ritmo-root'); if (!box) return;
    opsListen();
    const o = st.ops, day = o.date || todayStr(), isToday = day === todayStr();
    if (o.sel && !o.unsubDay) opsBindDay();
    const names = Object.entries(o.stations);
    box.innerHTML = fmExtBanner(o, isToday) + `<div class="panel-box" style="margin-bottom:12px"><div class="panel-title"><span>Ritmo FM · ${esc((o.data && o.data.station && o.data.station.name) || (o.stations[o.sel] || {}).name || 'sem estação')}</span>
      <span><button class="btn btn-secondary btn-sm" id="fm-meta-open" title="Definir a meta por hora de cada processo">🎯 Metas</button> <button class="btn btn-sm" id="fm-tv-open" title="3 processos numa tela, para TV/monitor">Modo TV</button> ${opStatusHtml(o.data, isToday)} ${opCloseBtn(o.data, isToday)}</span></div>
      <div class="fm-row"><select id="fm-rt-station" class="form-control">${names.length ? names.map(([k, v]) => `<option value="${esc(k)}" ${o.sel === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('') : '<option>Nenhuma estação FM enviada pela extensão ainda</option>'}</select>
      <label style="display:flex;gap:6px;align-items:center">Data <input id="fm-rt-date" type="date" class="form-control" value="${esc(day)}" max="${esc(todayStr())}"></label><button class="btn btn-secondary btn-sm" id="fm-rt-today">Hoje</button></div></div>${ritmoHtml(o.data, day, isToday)}`;
    const a = $('fm-rt-station'); if (a) a.onchange = () => { o.sel = a.value; opsBindDay(); };
    const b = $('fm-rt-date'); if (b) b.onchange = () => { o.date = b.value && b.value !== todayStr() ? b.value : ''; o.data = null; opsBindDay(); ritmoRender(); };
    const c = $('fm-rt-today'); if (c) c.onclick = () => { o.date = ''; o.data = null; opsBindDay(); ritmoRender(); };
  }


  /* ================= MODO TV: 3 processos numa tela, ranking com rolagem automática e alertas de queda/parada ================= */
  const TV = { open: false, fila: [], timer: 0, raf: 0, scroll: {}, cfg: { drop: 0.3, idleMin: 10, minElapsedMin: 15 } };
  function tvShort(n) {
    const p = String(n || '').trim().toLowerCase().split(/\s+/).filter((x) => x && !['da', 'de', 'do', 'das', 'dos', 'e'].includes(x));
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    return p.length <= 1 ? cap(p[0] || '—') : cap(p[0]) + ' ' + cap(p[p.length - 1]);
  }
  /* Completa o dia recebido: etapa que veio zerada por falha de leitura volta com o último bloco bom (com os auxiliares), sempre marcado em d._fb. */
  /* Tudo o que vem do banco passa por aqui: ignora gravação sem leitura de extensão antiga e completa etapa zerada com a última boa */
  const fmLimpa = (d) => { try { if (global.GIA_FM_CONTA) global.GIA_FM_CONTA.guarda(d); } catch (_) {} try { fmFill(d); } catch (_) {} return d; };
  global.giaFmLimpa = fmLimpa;
  const fmGoodMem = {};
  function fmFill(d) {
    if (!d || !d.day) return d;
    const sid = (d.station && d.station.id) || '', at = Date.parse(d.updatedAt || '') || Date.now(), fb = {};
    const read = (k) => { const key = `giaFmBlk_${sid}_${k}`; let m = fmGoodMem[key]; if (!m) { try { m = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { m = null; } } return m && m.day === d.day ? m : null; };
    const save = (k, v) => { const key = `giaFmBlk_${sid}_${k}`, sig = JSON.stringify(v), p = fmGoodMem[key]; fmGoodMem[key] = { day: d.day, t: at, v }; if (p && p.sig === sig) { fmGoodMem[key].sig = sig; return; } fmGoodMem[key].sig = sig; try { localStorage.setItem(key, JSON.stringify({ day: d.day, t: at, v })); } catch (_) {} };
    const rt = Number((d.receiving || {}).total) || 0, pt = Number((d.packing || {}).total) || 0, hv = d.handovers || {}, s2 = (d.sorting || {}).stage2 || {};
    if (rt > 0) save('rec', d.receiving);
    else {
      const m = read('rec'), its = Object.values(hv.items || {}).filter((x) => x && Number(x.act) > 0);
      const sum = its.reduce((a, x) => a + Number(x.act), 0);
      if (m && Number(m.v.total) >= sum) { d.receiving = m.v; fb.rc = { v: Number(m.v.total), t: m.t }; }
      else if (sum > 0) {                                        // sem bloco guardado: quem recebeu vem da descarga dos motoristas
        const ops = {}, team = Array(24).fill(0); let last = 0;
        its.forEach((x) => { const t = Number(x.end) || Number(x.at) || 0, h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit', hour12: false }).format(new Date(t))) % 24, q = Number(x.act); team[h] += q; last = Math.max(last, t); const o = ops[x.o] || (ops[x.o] = { o: x.o, n: x.n, total: 0, rts: 0, h: {}, lastAt: 0 }); o.total += q; o.rts += 1; o.h[h] = (o.h[h] || 0) + q; o.lastAt = Math.max(o.lastAt, t); });
        d.receiving = { total: sum, doneTotal: sum, done: its.length, doing: 0, teamByHour: team, operators: Object.values(ops).sort((a, b) => b.total - a.total) };
        fb.rc = { v: sum, t: last || at, src: 'desc' };
      }
    }
    if (pt > 0) { save('pack', d.packing); if (d.loads) save('loads', d.loads); }
    else if (Number(s2.tos) > 0 || read('pack')) { const m = read('pack'), l = read('loads'); if (m) { d.packing = m.v; if (l) d.loads = l.v; fb.pack = { v: Number(m.v.total), t: m.t }; } }
    if (fb.rc || fb.pack) d._fb = fb;
    return d;
  }
  /* Último sinal de cada auxiliar em qualquer etapa. RT aberta: o SPX não muda a hora da tarefa a cada bipe, então vale o momento em que o total dele cresceu. */
  const fmSeen = {};
  function fmLastOps(rec, so, pk) {
    const out = {}, up = (o, t) => { if (o && t) out[o] = Math.max(out[o] || 0, Number(t) || 0); }, now = Date.now();
    [rec.operators, so.operators, so.operators2, pk.operators].forEach((l) => Object.values(l || {}).forEach((x) => { if (x) up(x.o, x.lastAt); }));
    Object.values(rec.operators || {}).forEach((x) => { if (!x || !(Number(x.live) > 0)) return; const p = fmSeen[x.o], v = Number(x.total) || 0; if (!p || v !== p.v) fmSeen[x.o] = { v, t: now }; up(x.o, fmSeen[x.o].t); });
    return out;
  }
  function tvProc(title, color, total, teamByHour, ops, nowHour, minInHour, live, goal) {
    const hrs = (teamByHour || []).map((v) => Number(v) || 0);
    const cur = hrs[nowHour] || 0;
    const prevH = []; for (let h = nowHour - 1; h >= 0 && prevH.length < 3; h--) if (hrs[h] > 0) prevH.push(hrs[h]);
    const base = prevH.length ? prevH.reduce((a, b) => a + b, 0) / prevH.length : 0;
    const proj = minInHour >= 5 ? cur / (minInHour / 60) : cur;
    const alerts = [];
    let teamLast = 0; (ops || []).forEach((r) => { teamLast = Math.max(teamLast, Number(r.lastAt) || 0, Number(r.live) > 0 ? (TV.lastOp || {})[r.o] || 0 : 0); });
    const now = Date.now(), idleMs = TV.cfg.idleMin * 60000;
    let status = 'ok', delta = null;
    goal = Number(goal) || 0;
    const hit = goal > 0 && cur >= goal;
    if (live && goal > 0 && minInHour >= TV.cfg.minElapsedMin) {
      delta = Math.round((proj / goal - 1) * 100);
      if (proj < goal * (1 - TV.cfg.drop)) { status = 'warn'; alerts.push(`${title}: no ritmo atual fecha a hora em ${num(Math.round(proj))}, meta ${num(goal)}/h`); }
    } else if (live && !goal && base > 0 && minInHour >= TV.cfg.minElapsedMin) {
      delta = Math.round((proj / base - 1) * 100);
      if (proj < base * (1 - TV.cfg.drop)) { status = 'warn'; alerts.push(`${title}: ritmo ${Math.abs(delta)}% abaixo da média das últimas horas`); }
    }
    if (live && total > 0 && teamLast && now - teamLast >= idleMs) { status = 'bad'; alerts.push(`${title} parado há ${Math.round((now - teamLast) / 60000)} min`); }
    const rows = (ops || []).map((r) => {
      const h = r.h || {}, avgH = Object.entries(h).filter(([k, v]) => Number(k) < nowHour && Number(v) > 0).map(([, v]) => Number(v));
      const avg = avgH.length ? avgH.reduce((a, b) => a + b, 0) / avgH.length : 0, c = Number(h[nowHour] || h[String(nowHour)]) || 0;
      const rp = minInHour >= 5 ? c / (minInHour / 60) : c;
      const idle = r.lastAt ? now - Math.max(r.lastAt, (TV.lastOp || {})[r.o] || 0) : 0;   // bipou em outra etapa agora = trabalhando
      let st = 'ok', tag = '';
      const outra = live && idle < idleMs && now - (r.lastAt || 0) >= idleMs; if (outra) tag = 'em outra etapa'; else if (live && r.lastAt && idle >= idleMs && idle < 90 * 60000) { st = 'bad'; tag = `sem bipar há ${Math.round(idle / 60000)} min`; alerts.push(`${tvShort(r.n)} (${title}) sem bipar há ${Math.round(idle / 60000)} min`); }
      else if (live && avg > 0 && minInHour >= TV.cfg.minElapsedMin && rp < avg * (1 - TV.cfg.drop)) { st = 'warn'; tag = `ritmo ↓ ${Math.round((1 - rp / avg) * 100)}%`; }
      return { n: tvShort(r.n), total: Number(r.total) || 0, cur: c, st, tag };
    });
    const max = Math.max(1, ...rows.map((r) => r.total));
    const sev = (s) => (s === 'bad' ? 2 : s === 'warn' ? 1 : 0);
    const top3 = rows.slice(0, 3), warnRows = rows.slice(3).filter((r) => sev(r.st) > 0).sort((a, b) => sev(b.st) - sev(a.st) || b.total - a.total).slice(0, 3);
    const head = [...top3, ...warnRows].sort((a, b) => b.total - a.total);
    const headSet = new Set(head);
    const tail = rows.filter((r) => !headSet.has(r));
    const line = (r) => `<div class="tv-r tv-${r.st}"><span class="tv-n">${esc(r.n)}${r.tag ? ` <em>${esc(r.tag)}</em>` : ''}</span><span class="tv-v">${num(r.total)}<small>${num(r.cur)}/h</small></span><i style="width:${Math.round(r.total / max * 100)}%"></i></div>`;
    const first = hrs.findIndex((v) => v > 0), from = first < 0 ? Math.max(0, nowHour - 7) : Math.max(first, nowHour - 11);
    const bars = []; for (let h = from; h <= nowHour; h++) bars.push([h, hrs[h] || 0]);
    const mh = Math.max(1, goal, ...bars.map((b) => b[1]));
    const chart = bars.map(([h, v]) => `<div class="tv-b${h === nowHour ? ' now' : ''}"><i style="height:${Math.max(3, Math.round(v / mh * 100))}%"></i><small>${h}h</small></div>`).join('');
    const key = title.replace(/\W/g, '');
    const html = `<section class="tv-col tv-s-${status}" style="--c:${color}"><header><h2>${esc(title)}</h2>${status !== 'ok' ? `<span class="tv-flag">${status === 'bad' ? 'PARADO' : 'ABAIXO DA META'}</span>` : (hit ? '<span class="tv-flag" style="background:#10b981">META BATIDA ✔</span>' : '')}</header>
      <div class="tv-big"><b>${num(total)}</b><span>${num(cur)} na hora atual${goal > 0 ? ` · meta ${num(goal)}/h${delta != null ? ` · <u class="${delta < 0 ? 'neg' : 'pos'}">${delta > 0 ? '+' : ''}${delta}%</u>` : ''}` : (delta != null ? ` · <u class="${delta < 0 ? 'neg' : 'pos'}">${delta > 0 ? '+' : ''}${delta}%</u> vs média` : '')}</span></div>
      <div class="tv-chart">${goal > 0 ? `<div class="tv-goal" style="bottom:calc(${Math.round(goal / mh * 100)}% * .82 + 1.6vh)"><em>meta ${num(goal)}/h</em></div>` : ''}${chart}</div>
      <div class="tv-head">${head.map(line).join('') || '<p class="tv-empty">Sem produção ainda</p>'}</div>
      <div class="tv-list" data-k="${key}">${tail.map(line).join('')}</div></section>`;
    return { html, alerts, hit, status, title };
  }
  function tvRender() {
    const root = document.getElementById('gia-fm-tv'); if (!root) return;
    const o = st.ops, d = o.data, today = !o.date || o.date === todayStr();
    const keep = {}; root.querySelectorAll('.tv-list').forEach((l) => { keep[l.dataset.k] = l.scrollTop; });
    if (!d) { root.querySelector('.tv-body').innerHTML = '<p class="tv-empty" style="font-size:3vh;text-align:center;padding-top:20vh">Sem dados do FM ainda. Abra o SPX do FM no PC com a extensão.</p>'; return; }
    const nowHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit', hour12: false }).format(new Date())) % 24;
    const minInHour = new Date().getMinutes() + new Date().getSeconds() / 60;
    const live = today && !d.closed;
    const rec = d.receiving || {}, so = d.sorting || {}, pk = d.packing || {};
    try { const ct = root.querySelector('.tv-conta'); if (ct && global.GIA_FM_CONTA) ct.innerHTML = global.GIA_FM_CONTA.tira(fmConta(d, today)); } catch (_) {}
    if (d.closed) { root.querySelector('.tv-alerts').className = 'tv-alerts'; root.querySelector('.tv-alerts').innerHTML = ''; root.querySelector('.tv-body').innerHTML = tvThanks(d, rec, so, pk); root.querySelector('.tv-body').className = 'tv-body tv-end'; root.querySelector('.tv-sub').innerHTML = `Turno finalizado ${esc(hhmm(d.closed.at))}`; root.querySelector('.tv-title').textContent = `${(d.station && d.station.name) || 'FM'} · ${d.day || ''}`; return; }
    root.querySelector('.tv-body').className = 'tv-body';
    const mt = o.meta || {};
    /* Etapa cuja leitura falhou agora: sem alerta de "parado" (o número está atrasado, não a equipe) e sem 0 falso. */
    const errs = today ? Object.values(d.apiErrors || {}).map((x) => String(x).split(':')[0]) : [];
    const lk = (n) => live && !errs.includes(n);
    /* Painel continua normal, com os auxiliares; só ganha a hora da leitura. */
    const marca = (p, g) => { p.alerts = []; p.html = p.html.replace('</header>', '<span class="tv-flag" style="background:#475569;color:#fff">' + (g.src === 'desc' ? 'PELA DESCARGA' : 'LEITURA DAS ' + hm(g.t)) + '</span></header>'); return p; };
    TV.lastOp = fmLastOps(rec, so, pk);
    const P = [tvProc('Recebimento', '#38bdf8', rec.total, rec.teamByHour, rec.operators, nowHour, minInHour, lk('recebimento') && !(d._fb && d._fb.rc), mt.rec),
      tvProc('Separação', '#a78bfa', soPk(so), so.teamByHour, so.operators, nowHour, minInHour, lk('separação'), mt.sep),
      tvProc('Carregamento', '#34d399', pk.total, pk.teamByHour, pk.operators, nowHour, minInHour, lk('TOs') && !(d._fb && d._fb.pack), mt.car)];
    { const gR = fmLastGood(d, 0, 'rc'), gP = fmLastGood(d, 0, 'pack');
      if (gR) marca(P[0], gR);
      if (gP) marca(P[2], gP);
      else if (fmToFail(d)) {                                    // sem carregamento guardado: mostra quem está montando as TOs (2ª etapa da separação), sem inventar total
        const o2 = Object.values(so.operators2 || {}), q = tvProc('Carregamento', '#34d399', 0, so.teamByHour2, o2, nowHour, minInHour, false, 0);
        q.alerts = []; q.html = q.html.replace(/<div class="tv-big">.*?<\/div>/s, '<div class="tv-big"><b>—</b><span>sem leitura do carregamento · abaixo, quem montou as TOs (2ª separação)</span></div>'); P[2] = q; } }
    const al = P.flatMap((p) => p.alerts);
    { const ex = today ? fmExtProblem(o) : ''; if (ex) al.unshift(ex); }
    const age = d.updatedAt ? Date.now() - Date.parse(d.updatedAt) : Infinity;
    const stale = today && !d.closed && age > 4 * 60000;
    root.querySelector('.tv-title').textContent = `${(d.station && d.station.name) || 'FM'} · ${d.day || ''}`;
    root.querySelector('.tv-clock').textContent = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }).format(new Date());
    root.querySelector('.tv-sub').innerHTML = d.closed ? 'Turno finalizado' : (stale ? `<b class="neg">Dados sem atualizar há ${Math.round(age / 60000)} min</b>` : `Ao vivo · atualizado ${esc(hhmm(d.updatedAt))}`) + (d.opStart ? ` · operação desde ${esc(hhmm(d.opStart))}` : '');
    const ab = root.querySelector('.tv-alerts');
    ab.className = 'tv-alerts' + (al.length ? ' on' : '');
    ab.innerHTML = al.length ? `<span>⚠</span><div>${al.slice(0, 4).map((a) => `<b>${esc(a)}</b>`).join('')}${al.length > 4 ? `<b>+${al.length - 4} alertas</b>` : ''}</div>` : '<span class="ok">✔ Operação dentro do ritmo</span>';
    root.querySelector('.tv-body').innerHTML = P.map((p) => p.html).join('');
    root.querySelectorAll('.tv-list').forEach((l) => { if (keep[l.dataset.k] != null) l.scrollTop = keep[l.dataset.k]; });
    if (live && !document.hidden) fmNotifyFire(P, nowHour);   // mesmos cartões das outras abas, com a conta que a TV já fez
  }
  function tvAuto() {
    if (!TV.open) return;
    const t = performance.now();
    document.querySelectorAll('#gia-fm-tv .tv-list').forEach((l) => {
      const k = l.dataset.k, s = TV.scroll[k] || (TV.scroll[k] = { w: t + 3000, last: t, hover: false });
      if (!l._tvBound) { l._tvBound = 1; l.addEventListener('mouseenter', () => { TV.scroll[k].hover = true; }); l.addEventListener('mouseleave', () => { TV.scroll[k].hover = false; }); }
      const dt = Math.min(100, t - s.last); s.last = t;
      const max = l.scrollHeight - l.clientHeight; if (max <= 2 || s.hover || t < s.w) return;
      if (l.scrollTop >= max - 1) { s.w = t + 3000; if (!s.back) { s.back = true; } l.scrollTop = 0; s.w = t + 2500; s.back = false; return; }
      l.scrollTop = Math.min(max, l.scrollTop + dt * 0.025);
    });
    TV.raf = requestAnimationFrame(tvAuto);
  }
  function tvClose() {
    TV.open = false; clearInterval(TV.timer); cancelAnimationFrame(TV.raf);
    const r = document.getElementById('gia-fm-tv'), tb = document.getElementById('fm-toasts'); if (tb) document.body.appendChild(tb); if (r) r.remove();
    TV.fila.splice(0).forEach((x) => giaFmToast(...x));
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {}
  }
  function tvOpen() {
    if (TV.open) return; injectCss();
    const o = st.ops; if (o.date) { o.date = ''; o.data = null; opsBindDay(); }
    const root = document.createElement('div'); root.id = 'gia-fm-tv';
    root.innerHTML = `<div class="tv-top"><div><div class="tv-title">FM</div><div class="tv-sub"></div></div><div class="tv-clock"></div><button class="tv-x" title="Fechar (Esc)">✕</button></div><div class="tv-alerts"></div><div class="tv-conta"></div><div class="tv-body"></div>`;
    document.body.appendChild(root); TV.open = true; TV.scroll = {};
    { const tb = document.getElementById('fm-toasts'); if (tb) root.appendChild(tb); }   // em tela cheia só aparece o que está dentro da TV
    root.querySelector('.tv-x').onclick = tvClose;
    document.addEventListener('keydown', function esc1(e) { if (!TV.open) { document.removeEventListener('keydown', esc1); return; } if (e.key === 'Escape') { tvClose(); document.removeEventListener('keydown', esc1); } });
    try { if (root.requestFullscreen) root.requestFullscreen().catch(() => {}); } catch (_) {}
    tvRender(); TV.timer = setInterval(tvRender, 3000); TV.raf = requestAnimationFrame(tvAuto);
  }
  document.addEventListener('click', (ev) => { if (ev.target && ev.target.closest && ev.target.closest('#fm-tv-open')) tvOpen(); });


  const TV_MSGS = [
    'Cada pacote que passou pelas suas mãos hoje chegou ao destino por causa de vocês. Obrigado, equipe!',
    'Turno cumprido com garra! O cliente vai receber no prazo porque vocês não pararam. Descansem com orgulho!',
    'Vocês fizeram a diferença hoje. Equipe unida, operação forte. Muito obrigado por cada bipada!',
    'Resultado de quem joga junto: cada um fez a sua parte e o time inteiro venceu. Parabéns, equipe!',
    'Missão dada é missão cumprida. Obrigado pela dedicação, pelo ritmo e pelo cuidado com cada pacote!',
  ];
  function tvThanks(d, rec, so, pk) {
    const t0 = d.opStart ? Date.parse(d.opStart) : 0, t1 = Date.parse(d.closed.at), dur = t0 && t1 > t0 ? fmDur(t1 - t0) : '';
    const idx = (Number(String(d.day || '').replace(/\D/g, '')) || 0) % TV_MSGS.length;
    const card = (t, v, c) => `<div class="tv-kc" style="--c:${c}"><small>${t}</small><b>${num(v)}</b></div>`;
    return `<div class="tv-thanks"><div class="tv-emoji">👏🚚📦</div><h1>Turno finalizado!</h1><p>${esc(TV_MSGS[idx])}</p>
      <div class="tv-kcs">${card('Pacotes recebidos', rec.total, '#38bdf8')}${card('Pedidos separados', soPk(so), '#a78bfa')}${card('Pacotes carregados', pk.total, '#34d399')}</div>
      ${dur ? `<div class="tv-dur">Operação de ${esc(hhmm(t0))} às ${esc(hhmm(t1))} · ${esc(dur)}</div>` : ''}<h3>Obrigado, equipe FM! 💙</h3></div>`;
  }
  function metaDialog() {
    const o = st.ops; if (!o.sel) return; const m = o.meta || {};
    const w = document.createElement('div'); w.id = 'fm-meta-dlg';
    w.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center';
    w.innerHTML = `<div class="panel-box" style="min-width:320px;max-width:92vw"><div class="panel-title"><span>🎯 Meta por hora (equipe)</span></div>
      <p style="font-size:12px;color:var(--text-muted)">Usada no Modo TV: alerta quando o ritmo da hora ficar abaixo da meta. Deixe em branco para comparar só com a média do dia.</p>
      <label style="display:block;margin:6px 0">Recebimento (pacotes/h)<input id="mt-rec" type="number" min="0" class="form-control" value="${esc(m.rec || '')}"></label>
      <label style="display:block;margin:6px 0">Separação (pedidos/h)<input id="mt-sep" type="number" min="0" class="form-control" value="${esc(m.sep || '')}"></label>
      <label style="display:block;margin:6px 0">Carregamento (pacotes/h)<input id="mt-car" type="number" min="0" class="form-control" value="${esc(m.car || '')}"></label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn btn-secondary btn-sm" id="mt-no">Cancelar</button><button class="btn btn-sm" id="mt-ok">Salvar</button></div></div>`;
    document.body.appendChild(w);
    w.querySelector('#mt-no').onclick = () => w.remove();
    w.querySelector('#mt-ok').onclick = async () => {
      const g = (i) => Math.max(0, Math.round(Number(w.querySelector(i).value) || 0));
      const v = { rec: g('#mt-rec'), sep: g('#mt-sep'), car: g('#mt-car'), by: String((user() || {}).name || (user() || {}).id || ''), at: nowIso() };
      try { await fbSet(`giaFm/cfg_${o.sel}/meta`, v); o.meta = v; w.remove(); try { ritmoRender(); } catch (_) {} } catch (e) { alert('Não foi possível salvar a meta: ' + (e && e.message || e)); }
    };
  }
  document.addEventListener('click', (ev) => { if (ev.target && ev.target.closest && ev.target.closest('#fm-meta-open')) metaDialog(); });


  /* ================= Notificações em vidro/3D (3 modelos) ================= */
  const FM_TOAST_SEEN = {};
  function giaFmToast(model, title, msg, ms) {
    try {
      let box = document.getElementById('fm-toasts'); if (!box) { box = document.createElement('div'); box.id = 'fm-toasts'; (document.getElementById('gia-fm-tv') || document.body).appendChild(box); }
      if (TV.open && box.children.length >= 3) { if (TV.fila.length < 6) TV.fila.push([model, title, msg, ms]); return; }   // na TV aparecem 3 por vez; o resto espera a vez
      const t = document.createElement('div'); t.className = 'fm-toast ' + (model || 'm1');
      t.innerHTML = `<b>${esc(title)}</b><span>${esc(msg || '')}</span><small>${esc(hhmm(new Date().toISOString()))}</small>`;
      box.appendChild(t); const kill = () => { if (!t.isConnected) return; t.remove(); if (TV.open && TV.fila.length) giaFmToast(...TV.fila.shift()); };
      t.onclick = kill; setTimeout(kill, ms || (model === 'm3' ? 20000 : 12000));
      while (box.children.length > 4) box.removeChild(box.firstChild);
    } catch (_) {}
  }
  global.giaFmToast = giaFmToast;
  /* Dispara os cartões; a memória do que já avisou é uma só, então abrir ou fechar a TV não repete aviso. */
  function fmNotifyFire(P, nowHour) {
    try {
      const now = Date.now(), fire = (key, gap, fn) => { if (!FM_TOAST_SEEN[key] || now - FM_TOAST_SEEN[key] > gap) { FM_TOAST_SEEN[key] = now; fn(); } };
      P.forEach((p) => {
        p.alerts.forEach((a) => { const parado = /parado|sem bipar/.test(a); fire((parado ? 'p' : 'w') + a.replace(/\d+/g, '#'), parado ? 15 * 60000 : 30 * 60000, () => giaFmToast(parado ? 'm3' : 'm1', parado ? 'Atenção: processo parado' : 'Ritmo abaixo da meta', a)); });
        if (p.hit) fire('hit' + p.title + nowHour, 60 * 60000, () => giaFmToast('m2', 'Meta batida · ' + p.title, 'Parabéns, equipe! Meta da hora alcançada.'));
      });
    } catch (_) {}
  }
  function fmNotifyCheck(d, o) {
    try {
      const isToday = !o.date || o.date === todayStr(); if (!d || !isToday || d.closed || document.hidden || TV.open) return;
      const box = $('fm-ops'); if (!box || !box.offsetParent) return;
      const nowHour = fmHourNow(), minIn = new Date().getMinutes() + new Date().getSeconds() / 60, mt = o.meta || {};
      const rec = d.receiving || {}, so = d.sorting || {}, pk = d.packing || {};
      TV.lastOp = fmLastOps(rec, so, pk);
      const okL = (k) => !Object.values(d.apiErrors || {}).some((x) => String(x).split(':')[0] === k);   // leitura falhou = não acusa ninguém
      const P = [tvProc('Recebimento', '', rec.total, rec.teamByHour, rec.operators, nowHour, minIn, okL('recebimento') && !(d._fb && d._fb.rc), mt.rec), tvProc('Separação', '', soPk(so), so.teamByHour, so.operators, nowHour, minIn, okL('separação'), mt.sep), tvProc('Carregamento', '', pk.total, pk.teamByHour, pk.operators, nowHour, minIn, okL('TOs') && !(d._fb && d._fb.pack), mt.car)];
      fmNotifyFire(P, nowHour);
    } catch (_) {}
  }

  /* bipagem BR */
  async function fmScan(raw) {
    const br = compact(raw); const out = $('fm-scan-msg'); if (!br) return;
    const idx = brIndex(), scans = st.fmState.scans || {};
    const sel = ($('fm-scan-lh') || {}).value || '';
    const id = br.replace(/[.#$\[\]\/]/g, '_');
    let type, msg, cls, lhKeyUsed = '', wave = '', lhName = '';
    const p = idx.get(br);
    if (scans[id]) { type = 'DUPLICADO'; msg = `Duplicado: ${br} já foi conferido.`; cls = 'warn'; }
    else if (!p) { type = 'SEM_VINCULO'; msg = `BR ${br} sem vínculo com o romaneio/ondas do hub.`; cls = 'bad'; }
    else {
      lhName = String(p.lhTrip || ''); wave = p.turno || '';
      lhKeyUsed = lhKey(`${wave}|${lhName}`);
      if (sel && sel !== lhKeyUsed) { const target = buildLoads().find((l) => l.k === sel); type = target && target.wave !== wave ? 'DIV_ONDA' : 'DIV_LH'; msg = `Divergência: ${br} pertence a ${lhName || 'LH -'} (${wave}), não à carga selecionada.`; cls = 'bad'; }
      else { type = 'OK'; msg = `OK ${br} · ${lhName || 'LH -'} · ${wave}`; cls = 'ok'; }
    }
    const scan = { br, type, lhKey: lhKeyUsed, lh: lhName, wave, at: nowIso(), by: (user() && user().id) || '' };
    if (type !== 'DUPLICADO') { st.fmState.scans[id] = scan; const patch = { [`scans/${id}`]: scan }; const lk = lhKeyUsed;
      if (lk && type === 'OK') { const l = buildLoads().find((x) => x.k === lk); if (l && !l.startedAt) patch[`loads/${lk}/startedAt`] = nowIso(); if (l) { patch[`loads/${lk}/key`] = l.key; patch[`loads/${lk}/lh`] = l.lh; patch[`loads/${lk}/wave`] = l.wave; patch[`loads/${lk}/expected`] = l.exp; } }
      saveFm(patch); }
    if (type !== 'OK') safeLog('FM_DIVERGENCIA', br, msg);
    if (out) { out.className = `fm-msg ${cls}`; out.textContent = msg; }
    fmRender(true);
  }
  function loadAction(k, what) {
    const l = buildLoads().find((x) => x.k === k); if (!l) return;
    const patch = { [`loads/${k}/key`]: l.key, [`loads/${k}/lh`]: l.lh, [`loads/${k}/wave`]: l.wave, [`loads/${k}/expected`]: l.exp };
    if (what === 'start') patch[`loads/${k}/startedAt`] = nowIso();
    if (what === 'end') { patch[`loads/${k}/startedAt`] = l.startedAt || nowIso(); patch[`loads/${k}/endedAt`] = nowIso(); }
    if (what === 'reopen') patch[`loads/${k}/endedAt`] = null;
    if (what === 'dock') { const v = prompt('Doca / setor:', l.dock || ''); if (v === null) return; patch[`loads/${k}/dock`] = v.trim(); }
    saveFm(patch); safeLog('FM_CARGA', l.lh, `${what} · ${l.lh} (${l.wave})`);
  }
  global.__fmLoadAction = loadAction;

  function publishSummary(list, k) {
    const sig = JSON.stringify([k.totalLh, k.doneLh, k.exp, k.rec, k.going, k.div, k.missing, k.avg && Math.round(k.avg / 60000)]);
    if (publishSummary.last === sig) return; publishSummary.last = sig;
    const waves = {}; WAVES.forEach((w) => { const ls = list.filter((l) => l.wave === w); waves[w] = { lhs: ls.length, done: ls.filter((l) => l.status === 'CONCLUIDO').length, exp: ls.reduce((s, l) => s + l.exp, 0), rec: ls.reduce((s, l) => s + l.rec, 0) }; });
    fbSet(`giaFmSummary/${dayKey()}/${myHubKey()}`, { ...k, waves, hubName: myHubName(), updatedAt: nowIso() }).catch(() => {});
  }

  function consolidated() {
    const all = Object.entries(st.summaries || {});
    const t = { totalLh: 0, doneLh: 0, exp: 0, rec: 0, going: 0, div: 0, missing: 0, avg: null, target: cfg().targetMin };
    all.forEach(([, s]) => { ['totalLh', 'doneLh', 'exp', 'rec', 'going', 'div', 'missing'].forEach((f) => { t[f] += Number(s[f] || 0); }); });
    return { t, hubs: all };
  }

  /* ---------------- render FM ---------------- */
  let lastScanFocus = false;
  function fmRender(keepFocus) {
    const root = $('fm-root'); if (!root) return;
    injectCss();
    const c = cfg(), manager = isManager();
    const list = buildLoads(), k = kpis(list);
    if (!st.consolidated) publishSummary(list, k);
    const hubsList = Object.values(st.hubs || {});
    const cons = st.consolidated ? consolidated() : null;
    const K = fmSpxKpis(cons ? cons.t : k, cons);
    const avgTxt = K.avg == null ? '—' : `${Math.round(K.avg / 60000)} min`;
    const avgCls = K.avg == null ? '' : (K.avg / 60000 > K.target ? 'bad' : 'ok');
    const spx = '';   // dados do Last Mile (giaLive) NUNCA aparecem aqui
    const focus = keepFocus && doc.activeElement && doc.activeElement.id === 'fm-scan';
    const prevScan = ($('fm-scan') || {}).value || '', prevSel = ($('fm-scan-lh') || {}).value || '';
    root.innerHTML = `<div id="fm-ops"></div>
      <details class="fm-glass" style="margin-top:14px"${st.manualOpen ? ' open' : ''} id="fm-manual"><summary style="cursor:pointer;font-weight:700">Conferência manual por romaneio (bipagem BR) — opcional</summary>
      <div class="panel-box"><div class="panel-title"><span>FM (First Mile) — ${esc(st.consolidated ? 'Consolidado de todos os hubs' : (hubsList.find((h) => h.key === activeHub()) || {}).name || myHubName())} · ${esc(dayKey())}</span>
        <span><span id="fm-live-chip" class="fm-chip wait">Aguardando</span> <small id="fm-live-last" style="color:var(--text-muted)"></small></span></div>
        <div class="fm-row">
          ${manager ? `<select id="fm-hub" class="form-control"><option value="">Meu hub (${esc(myHubName())})</option>${hubsList.map((h) => `<option value="${esc(h.key)}" ${st.hub === h.key ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}<option value="__all" ${st.consolidated ? 'selected' : ''}>Consolidado (todos os hubs)</option></select>` : ''}
          <button class="btn btn-secondary btn-sm" id="fm-sync">Sincronizar agora</button>
          <select id="fm-interval" class="form-control"><option value="0">Auto: desligado</option>${[15, 30, 60, 120].map((s) => `<option value="${s}" ${Number(c.syncSec) === s ? 'selected' : ''}>Auto: a cada ${s}s</option>`).join('')}</select>
          <button class="btn btn-secondary btn-sm" id="fm-cfg-toggle">Configurar fonte ao vivo</button>
        </div>
        <div id="fm-cfg-box" style="display:none">
          <div class="fm-row"><input id="fm-api-url" class="form-control" style="min-width:300px" placeholder="URL da API (opcional)" value="${esc(c.apiUrl)}"><input id="fm-limit" class="form-control" type="number" min="10" style="width:150px" title="Limite de descarga (min)" value="${esc(c.limitMin)}"><input id="fm-target" class="form-control" type="number" min="10" style="width:150px" title="Meta de tempo (min)" value="${esc(c.targetMin)}"></div>
          <textarea id="fm-api-headers" class="form-control" rows="2" placeholder="Cabeçalhos (um por linha: Nome: valor)">${esc(c.apiHeaders)}</textarea>
          <div class="fm-row"><button class="btn btn-primary btn-sm" id="fm-cfg-save">Salvar</button><small style="color:var(--text-muted)">Limite de descarga e meta em minutos. A extensão também pode enviar cargas por postMessage (FM_DATA).</small></div>
        </div>
        <div class="fm-kpis">
          <div class="fm-kpi"><small>Cargas / LHs recebidas</small><b>${num(K.doneLh)} / ${num(K.totalLh)}</b><span>concluídas vs previstas</span></div>
          <div class="fm-kpi"><small>Pacotes (BR) conferidos</small><b>${num(K.rec)} / ${num(K.exp)}</b><span>${K.exp ? Math.round(K.rec * 100 / K.exp) : 0}% do previsto</span></div>
          <div class="fm-kpi"><small>Descargas em andamento</small><b>${num(K.going)}</b><span>cargas em conferência</span></div>
          <div class="fm-kpi ${K.div ? 'bad' : 'ok'}"><small>Divergências / faltantes</small><b>${num(K.div)} / ${num(K.missing)}</b><span>divergências · faltantes</span></div>
          <div class="fm-kpi ${avgCls}"><small>Tempo médio de descarga</small><b>${avgTxt}</b><span>meta do hub: ${esc(K.target)} min</span></div>
          ${cons ? '' : spx}
        </div>
      </div>
      ${cons ? consolidatedHtml(cons) : `
      <div class="panel-box" style="font-size:12px;color:var(--text-muted)">${K.spx ? '<b>Sem romaneio importado: usando a descarga lida no SPX hoje</b> (cargas = descargas dos motoristas · previstos = pacotes da descarga · faltantes = retidos). ' : ''}Origem dos números: <b>Previstos</b> = romaneio das ondas importado hoje (coluna LH Trip) · <b>Recebidos/conferidos</b> = BRs bipados nesta tela ou enviados ao vivo · <b>Recebido no SPX (RT)</b> = leitura da extensão em Gerenciamento de Recebimento (não separa FM, LH ou XPT).</div>
      <div class="panel-box"><div class="panel-title"><span>Conferência &amp; bipagem de pacotes (BR)</span></div>
        <div class="fm-row"><select id="fm-scan-lh" class="form-control"><option value="">Qualquer carga (automático pelo romaneio)</option>${list.map((l) => `<option value="${esc(l.k)}" ${prevSel === l.k ? 'selected' : ''}>${esc(l.wave)} · ${esc(l.lh)}</option>`).join('')}</select>
          <input id="fm-scan" class="form-control fm-scan" style="min-width:280px" placeholder="Bipe o BR e tecle Enter" autocomplete="off" value="${esc(prevScan)}"></div>
        <div id="fm-scan-msg" class="fm-msg"></div></div>
      <div class="panel-box"><div class="panel-title"><span>Acompanhamento de cargas / Linehaul (LH)</span></div>
        <div class="fm-scroll"><table><thead><tr><th>LH</th><th>Hub</th><th>Onda</th><th>Doca</th><th>Prev.</th><th>Receb.</th><th>Status</th><th>Descarga</th><th>Ação</th></tr></thead><tbody>
        ${list.length ? list.map((l) => rowHtml(l, c)).join('') : `<tr><td colspan="9" style="color:var(--text-muted)">Sem cargas ainda. Importe o romaneio da onda (LH Trip) ou aguarde dados ao vivo.</td></tr>`}
        </tbody></table></div></div>
      <div class="panel-box"><div class="panel-title"><span>Divergências e leituras recentes</span></div><div class="fm-scroll">${scansHtml()}</div></div>`}</details>`;
    try { fmOpsRender(); } catch (e2) { console.warn('[GIA-FM] ops', e2); }
    { const mdt = $('fm-manual'); if (mdt) mdt.ontoggle = () => { st.manualOpen = mdt.open; }; }
    paintLive(); bindFm(root);
    if (focus || (keepFocus && lastScanFocus)) { const s = $('fm-scan'); if (s) { s.value = ''; s.focus(); } }
  }
  function rowHtml(l, c) {
    const run = l.startedAt && !l.endedAt;
    const ms = l.startedAt ? (l.endedAt ? Date.parse(l.endedAt) : Date.now()) - Date.parse(l.startedAt) : null;
    const late = run && ms / 60000 > Number(c.limitMin);
    return `<tr><td><strong>${esc(l.lh)}</strong></td><td>${esc(l.hub || '—')}</td><td>${esc(l.wave || '—')}</td><td>${esc(l.dock || '—')}</td><td>${num(l.exp)}</td><td>${num(l.rec)}</td>
      <td class="fm-st-${l.status}"><b>${l.status.replace('_', ' ')}</b>${l.wrong ? ` · ${l.wrong} div.` : ''}</td>
      <td ${run ? `data-fm-timer="${esc(l.startedAt)}"` : ''} class="${late ? 'fm-late' : ''}">${ms == null ? '—' : fmtDur(ms)}${late ? ' ⚠' : ''}</td>
      <td style="white-space:nowrap">${!l.startedAt ? `<button class="btn btn-secondary btn-sm" onclick="__fmLoadAction('${esc(l.k)}','start')">Iniciar</button>` : ''}${l.startedAt && !l.endedAt ? `<button class="btn btn-success btn-sm" onclick="__fmLoadAction('${esc(l.k)}','end')">Concluir</button>` : ''}${l.endedAt ? `<button class="btn btn-secondary btn-sm" onclick="__fmLoadAction('${esc(l.k)}','reopen')">Reabrir</button>` : ''} <button class="btn btn-secondary btn-sm" onclick="__fmLoadAction('${esc(l.k)}','dock')">Doca</button></td></tr>`;
  }
  function scansHtml() {
    const arr = Object.values(st.fmState.scans || {}).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 80);
    if (!arr.length) return '<div style="color:var(--text-muted)">Nenhuma leitura ainda.</div>';
    const lab = { OK: 'OK', DIV_LH: 'Divergência de LH', DIV_ONDA: 'Divergência de onda', SEM_VINCULO: 'Sem vínculo', DUPLICADO: 'Duplicado' };
    return `<table><thead><tr><th>Hora</th><th>BR</th><th>LH</th><th>Onda</th><th>Resultado</th></tr></thead><tbody>${arr.map((s) => `<tr><td>${hhmm(s.at)}</td><td>${esc(s.br)}</td><td>${esc(s.lh || '—')}</td><td>${esc(s.wave || '—')}</td><td class="${s.type === 'OK' ? 'fm-st-CONCLUIDO' : 'fm-st-DIVERGENCIA'}">${lab[s.type] || s.type}</td></tr>`).join('')}</tbody></table>`;
  }
  function consolidatedHtml(cons) {
    return `<div class="panel-box"><div class="panel-title"><span>Resumo por hub</span></div><div class="fm-scroll"><table><thead><tr><th>Hub</th><th>LHs (concl./prev.)</th><th>BR (conf./prev.)</th><th>Em descarga</th><th>Diverg.</th><th>Atualizado</th></tr></thead><tbody>
      ${cons.hubs.length ? cons.hubs.map(([key, s]) => `<tr><td><strong>${esc(s.hubName || key)}</strong></td><td>${num(s.doneLh)} / ${num(s.totalLh)}</td><td>${num(s.rec)} / ${num(s.exp)}</td><td>${num(s.going)}</td><td>${num(s.div)}</td><td>${hhmm(s.updatedAt)}</td></tr>`).join('') : '<tr><td colspan="6" style="color:var(--text-muted)">Nenhum hub publicou dados hoje.</td></tr>'}
      </tbody></table></div></div>`;
  }
  function bindFm(root) {
    const g = (id) => root.querySelector(id);
    if (g('#fm-sync')) g('#fm-sync').onclick = fmSyncApi;
    if (g('#fm-interval')) g('#fm-interval').onchange = (e) => { saveCfg({ syncSec: Number(e.target.value) }); restartAutoSync(); };
    if (g('#fm-cfg-toggle')) g('#fm-cfg-toggle').onclick = () => { const b = g('#fm-cfg-box'); b.style.display = b.style.display === 'none' ? 'block' : 'none'; };
    if (g('#fm-cfg-save')) g('#fm-cfg-save').onclick = () => { saveCfg({ apiUrl: g('#fm-api-url').value.trim(), apiHeaders: g('#fm-api-headers').value, limitMin: Number(g('#fm-limit').value) || 90, targetMin: Number(g('#fm-target').value) || 60 }); safeLog('FM_CONFIG', '-', 'Configuração da fonte ao vivo/limites do FM salva'); fmRender(); };
    if (g('#fm-hub')) g('#fm-hub').onchange = (e) => {
      const v = e.target.value; st.consolidated = v === '__all'; st.hub = (v && v !== '__all') ? v : '';
      st.fmState = { loads: {}, scans: {}, notes: '' }; publishSummary.last = '';
      if (st.consolidated) { fbListen(`giaFmSummary/${dayKey()}`, (all) => { st.summaries = all || {}; if (st.consolidated) fmRender(); }).catch(() => {}); }
      else bindHubState();
      fmRender();
    };
    const sc = g('#fm-scan');
    if (sc) { sc.onfocus = () => { lastScanFocus = true; }; sc.onblur = () => { lastScanFocus = false; }; sc.onkeydown = (e) => { if (e.key === 'Enter') { const v = sc.value; sc.value = ''; fmScan(v); } }; }
  }
  function tickTimers() {
    doc.querySelectorAll('[data-fm-timer]').forEach((td) => {
      const ms = Date.now() - Date.parse(td.dataset.fmTimer); const late = ms / 60000 > Number(cfg().limitMin);
      td.textContent = fmtDur(ms) + (late ? ' ⚠' : ''); td.classList.toggle('fm-late', late);
    });
  }

  /* ================= 5) ADMIN: aprovar solicitações ================= */
  function accessPanelRender() {
    const view = $('view-usuarios'); if (!view) return;
    let box = $('fm-access-panel');
    if (!box) { box = doc.createElement('div'); box.id = 'fm-access-panel'; box.className = 'panel-box'; view.appendChild(box); }
    const u = user(); if (!u || u.role !== 'ADMIN') { box.style.display = 'none'; return; } box.style.display = '';
    /* pendente sempre em cima: a data vem do celular de quem pediu e pode estar errada */
    const pend = (r) => (r.status === 'PENDENTE' ? 1 : 0), ordem = (a, b) => pend(b) - pend(a) || String(b.createdAt).localeCompare(String(a.createdAt));
    const reqs = Object.values(st.requests || {}).sort(ordem);
    const resets = Object.values(st.resets || {}).sort(ordem);
    const conta = (nome, lista) => { const ok = st.pedidosLidos[nome] && !st.pedidosErro[nome], n = lista.filter(pend).length; return `<span class="fm-chip ${!ok || n ? 'wait' : 'on'}">${ok ? n : '—'} pendente(s)</span>`; };
    const vazio = (nome, texto) => (st.pedidosLidos[nome] ? texto : st.pedidosErro[nome] ? '—' : 'Lendo os pedidos…');
    const erros = Object.values(st.pedidosErro);
    box.innerHTML = `<div class="panel-title"><span>Solicitações de acesso</span>${conta('requests', reqs)}</div>
      ${erros.length ? `<div class="fm-msg bad">Não consegui ler os pedidos agora; pode haver pedido novo que não aparece aqui. (${esc(erros[0])}) <button class="btn btn-secondary btn-sm" id="fm-ped-reler">Ler de novo</button></div>` : ''}
      <div class="fm-scroll"><table><thead><tr><th>Nome</th><th>Cargo</th><th>Hub</th><th>OPS</th><th>WhatsApp</th><th>Status</th><th>Ação</th></tr></thead><tbody>
      ${reqs.length ? reqs.map((r) => `<tr><td>${esc(r.nome)}</td><td>${esc(r.cargo)}</td><td>${esc(r.hubName)}</td><td>${esc(r.ops)}</td><td>${esc(r.whatsapp)}</td><td>${esc(r.status)}<br><small style="color:var(--text-muted)">${esc(protocolo(r.id))}</small></td>
        <td>${r.status === 'PENDENTE' ? `<button class="btn btn-success btn-sm" data-fm-appr="${esc(r.id)}">Aprovar</button> <button class="btn btn-danger btn-sm" data-fm-rej="${esc(r.id)}">Recusar</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" style="color:var(--text-muted)">' + vazio('requests', 'Nenhuma solicitação.') + '</td></tr>'}
      </tbody></table></div>
      <div class="panel-title" style="margin-top:14px"><span>Pedidos de nova senha</span>${conta('resets', resets)}</div>
      <div class="fm-scroll"><table><thead><tr><th>Nome</th><th>OPS</th><th>WhatsApp informado</th><th>Status</th><th>Ação</th></tr></thead><tbody>
      ${resets.length ? resets.map((x) => `<tr><td>${esc(x.nome)}</td><td>${esc(x.ops)}${x.curso ? '<br><small>curso</small>' : ''}</td><td>${esc(x.whatsapp)}</td><td>${esc(x.status)}</td><td>${x.status === 'PENDENTE' ? `<button class="btn btn-success btn-sm" data-fm-rst="${esc(x.id)}">Gerar senha</button> <button class="btn btn-danger btn-sm" data-fm-rstno="${esc(x.id)}">Recusar</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5" style="color:var(--text-muted)">' + vazio('resets', 'Nenhum pedido.') + '</td></tr>'}
      </tbody></table></div>
      <div class="fm-row" style="margin-top:10px"><button class="btn btn-secondary btn-sm" id="fm-migrate">Migrar acessos antigos para o login seguro</button><button class="btn btn-secondary btn-sm" id="fm-extacc">Criar conta técnica (extensão / PC de mesa)</button></div><div id="fm-migrate-out"></div>
      <div id="fm-access-users" style="margin-top:14px"></div>`;
    box.querySelectorAll('[data-fm-appr]').forEach((b) => { b.onclick = () => approveDialog(b.dataset.fmAppr); });
    box.querySelectorAll('[data-fm-rej]').forEach((b) => { b.onclick = () => rejectRequest(b.dataset.fmRej); });
    box.querySelectorAll('[data-fm-rst]').forEach((b) => { b.onclick = () => approveReset(b.dataset.fmRst); });
    box.querySelectorAll('[data-fm-rstno]').forEach((b) => { b.onclick = async () => { if (!confirm('Recusar este pedido?')) return; await fbUpdate(`giaAccess/resets/${b.dataset.fmRstno}`, { status: 'RECUSADO', doneAt: nowIso() }); }; });
    if ($('fm-ped-reler')) $('fm-ped-reler').onclick = () => { const f = Object.keys(st.pedidosErro); st.pedidosErro = {}; ouvirPedidos(f); accessPanelRender(); };
    if ($('fm-migrate')) $('fm-migrate').onclick = migrateLegacy;
    if ($('fm-extacc')) $('fm-extacc').onclick = createExtDialog;
    renderCloudUsers();
  }
  async function renderCloudUsers() {
    const box = $('fm-access-users'); if (!box) return;
    let users = {}; try { users = (await fbGet('giaProfiles')) || {}; } catch (_) {}
    const arr = Object.values(users);
    box.innerHTML = `<div class="panel-title"><span>Acessos liberados (nuvem)</span></div><table><thead><tr><th>Login</th><th>Nome</th><th>Perfil</th><th>Hub</th><th>Operação</th><th>Acesso</th><th>Ação</th></tr></thead><tbody>
      ${arr.length ? arr.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td>${esc(MOD.nomeFuncao(x) || roleLabel(x.role))}</td><td>${esc(x.hubName)}</td><td>${esc(x.opsAccess || '—')}</td><td>${esc(MOD.resumo(x) || (x.allowedViews === 'ALL' || (x.allowedViews || []).includes('ALL') ? 'Sistema inteiro' : (x.allowedViews || []).length + ' tela(s) marcada(s), do jeito antigo'))}</td>
      <td><button class="btn btn-secondary btn-sm" data-fm-edit="${esc(idKey(x.id))}">Permissões</button> <button class="btn btn-danger btn-sm" data-fm-del="${esc(idKey(x.id))}">Remover</button></td></tr>`).join('') : '<tr><td colspan="7" style="color:var(--text-muted)">Nenhum acesso liberado ainda.</td></tr>'}</tbody></table>`;
    box.querySelectorAll('[data-fm-edit]').forEach((b) => { b.onclick = () => permDialog(users[b.dataset.fmEdit]); });
    box.querySelectorAll('[data-fm-del]').forEach((b) => { b.onclick = async () => { if (!confirm('Remover este acesso?')) return; { const pr = users[b.dataset.fmDel]; if (pr && pr.uid) await fbSet(`giaUid/${pr.uid}`, null); await fbSet(`giaProfiles/${b.dataset.fmDel}`, null); } safeLog('USER_DELETE', b.dataset.fmDel, 'Acesso removido (nuvem)'); renderCloudUsers(); }; });
  }
  const ROLES = [['ANALISTA', 'Analista (só a sua operação)'], ['LIDER', 'Líder (só o seu setor LM ou FM)'], ['GESTOR', 'Gestor (todos os hubs, sem configurações)'], ['OPERADOR_CURSO', 'Auxiliar de Logística (somente curso)'], ['EXT', 'Conta técnica (extensão ou PC de mesa)'], ['EXTERNO', 'Outro hub (sem dados de Campo Grande: só romaneio, relatórios, curso e idioma)'], ['ADMIN', 'Administrador']];
  const roleLabel = (r) => (ROLES.find((x) => x[0] === r) || [r, r])[1].replace(/ \(.*/, '');
  const scopeSelect = (id, cur, role) => { const v = cur || (role === 'GESTOR' || role === 'ADMIN' ? 'ALL' : 'HUB'); return `<label>Alcance de hubs</label><select id="${id}" class="form-control"><option value="HUB" ${v === 'HUB' ? 'selected' : ''}>Só o hub dele</option><option value="ALL" ${v === 'ALL' ? 'selected' : ''}>Todos os hubs</option></select>`; };
  /* Função + módulos. O módulo da função já vem marcado e travado; o resto é extra e nunca vem marcado. */
  function acessoForm(m, funcao, atual, antes) {
    const box = m.querySelector('#fm-acesso'), ops = m.querySelector('#fm-ops'), alcance = m.querySelector('#fm-scope'), a = atual || {};
    const S = { funcao: funcao || '', modulos: new Set(MOD.modulosDe(a)), telas: new Set() }, solta = (l) => l.forEach((v) => (MOD.ABAS[v] ? MOD.ABAS[v].forEach((x) => S.telas.add(`${v}/${x[0]}`)) : S.telas.add(v)));      // tela com sub-abas aparece aba por aba
    solta(Object.values(a.telas || []));
    const papel = antes ? antes.role : '', valor = () => MOD.montar(S.funcao, ops.value, { modulos: [...S.modulos], telas: [...S.telas] }, papel);
    const nomes = (l) => l.map(esc).join(', ');
    function desenha() {
      const f0 = MOD.FUNCOES[S.funcao], f = f0 && f0.soAntigo ? { ...f0, role: papel } : f0, fixos = f && f.fixos ? f.fixos(ops.value) : [];
      const marcado = (k) => fixos.includes(k) || S.modulos.has(k);
      /* abas que dá para liberar sozinhas, sem o módulo todo: as telas e, nas que têm, as sub-abas */
      const doModulo = (k) => MOD.TELAS.filter((t) => t[2] === k && MOD.perfilAbre(t[0], f.role) && $(t[0])).flatMap((t) => (MOD.ABAS[t[0]] && !f.especial ? MOD.ABAS[t[0]].map((x) => [`${t[0]}/${x[0]}`, x[1]]) : [[t[0], t[1]]]));
      const abre1 = (k) => { const e = box.querySelector(`details[data-soltas="${k}"]`); return e && e.open ? 'open' : ''; };
      const soltas = (k, titulo) => { const l = doModulo(k), n = l.filter((x) => S.telas.has(x[0])).length; return l.length ? `<details data-soltas="${k}" ${abre1(k)}><summary>${titulo}${n ? ` <b>(${n} marcada${n > 1 ? 's' : ''})</b>` : ''}</summary><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:0 10px">${l.map((x) => `<label class="fm-abal"><input type="checkbox" data-aba="${x[0]}" ${S.telas.has(x[0]) ? 'checked' : ''}> ${esc(x[1])}</label>`).join('')}</div></details>` : ''; };
      const nota = (k) => (fixos.includes(k) ? 'já vem com a função' : f.soAntigo ? (S.modulos.has(k) ? 'liberado' : 'tirado') : S.modulos.has(k) ? 'extra liberado por você' : 'extra');
      const mods = !f || f.especial ? '' : `<label>Módulos</label>${Object.entries(MOD.MODULOS).map(([k, n]) => `<label class="fm-modl ${marcado(k) ? 'on' : ''}"><input type="checkbox" data-mod="${k}" ${marcado(k) ? 'checked' : ''} ${fixos.includes(k) ? 'disabled' : ''}><b>${esc(n)}</b><small>${nota(k)}</small></label>${marcado(k) ? '' : soltas(k, 'Escolher só algumas abas')}`).join('')}${soltas('AVULSA', 'Fora dos módulos')}`;
      const curso = S.funcao === 'CURSO' ? Object.entries(MOD.MODULOS).map(([k, n]) => soltas(k, `Liberar aba de ${esc(n)}`)).join('') : '';
      const v = valor(); let fim = '';
      if (f && !v.erro) {
        const novo = { role: v.role, allowedViews: v.allowedViews, acesso: v.acesso }, abas = MOD.nomes(novo);
        const d = antes ? MOD.diferenca(antes, novo) : null;
        fim = d ? `<div class="fm-muda"><b>O que muda para esta pessoa</b><span class="g">Ganha: ${nomes(d.ganha) || 'nada'}</span><span class="p">Perde: ${nomes(d.perde) || 'nada'}</span></div>` : `<div class="fm-muda"><b>Vai ver ${abas.length} abas</b><span>${nomes(abas)}</span></div>`;
      }
      box.innerHTML = `<label>Função</label><select id="fm-funcao" class="form-control"><option value="">— escolha a função —</option>${Object.entries(MOD.FUNCOES).filter(([k, x]) => !x.soAntigo || k === funcao).map(([k, x]) => `<option value="${k}" ${k === S.funcao ? 'selected' : ''}>${esc(x.nome)}${x.nota ? ` (${esc(x.nota)})` : ''}</option>`).join('')}</select>${mods}${curso}${fim}`;
      box.querySelector('#fm-funcao').onchange = (e) => {      // outra função: os extras da anterior não passam para ela
        S.funcao = e.target.value; S.modulos.clear(); S.telas.clear(); const n = MOD.FUNCOES[S.funcao] || {};
        if (n.soAntigo) { (a.modulos || []).forEach((k) => S.modulos.add(k)); solta(Object.values(a.telas || [])); ops.value = ops0; alcance.value = alcance0; desenha(); return; }      // voltou para o que a pessoa já tinha
        if (n.ops) ops.value = n.ops; alcance.value = n.role === 'GESTOR' || n.role === 'ADMIN' ? 'ALL' : 'HUB'; desenha();
      };
      box.querySelectorAll('[data-mod]').forEach((c) => { c.onchange = () => { S.modulos[c.checked ? 'add' : 'delete'](c.dataset.mod); desenha(); }; });
      box.querySelectorAll('[data-aba]').forEach((c) => { c.onchange = () => { S.telas[c.checked ? 'add' : 'delete'](c.dataset.aba); desenha(); }; });
    }
    const ops0 = ops.value, alcance0 = alcance.value; ops.addEventListener('change', desenha); desenha();
    return valor;
  }
  const opsKindOf = (name) => (/^\s*FM/i.test(name || '') ? 'FM' : (/^\s*LM/i.test(name || '') ? 'LM' : 'LM,FM'));
  const opsSelect = (id, cur, hubName) => { const v = cur || opsKindOf(hubName); return `<label>Operação (qual SOP/curso ele acessa)</label><select id="${id}" class="form-control"><option value="LM" ${v === 'LM' ? 'selected' : ''}>LM (Last Mile)</option><option value="FM" ${v === 'FM' ? 'selected' : ''}>FM (First Mile)</option><option value="LM,FM" ${v === 'LM,FM' ? 'selected' : ''}>LM e FM (os dois)</option></select>`; };
  const guessOps = (r) => r.opsAccess || (/Invent|Parcel/i.test(r.cargo || '') ? 'LM' : /FM/i.test(r.cargo || '') ? 'FM' : '');
  /* só o curso, sem nenhuma aba avulsa da operação */
  const soCurso = (p) => p.role === 'OPERADOR_CURSO' && !(Array.isArray(p.allowedViews) ? p.allowedViews : []).some((v) => v !== 'view-estudos');
  const msgSenha = (nome, ops, pass, novo, curso) => `Olá ${nome}! ${novo ? 'Seu acesso ao G.ia foi liberado.' : 'Sua senha do G.ia foi redefinida.'}\nLogin: ${ops}\nSenha provisória: ${pass}\nLink: ${location.origin}${curso ? location.pathname.replace(/[^/]*$/, 'curso.html') : location.pathname}\nNo primeiro acesso você vai criar uma senha definitiva.`;
  /* número de WhatsApp: só dígitos, sem o 55; vazio se não for um telefone com DDD */
  const foneOk = (x) => { let p = String(x || '').replace(/\D/g, '').replace(/^0+/, ''); if (p.length > 11 && p.startsWith('55')) p = p.slice(2); return p.length === 10 || p.length === 11 ? p : ''; };
  const mesmoFone = (a, b) => { a = foneOk(a); b = foneOk(b); return !!a && !!b && a.slice(0, 2) === b.slice(0, 2) && a.slice(-8) === b.slice(-8); };   // com ou sem o 9 na frente
  function showPass(m, close, nome, phone, ops, pass, novo, curso) {      // curso: auxiliar entra pela página leve
    const text = msgSenha(nome, ops, pass, novo, curso);
    m.querySelector('.box').innerHTML = `<h3>${novo ? 'Acesso liberado' : 'Senha redefinida'}</h3><p>Senha provisória (mostrada só agora): <b style="font-size:20px">${esc(pass)}</b></p><div class="fm-pre">${esc(text)}</div>
      ${foneOk(phone) ? `<p style="font-size:13px;color:var(--text-muted)">Vai para o WhatsApp ${novo ? 'do pedido' : 'do cadastro'}, final ${esc(foneOk(phone).slice(-4))}.</p>` : '<p class="fm-msg warn">Sem WhatsApp no cadastro. Entregue a senha pessoalmente e depois cadastre o número em Permissões.</p>'}
      <div class="fm-row">${foneOk(phone) ? `<a class="btn btn-success" target="_blank" rel="noopener" href="${esc(waLink(foneOk(phone), text))}">Enviar por WhatsApp</a>` : ''}<button class="btn btn-secondary" id="fm-ap-copy">Copiar mensagem</button><button class="btn btn-secondary" id="fm-ap-close">Fechar</button></div>`;
    m.querySelector('#fm-ap-copy').onclick = () => navigator.clipboard && navigator.clipboard.writeText(text);
    m.querySelector('#fm-ap-close').onclick = close;
  }
  function approveDialog(id) {
    const r = (st.requests || {})[id]; if (!r) return;
    const gr = r.externo || (r.hubName && !CG_HUBS.some((n) => normHub(n).toLowerCase() === normHub(r.hubName).toLowerCase())) ? 'EXTERNO' : MOD.porCargo(r.cargo);
    modal(`<h3>Aprovar ${esc(r.nome)}</h3><p style="color:var(--text-muted);font-size:13px">${esc(r.cargo)} · ${esc(r.hubName)} · ${esc(r.ops)}</p>
      <label>Hub</label><input id="fm-ap-hub" class="form-control" value="${esc(r.hubName)}">
      ${opsSelect('fm-ops', guessOps(r), r.hubName)}
      ${scopeSelect('fm-scope', '', gr)}
      <div id="fm-acesso"></div>
      <div class="fm-row"><button class="btn btn-primary" id="fm-ap-ok">Aprovar e gerar senha</button><button class="btn btn-secondary" id="fm-ap-cancel">Cancelar</button></div><div id="fm-ap-msg" class="fm-msg"></div>`,
    (m, close) => {
      const acesso = acessoForm(m, gr);
      m.querySelector('#fm-ap-cancel').onclick = close;
      m.querySelector('#fm-ap-ok').onclick = async () => {
        const msg = m.querySelector('#fm-ap-msg'), novo = acesso();
        if (novo.erro) { msg.className = 'fm-msg bad'; msg.textContent = novo.erro; return; }
        msg.className = 'fm-msg warn'; msg.textContent = 'Criando a conta…';
        const hub = await registerHub(m.querySelector('#fm-ap-hub').value || r.hubName);
        const pass = tempPassword(), key = idKey(r.ops);
        try {
          // OPS que já tem acesso: aprovar de novo trocaria a senha e o WhatsApp dele pelos de quem pediu
          if (await fbGet(`giaProfiles/${key}`)) { msg.className = 'fm-msg bad'; msg.textContent = 'Esse OPS já tem acesso liberado. Se a pessoa esqueceu a senha, use "Pedidos de nova senha". Para refazer o acesso, remova o atual primeiro.'; return; }
          const { uid, v } = await provisionAccount(key, pass);
          const rec = { id: r.ops, key, uid, loginV: v, name: r.nome, ...novo, hubKey: hub.key, hubName: hub.name, opsAccess: m.querySelector('#fm-ops').value, hubScope: m.querySelector('#fm-scope').value, mustChangePassword: true, phone: r.whatsapp, cargo: r.cargo, active: true, createdAt: nowIso() };
          await fbSet(`giaProfiles/${key}`, rec);
          await fbUpdate(`giaAccess/requests/${id}`, { status: 'APROVADO', approvedAt: nowIso(), approvedBy: (user() || {}).id || '' });
          safeLog('ACCESS_APPROVE', r.ops, `Acesso aprovado: ${r.nome} (${rec.role} · ${hub.name} · ${rec.opsAccess})`);
          showPass(m, close, r.nome, r.whatsapp, r.ops, pass, true, soCurso(rec));
        } catch (e) { msg.className = 'fm-msg bad'; msg.textContent = 'Falha ao criar o acesso (' + ((e && e.code) || (e && e.message) || 'erro') + '). Tente de novo.'; const dg = await diagnostico(e); if (dg) msg.textContent = 'O banco recusou. ' + dg; msg.scrollIntoView({ block: 'nearest' }); }
      };
    });
  }
  function permDialog(rec) {
    if (!rec) return;
    const solto = MOD.liberado(rec), antigo = !solto && !MOD.porModulo(rec), jaTem = solto ? MOD.atual(rec) : rec.acesso;      // cadastro de antes dos módulos: só muda de jeito se o Giovani mandar
    modal(`<h3>Permissões de ${esc(rec.name)}</h3>
      <label>Hub</label><input id="fm-pm-hub" class="form-control" value="${esc(rec.hubName)}">
      <label>WhatsApp do cadastro (com DDD)</label><input id="fm-pm-fone" class="form-control" inputmode="tel" value="${esc(rec.phone || '')}"><small style="color:var(--text-muted)">A senha provisória só é enviada para este número.</small>
      ${opsSelect('fm-ops', rec.opsAccess, rec.hubName)}
      ${scopeSelect('fm-scope', rec.hubScope, rec.role)}
      ${antigo ? `<label>Acesso</label><select id="fm-pm-modo" class="form-control"><option value="">Manter como está hoje (${esc(roleLabel(rec.role))}, ${MOD.abre(rec).length} abas)</option><option value="1">Trocar para função e módulos</option></select>` : ''}
      <div id="fm-acesso" ${antigo ? 'style="display:none"' : ''}></div><small style="color:var(--text-muted)">A mudança vale quando a pessoa sair e entrar de novo.</small>
      <div class="fm-row"><button class="btn btn-primary" id="fm-pm-ok">Salvar</button><button class="btn btn-secondary" id="fm-pm-cancel">Cancelar</button></div><div id="fm-pm-msg" class="fm-msg"></div>`,
    (m, close) => {
      const modo = m.querySelector('#fm-pm-modo');
      const acesso = acessoForm(m, antigo ? MOD.porCargo(rec.cargo) : jaTem.funcao, jaTem, rec), inicio = JSON.stringify(acesso());
      if (modo) modo.onchange = () => { m.querySelector('#fm-acesso').style.display = modo.value ? '' : 'none'; };
      m.querySelector('#fm-pm-cancel').onclick = close;
      m.querySelector('#fm-pm-ok').onclick = async () => {
        const digitado = m.querySelector('#fm-pm-fone').value.trim(), mudouFone = digitado !== String(rec.phone || '').trim();
        if (mudouFone && !foneOk(digitado)) { const msg = m.querySelector('#fm-pm-msg'); msg.className = 'fm-msg bad'; msg.textContent = 'WhatsApp inválido. Use DDD e número, por exemplo 67999999999.'; return; }
        const pedido = acesso(), novo = (modo && !modo.value) || (!antigo && JSON.stringify(pedido) === inicio) ? {} : pedido;      // não mexeu no acesso: não regrava
        if (novo.erro) { const msg = m.querySelector('#fm-pm-msg'); msg.className = 'fm-msg bad'; msg.textContent = novo.erro; return; }
        const hub = await registerHub(m.querySelector('#fm-pm-hub').value || rec.hubName);
        try {
          await fbUpdate(`giaProfiles/${idKey(rec.id)}`, { ...novo, hubKey: hub.key, hubName: hub.name, opsAccess: m.querySelector('#fm-ops').value, hubScope: m.querySelector('#fm-scope').value, ...(mudouFone ? { phone: foneOk(digitado) } : {}) });
        } catch (e) { const msg = m.querySelector('#fm-pm-msg'); msg.className = 'fm-msg bad'; msg.textContent = 'O banco recusou e nada foi mudado (' + ((e && e.code) || 'erro') + ').'; const dg = await diagnostico(e); if (dg) msg.textContent = 'O banco recusou e nada foi mudado. ' + dg; return; }
        safeLog('USER_PERMISSION', rec.id, mudouFone ? 'Permissões atualizadas (WhatsApp do cadastro alterado)' : 'Permissões atualizadas'); close(); renderCloudUsers();
      };
    });
  }
  /* ---- esqueci a senha: o usuário pede; o admin aprova e gera senha provisória ---- */
  function openForgot() {
    const id = `rst_${Date.now()}_${randHex(3)}`;
    modal(`<h3>Esqueci minha senha</h3><p style="color:var(--text-muted);font-size:13px">Informe seus dados. O administrador confere e envia uma senha provisória para o WhatsApp do seu cadastro.</p>
      <label>Matrícula / OPS</label><input id="fm-fg-ops" class="form-control" placeholder="ops12345">
      <label>Nome completo</label><input id="fm-fg-nome" class="form-control">
      <label>WhatsApp (com DDD)</label><input id="fm-fg-wpp" class="form-control" placeholder="67999999999">
      <div id="fm-fg-msg" class="fm-msg"></div><div class="fm-row"><button class="btn btn-primary" id="fm-fg-send">Pedir nova senha</button><button class="btn btn-secondary" id="fm-fg-cancel">Cancelar</button></div>`,
    (m, close) => {
      m.querySelector('#fm-fg-cancel').onclick = close;
      m.querySelector('#fm-fg-send').onclick = async () => {
        const g = (i) => m.querySelector(i).value.trim(), msg = m.querySelector('#fm-fg-msg'), wpp = g('#fm-fg-wpp').replace(/\D/g, '');
        if (!g('#fm-fg-ops') || !g('#fm-fg-nome') || wpp.length < 10) { msg.className = 'fm-msg bad'; msg.textContent = 'Preencha OPS, nome e WhatsApp com DDD.'; return; }
        const erro = await gravarPedido(`giaAccess/resets/${id}`, { id, ops: g('#fm-fg-ops'), nome: g('#fm-fg-nome'), whatsapp: wpp, status: 'PENDENTE', createdAt: nowIso() }, msg, m.querySelector('#fm-fg-send'));
        if (erro) { msg.textContent = erro.texto; return; }
        webhookPost({ type: 'PASSWORD_RESET_REQUEST', ops: g('#fm-fg-ops'), nome: g('#fm-fg-nome') });
        m.querySelector('.box').innerHTML = `<h3>Pedido enviado</h3><p>O administrador vai conferir e enviar a senha provisória para o WhatsApp do seu cadastro. Se você trocou de número, avise o administrador.</p><button class="btn btn-secondary" id="fm-fg-ok">Fechar</button>`;
        m.querySelector('#fm-fg-ok').onclick = close;
      };
    });
  }
  async function approveReset(id) {
    const r = (st.resets || {})[id]; if (!r) return;
    if (r.curso) return resetCurso(id, r);
    const key = idKey(r.ops); let prof = null; try { prof = await fbGet(`giaProfiles/${key}`); } catch (e) { const dg = await diagnostico(e); alert('Não consegui ler o cadastro agora. Isso não quer dizer que a pessoa está sem acesso. ' + (dg || 'Confira a internet e tente de novo.')); return; }
    if (!prof) { alert('Esse OPS não tem acesso liberado. Recuse o pedido ou aprove um acesso novo.'); return; }
    const fone = foneOk(prof.phone);              // só o número do cadastro: o do pedido pode ser de qualquer pessoa
    const destino = fone ? `Vai para o WhatsApp do cadastro, final ${fone.slice(-4)}.` : 'Não há WhatsApp no cadastro: a senha aparece só aqui, para entregar pessoalmente.';
    const alerta = fone && r.whatsapp && !mesmoFone(r.whatsapp, fone) ? '\n\nATENÇÃO: o número informado no pedido não é o do cadastro. Confirme com a pessoa antes. Se ela trocou de número, atualize em Permissões.' : '';
    if (!confirm(`Gerar senha provisória para ${prof.name} (${r.ops})? A senha antiga deixa de valer.\n\n${destino}${alerta}`)) return;
    const pass = tempPassword();
    try {
      if (prof.uid) await fbSet(`giaUid/${prof.uid}`, null);
      const { uid, v } = await provisionAccount(key, pass);
      await fbUpdate(`giaProfiles/${key}`, { uid, loginV: v, mustChangePassword: true, active: true, passResetAt: nowIso() });
      await fbUpdate(`giaAccess/resets/${id}`, { status: 'ATENDIDO', doneAt: nowIso(), doneBy: (user() || {}).id || '' });
      safeLog('PASSWORD_RESET', r.ops, 'Senha redefinida pelo admin');
    } catch (e) { const dg = await diagnostico(e); alert('Falha ao redefinir (' + ((e && e.code) || (e && e.message) || 'erro') + '). ' + dg); return; }
    modal('<div></div>', (m, close) => showPass(m, close, prof.name, fone, r.ops, pass, false, soCurso(prof)));
  }
  /* senha nova de quem se cadastrou sozinho no curso: conta nova no Firebase, com o progresso guardado */
  async function resetCurso(id, r) {
    const key = idKey(r.ops), cam = `giaCurso/alunos/${key}`; let a = null;
    try { a = await fbGet(cam); } catch (_) { alert('Não consegui ler o cadastro do curso agora. Tente de novo.'); return; }
    if (!a) { alert('Esse OPS ainda não tem cadastro no curso. Recuse o pedido e peça para a pessoa se cadastrar na página do curso.'); return; }
    if (!confirm(`Gerar senha provisória do curso para ${a.name} (${a.id})? Confirme antes que foi essa pessoa que pediu.`)) return;
    const pass = tempPassword();
    try {
      const { uid, v } = await createAuthUser(key, (a.v || 1) + 1, pass, DOMINIO_CURSO);
      await fbUpdate(cam, { uid, v, trocar: true });
      await fbUpdate(`giaAccess/resets/${id}`, { status: 'ATENDIDO', doneAt: nowIso(), doneBy: (user() || {}).id || '' });
    } catch (e) { alert('Falha ao gerar a senha (' + ((e && e.code) || (e && e.message) || 'erro') + ').'); return; }
    modal('<div></div>', (m, close) => showPass(m, close, a.name, '', a.id, pass, false, true));
  }
  /* conta técnica: usada pela extensão G.ia Monitor e por PCs de mesa. Só grava dados do hub dela. */
  function createExtDialog() {
    const hubs = Object.values(st.hubs || {});
    modal(`<h3>Criar conta técnica</h3><p style="color:var(--text-muted);font-size:13px">Para a extensão (um PC por hub) ou para um PC de mesa. Não é uma pessoa: não vê telas de gestão.</p>
      <label>Nome da conta (sem espaços)</label><input id="fm-ex-id" class="form-control" placeholder="ext-campogrande">
      <label>Hub</label><select id="fm-ex-hub" class="form-control">${hubs.map((h) => `<option value="${esc(h.name)}">${esc(h.name)}</option>`).join('')}</select>
      <div id="fm-ex-msg" class="fm-msg"></div><div class="fm-row"><button class="btn btn-primary" id="fm-ex-ok">Criar</button><button class="btn btn-secondary" id="fm-ex-cancel">Cancelar</button></div>`,
    (m, close) => {
      m.querySelector('#fm-ex-cancel').onclick = close;
      m.querySelector('#fm-ex-ok').onclick = async () => {
        const id = m.querySelector('#fm-ex-id').value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''), msg = m.querySelector('#fm-ex-msg');
        if (id.length < 3) { msg.className = 'fm-msg bad'; msg.textContent = 'Use ao menos 3 letras/números.'; return; }
        const hub = await registerHub(m.querySelector('#fm-ex-hub').value || defaultHub());
        const pass = tempPassword() + tempPassword(), key = idKey(id);
        try {
          const { uid, v } = await provisionAccount(key, pass);
          await fbSet(`giaProfiles/${key}`, { id, key, uid, loginV: v, name: `Conta técnica ${id}`, role: 'EXT', hubKey: hub.key, hubName: hub.name, allowedViews: ['view-fm'], opsAccess: 'LM,FM', hubScope: 'HUB', mustChangePassword: false, active: true, createdAt: nowIso() });
          safeLog('EXT_ACCOUNT', id, `Conta técnica criada (${hub.name})`);
          m.querySelector('.box').innerHTML = `<h3>Conta técnica criada</h3><p>Na extensão, abra o ícone e preencha:</p><div class="fm-pre">E-mail: ${esc(loginEmail(key, v))}\nSenha: ${esc(pass)}</div><p style="color:var(--text-muted);font-size:13px">A senha aparece só agora. Guarde com segurança.</p><button class="btn btn-secondary" id="fm-ex-close">Fechar</button>`;
          m.querySelector('#fm-ex-close').onclick = close;
        } catch (e) { msg.className = 'fm-msg bad'; msg.textContent = 'Falha ao criar (' + ((e && e.code) || (e && e.message) || 'erro') + ').'; }
      };
    });
  }
  async function migrateLegacy() {
    const out = $('fm-migrate-out'); let old = {}; try { old = (await fbGet('giaAccess/users')) || {}; } catch (_) {}
    const list = Object.values(old).filter((x) => x && x.id && x.active !== false);
    if (!list.length) { out.innerHTML = '<p>Não há acessos antigos para migrar.</p>'; return; }
    if (!confirm(`Migrar ${list.length} acesso(s) antigo(s)? Cada pessoa recebe uma senha provisória nova e troca no primeiro acesso.`)) return;
    out.innerHTML = '<p>Migrando…</p>'; const rows = [];
    for (const x of list) {
      const key = idKey(x.id); let exists = null; try { exists = await fbGet(`giaProfiles/${key}`); } catch (_) {}
      if (exists) { rows.push(`<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td colspan="2">já migrado</td></tr>`); continue; }
      const pass = tempPassword();
      try {
        const { uid, v } = await provisionAccount(key, pass);
        await fbSet(`giaProfiles/${key}`, { id: x.id, key, uid, loginV: v, name: x.name, role: x.role === 'GESTOR' || x.role === 'ADMIN' || x.role === 'OPERADOR_CURSO' ? x.role : 'ANALISTA', hubKey: x.hubKey, hubName: x.hubName, allowedViews: x.allowedViews || ['view-fm'], opsAccess: x.opsAccess || opsKindOf(x.hubName), hubScope: x.role === 'GESTOR' || x.role === 'ADMIN' ? 'ALL' : 'HUB', mustChangePassword: true, phone: x.phone || '', cargo: x.cargo || '', active: true, createdAt: nowIso() });
        const text = msgSenha(x.name, x.id, pass, true);
        rows.push(`<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td><b>${esc(pass)}</b></td><td>${x.phone ? `<a class="btn btn-success btn-sm" target="_blank" rel="noopener" href="${esc(waLink(x.phone, text))}">WhatsApp</a>` : ''}</td></tr>`);
      } catch (e) { rows.push(`<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td colspan="2">erro: ${esc((e && e.code) || 'falha')}</td></tr>`); }
    }
    out.innerHTML = `<p><b>Anote ou envie agora: as senhas provisórias só aparecem aqui.</b></p><table><thead><tr><th>Login</th><th>Nome</th><th>Senha provisória</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    safeLog('MIGRATE_USERS', '-', `${list.length} acesso(s) migrado(s) para o login seguro`); renderCloudUsers();
  }
  async function rejectRequest(id) { if (!confirm('Recusar esta solicitação?')) return; await fbUpdate(`giaAccess/requests/${id}`, { status: 'RECUSADO', rejectedAt: nowIso() }); safeLog('ACCESS_REJECT', id, 'Solicitação recusada'); }

  /* ================= 6) REPORTE DIÁRIO ================= */
  function reportData() {
    const list = buildLoads(), k = kpis(list);
    const waves = WAVES.map((w) => { const ls = list.filter((l) => l.wave === w); return { w, lhs: ls.length, done: ls.filter((l) => l.status === 'CONCLUIDO').length, exp: ls.reduce((s, l) => s + l.exp, 0), rec: ls.reduce((s, l) => s + l.rec, 0) }; });
    return { list, k, waves };
  }
  function reportText(r, notes) {
    const { k, waves } = r;
    const lines = [`*Reporte Diário FM — ${myHubName()}*`, `Data: ${dayKey().split('-').reverse().join('/')}`, ''];
    waves.forEach((x) => lines.push(`${x.w}: ${x.done}/${x.lhs} LHs · ${num(x.rec)}/${num(x.exp)} BR`));
    lines.push('', `LHs concluídas: ${k.doneLh}/${k.totalLh}`, `BR conferidos: ${num(k.rec)}/${num(k.exp)}`, `Divergências: ${num(k.div)} · Faltantes: ${num(k.missing)}`, `Tempo médio de descarga: ${k.avg == null ? '—' : Math.round(k.avg / 60000) + ' min'} (meta ${k.target} min)`);
    if (notes && notes.trim()) lines.push('', `Obs.: ${notes.trim()}`);
    return lines.join('\n');
  }
  function reportRender() {
    const root = $('fm-report-root'); if (!root) return; injectCss();
    const c = cfg(), r = reportData(); const prevNotes = ($('fm-rp-notes') || {}).value || (st.fmState.notes || '');
    root.innerHTML = `<div class="panel-box"><div class="panel-title"><span>Reporte Diário — ${esc(myHubName())} · ${esc(dayKey())}</span></div>
      <div class="fm-kpis">
        ${r.waves.map((x) => `<div class="fm-kpi"><small>Onda ${x.w}</small><b>${x.done}/${x.lhs}</b><span>LHs · ${num(x.rec)}/${num(x.exp)} BR</span></div>`).join('')}
        <div class="fm-kpi ${r.k.div ? 'bad' : 'ok'}"><small>Divergências</small><b>${num(r.k.div)}</b><span>${num(r.k.missing)} faltantes</span></div>
        <div class="fm-kpi"><small>Tempo médio</small><b>${r.k.avg == null ? '—' : Math.round(r.k.avg / 60000) + ' min'}</b><span>meta ${r.k.target} min</span></div></div>
      <label style="font-size:12px;color:var(--text-muted)">Observações (editável)</label>
      <textarea id="fm-rp-notes" class="form-control" rows="3" placeholder="Gargalos, ocorrências, pendências…">${esc(prevNotes)}</textarea>
      <label style="font-size:12px;color:var(--text-muted);margin-top:10px;display:block">Prévia do texto (editável)</label>
      <textarea id="fm-rp-text" class="form-control" rows="12">${esc(reportText(r, prevNotes))}</textarea>
      <div class="fm-row"><input id="fm-rp-phone" class="form-control" placeholder="WhatsApp do destino (DDD+número)" value="${esc(c.reportPhone)}"><input id="fm-rp-hook" class="form-control" style="min-width:280px" placeholder="Webhook (opcional)" value="${esc(c.webhook)}"></div>
      <div class="fm-row"><button class="btn btn-secondary" id="fm-rp-refresh">Atualizar prévia</button><button class="btn btn-primary" id="fm-rp-send">Enviar Reporte</button><span id="fm-rp-msg" class="fm-msg"></span></div></div>`;
    $('fm-rp-refresh').onclick = () => { const t = $('fm-rp-text'); t.value = reportText(reportData(), $('fm-rp-notes').value); };
    $('fm-rp-notes').oninput = () => { st.fmState.notes = $('fm-rp-notes').value; };
    $('fm-rp-send').onclick = async () => {
      const text = $('fm-rp-text').value, phone = $('fm-rp-phone').value.trim(), hook = $('fm-rp-hook').value.trim();
      saveCfg({ reportPhone: phone, webhook: hook }); saveFm({ notes: $('fm-rp-notes').value });
      safeLog('REPORTE_DIARIO', '-', `Reporte diário enviado (${myHubName()} · ${dayKey()})`);
      let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch (_) {}
      const hooked = hook ? await webhookPost({ type: 'DAILY_REPORT', hub: myHubName(), day: dayKey(), text }) : false;
      const msg = $('fm-rp-msg'); msg.className = 'fm-msg ok'; msg.textContent = `Registrado no log${copied ? ' · texto copiado' : ''}${hooked ? ' · webhook enviado' : ''}`;
      if (phone) global.open(waLink(phone, text), '_blank', 'noopener');
    };
  }

  /* ================= 7) EXTENSÃO + INSTRUÇÕES ================= */
  function extRender() {
    const root = $('fm-ext-root'); if (!root) return; injectCss();
    const c = cfg(), e = { ...c, ...(st.ext || {}) }, manager = isManager();
    const analyst = `<ol><li>Baixe a extensão pelo link desta tela, extraia o ZIP e, em <code>chrome://extensions</code>, ative o modo desenvolvedor e use <b>Carregar sem compactação</b>.</li>
      <li>Para atualizar, copie os arquivos novos por cima da mesma pasta e clique em <b>Recarregar</b>. Não remova (remover cria um aparelho novo).</li>
      <li>Entre no SPX e deixe aberta a guia de <b>Recebimento</b>. A extensão só lê, não altera nada.</li><li>Acompanhe o FM ao vivo, bipe os BRs e trate as divergências do seu hub.</li></ol>`;
    const mgr = `<ol><li>Acompanhe o recebimento e as cargas em tempo real, por hub ou no <b>Consolidado</b>.</li><li>Use o resumo por onda e os gargalos/divergências para cobrar o hub.</li>
      <li>Ao final do dia, abra <b>Reporte Diário</b>, revise o texto e clique em <b>Enviar Reporte</b>.</li><li>Em Usuários &amp; Acessos, aprove pedidos e confira a função e os módulos de cada pessoa.</li></ol>`;
    root.innerHTML = `<div class="panel-box"><div class="panel-title"><span>Extensão G.ia Monitor</span><span class="fm-chip on">v${esc(e.extVersion || '—')}</span></div>
      <div class="fm-row">${e.extLink ? `<a class="btn btn-primary" target="_blank" rel="noopener" href="${esc(e.extLink)}">Baixar extensão</a>` : '<span style="color:var(--text-muted)">O administrador ainda não informou o link de download.</span>'}</div>
      ${e.extNotes ? `<div class="fm-pre">${esc(e.extNotes)}</div>` : ''}
      <div class="fm-grid2" style="margin-top:14px"><div class="panel-box"><div class="panel-title"><span>Instruções — Analista</span></div>${analyst}</div>
      ${manager ? `<div class="panel-box"><div class="panel-title"><span>Instruções — Gestor</span></div>${mgr}</div>` : ''}</div></div>
      ${manager ? `<div class="panel-box"><div class="panel-title"><span>Configurar extensão (gestor/admin)</span></div>
        <div class="fm-row"><input id="fm-ex-ver" class="form-control" placeholder="Versão (ex.: 1.5.4)" value="${esc(e.extVersion)}"><input id="fm-ex-link" class="form-control" style="min-width:320px" placeholder="Link de download" value="${esc(e.extLink)}"></div>
        <textarea id="fm-ex-notes" class="form-control" rows="2" placeholder="Notas da versão">${esc(e.extNotes)}</textarea>
        <label style="font-size:12px;color:var(--text-muted)">URLs/guias do SPX para abrir ao iniciar o monitoramento (uma por linha)</label>
        <textarea id="fm-ex-urls" class="form-control" rows="3" placeholder="https://spx.shopee.com.br/#/generalReceiveTaskMgt">${esc(e.extUrls)}</textarea>
        <div class="fm-row"><button class="btn btn-primary" id="fm-ex-save">Salvar (para todos)</button><button class="btn btn-secondary" id="fm-ex-send">Enviar URLs à extensão</button><button class="btn btn-secondary" id="fm-ex-notify">Avisar analistas (WhatsApp)</button><span id="fm-ex-msg" class="fm-msg"></span></div>
        <div id="fm-ex-list"></div></div>` : ''}`;
    if (!manager) return;
    const val = () => ({ extVersion: $('fm-ex-ver').value.trim(), extLink: $('fm-ex-link').value.trim(), extNotes: $('fm-ex-notes').value, extUrls: $('fm-ex-urls').value });
    $('fm-ex-save').onclick = async () => { const v = val(); saveCfg(v); try { await fbSet('giaAccess/ext', { ...v, updatedAt: nowIso() }); } catch (_) {} safeLog('EXT_CONFIG', '-', `Extensão v${v.extVersion} configurada`); $('fm-ex-msg').className = 'fm-msg ok'; $('fm-ex-msg').textContent = 'Salvo'; };
    $('fm-ex-send').onclick = () => { const urls = $('fm-ex-urls').value.split('\n').map((x) => x.trim()).filter(Boolean); global.postMessage({ source: 'GIA_WEB_APP', type: 'FM_SET_URLS', urls }, '*'); $('fm-ex-msg').className = 'fm-msg ok'; $('fm-ex-msg').textContent = `${urls.length} URL(s) enviada(s) à extensão`; };
    $('fm-ex-notify').onclick = async () => {
      const v = val(); let users = {}; try { users = (await fbGet('giaAccess/users')) || {}; } catch (_) {}
      const targets = Object.values(users).filter((u) => u.phone && u.role === 'ANALISTA');
      const text = `Nova versão da extensão G.ia Monitor${v.extVersion ? ' v' + v.extVersion : ''}.\n${v.extNotes || ''}\nBaixar: ${v.extLink || '(link no sistema)'}\nPara atualizar: copie os arquivos por cima da pasta e clique em Recarregar.`;
      webhookPost({ type: 'EXT_UPDATE', version: v.extVersion, link: v.extLink, text, phones: targets.map((u) => u.phone) });
      safeLog('EXT_NOTIFY', '-', `Aviso de nova versão (${targets.length} analista(s))`);
      $('fm-ex-list').innerHTML = targets.length ? targets.map((u) => `<div class="fm-row"><span>${esc(u.name)} · ${esc(u.hubName)}</span><a class="btn btn-success btn-sm" target="_blank" rel="noopener" href="${esc(waLink(u.phone, text))}">WhatsApp</a></div>`).join('') : '<small style="color:var(--text-muted)">Nenhum analista com WhatsApp cadastrado.</small>';
    };
  }

  /* ================= start ================= */
  function boot() {
    injectCss(); addLoginLink(); brandLogin(); hookLogin(); hookOpenView(); hookIniciarApp(); restartAutoSync();
    if (st.timer) clearInterval(st.timer); st.timer = setInterval(tickTimers, 1000);
    // sessão já aberta (F5 com sessão salva): garante menu/escopo
    if (user() && doc.getElementById('app-shell') && doc.getElementById('app-shell').style.display !== 'none') { injectViews(); injectMenu(); applyScope(); bindHubState(); if ((MOD.porModulo(user()) || MOD.semFM(user())) && !strictViews()) { MOD.abrirInicio(user()); return; } try { global.openView('view-fm', 'FM / First Mile', doc.querySelector('[data-fm-view="view-fm"]')); } catch (_) {} }
  }
  global.GIA_FM = { podeVer: viewAllowed, ehDono, fbGet, fbSet, fb, fmIngestLiveData, fmSyncApi, fmScan, buildLoads, kpis, normHub, hubKey, sha256, reportText, reportData, state: st, version: '1.0' };
  global.fmIngestLiveData = fmIngestLiveData; global.fmSyncApi = fmSyncApi;
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
