# Robot Monitor

Aplicação local Java 21 / Spring Boot 3.5.5 / MongoDB. Consolida a execução do robô por dia, resultado, produto, tipo de atividade e tipo de atendimento, ao iniciar; disponibiliza um painel no navegador sem dependências JavaScript externas.

## 1. Requisitos

- JDK 21
- Maven 3.6.3+ (recomendado 3.9.x) ou Maven integrado ao IntelliJ
- MongoDB compatível com `$dateToString` com timezone (recomendado MongoDB 6+)
- Acesso de leitura e listagem da coleção de origem e acesso de leitura/escrita/criação de índice às duas coleções de destino v2, no mesmo banco.

## 2. Configuração

Edite `src/main/resources/application.yml` ou configure estas variáveis de ambiente. Os valores abaixo são exemplos; não há acesso ao banco real neste projeto.

| Variável | Padrão | Finalidade |
|---|---|---|
| MONGODB_URI | mongodb://localhost:27017/robot-monitor | URI e banco MongoDB |
| ROBOT_SOURCE_COLLECTION | execucoesRobo | Coleção original |
| ROBOT_SUMMARY_COLLECTION | consolidadoDiarioRobo | Nome base; grava em `<nome>_v2` |
| ROBOT_CHECKPOINT_COLLECTION | controleColetaRobo | Nome base; grava em `<nome>_v2` |
| ROBOT_DATE_FIELD | dataExecucao | Campo BSON Date na origem; suporta caminho pontuado |
| ROBOT_RESULT_FIELD | resultadoProcedimento | Campo String na origem; suporta caminho pontuado |
| ROBOT_PRODUCT_FIELD | produto | Campo String ou null, suporta caminho pontuado |
| ROBOT_ACTIVITY_FIELD | tipoAtividade | Campo String ou null, suporta caminho pontuado |
| ROBOT_ATTENDANCE_FIELD | tipoAtendimento | Campo String ou null, suporta caminho pontuado |
| ROBOT_ZONE | America/Sao_Paulo | Fuso para delimitar dias |
| ROBOT_SOURCE_FILTER_JSON | vazio | Filtro adicional, por exemplo `{"robo":"meuRobo"}` |
| ROBOT_INITIAL_START_DATE | vazio | Data inicial opcional para primeira coleta, yyyy-MM-dd |
| ROBOT_MISSING_RESULT_LABEL | SEM_RESULTADO | Rótulo para valores nulos ou ausentes; escolha um valor reservado |
| PORT | 8080 | Porta HTTP local |

Premissas: um documento representa uma execução; o resultado é uma string escalar, a data é BSON Date, e a coleção contém apenas execuções pertinentes ou é filtrada por ROBOT_SOURCE_FILTER_JSON. Campos com datas em string, arrays de resultados ou múltiplas execuções por documento exigem adaptação. Confirme a data e o filtro antes de usar em produção. O campo `dia` do consolidado é uma string ISO yyyy-MM-dd, deliberadamente sem horário. Não grave outros tipos nessa coleção.

Exemplo de origem:

```javascript
{
  dataExecucao: ISODate("2026-12-01T13:30:00Z"),
  resultadoProcedimento: "OK",
  produto: "Fibra",
  tipoAtividade: "Reparo",
  tipoAtendimento: "Remoto"
}
```

Exemplo de configuração no Linux (ajuste os valores):

```bash
export MONGODB_URI='mongodb://localhost:27017/meuBanco'
export ROBOT_SOURCE_COLLECTION='historicoExecucoes'
export ROBOT_DATE_FIELD='dataExecucao'
export ROBOT_RESULT_FIELD='resultadoProcedimento'
# Opcional: export ROBOT_SOURCE_FILTER_JSON='{"robo":"meuRobo"}'
# Opcional: export ROBOT_INITIAL_START_DATE='2026-10-01'
mvn spring-boot:run
```

