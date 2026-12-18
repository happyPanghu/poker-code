"""Publish a source snapshot; run queued mobile builds on the paired Mac."""
import base64
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[2]
LOCAL = ROOT / ".local/releases"
CONF = Path.home() / ".config/friends-poker-release"
REMOTE = "/opt/poker-release/aliyun-shanghai/keys/releases"
STAGE = "/opt/poker-release/mobile-incoming"
PUBLIC_ORIGIN = "https://47.102.46.194"
PLATFORMS = {"ios": "ipa", "android": "apk"}
WB = str(Path.home() / ".local/bin/workbench")
TARGET = ["-i","i-uf67w3hrofba04pedjwk","-r","cn-shanghai"]
LOCAL.mkdir(exist_ok=True, parents=True)

def run(args, **opts):
    subprocess.run([str(v) for v in args], check=True, **opts)

def remote(script):
    run([WB,"exec",*TARGET,"--timeout","100","-c","set -eu\n"+script])

def upload(path):
    run([WB,"upload","-f",str(path),STAGE+"/",*TARGET])

def api(path, method="GET", body=None, headers=None):
    auth = (CONF/"admin.auth").read_bytes()
    r = urllib.request.Request(PUBLIC_ORIGIN+"/release/"+path, data=body, method=method,headers={
        "Authorization":"Basic "+base64.b64encode(auth).decode(),"Origin":PUBLIC_ORIGIN,
        "X-Release-Action":"1", **(headers or {})})
    with urllib.request.urlopen(r,timeout=90) as resp:
        return json.load(resp)

def snapshot():
    roots = ["src","assets","public","modules","scripts","tests","server","android","ios","package.json","package-lock.json","app.json","eas.json","index.ts","tsconfig.json","eslint.config.js","compose.mysql.yml","README.md","LICENSE"]
    skip = {"node_modules","Pods","build","dist","xcuserdata",".cxx",".gradle",".kotlin",".expo","DerivedData","local.properties","debug.keystore",".xcode.env.local",".DS_Store"}
    files=[]
    for name in roots:
        entry=ROOT/name
        if entry.is_file():files.append(entry);continue
        for folder,dirs,names in os.walk(entry):
            dirs[:]=[d for d in dirs if d not in skip and not d.startswith(".") and not (Path(folder)/d).is_symlink()]
            for n in names:
                p=Path(folder)/n
                if n in skip or n.startswith(".") or p.is_symlink() or p.suffix in {".pyc",".jks",".p12",".key",".pem",".p8",".mobileprovision",".keystore",".log"}:continue
                files.append(p)
    with tempfile.NamedTemporaryFile(dir=LOCAL,suffix=".zip",delete=False) as tmp:name=Path(tmp.name)
    with zipfile.ZipFile(name,"w") as z:
        for f in sorted(files):
            info=zipfile.ZipInfo(f.relative_to(ROOT).as_posix(),(2020,1,1,0,0,0))
            info.external_attr=(0o100755 if f.name=="gradlew" else 0o100644)<<16
            z.writestr(info,f.read_bytes(),zipfile.ZIP_DEFLATED)
    return name

def digest(path):
    hashobj=hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b""):hashobj.update(chunk)
    return hashobj.hexdigest()

