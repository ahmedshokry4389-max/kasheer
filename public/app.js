import {stamp,uid,day,project,total,lineTotal,stats} from './model.js'
import * as db from './storage.js'
import {art} from './art.js'
import {icons} from './icons.js'
const $=s=>document.querySelector(s)
const main=$('#main'), modal=$('#modal')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const icon=(name,size=20)=>icons[name].replace('<svg ',`<svg aria-hidden="true" style="width:${size}px;height:${size}px" `)
const money=n=>(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const cash=n=>`<bdi>${money(n)}</bdi> <small>ج.م</small>`
const qty=n=>Number((n/1000).toFixed(3))
const amount=n=>Math.round(Number(n)*100)
const short=id=>id.slice(0,8).toUpperCase()
const time=t=>new Date(t).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit'})
const today=()=>new Date().toLocaleDateString('ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long',year:'numeric'})
const daysAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return day(d)}
const inPeriod=(list,range)=>list.filter(r=>r.date>=daysAgo(range-1)&&r.date<=daysAgo(0))
const btn=(a,title,ico='',cls='btn',key='')=>`<button type="button" class="${cls}" data-a="${a}" data-id="${esc(key)}">${ico?icon(ico,18):''}${title}</button>`
const ib=(a,ico,title,id='')=>`<button type="button" title="${title}" aria-label="${title}" class="ib" data-a="${a}" data-id="${esc(id)}">${icon(ico,18)}</button>`
const empty=t=>`<div class="empty">${icon('package-open',30)}${t}</div>`
const pill=(t,c='blue')=>`<span class="pill ${c}">${t}</span>`
const field=(label,name,value='',type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" maxlength="100" ${attrs}></label>`
const number=(label,name,val=0,step='.01',min='0')=>field(label,name,val,'number',`min="${min}" step="${step}" required`)
const options=(list,value)=>list.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(value)?'selected':''}>${esc(t)}</option>`).join('')
const table=(heads,rows)=>rows.length?`<div class="scroll"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('لا توجد بيانات للعرض')
const nav={
 home:['الرئيسية','layout-dashboard'],sale:['المبيعات','shopping-cart'],buy:['المشتريات','shopping-bag'],stock:['المخزون','boxes'],accounts:['الحسابات','wallet'],customers:['العملاء','users'],suppliers:['الموردون','truck'],counts:['الجرد','clipboard-check'],reports:['التقارير','chart-column'],settings:['الإعدادات','settings'],help:['المساعدة','circle-help']}
const modules=[
 ['sale','المبيعات','الكاشير','green'],['buy','المشتريات','فواتير الشراء','orange'],['stock','المخزون','إدارة الأصناف','blue'],['accounts','الحسابات','الأرباح والمصروفات','purple'],
 ['customers','العملاء','حسابات العملاء','sky'],['suppliers','الموردون','حسابات الموردين','gold'],['counts','الجرد','مطابقة المخزون','teal'],['reports','التقارير','اليومية والشهرية','red']]
