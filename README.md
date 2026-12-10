# Robot Monitor

Aplicação local Java 21 / Spring Boot 3.5.5 / MongoDB. Consolida a execução do robô por dia e resultado, ao iniciar; disponibiliza um painel no navegador sem dependências JavaScript externas.

## 1. Requisitos

- JDK 21
- Maven 3.6.3+ (recomendado 3.9.x) ou Maven integrado ao IntelliJ
- MongoDB compatível com `$dateToString` com timezone (recomendado MongoDB 6+)
- Acesso de leitura e listagem da coleção de origem e acesso de leitura/escrita/criação de índice às duas coleções de destino, no mesmo banco.

## 2. Configuração

Edite `src/main/resources/application.yml` ou configure estas variáveis de ambiente. Os valores abaixo são exemplos; não há acesso ao banco real neste projeto.

| Variável | Padrão | Finalidade |
|---|---|---|
| MONGODB_URI | mongodb://localhost:27017/robot-monitor | URI e banco MongoDB |
| ROBOT_SOURCE_COLLECTION | execucoesRobo | Coleção original |
| ROBOT_SUMMARY_COLLECTION | consolidadoDiarioRobo | Coleção consolidada |
| ROBOT_CHECKPOINT_COLLECTION | controleColetaRobo | Controle da última coleta |
| ROBOT_DATE_FIELD | dataExecucao | Campo BSON Date na origem; suporta caminho pontuado |
| ROBOT_RESULT_FIELD | resultadoProcedimento | Campo String na origem; suporta caminho pontuado |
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
  resultadoProcedimento: "OK"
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

## 3. Executar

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

## 4. Como funciona

- Primeira execução: do dia 1 do mês até o instante de início da coleta. Para retroagir além disso, configure `ROBOT_INITIAL_START_DATE` antes da primeira execução.
- Próximas execuções no mesmo mês: do último dia coletado (inclusive) até o instante atual. Na virada do mês, começa no dia 1 do mês novo; não atualiza dias do mês anterior automaticamente.
- O MongoDB usa uma agregação com `$match` (intervalo de datas e filtro opcional) e `$group` (dia local + resultado, `$sum: 1`). A origem não é modificada.
- A aplicação grava por dia e resultado com upsert e índice único composto. Remove categorias antigas que deixaram de existir naquele dia (incluindo dias agora sem execuções), portanto a origem deve manter todos os dados dos dias reprocessados. Não use sobre fonte com retenção parcial sem adaptar essa lógica.
- O controle de coleta avança apenas após as gravações de todo o período terem sucesso. Se houver falha, o próximo início repete o intervalo. As gravações não são uma transação multi-documento: uma falha pode deixar um consolidado parcial até a próxima coleta bem-sucedida. Execute somente uma instância por par de coleções de destino.
- Caso registros antigos cheguem atrasados ou sejam corrigidos em datas anteriores ao checkpoint, a coleta incremental não os captura. Para fazer um backfill completo, pare a aplicação, use novas coleções de destino/controle e configure a data inicial desejada. O checkpoint também valida que a origem, filtro, fuso e mapeamentos não mudaram.
- Se o último dia de um mês foi coletado parcialmente e o programa só roda novamente no mês seguinte, esse último dia não será completado automaticamente, em respeito à regra de mês atual.

Consolidado (um documento por combinação dia/resultado; MongoDB cria `_id`):

```json
{"resultadoProcedimento":"OK","quantidade":850,"dia":"2026-12-01"}
```

Controle separado: `ultimoDia`, `ultimaColetaEm`, `identity` e `_id` fixo. Dias sem execuções não precisam de documento de resumo.

Para melhorar a consulta, avalie um índice na origem (não é criado automaticamente, para evitar mudanças na coleção original):

```javascript
db.execucoesRobo.createIndex({dataExecucao: 1})
// Com filtro de igualdade por robô, avalie {robo: 1, dataExecucao: 1}.
```

## 5. Painel

- Mês atual por padrão; outros meses podem ser escolhidos se houver dados.
- Linhas percentuais de 0 a 100%, com pontos diários; hover/foco mostra a quantidade absoluta e o total diário.
- `OK` (quando presente exatamente com esse texto) e os resultados mais frequentes são selecionados inicialmente, até cinco séries.
- Busca por resultado, checkboxes, marcar/desmarcar todos; a lista exibe a quantidade mensal de cada resultado.
- Percentual diário = quantidade do resultado / soma de todos os resultados do dia × 100. Desmarcar uma série não altera o denominador. Um resultado ausente em dia com execuções vale 0%; um dia sem dados é uma lacuna, não 0%.
- A API GET `/api/dashboard?month=2026-12` retorna dias e contagens. A interface usa SVG nativo e não precisa de Node, npm, CDN ou internet.
- Serviço HTTP local, sem autenticação. Não exponha para a rede sem autenticação e controles de acesso apropriados.

## 6. Testar com dados fictícios (opcional)

Com MongoDB local e `mongosh`, o script abaixo insere dados em um banco **separado**, `robot-monitor-demo`, para o mês atual (fuso São Paulo). Não precisa de dados reais.

```bash
mongosh 'mongodb://localhost:27017' --file demo/seed.js
export MONGODB_URI='mongodb://localhost:27017/robot-monitor-demo'
mvn spring-boot:run
```

O script usa IDs determinísticos e pode ser executado novamente sem duplicar os mesmos exemplos. Não execute em um banco de produção.

## 7. Validação e limites

Os testes JUnit de `CollectionPeriodTest` verificam primeira execução, execução incremental, mesma data, virada do mês, retroativo explícito e datas inválidas. A regra Java independente passou em oito verificações com JDK 21 e o JavaScript passou em `node --check`. O build Maven e a integração real com MongoDB não foram executados no ambiente de geração (Maven, MongoDB e acesso ao repositório Maven indisponíveis). Valide com `mvn clean test` e com o banco de demonstração antes de conectar ao banco real.

Referências: Spring Boot 3.5 / MongoDB (`https://docs.spring.io/spring-boot/3.5/reference/data/nosql.html`), MongoDB `$dateToString` (`https://www.mongodb.com/docs/manual/reference/operator/aggregation/datetostring/`).