Windows PowerShell: use `$env:MONGODB_URI = 'mongodb://localhost:27017/meuBanco'`, e assim por diante. No IntelliJ, importe o `pom.xml`, selecione JDK 21, configure as variáveis em Run Configuration e execute `RobotMonitorApplication`.

## 3. Atualização da versão anterior (patch)

A versão 2 usa coleções independentes: por padrão `consolidadoDiarioRobo_v2` e `controleColetaRobo_v2`. Se você usa nomes personalizados, o sufixo `_v2` é acrescentado a ambos. Não altere o nome base para incluir o sufixo novamente. As coleções anteriores e a origem não são alteradas nem excluídas. Verifique que os novos nomes estão livres ou pertencem a esta versão, e que a conta Mongo tem permissão de criar/escrever/indexar nessas coleções.

No primeiro início da v2, sem checkpoint v2, será refeita a coleta desde o primeiro dia do mês atual (ou `ROBOT_INITIAL_START_DATE` se configurado). Para consultar meses antigos, configure essa variável antes da primeira execução v2, desde que os registros originais ainda estejam disponíveis. O painel v2 não usa o consolidado v1, pois ele não contém as dimensões necessárias. Depois do primeiro início, a regra incremental original continua valendo. Os campos ausentes ou nulos aparecem como `(Sem informação)`; valores vazios são distintos. Campos com arrays, objetos ou números exigem adaptação do mapeamento. Se as coleções v2 já tiverem sido usadas com outra configuração, escolha nomes base novos para refazer a carga.

## 4. Executar

```bash
mvn clean test
mvn spring-boot:run
```

Ou gere um JAR:

```bash
mvn clean package
java -jar target/robot-monitor-1.0.0.jar
```

Após aparecer `Coleta concluída` no log, abra http://localhost:8080. O servidor fica ativo até Ctrl+C. Reinicie o processo para executar nova coleta; o botão Atualizar painel apenas relê os dados consolidados, não dispara coleta. Não existe agendamento automático.

## 5. Como funciona

- Primeira execução: do dia 1 do mês até o instante de início da coleta. Para retroagir além disso, configure `ROBOT_INITIAL_START_DATE` antes da primeira execução.
- Próximas execuções no mesmo mês: do último dia coletado (inclusive) até o instante atual. Na virada do mês, começa no dia 1 do mês novo; não atualiza dias do mês anterior automaticamente.
- O MongoDB usa uma agregação com `$match` (intervalo de datas e filtro opcional) e `$group` (dia local + resultado + produto + tipoAtividade + tipoAtendimento, `$sum: 1`). A origem não é modificada.
- A aplicação grava por combinação completa de dia, resultado e dimensões com upsert e índice único composto. Remove categorias antigas que deixaram de existir naquele dia (incluindo dias agora sem execuções), portanto a origem deve manter todos os dados dos dias reprocessados. Não use sobre fonte com retenção parcial sem adaptar essa lógica.
- O controle de coleta avança apenas após as gravações de todo o período terem sucesso. Se houver falha, o próximo início repete o intervalo. As gravações não são uma transação multi-documento: uma falha pode deixar um consolidado parcial até a próxima coleta bem-sucedida. Execute somente uma instância por par de coleções de destino.
- Caso registros antigos cheguem atrasados ou sejam corrigidos em datas anteriores ao checkpoint, a coleta incremental não os captura. Para fazer um backfill completo, pare a aplicação, use novas coleções de destino/controle e configure a data inicial desejada. O checkpoint também valida que a origem, filtro, fuso e mapeamentos não mudaram.
- Se o último dia de um mês foi coletado parcialmente e o programa só roda novamente no mês seguinte, esse último dia não será completado automaticamente, em respeito à regra de mês atual.

Consolidado (um documento por combinação de dia, resultado e três dimensões; MongoDB cria `_id`):

```json
{"resultadoProcedimento":"OK","quantidade":850,"dia":"2026-12-01","produto":"Fibra","tipoAtividade":"Reparo","tipoAtendimento":"Remoto"}
```

