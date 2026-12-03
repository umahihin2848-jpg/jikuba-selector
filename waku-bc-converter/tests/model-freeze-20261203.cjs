const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const dir=path.resolve(__dirname,".."),repo=path.resolve(dir,".."),m=JSON.parse(fs.readFileSync(path.join(dir,"model-freeze-20261203.json"),"utf8"));
function prefix(s,marker){const i=s.indexOf(marker);if(i<0||s.indexOf(marker,i+marker.length)>=0)throw Error("missing or ambiguous core boundary");return s.slice(0,i+marker.length);}
function gitBlob(b){return crypto.createHash("sha1").update(Buffer.from("blob "+b.length+"\0")).update(b).digest("hex");}
assert.equal(prefix("core END view","END"),"core END");assert.throws(()=>prefix("END END","END"));assert.throws(()=>prefix("core","END"));
let count=0;for(const f of m.files){const b=fs.readFileSync(path.join(dir,f.path));assert.equal(gitBlob(b),f.blob,"Frozen file changed: "+f.path);count++;}
for(const f of m.prefixes){const orig=cp.execFileSync("git",["show",m.baseline+":waku-bc-converter/"+f.path],{cwd:repo,encoding:"utf8",maxBuffer:8*1024*1024});const now=fs.readFileSync(path.join(dir,f.path),"utf8");assert.equal(prefix(now,f.marker),prefix(orig,f.marker),"Frozen core changed: "+f.path);count++;}
console.log("Frozen model baseline PASS",count,"tracked files/core prefixes (not a full dependency or statistical audit)");