def build(platform, source):
    conf=json.loads((CONF/"tools.json").read_text())
    env = {
        **os.environ,
        **conf,
        "EXPO_NO_DOTENV": "1",
        "NODE_ENV": "production",
        "EXPO_PUBLIC_POKER_URL": PUBLIC_ORIGIN.replace("https://", "wss://", 1) + "/table",
        "EXPO_PUBLIC_POKER_KEY": "KK40oLESPptZyC/go97WkjtvOrWngnWk88uyEnR0w1U=",
        "EXPO_PUBLIC_INVITE_ORIGIN": PUBLIC_ORIGIN,
        "EXPO_PUBLIC_FRIENDS_H5": PUBLIC_ORIGIN,
    }
    env["PATH"]=str(Path(conf["JAVA_HOME"])/"bin")+":"+env["PATH"]
    native=Path(conf["POKER_IOS_WORKSPACE"])
    for name in ["src","assets","public","modules","scripts"]:
        run(["rsync","-a","--delete",str(source/name)+"/",str(native/name)+"/"])
    deps_changed=(source/"package-lock.json").read_bytes()!=(native/"package-lock.json").read_bytes()
    for name in ["app.json","index.ts","package.json","package-lock.json","tsconfig.json"]:
        shutil.copy2(source/name,native/name)
    if deps_changed:run(["npm","ci","--include=dev"],cwd=native,env=env)
    if platform=="android":
        run(["rsync","-a","--exclude=build","--exclude=.cxx","--exclude=.gradle",str(source/"android")+"/",str(native/"android")+"/"])

        env.update(POKER_KEYSTORE=str(CONF/"friends.jks"),POKER_SIGN_PASSWORD=(CONF/"android.password").read_text().strip(),POKER_BUILD_NUMBER=str(int(time.time())))
        run(["bash","gradlew","-I",CONF/"mirrors.gradle",":app:assembleRelease","--max-workers=3","-PreactNativeArchitectures=arm64-v8a","-Pandroid.ndkVersion="+conf["POKER_NDK"]],cwd=native/"android",env=env)
        apk=native/"android/app/build/outputs/apk/release/app-release.apk"
        run([Path(conf["ANDROID_HOME"])/"build-tools/37.0.0/apksigner","verify",apk],env=env)
        return apk
    # CocoaPods integration and generated project files belong to the signed native workspace.
    run(["rsync","-a",str(source/"ios/app")+"/",str(native/"ios/app")+"/"])
    if (source/"ios/PokerLiveActivity").exists():
        run(["rsync","-a","--delete",str(source/"ios/PokerLiveActivity")+"/",str(native/"ios/PokerLiveActivity")+"/"])
    podfile_lock = (native/"ios/Podfile.lock").read_text()
    if deps_changed or "PineRoomSocket" not in podfile_lock or "PineLiveActivity" not in podfile_lock:
        run([conf["POKER_POD"],"install"],cwd=native/"ios",env=env)
    run(["xcodebuild","-workspace","ios/app.xcworkspace","-scheme","app","-configuration","Release","-destination","generic/platform=iOS","-derivedDataPath","build","-allowProvisioningUpdates","-jobs","6","DEVELOPMENT_TEAM="+conf["POKER_APPLE_TEAM"],"CODE_SIGN_STYLE=Automatic","build"],cwd=native,env=env)
    app=native/"build/Build/Products/Release-iphoneos/app.app"
    run(["codesign","--verify","--deep","--strict",app])
    with tempfile.TemporaryDirectory(dir=LOCAL) as folder:
        payload=Path(folder)/"Payload";payload.mkdir()
        run(["ditto",app,payload/"app.app"])
        out=LOCAL/"friends.ipa";run(["ditto","-c","-k","--keepParent","--norsrc",payload,out])
    return out

def publish(platform,artifact,source):
    ext=PLATFORMS[platform]; sha=digest(artifact)
    with tempfile.TemporaryDirectory(dir=LOCAL) as folder:
        target=Path(folder)/(sha+"."+ext)
        os.link(artifact,target)
        upload(target)
        meta=json.dumps(dict(sha256=sha,source=source,size=target.stat().st_size,at=datetime.datetime.now(datetime.timezone.utc).isoformat()))
        remote(f"cd {STAGE}\necho '{sha}  {target.name}' | sha256sum -c -\ninstall -m 600 {target.name} {REMOTE}/{target.name}.next\nmv {REMOTE}/{target.name}.next {REMOTE}/{target.name}\nprintf %s {shlex.quote(meta)} > {REMOTE}/{platform}.next\nmv {REMOTE}/{platform}.next {REMOTE}/{platform}.json\nunlink {target.name}")

