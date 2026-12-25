import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes, timingSafeEqual, createHash} from 'node:crypto'
import {chownSync,readFileSync, mkdirSync, existsSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {valid, project} from './public/model.js'

const home=fileURLToPath(new URL('.', import.meta.url))
const types={html:'text/html',js:'text/javascript',css:'text/css',woff2:'font/woff2',svg:'image/svg+xml',webmanifest:'application/manifest+json',txt:'text/plain'}
const hash=x=>createHash('sha256').update(x).digest()
export function makeServer(folder=process.env.DATA_DIR||join(home,'data'),secret=process.env.SHOP_KEY){
  mkdirSync(folder,{recursive:true})
  const keyFile=join(folder,'shop-key.txt')
  if(!secret){
    if(!existsSync(keyFile)) writeFileSync(keyFile,randomBytes(32).toString('base64url'),{mode:0o600,flag:'wx'})
    secret=readFileSync(keyFile,'utf8').trim()
  }
  if(secret.length<24) throw Error('SHOP_KEY must be at least 24 characters')
  const db=new DatabaseSync(join(folder,'store.sqlite'))
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);')
  db.prepare("INSERT OR IGNORE INTO meta VALUES ('store',?)").run(randomBytes(16).toString('hex'))
  const store=db.prepare("SELECT v FROM meta WHERE k='store'").get().v
  const put=db.prepare('INSERT INTO events(id,body) VALUES(?,?)')
  const lookup=db.prepare('SELECT body FROM events WHERE id=?')
  const page=db.prepare('SELECT seq,body FROM events WHERE seq>? ORDER BY seq LIMIT 201')
  const last=db.prepare('SELECT coalesce(max(seq),0) AS n FROM events')
  const server=createServer(async(req,res)=>{
    const send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))}
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-cache')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
    const path=req.url.split('?')[0]
    if(path==='/health'){
      try{last.get();return send(200,{ok:true})}catch{return send(503,{ok:false})}
    }
    if(path==='/sync'){
      const origin=req.headers.origin||''
      if(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)||origin===process.env.ALLOWED_ORIGIN){
        res.setHeader('Access-Control-Allow-Origin',origin)
        res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type')
        res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS')
      }
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
      if(req.method!=='POST'||!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+secret)))return send(401,{error:'مفتاح الربط غير صحيح'})
      try{
        const parts=[]
        let n=0
        for await(const part of req){n+=part.length;if(n>8e6)return send(413,{});parts.push(part)}
        const {since,events,storeId}=JSON.parse(Buffer.concat(parts).toString())
        if(storeId&&storeId!==store)return send(409,{error:'الخادم مرتبط بمتجر مختلف'})
        if(!Number.isSafeInteger(since)||since<0||since>last.get().n||!Array.isArray(events)||events.length>100||!events.every(valid))return send(400,{error:'راجع بيانات المزامنة'})
        db.exec('BEGIN IMMEDIATE')
        try{
          let changed=false
          for(const event of events){
            const old=lookup.get(event.id), body=JSON.stringify(event)
            if(!old){put.run(event.id,body);changed=true}
            else if(old.body!==body) throw Error('Duplicate ID')
          }
          if(changed)project(db.prepare('SELECT body FROM events ORDER BY seq').iterate().map(row=>JSON.parse(row.body)))
          const rows=page.all(since)
          db.exec('COMMIT')
          return send(200,{store,rows:rows.slice(0,200).map(r=>({seq:r.seq,event:JSON.parse(r.body)})),more:rows.length>200})
        }catch(err){db.exec('ROLLBACK');throw err}
      }catch{return send(400,{error:'تعذر قبول الحركات. راجع نسخة البيانات.'})}
    }
    const file=path==='/'?'index.html':path.slice(1)
    if(!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file)||!Object.hasOwn(types,file.split('.')[1]))return send(404,{})
    try{
      const body=readFileSync(join(home,'public',file))
      res.writeHead(200,{'Content-Type':types[file.split('.')[1]]})
      res.end(body)
    }catch{send(404,{})}
  })
  server.on('close',()=>db.close())
  return server
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.env.RAILWAY_PROJECT_ID && process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'){
    throw Error('Attach persistent Railway storage at /data before starting Baqala')
  }
  if(process.env.RAILWAY_PROJECT_ID && (!/^[A-Za-z0-9_-]{32,100}$/.test(process.env.SHOP_KEY||'') || process.env.DATA_DIR!=='/data')){
    throw Error('Set SHOP_KEY to a random base64url secret (32-100 characters) and use DATA_DIR=/data')
  }
  if(process.getuid?.()===0 && process.env.DATA_DIR==='/data' && existsSync('/data')){
    chownSync('/data',1000,1000)
    process.setgroups([])
    process.setgid(1000)
    process.setuid(1000)
  }
  const port=Number(process.env.PORT||4173),host=process.env.HOST||'127.0.0.1'
  makeServer().listen(port,host,()=>console.log('Baqala running at http://'+host+':'+port))
}
