const {test}=require('node:test');
const assert=require('node:assert/strict');
const {summarize,pointValue,dimensionOptions,zoomRange,axisStep}=require('../../main/resources/static/app.js');
const row=(dia,resultadoProcedimento,quantidade,produto='Fibra',tipoAtividade='Reparo',tipoAtendimento='Remoto')=>({dia,resultadoProcedimento,quantidade,produto,tipoAtividade,tipoAtendimento});
const rows=[row('01','TIMEOUT',5),row('01','OK',5),row('02','TIMEOUT',5),row('02','OK',995),row('02','TIMEOUT',3,'Móvel'),row('02','TIMEOUT',2,'Fibra','Instalação'),row('02','OK',20,'Fibra','Reparo','Presencial'),row('03','OK',10,'Móvel'),row('04','OK',1,null)];
test('constant count despite changing daily denominator',()=>{
 const {totals,globalTotals,byResult}=summarize(rows,{produto:'Fibra',tipoAtividade:'Reparo',tipoAtendimento:'Remoto'});
 const s=byResult.get('TIMEOUT').days;
 assert.equal(pointValue('01',s,totals,globalTotals,'count').value,5);
 assert.equal(pointValue('02',s,totals,globalTotals,'count').value,5);
 assert.equal(pointValue('01',s,totals,globalTotals,'percent').value,50);
 assert.equal(pointValue('02',s,totals,globalTotals,'percent').value,.5);
});
test('combined filters, rollup, zero vs no data',()=>{
 let x=summarize(rows,{});assert.equal(x.byResult.get('TIMEOUT').days.get('02'),10);
 x=summarize(rows,{produto:'Fibra',tipoAtividade:'Reparo',tipoAtendimento:'Remoto'});
 assert.equal(x.totals.get('02'),1000);
 assert.equal(pointValue('03',x.byResult.get('TIMEOUT').days,x.totals,x.globalTotals,'count').value,0);
 assert.equal(pointValue('03',x.byResult.get('TIMEOUT').days,x.totals,x.globalTotals,'percent'),null);
 assert.equal(pointValue('05',x.byResult.get('TIMEOUT').days,x.totals,x.globalTotals,'count'),null);
});
test('missing dimension distinct from empty string and all',()=>{
 assert.ok(dimensionOptions(rows,'produto').includes(null));
 assert.equal(summarize(rows,{produto:null}).totals.get('04'),1);
 assert.equal(summarize(rows,{produto:''}).totals.size,0);
});
test('zoom boundaries and integer scale',()=>{
 assert.deepEqual(zoomRange(31,0,30,.65),[6,25]);
 assert.deepEqual(zoomRange(31,29,30,.65),[29,30]);
 assert.deepEqual(zoomRange(31,29,30,10,1),[11,30]);
 assert.deepEqual(zoomRange(1,0,0,.65),[0,0]);
 assert.equal(axisStep(0),1);assert.equal(axisStep(15),5);
});
