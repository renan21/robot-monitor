'use strict';
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
const colors = ['#16834a','#d44b45','#2769b0','#9a54b1','#b66a11','#15858f','#b23873','#5661c0','#6b7824','#755344'];
const dimensions = ['produto','tipoAtividade','tipoAtendimento'];
let data, totals, globalTotals, byResult, names = [], selected = new Set(), colorMap = new Map(), loadedMonth, requestId = 0;
let startIndex=0, endIndex=0;
const label = name => name === '' ? '(resultado vazio)' : name;
const dimensionLabel = value => value === null ? '(Sem informação)' : value === '' ? '(Vazio)' : value;
const dateLabel = day => day.split('-').reverse().join('/');
function color(name, i) { return name === 'OK' ? colors[0] : (i < colors.length-1 ? colors[i+1] : `hsl(${(i*137.508)%360} 62% 40%)`); }
function svg(tag, attrs = {}, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  if (text !== undefined) el.textContent = text;
  return el;
}
// JSON-encoded option values distinguish null, empty strings and actual text from "Todos".
function dimensionOptions(rows, key) {
  return [...new Set(rows.map(row=>row[key] ?? null))].sort((a,b)=>dimensionLabel(a).localeCompare(dimensionLabel(b),'pt-BR'));
}
function renderDimensions(reset) {
  for (const key of dimensions) {
    const select=$(key), previous=reset?'':select.value;
    select.replaceChildren(new Option('Todos',''));
    for(const value of dimensionOptions(data.rows,key)) select.add(new Option(dimensionLabel(value),JSON.stringify(value)));
    select.value=[...select.options].some(o=>o.value===previous)?previous:'';
  }
}
function summarize(rows, filters) {
  const totals=new Map(), globalTotals=new Map(), byResult=new Map();
  for(const row of rows) {
    const n=row.resultadoProcedimento, count=row.quantidade;
    globalTotals.set(row.dia,(globalTotals.get(row.dia)||0)+count);
    if(!dimensions.every(key=>!Object.hasOwn(filters,key)||(row[key]??null)===filters[key])) continue;
    totals.set(row.dia,(totals.get(row.dia)||0)+count);
    if(!byResult.has(n))byResult.set(n,{total:0,days:new Map()});
    const s=byResult.get(n);s.total+=count;s.days.set(row.dia,(s.days.get(row.dia)||0)+count);
  }
  return {totals,globalTotals,byResult};
}
function seriesNames(results) {
  return [...results.keys()].sort((a,b)=>a==='OK'&&b!=='OK'?-1:b==='OK'&&a!=='OK'?1:results.get(b).total-results.get(a).total||a.localeCompare(b,'pt-BR'));
}
function pointValue(day, series, totals, globalTotals, mode) {
  const total=totals.get(day)||0, count=series.get(day)||0;
  if(!(globalTotals.get(day)>0) || (mode==='percent'&&!total)) return null;
  return {count,total,p:total?count/total*100:null,value:mode==='percent'?count/total*100:count};
}
function applyDimensions(resetSelection=false) {
  if(!data)return;
  const filters={};
  for(const key of dimensions) if($(key).value!=='') filters[key]=JSON.parse($(key).value);
  ({totals,globalTotals,byResult}=summarize(data.rows,filters));
  names=seriesNames(byResult);
  if(resetSelection)selected=new Set(names.slice(0,5));
  $('total').textContent=fmt.format([...totals.values()].reduce((a,b)=>a+b,0));
  $('distinct').textContent=fmt.format(names.length);$('activeDays').textContent=fmt.format([...totals.values()].filter(n=>n>0).length);
  renderFilters();draw();
}
function renderFilters() {
  const filter = $('search').value.toLocaleLowerCase('pt-BR');
  $('filters').replaceChildren();
  for (const name of names.filter(n => label(n).toLocaleLowerCase('pt-BR').includes(filter))) {
    const row = document.createElement('label'); row.className = 'filter';
    const input = document.createElement('input'); input.type = 'checkbox'; input.checked = selected.has(name);
    input.addEventListener('change', () => { input.checked ? selected.add(name) : selected.delete(name); draw(); });
    const swatch = document.createElement('span'); swatch.className = 'swatch'; swatch.style.background = colorMap.get(name);
    const title = document.createElement('span'); title.className = 'filter-name'; title.textContent = label(name);
    const count = document.createElement('span'); count.className = 'filter-count'; count.textContent = fmt.format(byResult.get(name).total);
    row.append(input, swatch, title, count); $('filters').append(row);
  }
}
function zoomRange(length,start,end,factor,anchor=.5) {
  const oldSize=end-start+1, minSize=Math.min(2,length);
  const nextSize=Math.max(minSize,Math.min(length,factor<1?Math.floor(oldSize*factor):Math.ceil(oldSize*factor)));
  const nextStart=Math.max(0,Math.min(length-nextSize,Math.round(start+(oldSize-nextSize)*anchor)));
  return [nextStart,nextStart+nextSize-1];
}
function zoom(factor,anchor=.5) {
  if(!data)return;
  [startIndex,endIndex]=zoomRange(data.days.length,startIndex,endIndex,factor,anchor);draw();
}
function pan(direction) {
  if(!data)return;
  const size=endIndex-startIndex+1;
  startIndex=Math.max(0,Math.min(data.days.length-size,startIndex+direction*Math.max(1,Math.floor(size/3))));
  endIndex=startIndex+size-1;draw();
}
function axisStep(max) {
  const raw=Math.max(1,max/5), base=10**Math.floor(Math.log10(raw));
  return ([1,2,5,10].find(n=>n*base>=raw))*base;
}
function draw() {
  if (!data) return;
  const visible=names.filter(n=>selected.has(n)), days=data.days.slice(startIndex,endIndex+1), mode=$('metric').value;
  $('selectedCount').textContent = `${visible.length} de ${names.length} selecionados`;
  $('visibleRange').textContent=`${dateLabel(days[0])} – ${dateLabel(days.at(-1))}`;
  $('zoomIn').disabled=days.length<=2; $('zoomOut').disabled=days.length===data.days.length;
  $('panLeft').disabled=startIndex===0; $('panRight').disabled=endIndex===data.days.length-1;
  $('metricHint').textContent=mode==='count'?'Número de ocorrências por dia, sem divisão pelo volume de pedidos.':'Participação no total diário após os filtros de produto, atividade e atendimento.';
  $('detail').textContent = '';
  const chart = $('chart'); chart.replaceChildren();
  const left=82, right=936, top=24, bottom=365;
  const x = i => days.length === 1 ? (left+right)/2 : left + i*(right-left)/(days.length-1);
  let peak=0;
  const plotted=visible.map(name=>({name,points:days.map(day=>{
    const p=pointValue(day,byResult.get(name).days,totals,globalTotals,mode);
    if(p)peak=Math.max(peak,p.value);return p;
  })}));
  const manual=Number($('yMax').value), limited=Number.isFinite(manual)&&manual>=1&&Number.isInteger(manual);
  const step=mode==='percent'?20:axisStep(peak);
  const max=limited?(mode==='percent'?Math.min(100,manual):manual):mode==='percent'?100:Math.max(step,Math.ceil(peak/step)*step);
  const tick=limited?axisStep(max):step;
  const y = p => bottom - p*(bottom-top)/max;
  const ticks=[];for(let p=0;p<max;p+=tick)ticks.push(p);ticks.push(max);
  for (const p of ticks) {
    chart.append(svg('line',{x1:left,y1:y(p),x2:right,y2:y(p),stroke:'#e0e6ee'}),svg('text',{x:left-10,y:y(p)+4,'text-anchor':'end'},fmt.format(p)+(mode==='percent'?'%':'')));
  }
  days.forEach((day,i) => chart.append(svg('text',{x:x(i),y:bottom+23,'text-anchor':'middle'},day.slice(8))));
  chart.append(svg('text',{x:(left+right)/2,y:bottom+49,'text-anchor':'middle'},'Dia do mês'));
  if(limited&&peak>max)chart.append(svg('text',{x:right,y:15,'text-anchor':'end'},'Valores acima do limite Y estão recortados'));
  if (!visible.length) {
    chart.append(svg('text',{x:480,y:190,'text-anchor':'middle'},names.length ? 'Selecione um ou mais resultados.' : 'Nenhum resultado para os filtros selecionados.')); return;
  }
  const clip=svg('clipPath',{id:'plotClip'});clip.append(svg('rect',{x:left-5,y:top-1,width:right-left+10,height:bottom-top+6}));
  const defs=svg('defs');defs.append(clip);chart.append(defs);
  const lines=svg('g',{'clip-path':'url(#plotClip)'});chart.append(lines);
  for (const {name,points} of plotted) {
    const stroke=colorMap.get(name);let path='',previous=false;
    points.forEach((p,i)=>{if(!p){previous=false;return;}path+=`${previous?'L':'M'}${x(i)},${y(p.value)} `;previous=true;});
    lines.append(svg('path',{d:path,fill:'none',stroke,'stroke-width':2.3,'stroke-linejoin':'round'}));
    points.forEach((point,i)=>{
      if(!point||point.value>max)return;
      const text=`${dateLabel(days[i])} · ${label(name)}: ${fmt.format(point.count)} ocorrências · ${point.p===null?'percentual indisponível':percent.format(point.p)+'%'} · ${fmt.format(point.total)} pedidos no recorte`;
      const circle=svg('circle',{cx:x(i),cy:y(point.value),r:4,fill:stroke,stroke:'#fff','stroke-width':1,tabindex:0,class:'point','aria-label':text});
      circle.append(svg('title',{},text));
      circle.addEventListener('mouseenter',()=>{$('detail').textContent=text;});
      circle.addEventListener('focus',()=>{$('detail').textContent=text;});
      chart.append(circle);
    });
  }
  if(!plotted.some(s=>s.points.some(p=>p!==null)))chart.append(svg('text',{x:480,y:190,'text-anchor':'middle'},'Sem dados para o período e métrica selecionados.'));
}
async function load() {
  const id=++requestId, month=$('month').value;
  $('status').className='status'; $('status').textContent='Carregando consolidados…';
  try {
    const res=await fetch('/api/dashboard'+(month?'?month='+encodeURIComponent(month):''),{cache:'no-store'});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const next=await res.json(); if(id!==requestId)return;
    const changed=loadedMonth!==next.month, oldLength=data?.days.length, wasFull=!data||endIndex===oldLength-1&&startIndex===0;
    data=next; $('month').value=data.month; $('month').max=data.currentMonth;
    if(changed||wasFull){startIndex=0;endIndex=data.days.length-1;}else{endIndex=Math.min(endIndex,data.days.length-1);startIndex=Math.min(startIndex,endIndex);}
    if(changed)$('yMax').value='';
    loadedMonth=data.month;const allNames=seriesNames(summarize(data.rows,{}).byResult);
    colorMap=new Map(allNames.map((name,i)=>[name,color(name,i)]));
    selected=new Set([...selected].filter(n=>colorMap.has(n)));
    renderDimensions(changed);applyDimensions(changed);
    $('status').textContent=`Exibindo ${data.month.split('-').reverse().join('/')} · Dados do consolidado MongoDB v2${data.month===data.currentMonth?' · Dia atual parcial':''}`;
  } catch(error) {if(id!==requestId)return;$('status').className='status error';$('status').textContent='Não foi possível carregar o painel: '+error.message+(loadedMonth?' (gráfico anterior mantido)':'');if(loadedMonth)$('month').value=loadedMonth;}
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {summarize, pointValue, dimensionOptions, zoomRange, axisStep};
} else {
$('search').addEventListener('input',renderFilters);
$('all').addEventListener('click',()=>{for(const n of names)selected.add(n);renderFilters();draw();});
$('none').addEventListener('click',()=>{for(const n of names)selected.delete(n);renderFilters();draw();});
for(const key of dimensions)$(key).addEventListener('change',()=>applyDimensions());
$('clearDimensions').addEventListener('click',()=>{for(const key of dimensions)$(key).value='';applyDimensions();});
$('metric').addEventListener('change',()=>{$('yMax').value='';$('yMax').max=$('metric').value==='percent'?'100':'';draw();});
$('yMax').addEventListener('input',draw);
$('zoomIn').addEventListener('click',()=>zoom(.65));$('zoomOut').addEventListener('click',()=>zoom(1/.65));
$('panLeft').addEventListener('click',()=>pan(-1));$('panRight').addEventListener('click',()=>pan(1));
$('resetZoom').addEventListener('click',()=>{if(data){startIndex=0;endIndex=data.days.length-1;$('yMax').value='';draw();}});
$('chart').addEventListener('wheel',event=>{
  if(!data||!event.deltaY||event.ctrlKey||event.metaKey)return;
  if(event.deltaY>0&&endIndex-startIndex+1===data.days.length||event.deltaY<0&&endIndex-startIndex+1<=2)return;
  event.preventDefault();const bounds=$('chart').getBoundingClientRect();
  const anchor=Math.max(0,Math.min(1,((event.clientX-bounds.left)/bounds.width*960-82)/(936-82)));
  zoom(event.deltaY<0?.8:1.25,anchor);
},{passive:false});
$('month').addEventListener('change',load);$('reload').addEventListener('click',load);load();
}