def finish(job,message):
    result=json.dumps(dict(id=job["id"],message=message))
    remote(f"cd {REMOTE}\ngrep -Fq {shlex.quote(job['id'])} job.json\nprintf %s {shlex.quote(result)} > last.next\nmv last.next last.json\nunlink job.json")

def process():
    state=api("state");job=state["job"]
    if not job:return
    local=snapshot()
    try:
        with tempfile.TemporaryDirectory(dir=LOCAL) as tmp:
            folder=Path(tmp);archive=folder/"source.zip";source=folder/"project"
            auth=base64.b64encode((CONF/"admin.auth").read_bytes()).decode()
            request=urllib.request.Request(PUBLIC_ORIGIN+"/release/source?sha256="+job["source"],headers={"Authorization":"Basic "+auth})
            with urllib.request.urlopen(request,timeout=120) as response, archive.open("wb") as out:
                shutil.copyfileobj(response,out)
            if digest(archive)!=job["source"]:raise ValueError("源码传输校验失败")
            # Game source may be edited online. Build scripts and native toolchain files
            # run with the Mac signing identity, so compare them to the owner's checkout.
            with zipfile.ZipFile(archive) as z, zipfile.ZipFile(local) as trusted:
                entries=[i for i in z.infolist() if not i.is_dir() and "__MACOSX" not in i.filename.split("/") and not i.filename.endswith("/.DS_Store") and i.filename!=".DS_Store"]
                if len(entries)>12000 or sum(i.file_size for i in entries)>180*1024*1024:
                    raise ValueError("源码包过大")
                files={i.filename:i for i in entries}
                if len(files)!=len(entries):raise ValueError("源码包包含重复路径")
                if "package.json" not in files:
                    roots={n.split("/")[0] for n in files}
                    if len(roots)!=1:raise ValueError("压缩包中没有项目根目录")
                    prefix=roots.pop()+"/"
                    files={n[len(prefix):]:item for n,item in files.items()}
                def toolfile(name):return name.split("/")[0] not in {"src","assets","public"}
                expected={n:trusted.read(n) for n in trusted.namelist() if toolfile(n)}
                if set(expected)!={n for n in files if toolfile(n)} or any(z.read(files[n])!=v for n,v in expected.items()):
                    raise ValueError("构建脚本或原生依赖已改变，请在签名 Mac 同步工具链")
                for name,item in files.items():
                    parts=name.split("/")
                    if any(x in {"",".",".."} or x.startswith(".") for x in parts) or chr(92) in name:
                        raise ValueError("源码包路径无效")
                    dest=source.joinpath(*parts);dest.parent.mkdir(parents=True,exist_ok=True)
                    with z.open(item) as src,dest.open("wb") as out:shutil.copyfileobj(src,out)
            summary=[]
            for platform in (PLATFORMS if job["platform"]=="both" else [job["platform"]]):
                try:
                    publish(platform,build(platform,source),job["source"]);summary.append(platform+" 已发布")
                except Exception as e:
                    print(type(e).__name__,str(e)[:300],flush=True);summary.append(platform+" 构建或发布失败")
            finish(job,"；".join(summary))
    except ValueError as e:finish(job,str(e))
    except zipfile.BadZipFile:finish(job,"无效 ZIP 源码包")
    finally:local.unlink()

if __name__=="__main__":
    op=sys.argv[1]
    if op=="source":
        z=snapshot()
        try:print(api("source","PUT",z.read_bytes()))
        finally:z.unlink()
    elif op=="queue":print(api("build","POST",b"",{"X-Release-Platform":sys.argv[2]}))
    elif op=="poll":
        with (LOCAL/"worker.lock").open("w") as lock:
            try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:sys.exit(0)
            process()
