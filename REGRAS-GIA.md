# Regras do G.ia — dados, não achismo

Combinadas com o Giovani em 23/12/2026. Valem para todo agente e para o código. Mudança de regra só com o OK dele.
Repositório público: nada sigiloso aqui.

## A. Princípios
1. **Ordem de confiança:** leitura real do SPX/BR → romaneio → cálculo com fórmula escrita → estimativa. Estimativa aparece como "≈", com a regra ao lado. Nunca como fato.
2. **Sem leitura = "—".** Nunca zero nem número inventado.
3. **Bloqueio do SPX:** só afirmar que bloqueia depois de testar. Registrar o teste. Se um caminho de leitura falhar, tentar outro (o SPX tem várias formas de consulta) antes de desistir.
4. **Nada some sem perguntar.** Mudança = mover ou acrescentar. Campos protegidos: pacotes, TOs, tempos, nome e OPS. Se for preciso tirar algo, perguntar antes e dizer o motivo.
5. **Mostrar OPS e nome** de quem fez, sempre que o SPX informar.

6a. **Um pacote conta uma vez, em qualquer total** (Giovani, 28/12/2026): "Todos os cards que a gente criou são números do romaneio, são números do site da SPX. O que não dá para fazer é somar um card com o outro, sabendo que o produto está em outro card. O G.ia tem que ser inteligente o suficiente para filtrar tudo, colocar tudo e não somar novamente tudo junto." Total que junta cartões, abas ou ondas conta BRs únicos. Duas leituras do mesmo piso (duas contagens, duas varreduras) não se somam: vale a mais nova. O que está fora do romaneio fica ao lado, nunca somado a ele. O que o hub tem a processar no dia é o roteirizado ("não é 42 mil, é 37.030").
6c. **Meta fixa do recebimento** (Giovani, 28/12/2026): a meta do dia é o romaneio carregado, do começo ao fim. O feito conta a mesma coisa (carretas + backlog do romaneio) e pode terminar abaixo ou acima. O XPT está dentro do total da carreta e fora do roteirizado: nunca somar por cima. A carreta é da produção do romaneio em que está, não do dia nem da hora da descarga.
6d. **Número grande do Recebimento** (31/12/2026): é a produção do dia, carretas com o XPT dentro + backlog do romaneio, nos dois lados da conta. O romaneio sem o XPT fica logo abaixo, no mesmo cartão. Falta o total de uma carreta: vale só o romaneio.
6b. **Varredura:** uma por dia, às 20:00, e quando o Giovani pedir pelo botão "Fazer varredura agora" (28/12/2026). Ela corrige os números do que está no hub; os cartões que vêm dela mostram a hora da varredura.

## B. Ondas (AM1, AM2, PM) são individuais
6. Romaneio, produção, recebimento, auditoria e descarga são separados por onda. O total do dia aparece ao lado, nunca no lugar.
7. Dado de uma onda não some ao terminar nem quando a próxima é carregada. Fica no histórico da onda.
8. A carreta pertence à onda pela **LH do romaneio**, que vale mais que o nome da viagem no SPX. Carreta de AM dentro do romaneio PM conta no PM.
9. Mesmo arquivo/mesmos números em duas ondas = erro grave.

## C. Romaneio, backlog e carreta
10. **Roteirizado já inclui o backlog.** Disponível = LH + backlog (tolerância 2).
11. **Recebido da onda = só o que veio nas carretas**, conferido pelos BR. Backlog **nunca** soma ao recebido (erro gravíssimo); o backlog é conferido à parte, no piso.
12. A carreta traz romaneio + XPT. Backlog não vem em carreta.
13. O que a carreta traz além do romaneio (total SPX − LH do romaneio) é XPT. Aos domingos e no sábado PM, é XPT + OFF.

