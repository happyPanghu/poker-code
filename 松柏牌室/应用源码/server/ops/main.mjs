import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
const compress=promisify(gzip);
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import mysql from 'mysql2/promise';
const db=mysql.createPool({...JSON.parse(readFileSync(process.env.OPS_DB)),connectionLimit:3});
const assets=new Map([['/ops/',['index.html','text/html; charset=utf-8']],['/ops/app.js',['app.js','text/javascript; charset=utf-8']],['/ops/credit.js',['credit.js','text/javascript; charset=utf-8']],['/ops/history.js',['history.js','text/javascript; charset=utf-8']],['/ops/notices.js',['notices.js','text/javascript; charset=utf-8']],['/ops/feedback.js',['feedback.js','text/javascript; charset=utf-8']],['/ops/style.css',['style.css','text/css; charset=utf-8']],['/ops/icon.png',['icon.png','image/png']]].map(([url,[f,t]])=>[url,[readFileSync(new URL(f,import.meta.url)),t]]));
const query=async(sql,p=[])=>(await db.query(sql,p))[0];
await query('CREATE TABLE IF NOT EXISTS minutes (t BIGINT PRIMARY KEY, humans INT NOT NULL,bots INT NOT NULL,rooms INT NOT NULL)');
await query('CREATE TABLE IF NOT EXISTS audience (day_key CHAR(10),player_key CHAR(12),PRIMARY KEY(day_key,player_key))');
await query('CREATE TABLE IF NOT EXISTS peaks (day_key CHAR(10) PRIMARY KEY,n INT,at_ms BIGINT)');
const jsonType = 'application/json; charset=utf-8';
async function readFeed(path) {
  const signal = AbortSignal.timeout(3500);
  try {
    const response = await fetch(process.env.OPS_FEED + path, {signal, redirect: 'manual'});
    const body = Buffer.from(await response.arrayBuffer());
    const headers = {};
    for (const key of ['location', 'retry-after', 'www-authenticate', 'allow']) {
      if (response.headers.has(key)) headers[key] = response.headers.get(key);
    }
    return {status: response.status, body, type: response.headers.get('content-type'), headers};
  } catch (error) {
    console.error('monitor feed:', error.cause?.code ?? error.message);
    return signal.aborted
      ? {status: 504, body: '{"error":"房间服务响应超时"}', type: jsonType}
      : {status: 502, body: '{"error":"未能读取房间服务响应"}', type: jsonType};
  }
}
let live=null, polling=false, payload=null, sampleError=null;
async function refresh(){
  if(polling)return;
  polling=true;
  try{
    const response = await readFeed('/snapshot');
    if (response.status !== 200) {
      sampleError = response;
      return;
    }
    let sample;
    try { sample = JSON.parse(response.body); }
    catch {
      sampleError = {status: 502, body: '{"error":"房间快照格式错误"}', type: jsonType};
      return;
    }
    const {activity,opened,...s}=sample, day=activity.day;
    const bots=s.rooms.reduce((n,r)=>n+r.bots,0), t=Math.floor(s.at/60000)*60000;
    await query('INSERT INTO minutes VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE humans=VALUES(humans),bots=VALUES(bots),rooms=VALUES(rooms)',[t,s.people.length,bots,s.rooms.length]);
    if(activity.users.length) await query('INSERT IGNORE INTO audience VALUES ?',[activity.users.map(id=>[day,id])]);
    await query('INSERT INTO peaks VALUES(?,?,?) ON DUPLICATE KEY UPDATE at_ms=IF(VALUES(n)>n,VALUES(at_ms),at_ms),n=GREATEST(n,VALUES(n))',[day,activity.peak,activity.peakAt]);
    const [[peak],[aud],[hands],trend]=await Promise.all([query('SELECT n,at_ms FROM peaks WHERE day_key=?',[day]),query('SELECT COUNT(*) AS n FROM audience WHERE day_key=?',[day]),query('SELECT COUNT(DISTINCT hand_id) AS n FROM poker_friends.ops_hand_scores WHERE day_key=?',[day]),query('SELECT * FROM minutes WHERE t>=? ORDER BY t',[s.at-86400000])]);
    live={...s,bots,trend,day,peak,visitors:aud.n,hands:hands.n,opened:opened.filter(([,ms])=>new Date(ms+28800000).toISOString().startsWith(day)).length};
    const plain=Buffer.from(JSON.stringify(live));
    payload={plain,gzip:await compress(plain,{level:1})};
    sampleError=null;
  }catch(e){
    console.error('monitor sample:',e.code??e.message);
    sampleError={status:500, body:'{"error":"监控数据处理失败"}', type:jsonType};
  }finally{polling=false;}
}
void refresh();setInterval(refresh,5000);
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  function send(status,body,type=jsonType,headers={}){
    res.writeHead(status,{...headers,...(type ? {'Content-Type':type} : {}),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(req.method==='HEAD'?undefined:body);
  }
  function forward({status,body,type,headers}) {
    return send(status,body,type,headers);
  }
  try{
    if(!['GET','HEAD'].includes(req.method))return send(405,'{}');
    if(assets.has(url.pathname)){const [body,type]=assets.get(url.pathname);return send(200,body,type);}
    if(url.pathname==='/ops/api/live'){
      if (!payload) {
        if (sampleError) return forward(sampleError);
        return send(202,'{"status":"pending"}',jsonType,{'Retry-After':'5'});
      }
      if(/\bgzip\b/.test(req.headers['accept-encoding']??''))return send(200,payload.gzip,jsonType,{Vary:'Accept-Encoding','Content-Encoding':'gzip'});
      return send(200,payload.plain,jsonType,{Vary:'Accept-Encoding'});
    }
    const room = /^\/ops\/api(\/rooms\/[a-f0-9]{12})$/.exec(url.pathname);
    if (room) {
      return forward(await readFeed(room[1]));
    }
    if(url.pathname==='/ops/api/rank'){
      const day=url.searchParams.get('day'), bot=url.searchParams.get('type')==='bot';
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day??''))return send(400,'{}');
      const rows=await query('SELECT player_key AS id,SUM(net) AS net,COUNT(*) AS hands,SUM(won) AS wins FROM poker_friends.ops_hand_scores WHERE day_key=? AND bot=? GROUP BY player_key ORDER BY net DESC,wins DESC,player_key',[day,bot]);
      return send(200,JSON.stringify(rows));
    }
    send(404,'{}');
  }catch(e){console.error('monitor API:',e.code??e.message);send(500,'{"error":"监控数据处理失败"}');}
}).listen(Number(process.env.PORT??8080),'0.0.0.0');
