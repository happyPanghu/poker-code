import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webHandler } from "../server/web.mjs";

test("release queue pins uploaded source, rejects duplicate builds and allows public IPA downloads", async () => {
  const dir = await mkdtemp(join(tmpdir(),"poker-release-test-"));
  const old = process.env.POKER_DATA;
  process.env.POKER_DATA = dir;
  const privateDir = join(dir,"releases");
  const server = createServer(webHandler(join(dir,"web")));
  try {
    await mkdir(privateDir);
    for (const role of ["admin","tester"]) await writeFile(join(privateDir,role+".auth"),role+":example");
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const host = "127.0.0.1:"+server.address().port;
    const call = (path,opts={}) => fetch("http://"+host+path,opts);
    const auth = role => "Basic "+Buffer.from(role+":example").toString("base64");
    const headers = {Authorization:auth("admin"),Origin:"https://"+host,"X-Release-Action":"1","X-Release-Platform":"ios"};
    assert.equal((await call("/release/state")).status,401);
    assert.equal((await call("/release/build",{method:"POST",headers:{...headers,Origin:"https://other.test"}})).status,403);
    const upload = async contents=>(await call("/release/source",{method:"PUT",headers,body:contents})).json();
    const a = await upload("snapshot a");
    assert.equal((await call("/release/build",{method:"POST",headers})).status,202);
    await upload("snapshot b");
    assert.equal((await call("/release/build",{method:"POST",headers})).status,409);
    assert.equal(JSON.parse(await readFile(join(privateDir,"job.json"))).source,a.sha256);
    assert.equal(await (await call("/release/source?sha256="+a.sha256,{headers})).text(),"snapshot a");
    await writeFile(join(privateDir,"ios.json"),JSON.stringify({sha256:"current"}));
    await writeFile(join(privateDir,"current.ipa"),"signed package");
    assert.equal((await call("/ios",{redirect:"manual"})).headers.get("location"),"/play");
    assert.equal((await call("/ios/?code=112233",{redirect:"manual"})).headers.get("location"),"/play?code=112233");
    assert.equal(await (await call("/downloads/friends.ipa")).text(),"signed package");
    const download=await call("/downloads/friends.ipa",{method:"HEAD"});
    assert.equal(download.status,200);
    assert.equal(download.headers.get("www-authenticate"),null);
    assert.equal((await call("/release/source",{headers:{Authorization:auth("tester")}})).status,401);
    assert.equal((await call("/pc",{redirect:"manual"})).headers.get("location"),"/play");
    assert.equal((await call("/android",{redirect:"manual"})).headers.get("location"),"/downloads/friends.apk");
  } finally {
    server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
    if(old===undefined)delete process.env.POKER_DATA;else process.env.POKER_DATA=old;
    await rm(dir,{recursive:true,force:true});
  }
});