Controle separado: `ultimoDia`, `ultimaColetaEm`, `identity` e `_id` fixo. Dias sem execuções não precisam de documento de resumo.

Para melhorar a consulta, avalie um índice na origem (não é criado automaticamente, para evitar mudanças na coleção original):

```javascript
db.execucoesRobo.createIndex({dataExecucao: 1})
// Com filtro de igualdade por robô, avalie {robo: 1, dataExecucao: 1}.
```

## 6. Painel

- Mês atual por padrão; outros meses podem ser escolhidos se houver dados.
- Quantidade absoluta por padrão, com escala Y automática conforme as séries e dias visíveis; percentual diário opcional. Hover/foco mostra quantidade, percentual e total diário filtrado.
- Filtros combináveis por produto, tipoAtividade e tipoAtendimento, com opções do mês e botão para limpar. Os indicadores e as séries são recalculados sobre o recorte.
- Zoom horizontal por roda do mouse ou botões, navegação por setas, limite Y manual opcional (valores acima do limite ficam recortados com aviso), e botão Restaurar zoom.
- `OK` (quando presente exatamente com esse texto) e os resultados mais frequentes são selecionados inicialmente, até cinco séries.
- Busca por resultado, checkboxes, marcar/desmarcar todos; a lista exibe a quantidade mensal de cada resultado.
- Percentual diário = quantidade do resultado / soma de todos os resultados do dia no recorte dimensional × 100. Desmarcar uma série não altera o denominador. Na métrica absoluta, um resultado ausente em dia com dados globais vale zero, inclusive quando nenhum pedido passou pelos filtros; na métrica percentual, um dia sem pedidos no recorte é uma lacuna. Dias sem dados globais são lacunas em ambas.
- A API GET `/api/dashboard?month=2026-12` retorna dias e contagens por combinação de dimensões. Os filtros são aplicados no navegador sobre o consolidado mensal; não consulta a origem a cada alteração. Em meses com muitas combinações distintas, pode ser necessário mover os filtros para o servidor. A interface usa SVG nativo e não precisa de Node, npm, CDN ou internet.
- Serviço HTTP local, sem autenticação. Não exponha para a rede sem autenticação e controles de acesso apropriados.

## 7. Testar com dados fictícios (opcional)

Com MongoDB local e `mongosh`, o script abaixo insere dados em um banco **separado**, `robot-monitor-demo`, para o mês atual (fuso São Paulo). Não precisa de dados reais.

```bash
mongosh 'mongodb://localhost:27017' --file demo/seed.js
export MONGODB_URI='mongodb://localhost:27017/robot-monitor-demo'
mvn spring-boot:run
```

O script usa IDs determinísticos e pode ser executado novamente sem duplicar os mesmos exemplos. Não execute em um banco de produção.

## 8. Validação e limites

Execute também `node --test src/test/js/dashboard.test.cjs` (Node 18+ apenas para os testes). Os testes cobrem contagem constante com volume variável, filtros combinados, valores nulos, zeros/lacunas e limites de zoom. A interface foi verificada em Chromium com resposta da API simulada. `RobotPropertiesTest` verifica o isolamento dos nomes v2 e colisões.

Os testes JUnit de `CollectionPeriodTest` verificam primeira execução, execução incremental, mesma data, virada do mês, retroativo explícito e datas inválidas. A regra Java independente passou em oito verificações com JDK 21 e o JavaScript passou em `node --check`. O build Maven e a integração real com MongoDB não foram executados no ambiente de geração (Maven, MongoDB e acesso ao repositório Maven indisponíveis). Valide com `mvn clean test` e com o banco de demonstração antes de conectar ao banco real.

Referências: Spring Boot 3.5 / MongoDB (`https://docs.spring.io/spring-boot/3.5/reference/data/nosql.html`), MongoDB `$dateToString` (`https://www.mongodb.com/docs/manual/reference/operator/aggregation/datetostring/`).
