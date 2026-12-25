// Monetary values are integer piastres. Quantities use thousandths of a unit.
export const uid = () => crypto.randomUUID()
export const lineTotal = (price, qty) => Math.round(price * qty / 1000)
export const total = lines => lines.reduce((n,l) => n + lineTotal(l.price,l.qty),0)
export const day = time => {
  const d = new Date(time)
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export const stamp = (type, data) => ({...data,type,id:uid(),time:Date.now()})
const str = x => typeof x==='string' && x.trim().length>0 && x.length<=150
const num = x => Number.isSafeInteger(x) && x>=0 && x<=1e12
export function valid(e) {
  if(!e || !str(e.id) || !numDate(e.time)) return false
  switch(e.type){
    case 'shop': return str(e.name) && str(e.owner)
    case 'product': return str(e.key) && str(e.name) && str(e.unit) && str(e.category) &&
      typeof e.code==='string' && e.code.length<=100 && [e.price,e.cost,e.min,e.open].every(num)
    case 'party': return str(e.key) && str(e.name) && typeof e.phone==='string' && e.phone.length<=100 && ['customer','supplier'].includes(e.kind)
    case 'sale': case 'buy':
      return Array.isArray(e.lines) && e.lines.length>0 && e.lines.length<=500 &&
        e.lines.every(l=>l && str(l.key)&&str(l.name)&&str(l.unit)&&num(l.qty)&&l.qty>0&&num(l.price)&&num(l.cost)) &&
        num(total(e.lines)) && num(e.paid) && e.paid<=total(e.lines) && (str(e.party)||e.party===''&&e.paid===total(e.lines))
    case 'count': return str(e.key) && num(Math.abs(e.before)) && num(e.after)
    case 'payment': return str(e.party) && num(e.amount) && e.amount>0
    case 'expense': return str(e.name) && num(e.amount) && e.amount>0
    default: return false
  }
}
const numDate = n => Number.isSafeInteger(n)&&n>0&&n<8640000000000000

// Replay in server sequence, followed by this device's unsent operations.
export function project(events) {
  let shop={name:'متجري',owner:'المدير'}
  const goods=new Map(), people=new Map(), journal=[]
  for(const e of events){
    if(e.type==='shop') shop=e
    if(e.type==='product'){
      const prev=goods.get(e.key)
      goods.set(e.key,{...e,stock:prev?.stock??e.open})
    }
    if(e.type==='party') people.set(e.key,{...e,balance:people.get(e.key)?.balance??0})
    if(['product','party','shop'].includes(e.type)) continue
    const person=people.get(e.party)
    let sum=e.amount||0, profit=0
    if(e.lines){
      sum=total(e.lines)
      for(const l of e.lines){
        const p=goods.get(l.key)
        if(!p) throw Error('الصنف غير موجود')
        if(e.type==='sale'){
          p.stock-=l.qty
          profit+=lineTotal(l.price,l.qty)-lineTotal(l.cost,l.qty)
        }else{
          p.stock+=l.qty
          p.cost=l.price
        }
      }
      if(person) person.balance+=sum-e.paid
    }
    if(e.type==='count') goods.get(e.key).stock+=e.after-e.before
    if(e.type==='payment') person.balance-=e.amount
    if(e.type==='expense') profit=-sum
    journal.push({...e,sum,profit,date:day(e.time)})
  }
  journal.sort((a,b)=>b.time-a.time)
  const products=[...goods.values()], parties=[...people.values()]
  return {shop,goods,people,products,parties,journal,low:products.filter(p=>p.stock<=p.min).sort((a,b)=>a.stock-b.stock)}
}
export function stats(rows) {
  const out={sale:0,buy:0,profit:0,expense:0}
  for(const r of rows){
    if(Object.hasOwn(out,r.type)) out[r.type]+=r.sum
    out.profit+=r.profit
  }
  return out
}
