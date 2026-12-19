# Prompt — Rotas noshow (ficaram no piso) no G.ia

Indicador separado. Não faz parte das abas "Descarregamento" nem "XPT expedido".

Mostrar só 2 números no G.ia:
- **Rotas sem motorista** (vão ser expedidas no outro dia)
- **Pacotes parados nessas rotas**

**De onde vem:** SPX › Entrega › Atribuição de Entrega › aba **"Atribuição de motorista pendente"**.
- Filtrar: estação **5838** e **data de entrega = hoje**. Só ATs com Sentido **Entrega**.
- Rotas = quantidade de ATs da lista (ou o "Total" da aba com esses filtros).
- Pacotes = soma da coluna **"Número de Pedidos/TOs"**.
- Os horários da tela vêm em UTC: subtrair 4h para Campo Grande.
- Contar só **depois do fim da expedição do dia**, para não chamar de noshow uma rota que ainda vai sair.

**Endpoint:** ainda não capturado (deve ser POST). Capturar no **modo aprender**: abrir essa aba no PC do hub e clicar em **Procurar**. Depois de capturado, consultar a cada 2 minutos como as outras abas.

**Só leitura:** nunca usar Reatribuir, Atribuição em Lote nem Criar tarefa de atribuição.
