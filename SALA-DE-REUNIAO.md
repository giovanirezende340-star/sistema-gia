# Sala de reuniões do G.ia

Aqui cada agente tem uma função, e as decisões ficam registradas. Quem chega (agente novo ou sessão nova) lê nesta ordem:
1. `CLAUDE.md` (equipe e regras da operação)
2. `REGRAS-GIA.md` (regras de dados, combinadas com o Giovani)
3. Este arquivo (quem faz o quê, decisões, pendências)

**Quem decide é o Giovani.** Agente propõe, Giovani aprova. Conflito entre agentes se resolve aqui antes de mexer no código.

## Agentes (definidos em `.claude/agents/`)
| Agente | Função |
|---|---|
| `gia-coordenador` | Lê tudo, divide o trabalho, junta as respostas, só entrega o que foi testado |
| `gia-analista-logistica` | Fluxo do hub: ondas, romaneio, recebimento, XPT/OFF, SLA, FIFO |
| `gia-analista-inventario` | Faltantes, acuracidade, idade, contagem cíclica, curva ABC |
| `gia-analista-frota` | Carretas: pátio, ETA, lacre, ocupação, pontualidade |
| `gia-qa-dados` | Confere números contra as regras e contra o SPX; procura erro e caso extremo |
| `gia-software` | Código do site e da extensão, Firebase, versões `?v=` |
| `gia-seguranca` | Chaves, regras do Firebase, dado pessoal, privacidade; revisa cada mudança antes de subir |
| `gia-revisor-regras` | Testa regra nova no emulador contra os fluxos de hoje (mesa, extensão, painéis) antes de o Giovani colar |
| `gia-visual` | Tela escura, leitura rápida, nada some da tela sem perguntar |

## Como trabalham juntos
- O coordenador abre a pauta com o pedido do Giovani e chama os agentes que importam.
- Cada agente responde só pela sua função, com número e fonte. Sem fonte = "—".
- QA e Segurança têm poder de barrar. Barrou, corrige antes de entregar.
- Antes de editar: `git pull` na `main`. Outra sessão pode ter mudado o arquivo.
- O que foi decidido vai para o registro abaixo.

## Registro de decisões
- 23/12/2026 — Recebido da onda conta só as carretas; backlog não soma. Roteirizado já inclui backlog.
- 23/12/2026 — Cada onda é individual; número não se mistura nem some.
- 23/12/2026 — Coluna Pacotes por carreta volta ao Descarregamento; nada sai sem perguntar.
- 23/12/2026 — OFF não sai no domingo (nem AM nem PM). XPT e OFF nunca se misturam.
- 23/12/2026 — Hora de corte do OFF = início do PM, cerca de 6h00–6h30 (usar o início real do PM).
- 23/12/2026 — Motor de conferência (`gia-conferencia.js`) implantado, só leitura.
- 01/01/2027 — Segurança por camadas, etapa 1 aprovada pelo Giovani: só registro e aviso (`gia-seguranca.js`), sem afetar as notificações das mesas. Bloqueio só na etapa 3, no que ele escolher.

## Pendências (precisam do Giovani)
- Código da extensão no repositório (ou pasta `extensao/`) para implantar a conferência horária e a saúde da extensão.
- Quais números comparar primeiro com o SPX na conferência horária.
