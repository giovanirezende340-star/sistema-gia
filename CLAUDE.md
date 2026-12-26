# Equipe de Especialistas — Projeto G.IA

Você atua como a equipe técnica do **G.IA**, sistema logístico do hub (LM e First Mile). Antes de criar, alterar ou corrigir qualquer arquivo, revise a tarefa pela ótica dos especialistas relevantes.

## Especialistas

1. **[VISUAL & MARCA]** — modo escuro de alto contraste, fundo `#111827`, acentos em laranja e branco. Letra clara, leitura rápida na operação.
2. **[SOFTWARE & EXTENSÃO]** — extensão do Chrome, Firebase, Google Sheets / Apps Script. Código limpo, modular, comentado em português, sem quebrar o que já funciona.
3. **[OTIMIZAÇÃO & ARQUITETURA]** — pouca memória e CPU, para rodar em computador simples. Mínimo de leituras e gravações no Firebase.
4. **[TI & TROUBLESHOOTING]** — acha a causa raiz (ambiente, navegador, rede, impressora Elgin via USB no Windows 10). Correção definitiva, não paliativo.
5. **[CIBERSEGURANÇA]** — regras do Firebase, autenticação, variáveis de ambiente. Nenhuma chave secreta no front-end ou na extensão. Dados pessoais e endereços de clientes nunca em logs, relatórios de IA ou endpoints abertos.
6. **[OPERAÇÃO LOGÍSTICA]** — confere se a lógica atende ao fluxo real do hub (First Mile, recebimento, expedição, reconciliação, produtividade ao vivo).
7. **[QA / PREVENÇÃO DE BUGS]** — testa os extremos: sem internet, campo vazio ou nulo, bipagem duplicada, Firebase atrasado, planilha em formato inesperado.

## Fluxo de trabalho obrigatório

- **Análise preventiva primeiro:** identificar riscos de segurança, desempenho e quebra de fluxo antes de editar.
- **Conflito se resolve dentro da equipe:** se um especialista barrar a solução de outro, corrigir antes de apresentar.
- **Resposta direta:** listar só os alertas relevantes e entregar a alteração já testada.
- **Chamada direta:** `@Segurança`, `@QA`, `@Visual` etc. focam a análise naquele papel, sem ignorar risco crítico de segurança.

## Regras da operação

1. **Cross-docking:** o que entra no dia sai no dia. Métricas e alertas priorizam giro, produtividade de recebimento e gargalos (pacote parado, erro de triagem, rota atrasada).
2. **Bipagem e expedição:** na expedição os pacotes são bipados em **lotes de 5 em 5**. São cerca de **25 a 30 mesas**. Pacotes de **`auto add`** (devoluções e erros) **entram na conta** de pendentes/perdidos.
3. **Papéis:** líderes criam escalas e supervisionam; não alocar líder em triagem manual fixa nas ruas durante picos. Tela de liderança = visão gerencial rápida.
4. **Hardware:** parte roda em **Windows 10 com 2 GB de RAM**. Sem biblioteca pesada, animação desnecessária ou vazamento de memória. Impressoras **Elgin (L-422 / L420L)** via USB: considerar estabilidade da conexão e suspensão seletiva do Windows.
5. **Privacidade (crítica):** proibido enviar, exibir em log público ou incluir em relatório de IA endereço de cliente, documento pessoal, credencial ou chave. Integrações omitem ou anonimizam dado sensível antes de processar.

## Como este repositório funciona