## D. XPT e OFF
14. **XPT e OFF nunca se misturam.**
15. **OFF:** pacotes que não saem no fim de semana depois das 6h. **No domingo o OFF não sai nem no PM nem no AM.** **Hora de corte = a hora em que o PM começa, por volta das 6h00–6h30** (informado pelo Giovani em 23/12). O horário exato varia dentro dessa faixa: o G.ia usa o início real do PM, não um horário fixo.
16. Os roteirizados do PM que ficam no piso são identificáveis no SPX como **home** e **off**. Cálculo: **XPT = carreta − romaneio − (home + off no pool)**. Sem adivinhar.
17. XPT tem três números separados: **previsto** (cálculo), **no piso** (pacotes e TOs) e **expedido**. Resultado final ≠ o que está no piso. Se a soma das TOs não fecha com o número, mostrar a diferença e a causa.
18. Monitorar em tempo real, com **nome e OPS**: quem recebe e quem expede, saída do XPT, carregamento do caminhão do XPT e do Mobile, com média e previsto de tempo.
    - **O que fica no piso permanece** (25/12/2026): XPT, rota (noshow) ou pendência que sobra de um dia aparece no outro até sair ou ser resolvido. No XPT, o de outros dias soma com o do dia num total só; pode separar as partes. TO fechada (Packed) ainda é piso: só conta como expedida quando o SPX registra a saída.

## E. Conferência com o SPX
19. **A cada hora**, leitura direta do SPX (só leitura, só no login do próprio Giovani) comparada com o G.ia, para LM e FM. Diferença acima da tolerância = alerta; a conferência fica registrada. *(A extensão faz a leitura; depende do código dela, que não está neste repositório.)*

## F. Produtividade
20. Por onda e por processo: pacotes a processar (fila), pacotes feitos por auxiliar, tempo médio. Tempo acima do normal da hora = alerta, para investigar a causa.

## G. Extensão
21. Saudável e estável: batimento de saúde, versão, última leitura, erros. Falhou = "—" e aviso. Se um caminho de leitura está indisponível ou bloqueado, tenta outro. Aprende médias e ritmos todo dia.

## H. Regras de fora (só valem se funcionarem com dado real)
- **FIFO:** a carreta mais antiga no pátio descarrega primeiro; quebra da fila = alerta.
- **SLA:** o que entra no dia sai no dia; contagem regressiva por onda até o corte.
- **Curva ABC:** rotas, cidades e mesas por volume; as do grupo A (≈80%) com monitoramento mais apertado.
- **Inventário:** acuracidade (conferido ÷ total); idade dos faltantes (até 1 dia, 1 a 3, mais de 3); contagem cíclica pela ABC.
- **Frota:** pontualidade (ETA × chegada), tempo de pátio, tempo até abrir o lacre, ocupação (pacotes por carreta), atraso por origem.
- **Conferência tripla:** SPX × romaneio × bipado.
- **Previsão de término:** restante ÷ ritmo.
- **Idade do dado:** leitura com mais de 10 minutos aparece como "dado atrasado".

## Gravidade
- **Grave (✕):** misturar ondas, somar backlog ao recebido, número sem fonte, sumir campo protegido, mesmo arquivo em duas ondas.
- **Médio (⚠):** dado de outro dia, carreta sem total de pacotes, LH sem leitura.
- **Leve (i):** pátio parado, dado atrasado.

## O que já está no código
`gia-conferencia.js` (painel "Conferência do G.ia" na Visão Geral): G1 arquivo repetido em duas ondas · G2 LH em duas ondas · G3 disponível ≠ LH + backlog · G4 roteirizado × romaneio (>15%) · M1 dashboard de outro dia · M2 carreta sem total de pacotes · M3 LH sem leitura · M4 onda finalizada com carreta pendente · L1 pátio parado >2h.
`gia-fm-conta.js` (FM, aba "Conta das 3 etapas" e faixa no Modo TV): recebido × separado × em TO, hora a hora e por auxiliar. No fim do turno os três têm que bater; dois iguais mostram a etapa da diferença. "Em TO" não prova que subiu na carreta.
Conferência horária do FM (E): a extensão 1.9.49 relê o turno no SPX uma vez por hora e grava `giaFmDay/<estação>/<dia>/horas/<HH>`; a aba mostra hora conferida, não conferida e onde não bate.
**Ainda não feito:** conferência horária do LM (E), XPT previsto/piso/expedido por fórmula (D), tempos por processo (F), selo de saúde da extensão (G), regras de fora (H).
