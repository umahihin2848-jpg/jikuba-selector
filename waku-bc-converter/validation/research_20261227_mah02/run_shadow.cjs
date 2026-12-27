'use strict';
// From repo directory: node validation/research_20261227_mah02/run_shadow.cjs lock.json schedule.json cases.json target.csv teachers.json
const fs=require('node:fs'),path=require('node:path');
const Core=process.env.RSA_CORE_DIR||path.resolve(__dirname,'../..');
const S=require(path.join(Core,'p3-75-settlement-core-v1.js')),F=require(path.join(Core,'p3-76-forward-core-v1.js'));
const E=require('./shadow.cjs').create(F,S);
const args=process.argv.slice(2);
if(args.length!==5)throw Error('lock.json schedule.json cases.json target.csv teachers.json required');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const [lock,schedule,cases]=args.slice(0,3).map(read);
const target=new TextDecoder('shift_jis',{fatal:true}).decode(fs.readFileSync(args[3]));
const parsed=S.parseResultsCsv(target);
const teacher=read(args[4]);const tm=new Map(teacher.map(t=>[t.raceKey,t]));
if(tm.size!==teacher.length)throw Error('duplicate teacher race');
console.log(JSON.stringify(E.evaluateBatch(schedule,cases,lock,parsed.races,tm),null,2));