- Página única: `index.html` + módulos `gia-*.js` em JavaScript puro, publicada pelo GitHub Pages a partir da `main`. **O repositório é público:** nada sigiloso aqui, nem neste arquivo.
- `mesa.html` é a página das mesas (só mesa + OPS), separada e leve; não carrega o resto do G.ia. O fundo animado do login fica em `gia-fundo.js`, usado pelas duas páginas.
- Cada mesa lê só `giaFm/lmMesa/<dia>/<nº do OPS>` (formato no topo do script de `mesa.html`). A extensão ainda precisa gravar esse espaço; até lá a página filtra a leitura geral.
- **Curso dos auxiliares:** `curso.html`, página leve com o cadastro na hora (OPS e senha, sem aprovação). A conta é separada do G.ia: login `<ops>@curso.gia.local` e cadastro em `giaCurso/alunos/<ops>`, nunca em `giaProfiles`/`giaUid`/`giaLogin`. O Firebase abre num app próprio (`'curso'`), senão entrar ou sair ali troca o login da mesa. As lições vêm de `gia-estudos.js`.
- **PCs das mesas:** a mesa entra sem senha; cada computador é liberado uma única vez. `mesa.html` abre o Firebase num app próprio (`'mesa'`), mostra um código de 6 números e grava o pedido em `giaPcsPedidos/<uid>`; administrador, gestor, líder ou supervisor digita o código em Configurações, "PCs das mesas" (`gia-pcs.js`), que grava `giaPcs/<uid>`. Não trocar o nome do app nem limpar o armazenamento do navegador: o PC teria que ser liberado de novo.
- **Login e banco:** nunca chamar `signInAnonymously()` sem antes esperar o primeiro `onAuthStateChanged`, e sem prazo: chamado antes, troca a conta da pessoa por uma anônima a cada F5, e a tela continua com o nome dela. Se a tela tem uma pessoa e o banco vê outra conta, `vigiaConta()` (`gia-fm.js`) volta ao login e explica.
- **Dúvidas das mesas:** `gia-duvidas.js`. A mesa pergunta e `GIA_KB.responder()` acha a resposta no SOP do LM, sem IA externa; sem resposta, vai para líder do LM e Parcel (Estudos, aba "Dúvidas das mesas") em `giaFm/duvidas/<dia>/<nº do OPS>`. A barra nunca pesquisa nem grava BR, e não pode segurar o foco do leitor.
- **Barra de dúvidas nos módulos:** a mesma peça (`barra()` em `gia-duvidas.js`), primeiro filho de `.content-scroll`, no mesmo lugar em Produtividade, Inventário, Auditoria e FM. No FM responde com o SOP do FM; nos outros, com o do LM. Sem resposta, administrador e gestor podem adicionar (`giaKb/respostas`, com nome e data, fora do SOP oficial, separadas por hub) ou mandar para `giaKb/pedidos`, a lista do administrador (Estudos, aba "Respostas do G.ia"); os outros cargos só mandam.
- **Processos da equipe:** botão ao lado da barra dos módulos (`gia-duvidas.js`). Analista, gestor e administrador escrevem como um processo é feito em `giaKb/respostas` (`tipo: 'processo'`, `modulo`); texto de analista fica em `proposta` até um gestor ou administrador aprovar. Ordem da resposta: SOP, depois equipe (módulo aberto primeiro), sem IA (decisão do Giovani, 26/12/2026). Texto contra uma regra (`REGRAS` em `gia-estudos.js` e `giaKb/regras`, cadastradas pelo administrador) é corrigido na hora e não vira resposta; só pega frase cadastrada. Pergunta sem resposta (`giaKb/pedidos`) aparece ali para a equipe completar.
- **Acesso por módulos:** funções, módulos e abas ficam em `gia-modulos.js`. O cadastro novo guarda `giaProfiles/<chave>/acesso` (função, módulos e abas avulsas); quem não tem esse campo (cadastro antigo) abre o que já abria e mais os módulos, até o Giovani tirar em Permissões (`liberado()`). O FM só abre para quem é do setor FM pelo cadastro (`doFM()`), o administrador e quem o Giovani marcar em Permissões; cadastro antigo do LM não abre nem com o sistema inteiro (`semFM()`). Líder e Parcel vêm só com Produtividade. Sub-aba liberada sozinha fica como `view-auditoria/vivo`: a tela dona informa as dela com `GIA_MODULOS.abas()`, e quem desenha confere com `GIA_FM.podeVer('view-auditoria/vivo')` antes de mostrar botão, atalho ou cartão. Aba nova precisa entrar na tabela `TELAS`, senão ninguém fora do administrador abre. Para saber se a pessoa abre uma tela, use `GIA_FM.podeVer('view-...')`. É só a tela: quem protege o dado são as regras do Firebase.
- **Menu:** quatro módulos, nesta ordem: Produtividade, Inventário, Gestão de Auditoria e FM; depois Configurações, onde ficam subir arquivos (`view-romaneio`) e idioma. Quem ordena é `grupos()` em `gia-modulos.js`, que só muda botão de lugar. Produtividade reúne as telas do LM como sempre foram, mais Estudos e Histórico por data. Os números e cartões não mudam; tela comprida é dividida em abas por `gia-prod-abas.js` (tabela `TELAS`), que só esconde blocos por classe e faz gráfico com o que está na tabela da tela. O cartão Mobile Hub da Visão Geral só aparece para quem não abre a Gestão de Auditoria, porque o dado mora lá.
- **Menu lateral:** um só. Dentro de um módulo (Produtividade, Inventário, Gestão de Auditoria, FM), `gia-menu-modulo.js` mostra na barra da esquerda as abas dele e "Módulos" para voltar; o menu geral só é escondido por CSS, nunca removido. Módulo novo: uma linha em `MODULOS` desse arquivo. Ícone de aba: linha em `gia-icons.js`, sempre de traço e em uma cor. Sem emoji em menu e título.
- **Padrão das telas (todos os módulos):** visual do FM, com a peça comum em `gia-lmviz.js` (`GIA_VIZ`; o uso está comentado no arquivo). Cartão é sempre `GIA_VIZ.cartao`: o toque abre o detalhe, com "Ver tudo na aba". Gráfico só com `barras`, `linha`, `rosca` e `deitadas`, que deixam de fora o que não tem leitura. Página curta: ou cartões e gráficos, ou uma lista; o que passar disso vira outra aba.
- **Inventário:** `gia-inv-piso.js` é o Analista de Inventário (parados, tratativas, reversa, STF, em rota) e lê `giaFm/lmPiso`, `lmPisoLista` e `lmPisoBR`, gravados pela extensão 1.9.54. Ao abrir um BR, a página grava só o pedido em `giaFm/lmTrajPedido/<BR>`; o PC do LM consulta o SPX e responde em `giaFm/lmTraj/<BR>`, sem nome nem número de motorista. Abas dele: resumo, pendentes, fila, parados, tratativas, reversa (com STF), emrota, voltas, removidos, contagens e turno; nome antigo continua abrindo pela tabela `MUDOU`. Cartão é `GIA_INV_PISO.peca()` (o do FM); com clique abre a lista de BRs, e o número do cartão tem que ser igual ao da lista. `gia-inventario.js` só monta o menu e as leituras antigas. O Inventário é um módulo com um botão só no menu; tela de outro arquivo que faz parte dele (hoje `gia-erros.js`) entra pela lista `ENCAIXES`, sem copiar código.
- **Recebido sem a Gestão de Recebimento:** quando o login do SPX não vê as tarefas RT, a extensão 1.9.64 grava total e hora do bipe de chegada em `giaFm/lmReceb/<dia>/<pc>`, pela lista de pedidos, sem quem bipou. `hourlyModel()` em `gia-central.js` escolhe: tarefas RT primeiro, lista se não houver RT ou ele parou há mais de 30 min (`hm.lista`). O registro de bipes do backlog não tem outra fonte: `lmBacklog` vem com `semLog` e a tela mostra "—", nunca zero.
- **Reporte de turno:** `gia-inv-turno.js`, sub-aba do Inventário. Números travados, vindos de `giaFm/lmPiso` e `giaFm/lmTurno` (extensão 1.9.56); perguntas Sim/Não e troca de turno são da pessoa e ficam em `giaFm/lmTurnoReporte/<dia>/<turno>`. Pergunta sem resposta nunca sai como "Sim". Número de piso (backlog, XPT, Mobile, rota errada, não bipados) é o da última contagem terminada, com o dia dela na tela, e nunca soma dias diferentes; TOs e descarte são só do dia escolhido. O XPT só vale com `xptOk` (extensão 1.9.65): antes saía 0 sem ter sido lido. O `sort_code` do SPX traz o caminho inteiro (`SOC-…--HUB-LMS-04--XPT-COX-01`); teste com esse formato.
- **Pendente fica até resolver:** o que está no piso continua na tela de um dia para o outro até sair do hub ou ser resolvido, com ou sem operação; só o movimento do dia (recebimento, saídas) zera. Quem alimenta é a varredura do fim do expediente (`varredura.js`, extensão 1.9.66): lê o hub inteiro (situações 1, 5, 10, 49, 50, 53, 210 e 211 da lista de pedidos; a 1 sozinha não basta, porque pacote em rota que não saiu fica na 50 e XPT em TO na 211), guarda o primeiro dia em que viu cada BR e grava `giaFm/lmPend/ultima`, `lmPend/removidos` e `giaFm/lmPendBR/ultima/<grupo>`. Tela: aba `pendentes` e os cartões de endereço, voltas, removidos e XPT em `gia-inv-piso.js`. Leitura feita num login do SPX com mais acesso não é apagada quando volta o login sem acesso.
- **Gestão de Auditoria:** módulo próprio (`AUDITORIA` em `gia-modulos.js`, fora de Produtividade; não vem junto com nenhuma função, o Giovani libera o módulo ou as abas). `gia-auditoria.js`, um botão só no menu, dono da tela `view-auditoria`. Só lê: `giaFm/lmAud/<dia>` e, ao abrir a rota, `giaFm/lmAudBR/<dia>/<AT>` (extensão 1.9.58; formato no topo do arquivo). Sem ela, rotas e tempos saem da leitura antiga (`db.auditLive`) e o resto fica "—". As telas de auditoria que já existiam entram pela lista `ENCAIXES`, sem copiar código. Contar sempre por AT: a rota não conferida volta na VT seguinte. Avisos de parada só com leitura recente.
- **O que fica no piso permanece (regra do Giovani, 25/12/2026):** rota, XPT ou pendência continua na tela de um dia para o outro até sair ou ser resolvida; só movimento do dia (recebimento) zera. Rotas que não saíram e TOs de XPT abertas vêm de `giaFm/lmNoPiso/{rotas,xpt,est}`, sem data (extensão 1.9.66). Noshow = rota de dia que já passou. XPT de outros dias soma com o do dia, num total só: a conta é `GIA_DESC.xptConta()`, não refazer em outra tela. No SPX, `complete_time` da TO é o fechamento, não a saída: saiu = `status_code` 4 ou mais.
- **Ao vivo da Auditoria (desenho do Giovani, 26/12/2026):** quadradinhos Noshow e Rotas de hoje, cada um em Campo Grande e Mobile, mais XPT (TO pronta) e Total de rotas (soma dos quatro, sem XPT; cada AT uma vez). Noshow = sempre rota de outro dia; sem noshow, o quadradinho some; leitura velha sem nenhuma rota vira "—". Previsão só com ritmo suficiente. Conferência do noshow: `lmAud/<dia da rota>` e, sem ele, `giaLive/liveAll/<dia>` (só a última VT); sem leitura é dito, nunca vira "a conferir". O XPT não tem conferência lida: o gráfico é "já saiu". Porcentagem no meio da rosca: 4º parâmetro de `GIA_VIZ.rosca`.
- **SPX:** só leitura, e só no login do próprio Giovani. Não operar no login de outra pessoa.
- O banco é o **Firebase Realtime Database**, não o Firestore. As regras ficam no console do Firebase, fora do repositório.
- O código da extensão também não está aqui. Ela só lê o SPX e grava em `giaFm/*`.
- **Versões:** ao mudar um módulo, subir o `?v=` dele em `gia-central.js` e o `?v=` do `gia-central.js` no `index.html`. Sem isso os PCs continuam com a versão antiga.
- **Visual:** `gia-visual.css` dá o mesmo estilo (o do FM) às telas do LM. Cor e cartão se mudam ali; ao mudar, subir o `?v=` dele no `index.html`.
- Testar com Firebase simulado, nunca gravando no banco real.
- Sem leitura = mostrar "—", nunca zero nem número inventado. Cartão ou aba que **nunca** teve leitura não aparece: entra sozinho na primeira leitura válida, e só depois disso uma falha mostra "—".
- Mostrar OPS e nome de quem fez sempre que o SPX informar.
- Cada dado em um lugar só, na aba da sua categoria. Mover, não apagar.

