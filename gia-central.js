/*
 * G.ia — complemento central v2 (carregar DEPOIS do script principal do index.html).
 *  • Visão Geral do Dia  → ondas separadas: "ao vivo" no topo, cartões por onda, resultado do dia.
 *  • Recebimento (Meta e Ritmo) → meta/ritmo por onda; ranking único, do maior para o menor; produção por hora.
 *  • Mapas → OpenStreetMap (a Carto passou a exigir chave) mantendo o visual escuro.
 *  • Romaneio: qualquer pessoa de Campo Grande com login próprio envia e recebe (ver ROM_PERFIS). Se o dia e a onda já têm arquivo, pergunta antes de trocar. Ao Vivo para todos; Histórico por data.
 *  • Todos os textos novos seguem o idioma escolhido em Configurações → Idioma.
 */
(function giaCentral(global) {
  'use strict';
  if (global.__GIA_CENTRAL__) return;
  global.__GIA_CENTRAL__ = true;
  document.documentElement.dataset.giaCentralReceive = '1';

  const SHIFTS = ['AM1', 'AM2', 'PM'];
  const central = { lista: {}, hourly: {}, hourlyLocal: null, liveActive: {}, liveAll: {}, metas: {}, historyDays: [], histModel: null };
  const bound = { key: '', refs: [] };
  const applying = {};
  const publishing = {};
  const autoPublished = {};
  const envioFalhou = {};          // onda -> syncPending do envio que o banco recusou (não insiste sozinho até recarregar a página)
  const ciente = {};               // onda -> versão da nuvem que a pessoa viu e aceitou trocar ('' = não havia nenhuma)
  let recebeRecusado = false;
  let conectado = false;
  const ui = { open: {} };
  let localAuditAt = 0;
  let renderTimer = null;

  /* ================= IDIOMAS ================= */
  const CAT = {
    'Ao vivo agora': { en: 'Live now', es: 'En vivo ahora', zh: '当前实时' },
    'Cada onda mostra só os seus próprios dados. A onda concluída desce para os cartões e a próxima assume o topo.': { en: 'Each wave shows only its own data. A completed wave moves down to the cards and the next one takes the top.', es: 'Cada ola muestra solo sus propios datos. La ola finalizada baja a las tarjetas y la siguiente pasa arriba.', zh: '每个波次只显示自己的数据。已完成的波次移到下方卡片，下一波次接管顶部。' },
    'AO VIVO': { en: 'LIVE', es: 'EN VIVO', zh: '实时' },
    'CONCLUÍDA': { en: 'COMPLETED', es: 'FINALIZADA', zh: '已完成' },
    'Onda __GIA0__': { en: 'Wave __GIA0__', es: 'Ola __GIA0__', zh: '波次 __GIA0__' },
    'Recebidos na onda': { en: 'Received in wave', es: 'Recibidos en la ola', zh: '本波次已收货' },
    'Resultado por onda': { en: 'Result by wave', es: 'Resultado por ola', zh: '各波次结果' },
    'Cada cartão guarda o resultado da sua onda. Dados nunca se misturam entre ondas.': { en: 'Each card keeps its own wave result. Data is never mixed between waves.', es: 'Cada tarjeta conserva el resultado de su ola. Los datos nunca se mezclan entre olas.', zh: '每张卡片保存各自波次的结果，数据绝不在波次之间混合。' },
    'Resultado do dia — todas as ondas': { en: 'Day result — all waves', es: 'Resultado del día — todas las olas', zh: '当日结果 — 所有波次' },
    'PARCIAL': { en: 'PARTIAL', es: 'PARCIAL', zh: '进行中' },
    'FINAL': { en: 'FINAL', es: 'FINAL', zh: '最终' },
    'Recebido no dia (tarefas RT)': { en: 'Received today (RT tasks)', es: 'Recibido hoy (tareas RT)', zh: '今日已收货（RT 任务）' },
    'Ao vivo — sem romaneio': { en: 'Live — no manifest', es: 'En vivo — sin manifiesto', zh: '实时 — 无清单' },
    'Há recebimento em andamento, mas nenhum romaneio foi carregado. Carregue o romaneio da onda para ver previsto, rotas e LHs.': { en: 'Receiving is under way but no manifest is loaded. Load the wave manifest to see forecast, routes and LHs.', es: 'Hay recepción en curso, pero no se cargó ningún manifiesto. Cargue el manifiesto de la ola para ver previsión, rutas y LHs.', zh: '正在收货，但尚未加载任何清单。请加载波次清单以查看预计量、路线和 LH。' },
    'Aguardando recebimento e romaneio': { en: 'Awaiting receiving and manifest', es: 'Esperando recepción y manifiesto', zh: '等待收货和清单' },
    'Próxima onda': { en: 'Next wave', es: 'Próxima ola', zh: '下一波次' },
    'Todas as ondas carregadas estão concluídas.': { en: 'All loaded waves are completed.', es: 'Todas las olas cargadas están finalizadas.', zh: '所有已加载的波次均已完成。' },
    'Única onda carregada: todo o recebimento do dia': { en: 'Only wave loaded: all of the day’s receiving', es: 'Única ola cargada: toda la recepción del día', zh: '仅加载了一个波次：当日全部收货' },
    'Tarefas RT classificadas pelos BRs do romaneio': { en: 'RT tasks classified by their manifest BRs', es: 'Tareas RT clasificadas por sus BR del manifiesto', zh: '按清单 BR 分类的 RT 任务' },
    'Tarefas RT ligadas à onda pela LH': { en: 'RT tasks linked to the wave by LH', es: 'Tareas RT vinculadas a la ola por LH', zh: '按 LH 关联到该波次的 RT 任务' },
    'BRs do romaneio já identificados': { en: 'Manifest BRs already identified', es: 'BR del manifiesto ya identificados', zh: '已识别的清单 BR' },
    'Abra cada RT (“Visualizar”) uma vez para cruzar os BRs com o romaneio': { en: 'Open each RT (“View”) once so its BRs can be crossed with the manifest', es: 'Abra cada RT (“Ver”) una vez para cruzar sus BR con el manifiesto', zh: '请打开每个 RT（“查看”）一次，以便将其 BR 与清单交叉核对' },
    '__GIA0__ sem onda identificada': { en: '__GIA0__ without an identified wave', es: '__GIA0__ sin ola identificada', zh: '__GIA0__ 未识别波次' },
    'Recebimento por onda': { en: 'Receiving by wave', es: 'Recepción por ola', zh: '按波次收货' },
    'Meta da onda = previsto do romaneio. O ranking, na aba Por pessoa, reúne todas as ondas.': { en: 'Wave target = manifest forecast. The ranking, in the Per person tab, combines all waves.', es: 'Meta de la ola = previsión del manifiesto. El ranking, en la pestaña Por persona, reúne todas las olas.', zh: '波次目标 = 清单预计量。「按人员」标签中的排名合并所有波次。' },
    'Meta (previsto)': { en: 'Target (forecast)', es: 'Meta (previsión)', zh: '目标（预计）' },
    'Recebido': { en: 'Received', es: 'Recibido', zh: '已收货' },
    'Ritmo da onda': { en: 'Wave pace', es: 'Ritmo de la ola', zh: '波次速度' },
    'Aguardando romaneio desta onda': { en: 'Waiting for this wave’s manifest', es: 'Esperando el manifiesto de esta ola', zh: '等待此波次的清单' },
    'Ranking e produção por hora — operador': { en: 'Ranking and hourly output — operator', es: 'Ranking y producción por hora — operador', zh: '排名与每小时产量 — 操作员' },
    'Produção do time por hora': { en: 'Team output per hour', es: 'Producción del equipo por hora', zh: '团队每小时产量' },
    'Exportar Excel': { en: 'Export Excel', es: 'Exportar Excel', zh: '导出 Excel' },
    'Hora': { en: 'Hour', es: 'Hora', zh: '小时' },
    'Produzido': { en: 'Output', es: 'Producido', zh: '产量' },
    'Operadores': { en: 'Operators', es: 'Operadores', zh: '操作员' },
    'Acumulado': { en: 'Cumulative', es: 'Acumulado', zh: '累计' },
    'Time': { en: 'Team', es: 'Equipo', zh: '团队' },
    'Total': { en: 'Total', es: 'Total', zh: '合计' },
    'Sem onda': { en: 'No wave', es: 'Sin ola', zh: '无波次' },
    'Antes do monitor': { en: 'Before the monitor', es: 'Antes del monitor', zh: '监控启动前' },
    'Sem leituras ainda.': { en: 'No readings yet.', es: 'Aún no hay lecturas.', zh: '尚无读数。' },
    '__GIA0__ tarefas RT · monitor ligado desde __GIA1__ · cada RT conta uma vez': { en: '__GIA0__ RT tasks · monitor on since __GIA1__ · each RT counts once', es: '__GIA0__ tareas RT · monitor activo desde __GIA1__ · cada RT cuenta una vez', zh: '__GIA0__ 个 RT 任务 · 监控自 __GIA1__ 启动 · 每个 RT 只计一次' },
    '__GIA0__ tarefas RT · cada RT conta uma vez': { en: '__GIA0__ RT tasks · each RT counts once', es: '__GIA0__ tareas RT · cada RT cuenta una vez', zh: '__GIA0__ 个 RT 任务 · 每个 RT 只计一次' },
    '__GIA0__ estimados pelo tempo de vida do RT': { en: '__GIA0__ estimated from each RT’s lifetime', es: '__GIA0__ estimados por el tiempo de vida del RT', zh: '__GIA0__ 按 RT 存续时间估算' },
    'Bipando': { en: 'Scanning', es: 'Escaneando', zh: '扫描中' },
    'Parado': { en: 'Idle', es: 'Detenido', zh: '空闲' },
    'Histórico por data': { en: 'History by date', es: 'Historial por fecha', zh: '按日期查看历史' },
    'Histórico de produção por data': { en: 'Production history by date', es: 'Historial de producción por fecha', zh: '按日期查看产量历史' },
    'Dados / Histórico por data': { en: 'Data / History by date', es: 'Datos / Historial por fecha', zh: '数据 / 按日期查看历史' },
    'Hoje': { en: 'Today', es: 'Hoy', zh: '今天' },
    'Hoje (ao vivo).': { en: 'Today (live).', es: 'Hoy (en vivo).', zh: '今天（实时）。' },
    'Hoje: ainda sem leituras.': { en: 'Today: no readings yet.', es: 'Hoy: aún sin lecturas.', zh: '今天：尚无读数。' },
    'A carregar…': { en: 'Loading…', es: 'Cargando…', zh: '加载中…' },
    'Não há registo guardado para esta data.': { en: 'No record saved for this date.', es: 'No hay registro guardado para esta fecha.', zh: '该日期没有保存的记录。' },
    'Dia fechado em __GIA0__.': { en: 'Day closed on __GIA0__.', es: 'Día cerrado el __GIA0__.', zh: '该日已于 __GIA0__ 关闭。' },
    'Erro ao carregar: __GIA0__': { en: 'Error loading: __GIA0__', es: 'Error al cargar: __GIA0__', zh: '加载出错：__GIA0__' },
    'Total recebido': { en: 'Total received', es: 'Total recibido', zh: '总收货量' },
    '__GIA0__ tarefas RT': { en: '__GIA0__ RT tasks', es: '__GIA0__ tareas RT', zh: '__GIA0__ 个 RT 任务' },
    'Pico de produção': { en: 'Peak output', es: 'Pico de producción', zh: '产量峰值' },
    '1º __GIA0__ (__GIA1__)': { en: '1st __GIA0__ (__GIA1__)', es: '1.º __GIA0__ (__GIA1__)', zh: '第 1 名 __GIA0__（__GIA1__）' },
    'Média por hora': { en: 'Average per hour', es: 'Promedio por hora', zh: '每小时平均' },
    '__GIA0__ h com produção': { en: '__GIA0__ h with output', es: '__GIA0__ h con producción', zh: '__GIA0__ 小时有产量' },
    '__GIA0__ LH · __GIA1__ rotas': { en: '__GIA0__ LH · __GIA1__ routes', es: '__GIA0__ LH · __GIA1__ rutas', zh: '__GIA0__ 个 LH · __GIA1__ 条路线' },
    'Resumo': { en: 'Summary', es: 'Resumen', zh: '摘要' },
    'Data': { en: 'Date', es: 'Fecha', zh: '日期' },
    'Posição': { en: 'Rank', es: 'Posición', zh: '排名' },
    'Nome': { en: 'Name', es: 'Nombre', zh: '姓名' },
    'Biblioteca de Excel não carregada.': { en: 'Excel library not loaded.', es: 'Biblioteca de Excel no cargada.', zh: 'Excel 库未加载。' },
    'Enviar romaneio para todos': { en: 'Send manifest to everyone', es: 'Enviar manifiesto a todos', zh: '向所有人发送清单' },
    'A enviar o romaneio __GIA0__ para todos…': { en: 'Sending manifest __GIA0__ to everyone…', es: 'Enviando el manifiesto __GIA0__ a todos…', zh: '正在向所有人发送清单 __GIA0__…' },
    'A enviar o romaneio __GIA0__… __GIA1__/__GIA2__': { en: 'Sending manifest __GIA0__… __GIA1__/__GIA2__', es: 'Enviando el manifiesto __GIA0__… __GIA1__/__GIA2__', zh: '正在发送清单 __GIA0__… __GIA1__/__GIA2__' },
    'Romaneio __GIA0__ enviado: __GIA1__ BRs disponíveis para todos.': { en: 'Manifest __GIA0__ sent: __GIA1__ BRs available to everyone.', es: 'Manifiesto __GIA0__ enviado: __GIA1__ BR disponibles para todos.', zh: '清单 __GIA0__ 已发送：__GIA1__ 个 BR 对所有人可用。' },
    'Romaneio de hoje': { en: 'Today’s manifest', es: 'Manifiesto de hoy', zh: '今日清单' },
    '__GIA0__ BRs · enviado por __GIA1__ às __GIA2__': { en: '__GIA0__ BRs · sent by __GIA1__ at __GIA2__', es: '__GIA0__ BR · enviado por __GIA1__ a las __GIA2__', zh: '__GIA0__ 个 BR · 由 __GIA1__ 于 __GIA2__ 发送' },
    'já está neste PC': { en: 'already on this PC', es: 'ya está en este PC', zh: '已在此电脑上' },
    'ainda não chegou neste PC': { en: 'not on this PC yet', es: 'aún no llegó a este PC', zh: '尚未到达此电脑' },
    'este PC tem outro arquivo, que não foi enviado': { en: 'this PC has a different file that was not sent', es: 'este PC tiene otro archivo que no fue enviado', zh: '此电脑有另一个未发送的文件' },
    'só neste PC, os outros não veem': { en: 'only on this PC, others cannot see it', es: 'solo en este PC, los demás no lo ven', zh: '仅在此电脑上，其他人看不到' },
    'Toque em “Enviar romaneio para todos”.': { en: 'Tap “Send manifest to everyone”.', es: 'Toque “Enviar manifiesto a todos”.', zh: '请点击“向所有人发送清单”。' },
    'enviando…': { en: 'sending…', es: 'enviando…', zh: '正在发送…' },
    'Seu perfil não envia romaneio. Peça a alguém do hub de Campo Grande.': { en: 'Your profile cannot send manifests. Ask someone from the Campo Grande hub.', es: 'Su perfil no envía manifiestos. Pida a alguien del hub de Campo Grande.', zh: '您的账户无法发送清单，请联系 Campo Grande 站点的人员。' },
    'Este arquivo ficou só neste PC. O seu login é de outro hub, e daqui só se envia o romaneio de Campo Grande.': { en: 'This file stayed on this PC only. Your login belongs to another hub, and only the Campo Grande manifest is sent from here.', es: 'Este archivo quedó solo en este PC. Su usuario es de otro hub, y desde aquí solo se envía el manifiesto de Campo Grande.', zh: '此文件仅保留在此电脑上。您的账户属于其他站点，这里只发送 Campo Grande 的清单。' },
    'Este romaneio foi carregado por um login de outro hub e não é enviado.': { en: 'This manifest was loaded by a login from another hub and is not sent.', es: 'Este manifiesto fue cargado por un usuario de otro hub y no se envía.', zh: '此清单由其他站点的账户加载，不会发送。' },
    'Nada mudou: continua valendo o romaneio __GIA0__ que já estava.': { en: 'Nothing changed: the existing manifest __GIA0__ is still in use.', es: 'Nada cambió: sigue valiendo el manifiesto __GIA0__ que ya estaba.', zh: '没有更改：继续使用已有的清单 __GIA0__。' },
    'o banco recusou por falta de permissão. Avise o administrador.': { en: 'the database refused it: no permission. Tell the administrator.', es: 'la base lo rechazó por falta de permiso. Avise al administrador.', zh: '数据库因权限不足而拒绝，请通知管理员。' },
    'O banco não deixou este login receber o romaneio. Avise o administrador.': { en: 'The database did not let this login receive the manifest. Tell the administrator.', es: 'La base no permitió que este usuario reciba el manifiesto. Avise al administrador.', zh: '数据库不允许此账户接收清单，请通知管理员。' },
    'Sem ligação com o banco: o romaneio __GIA0__ ainda não foi enviado. Deixe o G.ia aberto.': { en: 'No connection to the database: manifest __GIA0__ has not been sent yet. Keep G.ia open.', es: 'Sin conexión con la base: el manifiesto __GIA0__ aún no fue enviado. Deje G.ia abierto.', zh: '无法连接数据库：清单 __GIA0__ 尚未发送，请保持 G.ia 打开。' },
    'Dados de exemplo não são enviados.': { en: 'Sample data is not sent.', es: 'Los datos de ejemplo no se envían.', zh: '示例数据不会发送。' },
    'Nada para enviar: não há romaneio de hoje pendente neste PC.': { en: 'Nothing to send: this PC has no pending manifest for today.', es: 'Nada para enviar: no hay manifiesto de hoy pendiente en este PC.', zh: '没有可发送的内容：此电脑没有今日待发送的清单。' },
    'Romaneio já carregado': { en: 'Manifest already loaded', es: 'Manifiesto ya cargado', zh: '清单已加载' },
    'O arquivo do dia __GIA0__, __GIA1__, já foi carregado às __GIA2__ por __GIA3__.': { en: 'The file for __GIA0__, __GIA1__, was already loaded at __GIA2__ by __GIA3__.', es: 'El archivo del día __GIA0__, __GIA1__, ya fue cargado a las __GIA2__ por __GIA3__.', zh: '__GIA0__ __GIA1__ 的文件已于 __GIA2__ 由 __GIA3__ 加载。' },
    'Quer carregar de novo?': { en: 'Do you want to load it again?', es: '¿Quiere cargarlo de nuevo?', zh: '是否重新加载？' },
    'Ele tem __GIA0__ BRs. Se carregar de novo, o arquivo novo entra no lugar dele para todos. Se não, nada muda.': { en: 'It has __GIA0__ BRs. If you load again, the new file replaces it for everyone. If not, nothing changes.', es: 'Tiene __GIA0__ BR. Si carga de nuevo, el archivo nuevo lo reemplaza para todos. Si no, nada cambia.', zh: '该文件有 __GIA0__ 个 BR。重新加载将为所有人替换它；否则不做任何更改。' },
    'Ele tem __GIA0__ BRs e está só neste PC. Se carregar de novo, o arquivo novo entra no lugar dele. Se não, nada muda.': { en: 'It has __GIA0__ BRs and is only on this PC. If you load again, the new file replaces it. If not, nothing changes.', es: 'Tiene __GIA0__ BR y está solo en este PC. Si carga de nuevo, el archivo nuevo lo reemplaza. Si no, nada cambia.', zh: '该文件有 __GIA0__ 个 BR，仅在此电脑上。重新加载将替换它；否则不做任何更改。' },
    'Ele tem __GIA0__ BRs e este PC tem outro arquivo, com __GIA1__ BRs. Quer trocar pelo deste PC, para todos?': { en: 'It has __GIA0__ BRs and this PC has a different file with __GIA1__ BRs. Replace it with the one on this PC, for everyone?', es: 'Tiene __GIA0__ BR y este PC tiene otro archivo, con __GIA1__ BR. ¿Cambiarlo por el de este PC, para todos?', zh: '该文件有 __GIA0__ 个 BR，此电脑上的另一个文件有 __GIA1__ 个 BR。是否用此电脑上的文件替换，并对所有人生效？' },
    'Não, deixar como está': { en: 'No, leave it as it is', es: 'No, dejar como está', zh: '否，保持不变' },
    'Sim, carregar de novo': { en: 'Yes, load again', es: 'Sí, cargar de nuevo', zh: '是，重新加载' },
    'Sim, trocar para todos': { en: 'Yes, replace for everyone', es: 'Sí, cambiar para todos', zh: '是，为所有人替换' },
    'Conferindo se já existe romaneio desta onda…': { en: 'Checking whether this wave already has a manifest…', es: 'Comprobando si ya existe manifiesto de esta ola…', zh: '正在检查此波次是否已有清单…' },
    '__GIA0__ está carregando o __GIA1__ agora. Esperando terminar…': { en: '__GIA0__ is loading __GIA1__ right now. Waiting for it to finish…', es: '__GIA0__ está cargando el __GIA1__ ahora. Esperando que termine…', zh: '__GIA0__ 正在加载 __GIA1__，等待完成…' },
    '__GIA0__ ainda está carregando o __GIA1__. Nada mudou; tente de novo em alguns instantes.': { en: '__GIA0__ is still loading __GIA1__. Nothing changed; try again in a moment.', es: '__GIA0__ todavía está cargando el __GIA1__. Nada cambió; intente de nuevo en unos instantes.', zh: '__GIA0__ 仍在加载 __GIA1__。没有更改，请稍后重试。' },
    'Falha ao enviar o romaneio __GIA0__: __GIA1__': { en: 'Failed to send manifest __GIA0__: __GIA1__', es: 'Error al enviar el manifiesto __GIA0__: __GIA1__', zh: '发送清单 __GIA0__ 失败：__GIA1__' },
    'A receber o romaneio __GIA0__… __GIA1__/__GIA2__': { en: 'Receiving manifest __GIA0__… __GIA1__/__GIA2__', es: 'Recibiendo el manifiesto __GIA0__… __GIA1__/__GIA2__', zh: '正在接收清单 __GIA0__… __GIA1__/__GIA2__' },
    'Romaneio __GIA0__ recebido da nuvem: __GIA1__ BRs, __GIA2__ rotas.': { en: 'Manifest __GIA0__ received from the cloud: __GIA1__ BRs, __GIA2__ routes.', es: 'Manifiesto __GIA0__ recibido de la nube: __GIA1__ BR, __GIA2__ rutas.', zh: '已从云端收到清单 __GIA0__：__GIA1__ 个 BR，__GIA2__ 条路线。' },
    'Falha ao receber o romaneio __GIA0__: __GIA1__': { en: 'Failed to receive manifest __GIA0__: __GIA1__', es: 'Error al recibir el manifiesto __GIA0__: __GIA1__', zh: '接收清单 __GIA0__ 失败：__GIA1__' }
  };

  function mergeCatalog() {
    const base = global.GIA_I18N_CATALOG || {};
    const merged = { ...base };
    Object.entries(CAT).forEach(([source, value]) => { merged[source] = { pt: source, ...value }; });
    global.GIA_I18N_CATALOG = merged;           // nova referência → o runtime reconstrói o índice
  }
  mergeCatalog();
  const fill = (s, a) => {
    const order = [];
    s.replace(/__GIA(\d+)__/g, (m, i) => { if (!order.includes(i)) order.push(i); return m; });
    return s.replace(/__GIA(\d+)__/g, (m, i) => { const v = a[order.indexOf(i)]; return v !== undefined ? v : m; });
  };
  const T = (source, ...args) => { try { if (global.GIA_I18N && typeof global.GIA_I18N.translate === 'function') return global.GIA_I18N.translate(source, ...args); } catch (_) {} return fill(source, args); };
  const locale = () => (global.GIA_I18N?.getLocale?.() || 'pt-BR');
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = (v) => Math.round(Number(v || 0)).toLocaleString(locale());
  const hh = (h) => `${String(h).padStart(2, '0')}h`;
  const compact = (v) => String(v ?? '').toUpperCase().replace(/\s+/g, '');
  const ref = (path) => firebase.database().ref(`giaLive/${path}`);
  const hasSession = () => { try { return Boolean(global.firebase && firebase.apps?.length && firebase.auth().currentUser); } catch (_) { return false; } };
  const isAdmin = () => Boolean(currentUser && currentUser.role === 'ADMIN' && !isMesaMode);
  /* Parcel, Analista e Auxiliar de Inventário são gravados com role ANALISTA (a função fica à parte no cadastro), então já entram aqui.
   * Romaneio: quem envia e quem recebe. Aqui é só a tela; quem protege de verdade são as regras do Firebase.
   * Fora do ADMIN, vale só para login da nuvem (OPS próprio) e dos hubs de Campo Grande: EXTERNO, curso, conta técnica e mesa ficam de fora. */
  const ROM_PERFIS = ['ADMIN', 'ANALISTA', 'LIDER', 'GESTOR'];
  /* Quem SOBE o romaneio (regra do Giovani, 01/01/2027): analista de inventário, gestor e administrador, porque quem sobe responde pelo arquivo.
   * Líder, Parcel, auxiliar de inventário e analista de FM continuam recebendo e vendo, mas não sobem. Cadastro antigo de analista, sem função, continua subindo.
   * A regra do Firebase em giaLive/romaneio faz a mesma conta. */
  const NAO_SOBE = ['ANALISTA_FM', 'PARCEL', 'AUX_INV'];
  const sobe = (u, r) => r === 'ADMIN' || r === 'GESTOR' || (r === 'ANALISTA' && !NAO_SOBE.includes(String((u.acesso || {}).funcao || '').toUpperCase()));
  const hubCG = (nome) => ['lmhubmscampogrande', 'fmhubmscampogrande02'].includes(String(nome || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, ''));
  const romPode = (envia) => {
    if (isMesaMode || !currentUser) return false;
    const r = String(currentUser.role || '').toUpperCase();
    if (!ROM_PERFIS.includes(r)) return false;
    if (envia && !sobe(currentUser, r)) return false;
    return r === 'ADMIN' || Boolean(currentUser.cloud && (hubCG(currentUser.hubName) || (!envia && r === 'GESTOR' && currentUser.hubScope === 'ALL')));
  };
  /* login de outro hub (perfil EXTERNO ou cadastro fora de Campo Grande): nada do que ele carrega pode gravar nos dados de Campo Grande */
  const outroHub = () => { const r = String(currentUser?.role || '').toUpperCase(); return r === 'EXTERNO' || Boolean(currentUser?.cloud && r !== 'ADMIN' && !hubCG(currentUser.hubName)); };
  const porQueNaoEnvia = () => (outroHub() ? T('Este arquivo ficou só neste PC. O seu login é de outro hub, e daqui só se envia o romaneio de Campo Grande.') + (currentUser?.hubName ? ` (${currentUser.hubName})` : '') : T('Seu perfil não envia romaneio. Quem sobe é o analista de inventário, o gestor ou o administrador.'));
  const podeEnviar = () => romPode(true);
  const podeReceber = () => romPode(false);
  const activeView = () => [...document.querySelectorAll('.view-section.active')].pop()?.id || '';          // a de dentro: uma tela pode estar encaixada em um módulo
  const cgNow = () => {
    const f = (opt) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', ...opt, hourCycle: 'h23' }).format(new Date()).slice(0, 2));
    return { hour: f({ hour: '2-digit' }), minute: f({ minute: '2-digit' }) };
  };

  /* ================= ESTILO ================= */
  const style = document.createElement('style');
  style.id = 'gia-central-style';
  style.textContent = `
    .gia-dark-tiles{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.75);}
    .gia-live-grid{display:grid;gap:14px;margin-bottom:22px;grid-template-columns:minmax(0,1fr);}
    .gia-live-grid.multi{grid-template-columns:repeat(2,minmax(0,1fr));}
    @media(max-width:1180px){.gia-live-grid.multi{grid-template-columns:minmax(0,1fr);}}
    .gia-live-block{border-color:var(--primary);background:linear-gradient(160deg,rgba(56,189,248,.07),var(--bg-card));}
    .gia-live-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;}
    .gia-live-title h2{font-size:22px;font-weight:800;color:var(--primary);}
    .gia-kpis{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:14px;}
    .gia-kpis .day-kpi{padding:12px 14px;}
    .gia-kpis .day-kpi>strong{font-size:23px;margin:6px 0 4px;}
    .gia-rings{display:flex;gap:26px;flex-wrap:wrap;align-items:center;margin-bottom:6px;}
    .gia-ring-item{display:flex;align-items:center;gap:12px;}
    .gia-ring-item .day-ring{width:96px;height:96px;}
    .gia-ring-item .day-ring>div{width:76px;height:76px;}
    .gia-ring-item .day-ring strong{font-size:18px;}
    .gia-ring-cap{font-size:11.5px;color:var(--text-muted);max-width:150px;line-height:1.5;}
    .gia-ring-cap b{display:block;color:var(--text-main);font-size:12.5px;margin-bottom:2px;}
    .gia-note{color:var(--text-muted);font-size:11.5px;line-height:1.6;}
    .gia-warn{color:var(--yellow-vol);}
    .day-wave.state-live{border-color:var(--primary);}
    .gia-pb{margin:12px 0 8px;}.gia-pb-l{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:12px;color:var(--text-muted);}
    .gia-pb-l b{font-size:22px;line-height:1.1;font-weight:800;color:var(--primary);font-variant-numeric:tabular-nums;}.gia-pb-l b.sem{color:var(--text-muted);}
    .gia-pb-n{margin:-2px 0 8px;font-size:11.5px;color:var(--yellow-vol);}
    .gia-pb-t{height:12px;margin-top:6px;border-radius:12px;background:rgba(148,163,184,.22);overflow:hidden;}.gia-pb-t.sem{background:rgba(148,163,184,.12);}
    .gia-pb-t i{display:block;height:100%;border-radius:inherit;background:var(--primary);}
    .gia-wave-rec-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px;}
    .gia-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;}
    .gia-total-order-first{order:-1;}
    .gia-pl-box{margin-bottom:20px;}
    .gia-pl{display:grid;grid-template-columns:52px repeat(4,minmax(0,1fr));gap:6px 12px;align-items:start;padding:10px 0;border-top:1px solid var(--border);}
    .gia-pl-id{font-weight:800;font-size:17px;color:var(--primary);}
    .gia-pl-cx{display:flex;flex-direction:column;gap:2px;font-size:12px;color:var(--text-muted);min-width:0;}
    .gia-pl-cx strong{font-size:20px;color:var(--text-main);font-variant-numeric:tabular-nums;}
    .gia-pl-vazio{grid-column:2/-1;font-size:12.5px;color:var(--text-muted);}
    .gia-pl-av{grid-column:2/-1;font-size:12.5px;line-height:1.5;color:var(--text-main);}
    @media(max-width:700px){.gia-pl{grid-template-columns:repeat(2,minmax(0,1fr));}.gia-pl-id,.gia-pl-vazio,.gia-pl-av{grid-column:1/-1;}}
    #gia-ov-root{display:flex;flex-direction:column;}
  `;
  document.head.appendChild(style);

  /* ================= MAPAS ================= */
  (function fixMaps() {
    if (!global.L || !global.L.tileLayer || global.L.__giaTilesFixed) return;
    const original = global.L.tileLayer;
    const wrapper = function giaTileLayer(url, options) {
      if (/cartocdn\.com/.test(String(url))) {
        return original.call(this, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { ...(options || {}), attribution: '&copy; OpenStreetMap contributors', className: 'gia-dark-tiles', maxZoom: 19 });
      }
      return original.apply(this, arguments);
    };
    Object.assign(wrapper, original);
    global.L.tileLayer = wrapper;
    global.L.__giaTilesFixed = true;
  })();

  /* ================= ROMANEIO NA NUVEM ================= */
  function setNote(text, error) {
    let el = document.getElementById('gia-central-note');
    if (!el) {
      const host = document.getElementById('gia-import-progress')?.parentElement;
      if (!host) return;
      el = document.createElement('div');
      el.id = 'gia-central-note';
      el.style.cssText = 'margin-top:12px;font-size:12.5px;';
      el.setAttribute('data-gia-no-translate', '');
      host.appendChild(el);
    }
    el.textContent = text;
    el.style.color = error ? 'var(--red-realoc)' : 'var(--text-muted)';
  }
  /* PRIVACIDADE: CEP, endereço, latitude e longitude do cliente não saem do PC que importou. As quatro posições seguem vazias para as versões antigas lerem o mesmo formato. */
  function encodeChunk(pacotes, version) {
    const dict = [], idx = new Map();
    const D = (v) => { v = String(v ?? ''); let i = idx.get(v); if (i === undefined) { i = dict.length; dict.push(v); idx.set(v, i); } return i; };
    const p = pacotes.map((x) => [x.spxTn, D(x.at), D(x.cageOriginal), D(x.rotaAtual), D(x.rotaNome), D(x.lhTrip), D(x.ciclo), D(x.cidade), D(x.parcelCategory),
      x.plannedVolumoso ? 1 : 0, D(x.tipo), D(x.locationGroup), D(x.locationLabel), null, null, D(''), '', D(x.city), D(x.neighborhood), x.seq, x.stop]);
    return JSON.stringify({ v: version, d: dict, p });
  }
  function decodeChunk(json, shift, version) {
    const { v, d, p } = JSON.parse(json);
    if (v && version && v !== version) throw new Error('versão');   // parte de outro envio: nunca juntar dois arquivos
    return p.map((r) => ({ spxTn: r[0], at: d[r[1]], cageOriginal: d[r[2]], rotaAtual: d[r[3]], rotaNome: d[r[4]], lhTrip: d[r[5]], ciclo: d[r[6]], cidade: d[r[7]],
      parcelCategory: d[r[8]], plannedVolumoso: r[9] === 1, tipo: d[r[10]] || 'NORMAL', locationGroup: d[r[11]], locationLabel: d[r[12]], lat: null, lng: null,   // romaneio antigo ainda pode trazer a localização: não entra neste PC
      zipcode: d[r[15]], address: r[16], city: d[r[17]], neighborhood: d[r[18]], seq: r[19], stop: r[20], turno: shift }));
  }
  const resumoStats = (st) => { const j = JSON.stringify({ ...(st || {}), naoRot: undefined });          // a lista de não roteirizados vai em meta.naoRot
    return j.length <= 3000 ? j : JSON.stringify({ fileName: st.fileName || '', importedAt: st.importedAt || '' }); };
  /* O romaneio vai para a nuvem numa única gravação: ou entra inteiro ou o anterior continua valendo. Nunca apagar antes de enviar:
   * o "sem romaneio" do meio do caminho fazia outro PC admin devolver a cópia velha por cima da nova. */
  const romExemplo = (turn) => turn?.pacotes?.[0]?.lhTrip === 'LH exemplo';
  const quemSou = () => ({ id: String(currentUser?.id || ''), name: String(currentUser?.name || '') });
  const motivoErro = (error) => (/permission.?denied/i.test(`${error?.code || ''} ${error?.message || ''}`) ? T('o banco recusou por falta de permissão. Avise o administrador.') : (error?.message || String(error)));
  /* trava = a que a importação já pegou; sem ela, o envio pega a sua. Devolve true só se o banco gravou. */
  async function publishRomaneio(shift, trava) {
    const turn = db.turnos?.[shift];
    if (!podeEnviar() || !turn?.pacotes?.length) return false;
    if (romExemplo(turn)) { setNote(T('Dados de exemplo não são enviados.')); return false; }
    if (turn.deOutroHub) { setNote(T('Este romaneio foi carregado por um login de outro hub e não é enviado.'), true); return false; }
    // sem ligação não grava nem deixa na fila do Firebase: a fila entraria depois por cima do arquivo de outra pessoa, sem perguntar
    if (!hasSession() || !conectado) { setNote(T('Sem ligação com o banco: o romaneio __GIA0__ ainda não foi enviado. Deixe o G.ia aberto.', shift), true); return false; }
    const day = turn.operationDay || giaDayKey();
    const version = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    let antes = null, meta = null, enviado = false;
    const quem = (turn.syncPending && turn.syncBy) || quemSou();          // reenvio depois de queda: vale quem carregou o arquivo
    const demora = setTimeout(() => { if (publishing[shift] === version) setNote(T('Sem ligação com o banco: o romaneio __GIA0__ ainda não foi enviado. Deixe o G.ia aberto.', shift), true); }, 30000);
    envioFalhou[shift] = '';
    publishing[shift] = version;                  // enquanto envia, este PC não baixa a versão anterior por cima da que está enviando
    try {
      if (!trava) trava = await travar(shift, day);
      if (trava.semRede || trava.ocupado) { setNote(trava.ocupado ? T('__GIA0__ ainda está carregando o __GIA1__. Nada mudou; tente de novo em alguns instantes.', trava.ocupado, shift) : T('Sem ligação com o banco: o romaneio __GIA0__ ainda não foi enviado. Deixe o G.ia aberto.', shift), true); return false; }
      antes = central.metas[shift];
      if (day === giaDayKey() && antes && !podeTrocar(turn, antes)) return false;          // entrou arquivo que esta pessoa não viu: quem decide é o finally, perguntando
      setNote(T('A enviar o romaneio __GIA0__ para todos…', shift));
      autoPublished[shift + day] = true;
      turn.syncVersion = ''; turn.syncPending = turn.syncPending || new Date().toISOString();          // se a página fechar no meio, o envio é refeito ao abrir
      saveDB(false);
      const size = 1500, total = Math.ceil(turn.pacotes.length / size), chunks = {};
      for (let i = 0; i < total; i += 1) {
        chunks[i] = encodeChunk(turn.pacotes.slice(i * size, (i + 1) * size), version);
        await new Promise((ok) => setTimeout(ok, 0));          // PC fraco: não trava a tela
      }
      meta = { version, day, shift, uploadedAt: new Date().toISOString(), uploadedBy: quem.id, uploadedByName: quem.name,
        packages: turn.pacotes.length, routes: turn.rotas.length, chunks: total, routesJson: JSON.stringify(turn.rotas), importStats: resumoStats(turn.importStats) };
      if (typeof turn.importStats?.naoRot === 'string') meta.naoRot = turn.importStats.naoRot;
      if (turn.syncGuardado) meta.guardadoEm = turn.syncPending;          // arquivo guardado de véspera: vale pela hora em que foi guardado
      if (day === giaDayKey()) central.metas[shift] = meta;
      await ref(`romaneio/${day}/${shift}`).set({ chunks, meta });
      enviado = true; turn.syncVersion = version; turn.syncPending = ''; turn.syncSobre = ''; turn.syncGuardado = false;
      saveDB(false);
      setNote(T('Romaneio __GIA0__ enviado: __GIA1__ BRs disponíveis para todos.', shift, num(turn.pacotes.length)));
      if (turn.dashPendente) { turn.dashPendente = false; saveDB(false); enviarDash(day, shift); }
    } catch (error) { if (meta && central.metas[shift] === meta) central.metas[shift] = antes; envioFalhou[shift] = turn.syncPending || 'sim'; setNote(T('Falha ao enviar o romaneio __GIA0__: __GIA1__', shift, motivoErro(error)), true); }
    finally {
      clearTimeout(demora);
      if (trava?.solta) trava.solta();
      if (publishing[shift] === version) {
        publishing[shift] = '';
        const last = central.metas[shift];        // outro PC enviou logo depois: vale o último da nuvem
        if (last && last.version !== version) onMetaValue(shift, last);
      }
    }
    return enviado;
  }
  async function applyRomaneio(shift, meta) {
    if (!podeReceber() || applying[shift] || publishing[shift]) return;
    const old = db.turnos?.[shift] || {};
    if (old.syncVersion === meta.version) return;
    applying[shift] = true;
    let trocou = false;
    try {
      const day = meta.day, pacotes = [];
      for (let i = 0; i < Number(meta.chunks || 0); i += 1) {
        setNote(T('A receber o romaneio __GIA0__… __GIA1__/__GIA2__', shift, i + 1, meta.chunks));
        const snap = await ref(`romaneio/${day}/${shift}/chunks/${i}`).once('value');
        if (!snap.exists()) throw new Error(`#${i + 1}`);
        decodeChunk(snap.val(), shift, meta.version).forEach((p) => pacotes.push(p));
      }
      if (pacotes.length !== Number(meta.packages)) throw new Error('BR');
      if (publishing[shift] || (db.turnos?.[shift]?.pacotes || null) !== (old.pacotes || null)) { trocou = true; return; }   // importaram outro arquivo neste PC durante o download
      const now = db.turnos?.[shift] || {};
      const rotas = JSON.parse(meta.routesJson || '[]').map((r) => ({ ...r, turno: shift }));
      let importStats = {}; try { importStats = JSON.parse(meta.importStats || '{}'); } catch (_) {}
      if (typeof meta.naoRot === 'string') importStats.naoRot = meta.naoRot;
      db.turnos[shift] = { ...now, operationDay: day, rotas, pacotes, received: Number(now.received || 0), finalized: Boolean(now.finalized), finalizedAt: now.finalizedAt || '', importStats, syncVersion: meta.version, syncPending: '', syncSobre: '', syncGuardado: false, dashPendente: false, deOutroHub: false };
      rebuildConsolidatedRomaneio();
      try { giaStorageFingerprint = ''; } catch (_) {}          // mesmo total de BRs que o anterior também precisa ser guardado
      saveDB(false);
      global.giaFastInvalidate?.();
      renderAll();
      setNote(T('Romaneio __GIA0__ recebido da nuvem: __GIA1__ BRs, __GIA2__ rotas.', shift, num(pacotes.length), num(rotas.length)));
    } catch (error) { setNote(T('Falha ao receber o romaneio __GIA0__: __GIA1__', shift, motivoErro(error)), true); }
    finally {
      applying[shift] = false;
      const last = central.metas[shift];          // chegou versão mais nova durante o download: baixa a nova
      if (last && (trocou || last.version !== meta.version)) onMetaValue(shift, last);
    }
  }
  function onMetaValue(shift, meta) {
    if (publishing[shift]) return;
    const turn = db.turnos?.[shift];
    const today = giaDayKey();
    const hoje = turn?.pacotes?.length && (turn.operationDay || today) === today;
    if (meta) {
      // importado neste PC depois do que está na nuvem e ainda não enviado (caiu a internet ou fechou a página): envia em vez de perder
      const pendente = hoje && turn.syncPending && String(turn.syncPending) > valeDesde(meta);
      if (!pendente) { applyRomaneio(shift, meta); return; }
      if (!podeTrocar(turn, meta)) { perguntarPendente(shift); return; }          // alguém carregou esta onda enquanto este PC estava sem internet
    }
    if (envioFalhou[shift] && envioFalhou[shift] === turn?.syncPending) return;          // o banco já recusou este arquivo: não fica tentando sem parar
    // fora do ADMIN só vai sozinho o que a pessoa carregou agora e não terminou de enviar; cópia parada no PC espera o botão
    if (!isAdmin() && !(turn?.syncPending && turn.operationDay === today)) return;
    // só envia sozinho o que nunca veio da nuvem nem foi enviado; cópia recebida de outro PC nunca volta para lá
    if (hoje && !turn.syncVersion && (turn.syncPending || !autoPublished[shift + today])) publishRomaneio(shift);
  }
  /* ---- "já foi carregado, quer carregar de novo?" ----
   * Vale para todas as ondas e para qualquer pessoa, inclusive quem enviou o arquivo que está lá. "Não" = nada muda.
   * Duas pessoas ao mesmo tempo: quem começa primeiro segura a onda em romaneio/<dia>/<onda>/trava até terminar o envio; a outra espera e só então
   * recebe a pergunta, já com o nome e a hora de quem acabou de carregar. A trava some junto com a gravação do romaneio. */
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const nadaMudou = (texto) => Object.assign(new Error(texto), { nadaMudou: true });
  const valeDesde = (meta) => String(meta.guardadoEm || meta.uploadedAt || '');
  const podeTrocar = (turn, meta) => (turn.syncGuardado ? String(turn.syncPending || '') > valeDesde(meta) : turn.syncSobre === meta.version);
  const diaBR = (day) => String(day || '').split('-').reverse().slice(0, 2).join('/');
  const nomeOps = (q) => quemEnviou({ uploadedBy: q?.id, uploadedByName: q?.name });
  /* hora do envio; se foi em outro dia (arquivo guardado de véspera), mostra também a data */
  const quandoCG = (iso, day) => { const d = new Date(iso || ''); if (Number.isNaN(d.getTime())) return '—'; const dia = d.toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' }); return horaCG(iso) + (dia !== day ? ` (${diaBR(dia)})` : ''); };
  const jaFoi = (shift, day, em, quem) => T('O arquivo do dia __GIA0__, __GIA1__, já foi carregado às __GIA2__ por __GIA3__.', diaBR(day), shift, quandoCG(em, day), quem);

  /* janela própria em vez do confirm(): o confirm congela a página inteira, e esta pergunta pode aparecer sozinha quando a internet volta */
  let fila = Promise.resolve();
  function perguntar(monta) {
    const vez = fila.then(() => new Promise((responde) => {
      const c = monta();
      if (!c) { responde(true); return; }          // enquanto esperava a vez, deixou de ter o que perguntar
      const antes = document.activeElement, m = document.createElement('div');
      m.id = 'gia-rom-pergunta'; m.setAttribute('data-gia-no-translate', '');
      m.style.cssText = 'position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,7,18,.78);';
      m.innerHTML = `<div role="alertdialog" aria-modal="true" aria-labelledby="gia-rp-t" aria-describedby="gia-rp-x" style="width:460px;max-width:100%;max-height:90vh;overflow:auto;background:#111827;color:#fff;border:1px solid #f97316;border-radius:14px;padding:22px;">
        <div id="gia-rp-t" style="font-size:19px;font-weight:800;color:#fb923c;margin-bottom:12px;">${esc(T('Romaneio já carregado'))}</div>
        <div id="gia-rp-x"><p style="font-size:17px;line-height:1.5;margin:0 0 10px;">${esc(c.fato)}</p>${c.pergunta ? `<p style="font-size:17px;font-weight:700;margin:0 0 10px;">${esc(c.pergunta)}</p>` : ''}<p style="font-size:14px;line-height:1.5;margin:0 0 18px;color:#cbd5e1;">${esc(c.detalhe)}</p></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;"><button type="button" class="btn btn-primary" data-r="0" style="flex:1 1 180px;min-height:46px;justify-content:center;">${esc(T('Não, deixar como está'))}</button><button type="button" class="btn btn-secondary" data-r="1" style="flex:1 1 180px;min-height:46px;justify-content:center;border-color:#f97316;">${esc(c.sim)}</button></div></div>`;
      const teclas = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecha(false); }
        else if (e.key === 'Tab') { e.preventDefault(); const b = [...m.querySelectorAll('button')]; b[document.activeElement === b[0] ? 1 : 0].focus(); }
      };
      const fecha = (r) => { document.removeEventListener('keydown', teclas, true); m.remove(); try { antes?.focus?.(); } catch (_) {} responde(r); };
      m.querySelectorAll('button').forEach((b) => { b.onclick = () => fecha(b.dataset.r === '1'); });
      document.addEventListener('keydown', teclas, true);
      document.body.appendChild(m); m.querySelector('button').focus();          // Enter sem ler = "não"
    }));
    fila = vez.catch(() => {});
    return vez;
  }

  /* repete enquanto entrar arquivo mais novo com a pergunta aberta: a pessoa sempre responde sobre o que está valendo */
  async function perguntarNuvem(shift, monta) {
    for (;;) {
      const meta = central.metas[shift];
      if (!meta || ciente[shift] === meta.version) { ciente[shift] = meta?.version || ''; return true; }
      if (!(await perguntar(() => monta(meta)))) return false;
      ciente[shift] = meta.version;
    }
  }
  const perguntarCarga = (shift) => perguntarNuvem(shift, (meta) => ({ fato: jaFoi(shift, meta.day || giaDayKey(), meta.guardadoEm || meta.uploadedAt, quemEnviou(meta)), pergunta: T('Quer carregar de novo?'),
    detalhe: T('Ele tem __GIA0__ BRs. Se carregar de novo, o arquivo novo entra no lugar dele para todos. Se não, nada muda.', num(meta.packages)), sim: T('Sim, carregar de novo') }));
  /* este PC já tem um arquivo carregado que não foi para todos: a pergunta é qual dos dois vale */
  async function perguntarTroca(shift, turn) {
    delete ciente[shift];
    const sim = await perguntarNuvem(shift, (meta) => ({ fato: jaFoi(shift, meta.day || giaDayKey(), meta.guardadoEm || meta.uploadedAt, quemEnviou(meta)),
      detalhe: T('Ele tem __GIA0__ BRs e este PC tem outro arquivo, com __GIA1__ BRs. Quer trocar pelo deste PC, para todos?', num(meta.packages), num(turn.pacotes.length)), sim: T('Sim, trocar para todos') }));
    delete ciente[shift];
    return sim;
  }

  /* chamado no clique de "Carregar Arquivo", antes de ler a planilha */
  async function confereJaCarregado(shift) {
    delete ciente[shift];
    if (podeReceber() && conectado && central.metas[shift] === undefined && !recebeRecusado) {          // a página acabou de abrir: espera a leitura
      setNote(T('Conferindo se já existe romaneio desta onda…'));
      for (let i = 0; i < 40 && conectado && central.metas[shift] === undefined && !recebeRecusado; i += 1) await espera(200);
      setNote('');
    }
    const turn = db.turnos?.[shift];
    let ok;
    if (podeReceber() && central.metas[shift]) ok = await perguntarCarga(shift);
    else if (turn?.pacotes?.length && turn.operationDay === giaDayKey() && !romExemplo(turn)) {          // não está na nuvem, mas este PC já tem
      ok = await perguntar(() => ({ fato: jaFoi(shift, turn.operationDay, turn.importStats?.importedAt, nomeOps(turn.syncBy)), pergunta: T('Quer carregar de novo?'),
        detalhe: T('Ele tem __GIA0__ BRs e está só neste PC. Se carregar de novo, o arquivo novo entra no lugar dele. Se não, nada muda.', num(turn.pacotes.length)), sim: T('Sim, carregar de novo') }));
    } else ok = true;
    if (!ok) setNote(T('Nada mudou: continua valendo o romaneio __GIA0__ que já estava.', shift));
    return ok;
  }

  /* transação com prazo: sem resposta do banco, desiste e desfaz se ela entrar depois */
  function transacao(r, fn, desfaz) {
    return new Promise((ok) => {
      let fim = false;
      const t = setTimeout(() => { fim = true; ok({ semRede: true }); }, 12000);
      r.transaction((v) => (fim ? undefined : fn(v)), undefined, false).then(
        (x) => { if (fim) { if (x.committed && desfaz) desfaz(); return; } clearTimeout(t); ok({ entrou: x.committed, valor: x.snapshot?.val?.() }); },
        () => { if (fim) return; clearTimeout(t); ok({ erro: true }); });
    });
  }
  async function travar(shift, day) {
    if (!conectado || !hasSession()) return { semRede: true };
    const r = ref(`romaneio/${day}/${shift}/trava`), v = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), eu = quemSou();
    // a 1ª volta da transação vem com null (este PC ainda não leu): devolver null, e não undefined, obriga o Firebase a conferir no servidor
    const larga = () => { r.transaction((x) => (!x || x.v === v ? null : undefined), undefined, false).catch(() => {}); };
    let vista = '', desde = Date.now(), dono = '';
    const inicio = Date.now();
    for (;;) {
      const x = await transacao(r, (at) => {
        // trava parada há 45 s = PC que fechou ou travou no meio: pode assumir. Conta no relógio deste PC, sem comparar com o do outro
        if (at && at.v !== v && !(`${at.v}|${at.n}` === vista && Date.now() - desde > 45000)) return undefined;
        return { v, n: 0, id: eu.id, name: eu.name };
      }, larga);
      if (x.semRede) return { semRede: true };
      if (x.erro) return { semTrava: true };          // o banco não aceita a trava: segue só com a conferência da versão
      if (x.entrou) break;
      const chave = `${x.valor?.v}|${x.valor?.n}`;
      if (chave !== vista) { vista = chave; desde = Date.now(); }
      dono = nomeOps(x.valor);
      if (Date.now() - inicio > 240000) return { ocupado: dono };
      setNote(T('__GIA0__ está carregando o __GIA1__ agora. Esperando terminar…', dono, shift));
      await espera(2000);
    }
    const cai = r.onDisconnect(); cai.remove().catch(() => {});          // fechou a página no meio: o banco solta a onda
    const vivo = setInterval(() => { r.transaction((x) => (!x ? null : x.v === v ? { ...x, n: Number(x.n || 0) + 1 } : undefined), undefined, false).catch(() => {}); }, 15000);
    let solto = false;
    return { solta: () => { if (solto) return; solto = true; clearInterval(vivo); cai.cancel().catch(() => {}); larga(); } };
  }
  /* segura a onda e confere outra vez, já com o arquivo lido: outra pessoa pode ter carregado nesse meio tempo */
  async function liberarOnda(shift) {
    if (!podeEnviar()) return null;
    for (;;) {
      const trava = await travar(shift, giaDayKey());
      if (trava.ocupado) throw nadaMudou(T('__GIA0__ ainda está carregando o __GIA1__. Nada mudou; tente de novo em alguns instantes.', trava.ocupado, shift));
      const meta = central.metas[shift];
      if (!meta || ciente[shift] === meta.version) { ciente[shift] = meta?.version || ''; return trava; }
      trava.solta?.();          // não segura a onda enquanto a pessoa pensa
      if (!(await perguntarCarga(shift))) throw nadaMudou(T('Nada mudou: continua valendo o romaneio __GIA0__ que já estava.', shift));
    }
  }
  /* a internet voltou e a onda já tem o arquivo de outra pessoa: nada vai para todos sem resposta */
  const perguntando = {};
  async function perguntarPendente(shift) {
    if (perguntando[shift]) return;
    perguntando[shift] = true;
    try {
      const turn = db.turnos[shift], sim = await perguntarTroca(shift, turn);
      if (db.turnos[shift] !== turn || !turn.syncPending) return;
      if (sim) { turn.syncSobre = central.metas[shift]?.version || ''; saveDB(false); }
      else {
        const day = turn.operationDay;
        turn.syncPending = ''; turn.dashPendente = false; saveDB(false);
        try {          // os números da dashboard deste arquivo também saem: valem os de todos
          localStorage.removeItem(`giaRomDash_${day}_${shift}`);
          const d = (await firebase.database().ref(`giaFm/romDash/${day}/${shift}`).once('value')).val();
          const S = global.GIA_ONDAS?.state; if (S?.dash) { if (d) S.dash[`${day}_${shift}`] = d; else delete S.dash[`${day}_${shift}`]; }
        } catch (_) {}
      }
    } finally {
      perguntando[shift] = false;
      if (central.metas[shift]) onMetaValue(shift, central.metas[shift]);
    }
  }
  /* carregado sem internet: os números da dashboard ficaram só neste PC e vão junto com o romaneio. Nunca por cima de um mais novo. */
  async function enviarDash(day, shift) {
    try {
      const d = JSON.parse(localStorage.getItem(`giaRomDash_${day}_${shift}`) || 'null'); if (!d) return;
      const r = firebase.database().ref(`giaFm/romDash/${day}/${shift}`), la = (await r.once('value')).val();
      if (!la || String(la.at || '') < String(d.at || '')) await r.set(d);
    } catch (_) {}
  }
  /* arquivo de outro dia fica guardado no PC de quem carregou (gia-romstash.js); aqui só o aviso de que ele existe, para os outros saberem */
  const refGuardado = (shift, day) => ref(`romaneio/${day}/${shift}/guardado`);
  async function confereGuardado(shift, day, local) {
    let g = null;
    if (podeReceber() && conectado) g = await Promise.race([refGuardado(shift, day).once('value').then((s) => s.val(), () => null), espera(8000).then(() => null)]);
    if (local && String(local.em || '') >= String(g?.em || '')) g = local;
    if (!g) return true;
    const ok = await perguntar(() => ({ fato: jaFoi(shift, day, g.em, nomeOps(g.quem)), pergunta: T('Quer carregar de novo?'),
      detalhe: T('Ele tem __GIA0__ BRs. Se carregar de novo, o arquivo novo entra no lugar dele para todos. Se não, nada muda.', num(g.n)), sim: T('Sim, carregar de novo') }));
    if (!ok) setNote(T('Nada mudou: continua valendo o romaneio __GIA0__ que já estava.', shift));
    return ok;
  }
  function marcarGuardado(shift, day, n) { if (podeEnviar() && conectado) refGuardado(shift, day).set({ quem: quemSou(), em: new Date().toISOString(), n }).catch(() => {}); }

  /* ---- quadro por onda na tela do romaneio: quem enviou, que horas e se este PC tem o mesmo arquivo ---- */
  const metaImportado = (meta) => { try { return JSON.parse(meta.importStats || '{}').importedAt || ''; } catch (_) { return ''; } };
  const mesmoArquivo = (turn, meta) => Boolean(turn?.syncVersion && meta && turn.syncVersion === meta.version && (turn.importStats?.importedAt || '') === metaImportado(meta));
  const temHoje = (turn) => Boolean(turn?.pacotes?.length && turn.operationDay === giaDayKey() && !romExemplo(turn) && !turn.deOutroHub);
  const quemEnviou = (meta) => (meta.uploadedByName && meta.uploadedBy ? `${meta.uploadedByName} [${meta.uploadedBy}]` : meta.uploadedByName || meta.uploadedBy || '—');
  const horaCG = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }); };
  function romQuadro() {
    if (activeView() !== 'view-romaneio') return;
    let el = document.getElementById('gia-rom-quadro');
    if (!podeReceber()) { if (el) el.remove(); return; }
    if (!el) {
      const host = document.getElementById('gia-import-progress')?.parentElement;
      if (!host) return;
      el = document.createElement('div');
      el.id = 'gia-rom-quadro'; el.setAttribute('data-gia-no-translate', '');
      el.style.cssText = 'margin-top:14px;font-size:13px;line-height:1.7;';
      host.appendChild(el);
    }
    const ruim = (t) => `<b style="color:var(--red-realoc)">${esc(t)}</b>`;
    const html = `<b>${esc(T('Romaneio de hoje'))}</b>` + (recebeRecusado ? `<div>${ruim(T('O banco não deixou este login receber o romaneio. Avise o administrador.'))}</div>` : '') + SHIFTS.map((s) => {
      const meta = central.metas[s], turn = db.turnos?.[s], aqui = temHoje(turn), dica = podeEnviar() ? T('Toque em “Enviar romaneio para todos”.') : porQueNaoEnvia();
      let t = '—';
      if (publishing[s]) t = esc(T('enviando…'));
      else if (meta) {
        t = esc(T('__GIA0__ BRs · enviado por __GIA1__ às __GIA2__', num(meta.packages), quemEnviou(meta), horaCG(meta.uploadedAt))) + ' · ';
        if (mesmoArquivo(turn, meta)) t += esc(T('já está neste PC'));
        else if (aqui && !applying[s]) t += `${ruim(T('este PC tem outro arquivo, que não foi enviado'))}. ${esc(dica)}`;
        else t += esc(T('ainda não chegou neste PC'));
      } else if (aqui) t = `${num(turn.pacotes.length)} BRs · ${ruim(T('só neste PC, os outros não veem'))}. ${esc(dica)}`;
      return `<div><b>${s}</b>: ${t}</div>`;
    }).join('');
    if (el.__html !== html) { el.__html = html; el.innerHTML = html; }
  }
  /* botão: só o que os outros ainda não têm; se já houver outro arquivo na nuvem, pergunta antes de trocar */
  async function enviarPendentes() {
    let enviou = false, viu = false;
    for (const s of SHIFTS) {
      const turn = db.turnos?.[s], meta = central.metas[s];
      if (!temHoje(turn) || publishing[s] || applying[s] || mesmoArquivo(turn, meta)) continue;
      viu = true;
      if (meta && !(await perguntarTroca(s, turn))) continue;
      turn.syncSobre = central.metas[s]?.version || ''; turn.syncPending = new Date().toISOString();
      enviou = true; await publishRomaneio(s);
    }
    if (!enviou && !viu) setNote(T('Nada para enviar: não há romaneio de hoje pendente neste PC.'));
    romQuadro();
  }
  function onMeta(shift, snap) {
    central.metas[shift] = snap.val() || null;
    onMetaValue(shift, central.metas[shift]);
  }

  /* O ID da tarefa VT leva a data de Singapura (UTC+8): depois das 12h de Campo Grande já é "amanhã".
   * O código original só aceita a tarefa se a data do ID for a de hoje; aqui ela é trocada pela data local. */
  function normalizeAuditTaskId(task, nowMs) {
    const m = /^VT(\d{8})(.*)$/.exec(String(task || ''));
    if (!m) return task;
    const at = nowMs === undefined ? Date.now() : nowMs;
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at)).replace(/-/g, '');
    const sgt = new Date(at + 8 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
    return m[1] === sgt && m[1] !== local ? `VT${local}${m[2]}` : task;
  }
  function normalizeAuditTask() {
    const live = db.auditLive;
    if (!live) return false;
    let changed = false;
    if (live.taskId) { const t = normalizeAuditTaskId(live.taskId); if (t !== live.taskId) { live.taskId = t; changed = true; } }
    if (live.audit && live.audit.taskId) { const t = normalizeAuditTaskId(live.audit.taskId); if (t !== live.audit.taskId) { live.audit.taskId = t; changed = true; } }
    return changed;
  }

  /* ================= AO VIVO CENTRAL ================= */
  const decodeLive = (r) => ({ atTo: r.a, corridor: r.c, statusKey: r.k, status: r.s, initialTotal: r.i, finalTotal: r.f ?? null, scanned: r.n, missing: r.m,
    misclassified: r.x, startedAt: r.b, finishedAt: r.e, auditOperator: r.o, bucket: 'ALL' });
  const newest = (map, day) => Object.values(map || {}).filter((x) => x && x.day === day).sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)))[0];
  function applyLive() {
    if (Date.now() - localAuditAt < 60000) return;
    const day = giaDayKey();
    const act = newest(central.liveActive, day), all = newest(central.liveAll, day);
    if (!act && !all) return;
    const merged = new Map();
    const actIds = new Set((act?.rows || []).map((r) => r.a));
    const allIsOlder = act && all && String(act.capturedAt) >= String(all.capturedAt);
    (all?.rows || []).forEach((r) => {
      const stillActive = /IN_PROGRESS|EM ANDAMENTO|DOING/i.test(`${r.k} ${r.s}`);
      if (allIsOlder && stillActive && !actIds.has(r.a)) return;
      merged.set(r.a, decodeLive(r));
    });
    (act?.rows || []).forEach((r) => merged.set(r.a, { ...merged.get(r.a), ...decodeLive(r) }));
    const stamp = [act?.capturedAt, all?.capturedAt].filter(Boolean).sort().pop();
    const taskId = act?.taskId || all?.taskId || '';
    db.auditLive = { taskId, details: [...merged.values()], lastSeenAt: stamp, audit: { taskId } };
    normalizeAuditTask();
    if (['view-auditoria-live', 'view-auditoria-operadores', 'view-auditoria-alertas'].includes(activeView())) renderAuditLiveViews();
    if (activeView() === 'view-dashboard') ovRender();
  }

  /* ================= PRODUÇÃO POR HORA + ONDAS ================= */
  /* Recebidos pela lista de pedidos do SPX (giaFm/lmReceb/<dia>/<pc>, extensão 1.9.64): para o login que não tem a Gestão de Recebimento.
   * Total e hora do bipe de chegada no LM; o SPX não informa quem bipou nessa lista, então não há operador. */
  function listaModel(values, day) {
    const v = Object.values(values || {}).filter((x) => x && x.day === day && Number.isFinite(x.total)).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))[0];
    if (!v) return null;
    const team = Array(24).fill(0);
    Object.entries(v.h || {}).forEach(([k, n]) => { team[Number(k)] = Number(n) || 0; });
    const rts = team.map((n, k) => (n ? { id: `LISTA-${k}`, t: n, h: { [k]: n }, x: [] } : null)).filter(Boolean);
    return { day, total: v.total, pre: Math.max(0, v.total - team.reduce((a, b) => a + b, 0)), estimated: 0, rtCount: 0, team, operators: [], startedAt: '', rts, lista: true, depois: !!v.depois, at: v.at, closedAt: v.at };
  }
  const listaTxt = (m) => T('Bipe de chegada no LM, pela lista de pedidos do SPX') + (m && m.depois ? ' · ' + T('lido depois do dia: não conta o que já tinha chegado no XPT') : '') + (m && m.opAte ? ' · ' + T('quem bipou: lido até __GIA0__', new Date(m.opAte).toLocaleTimeString(locale(), { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })) : '');
  /* vale a leitura das tarefas RT (tem o nome de quem bipou); a da lista entra quando não há RT ou ele parou */
  function hourlyModel() {
    const rt = rtModel(), l = listaModel(central.lista, giaDayKey());
    if (!l) return rt;
    const rtAt = [...Object.values(central.hourly), central.hourlyLocal].filter((x) => x && x.day === l.day).reduce((a, x) => Math.max(a, Date.parse(x.capturedAt) || 0), 0);
    /* o RT com acesso regrava a cada 30 s: 3 min sem ele já é parada. Entre 3 e 30 min a lista só entra se não vier menor (nela sai quem já chegou no XPT) */
    const parou = (Date.parse(l.at) || 0) - rtAt;
    if (rt && (parou < 3 * 60000 || (parou < 30 * 60000 && l.total < rt.total))) return rt;
    // as tarefas RT foram lidas hoje por um login com acesso e depois pararam: os nomes ficam na tela, com a hora até quando valem
    return rt && rt.operators.length ? { ...l, operators: rt.operators, opAte: rtAt } : l;
  }
  function rtModel() {
    const day = giaDayKey();
    const sources = Object.values(central.hourly).filter((s) => s && s.day === day);
    if (central.hourlyLocal?.day === day) sources.push(central.hourlyLocal);
    if (!sources.length) return null;
    // Cada reinstalação da extensão cria um "aparelho" novo no Firebase. Só valem os que gravaram há pouco (até 10 min do mais recente);
    // os parados (instalações antigas) são ignorados para não misturar nem duplicar.
    const newestAt = sources.map((x) => Date.parse(x.capturedAt) || 0).reduce((a, b) => Math.max(a, b), 0);
    for (let i = sources.length - 1; i >= 0; i--) { if (newestAt - (Date.parse(sources[i].capturedAt) || 0) > 10 * 60000) sources.splice(i, 1); }
    // Cada RT pode ter sido visto por mais de um PC. O total do RT é o MAIOR valor visto; a produção de cada hora é a MAIOR
    // medida por qualquer PC naquela hora (um PC que começou a monitorar depois não apaga o que os outros mediram).
    // O que sobra (total - horas) fica em "antes do monitor".
    const dayCompact = day.replace(/-/g, '');
    const best = new Map();
    const hoursOf = (h) => (Array.isArray(h) ? Object.fromEntries(h.map((v, i) => [i, v]).filter((e) => e[1])) : (h || {}));
    sources.forEach((src) => Object.entries(src.rt || {}).forEach(([id, rec]) => {
      const idm = /^RT(\d{8})/.exec(id); if (idm && idm[1] < dayCompact) return;
      const cur = best.get(id) || { ...rec, t: 0, h: {}, b: 0, at: '' };
      // O valor atual do RT é o do PC que leu mais recentemente (o SPX pode diminuir um RT quando itens migram para outro).
      const at = String(src.capturedAt || '');
      if (at >= cur.at) { cur.t = Number(rec.t || 0); cur.at = at; }
      if (rec.o && rec.o !== 'sem-operador') { cur.o = rec.o; cur.n = rec.n || cur.n; }
      Object.entries(hoursOf(rec.h)).forEach(([k, v]) => { if (k !== 'pre') cur.h[k] = Math.max(cur.h[k] || 0, Number(v || 0)); });
      cur.b = Math.max(cur.b || 0, Number(rec.b || 0));
      best.set(id, cur);
    }));
    best.forEach((rec) => {
      let measured = Object.values(rec.h).reduce((s, v) => s + v, 0);
      if (measured > rec.t) {                                  // horas medidas não podem passar do total atual do RT
        let excess = measured - rec.t;
        Object.keys(rec.h).sort((a, b) => Number(b) - Number(a)).forEach((k) => { if (excess <= 0) return; const cut = Math.min(rec.h[k], excess); rec.h[k] -= cut; excess -= cut; });
        measured = rec.t;
      }
      const pre = Math.max(0, rec.t - measured);
      if (pre > 0) rec.h.pre = pre;
    });
    const ops = new Map(), team = Array(24).fill(0);
    let pre = 0, total = 0, estimated = 0;
    best.forEach((rec) => {
      const op = ops.get(rec.o) || { ops: rec.o, name: rec.n, total: 0, h: Array(24).fill(0), pre: 0 };
      Object.entries(rec.h || {}).forEach(([k, v]) => { total += v; op.total += v; if (k === 'pre') { op.pre += v; pre += v; } else { op.h[Number(k)] += v; team[Number(k)] += v; } });
      estimated += Number(rec.b || 0);
      op.name = rec.n || op.name;
      ops.set(rec.o, op);
    });
    const started = sources.map((s) => s.startedAt).filter(Boolean).sort()[0] || '';
    return { day, total, pre, estimated, rtCount: best.size, team, operators: [...ops.values()].sort((a, b) => b.total - a.total), startedAt: started,
      rts: [...best.entries()].map(([id, rec]) => ({ id, ...rec })) };
  }
  const archiveToModel = (a) => ({ day: a.day, total: a.totalReceived, pre: a.preMonitor || 0, rtCount: a.rtCount, startedAt: a.monitorStartedAt, closedAt: a.closedAt,
    team: a.teamByHour || Array(24).fill(0), operators: (a.operators || []).map((o) => ({ ops: o.ops, name: o.name, total: o.total, pre: 0, h: Array.from({ length: 24 }, (_, i) => Number(o.h?.[i] || 0)) })) });

  function waveState(w) {
    if (!w.loaded) return 'waiting';
    if (w.finalized || (w.routesExpected > 0 && w.routesValidated >= w.routesExpected)) return 'done';
    return 'live';
  }
  /* BR -> onda, pelo romaneio de cada onda (cada onda tem o seu arquivo). BR em dois arquivos fica fora (ambíguo). */
  let brMapCache = { key: '', map: null }, sampleCache = { key: '', map: null };
  function brWaveMap() {
    const turns = db.turnos || {};
    const key = SHIFTS.map((s) => `${s}:${turns[s]?.pacotes?.length || 0}:${turns[s]?.syncVersion || ''}:${turns[s]?.importStats?.importedAt || ''}:${(global.GIA_ROM_REPETIDO || {})[s] || ''}`).join('|');
    if (brMapCache.key === key) return brMapCache.map;
    const map = new Map();
    SHIFTS.forEach((s) => !(global.GIA_ROM_REPETIDO || {})[s] && (turns[s]?.pacotes || []).forEach((p) => { const br = compact(p.spxTn); if (br) map.set(br, map.has(br) && map.get(br) !== s ? 'MIX' : s); }));
    brMapCache = { key, map };
    return map;
  }
  /* Amostra de BRs lidos por RT (tela "Visualizar" do SPX): quantos de cada onda. */
  function rtSamples() {
    const day = giaDayKey();
    const key = `${day}|${db.overviewReceiptRevision || 0}|${brMapCache.key}|${Object.keys(db.overviewReceipts || {}).length}`;
    const map = brWaveMap();
    if (sampleCache.key === `${key}|${brMapCache.key}` && sampleCache.map) return sampleCache.map;
    const out = new Map();
    Object.values(db.overviewReceipts || {}).forEach((r) => {
      if (!r || r.day !== day || r.confirmed !== true || !r.receiptId) return;
      const rt = compact(r.receiptId), wave = map.get(compact(r.br));
      let e = out.get(rt);
      if (!e) { e = { AM1: 0, AM2: 0, PM: 0, other: 0, total: 0 }; out.set(rt, e); }
      e.total += 1;
      if (wave && wave !== 'MIX') e[wave] += 1; else e.other += 1;
    });
    sampleCache = { key: `${key}|${brMapCache.key}`, map: out };
    return out;
  }
  const emptyBucket = () => ({ total: 0, h: Array(24).fill(0), rts: 0 });

  /* Liga cada tarefa RT à sua onda: 1) pela LH que o SPX mostra na linha do RT, 2) se só há uma onda carregada, a ela.
   * O que não der para ligar fica em "Sem onda" — nunca é repartido ao acaso. */
  function attribute(hm, waves) {
    const out = { by: { AM1: emptyBucket(), AM2: emptyBucket(), PM: emptyBucket() }, none: emptyBucket(), mode: 'none' };
    if (!hm) return out;
    const lhToWave = new Map();
    waves.forEach((w) => (w.lhs || []).forEach((l) => { const k = compact(l.id); if (k.length >= 6) { if (!lhToWave.has(k)) lhToWave.set(k, new Set()); lhToWave.get(k).add(w.id); } }));
    const loaded = waves.filter((w) => w.loaded);
    const solo = loaded.length === 1 ? loaded[0].id : null;
    const samples = rtSamples();
    hm.rts.forEach((rec) => {
      let wave = null, how = '';
      // 1) pelos BRs lidos dentro do RT, cruzados com o romaneio (≥ 5 BRs da amostra)
      const smp = samples.get(compact(rec.id));
      const known = smp ? smp.AM1 + smp.AM2 + smp.PM : 0;
      if (smp && known >= 5) {
        const top = SHIFTS.reduce((a, b) => (smp[b] > smp[a] ? b : a), 'AM1');
        if (smp[top] / known >= 0.9) { wave = top; how = 'brrt'; }
        else {                                   // RT misto: reparte pela proporção dos BRs da amostra (estimado)
          SHIFTS.forEach((id) => {
            if (!smp[id]) return;
            const share = smp[id] / known, b = out.by[id];
            b.rts += share;
            Object.entries(rec.h || {}).forEach(([k, v]) => { b.total += v * share; if (k !== 'pre') b.h[Number(k)] += v * share; });
          });
          out.mode = out.mode === 'lh' ? 'lh' : 'brrt';
          out.mixed = (out.mixed || 0) + 1;
          return;
        }
      }
      if (!wave) for (const raw of rec.x || []) {
        const tok = compact(raw);
        if (tok.length < 6) continue;
        for (const [lh, set] of lhToWave) { if (set.size === 1 && (tok === lh || tok.includes(lh) || lh.includes(tok))) { wave = [...set][0]; how = 'lh'; break; } }
        if (wave) break;
      }
      if (!wave && solo) { wave = solo; how = 'solo'; }
      const bucket = wave ? out.by[wave] : out.none;
      bucket.rts += 1;
      Object.entries(rec.h || {}).forEach(([k, v]) => { bucket.total += v; if (k !== 'pre') bucket.h[Number(k)] += v; });
      if (wave && out.mode !== 'lh') out.mode = how;
      if (wave && how === 'lh') out.mode = 'lh';
      if (wave && how === 'brrt' && out.mode === 'none') out.mode = 'brrt';
    });
    return out;
  }
  const rateOf = (h) => { const { hour, minute } = cgNow(); return minute >= 10 ? Math.round((h[hour] || 0) * 60 / minute) : (h[(hour + 23) % 24] || 0); };

  function overviewModel() {
    const base = typeof giaCurrentDayModel === 'function' ? giaCurrentDayModel() : { waves: [], daily: {} };
    const hm = hourlyModel();
    const waves = base.waves.map((w) => ({ ...w, state: waveState(w) }));
    const attr = attribute(hm, waves);
    const recv = {}, rate = {};
    waves.forEach((w) => {
      const b = attr.by[w.id];
      if (b.rts > 0) { recv[w.id] = { value: b.total, source: attr.mode === 'solo' ? 'solo' : attr.mode === 'lh' ? 'lh' : 'brrt' }; rate[w.id] = rateOf(b.h); }
      else if ((w.plannedReceived || 0) > 0) recv[w.id] = { value: w.plannedReceived, source: 'br' };
      else {
        /* sem BR: recebido = bipagem real (tarefas RT do SPX). Carreta descarregada NÃO é recebida: os pacotes ainda vão ser bipados. */
        const vivas = waves.filter((x) => x.state === 'live');
        recv[w.id] = hm && typeof hm.total === 'number' && vivas.length === 1 && vivas[0].id === w.id ? { value: hm.total, source: 'rt' } : null;
      }
    });
    const desc = {};
    waves.forEach((w) => { const og = window.GIA_ONDAS && window.GIA_ONDAS.recvOnda ? window.GIA_ONDAS.recvOnda(w.id) : null; desc[w.id] = og || null; });
    return { base, hm, waves, attr, recv, rate, desc };
  }

  function recvHint(w, m) {
    const rv = m.recv[w.id];
    if (!rv) return T('Nenhuma bipagem lida ainda (tarefas RT do SPX, automático a cada 2 min)');
    if (m.hm && m.hm.lista && rv.source !== 'br') return listaTxt(m.hm);
    if (rv.source === 'rt') return T('Bipagem real de hoje (tarefas RT do SPX)');
    if (rv.source === 'solo') return T('Única onda carregada: todo o recebimento do dia');
    if (rv.source === 'brrt') return m.attr.none.total > 0 ? T('__GIA0__ sem onda identificada', num(m.attr.none.total)) : T('Tarefas RT classificadas pelos BRs do romaneio');
    if (rv.source === 'lh') return m.attr.none.total > 0 ? T('__GIA0__ sem onda identificada', num(m.attr.none.total)) : T('Tarefas RT ligadas à onda pela LH');
    return T('BRs do romaneio já identificados');
  }
  const releaseText = (w) => (!w.routesExpected ? '—' : w.releaseUnknownRoutes ? (w.releaseKnown ? `≥ ${num(w.releaseKnown)}` : T('Não apurado')) : num(w.releaseKnown));
  const pctText = (p) => (p === null ? '—' : `${p.toLocaleString(locale(), { maximumFractionDigits: 1 })}%`);
  /* Barra azul dos cartões de recebimento (pedido do Giovani, 28/12/2026): enche conforme o processo anda e mostra a porcentagem.
     Não calcula nada: recebe a porcentagem do cartão. null = sem leitura: trilho vazio e "—", nunca zero.
     Arredonda para baixo, para não mostrar 100% enquanto ainda falta pacote. */
  const pctBarra = (p) => pctText(p === null ? null : Math.floor(p * 10 + 1e-6) / 10);
  const barraHtml = (pct, rotulo) => `<div class="gia-pb"><div class="gia-pb-l"><span>${esc(rotulo)}</span><b class="${pct === null ? 'sem' : ''}">${pctBarra(pct)}</b></div><div class="gia-pb-t${pct === null ? ' sem' : ''}"><i style="width:${pct === null ? 0 : Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></div></div>`;
  const ringHtml = (pct, color, caption, sub) => `<div class="gia-ring-item"><div class="day-ring" style="--ring-pct:${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%;--ring-color:${color};"><div><strong>${pctText(pct)}</strong></div></div><div class="gia-ring-cap"><b>${esc(caption)}</b>${esc(sub)}</div></div>`;
  const kpi = (label, value, hint, cls) => `<article class="day-kpi"><span class="day-label">${esc(label)}</span><strong class="${cls || ''}">${value}</strong><small>${esc(hint || '')}</small></article>`;

  /* a receber de verdade = total das carretas no SPX (traz XPT/OFF que o romaneio não tem) + backlog e LHs ainda sem leitura pelo romaneio */
  function aReceber(w, m) {
    const og = m.desc && m.desc[w.id];
    const by = {}; ((og && og.lhs) || []).forEach((i) => { by[compact(i.lhId || (i.v && i.v.n))] = i; });
    let total = 0, spx = 0, rom = 0, n = 0, lhs = 0;
    w.lhs.forEach((lh) => { const bl = /backlog/i.test(lh.id); if (!bl) lhs++; const i = by[compact(lh.id)]; if (!bl && i && i.pt != null && i.pt >= (lh.expected || 0) * 0.9) { total += i.pt; spx += i.pt; rom += lh.expected || 0; n++; } else total += lh.expected || 0; });
    return { total, fora: Math.max(0, spx - rom), n, lhs, ok: lhs > 0 && n === lhs };
  }
  function liveBlock(w, m) {
    const rv = m.recv[w.id];
    const ar = aReceber(w, m);
    const base = ar.ok || ar.n ? ar.total : w.expected;
    const recvPct = rv && base ? rv.value / base * 100 : null;
    const routesPct = w.routesExpected ? w.routesValidated / w.routesExpected * 100 : null;
    const admin = isAdmin() ? `<button class="btn btn-success btn-sm" data-act="finish" data-wave="${w.id}">${esc(T('Finalizar recebimento'))}</button>` : '';
    return `<article class="day-panel gia-live-block"><div class="gia-live-title"><h2>${esc(T('Onda __GIA0__', w.id))}</h2><span class="badge badge-progress">${esc(T('AO VIVO'))}</span></div>
      <div class="gia-kpis">
        ${kpi('Roteirizado (romaneio)', num(w.expected), `${num(w.lhs.length)} LH · ${num(w.routesExpected)} rotas · base da expedição`)}
        ${kpi(T('Recebidos na onda'), rv ? (rv.est ? '≈ ' : '') + num(rv.value) : '—', recvHint(w, m), rv ? 'day-blue' : '')}
        ${kpi('A receber (carretas SPX + backlog)', ar.ok ? num(ar.total) : (ar.n ? '≥ ' + num(ar.total) : '—'), ar.ok ? `inclui ${num(ar.fora)} de XPT/fora do romaneio dentro das carretas` : `total lido de ${num(ar.n)} de ${num(ar.lhs)} carretas; as outras contam pelo romaneio (sem XPT)`, 'day-yellow')}
        ${kpi('Descarregado das carretas', m.desc && m.desc[w.id] ? (m.desc[w.id].est ? '≈ ' : '') + num(m.desc[w.id].value) : '—', 'pacotes das TOs já tiradas das carretas (ainda não é recebido: falta bipar)', '')}
        ${kpi(T('Pacotes em rotas validadas'), releaseText(w), T('Quantidade final das rotas validadas no SPX'), 'day-green')}
        ${kpi(T('Rotas finalizadas / previstas'), `${num(w.routesValidated)} <em>/</em> ${num(w.routesExpected)}`, T('__GIA0__ rotas sem validação observada', num(Math.max(0, w.routesExpected - w.routesValidated))))}
        ${kpi(T('Volumosos identificados'), num(w.volumosos), '', 'day-yellow')}
        ${kpi(T('LHs previstas no dia'), num(w.lhs.length), '')}
      </div>
      <div class="gia-rings">${ringHtml(recvPct, 'var(--primary)', 'Recebimento × a receber', rv ? `${num(rv.value)} / ${num(base)}` : 'aguardando bipagem')}${ringHtml(routesPct, 'var(--green-ok)', T('Progresso da expedição'), `${num(w.routesValidated)} / ${num(w.routesExpected)}`)}</div>
      <div class="gia-actions"><button class="btn btn-secondary btn-sm" data-act="lhs" data-wave="${w.id}">${esc(T('Ver LHs e diferenças'))}</button>${admin}</div>
      ${ui.open[w.id] ? lhTable(w) : ''}</article>`;
  }

  function lhTable(w) {
    const hasBR = w.plannedReceived > 0;
    const og = window.GIA_ONDAS && window.GIA_ONDAS.recvOnda ? window.GIA_ONDAS.recvOnda(w.id) : null;
    const byLh = {}; ((og && og.lhs) || []).forEach((i) => { byLh[compact(i.lhId || (i.v && i.v.n))] = i; });
    const aguarda = `<small style="color:var(--text-muted);">${esc(T('aguardando leitura de BR'))}</small>`;
    const rows = w.lhs.map((lh) => {
      const i = byLh[compact(lh.id)];
      const st = i ? `<br><small style="color:${i.apur ? 'var(--green-ok)' : 'var(--text-muted)'};">${esc(i.st)}</small>` : '';
      const rec = i && i.rec != null ? `${i.est ? '≈ ' : ''}${num(i.rec)}${i.pt != null ? ` / ${num(i.pt)}` : ''}` : (i ? T('aguardando leitura') : T('sem leitura do SPX'));
      const pct = i && i.rec != null && lh.expected ? `${Math.round(i.rec / lh.expected * 100)}%${i.pt != null && i.pt > lh.expected ? ` · +${num(i.pt - lh.expected)}` : ''}` : '—';
      return `<tr><td><strong>${esc(lh.id)}</strong>${st}</td><td>${num(lh.expected)}</td><td class="day-blue">${rec}</td><td>${pct}</td><td>${hasBR ? num(Math.max(0, lh.expected - lh.confirmedReceived)) : aguarda}</td><td class="day-yellow">${hasBR ? num(lh.wrongLhArrivals) : aguarda}</td></tr>`;
    }).join('');
    return `<div class="day-table-scroll" style="margin-top:12px;"><table><thead><tr><th>${esc(T('LH prevista'))}</th><th>${esc(T('Previstos'))}</th><th>${esc(T('Descarregado / total SPX'))}</th><th>${esc(T('Descarregado × previsto'))}</th><th>${esc(T('Sem confirmação'))}</th><th>${esc(T('Em outra LH'))}</th></tr></thead><tbody>${rows || `<tr><td colspan="6">${esc(T('Este romaneio não tem LH identificada. Nenhum recebido foi distribuído proporcionalmente.'))}</td></tr>`}</tbody></table></div>`;
  }

  const somaCard = (cs, k, arq) => { const v = Object.values(cs).filter((c) => c[k] != null); return v.length ? (v.every((c) => c[arq]) ? '' : '≈ ') + num(v.reduce((t, c) => t + c[k], 0)) : '—'; };
  /* Planejado (fixo, da dashboard do romaneio) × recebido: uma linha por onda, só 4 números */
  function planejadoLinhas(m, cs) {
    /* só compara conta igual (28/12/2026): carretas com carretas, as duas com o XPT; backlog com backlog, à parte; roteirizado com o que as mesas acharam dele */
    const cx = (nome, plan, exato, rec, fim, verbo, sub, dito) => {
      const dif = plan != null && rec != null ? rec - plan : null;
      const cor = dito ? 'var(--text-main)' : dif == null ? 'var(--text-muted)' : dif >= 0 ? 'var(--green-ok)' : 'var(--yellow-vol)';
      const txt = dito || (plan == null ? 'sem leitura' : dif == null ? `ainda sem ${verbo === 'achado na mesa' ? 'conferência' : 'recebimento'}` : dif === 0 ? 'igual ao planejado' : dif > 0 ? `${num(dif)} a mais` : fim ? `${num(-dif)} a menos` : `faltam ${num(-dif)}`);
      return `<div class="gia-pl-cx"><small>${nome}</small><strong>${plan == null ? '—' : (exato ? '' : '≈ ') + num(plan)}</strong>${verbo ? `<span>${verbo} ${rec == null ? '—' : num(rec)}</span><b style="color:${cor}">${txt}</b>` : ''}${sub ? `<span>${sub}</span>` : ''}</div>`;
    };
    const linhas = m.waves.map((w) => {
      const c = cs[w.id];
      if (!c) return `<div class="gia-pl"><div class="gia-pl-id">${w.id}</div><div class="gia-pl-vazio">Sem romaneio: preenche sozinho quando o arquivo for carregado.</div></div>`;
      /* pela conferência das mesas: não achado (faltante ou tirado da rota) é diferente de rota ainda sem conferência. Não vira um "faltam" só */
      const mesa = (x) => [x.falta ? `${num(x.falta)} faltantes ou tirados da rota` : '', x.resto ? `${num(x.resto)} sem conferência` : ''].filter(Boolean).join(' · ') || 'todos achados', bkRota = c.mesa ? c.mesa.bk.ok + c.mesa.bk.falta + c.mesa.bk.resto : 0, bkSem = Math.max(0, (c.backlog || 0) - bkRota);
      const ft = c.feito, dF = ft && c.roteirizado != null ? ft.n - c.roteirizado : 0;
      const ftTxt = !ft || c.roteirizado == null ? '' : `${Math.floor(ft.n / c.roteirizado * 100)}%` + (dF > 0 ? ` · ${num(dF)} a mais` : [ft.desc < ft.carMeta ? `${num(ft.carMeta - ft.desc)} a descarregar` : '', ft.desc > ft.car ? `${num(ft.desc - ft.car)} descarregados a bipar` : '', ft.falta ? `${num(ft.falta)} do backlog faltantes ou tirados da rota` : '', ft.sem ? `${num(ft.sem)} do backlog sem bipe` : '', ft.lendo ? `${num(ft.lendo)} do backlog ainda sem leitura` : ''].filter(Boolean).map((x) => ' · ' + x).join(''));
      const bkTxt = c.mesa && !bkRota ? 'nenhum entrou em rota' : c.bkM && c.bkM.f === 'mesa' ? mesa(c.mesa.bk) + (bkSem ? ` · ${num(bkSem)} sem rota no arquivo` : '') : ft && c.bkRom && c.backlog != null ? [ft.sem ? `${num(ft.sem)} sem bipe` : '', ft.lendo ? `${num(ft.lendo)} ainda sem leitura` : '', c.backlog > c.bkRom.n ? `${num(c.backlog - c.bkRom.n)} sem rota no arquivo` : ''].filter(Boolean).join(' · ') || 'todos bipados' : '';
      const av = [], mz = c.mesa, bm = c.bkM, xptC = c.carrOk && c.lh != null ? Math.max(0, c.carretas - Math.max(0, c.lh - c.sobra)) : null;
      /* a carreta é da produção do romaneio em que está, não do dia nem da hora da descarga (regra do Giovani, 28/12/2026): o bipe por hora fica só como informação */
      if (c.rt != null && c.carrOk && c.rt > c.recebido) av.push(`bipe de chegada pela hora: ${num(c.rt)}, fora desta conta (também conta devolução e backlog bipados no hub)`);
      if (c.descarregado > 0 && c.recebido == null) av.push('sem leitura do bipe de chegada: descarregado não quer dizer recebido');
      if (!c.carrOk) av.push('falta a leitura do total de uma ou mais carretas: sem ela não há comparação');
      if (mz) av.push(`conferidos na mesa: <b>${num(mz.rot.ok)}</b> do romaneio · ${mesa(mz.rot)}`);
      if (c.bk && bm && bm.f === 'mesa') av.push(`bipe do backlog no recebimento: ${num(c.bk)}, leitura parcial`);
      if (c.dashDe) av.push(`<b>os números gravados aqui eram do ${c.dashDe}</b>: mostrando a contagem dos BRs do ${w.id}`);
      if (c.amanha) av.push(`<b>${num(c.amanha)}</b> bipados depois já são do AM de amanhã (fora desta conta)`);
      if (c.bipDesde) av.push(`bipagem do ${w.id} contada desde ${new Date(c.bipDesde * 1000).toLocaleTimeString(locale(), { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })}`);
      return `<div class="gia-pl"><div class="gia-pl-id">${w.id}</div>${cx('Romaneio, meta fixa', c.roteirizado, c.rotArq, ft ? ft.n : null, c.fim, ft && ft.est ? 'feito ≈' : 'feito', ft ? `carretas ${num(ft.car)} de ${num(ft.carMeta)}<br>backlog ${num(ft.bk)} de ${num(ft.bkMeta)}` : '', ftTxt)}${cx('Carretas, com XPT', c.carrOk ? c.carretas : null, true, c.recebido, c.fim, 'recebido', (c.nLh ? `${c.okLh} de ${c.nLh} carretas descarregadas` : '') + (c.descarregado > (c.recebido || 0) ? `<br>${num(c.descarregado)} já descarregados` : '') + (c.lh != null ? '<br>' + (xptC ? `dentro delas: ${num(c.carretas - xptC)} no arquivo e ${num(xptC)} de XPT previsto` : `no arquivo: ${num(c.lh)}`) : ''))}${cx('Total backlog, à parte', c.backlog, c.bkArq, bm ? bm.n : null, c.fim, bm && bm.f === 'bipe' ? 'bipado' : 'achado na mesa', '', bkTxt)}${cx('Total disponível', c.disponivel, true, null, c.fim, '', 'o que o arquivo tinha para roteirizar')}${av.filter(Boolean).length ? `<div class="gia-pl-av">${av.filter(Boolean).join(' · ')}</div>` : ''}</div>`;
    }).join('');
    return `<section class="day-panel gia-pl-box"><div class="gia-live-title" style="margin-bottom:6px"><h2 style="color:var(--text-main);font-size:18px;">Planejado × recebido</h2></div>${linhas}</section>`;
  }
  function waveCard(w, m, c) {
    const badge = { live: ['badge-progress', T('AO VIVO')], done: ['badge-validated', T('CONCLUÍDA')], waiting: ['', T('SEM ROMANEIO')] }[w.state];
    if (w.state === 'waiting') {
      const rep = (global.GIA_ROM_REPETIDO || {})[w.id];
      if (rep) return `<article class="day-wave day-wave-placeholder state-waiting"><div class="day-wave-head"><h3>${w.id}</h3><span class="day-tag">ARQUIVO REPETIDO</span></div><div class="day-wave-empty gia-warn">O arquivo carregado aqui é o mesmo do ${rep}. Ele está contando só no ${rep}.<br>Carregue o romaneio certo do ${w.id}.</div><button class="btn btn-secondary btn-sm" data-act="load" data-wave="${w.id}">${esc(T('Carregar __GIA3__', w.id))}</button></article>`;
      return `<article class="day-wave day-wave-placeholder state-waiting"><div class="day-wave-head"><h3>${w.id}</h3><span class="day-tag">${esc(badge[1])}</span></div><div class="day-wave-empty">${esc(T('Aguardando o romaneio desta onda.'))}<br>${esc(T('A previsão e as LHs aparecem quando o arquivo for carregado.'))}</div><button class="btn btn-secondary btn-sm" data-act="load" data-wave="${w.id}">${esc(T('Carregar __GIA3__', w.id))}</button></article>`;
    }
    const rv = c ? (c.recebido != null ? { value: c.recebido } : null) : m.recv[w.id];
    /* % da onda (aprovado pelo Giovani em 28/12/2026): carretas com carretas e backlog com backlog. O roteirizado já tem o backlog,
       então recebido das carretas ÷ roteirizado dava 75% com as carretas inteiras descarregadas. */
    const meta = c ? c.carretas : w.expected;
    const ft = c && c.feito;      // barra azul: carretas + backlog feitos, sobre o romaneio (meta fixa)
    const recvPct = rv && meta ? Math.min(100, rv.value / meta * 100) : null;
    const bm = c && c.bkM, bkPct = bm && c.backlog ? Math.min(100, bm.n / c.backlog * 100) : null;
    const bkLinha = c && c.backlog ? `<div class="day-wave-mini"><span>${bm && bm.f === 'mesa' ? 'Backlog achado na mesa' : 'Backlog bipado'} × backlog do romaneio</span><b>${!bm ? '—' : num(bm.n) + ' de ' + num(c.backlog) + ' · ' + pctText(bkPct)}${bm && bm.f === 'bipe' && c.bkParado ? ' · leitura parada' : ''}</b></div>` : '';
    const topo = c ? `<div><small>Backlog</small><strong class="day-yellow">${c.backlog == null ? '—' : (c.bkArq ? '' : '≈ ') + num(c.backlog)}</strong></div><div><small>Roteirizados</small><strong>${c.roteirizado == null ? '—' : (c.rotArq ? '' : '≈ ') + num(c.roteirizado)}</strong></div>` : `<div><small>${esc(T('Produção prevista'))}</small><strong>${num(w.expected)}</strong></div>`;
    const close = isAdmin() ? (w.finalized ? `<button class="btn btn-secondary btn-sm" data-act="reopen" data-wave="${w.id}">${esc(T('Reabrir recebimento'))}</button>` : `<button class="btn btn-success btn-sm" data-act="finish" data-wave="${w.id}">${esc(T('Finalizar recebimento'))}</button>`) : '';
    return `<article class="day-wave state-${w.state}"><div class="day-wave-head"><h3>${w.id}</h3><span class="badge ${badge[0]}">${esc(badge[1])}</span></div>
      <div class="day-wave-stats">${topo}<div><small>${esc(T('Recebidos na onda'))}</small><strong class="${rv ? 'day-blue' : 'not-known'}">${rv ? (rv.est ? '≈ ' : '') + num(rv.value) : '—'}</strong></div>
      <div><small>${esc(T('Pacotes em rotas validadas'))}</small><strong class="day-green">${releaseText(w)}</strong></div><div><small>${esc(T('Rotas finalizadas / totais'))}</small><strong>${num(w.routesValidated)} / ${num(w.routesExpected)}</strong></div></div>
      <div class="day-wave-rule"><div class="day-wave-mini"><span>${esc(T('Volumosos identificados'))}</span><b>${num(w.volumosos)}</b></div><div class="day-wave-mini"><span>${esc(T('LHs previstas'))}</span><b>${num(w.lhs.filter((l) => !/backlog/i.test(l.id)).length)}</b></div>
      ${c ? barraHtml(ft && c.roteirizado ? Math.min(100, ft.n / c.roteirizado * 100) : null, 'Feito × romaneio' + (ft && ft.est ? ' (≈)' : '')) + (ft && ft.lendo ? `<div class="gia-pb-n">${num(ft.lendo)} do backlog ainda sem leitura</div>` : '') + `<div class="day-wave-mini"><span>Recebido × total das carretas</span><b>${meta ? (rv ? num(rv.value) : '—') + ' de ' + num(meta) + ' · ' : ''}${pctText(recvPct)}</b></div>${bkLinha}` : barraHtml(recvPct, T('Recebimento × previsto'))}</div>
      <div class="day-wave-footer"><button class="btn btn-secondary btn-sm" data-act="lhs" data-wave="${w.id}">${esc(T('Ver LHs e diferenças'))}</button>${close}</div>
      ${c && ((c.roteirizado != null && !c.rotArq) || (c.backlog != null && !c.bkArq)) ? '<div class="day-footnote">≈ contado pelo romaneio: a dashboard do arquivo não trouxe este número.</div>' : ''}
      ${w.finalizedAt ? `<div class="day-footnote">${esc(T('Encerrado __GIA0__ · contagens preservadas', new Date(w.finalizedAt).toLocaleTimeString(locale(), { timeZone: 'America/Campo_Grande' })))}</div>` : ''}${ui.open[w.id] ? lhTable(w) : ''}</article>`;
  }

  function totalPanel(m, hasLive, cs) {
    const d = m.base.daily, loaded = m.waves.filter((w) => w.loaded);
    const pending = hasLive || m.waves.some((w) => !w.loaded);
    const sum = (f) => loaded.reduce((s, w) => s + f(w), 0);
    const unknown = loaded.reduce((s, w) => s + w.releaseUnknownRoutes, 0);
    const release = sum((w) => w.releaseKnown);
    const observed = m.hm ? m.hm.total : (d.receivedSource !== 'legacy' || d.receivedObserved > 0 ? d.receivedObserved : null);
    return `<section class="day-panel ${hasLive || cs ? '' : 'gia-total-order-first'}" style="margin-bottom:20px;"><div class="gia-live-title"><h2 style="color:var(--text-main);font-size:18px;">${esc(T('Resultado do dia — todas as ondas'))}</h2><span class="badge ${pending ? 'badge-progress' : 'badge-not-val'}">${esc(pending ? T('PARCIAL') : T('FINAL'))}</span></div>
      <div class="gia-kpis">
        ${cs ? kpi('Backlog do dia', somaCard(cs, 'backlog', 'bkArq'), loaded.map((w) => w.id).join(' + '), 'day-yellow') + kpi('Roteirizados do dia', somaCard(cs, 'roteirizado', 'rotArq'), loaded.map((w) => w.id).join(' + ')) : kpi(T('Produção prevista'), num(d.expected), `${loaded.map((w) => w.id).join(' + ') || '—'}`)}
        ${kpi(m.hm && m.hm.lista ? 'Recebido no dia (lista de pedidos)' : 'Recebido — produção do dia (tarefas RT)', observed === null ? '—' : num(observed), m.hm && m.hm.lista ? listaTxt(m.hm) : m.hm ? T('__GIA0__ tarefas RT', num(m.hm.rtCount)) : (d.summaryTasks ? T('__GIA0__ tarefas RT', num(d.summaryTasks)) : ''), 'day-blue')}
        ${kpi(T('Pacotes em rotas validadas'), unknown ? (release ? `≥ ${num(release)}` : T('Não apurado')) : num(release), '', 'day-green')}
        ${kpi(T('Rotas finalizadas / previstas'), `${num(d.routesValidated)} <em>/</em> ${num(d.routesExpected)}`, '')}
        ${kpi(T('Volumosos identificados'), num(d.volumosos), '', 'day-yellow')}
        ${kpi(T('LHs previstas no dia'), num(new Set(m.waves.flatMap((w) => w.lhs.filter((l) => !/backlog/i.test(l.id)).map((l) => compact(l.id)))).size), '')}
      </div></section>`;
  }

  /* cards AM1/AM2/PM (carregar, finalizar, LHs) e resultado do dia: ficam na aba Recebimento */
  function ondasHtml(m) {
    let cs = {}; try { cs = window.GIA_ONDAS.cards(m); } catch (e) { console.warn('[GIA] cards das ondas', e); }
    return `<div class="day-overview"><div class="day-section-heading"><div><h2>Ondas do dia</h2><p>Backlog e roteirizados vêm da dashboard de cada romaneio.</p></div><button class="btn btn-secondary btn-sm" data-act="loadAny">${esc(T('Carregar romaneio'))}</button></div>
      <div class="day-wave-grid">${m.waves.map((w) => waveCard(w, m, cs[w.id])).join('')}</div>${totalPanel(m, m.waves.some((w) => w.state === 'live'), cs)}</div>`;
  }
  function buildOverview(m) {
    const live = m.waves.filter((w) => w.state === 'live');
    const loaded = m.waves.filter((w) => w.loaded);
    const doneAny = m.waves.some((w) => w.state === 'done');
    const nextWave = m.waves.find((w) => !w.loaded);
    if (window.GIA_ONDAS && window.GIA_ONDAS.cards) {
      let cs = {}; try { cs = window.GIA_ONDAS.cards(m); } catch (e) { console.warn('[GIA] cards das ondas', e); }
      return planejadoLinhas(m, cs);
    }
    let liveHtml;
    if (live.length) liveHtml = `<div class="gia-live-grid ${live.length > 1 ? 'multi' : ''}">${live.map((w) => liveBlock(w, m)).join('')}</div>`;
    else if (!loaded.length) {
      const observed = m.hm ? m.hm.total : m.base.daily.receivedObserved;
      const has = (m.hm || m.base.daily.receivedSource !== 'legacy' || observed > 0) && observed !== null;
      liveHtml = `<div class="gia-live-grid"><article class="day-panel gia-live-block"><div class="gia-live-title"><h2>${esc(T('Ao vivo — sem romaneio'))}</h2>${has ? `<span class="badge badge-progress">${esc(T('AO VIVO'))}</span>` : ''}</div>${has ? `<div class="gia-kpis">${kpi(T('Recebido no dia (tarefas RT)'), num(observed), T('__GIA0__ tarefas RT', num(m.hm ? m.hm.rtCount : (m.base.daily.summaryTasks || 0))), 'day-blue')}</div><p class="gia-note">${esc(T('Há recebimento em andamento, mas nenhum romaneio foi carregado. Carregue o romaneio da onda para ver previsto, rotas e LHs.'))}</p>` : `<p class="gia-note">${esc(T('Aguardando recebimento e romaneio'))}</p>`}<div class="gia-actions"><button class="btn btn-primary btn-sm" data-act="loadAny">${esc(T('Carregar romaneio'))}</button></div></article></div>`;
    } else if (doneAny && nextWave) {
      liveHtml = `<div class="gia-live-grid"><article class="day-panel gia-live-block"><div class="gia-live-title"><h2>${esc(T('Próxima onda'))}: ${nextWave.id}</h2></div><p class="gia-note">${esc(T('Aguardando o romaneio desta onda.'))} ${esc(T('A previsão e as LHs aparecem quando o arquivo for carregado.'))}</p><div class="gia-actions"><button class="btn btn-primary btn-sm" data-act="load" data-wave="${nextWave.id}">${esc(T('Carregar __GIA3__', nextWave.id))}</button></div></article></div>`;
    } else liveHtml = `<p class="gia-note" style="margin-bottom:18px;">${esc(T('Todas as ondas carregadas estão concluídas.'))}</p>`;
    return `<div class="day-section-heading"><div><h2>${esc(T('Ao vivo agora'))}</h2><p>${esc(T('Cada onda mostra só os seus próprios dados. A onda concluída desce para os cartões e a próxima assume o topo.'))}</p></div><button class="btn btn-secondary btn-sm" data-act="loadAny">${esc(T('Carregar romaneio'))}</button></div>
      ${liveHtml}
      ${totalPanel(m, live.length > 0)}
      <div class="day-section-heading"><div><h2>${esc(T('Resultado por onda'))}</h2><p>${esc(T('Cada cartão guarda o resultado da sua onda. Dados nunca se misturam entre ondas.'))}</p></div></div>
      <div class="day-wave-grid">${m.waves.map((w) => waveCard(w, m)).join('')}</div>`;
  }

  function ensureOverviewRoot() {
    const view = document.getElementById('view-dashboard');
    if (!view) return null;
    let root = document.getElementById('gia-ov-root');
    if (root) return root;
    const kids = [...view.children];
    kids.forEach((el) => {
      if (el.classList.contains('day-kpis') || el.classList.contains('day-chart-grid') || el.id === 'shift-cards' || el.id === 'shift-detail') el.style.display = 'none';
      if (el.classList.contains('day-section-heading') && el.nextElementSibling?.id === 'shift-cards') el.style.display = 'none';
    });
    root = document.createElement('div');
    root.id = 'gia-ov-root';
    root.setAttribute('data-gia-no-translate', '');
    const heading = view.querySelector('.day-heading');
    (heading ? heading.after.bind(heading) : view.prepend.bind(view))(root);
    root.addEventListener('click', ondaClick);
    return root;
  }
  function ondaClick(event) {
      const b = event.target.closest('[data-act]');
      if (!b) return;
      const id = b.dataset.wave;
      if (b.dataset.act === 'load') giaSelectImportWave(id);
      else if (b.dataset.act === 'loadAny') irParaRomaneio();
      else if (b.dataset.act === 'lhs') { ui.open[id] = !ui.open[id]; if (activeView() === 'view-recebimento') recebimentoRender(); else ovRender(true); }
      else if (b.dataset.act === 'finish') finalizeShift(id);
      else if (b.dataset.act === 'reopen') giaReopenWave(id);
  }
  function ovRender(force) {
    if (typeof giaCurrentDayModel !== 'function') return;
    const root = ensureOverviewRoot();
    if (!root) return;
    let html;
    try { html = buildOverview(overviewModel()); } catch (error) { html = `<p class="gia-note gia-warn">${esc(error.message)}</p>`; }
    if (force || root.__html !== html) { root.innerHTML = html; root.__html = html; }
  }

  /* ================= RECEBIMENTO (META E RITMO) ================= */
  function hourRange(model, upToNow) {
    const active = model.team.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
    if (!active.length) return [];
    const from = Math.min(...active), to = upToNow ? Math.max(Math.max(...active), cgNow().hour) : Math.max(...active);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }
  function matrixHtml(model, hours) {
    if (!model.operators.length) return `<div style="color:var(--text-muted);">${esc(model.lista ? T('Sem o nome de quem bipou: esta leitura do SPX não informa.') : T('Sem leituras ainda.'))}</div>`;
    const head = hours.map((h) => `<th style="text-align:right;">${hh(h)}</th>`).join('');
    const rows = model.operators.map((o, i) => `<tr><td>${i + 1}</td><td><strong>${esc(o.name)}</strong><br><small style="color:var(--text-muted);">${esc(o.ops)}</small></td>${hours.map((h) => `<td style="text-align:right;${o.h[h] >= 1000 ? 'color:var(--green-ok);font-weight:700;' : o.h[h] ? '' : 'color:var(--text-muted);'}">${o.h[h] ? num(o.h[h]) : '–'}</td>`).join('')}${model.pre ? `<td style="text-align:right;color:var(--text-muted);">${o.pre ? num(o.pre) : '–'}</td>` : ''}<td style="text-align:right;"><strong>${num(o.total)}</strong></td></tr>`).join('');
    const foot = `<tr><td></td><td><strong>${esc(T('Time'))}</strong></td>${hours.map((h) => `<td style="text-align:right;"><strong>${model.team[h] ? num(model.team[h]) : '–'}</strong></td>`).join('')}${model.pre ? `<td style="text-align:right;"><strong>${num(model.pre)}</strong></td>` : ''}<td style="text-align:right;"><strong>${num(model.total)}</strong></td></tr>`;
    return `<div class="day-table-scroll"><table><thead><tr><th>#</th><th>${esc(T('Operador'))}</th>${head}${model.pre ? `<th style="text-align:right;">${esc(T('Antes do monitor'))}</th>` : ''}<th style="text-align:right;">${esc(T('Total'))}</th></tr></thead><tbody>${rows}${foot}</tbody></table></div>`;
  }
  function teamHtml(model, hours, attr) {
    if (!hours.length) return `<div style="color:var(--text-muted);">${esc(T('Sem leituras ainda.'))}</div>`;
    const cols = attr ? [...SHIFTS.filter((id) => attr.by[id].total > 0).map((id) => ({ id, h: attr.by[id].h, label: id })), ...(attr.none.total > 0 && SHIFTS.some((id) => attr.by[id].total > 0) ? [{ id: 'none', h: attr.none.h, label: T('Sem onda') }] : [])] : [];
    const max = Math.max(...hours.map((h) => model.team[h]), 1);
    let acc = 0;
    const rows = hours.map((h) => {
      acc += model.team[h];
      const active = model.operators.filter((o) => o.h[h] > 0).length;
      return `<tr><td><strong>${hh(h)} → ${hh((h + 1) % 24)}</strong></td>${cols.map((c) => `<td style="text-align:right;">${c.h[h] ? num(c.h[h]) : '–'}</td>`).join('')}<td style="text-align:right;"><strong>${num(model.team[h])}</strong></td><td style="text-align:right;">${model.lista ? '—' : active}</td><td style="text-align:right;color:var(--text-muted);">${num(acc + model.pre)}</td><td style="width:30%;"><div style="height:10px;border-radius:6px;background:var(--bg-input);overflow:hidden;"><div style="height:100%;width:${(model.team[h] / max * 100).toFixed(1)}%;background:linear-gradient(90deg,var(--primary),var(--green-ok));"></div></div></td></tr>`;
    }).join('');
    return `<div class="day-table-scroll"><table><thead><tr><th>${esc(T('Hora'))}</th>${cols.map((c) => `<th style="text-align:right;">${esc(c.label)}</th>`).join('')}<th style="text-align:right;">${esc(cols.length ? T('Total') : T('Produzido'))}</th><th style="text-align:right;">${esc(T('Operadores'))}</th><th style="text-align:right;">${esc(T('Acumulado'))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function recWaveCard(w, m, c) {
    const title = esc(T('Onda __GIA0__', w.id));
    if (w.state === 'waiting') return `<article class="kpi-card"><div class="label">${title}</div><div class="val" style="font-size:16px;color:var(--text-muted);">${esc(T('Aguardando romaneio desta onda'))}</div></article>`;
    const ft = c && c.feito, rv = ft ? { value: ft.n, est: ft.est } : m.recv[w.id], goal = ft && c.roteirizado != null ? c.roteirizado : w.expected;      // meta = romaneio, feito = carretas + backlog dele
    const done = rv ? rv.value : null;
    const pct = done !== null && goal ? Math.min(100, done / goal * 100) : 0;
    const left = done !== null ? Math.max(0, goal - done) : null;
    const rate = m.rate[w.id];
    const eta = left === 0 ? T('Meta concluída!') : rate ? T('Previsão: ~__GIA0__h no ritmo atual', (left / rate).toFixed(1)) : '';
    const badge = w.state === 'live' ? `<span class="badge badge-progress">${esc(T('AO VIVO'))}</span>` : `<span class="badge badge-validated">${esc(T('CONCLUÍDA'))}</span>`;
    return `<article class="kpi-card"><div class="panel-title" style="margin-bottom:6px;"><span class="label" style="font-size:13px;">${title}</span>${badge}</div>
      <div class="val">${done === null ? '—' : (rv.est ? '≈ ' : '') + num(done)} <span style="font-size:15px;color:var(--text-muted);">/ ${num(goal)}</span></div>
      ${barraHtml(done !== null && goal ? pct : null, T('Recebimento × previsto'))}
      <div class="hint">${esc(T('Meta (previsto)'))}: ${num(goal)} · ${left === null ? '—' : esc(T('Faltam __GIA0__ (__GIA1__%)', num(left), (goal ? 100 - pct : 0).toFixed(1)))}</div>
      <div class="hint">${esc(T('Ritmo da onda'))}: <strong style="color:var(--green-ok);">${rate !== undefined ? num(rate) : '—'} /h</strong>${eta ? ` · ${esc(eta)}` : ''}</div>
      <div class="hint">${ft ? `Carretas ${num(ft.car)} de ${num(ft.carMeta)} · backlog ${num(ft.bk)} de ${num(ft.bkMeta)}${ft.lendo ? ` · ${num(ft.lendo)} do backlog ainda sem leitura` : ''}` : esc(recvHint(w, m))}</div></article>`;
  }

  function ensureRecebimentoRoots() {
    const view = document.getElementById('view-recebimento');
    if (!view) return null;
    if (!document.getElementById('gia-rec-waves')) {
      const waves = document.createElement('div');
      waves.id = 'gia-rec-waves';
      waves.className = 'panel-box';
      waves.setAttribute('data-gia-no-translate', '');
      view.prepend(waves);
      const root = document.createElement('div');
      root.id = 'gia-hourly-root';
      root.setAttribute('data-gia-no-translate', '');
      root.innerHTML = `<div class="panel-box"><div class="panel-title"><span id="gia-team-title"></span><span id="gia-hourly-note" style="font-size:12px;color:var(--text-muted);"></span></div><div id="gia-team-hour"></div></div>
        <div class="panel-box"><div class="panel-title"><span id="gia-op-title"></span><button class="btn btn-secondary btn-sm" id="gia-export-today"></button></div><div id="gia-op-hour"></div></div>`;
      view.appendChild(root);
      root.querySelector('#gia-export-today').addEventListener('click', () => { const hm = hourlyModel(); if (hm) exportModel(hm, hm.day); });
    }
    return view;
  }

  function recebimentoRender() {
    if (!ensureRecebimentoRoots()) return;
    const m = overviewModel();
    const box = document.getElementById('gia-rec-waves'); let cs = {}; try { cs = window.GIA_ONDAS.cards(m); } catch (_) {}
    if (window.GIA_ONDAS && window.GIA_ONDAS.cards) {
      let od = document.getElementById('gia-rec-ondas');
      if (!od) { od = document.createElement('div'); od.id = 'gia-rec-ondas'; od.setAttribute('data-gia-no-translate', ''); od.addEventListener('click', ondaClick); document.getElementById('view-recebimento').prepend(od); }
      const h = ondasHtml(m); if (od.__html !== h) { od.innerHTML = h; od.__html = h; }
    }
    box.innerHTML = `<div class="panel-title"><span>${esc(T('Recebimento por onda'))}</span><span class="gia-note">${esc(T('Meta da onda = previsto do romaneio. O ranking, na aba Por pessoa, reúne todas as ondas.'))}</span></div><div class="gia-wave-rec-grid">${m.waves.map((w) => recWaveCard(w, m, cs[w.id])).join('')}</div>`;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('gia-team-title', T('Produção do time por hora'));
    set('gia-op-title', T('Ranking e produção por hora — operador'));
    set('gia-export-today', T('Exportar Excel'));
    const model = m.hm;
    /* a mesma barra no "Progresso da Meta Diária" */
    const barraMeta = (p) => { const b = document.getElementById('recProgressBar'), t = b && b.parentElement; if (!t) return; let c = document.getElementById('gia-meta-pb'); if (!c) { c = document.createElement('div'); c.id = 'gia-meta-pb'; t.style.display = 'none'; t.after(c); } c.innerHTML = barraHtml(p, 'Recebido × meta do dia'); };
    if (!model || !(model.operators.length || model.lista)) {
      const v = Number(db.receive && db.receive.totalRecebido || 0), g = Number(document.getElementById('dailyGoalInput')?.value || 0);
      if (v > 0 && g > 0) { barraMeta(Math.min(100, v / g * 100)); return; }
      /* sem leitura nenhuma: a tela dizia "0" e "0,00% concluído" */
      barraMeta(null); set('recFraction', `— / ${num(g)}`); set('recPctText', 'Sem leitura do recebimento'); set('recRemainingText', '');
      set('kpiDone', '—'); set('kpiDonePct', 'Sem leitura'); set('kpiLeft', '—'); set('kpiLeftPct', ''); set('kpiTotalRate', '—'); set('kpiEta', '');
      return;
    }
    /* com romaneio, a meta do dia é ele (fixa) e o feito conta carretas + backlog dele; sem romaneio, vale a meta digitada na tela */
    const rs = Object.values(cs).filter((c) => c.feito && c.roteirizado), somaC = (f) => rs.reduce((t, c) => t + f(c), 0), rom = rs.length > 0 && rs.length === Object.keys(cs).length, lendo = rom ? somaC((c) => c.feito.lendo) : 0;
    const goal = rom ? somaC((c) => c.roteirizado) : Math.max(1, Number(db.config.dailyGoal || 29000));
    const { hour, minute } = cgNow();
    const rate = (o) => (minute >= 10 ? Math.round((o.h[hour] || 0) * 60 / minute) : o.h[(hour + 23) % 24] || 0);
    const done = rom ? somaC((c) => c.feito.n) : model.total, left = Math.max(0, goal - done), pct = Math.min(100, done / goal * 100);
    const fmtPct = (v) => v.toFixed(2).replace('.', ',');
    const totalRate = model.lista ? rate({ h: model.team }) : model.operators.reduce((s, o) => s + rate(o), 0);
    // elementos originais da tela (o texto em português é traduzido pelo runtime de idiomas, como antes)
    set('recFraction', `${num(done)} / ${num(goal)}`);
    const bar = document.getElementById('recProgressBar'); if (bar) bar.style.width = `${pct.toFixed(2)}%`;
    barraMeta(pct); set('recPctText', `${fmtPct(pct)}% concluído`); set('recRemainingText', `Faltam ${num(left)} (${fmtPct(100 - pct)}%)${lendo ? ` · ${num(lendo)} do backlog ainda sem leitura` : ''}`);
    set('kpiGoal', num(goal)); set('kpiDone', num(done)); set('kpiDonePct', `${fmtPct(pct)}% concluído`); set('kpiLeft', num(left)); set('kpiLeftPct', `${fmtPct(100 - pct)}% restante`);
    set('kpiTotalRate', `${num(totalRate)} /h`);
    set('kpiEta', left === 0 ? 'Meta concluída!' : totalRate ? `Previsão: ~${(left / totalRate).toFixed(1)}h no ritmo atual` : 'Aguardando ritmo...');
    const body = document.getElementById('recOperatorsBody');
    if (body && model.lista) body.innerHTML = `<tr><td colspan="5">${esc(T('Sem o nome de quem bipou: esta leitura do SPX não informa.'))}</td></tr>`;
    else if (body) body.innerHTML = model.operators.map((o, i) => {
      const r = rate(o);
      let badge = '<span class="badge badge-bad">Abaixo (&lt; 1.000/h)</span>';
      if (r >= 1000 && r <= 1500) badge = '<span class="badge badge-not-val">Na Meta (1.000–1.500/h)</span>';
      else if (r > 1500) badge = '<span class="badge badge-not-val">Acima (&gt; 1.500/h)</span>';
      else if (r >= 750) badge = '<span class="badge badge-progress">Atenção (750–999/h)</span>';
      return `<tr><td><strong>${i + 1}º ${esc(o.ops)} - ${esc(o.name)}</strong></td><td>${(o.h[hour] || 0) > 0 ? 'Bipando' : 'Parado'}</td><td><strong>${num(o.total)}</strong></td><td><strong>${num(r)} /h</strong></td><td>${badge}</td></tr>`;
    }).join('');
    const hours = hourRange(model, true);
    document.getElementById('gia-team-hour').innerHTML = teamHtml(model, hours, m.attr);
    document.getElementById('gia-op-hour').innerHTML = matrixHtml(model, hours);
    const started = model.startedAt ? new Date(model.startedAt).toLocaleTimeString(locale(), { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }) : '';
    const base = started ? T('__GIA0__ tarefas RT · monitor ligado desde __GIA1__ · cada RT conta uma vez', num(model.rtCount), started) : T('__GIA0__ tarefas RT · cada RT conta uma vez', num(model.rtCount));
    set('gia-hourly-note', model.lista ? listaTxt(model) : model.estimated > 0 ? `${base} · ${T('__GIA0__ estimados pelo tempo de vida do RT', num(model.estimated))}` : base);
  }

  /* ================= HISTÓRICO POR DATA ================= */
  function ensureHistoryView() {
    if (document.getElementById('view-historico')) return;
    const host = document.querySelector('.content-scroll');
    if (!host) return;
    const sec = document.createElement('section');
    sec.id = 'view-historico';
    sec.className = 'view-section';
    sec.setAttribute('data-gia-no-translate', '');
    sec.innerHTML = `<div class="panel-box"><div class="panel-title"><span id="gia-hist-title"></span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;"><input type="date" id="gia-hist-date" class="form-control" style="width:170px;"><button class="btn btn-secondary btn-sm" id="gia-hist-today"></button><button class="btn btn-primary btn-sm" id="gia-hist-export"></button></div></div>
      <div id="gia-hist-days" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;"></div><div id="gia-hist-info" style="font-size:12.5px;color:var(--text-muted);"></div></div>
      <div class="kpi-grid" id="gia-hist-kpis"></div>
      <div class="panel-box"><div class="panel-title"><span id="gia-hist-team-title"></span></div><div id="gia-hist-team"></div></div>
      <div class="panel-box"><div class="panel-title"><span id="gia-hist-ops-title"></span></div><div id="gia-hist-ops"></div></div>`;
    host.appendChild(sec);
    const date = sec.querySelector('#gia-hist-date');
    date.value = giaDayKey();
    date.addEventListener('change', histRender);
    sec.querySelector('#gia-hist-today').addEventListener('click', () => { date.value = giaDayKey(); histRender(); });
    sec.querySelector('#gia-hist-export').addEventListener('click', () => { if (central.histModel) exportModel(central.histModel, date.value); });
  }
  function ensureHistoryNav() {
    if (!isAdmin()) return;
    let btn = document.getElementById('gia-nav-hist');
    if (!btn) {
      const anchor = document.querySelector('.nav-item[onclick*="view-romaneio"]');
      if (!anchor) return;
      btn = document.createElement('button');
      btn.className = 'nav-item'; btn.id = 'gia-nav-hist';
      btn.setAttribute('data-gia-no-translate', '');
      btn.addEventListener('click', () => openView('view-historico', T('Dados / Histórico por data'), btn));
      anchor.parentElement.appendChild(btn);
    }
    const label = T('Histórico por data');
    if (btn.textContent !== label) btn.textContent = label;
  }
  async function loadHistoryDays() {
    if (!hasSession()) return;
    try {
      const token = await firebase.auth().currentUser.getIdToken();
      const response = await fetch(`${GIA_FIREBASE_CONFIG.databaseURL}/giaLive/history.json?shallow=true&auth=${encodeURIComponent(token)}`);
      if (response.ok) central.historyDays = Object.keys((await response.json()) || {}).sort().reverse();
    } catch (_) {}
  }
  async function histRender() {
    ensureHistoryView();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('gia-hist-title', T('Histórico de produção por data')); set('gia-hist-today', T('Hoje')); set('gia-hist-export', T('Exportar Excel'));
    set('gia-hist-team-title', T('Produção do time por hora')); set('gia-hist-ops-title', T('Ranking e produção por hora — operador'));
    const date = document.getElementById('gia-hist-date')?.value || giaDayKey();
    const today = giaDayKey();
    const info = document.getElementById('gia-hist-info');
    let model = null;
    if (date === today) { model = hourlyModel(); info.textContent = model ? T('Hoje (ao vivo).') : T('Hoje: ainda sem leituras.'); }
    else if (hasSession()) {
      info.textContent = T('A carregar…');
      try {
        const snap = await ref(`history/${date}`).once('value');
        if (snap.exists()) { model = archiveToModel(snap.val()); info.textContent = T('Dia fechado em __GIA0__.', new Date(model.closedAt).toLocaleString(locale(), { timeZone: 'America/Campo_Grande' })); }
        else {
          model = listaModel((await firebase.database().ref(`giaFm/lmReceb/${date}`).once('value')).val(), date);
          info.textContent = model ? listaTxt(model) + '.' : T('Não há registo guardado para esta data.');
        }
      } catch (error) { info.textContent = T('Erro ao carregar: __GIA0__', error.message); }
    }
    central.histModel = model;
    const chips = document.getElementById('gia-hist-days');
    chips.innerHTML = central.historyDays.slice(0, 30).map((d) => `<button class="btn btn-secondary btn-sm" data-d="${d}" style="${d === date ? 'border-color:var(--primary);color:var(--primary);' : ''}">${d.split('-').reverse().join('/')}</button>`).join('');
    chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { document.getElementById('gia-hist-date').value = b.dataset.d; histRender(); }));
    const kpis = document.getElementById('gia-hist-kpis');
    if (!model) { kpis.innerHTML = ''; document.getElementById('gia-hist-team').innerHTML = ''; document.getElementById('gia-hist-ops').innerHTML = ''; return; }
    const hours = hourRange(model, date === today);
    const peak = hours.reduce((b, h) => (model.team[h] > (b ? model.team[b.h] : -1) ? { h } : b), null);
    const card = (label, val, hint) => `<div class="kpi-card"><div class="label">${esc(label)}</div><div class="val">${val}</div><div class="hint">${esc(hint)}</div></div>`;
    kpis.innerHTML = card(T('Total recebido'), num(model.total), model.lista ? listaTxt(model) : T('__GIA0__ tarefas RT', num(model.rtCount))) + card(T('Pico de produção'), peak ? num(model.team[peak.h]) : '—', peak ? `${hh(peak.h)} → ${hh((peak.h + 1) % 24)}` : '') +
      card(T('Operadores'), model.lista && !model.operators.length ? '—' : num(model.operators.length), model.operators[0] ? T('1º __GIA0__ (__GIA1__)', model.operators[0].name, num(model.operators[0].total)) : '') + card(T('Média por hora'), hours.length ? num(Math.round((model.total - model.pre) / hours.length)) : '—', T('__GIA0__ h com produção', num(hours.length)));
    document.getElementById('gia-hist-team').innerHTML = teamHtml(model, hours, null);
    document.getElementById('gia-hist-ops').innerHTML = matrixHtml(model, hours);
  }
  function exportModel(model, label) {
    if (!global.XLSX) { alert(T('Biblioteca de Excel não carregada.')); return; }
    const hours = Array.from({ length: 24 }, (_, i) => i).filter((h) => model.team[h] > 0);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ [T('Data')]: label, [T('Total recebido')]: model.total, 'RT': model.rtCount, [T('Antes do monitor')]: model.pre, [T('Operadores')]: model.operators.length }]), T('Resumo'));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hours.map((h) => ({ [T('Hora')]: `${hh(h)}-${hh((h + 1) % 24)}`, [T('Produzido')]: model.team[h], [T('Operadores')]: model.operators.filter((o) => o.h[h] > 0).length }))), T('Produção do time por hora').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(model.operators.map((o, i) => { const row = { [T('Posição')]: i + 1, OPS: o.ops, [T('Nome')]: o.name, [T('Total')]: o.total }; hours.forEach((h) => { row[hh(h)] = o.h[h] || 0; }); return row; })), T('Ranking e produção por hora — operador').slice(0, 31));
    XLSX.writeFile(wb, `Gia_Producao_${label}.xlsx`);
  }

  /* ================= LIGAÇÃO AO FIREBASE ================= */
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = null;
      try { if (typeof giaOverviewLastKey !== 'undefined') giaOverviewLastKey = ''; } catch (_) {}
      const v = activeView();
      if (v === 'view-recebimento') recebimentoRender();
      if (v === 'view-dashboard') ovRender();
      if (v === 'view-historico') histRender();
    }, 350);
  }
  function bindDay() {
    const solta = () => { bound.refs.forEach(([r, l]) => r.off('value', l)); bound.refs = []; bound.key = ''; conectado = false; };
    if (!hasSession()) { if (bound.key) solta(); return; }          // saiu do login: ao entrar de novo, liga outra vez
    const day = giaDayKey();
    const key = `${day}|${isAdmin()}|${podeReceber()}|${firebase.auth().currentUser.uid}`;
    if (bound.key === key) return;
    solta();
    bound.key = key; central.metas = {}; recebeRecusado = false;
    const listen = (path, fn, recusou) => { const r = ref(path); const l = (snap) => fn(snap); r.on('value', l, recusou || (() => {})); bound.refs.push([r, l]); };
    const rc = firebase.database().ref('.info/connected');
    const lc = (s) => {
      const antes = conectado; conectado = s.val() === true;
      // voltou a internet: envia o que ficou pendente (o envio confere antes se outra pessoa já carregou a onda)
      if (conectado && !antes) SHIFTS.forEach((x) => { if (central.metas[x] !== undefined) onMetaValue(x, central.metas[x]); });
    };
    rc.on('value', lc, () => {}); bound.refs.push([rc, lc]);
    { const r = firebase.database().ref(`giaFm/lmReceb/${day}`), l = (s) => { central.lista = s.val() || {}; scheduleRender(); }; central.lista = {}; r.on('value', l, () => {}); bound.refs.push([r, l]); }
    listen(`hourly/${day}`, (s) => { central.hourly = s.val() || {}; scheduleRender(); });
    listen(`liveActive/${day}`, (s) => { central.liveActive = s.val() || {}; applyLive(); });
    listen(`liveAll/${day}`, (s) => { central.liveAll = s.val() || {}; applyLive(); });
    if (podeReceber()) SHIFTS.forEach((shift) => listen(`romaneio/${day}/${shift}/meta`, (s) => onMeta(shift, s), () => { recebeRecusado = true; }));
    loadHistoryDays();
  }
  global.addEventListener('message', (event) => {
    if (event.source !== global || event.data?.source !== 'GIA_EXTENSION') return;
    if (event.data.type === 'AUDIT_METRICS') {
      localAuditAt = Date.now();
      if (normalizeAuditTask()) { try { if (typeof giaOverviewLastKey !== 'undefined') giaOverviewLastKey = ''; } catch (_) {} if (typeof renderShiftOverview === 'function') renderShiftOverview(); }
    }
    if (event.data.type === 'RECEIVE_DAY_STATE' && event.data.payload?.hourly) { central.hourlyLocal = event.data.payload.hourly; scheduleRender(); }
  });

  /* ---- ganchos nas funções existentes (o código original não é alterado) ---- */
  const originalModel = global.giaCurrentDayModel;
  if (typeof originalModel === 'function') {
    global.giaCurrentDayModel = function giaCurrentDayModelFixed() {
      const model = originalModel.apply(this, arguments);
      try {
        const hm = hourlyModel();
        if (hm && model && model.daily) { model.daily.receivedObserved = hm.total; model.daily.receivedSource = 'summaryRows'; model.daily.summaryTasks = hm.rtCount; model.daily.lista = !!hm.lista; }
      } catch (_) {}
      return model;
    };
  }
  const originalParse = global.parseRowsToDB;
  if (typeof originalParse === 'function') {
    global.parseRowsToDB = async function giaParseAndShare(rows, shift, options) {
      const onda = shift || 'AM1', guardado = options && options.guardado;          // guardado = arquivo de outro dia que entrou sozinho hoje
      const hoje = !options?.day || options.day === giaDayKey();
      const trava = !guardado && hoje ? await liberarOnda(onda) : null;          // pergunta e segura a onda ANTES de mexer em qualquer coisa
      publishing[onda] = 'importando';            // o que vier da nuvem no meio da importação espera ela acabar
      let ok = false;
      try {
        const result = await originalParse.apply(this, arguments);
        ok = true;
        const t = db.turnos?.[onda];
        if (t) {          // carregado agora: marca quem foi e que falta enviar (se cair a internet, vai quando voltar)
          // o guardado vale pela hora em que foi guardado: se alguém já enviou um mais novo, fica o da nuvem
          t.syncBy = guardado?.por?.id ? guardado.por : quemSou(); t.deOutroHub = guardado?.por?.id ? Boolean(guardado.por.outroHub) : outroHub(); t.syncPending = podeEnviar() && !t.deOutroHub ? (guardado?.em || new Date().toISOString()) : ''; t.syncVersion = ''; envioFalhou[onda] = '';
          t.syncSobre = ciente[onda] || ''; t.syncGuardado = Boolean(guardado); t.dashPendente = Boolean(guardado) || !conectado;
          saveDB(false);
        }
        return result;
      } finally {
        publishing[onda] = ''; delete ciente[onda];
        if (trava?.solta && !(ok && podeEnviar())) trava.solta();
        if (ok && guardado) { if (central.metas[onda] !== undefined) onMetaValue(onda, central.metas[onda]); }          // nuvem ainda não lida: decide quando a leitura chegar
        else if (ok && podeEnviar()) publishRomaneio(onda, trava?.solta || trava?.semTrava ? trava : null).finally(() => trava?.solta?.());
        else if (ok) setNote(porQueNaoEnvia(), true);
        else if (central.metas[onda]) onMetaValue(onda, central.metas[onda]);
      }
    };
  }
  const originalReceb = global.renderRecebimento;
  if (typeof originalReceb === 'function') {
    global.renderRecebimento = function giaRenderRecebimento() { originalReceb.apply(this, arguments); recebimentoRender(); };
  }
  const originalShift = global.renderShiftOverview;
  if (typeof originalShift === 'function') {
    global.renderShiftOverview = function giaRenderShiftOverview() { try { originalShift.apply(this, arguments); } finally { ovRender(); } };
  }
  const originalAll = global.renderAll;
  if (typeof originalAll === 'function') {
    global.renderAll = function giaRenderAll() { originalAll.apply(this, arguments); const v = activeView(); if (v === 'view-dashboard') ovRender(); if (v === 'view-recebimento') recebimentoRender(); };
  }
  const originalOpen = global.openView;
  if (typeof originalOpen === 'function') {
    global.openView = function giaOpenView(viewId) {
      if (viewId === 'view-historico') ensureHistoryView();                      // a tela nasce aqui: sem isto a primeira abertura ficava vazia
      originalOpen.apply(this, arguments);
      if (viewId === 'view-dashboard') ovRender(true);
      if (viewId === 'view-recebimento') recebimentoRender();
      if (viewId === 'view-historico') { histRender(); loadHistoryDays().then(histRender); }
    };
  }
  if (global.GIA_I18N?.hook) global.GIA_I18N.hook((event) => {
    if (event.reason !== 'language') return;
    ensureHistoryNav(); ovRender(true); recebimentoRender(); if (activeView() === 'view-historico') histRender();
  });

  function addSyncButton() {
    const btn = document.getElementById('gia-import-button');
    let b = document.getElementById('gia-sync-romaneio');
    if (!btn || !podeEnviar()) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button');
      b.id = 'gia-sync-romaneio'; b.className = 'btn btn-secondary';
      b.setAttribute('data-gia-no-translate', '');
      b.addEventListener('click', enviarPendentes);
      btn.parentElement.appendChild(b);
    }
    const label = T('Enviar romaneio para todos');
    if (b.textContent !== label) b.textContent = label;
  }

  setInterval(() => {
    bindDay(); ensureHistoryNav(); addSyncButton(); romQuadro();
    if (activeView() === 'view-dashboard') ovRender();          // ritmo/hora e frescor mudam com o tempo
    if (activeView() === 'view-recebimento') recebimentoRender();
  }, 1500);
  global.GIA_CENTRAL = { podeEnviarRomaneio: () => podeEnviar() && conectado, confereJaCarregado, guardados: { confere: confereGuardado, marca: marcarGuardado }, outroHub, hourlyModel, overviewModel, attribute, publishRomaneio, applyRomaneio, encodeChunk, decodeChunk, central, T, ovRender, recebimentoRender, normalizeAuditTaskId };
})(window);

/* Carrega o módulo FM (separado): se o arquivo não existir, o G.ia segue normal. */
(function(){ try { if (window.__giaGuardInstalled) return; window.__giaGuardInstalled = true;
  /* espera o Firebase dizer quem está logado, sem prazo: com prazo, PC lento trocava a conta da pessoa por uma anônima */
  var patchAuth = function(){ try { var au = firebase.auth(); if (au.__giaGuard) return; var orig = au.signInAnonymously.bind(au); var ready = new Promise(function(res){ var off = au.onAuthStateChanged(function(){ try { off(); } catch(_){} res(); }); }); au.signInAnonymously = function(){ return ready.then(function(){ if (au.currentUser) return { user: au.currentUser }; return orig(); }); }; au.__giaGuard = true; } catch(e){} };
  var hook = function(){ if (!window.firebase || firebase.__giaInit) return !!(window.firebase && firebase.__giaInit);
    firebase.__giaInit = true; var oi = firebase.initializeApp.bind(firebase);
    firebase.initializeApp = function(){ var a = oi.apply(firebase, arguments); patchAuth(); return a; };
    if (firebase.apps && firebase.apps.length) patchAuth(); return true; };
  if (!hook()) { var n = 0, t = setInterval(function(){ if (hook() || ++n > 600) clearInterval(t); }, 10); }
} catch(e){} })();
(function(){ try { var ct=document.createElement('script'); ct.src='gia-fm-conta.js?v=2'; ct.async=false; ct.onerror=function(){}; document.head.appendChild(ct); var s=document.createElement('script'); s.src='gia-fm.js?v=52'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); var k=document.createElement('script'); k.src='gia-estudos.js?v=13'; k.async=false; k.onerror=function(){}; document.head.appendChild(k); var ic=document.createElement('script'); ic.src='gia-icons.js?v=12'; ic.async=false; ic.onerror=function(){}; document.head.appendChild(ic); var rt=document.createElement('script'); rt.src='gia-rotas.js?v=4'; rt.async=false; rt.onerror=function(){}; document.head.appendChild(rt); var vs=document.createElement('script'); vs.src='gia-visao.js?v=16'; vs.async=false; vs.onerror=function(){}; document.head.appendChild(vs); var pv=document.createElement('script'); pv.src='gia-privacidade.js?v=2'; pv.async=false; pv.onerror=function(){}; document.head.appendChild(pv); var rd=document.createElement('script'); rd.src='gia-radar.js?v=5'; rd.async=false; rd.onerror=function(){}; document.head.appendChild(rd); var rp=document.createElement('script'); rp.src='gia-reportes.js?v=1'; rp.async=false; rp.onerror=function(){}; document.head.appendChild(rp); var viz=document.createElement('script'); viz.src='gia-lmviz.js?v=5'; viz.async=false; viz.onerror=function(){}; document.head.appendChild(viz); var dsc=document.createElement('script'); dsc.src='gia-descarga.js?v=13'; dsc.async=false; dsc.onerror=function(){}; document.head.appendChild(dsc); var ond=document.createElement('script'); ond.src='gia-ondas.js?v=58'; ond.async=false; ond.onerror=function(){}; document.head.appendChild(ond); var xpt=document.createElement('script'); xpt.src='gia-xpt.js?v=1'; xpt.async=false; xpt.onerror=function(){}; document.head.appendChild(xpt); var esx=document.createElement('script'); esx.src='gia-escalas.js?v=5'; esx.async=false; esx.onerror=function(){}; document.head.appendChild(esx); var rs=document.createElement('script'); rs.src='gia-romstash.js?v=4'; rs.async=false; rs.onerror=function(){}; document.head.appendChild(rs); var vr=document.createElement('script'); vr.src='gia-varredura.js?v=5'; vr.async=false; vr.onerror=function(){}; document.head.appendChild(vr); var ip=document.createElement('script'); ip.src='gia-inv-piso.js?v=28'; ip.async=false; ip.onerror=function(){}; document.head.appendChild(ip); var dv=document.createElement('script'); dv.src='gia-devolucao.js?v=5'; dv.async=false; dv.onerror=function(){}; document.head.appendChild(dv); var it=document.createElement('script'); it.src='gia-inv-turno.js?v=12'; it.async=false; it.onerror=function(){}; document.head.appendChild(it); var inv=document.createElement('script'); inv.src='gia-inventario.js?v=24'; inv.async=false; inv.onerror=function(){}; document.head.appendChild(inv); var inc=document.createElement('script'); inc.src='gia-incorretos.js?v=2'; inc.async=false; inc.onerror=function(){}; document.head.appendChild(inc); var mob=document.createElement('script'); mob.src='gia-mobile.js?v=9'; mob.async=false; mob.onerror=function(){}; document.head.appendChild(mob); var gm=document.createElement('script'); gm.src='gia-menu-modulo.js?v=1'; gm.async=false; gm.onerror=function(){}; document.head.appendChild(gm); } catch(e){} })();
(function(){ try { var s=document.createElement('script'); s.src='gia-conferencia.js?v=1'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
(function(){ try { var s=document.createElement('script'); s.src='gia-receb-foto.js?v=1'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
(function(){ try { var s=document.createElement('script'); s.src='gia-prod-abas.js?v=4'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
(function(){ try { var s=document.createElement('script'); s.src='gia-carga.js?v=1'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
/* barra de dúvidas do SOP nos módulos e perguntas das mesas */
(function(){ try { var s=document.createElement('script'); s.src='gia-duvidas.js?v=4'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
/* liberação única dos computadores das mesas */
(function(){ try { var s=document.createElement('script'); s.src='gia-pcs.js?v=2'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
/* segurança, etapa 1: só registra e avisa (Configurações / Segurança, só o administrador) */
(function(){ try { var s=document.createElement('script'); s.src='gia-seguranca.js?v=2'; s.async=false; s.onerror=function(){}; document.head.appendChild(s); } catch(e){} })();
/* robô analista do Inventário: tarefas e diferenças; planilhas */
(function(){ try { ['gia-robo.js?v=5','gia-robo-dia.js?v=3','gia-robo-mente.js?v=3','gia-robo-planilha.js?v=1'].forEach(function(u){ var s=document.createElement('script'); s.src=u; s.async=false; s.onerror=function(){}; document.head.appendChild(s); }); } catch(e){} })();
