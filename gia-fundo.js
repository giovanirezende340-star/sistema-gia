/* G.ia — fundo animado do login (ruas e pontos em movimento). Usado em index.html e mesa.html.
 * No G.ia para sozinho quando a tela de login some. Na página da mesa continua atrás do painel, mais leve: GIA_FUNDO.mesa().
 * Com a mesa aberta: até 20 quadros por segundo (15 em PC de 2 GB ou 2 núcleos) e resolução simples. PC que não acompanha cai para 10 e, se ainda pesar,
 * as bolinhas param (fica a foto) e tentam de novo depois de 10 min. Com a aba escondida o navegador não desenha nada. */
(function initLoginAmbientCanvas() {
  const canvas = document.getElementById('neural-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: false });   // sempre cheio: o navegador não precisa misturar com o que está atrás
  if (!ctx) return;

  // PC fraco (2 GB): metade dos quadros e resolução simples; o desenho é o mesmo
  const leve = (navigator.deviceMemory || 8) <= 2;
  let rodando = false, par = false;
  let naMesa = false, quadro = 50, ultimo = 0, passo = leve ? 0.032 : 0.016;
  let medeDe = 0, medeN = 0, lentas = 0, volta = null;
  const base = document.createElement('canvas'), bctx = base.getContext('2d', { alpha: false });   // fundo e ruas: desenhados uma vez só
  let width = 0;
  let height = 0;
  let roads = [];
  let walkers = [];
  let pulses = [];
  let lastPulseSpawn = 0;

  function resizeCanvas() {
    const loginScreen = document.getElementById('login-screen');
    if (!naMesa && (!loginScreen || getComputedStyle(loginScreen).display === 'none')) return;

    const dpr = leve || naMesa ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const mudou = width !== window.innerWidth || height !== window.innerHeight;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = base.width = Math.floor(width * dpr);
    canvas.height = base.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mudou || !roads.length) buildCityStyleRoads();   // mesmo tamanho: as bolinhas seguem de onde estavam ao entrar na mesa
    drawBase(bctx);
    drawBackground(performance.now(), true);
  }

  function sampleSmoothCurve(controlPts, stepsPerSeg = 14) {
    const out = [];
    for (let i = 0; i < controlPts.length - 1; i++) {
      const p0 = controlPts[Math.max(0, i - 1)];
      const p1 = controlPts[i];
      const p2 = controlPts[i + 1];
      const p3 = controlPts[Math.min(controlPts.length - 1, i + 2)];

      for (let s = 0; s < stepsPerSeg; s++) {
        const t = s / stepsPerSeg;
        const t2 = t * t;
        const t3 = t2 * t;

        const x =
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const y =
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
        out.push({ x, y });
      }
    }
    out.push({ ...controlPts[controlPts.length - 1] });

    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i < out.length; i++) {
      totalLen += Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y);
      cumLen.push(totalLen);
    }
    return { pts: out, cumLen, totalLen: Math.max(totalLen, 1) };
  }

  function getPointAtProgress(road, u) {
    const target = Math.max(0, Math.min(1, u)) * road.totalLen;
    const { pts, cumLen } = road;
    for (let i = 1; i < cumLen.length; i++) {
      if (cumLen[i] >= target) {
        const prev = cumLen[i - 1];
        const segLen = Math.max(cumLen[i] - prev, 0.0001);
        const f = (target - prev) / segLen;
        return {
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f
        };
      }
    }
    return pts[pts.length - 1];
  }

  function buildCityStyleRoads() {
    const w = width || 1280;
    const h = height || 720;
    const cx = w * 0.5;
    const cy = h * 0.48;

    const specs = [
      [{ x: -0.05 * w, y: 0.14 * h }, { x: 0.22 * w, y: 0.18 * h }, { x: 0.52 * w, y: 0.12 * h }, { x: 0.80 * w, y: 0.20 * h }, { x: 1.05 * w, y: 0.15 * h }],
      [{ x: -0.05 * w, y: 0.42 * h }, { x: 0.25 * w, y: 0.36 * h }, { x: 0.50 * w, y: 0.44 * h }, { x: 0.76 * w, y: 0.38 * h }, { x: 1.05 * w, y: 0.43 * h }],
      [{ x: -0.05 * w, y: 0.72 * h }, { x: 0.24 * w, y: 0.78 * h }, { x: 0.54 * w, y: 0.69 * h }, { x: 0.82 * w, y: 0.76 * h }, { x: 1.05 * w, y: 0.71 * h }],
      [{ x: 0.14 * w, y: -0.05 * h }, { x: 0.18 * w, y: 0.24 * h }, { x: 0.13 * w, y: 0.54 * h }, { x: 0.19 * w, y: 0.80 * h }, { x: 0.15 * w, y: 1.05 * h }],
      [{ x: 0.38 * w, y: -0.05 * h }, { x: 0.34 * w, y: 0.28 * h }, { x: 0.41 * w, y: 0.56 * h }, { x: 0.36 * w, y: 0.82 * h }, { x: 0.39 * w, y: 1.05 * h }],
      [{ x: 0.64 * w, y: -0.05 * h }, { x: 0.68 * w, y: 0.26 * h }, { x: 0.62 * w, y: 0.55 * h }, { x: 0.67 * w, y: 0.81 * h }, { x: 0.65 * w, y: 1.05 * h }],
      [{ x: 0.86 * w, y: -0.05 * h }, { x: 0.82 * w, y: 0.25 * h }, { x: 0.88 * w, y: 0.54 * h }, { x: 0.83 * w, y: 0.80 * h }, { x: 0.86 * w, y: 1.05 * h }],
      [{ x: -0.05 * w, y: 0.88 * h }, { x: 0.24 * w, y: 0.64 * h }, { x: cx, y: cy }, { x: 0.76 * w, y: 0.30 * h }, { x: 1.05 * w, y: 0.08 * h }],
      [{ x: -0.05 * w, y: 0.10 * h }, { x: 0.26 * w, y: 0.30 * h }, { x: cx, y: cy }, { x: 0.74 * w, y: 0.66 * h }, { x: 1.05 * w, y: 0.88 * h }]
    ];

    roads = specs.map((pts, idx) => ({ id: idx, ...sampleSmoothCurve(pts, 14) }));
    walkers = [];
    const perRoad = Math.max(4, Math.min(8, Math.floor((w * h) / 140000)));
    roads.forEach((road, rIdx) => {
      for (let i = 0; i < perRoad; i++) {
        walkers.push({
          roadIdx: rIdx,
          u: (i + 0.25) / perRoad,
          dir: (i + rIdx) % 2 === 0 ? 1 : -1,
          speed: 0.025 + ((i * 7 + rIdx * 13) % 10) * 0.0028,
          radius: i % 3 === 0 ? 2.6 : 1.9,
          isWhiteCore: i % 2 === 0
        });
      }
    });
    pulses = [];
  }

  function spawnPulse(now) {
    if (!roads.length || pulses.length >= 16) return;
    const roadIdx = Math.floor(Math.random() * roads.length);
    const dir = Math.random() < 0.5 ? 1 : -1;
    pulses.push({
      roadIdx,
      dir,
      u: dir === 1 ? 0 : 1,
      speed: 0.16 + Math.random() * 0.09,
      born: now,
      maxAge: 7500
    });
  }

  function drawBase(ctx) {
    const w = width || 1280;
    const h = height || 720;
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 20, w * 0.5, h * 0.48, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#0d1934');
    bg.addColorStop(0.55, '#070d1d');
    bg.addColorStop(1, '#03060e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const road of roads) {
      if (!road.pts.length) continue;
      ctx.beginPath();
      ctx.moveTo(road.pts[0].x, road.pts[0].y);
      for (let i = 1; i < road.pts.length; i++) ctx.lineTo(road.pts[i].x, road.pts[i].y);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(road.pts[0].x, road.pts[0].y);
      for (let i = 1; i < road.pts.length; i++) ctx.lineTo(road.pts[i].x, road.pts[i].y);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.08)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();
    if (naMesa) { ctx.fillStyle = 'rgba(7, 13, 29, 0.35)'; ctx.fillRect(0, 0, w, h); }   // mais escuro atrás do painel, para a leitura
  }

  function drawBackground(now, parado) {
    if (parado) passo = 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, 0, 0);
    ctx.restore();
    ctx.save();
    if (naMesa) ctx.globalAlpha = 0.65;

    const pulseWave = 0.75 + 0.25 * Math.sin(now * 0.0022);
    for (let i = walkers.length - 1; i >= 0; i--) {
      const wk = walkers[i];
      const road = roads[wk.roadIdx];
      if (!road) continue;
      wk.u += wk.dir * wk.speed * passo;
      if (wk.u > 1.02 || wk.u < -0.02) {
        walkers.splice(i, 1);
        continue;
      }
      const pos = getPointAtProgress(road, Math.max(0, Math.min(1, wk.u)));
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, wk.radius * 3.2, 0, Math.PI * 2);
      ctx.fillStyle = wk.isWhiteCore
        ? `rgba(224, 242, 254, ${0.14 * pulseWave})`
        : `rgba(56, 189, 248, ${0.18 * pulseWave})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, wk.radius, 0, Math.PI * 2);
      ctx.fillStyle = wk.isWhiteCore ? '#f0f9ff' : '#38bdf8';
      ctx.fill();
    }

    while (walkers.length < Math.max(24, roads.length * 4)) {
      const rIdx = Math.floor(Math.random() * roads.length);
      const dir = Math.random() < 0.5 ? 1 : -1;
      walkers.push({
        roadIdx: rIdx,
        u: dir === 1 ? 0 : 1,
        dir,
        speed: 0.025 + Math.random() * 0.025,
        radius: 1.9 + Math.random() * 0.9,
        isWhiteCore: Math.random() < 0.5
      });
    }

    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      const road = roads[p.roadIdx];
      const age = now - p.born;
      if (!road || age > p.maxAge) {
        pulses.splice(i, 1);
        continue;
      }
      p.u += p.dir * p.speed * passo;
      if (p.u > 1.05 || p.u < -0.05) {
        pulses.splice(i, 1);
        continue;
      }
      const head = getPointAtProgress(road, Math.max(0, Math.min(1, p.u)));
      const tail = getPointAtProgress(road, Math.max(0, Math.min(1, p.u - p.dir * 0.12)));
      const fade = Math.min(1, age / 250) * Math.min(1, (p.maxAge - age) / 400);

      const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.65, `rgba(56, 189, 248, ${0.55 * fade})`);
      grad.addColorStop(1, `rgba(255, 255, 255, ${0.95 * fade})`);

      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(head.x, head.y);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(head.x, head.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * fade})`;
      ctx.fill();
    }
    ctx.restore();
  }

  /* a cada 3 s confere se o PC acompanha; dois períodos lentos seguidos baixam o ritmo */
  function mede(now) {
    if (!medeDe || now - ultimo > 3000) { medeDe = now; medeN = 0; lentas = 0; return true; }   // começou agora ou a aba estava escondida
    medeN++;
    if (now - medeDe < 3000) return true;
    lentas = medeN < 0.6 * (now - medeDe) / quadro ? lentas + 1 : 0;
    medeDe = now; medeN = 0;
    if (lentas < 2) return true;
    lentas = 0;
    if (quadro < 100) { quadro = 100; return true; }
    volta = setTimeout(function () { volta = null; if (naMesa) ligar(); }, 600000);
    return false;
  }
  function loop(now) {
    if (naMesa) {
      if (now - ultimo < quadro - 5) { requestAnimationFrame(loop); return; }
      if (!mede(now)) { rodando = false; return; }
      passo = Math.min(0.1, (now - ultimo) / 1000);   // pelo tempo: a mesma velocidade em qualquer PC
    } else {
      const loginScreen = document.getElementById('login-screen');
      if (loginScreen && getComputedStyle(loginScreen).display === 'none') { rodando = false; return; }
      if (leve && (par = !par)) { requestAnimationFrame(loop); return; }
      passo = leve ? 0.032 : 0.016;
    }
    ultimo = now;
    requestAnimationFrame(loop);
    if (!width || !height) resizeCanvas();
    if (now - lastPulseSpawn > 650) { spawnPulse(now); lastPulseSpawn = now; }
    drawBackground(now);
  }
  function ligar() { medeDe = 0; if (rodando) return; rodando = true; requestAnimationFrame(loop); }
  function iniciar() { if (rodando && !naMesa) return; naMesa = false; clearTimeout(volta); resizeCanvas(); ligar(); }
  function mesa() { if (naMesa) return; naMesa = true; quadro = leve || (navigator.hardwareConcurrency || 4) <= 2 ? 66 : 50; resizeCanvas(); ligar(); }

  window.addEventListener('resize', resizeCanvas);
  window.GIA_FUNDO = { iniciar, mesa };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