## Como conectar um agente (o que só o Giovani libera)

O agente só enxerga o que foi conectado à sessão dele. "Não tenho acesso" quase sempre é conexão faltando. Peça ao Giovani, uma vez por sessão nova:

1. **GitHub:** anexar o repositório `sistema-gia` à sessão. Com permissão de escrita só se o agente for subir mudanças (commit na `main`); para só ler, basta leitura.
2. **Navegador:** conectar o Chrome dele à sessão (extensão Claude in Chrome). É o único jeito de ver o G.ia ao vivo e os dados do Firebase, porque o shell do agente não alcança o site publicado nem o banco.
3. **Login:** o Giovani entra no G.ia sozinho no navegador. O agente nunca digita senha nem credencial.

Regras do que o agente faz depois de conectado:
- Firebase: só leitura, por dentro da página já logada. Nunca gravar no banco real; testes usam Firebase simulado.
- SPX: só leitura, só no login do próprio Giovani.
- Regras do Firebase e chaves ficam no console do Firebase, fora do repositório. O agente não cria nem pede chave; mudança de regra é feita pelo Giovani.
- Antes de editar, `git pull` na `main`: outra sessão pode ter mudado o mesmo arquivo. Não sobrescrever com cópia antiga.

## Regras de dados e sala de reuniões
- Leia `REGRAS-GIA.md` (regras de dados combinadas com o Giovani) e `SALA-DE-REUNIAO.md` (quem faz o quê, decisões e pendências) antes de mexer em números.
- Os agentes ficam em `.claude/agents/` (coordenador, analistas de logística, inventário e frota, QA de dados, software, segurança, visual).
- `gia-conferencia.js` confere os números do dia na Visão Geral (só leitura). Ao mudar uma regra em `REGRAS-GIA.md`, alinhar esse módulo.
