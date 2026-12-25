import {valid,project,uid,stamp,total} from './model.js'
const database=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('baqala-v1',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('data')
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
function read(key){
  return new Promise((resolve,reject)=>{
    const r=database.transaction('data').objectStore('data').get(key)
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
}
function write(key,s){
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('data','readwrite',{durability:'strict'})
    tx.objectStore('data').put(s,key)
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error)
  })
}
function demo(){
  const s=[stamp('shop',{name:'بقالة الخير',owner:'أحمد'})]
  const products=[
    ['زيت عباد الشمس ١ لتر','زيوت',72,62,4],['سكر أبيض ١ كجم','بقالة',35,29,3],['لبن كامل الدسم','ألبان',46,38,7],
    ['أرز مصري ١ كجم','بقالة',38,30,120],['مكرونة ٤٠٠ جم','بقالة',19,15,94],['شاي ناعم ٢٥٠ جم','مشروبات',68,55,85],
    ['دقيق فاخر ١ كجم','بقالة',28,21,115],['جبنة بيضاء','ألبان',98,76,48],['مياه معدنية','مشروبات',10,7,200],
    ['عصير مانجو','مشروبات',24,19,145],['قهوة ١٠٠ جم','مشروبات',85,70,39],['زبادي','ألبان',12,9,65],
    ['تفاح أحمر','فاكهة',65,52,93],['موز بلدي','فاكهة',30,23,98],['عسل نحل','بقالة',145,110,70],['ملح طعام','بقالة',9,6,153]]
  const goods=products.map(([name,category,price,cost,open],i)=>stamp('product',{name,key:uid(),code:String(1001+i),unit:[7,12,13].includes(i)?'كجم':'قطعة',category,price:price*100,cost:cost*100,open:open*1000,min:10000}))
  const people=['محمد علي','منى حسن','محمود عادل','شركة النور','الأمان للتوزيع'].map((name,i)=>stamp('party',{name,key:uid(),phone:'',kind:i<3?'customer':'supplier'}))
  s.push(...goods,...people)
  for(let d=13;d>=0;d--){
    const time=Date.now()-d*86400000
    for(let j=0;j<10;j++){
      const buy=j===2||j===7,p=goods[3+(j*3+d*7)%13]
      const qty=1000*(buy?10+(d*7+j)%12:1+(j*2+d*3)%8)
      const lines=[{key:p.key,name:p.name,unit:p.unit,price:buy?p.cost:p.price,cost:p.cost,qty}]
      const party=buy?people[3+j%2].key:j%3===0?people[j%3+d%3].key:''
      s.push({...stamp(buy?'buy':'sale',{lines,party,paid:party&&j%4===3?0:total(lines)}),time:time-(10-j)*60000})
    }
  }
  return s
}
export let mode=localStorage.mode==='live'?'live':'demo'
const blank=()=>({events:[],cursor:0,storeId:'',config:null})
const channel=new BroadcastChannel('baqala')
export let state
export let status='local'
export let error=''
export const getEvents=()=>state.events
export const pending=()=>state.events.length-state.cursor
export async function init(){
  await navigator.locks.request('baqala',async()=>{
    state=await read(mode)
    if(!state){
      state=blank()
      if(mode==='demo')state.events=demo()
      await write(mode,state)
    }
  })
}
export function changeMode(next){
  localStorage.mode=next
  location.reload()
}
export async function update(fn){
  await navigator.locks.request('baqala',async()=>{
    const latest=await read(mode)
    fn(latest)
    await write(mode,latest)
    state=latest
  })
  channel.postMessage(mode)
}
export async function add(event){
  if(!valid(event))throw Error('راجع الحقول والقيم المدخلة')
  await update(s=>{
    const m=project(s.events)
    if(event.type==='sale'||event.type==='buy'){
      if(event.lines.some(l=>!m.goods.has(l.key)||event.type==='sale'&&l.qty>m.goods.get(l.key).stock))throw Error('الكمية المطلوبة أكبر من المخزون المتاح')
      if(event.party&&!m.people.has(event.party))throw Error('اختر الحساب من جديد')
    }
    if(event.type==='payment'&&event.amount>m.people.get(event.party).balance)throw Error('المبلغ أكبر من الرصيد')
    if(event.type==='product'&&event.code&&m.products.some(p=>p.code===event.code&&p.key!==event.key))throw Error('الباركود مستخدم بالفعل')
    if(event.type==='count'&&m.goods.get(event.key).stock!==event.before)throw Error('تغير الرصيد. افتح الجرد من جديد')
    s.events.push(event)
  })
}
export async function restore(data){
  if(data?.format!=='baqala-1'||data.mode!==mode||!Array.isArray(data.events)||!data.events.every(valid)||new Set(data.events.map(e=>e.id)).size!==data.events.length)throw Error('نسخة غير متوافقة مع وضع التشغيل')
  project(data.events)
  await update(s=>{
    if(s.events.length||s.config)throw Error('الاستعادة متاحة في متجر فارغ غير مرتبط فقط')
    s.events=data.events
    s.storeId=data.storeId||''
  })
}
async function request(config,since,events,storeId){
  const res=await fetch(config.url+'/sync',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.key},body:JSON.stringify({since,events,storeId}),signal:AbortSignal.timeout(12000)})
  const data=await res.json()
  if(!res.ok||!data.store||!Array.isArray(data.rows)||!data.rows.every(r=>valid(r.event)))throw Error(data.error||'رد غير صالح من الخادم')
  return data
}
export async function link(url,key){
  const u=new URL(url)
  if((u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))||!['http:','https:'].includes(u.protocol)||u.pathname!=='/'||u.username||u.password)throw Error('استخدم عنوان HTTPS لجذر الخادم')
  const config={url:u.origin,key}
  const data=await request(config,0,[],state.storeId)
  if(!state.storeId&&state.events.length&&data.rows.length&&!confirm('الخادم يحتوي على بيانات. هل تريد دمج حركات الجهاز مع هذا المتجر؟'))return false
  await update(s=>{s.config=config;s.storeId=data.store})
  return true
}
let busy=false
export async function sync(refresh){
  if(mode!=='live'||!state.config||busy)return
  busy=true
  status='syncing'
  refresh(false)
  try{
    do{
      const {config,cursor,events,storeId}=state
      if(!config)break
      const batch=[]
      let size=0
      for(const event of events.slice(cursor,cursor+50)){
        size+=JSON.stringify(event).length*3
        if(batch.length&&size>7000000)break
        batch.push(event)
      }
      const result=await request(config,cursor,batch,storeId)
      if(result.store!==storeId)throw Error('خادم مختلف')
      if(result.rows.length){
        await update(s=>{
          if(s.cursor!==cursor||s.storeId!==storeId||!s.config)return
          const ids=new Set(result.rows.map(r=>r.event.id))
          s.events=[...s.events.slice(0,cursor),...result.rows.map(r=>r.event),...s.events.slice(cursor).filter(e=>!ids.has(e.id))]
          s.cursor+=result.rows.length
          if(s.cursor!==result.rows.at(-1).seq)throw Error('ترتيب الحركات غير صالح')
          project(s.events)
        })
        refresh(true)
      }
      if(!result.more&&!pending())break
    }while(state.config)
    status='online';error=''
  }catch(err){status='offline';error=err.message}
  finally{busy=false;refresh(false)}
}
export function listen(refresh){
  channel.onmessage=async e=>{if(e.data===mode){state=await read(mode);refresh(true)}}
  window.addEventListener('online',()=>{
    sync(refresh)
    setTimeout(()=>sync(refresh),2500)
  })
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync(refresh)})
  window.addEventListener('offline',()=>{status='offline';refresh(false)})
  setInterval(()=>sync(refresh),15000)
  sync(refresh)
}
