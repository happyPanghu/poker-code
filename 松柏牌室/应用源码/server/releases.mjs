import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { readFile, writeFile, rename, stat, rm, link } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { seal, unseal } from "./secure-record.mjs";

const paths = new Set(["/release","/release/state","/release/build","/release/source","/downloads/friends.ipa","/downloads/friends.apk"]);
const json = (res, status, value) => res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}).end(JSON.stringify(value));
async function metadata(file) {
  try {return JSON.parse(await readFile(file,"utf8"));} catch(e){if(e.code==="ENOENT")return null;throw e;}
}
const releaseDirectory = () => join(process.env.POKER_DATA || ".local/practice", "releases");
const opsCookie = "poker_ops_session";
const opsLifetime = 7 * 86400;
const OPS_CREDENTIALS_SHA256 = createHash("sha256").update("test1234:test1234").digest();
export async function authenticate(req, res, role = "admin", sessionKey) {
  const [type, encoded] = (req.headers.authorization || "").split(" ");
  const actual = Buffer.from(type==="Basic" ? encoded || "" : "", "base64");
  const digest = data=>createHash("sha256").update(data).digest();
  const expected = role === "ops"
    ? OPS_CREDENTIALS_SHA256
    : digest(await readFile(join(releaseDirectory(), "admin.auth")));
  const basic = type === "Basic" && expected.length === 32 && timingSafeEqual(digest(actual), expected);
  if (role === "ops" && sessionKey && expected.length === 32 && (basic || !req.headers.authorization)) {
    const context = "ops-session:v1:" + expected.toString("hex");
    const value = (req.headers.cookie ?? "").split(";").map(part => part.trim())
      .find(part => part.startsWith(opsCookie + "="))?.slice(opsCookie.length+1);
    if (value && value.length <= 128) {
      try {
        const expires = unseal(sessionKey, Buffer.from(value,"base64url"), context);
        if (Number.isSafeInteger(expires) && expires > Date.now()) return true;
      } catch { /* Expired credentials or a rotated key require a new login. */ }
    }
    if (basic) {
      const ticket = seal(sessionKey, Date.now() + opsLifetime * 1000, context).toString("base64url");
      res.setHeader("Set-Cookie", `${opsCookie}=${ticket}; Path=/ops; Max-Age=${opsLifetime}; HttpOnly; Secure; SameSite=Strict`);
    }
  }
  if (basic) return true;
  res.writeHead(401,{"WWW-Authenticate":`Basic realm="AI Friends Table ${role}"`,"Cache-Control":"no-store"}).end();
  return false;
}
async function sendFile(req,res,file,type,name) {
  const {size}=await stat(file);
  res.writeHead(200,{"Content-Type":type,"Content-Length":size,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...(name?{"Content-Disposition":'attachment; filename="'+name+'"'}:{})});
  if(req.method==="HEAD")res.end();
  else await pipeline(createReadStream(file),res);
}
export async function releaseRoute(req,res,path,root) {
  if(!paths.has(path))return false;
  const dir=releaseDirectory();
  try {
    const download=path.startsWith("/downloads/");
    const ipa=path.endsWith(".ipa");
    if(!download && !await authenticate(req,res))return true;
    if(["GET","HEAD"].includes(req.method)){
      if(download){
        const platform=ipa?"ios":"android", ext=ipa?"ipa":"apk";
        const version=await metadata(join(dir,platform+".json"));
        if(!version){json(res,404,{error:"该平台尚无已发布版本"});return true;}
        await sendFile(req,res,join(dir,version.sha256+"."+ext),ipa?"application/octet-stream":"application/vnd.android.package-archive","friends."+ext);
      }else if(path==="/release"){
        await sendFile(req,res,join(root,"assets/official/release.html"),"text/html; charset=utf-8");
      }else if(path==="/release/state"){
        const names=["source","job","last","ios","android"];
        json(res,200,Object.fromEntries(await Promise.all(names.map(async n=>[n,await metadata(join(dir,n+".json"))]))));
      }else if(path==="/release/source"){
        const source=await metadata(join(dir,"source.json"));
        if(!source){json(res,404,{error:"尚无源码"});return true;}
        const sha = new URL(req.url,"http://localhost").searchParams.get("sha256") || source.sha256;
        if(!/^[a-f0-9]{64}$/.test(sha)){json(res,400,{error:"源码校验值无效"});return true;}
        await sendFile(req,res,join(dir,sha+".zip"),"application/zip","friends-source.zip");
      }else json(res,405,{error:"method"});
    }else if(req.headers.origin !== "https://"+req.headers.host || req.headers["x-release-action"]!=="1"){
      json(res,403,{error:"来源不匹配"});
    }else if(path==="/release/source" && req.method==="PUT"){
      const temp=join(dir,randomUUID()+".upload");
      const hash=createHash("sha256");let size=0;
      try{
        await pipeline(req,new Transform({transform(chunk,enc,done){
          size+=chunk.length;
          if(size>48*1024*1024)return done(Error("源码超过 48 MB"));
          hash.update(chunk);done(null,chunk);
        }}),createWriteStream(temp,{flags:"wx",mode:0o600}));
        if(!size)throw Error("空文件");
        const sha256=hash.digest("hex");
        await rename(temp,join(dir,sha256+".zip"));
        await writeFile(temp,JSON.stringify({sha256,size,at:new Date().toISOString()}),{mode:0o600});
        await rename(temp,join(dir,"source.json"));json(res,200,{sha256});
      }finally{await rm(temp,{force:true});}
    }else if(path==="/release/build" && req.method==="POST"){
      const platform=req.headers["x-release-platform"];
      if(!["ios","android","both"].includes(platform)){json(res,400,{error:"请选择平台"});return true;}
      const source=await metadata(join(dir,"source.json"));
      if(!source){json(res,409,{error:"请先上传源码"});return true;}
      const job={id:randomUUID(),platform,source:source.sha256,at:new Date().toISOString()};
      const temp=join(dir,job.id+".tmp");
      try{await writeFile(temp,JSON.stringify(job),{flag:"wx",mode:0o600});await link(temp,join(dir,"job.json"));json(res,202,job);}
      catch(e){if(e.code==="EEXIST")json(res,409,{error:"已有构建任务"});else throw e;}
      finally{await rm(temp,{force:true});}
    }else json(res,405,{error:"method"});
  }catch(e){if(!res.headersSent)json(res,e.code==="ENOENT"?404:500,{error:"发布资源暂不可用"});else res.destroy();}
  return true;
}
