// Dados fictícios em banco isolado; não use para produção.
const demoDb = db.getSiblingDB('robot-monitor-demo');
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit'
}).format(new Date());
const yearMonth = today.slice(0,7);
const dayNumber = Number(today.slice(8));
const labels = ['OK','TIMEOUT','FALHA_AUTENTICACAO','EQUIPAMENTO_INDISPONIVEL','ERRO_INESPERADO'];
const ops=[];
for(let day=1; day<=dayNumber; day++) {
  const date = `${yearMonth}-${String(day).padStart(2,'0')}`;
  const timestamp = new Date(`${date}T00:00:00-03:00`);
  const counts = [65+(day*7)%25,8+(day*3)%15,5+day%7,day%4,day%3];
  for (let j=0;j<labels.length;j++) for(let k=0;k<counts[j];k++) {
    const id=`demo-${date}-${j}-${k}`;
    ops.push({replaceOne:{filter:{_id:id},replacement:{_id:id,dataExecucao:timestamp,resultadoProcedimento:labels[j],produto:['Fibra','Móvel'][k%2],tipoAtividade:['Instalação','Reparo'][Math.floor(k/2)%2],tipoAtendimento:['Remoto','Presencial'][Math.floor(k/4)%2]},upsert:true}});
  }
}
if(ops.length) demoDb.execucoesRobo.bulkWrite(ops);
print(`Banco robot-monitor-demo: ${ops.length} execuções de demonstração.`);