const types={sale:'بيع',buy:'شراء',count:'جرد',payment:'سداد',expense:'مصروف'}
const demo=db.mode==='demo'
let m,view='home',range=1,query='',category='',filter='',reportStart=daysAgo(29),reportEnd=daysAgo(0)
const carts={sale:[],buy:[]},parties={sale:'',buy:''}
const cart=()=>carts[view]
const isSale=()=>view==='sale'
const isPos=()=>['sale','buy'].includes(view)
const kind=()=>view==='suppliers'||view==='buy'?'supplier':'customer'
const personName=r=>esc(m.people.get(r.party)?.name||(r.type==='sale'?'عميل نقدي':r.type==='buy'?'شراء نقدي':r.name||m.goods.get(r.key)?.name||'—'))
let toastTimer
function toast(msg){
  $('#toast').textContent=msg
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3500)
}
function dialog(title,body,form='',save='حفظ'){
  modal.innerHTML=`<div class="dialogHead"><h2>${title}</h2>${ib('close','x','إغلاق')}</div>${form?`<form data-form="${form}">${body}<div class="actions">${btn('close','إلغاء','','btn ghost')}<button class="btn primary">${icon('check',17)}${save}</button></div></form>`:body}`
  if(!modal.open)modal.showModal()
}
function navItem(k){
  const [t,i]=nav[k]
  return btn('go',t+(k==='stock'&&m.low.length?`<em>${m.low.length}</em>`:''),i,'nav '+(view===k?'active':''),k)
}
function syncStatus(){
  const target=$('#connection')
  if(!target)return
  const linked=db.state.config
  const [label,symbol]=!linked?['وضع محلي','database']:db.status==='offline'?['بانتظار الاتصال','cloud-off']:db.status==='online'?['متصل بالخادم','cloud-check']:['جاري المزامنة','refresh-cw']
  target.innerHTML=`${icon(symbol,21)}<div><strong>${label}</strong><small>${linked?(db.pending()?db.pending()+' حركة معلّقة':'تم إرسال كل الحركات'):'البيانات على هذا الجهاز'}</small></div>${icon('chevron-left',14)}`
}
function layout(){
  $('#side').innerHTML=`<div class="brand"><img src="/mark.svg" alt=""><div><b>${esc(m.shop.name)}</b><small>نظام إدارة المتجر</small></div></div>
    <nav>${Object.keys(nav).slice(0,9).map(navItem).join('')}<hr>${navItem('settings')}${navItem('help')}</nav>
    <button id="connection" data-a="go" data-id="settings"></button>`
  $('#bar').innerHTML=`<button data-a="menu" class="ib hamburger" aria-label="القائمة">${icon('menu')}</button>
  <button class="searchbar" data-a="search">${icon('search',19)}<span>بحث عن صنف أو فاتورة...</span><kbd dir="ltr">Ctrl K</kbd></button>
  <div class="spacer"></div>${demo?btn('live','وضع تجريبي','monitor','demo'):''}
  <button class="bell ib" data-a="low" aria-label="تنبيهات المخزون">${icon('bell',22)}${m.low.length?'<i></i>':''}</button>
  <button class="user" data-a="go" data-id="settings"><span class="avatar">${esc(m.shop.owner[0])}</span><div><strong>${esc(m.shop.owner)}</strong><small>مدير المتجر</small></div>${icon('chevron-down',16)}</button>`
  syncStatus()
  document.title=m.shop.name+' | '+nav[view][0]
}
function heading(title,sub,actions=''){
  return `<div class="heading"><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="tools">${actions}</div></div>`
}
function period(){
  return `<label class="period">${icon('calendar-days',17)}<select id="range" aria-label="الفترة">${options([[1,'اليوم'],[7,'آخر ٧ أيام'],[30,'آخر ٣٠ يومًا']],range)}</select>${icon('chevron-down',14)}</label>`
}
function chart(key){
  const vals=Array.from({length:10},(_,i)=>stats(m.journal.filter(r=>r.date===daysAgo(9-i)))[key]/100)
  const min=Math.min(...vals),max=Math.max(...vals)
  const pts=vals.map((v,i)=>[i*10,31-(max===min?0:25*(v-min)/(max-min))])
  let d='M'+pts[0].join(' ')
  pts.slice(1).forEach(([x,y],i)=>{d+=' C'+(x-5)+' '+pts[i][1]+','+(x-5)+' '+y+','+x+' '+y})
  return `<svg class="chart" viewBox="0 0 90 38" aria-label="آخر عشرة أيام"><defs><linearGradient id="g${key}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${d}V38H0Z" fill="url(#g${key})"/><path d="${d}" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`
}
function metrics(rows,home=false){
 const sums=stats(rows)
 return `<div class="grid metrics">${[['sale','إجمالي المبيعات','shopping-cart','green'],['buy','إجمالي المشتريات','shopping-bag','blue'],['profit','صافي الربح','trending-up','purple'],home?['stock','عدد الأصناف','package','orange']:['expense','المصروفات','wallet','orange']].map(([key,title,i,c])=>`
 <div class="card metric ${c}"><div class="metricTop"><span class="badge">${icon(i,21)}</span>${title}</div>
 <div class="metricRow"><b>${key==='stock'?m.products.length:cash(sums[key])}</b>${home&&key!=='stock'?chart(key):''}</div>
 ${home&&key==='stock'?`<button class="warning" data-a="low">${m.low.length?icon('triangle-alert',14)+' '+'نواقص المخزون · '+m.low.length:'المخزون كافٍ'}</button>`:''}</div>`).join('')}</div>`
}
function panel(title,action,content,cls=''){
  return `<section class="card ${cls}"><div class="panelHead"><h2>${title}</h2>${action}</div>${content}</section>`
}
function home(){
  const rows=inPeriod(m.journal,range)
  return heading('لوحة التحكم',icon('calendar-days',16)+today(),period()+btn('go','فاتورة بيع جديدة','plus','btn primary','sale'))+
  metrics(rows,true)+`<div class="sectionTitle"><h2>الوصول السريع</h2></div>
  <div class="grid quick">${modules.map(([key,title,sub,color])=>`<button data-a="go" data-id="${key}" class="module ${color}">
  <div><strong>${title}</strong><small>${sub}</small><span>${icon('arrow-left',16)}</span></div>${art(key)}</button>`).join('')}</div>
  <div class="below">${panel('أحدث الفواتير',btn('go','عرض الكل','','link','reports'),invoiceTable(rows.filter(r=>r.lines).slice(0,5),true))}
  ${panel('تنبيهات المخزون '+pill(m.low.length,'red'),btn('low','عرض الكل','','link'),lowList(m.low.slice(0,4)))}</div>`
}
function lowList(list){
 return list.map(p=>`<button class="lowRow" data-a="edit" data-id="${esc(p.key)}"><span class="badge orange">${icon('package',18)}</span><strong>${esc(p.name)}</strong>${pill(qty(p.stock)+' '+esc(p.unit),p.stock<=0?'red':'orange')}</button>`).join('')||empty('لا توجد نواقص بالمخزون')
}
function invoiceTable(rows,compact=false){
 return table(['الرقم','النوع','البيان',compact?'الوقت':'التاريخ','الإجمالي',...(compact?[]:['المتبقي',''])],rows.map(r=>[
 btn('receipt','#'+esc(short(r.id)),'','link',r.id),pill(types[r.type],r.type==='sale'?'green':r.type==='buy'?'blue':'purple'),personName(r),compact?time(r.time):r.date,r.type==='count'?qty(r.after-r.before):cash(r.sum),...(compact?[]:[r.lines?cash(r.sum-r.paid):'—',ib('receipt','eye','التفاصيل',r.id)])]))
}
function finder(ph='بحث بالاسم أو الباركود'){
 return `<div class="finder">${icon('search',18)}<input id="query" placeholder="${ph}" value="${esc(query)}" autocomplete="off">${isPos()?icon('scan-barcode'):''}</div>`
}
const found=p=>(p.name+' '+(p.code||p.phone||'')).toLowerCase().includes(query.trim().toLowerCase())
const goods=()=>m.products.filter(p=>found(p)&&(!category||p.category===category))
function stockTable(){
 const count=view==='counts'
 return table(['الصنف','الباركود','القسم','الرصيد',...(count?['الحد الأدنى','']:['التكلفة','سعر البيع',''])],goods().filter(p=>filter!=='low'||p.stock<=p.min).map(p=>[esc(p.name),esc(p.code)||'—',esc(p.category),pill(qty(p.stock)+' '+esc(p.unit),p.stock<=p.min?'red':'green'),...(count?[qty(p.min),btn('count','تسوية','clipboard-check','link',p.key)]:[cash(p.cost),cash(p.price),ib('edit','pencil','تعديل',p.key)])]))
}
function stock(){
 const count=view==='counts'
 return heading(count?'جرد المخزون':'المخزون والأصناف',count?'سجّل الكمية الفعلية لمطابقة رصيد كل صنف':m.products.length+' صنف في المتجر',count?'':btn('edit','إضافة صنف','plus','btn primary'))+
 `<div class="card"><div class="pad tools">${finder()}<select id="filter">${options([['','كل الأصناف'],['low','مخزون منخفض']],filter)}</select></div><div id="results">${stockTable()}</div></div>`+
 (count?panel('آخر التسويات','',invoiceTable(m.journal.filter(r=>r.type==='count').slice(0,10))):'')
}
function peopleTable(){
 return table(['الاسم','الهاتف','الرصيد المستحق',''],m.parties.filter(p=>p.kind===kind()&&found(p)).map(p=>[btn('statement',esc(p.name),'','link',p.key),esc(p.phone)||'—',cash(p.balance),ib('party','pencil','تعديل',p.key)+(p.balance>0?btn('pay','سداد','','link',p.key):'')]))
}
function people(){
 return heading(nav[view][0],'اضغط على الاسم لعرض كشف الحساب',btn('party',kind()==='customer'?'إضافة عميل':'إضافة مورد','plus','btn primary'))+`<div class="card"><div class="pad">${finder('بحث بالاسم أو الهاتف')}</div><div id="results">${peopleTable()}</div></div>`
}
function reports(){
 const rows=m.journal.filter(r=>r.date>=reportStart&&r.date<=reportEnd)
 return heading('التقارير','حسب تاريخ تسجيل الحركة',btn('print','طباعة','printer','btn ghost'))+`<div class="tools dates">${field('من','from',reportStart,'date')}${field('إلى','to',reportEnd,'date')}</div>`+metrics(rows)+panel('سجل الحركات',`<select id="filter">${options([['','كل الحركات'],...Object.entries(types)],filter)}</select>`,invoiceTable(rows.filter(r=>!filter||r.type===filter)))
}
function accounts(){
 const rows=inPeriod(m.journal,range)
 const balance=k=>m.parties.filter(p=>p.kind===k).reduce((n,p)=>n+p.balance,0)
 return heading('الحسابات والأرباح','صافي الربح = المبيعات − تكلفة البضاعة المباعة − المصروفات',period()+btn('expense','تسجيل مصروف','plus','btn primary'))+metrics(rows)+
 `<div class="tools pad card">مستحقات على العملاء <b>${cash(balance('customer'))}</b> مستحقات للموردين <b>${cash(balance('supplier'))}</b></div>`+
 panel('المصروفات والسداد','',invoiceTable(rows.filter(r=>['payment','expense'].includes(r.type))))
}
function productList(){
 return goods().map(p=>`<button class="pick" data-a="add" data-id="${esc(p.key)}" ${isSale()&&p.stock<=0?'disabled':''}>
 <span>${esc(p.category)} ${icon('circle-plus',18)}</span><b>${esc(p.name)}</b><strong>${cash(isSale()?p.price:p.cost)}</strong><small>المتاح ${qty(p.stock)} ${esc(p.unit)}</small></button>`).join('')||empty('لا توجد أصناف مطابقة')
}
function basket(){
 const sale=isSale(),items=cart()
 return `<div class="panelHead"><h2>${sale?'فاتورة بيع':'فاتورة شراء'} ${pill(items.length)}</h2>${items.length?btn('clear','إفراغ','trash-2','link danger'):''}</div>
 <div class="pad tools"><select id="partySelect">${options([['',sale?'عميل نقدي':'شراء نقدي'],...m.parties.filter(p=>p.kind===kind()).map(p=>[p.key,p.name])],parties[view])}</select>${ib('party','plus',sale?'إضافة عميل':'إضافة مورد')}</div>
 <div class="lines">${items.map(l=>`<div class="line">
 <div><strong>${esc(l.name)}</strong>${ib('remove','trash-2','حذف',l.key)}</div>
 <div><div class="stepper">${ib('inc','plus','زيادة',l.key)}<input aria-label="الكمية" type="number" min=".001" step=".001" data-qty="${esc(l.key)}" value="${qty(l.qty)}">${ib('dec','minus','تقليل',l.key)}</div> ×
 <input aria-label="سعر الوحدة" type="number" step=".01" min="0" data-price="${esc(l.key)}" value="${l.price/100}"><b>${cash(lineTotal(l.price,l.qty))}</b></div></div>`).join('')||empty('اختر صنفًا لبدء الفاتورة')}</div>
 <div class="checkout"><div><strong>الإجمالي</strong><b>${cash(total(items))}</b></div>
 <button class="btn primary" data-a="checkout" ${items.length?'':'disabled'}>${icon('circle-check')}${sale?'إتمام البيع':'إتمام الشراء'}</button></div>`
}
function pos(){
 const cats=[...new Set(m.products.map(p=>p.category))]
 return heading(isSale()?'كاشير المبيعات':'تسجيل المشتريات','امسح الباركود أو اختر صنفًا من القائمة',btn('edit','إضافة صنف','plus','btn ghost'))+
 `<div class="pos"><div>${finder()}<div class="cats">${['',...cats].map(c=>btn('category',esc(c)||'الكل','','chip '+(c===category?'selected':''),c)).join('')}</div>
 <div id="results" class="picks">${productList()}</div></div><div class="card basket" id="basket">${basket()}</div></div>`
}
function addItem(key){
 const p=m.goods.get(key)
 const l=cart().find(i=>i.key===key)
 const next=(l?.qty||0)+1000
 if(isSale()&&next>p.stock&&l)throw Error('لا توجد كمية إضافية')
 if(isSale()&&p.stock<=0)throw Error('نفد المخزون')
 if(l)l.qty=next
 else cart().push({key,name:p.name,unit:p.unit,price:isSale()?p.price:p.cost,cost:p.cost,qty:isSale()?Math.min(1000,p.stock):1000})
 $('#basket').innerHTML=basket()
}
function editProduct(id){
 const p=m.goods.get(id)||{}
 dialog(id?'تعديل الصنف':'إضافة صنف',`<input type="hidden" name="id" value="${esc(id)}"><div class="fields">
 ${field('اسم الصنف','name',p.name,'text','required autofocus')+field('الباركود (اختياري)','code',p.code)}
 ${field('القسم','category',p.category||'بقالة','text','required list="categories"')}<datalist id="categories">${[...new Set(m.products.map(p=>p.category))].map(c=>`<option>${esc(c)}</option>`).join('')}</datalist>
 ${field('وحدة البيع','unit',p.unit||'قطعة','text','required list="units"')}<datalist id="units"><option>قطعة</option><option>كجم</option><option>لتر</option><option>كرتونة</option></datalist>
 ${number('تكلفة الوحدة','cost',(p.cost||0)/100)+number('سعر البيع','price',(p.price||0)/100)}
 ${id?'':number('رصيد أول المدة','open',0,'.001')}${number('حد التنبيه','min',qty(p.min??5000),'.001')}</div>`,'product')
}
function checkout(){
 const n=total(cart())
 dialog(isSale()?'تأكيد البيع':'تأكيد الشراء',`<h3>${personName({party:parties[view],type:view})}</h3><div class="total">الإجمالي <b>${cash(n)}</b></div>
 ${parties[view]?number('المبلغ المدفوع الآن','paid',n/100)+'<p class="hint">يُضاف المتبقي إلى الحساب.</p>':'<p>دفع نقدي بالكامل. لإتمام عملية آجلة اختر حسابًا من الفاتورة.</p>'}`,'invoice','تأكيد وحفظ')
}
function receipt(id){
 const r=m.journal.find(r=>r.id===id)
 dialog(types[r.type]+' #'+esc(short(id)),`<div class="receipt"><h2>${esc(m.shop.name)}</h2><p>${r.date} · ${time(r.time)} · ${personName(r)}</p>
 ${r.lines?table(['الصنف','الكمية','السعر','الإجمالي'],r.lines.map(l=>[esc(l.name),qty(l.qty)+' '+esc(l.unit),money(l.price),money(lineTotal(l.price,l.qty))]))+
 `<p>المدفوع ${cash(r.paid)} · المتبقي ${cash(r.sum-r.paid)}</p>`:''}
 ${r.type==='count'?`<p>الرصيد السابق ${qty(r.before)} · الفعلي ${qty(r.after)}</p>`:`<div class="total">الإجمالي <b>${cash(r.sum)}</b></div>`}</div>
 <div class="actions">${btn('print','طباعة','printer','btn primary')+btn('close','إغلاق','','btn ghost')}</div>`)
}
function settings(){
 const config=db.state.config
 return heading('إعدادات المتجر',demo?'أنت في نسخة التجربة. بياناتها مستقلة عن متجرك.':'بيانات المتجر والربط بين الأجهزة',demo?btn('live','بدء العمل الفعلي','store','btn primary'):btn('demo','فتح التجربة','','btn ghost'))+
 `<div class="settings">${panel('بيانات المتجر','',`<form data-form="shop" class="pad stack">
 ${field('اسم المتجر','name',m.shop.name,'text','required')+field('اسم المدير','owner',m.shop.owner,'text','required')}
 <button class="btn primary">حفظ البيانات</button></form>`)}
 ${panel('المزامنة بين الأجهزة',icon('cloud'),demo?'<p class="pad">المزامنة متاحة في وضع العمل الفعلي. لن تُرسل فواتير التجربة إلى الخادم.</p>':config?
 `<div class="pad stack"><bdi>${esc(config.url)}</bdi><span id="waiting">حركات في انتظار الإرسال — ${db.pending()}</span><div id="syncNote">${esc(db.error)}</div>${btn('sync','مزامنة الآن','refresh-cw','btn primary')+btn('unlink','فصل الجهاز','','btn ghost')}</div>`:
 `<form class="stack pad" data-form="link"><p>استخدم نفس الرابط والمفتاح على أجهزة المتجر الموثوقة. تتم المزامنة تلقائيًا والبرنامج مفتوح.</p>
 ${field('عنوان الخادم','url',location.origin,'url','required dir="ltr"')+field('مفتاح الربط','key','','password','required dir="ltr" autocomplete="off"')}
 <button class="btn primary">ربط هذا الجهاز</button></form>`)}
 ${panel('النسخ الاحتياطي',icon('database'),`<div class="pad stack"><p>البيانات محفوظة في هذا المتصفح. نزّل نسخة قبل مسح بيانات الموقع أو تغيير الجهاز. الاستعادة لمتجر فارغ فقط.</p>
 ${btn('backup','تنزيل نسخة احتياطية','download','btn ghost')}${!demo&&!db.state.events.length&&!config?'<label>استعادة نسخة<input type="file" accept=".json" id="restore"></label>':''}</div>`)}</div>`
}
function help(){
 return heading('المساعدة','دليل سريع لاستخدام البرنامج')+`<div class="card pad guide">
 <h2>بدء العمل</h2><p>افتح الإعدادات واختر بدء العمل الفعلي. سجّل اسم المتجر أو اربط جهازك بخادم المتجر قبل إدخال البيانات على جهاز إضافي.</p>
 <h2>الأصناف والبيع</h2><p>أضف الأصناف ورصيد البداية في المخزون. في الكاشير اكتب الباركود ثم اضغط Enter. عدّل الكمية أو سعر الوحدة داخل الفاتورة. للبيع بالآجل اختر عميلًا ثم سجّل المبلغ المدفوع عند التأكيد.</p>
 <h2>المشتريات والحسابات</h2><p>سعر الشراء الأخير هو تكلفة الوحدة للمبيعات الجديدة. اضغط على اسم العميل أو المورد لمراجعة الحركات. تُخصم المصروفات من الربح، وسداد الديون يغيّر الرصيد فقط.</p>
 <h2>العمل دون إنترنت</h2><p>افتح البرنامج مرة وأنت متصل على كل جهاز. بعد ربط الأجهزة اترك البرنامج مفتوحًا ليزامن الحركات كل ١٥ ثانية. راجع الأرصدة السالبة لو اتباعت نفس الكمية على جهازين، واستخدم الجرد لتصحيحها بعد المزامنة. عند تعديل بيانات الصنف على جهازين تسري آخر نسخة وصلت للخادم.</p>
 ${btn('go','فتح الإعدادات','settings','btn primary','settings')}</div>`
}
function render(){
 m=project(db.getEvents())
 layout()
 main.innerHTML=({home,sale:pos,buy:pos,stock,counts:stock,customers:people,suppliers:people,accounts,reports,settings,help})[view]()
}
function refresh(changed){
 if(changed){
   m=project(db.getEvents())
   const editing=main.contains(document.activeElement)&&document.activeElement.matches('input,select')
   if(!modal.open&&!editing)render()
   else if(isPos())$('#results').innerHTML=productList()
   else if(view==='stock'||view==='counts')$('#results').innerHTML=stockTable()
   else if(view==='customers'||view==='suppliers')$('#results').innerHTML=peopleTable()
 }
 syncStatus()
 if($('#waiting'))$('#waiting').textContent='حركات في انتظار الإرسال — '+db.pending()
 if($('#syncNote'))$('#syncNote').textContent=db.error||({online:'تمت المزامنة',offline:'بانتظار الاتصال',syncing:'جاري المزامنة'})[db.status]||''
}
function go(next,f=''){
 modal.close()
 document.body.classList.remove('open')
 view=next;query='';category='';filter=f
 render()
 window.scrollTo(0,0)
 if(isPos()&&innerWidth>850)$('#query').focus()
}
function globalResults(str){
 const q=str.trim().toLowerCase().replace(/^#/,'')
 const goods=m.products.filter(p=>(p.name+' '+p.code).toLowerCase().includes(q)).slice(0,6)
 const rows=m.journal.filter(r=>r.lines&&r.id.startsWith(q)).slice(0,5)
 return goods.map(p=>btn('edit',esc(p.name)+' · '+cash(p.price),'package','lowRow',p.key)).join('')+rows.map(r=>btn('receipt',types[r.type]+' #'+esc(short(r.id))+' · '+cash(r.sum),'receipt','lowRow',r.id)).join('')||empty('لا توجد نتائج')
}
function showError(e){
 const msg=e.message==='Failed to fetch'?'تعذّر الاتصال بالخادم. راجع العنوان والشبكة.':e.message
 if(modal.open){
  modal.querySelector('.error')?.remove()
  const el=document.createElement('p');el.className='error';el.textContent=msg;modal.append(el)
 }else toast(msg)
}
async function action(a,id){
 const p=m.goods.get(id),person=m.people.get(id)
 switch(a){
 case 'go':return go(id)
 case 'menu':return document.body.classList.toggle('open')
 case 'close':return modal.close()
 case 'print':return window.print()
 case 'low':return go('stock','low')
 case 'search':return dialog('البحث السريع',`<input id="global" autofocus placeholder="اسم الصنف أو الباركود أو رقم الفاتورة"><div id="matches">${globalResults('')}</div>`)
 case 'edit':return editProduct(id)
 case 'count':return dialog('جرد '+esc(p.name),`<input name="id" type="hidden" value="${esc(id)}"><input name="before" type="hidden" value="${p.stock}"><p>الرصيد المسجل ${qty(p.stock)} ${esc(p.unit)}</p>`+number('الكمية الفعلية','after',Math.max(0,qty(p.stock)),'.001'),'count','تسجيل الجرد')
 case 'party':return dialog((id?'تعديل ':'إضافة ')+(kind()==='customer'?'عميل':'مورد'),`<input type="hidden" name="id" value="${esc(id)}"><div class="stack">${field('الاسم','name',person?.name,'text','required autofocus')+field('رقم الهاتف','phone',person?.phone,'tel')}</div>`,'party')
 case 'pay':return dialog('سداد · '+esc(person.name),`<input type="hidden" name="id" value="${esc(id)}"><p>المستحق ${cash(person.balance)}</p>`+number('قيمة السداد','amount',person.balance/100,'.01','.01'),'pay')
 case 'statement':return dialog('كشف حساب · '+esc(person.name),`<p>الرصيد الحالي ${cash(person.balance)}</p>`+invoiceTable(m.journal.filter(r=>r.party===id)))
 case 'expense':return dialog('مصروف جديد',`<div class="stack">${field('البند','name','','text','required autofocus')+number('قيمة المصروف','amount','','.01','.01')}</div>`,'expense')
 case 'receipt':return receipt(id)
 case 'category':category=id;render();return
 case 'add':case 'inc':return addItem(id)
 case 'remove':case 'dec':{
  const l=cart().find(i=>i.key===id)
  if(a==='remove'||l.qty<=1000)cart().splice(cart().indexOf(l),1)
  else l.qty-=1000
  $('#basket').innerHTML=basket();return
 }
 case 'clear':if(confirm('إفراغ الفاتورة الحالية؟')){cart().length=0;$('#basket').innerHTML=basket()}return
 case 'checkout':return checkout()
 case 'live':return dialog('بدء العمل الفعلي','<p>هتفتح بيانات متجرك الحقيقي من غير أصناف التجربة. لو ده جهاز إضافي، اربطه بالخادم من الإعدادات قبل إضافة أي بيانات.</p>','live','فتح المتجر')
 case 'demo':return db.changeMode('demo')
 case 'sync':await db.sync(refresh);return
 case 'unlink':
  if(confirm('فصل المزامنة والإبقاء على بيانات المتجر بهذا الجهاز؟')){await db.update(s=>s.config=null);render()}
  return
 case 'backup':{
  const data={format:'baqala-1',mode:db.mode,storeId:db.state.storeId,events:db.getEvents()}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  a.download='baqala-'+db.mode+'-'+day(Date.now())+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  return
 }
 }
}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('[data-a]')
 if(el)action(el.dataset.a,el.dataset.id||'').catch(showError)
})
document.addEventListener('input',e=>{
 if(e.target.id==='query'){
  query=e.target.value
  $('#results').innerHTML=isPos()?productList():['stock','counts'].includes(view)?stockTable():peopleTable()
 }
 if(e.target.id==='global')$('#matches').innerHTML=globalResults(e.target.value)
})
document.addEventListener('change',async e=>{
 const el=e.target
 try{
  if(el.id==='range'){range=+el.value;render()}
  if(el.id==='filter'){filter=el.value;render()}
  if(el.name==='from'){reportStart=el.value;render()}
  if(el.name==='to'){reportEnd=el.value;render()}
  if(el.id==='partySelect')parties[view]=el.value
  if(el.id==='restore'&&el.files[0]){
   await db.restore(JSON.parse(await el.files[0].text()))
   render();toast('تمت استعادة البيانات')
  }
  if(el.dataset.qty||el.dataset.price){
   const key=el.dataset.qty||el.dataset.price,l=cart().find(i=>i.key===key)
   if(el.value===''||!el.validity.valid||+el.value>1e8)toast('قيمة غير صالحة')
   else if(el.dataset.price)l.price=amount(el.value)
   else if(isSale()&&Math.round(el.value*1000)>m.goods.get(key).stock)toast('الكمية أكبر من المخزون')
   else l.qty=Math.round(el.value*1000)
   
   
   el.value=el.dataset.price?l.price/100:qty(l.qty)
   el.closest('.line').querySelector('b').innerHTML=cash(lineTotal(l.price,l.qty))
   $('.checkout b').innerHTML=cash(total(cart()))
  }
 }catch(err){showError(err)}
})
document.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();if(!modal.open)action('search')}
 if(e.key==='Escape')document.body.classList.remove('open')
 if(e.key==='Enter'&&isPos()&&e.target.id==='query'){
  const matches=m.products.filter(p=>p.code&&p.code===query.trim())
  if(matches.length>1)return toast('الباركود مكرر بعد المزامنة. راجع الأصناف في المخزون.')
  const p=matches[0]||(goods().length===1&&query.trim()?goods()[0]:null)
  if(!p)return toast('لم يتم العثور على باركود مطابق')
  try{addItem(p.key);query='';e.target.value='';$('#results').innerHTML=productList()}catch(err){showError(err)}
 }
})
let saving=false
document.addEventListener('submit',async e=>{
 e.preventDefault()
 if(saving)return
 saving=true
 const form=e.target,d=Object.fromEntries(new FormData(form)),type=form.dataset.form
 const submit=form.querySelector('button:not([type="button"])')
 submit.disabled=true
 try{
  let event
  switch(type){
   case 'live':return db.changeMode('live')
   case 'shop':event=stamp('shop',{name:d.name.trim(),owner:d.owner.trim()});break
   case 'link':
    if(await db.link(d.url.trim(),d.key.trim())){render();await db.sync(refresh);toast(db.error||'تم ربط الجهاز')}
    return
   case 'expense':event=stamp('expense',{name:d.name.trim(),amount:amount(d.amount)});break
   case 'pay':event=stamp('payment',{party:d.id,amount:amount(d.amount)});break
   case 'party':event=stamp('party',{key:d.id||uid(),kind:kind(),name:d.name.trim(),phone:d.phone.trim()});break
   case 'product':event=stamp('product',{key:d.id||uid(),name:d.name.trim(),code:d.code.trim(),unit:d.unit.trim(),category:d.category.trim(),price:amount(d.price),cost:amount(d.cost),min:Math.round(d.min*1000),open:Math.round((d.open||0)*1000)});break
   case 'count':event=stamp('count',{key:d.id,before:+d.before,after:Math.round(d.after*1000)});break
   case 'invoice':{
    const lines=structuredClone(cart()),sum=total(lines)
    const paid=d.paid===undefined?sum:amount(d.paid)
    if(paid>sum)throw Error('المدفوع أكبر من الإجمالي')
    event=stamp(view,{lines,paid,party:parties[view]})
    break
   }
  }
  await db.add(event)
  modal.close()
  if(type==='party'&&isPos())parties[view]=event.key
  if(type==='invoice'){cart().length=0;parties[view]='';query='';category=''}
  render()
  if(type==='invoice')receipt(event.id)
  else toast('تم الحفظ')
  db.sync(refresh)
 }catch(err){showError(err)}finally{saving=false;submit.disabled=false}
})
try{
 await db.init()
 render()
 db.listen(refresh)
 if(!demo)navigator.storage?.persist?.().catch(()=>{})
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>toast('تعذّر تجهيز التشغيل دون اتصال'))
}catch(err){
 main.textContent='تعذّر فتح المتجر. استخدم متصفحًا حديثًا على localhost أو HTTPS مع تفعيل التخزين المحلي.'
 console.error(err)
}
