/* G.ia — o anel de carregamento e o que o Robô analista sabe (pedido do Giovani, 31/12/2026: "uma animação leve na aba O que fazer, tipo Jarvis" e "ensine tudo para o robô").
 * Só desenha: não lê nem grava no banco, não faz conta nova e não muda número nenhum. Sem este arquivo, as telas do robô ficam como eram.
 *   carregando()   o anel pequeno no canto da tela, só enquanto O que fazer ainda não tem dados. Chegaram os dados, ele some (escolha dele: suave, no canto, sem atrapalhar a leitura)
 *   avisos         só em CSS: os do Inventário (rb-… e dv-aviso) entram de lado, com o anel girando 3 segundos. Os da Auditoria não mudam (ordem dele: só no Inventário)
 *   saiba(id)      no fim de cada cartão aberto: de onde o número vem, o que entra nele e quando o pacote sai dali
 *   caminhos()     no fim de SPX x G.ia: cada número, a tela do SPX de onde vem e a tela do G.ia onde aparece
 * Leveza (PC de 2 GB): círculos em CSS que só giram, por poucos segundos (sem canvas, imagem ou biblioteca). Parado para quem pediu menos movimento e no PC que não acompanha. */
(function (global) {
  'use strict';
  if (global.GIA_ROBO_MENTE) return;
  var doc = global.document, S = { parado: false, medido: false, aberto: {}, desde: 0, vigia: 0 };

  /* ---------- 1. o anel, só enquanto carrega ---------- */
  /* a tela põe esta marca no lugar dos dados. Marca na tela = anel no canto; sumiu (chegaram os dados, deu erro ou trocou de aba) = o anel se apaga */
  function carregando() { if (!S.vigia) S.vigia = setInterval(olha, 200); setTimeout(olha, 0); return '<span id="rm-marca" hidden></span>'; }
  function olha() {
    var m = doc.getElementById('rm-marca'), e = doc.getElementById('rm-anel'), v = !!(m && m.parentElement && m.parentElement.offsetParent);
    if (v && !e) {
      e = doc.createElement('div'); e.id = 'rm-anel'; e.className = S.parado ? 'rm-parado' : ''; e.setAttribute('aria-hidden', 'true');      // o texto "Lendo a última varredura" da tela já diz o mesmo a quem usa leitor de tela
      e.innerHTML = '<div><i class="rm-a"></i><i class="rm-b"></i><i class="rm-c"></i><i class="rm-n"></i></div><span>Analisando</span>'; doc.body.appendChild(e); S.desde = performance.now(); if (!S.medido) { S.medido = true; mede(); } return;
    }
    if (v) { if (e.classList.contains('rm-sai')) e.classList.remove('rm-sai'); return; }
    if (e && performance.now() - S.desde < 700) return;      // leitura muito rápida: não pisca
    clearInterval(S.vigia); S.vigia = 0; if (!e) return; e.classList.add('rm-sai'); setTimeout(function () { if (e.classList.contains('rm-sai')) e.remove(); }, 450);
  }
  /* PC fraco: mede meio segundo, uma vez. Menos de 20 quadros por segundo = o anel aparece parado */
  function mede() {
    if (!global.requestAnimationFrame) return; var n = 0, t0 = 0;
    var q = function (t) { if (!t0) t0 = t; n++; if (t - t0 < 500) return global.requestAnimationFrame(q); if (doc.hidden || n * 1000 / (t - t0) >= 20) return; S.parado = true; var e = doc.getElementById('rm-anel'); if (e) e.classList.add('rm-parado'); };
    global.requestAnimationFrame(q);
  }

  /* ---------- 2. o que o robô sabe ---------- */
  /* cada cartão de O que fazer: [de onde vem, o que entra, quando sai dali]. Mudou a regra em analisa() (gia-robo.js), mudar aqui */
  var CART = {
    bip: ['Contagem do Parcel Sweeper, a última que terminou.', 'Tudo que foi bipado no piso, uma vez cada BR. O esperado é a lista do próprio SPX.', 'Só muda na próxima contagem.'],
    parc: ['A mesma contagem do Parcel, cruzada com as tratativas abertas no SPX (Pedido de Execução).', 'Os bipados que não são de rota: liquidação, reversa, outro hub, delivery, endereço, STF, avaria e outras.', 'Quando o pacote sai do hub ou a contagem seguinte não o acha mais.'],
    semrota: ['Contagem do piso e lista de pedidos do hub.', 'Está no piso e sem rota: nunca teve, perdeu na conferência ou foi bipado na rota errada e a certa já saiu.', 'Quando entra em rota ou sai do hub.'],
    xpt: ['Lista de pedidos do hub, com destino XPT.', 'Está no hub e ainda fora de TO.', 'Quando entra numa TO.'],
    mob: ['Lista de pedidos do hub, com destino Mobile.', 'Está no hub e sem rota.', 'Quando entra em rota ou sai na van.'],
    liq: ['Contagem do piso e Pedido de Execução do SPX.', 'O SPX pede liquidação. Não conta como backlog nem como atrasado.', 'Quando sai do hub ou o SPX deixa de pedir.'],
    rev: ['Lista de pedidos do hub e Pedido de Execução do SPX.', 'Devolução iniciada ou volta ao SoC. Não conta como backlog nem como atrasado.', 'Quando sai do hub na TO.'],
    end: ['Motivo da ocorrência no SPX e tratativas de endereço.', 'Endereço não encontrado ou mudança de endereço.', 'Quando o endereço é corrigido e o pacote ganha rota.'],
    stf: ['Contagem do piso e Pedido de Execução do SPX.', 'Confisco. Vai para a estação que o SPX indicar.', 'Quando sai do hub.'],
    ent: ['Contagem do piso.', 'Foi bipado no piso, mas o SPX já diz entregue. Pode ser pacote duplicado.', 'Quando a contagem seguinte não o acha mais.'],
    ava: ['Situação do pedido, Pedido de Execução e tickets do SPX.', 'Avaria marcada, ticket esperando resposta ou descarte a concluir.', 'Quando a tratativa fecha e o pacote sai do hub.'],
    trat: ['Contagem do piso e Pedido de Execução do SPX.', 'Exceção sem grupo, etiqueta para reimprimir ou rota que o SPX mudou.', 'Quando a tratativa fecha.'],
    hub: ['Destino do pedido no SPX.', 'O pacote está aqui e o destino é outra estação.', 'Quando é mandado para a estação certa.'],
    noshow: ['Atribuição de Entrega, no SPX.', 'Rota de outro dia que ainda não saiu. O SPX não diz o motivo.', 'Quando a rota é liberada.'],
    volta: ['Lista de pedidos do hub.', 'Voltou da rota e ninguém bipou de volta. Pode estar com o motorista: por isso não soma no piso.', 'Quando o hub recebe, sai de novo ou entrega.'],
    nb: ['Lista de pedidos do hub contra a contagem do piso.', 'O SPX diz que está no hub e a contagem não achou.', 'Quando for bipado ou o SPX mudar a situação.'],
    sis: ['Pedido de Execução e situação do pedido no SPX.', 'A tratativa existe, mas a contagem não achou o pacote no piso.', 'Quando a tratativa fecha ou o pacote é bipado.'] };
  /* [número, tela do SPX, tela do G.ia, cuidado]. Só nome de tela: nenhum endereço de consulta aqui, porque o arquivo é público */
  var CAM = [
    ['Recebimento', [['Recebido no dia', 'Gestão de Recebimento. Sem acesso a ela, lista de pedidos pela hora da chegada', 'Produtividade, Recebimento', 'pela lista não dá para saber quem bipou'], ['Carretas e pacotes das carretas', 'Viagens da transportadora', 'Produtividade, Descarregamento', 'o XPT já está dentro do total'], ['Backlog bipado', 'Registro de bipes do pedido', 'Produtividade, Backlog', 'a leitura mais completa entre bipe e conferência, nunca a soma']]],
    ['Expedição', [['Rotas e pacotes conferidos, faltantes, incorretos', 'Conferência das rotas', 'Gestão de Auditoria', 'conta por rota: a não conferida volta na viagem seguinte'], ['Rotas que não saíram', 'Atribuição de Entrega', 'O que fazer e Auditoria, Ao vivo', 'motorista escalado não prova que ele vem'], ['XPT em TO e XPT que saiu', 'TOs de saída', 'Produtividade, XPT', 'a hora de concluir a TO é o fechamento, não a saída']]],
    ['Piso', [['Bipados no piso', 'Parcel Sweeper', 'Contagens do piso', 'vale a última contagem, nunca a soma delas'], ['Pacotes no hub e recebidos sem rota', 'Lista de pedidos do hub', 'Pendentes no piso', 'o SPX dizer que está no hub não prova que está no piso'], ['Voltaram da rota e on hold', 'Lista de pedidos e ocorrências (on hold)', 'Voltaram da rota', 'um pacote pode estar nas duas: não somar'], ['Auto add', 'Histórico do pedido', 'Voltaram da rota', 'o dia vai das 16:00 da véspera às 16:00']]],
    ['Tratativas', [['Tratativas abertas', 'Pedido de Execução', 'Tratativas', 'só alguns logins do SPX abrem'], ['Tickets de avaria', 'Central de tickets', 'Tratativas', 'embalagem vazia não é avaria'], ['Quem tratou', 'Visão Geral da Operação Diária', 'Quem tratou', 'conta registros; um BR pode ter mais de um'], ['TOs e liquidação ao SoC', 'TOs para o SoC', 'Reporte de turno e Reversa e STF', 'conta as mandadas no dia, também as que já saíram']]] ];
  var dobra = function (k, t, h) { return '<details class="fm-glass rb-c rm-d" data-k="' + k + '"' + (S.aberto[k] ? ' open' : '') + '><summary>' + t + '</summary>' + h + '</details>'; };
  function saiba(id) {
    var c = CART[/^parc/.test(id) ? 'parc' : id]; if (!c) return '';
    return dobra('c_' + id, 'Como o robô chega neste número', '<dl><dt>De onde vem</dt><dd>' + c[0] + '</dd><dt>O que entra</dt><dd>' + c[1] + '</dd><dt>Quando sai daqui</dt><dd>' + c[2] + '</dd></dl>');
  }
  function caminhos() {
    return '<div class="ip-t"><span><b>De onde vem cada número</b><small>A tela do SPX, a tela do G.ia e o cuidado ao comparar</small></span></div>' + CAM.map(function (g, i) { return dobra('m_' + i, g[0], '<ul class="ip-fo">' + g[1].map(function (x) { return '<li><span>' + x[0] + '<small>SPX: ' + x[1] + '</small><small>G.ia: ' + x[2] + '</small><small class="rm-cu">Cuidado: ' + x[3] + '</small></span></li>'; }).join('') + '</ul>'); }).join('');
  }
  if (doc) {
    doc.addEventListener('toggle', function (e) { var k = e.target && e.target.getAttribute && e.target.getAttribute('data-k'); if (k && e.target.classList.contains('rm-d')) S.aberto[k] = e.target.open; }, true);
    var st = doc.createElement('style'); st.textContent = '#rm-anel{position:fixed;right:22px;bottom:22px;z-index:60;display:flex;flex-direction:row-reverse;align-items:center;gap:10px;pointer-events:none;color:#94a3b8;font-size:13px;letter-spacing:.04em;opacity:.9;animation:rm-e .5s ease-out;transition:opacity .4s}#rm-anel.rm-sai{opacity:0}#rm-anel>div{position:relative;width:52px;height:52px}#rm-anel i{position:absolute;border-radius:50%;box-sizing:border-box}.rm-a{inset:0;border:2px solid rgba(56,189,248,.14);border-top-color:#38bdf8;border-right-color:#38bdf8;animation:rm-g 5s linear infinite}.rm-b{inset:7px;border:2px solid transparent;border-top-color:#fb923c;border-bottom-color:rgba(251,146,60,.35);animation:rm-g 3.5s linear infinite reverse}.rm-c{inset:14px;border:1px dashed rgba(255,255,255,.3)}.rm-n{inset:21px;background:#e0f2fe;animation:rm-p 2.4s ease-in-out infinite}.rm-a,.rm-b{will-change:transform}@keyframes rm-g{to{transform:rotate(360deg)}}@keyframes rm-p{50%{opacity:.35}}@keyframes rm-e{from{opacity:0}}#rm-anel.rm-parado i{animation:none}.aud-toast[id^="rb-"],#dv-aviso{position:relative;animation:rm-av .6s cubic-bezier(.2,.7,.2,1)}.aud-toast[id^="rb-"]>b,#dv-aviso>b{padding-right:34px}.aud-toast[id^="rb-"]::before,.aud-toast[id^="rb-"]::after,#dv-aviso::before,#dv-aviso::after{content:"";position:absolute;box-sizing:border-box;border-radius:50%;pointer-events:none;opacity:0}.aud-toast[id^="rb-"]::before,#dv-aviso::before{top:10px;right:12px;width:26px;height:26px;border:2px solid rgba(56,189,248,.16);border-top-color:#38bdf8;border-right-color:#38bdf8;animation:rm-g 1.6s linear 2,rm-v 3.2s ease-in-out}.aud-toast[id^="rb-"]::after,#dv-aviso::after{top:15px;right:17px;width:16px;height:16px;border:2px solid transparent;border-top-color:#fb923c;animation:rm-g 1.1s linear 3 reverse,rm-v 3.2s ease-in-out}@keyframes rm-av{from{opacity:0;transform:translateX(24px)}}@keyframes rm-v{15%,80%{opacity:1}}.rm-d summary{cursor:pointer;font-size:15px;font-weight:600;padding:4px 0}.rm-d summary:focus-visible{outline:2px solid #38bdf8;outline-offset:4px;border-radius:6px}.rm-d dl{margin:10px 0 0;font-size:14px;line-height:1.5}.rm-d dt{color:var(--text-muted);font-size:13px}.rm-d dd{margin:0 0 8px}.rm-d .ip-fo small{display:block}.rm-d .rm-cu{color:#fcd34d}@media(max-width:900px){#rm-anel{right:14px;bottom:78px}#rm-anel>div{width:44px;height:44px}.rm-b{inset:6px}.rm-c{inset:12px}.rm-n{inset:18px}}@media(prefers-reduced-motion:reduce){#rm-anel,#rm-anel i,.aud-toast[id^="rb-"],#dv-aviso,.aud-toast[id^="rb-"]::before,.aud-toast[id^="rb-"]::after,#dv-aviso::before,#dv-aviso::after{animation:none}}'; doc.head.appendChild(st);
  }
  global.GIA_ROBO_MENTE = { carregando: carregando, saiba: saiba, caminhos: caminhos, cartoes: CART, state: S };
})(typeof window !== 'undefined' ? window : globalThis);
