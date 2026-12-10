'use strict';
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
const colors = ['#16834a','#d44b45','#2769b0','#9a54b1','#b66a11','#15858f','#b23873','#5661c0','#6b7824','#755344'];
let data, totals, byResult, names = [], selected = new Set(), colorMap = new Map(), loadedMonth, requestId = 0;
const label = name => name === '' ? '(resultado vazio)' : name;
function color(name, i) { return name === 'OK' ? colors[0] : (i < colors.length-1 ? colors[i+1] : `hsl(${(i*137.508)%360} 62% 40%)`); }
function svg(tag, attrs = {}, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  if (text !== undefined) el.textContent = text;
  return el;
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
function draw() {
  if (!data) return;
  $('selectedCount').textContent = `${selected.size} de ${names.length} selecionados`;
  $('detail').textContent = '';
  const chart = $('chart'); chart.replaceChildren();
  const left=64, right=936, top=24, bottom=365;
  const x = i => data.days.length === 1 ? (left+right)/2 : left + i*(right-left)/(data.days.length-1);
  const y = p => bottom - p*(bottom-top)/100;
  for (let p=0; p<=100; p+=20) {
    chart.append(svg('line',{x1:left,y1:y(p),x2:right,y2:y(p),stroke:'#e0e6ee'}),svg('text',{x:left-10,y:y(p)+4,'text-anchor':'end'},`${p}%`));
  }
  data.days.forEach((day,i) => {
    chart.append(svg('text',{x:x(i),y:bottom+23,'text-anchor':'middle'},day.slice(8)));
  });
  chart.append(svg('text',{x:(left+right)/2,y:bottom+49,'text-anchor':'middle'},'Dia do mês'));
  if (!names.length || !selected.size) {
    chart.append(svg('text',{x:480,y:190,'text-anchor':'middle'},names.length ? 'Selecione um ou mais resultados.' : 'Nenhum dado consolidado no mês.')); return;
  }
  for (const name of names.filter(n => selected.has(n))) {
    const series = byResult.get(name).days, stroke=colorMap.get(name); let path='', previous=false; const points=[];
    data.days.forEach((day,i) => {
      const total=totals.get(day)||0;
      if (!total) {previous=false;return;}
      const count=series.get(day)||0, p=count/total*100;
      path += `${previous?'L':'M'}${x(i)},${y(p)} `; previous=true;
      points.push({day,count,total,p,x:x(i),y:y(p)});
    });
    chart.append(svg('path',{d:path,fill:'none',stroke,'stroke-width':2.3,'stroke-linejoin':'round'}));
    for (const point of points) {
      const text = `${point.day.split('-').reverse().join('/')} · ${label(name)}: ${percent.format(point.p)}% (${fmt.format(point.count)} de ${fmt.format(point.total)})`;
      const circle=svg('circle',{cx:point.x,cy:point.y,r:4,fill:stroke,stroke:'#fff','stroke-width':1,tabindex:0,class:'point','aria-label':text});
      circle.append(svg('title',{},text));
      circle.addEventListener('mouseenter',()=>{$('detail').textContent=text;});
      circle.addEventListener('focus',()=>{$('detail').textContent=text;});
      chart.append(circle);
    }
  }
}
async function load() {
  const id=++requestId, month=$('month').value;
  $('status').className='status'; $('status').textContent='Carregando consolidados…';
  try {
    const res=await fetch('/api/dashboard'+(month?'?month='+encodeURIComponent(month):''),{cache:'no-store'});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const next=await res.json(); if(id!==requestId)return;
    data=next; $('month').value=data.month; $('month').max=data.currentMonth;
    totals=new Map(); byResult=new Map();
    for(const row of data.rows) {
      const n=row.resultadoProcedimento, count=row.quantidade;
      totals.set(row.dia,(totals.get(row.dia)||0)+count);
      if(!byResult.has(n))byResult.set(n,{total:0,days:new Map()});
      const s=byResult.get(n);s.total+=count;s.days.set(row.dia,(s.days.get(row.dia)||0)+count);
    }
    names=[...byResult.keys()].sort((a,b)=>a==='OK'&&b!=='OK'?-1:b==='OK'&&a!=='OK'?1:byResult.get(b).total-byResult.get(a).total||a.localeCompare(b,'pt-BR'));
    if(loadedMonth!==data.month) selected=new Set(names.slice(0,5)); else selected=new Set(names.filter(n=>selected.has(n)));
    loadedMonth=data.month; colorMap=new Map(names.map((name,i)=>[name,color(name,i)]));
    $('total').textContent=fmt.format([...totals.values()].reduce((a,b)=>a+b,0));
    $('distinct').textContent=fmt.format(names.length);$('activeDays').textContent=fmt.format([...totals.values()].filter(n=>n>0).length);
    $('status').textContent=`Exibindo ${data.month.split('-').reverse().join('/')} · Dados do consolidado MongoDB${data.month===data.currentMonth?' · Dia atual parcial':''}`;
    renderFilters();draw();
  } catch(error) {if(id!==requestId)return;$('status').className='status error';$('status').textContent='Não foi possível carregar o painel: '+error.message+(loadedMonth?' (gráfico anterior mantido)':'');}
}
$('search').addEventListener('input',renderFilters);
$('all').addEventListener('click',()=>{selected=new Set(names);renderFilters();draw();});
$('none').addEventListener('click',()=>{selected.clear();renderFilters();draw();});
$('month').addEventListener('change',load);$('reload').addEventListener('click',load);load();
