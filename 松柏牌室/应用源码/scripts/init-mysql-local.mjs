import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
const dir = resolve(".local/mysql-h5");
mkdirSync(dir,{recursive:true,mode:0o700});
for (const name of ["root-password","app-password"]) {
  const path = join(dir,name);
  if (!existsSync(path)) writeFileSync(path, randomBytes(30).toString("hex"),{flag:"wx",mode:0o600});
}
const path = join(dir,"connection.json");
if (!existsSync(path)) writeFileSync(path, JSON.stringify({
  host:"127.0.0.1",port:3307,database:"poker_friends",user:"poker_app",
  password:readFileSync(join(dir,"app-password"),"utf8").trim()
},null,2),{flag:"wx",mode:0o600});
console.log("MySQL connection settings: " + path);
