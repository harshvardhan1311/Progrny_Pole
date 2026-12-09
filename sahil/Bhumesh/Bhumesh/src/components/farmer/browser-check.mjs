/** Isolated browser regression fixture. No Next build, server or production model is started. */
import * as esbuild from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const out = process.argv[2];
if (!out) throw new Error("Usage: node src/components/farmer/browser-check.mjs <approved-temporary-directory>");
await mkdir(out, { recursive: true });
const result = await esbuild.build({
  stdin: {
    contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {FarmerApp} from './src/components/FarmerApp'; window.React = React; createRoot(document.getElementById('root')).render(React.createElement(FarmerApp));`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "farmer-test-fixtures",
    setup(build) {
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture-next" }));
      build.onLoad({ filter: /.*/, namespace: "fixture-next" }, () => ({ contents: `import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{...props,href},children)}`, loader: "js", resolveDir: root }));
      build.onResolve({ filter: /^next\/dynamic$/ }, () => ({ path: "dynamic", namespace: "fixture-next-dynamic" }));
      build.onLoad({ filter: /.*/, namespace: "fixture-next-dynamic" }, () => ({ contents: `export default function dynamic(){return function DynamicStub(){return null}}`, loader: "js", resolveDir: root }));
      build.onResolve({ filter: /^@\// }, args => ({ path: args.path, namespace: "fixture-alias" }));
      build.onLoad({ filter: /.*/, namespace: "fixture-alias" }, async args => {
        if (args.path === "@/lib/useField") return { contents: `export function useField(){return {snapshot:window.fixture.snapshot,connected:true,error:null,refresh(){}}} export async function postJson(url,body){const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}); const data=await res.json(); if(!res.ok)throw new Error('gateway rejected'); return data;}`, loader: "js", resolveDir: root };
        if (args.path === "@/lib/ml/inference") return { contents: `export async function predict(){window.fixture.predictions++;if(window.fixture.deferPrediction)return await new Promise(resolve=>window.fixture.resolvePrediction=resolve);return window.fixture.prediction;} export function toWireTop3(rows){return rows.map(row=>({classCode:row.code,label:row.label,p:row.p}));}`, loader: "js", resolveDir: root };
        if (args.path.startsWith("@/components/three/")) {
          if (args.path === "@/components/three/webgl") return { contents: `export function probeWebGL(){return false}`, loader: "js", resolveDir: root };
          return { contents: `export function PoleModel3D(){return null}`, loader: "js", resolveDir: root };
        }
        const base = path.join(root, "src", args.path.slice(2));
        for (const [suffix, loader] of [[".ts", "ts"], [".tsx", "tsx"], ["/index.ts", "ts"]]) {
          try { return { contents: await readFile(base + suffix, "utf8"), loader, resolveDir: path.dirname(base + suffix) }; }
          catch { /* Try the next supported source suffix. */ }
        }
        throw new Error(`Unresolved fixture import: ${args.path}`);
      });
    },
  }],
});
const css = await postcss([tailwind({ base: root })]).process(await readFile("app/globals.css", "utf8"), { from: path.join(root, "app/globals.css") });
const bootstrap = `
const now=Date.now(); const soil={sampledOn:'2026-01-01',pH:7.4,ec:.31,organicCarbon:.62,nitrogen:240,phosphorus:18,potassium:130,sulphur:9,zinc:.72,iron:4.5,copper:.4,manganese:2.2,boron:.3};
const plots=[1,2].map(n=>({id:'plot-'+n,poleId:'pole-'+n,name:'Plot '+n+' · North',farmer:'A long farmer name for a narrow screen',farmerHi:'लंबा किसान नाम संकीर्ण स्क्रीन के लिए',village:'Demo village',crop:'paddy',variety:'Pusa 1121',areaHa:.4,sowingDate:'2026-06-20',growthStage:'mid',soilType:'Loam',irrigationSource:'Canal',soilCard:soil,ndvi:.64,rootZoneMm:600,tawMm:140,storedMm:92,probeFraction:.62,language:'hi'}));
const poles=plots.map((plot,i)=>({id:plot.poleId,nodeId:i+1,plotId:plot.id,name:'Pole '+(i+1),mode:'simulated',status:'offline',lastSeen:null,valve:'closed',valveUntil:null,siren:false,camera:false,sensors:[]}));
const decision={timestamp:now,storedMm:92,madMm:98,tawMm:140,shouldIrrigate:true,netMm:6,grossMm:8,netLitres:2400,litres:3200,netMinutes:120,minutes:160,flowLpm:20,efficiency:.75,etcMm:4.6,kc:1.1,kcSource:'stage-table',tawSource:'soil-card',probeDerived:false,probeFraction:null,warnings:['Probe not fitted — storage comes from the water-balance model, not a measurement.','RAW_UNREVIEWED_WARNING']};
const commands=poles.map(p=>({nodeId:p.nodeId,siren:false,water:false,valve:'close',valveUntil:null,updatedAt:now}));
const states=poles.map(p=>({nodeId:p.nodeId,siren:false,strobe:false,until:null,pattern:null,mode:'manual',autoArmed:false,updatedAt:now}));
const snapshot={now,plots,poles,commands,decisions:plots.map(p=>({...decision,plotId:p.id})),latest:{},alerts:[],diagnoses:[],packets:[],weather:{daily:[],hourly:[],source:'demo'},spray:[],farms:[],seasons:[],advice:[],events:[],stats:{}};
window.fixture={snapshot,commands,states,requests:[],deferStart:false,deferGuardGet:false,deferShot:false,deferPrediction:false,predictions:0,speeches:[],cancels:0,prediction:{classCode:3,label:'RAW_PREDICTION',confidence:.9,abstained:false,oodScore:.1,top3:[{code:3,label:'raw',p:.9}],latencyMs:10,abstainReason:null}};
Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices(){return[{lang:'hi-IN'}]},cancel(){window.fixture.cancels++},speak(u){window.fixture.speeches.push({text:u.text,lang:u.lang});u.onstart?.()}}});
window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
window.fetch=async(url,init={})=>{const f=window.fixture; const body=init.body?JSON.parse(init.body):null;const node=body?.nodeId??Number(new URL(url,'http://fixture').searchParams.get('node'));f.requests.push({url,body});
  const response=data=>({ok:true,json:async()=>data});
  if(url.startsWith('/api/water/history'))return response({ok:true,nodeId:node,runs:[],water:[],nextBefore:null});
  if(url.startsWith('/api/command')&&!body)return response({ok:true,command:{...f.commands[node-1]}});
  if(url.startsWith('/api/deterrence')&&!body){const data={ok:true,state:{...f.states[node-1]},events:[],batteryCostPct:0};if(f.deferGuardGet){f.deferGuardGet=false;return await new Promise(resolve=>f.resolveGuardGet=()=>resolve(response(data)))}return response(data)}
  if(url==='/api/command'&&body){let command={...f.commands[node-1],valve:body.valve,valveUntil:body.valve==='open'?Date.now()+body.minutes*60000:null,updatedAt:Date.now()};if(body.valve==='open'&&f.deferStart){f.deferStart=false;return await new Promise(resolve=>f.resolveStart=()=>resolve(response({ok:true,accepted:true,command})))}f.commands[node-1]=command;return response({ok:true,accepted:f.rejectCommand?false:true,code:f.rejectCommand?'obsolete-command':undefined,command})}
  if(url==='/api/deterrence'&&body){const current=f.states[node-1];const state={...current,updatedAt:Date.now(),...(body.action==='stop'?{siren:false,strobe:false,until:null}:body.action==='auto'?{autoArmed:body.autoArmed}:{siren:body.siren??true,strobe:body.strobe??true,until:Date.now()+(body.seconds??20)*1000})};f.states[node-1]=state;return response({ok:true,accepted:true,state,events:[],batteryCostPct:0})}
  if(url==='/api/shot'){if(f.deferShot){f.deferShot=false;return await new Promise(resolve=>f.resolveShot=()=>resolve(response({imageRef:'shot/'+body.id})))}return response({imageRef:'shot/'+body.id})}
  if(url==='/api/diagnose')return response({ok:true});throw new Error('Unexpected fixture fetch '+url);
};
`;
await writeFile(path.join(out, "farmer.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body><div id="root"></div><script>${bootstrap}</script><script>${result.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>`);
console.log(path.join(out, "farmer.html"));
