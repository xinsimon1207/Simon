(() => {
"use strict";
const id="roche-lens", version="1.2.0", name="映迹 · 多图参考", key=Symbol.for(id);
window[key]?.stop();
const api=window.Roche, native=window.fetch, storage=api.storage;
let showSave;let live=true, renderLog, queue=Promise.resolve(), contexts=new Map();
const fresh=()=>({version,enabled:false,base:"",model:"",style:"自然手机摄影",limit:6,people:[],logs:[],focus:"",assist:true});
let db=fresh();
const ready=storage.get(id).then(x=>{if(x){if(![version,"1.1.0","1.0.0"].includes(x.version))throw Error("版本不兼容，已停止写入");db={...fresh(),...x,version}}});
function save(){
 const copy=structuredClone(db);showSave?.("保存中…");
 queue=queue.catch(()=>{}).then(()=>storage.set(id,copy));
 const job=queue;job.then(()=>{if(queue===job)showSave?.("已保存到本机")},()=>{if(queue===job)showSave?.("保存失败，请检查空间");api.ui.toast("映迹保存失败，请检查本地空间")});
 return queue;
}
const parts={face:"脸",hair:"发型",body:"体型",arm:"手臂/纹身",hand:"手",outfit:"服装",full:"全身"};
const all=["face","hair","body","outfit"];
const aliases=p=>[p.name,...p.alias.split(/[,，、]/)].map(x=>x.trim().toLowerCase()).filter(Boolean);
const empty=/无人物|空无一人|纯风景|不含人物|无人(?:物|场景|出镜|街道|风景|空镜|房间|$|[，,。 ])|空镜|没有人|no (?:human|people|person)|empty (?:room|street)|landscape only/i;
const mirror=/镜子|对镜|镜中|mirror/i, pov=/第一[人视]|主观视角|\bpov\b|first.person/i;
function visible(t){
 if(/手臂|前臂|胳膊|纹身|刺青|forearm|\barms?\b|tattoo/i.test(t)&&!/脸和|脸与|face and/.test(t))return ["arm"];
 if(/手部|手指|双手|手掌|手腕|hands? only|close.up of (?:the )?hands?/i.test(t))return ["hand"];
 if(/发丝|头发特写|只露.{0,3}头发|hair only/i.test(t))return ["hair"];
 if(/背影|背对|from behind|back view/i.test(t))return ["hair","body","outfit"];
 if(/脸部|面部|大头照|portrait|face close/i.test(t))return ["face","hair"];
 return all;
}
function namesFor(p,pool){
 const names=aliases(p),tokens=p.name.toLowerCase().trim().split(/\s+/);
 if(tokens.length>1)for(const token of tokens){
 if(/^[a-z]{3,}$/.test(token)&&!pool.some(other=>other!==p&&aliases(other).some(n=>n.split(/\s+/).includes(token))))names.push(token);
 }
 return [...new Set(names)];
}
function modeName(p,v){return !v.includes("face")?"局部参考 · 不锁脸":p.lock?"强锁脸":"自然参考"}
function plan(raw,previewOnly=false){
 const match=raw.match(/\[RL:([a-f0-9]+):([^\]]*)\]/i), ctx=contexts.get(match?.[1]);
 const prompt=raw.replace(/\[RL:[^\]]*\]/ig,"").trim();
 const t=prompt.split(/Avoid:|negative prompt:/i)[0].toLowerCase();
 const pool=db.people, selected=new Map(), isMirror=mirror.test(t), isPOV=pov.test(t)&&!isMirror;
 function add(p,v){if(p&&v.length)selected.set(p,v)}
 if(!empty.test(t)&&!match?.[2].trim().match(/^none$/i)){
 if(ctx&&Date.now()-ctx.time<1800000){
 for(const item of match[2].split(";")){
 const [idx,fields]=item.trim().split("=");
 if(!/^\d+$/.test(idx))continue;
 add(pool.find(p=>p.id===ctx.ids[+idx]),(fields||"").split("+").filter(x=>Object.hasOwn(parts,x)&&x!=="full"));
 }
 }else{
 const clauses=t.split(/[,，。;；\n]|\s+and\s+|和|与/);
 for(const p of pool){
 const clause=clauses.find(s=>namesFor(p,pool).some(a=>/^[a-z0-9]+$/.test(a)?s.split(/[^a-z0-9]+/).includes(a):s.includes(a))&&!/拍摄者|画外|镜头外|不出镜|提到|想起|off.camera|out of frame|photographed by/.test(s));
 if(clause)add(p,visible(clause)===all&&clauses.length<3&&!isPOV?visible(t):visible(clause));
 }
 const focus=pool.find(p=>p.id===db.focus), user=pool.filter(p=>p.role==="用户");
 const me=user.length===1?user[0]:undefined;
 if(!selected.size&&!/画外|不出镜|提到|想起|镜头外|off.camera|out of frame|photographed by/.test(t)&&/^(?:他|她)(?:站在|坐在|躺在|看着|低头|拿着)|自拍|selfie|solo|portrait|男生|女生|1girl|1boy|手臂特写|发丝特写|背影/.test(t))add(focus,visible(t));
 if(/两人|双人|合照|couple|two people/.test(t)&&!isPOV){if(!selected.has(me))add(me,all);if(!selected.has(focus))add(focus,all)}
 if(isPOV&&me){
 const own=t.match(/(?:我的|自己的|my |viewer.s )(手臂|手指|手掌|手|arms?|hands?)/i);
 if(own)add(me,/臂|arm/i.test(own[1])?["arm"]:["hand"]);
 else selected.delete(me);
 }
 }
 }
 if(selected.size===1&&!isPOV&&!/手未入镜|手不入镜|看不到手|hands? out of frame/.test(t)&&/手(?:里|中)?(?:拿|握|持|捧|举|提|端)|拿着手机|握着手机|holding (?:a |the |his |her )?(?:phone|cup|glass)/i.test(t)){
 const [[who,v]]=selected;
 if(v.includes("body")&&!v.includes("hand"))selected.set(who,[...v,"hand"]);
 }
 const rows=[...selected].map(([p,v])=>{
 const ranked=p.images.map(img=>({img,score:img.tags.reduce((s,k)=>s+(v.includes(k)?({face:10,hair:7,arm:12,hand:12}[k]||4):k==="full"&&v.includes("body")?2:0),0)})).filter(x=>x.score).sort((a,b)=>b.score-a.score);
 return {p,v,ranked};
 });
 const refs=[];
 for(let i=0;i<12;i++)for(const row of rows){
 const img=row.ranked[i]?.img;
 if(img&&refs.length<db.limit)refs.push({person:row.p.name,img,row});
 }
 const lines=rows.map(({p,v},i)=>{
 const nums=refs.flatMap((x,j)=>x.row===rows[i]?[j+1]:[]);
 const detail=v.map(k=>p[k]?parts[k]+" "+p[k]:"").filter(Boolean).join(", ");
 const mode=v.includes("face")?(p.lock?"Strict identity: preserve exact facial geometry, eyes, nose, lips and jaw.":"Keep identity and distinctive features, vary expression, gaze, head angle and movement with the story."):"Keep the face outside the frame. Use only visible details.";
 return p.name+" ("+v.join(", ")+") "+(nums.length?"reference #"+nums.join(", #"):"text only")+" "+detail+". "+mode;
 });
 const style=[db.style,/夜|night|暗光/.test(t)?"available low light, slight sensor grain":"available light, soft falloff",isMirror?"credible mirror reflection, phone occlusion, no duplicate subject":isPOV?"eye-level first-person framing, natural foreshortening":"spontaneous off-center framing",rows.length>1?"distinct identities, unposed interaction, independent gaze, never blend faces":"",rows.some(r=>r.v.includes("face"))?"natural skin texture, no beauty filter or fixed smile":"","muted colors, subtle imperfections, respect the original framing"].filter(Boolean);
 return {...(previewOnly?{rows}:{}),prompt:[prompt,...lines,style.join(", ")].join("\n"),refs:refs.map(({person,img})=>({person,img})),people:rows.map(r=>r.p.name+" · "+modeName(r.p,r.v)+" / "+r.v.map(k=>parts[k]).join("、"))};
}
async function contextProvider(c){
 await ready;
 if(!live||!db.enabled||!db.assist||!db.people.length)return "";
 const conv=await api.conversation.get(c.conversationId), members=[c.contact?.id,conv?.contactId,...(conv?.members||[])].filter(Boolean).map(String);
 const list=db.people.filter(p=>!p.bind||(p.role==="用户"?p.bind===String(c.userPersona?.id):members.includes(p.bind)));
 if(!list.length)return "";
 const token=crypto.randomUUID().replaceAll("-","").slice(0,12);
 contexts.set(token,{time:Date.now(),ids:list.map(p=>p.id)});
 if(contexts.size>60)contexts.delete(contexts.keys().next().value);
 return "仅当原规则需要输出[图片]时，在图片提示词同行末尾附上 [RL:"+token+":编号=可见部位+可见部位;编号=可见部位]，无人或无匹配则编号部分写 none。结合对话、人物设定和视角判断实际入镜者，排除画外人，第一视角只标注可见身体，镜面按反射判断。部位仅限 face hair body arm hand outfit。编号表 "+list.map((p,i)=>i+" "+p.role+" "+aliases(p).join("/")).join("; ");
}
function baseURL(s){
 const u=new URL(s);
 if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||/sk-|bearer/i.test(s))throw Error("只填写 HTTPS 接口根地址，不含密钥和查询参数");
 return u.href.replace(/\/+$/,"");
}
function file(data){
 const [h,b]=data.split(","), bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
 return new Blob([bytes],{type:h.slice(5,-7)});
}
let jobNow=null,lastScene="",lastOutput=null,refreshResult;
function prepare(url,opt,job){
 if(!live||!db.enabled||opt?.method!=="POST"||typeof url!=="string"||!db.base||!db.model)return;
 const root=baseURL(db.base)+"/images/", edit=url===root+"edits";
 if(!edit&&url!==root+"generations")return;
 const b=opt.body;
 if(edit?!(b instanceof FormData)||b.get("image")?.name!=="face-lock-reference.png"||b.has("mask")||b.has("image[]"):typeof b!=="string")return;
 const data=edit?Object.fromEntries(b):JSON.parse(b);
 if(!edit&&Object.hasOwn(data,"image"))return;
 if(data.model!==db.model||!data.size||+data.n!==1||typeof data.prompt!=="string"||Object.keys(data).some(k=>!["model","prompt","size","n","image"].includes(k)))return;
 const plain=data.prompt.replace(/^Use the uploaded image as the primary identity and face reference\.[\s\S]*?\n\n/,"");
 let result;
 if(job){
 if(edit||job.record||!plain.includes(job.token)||db.base!==job.base||db.model!==job.model)return;
 result={...job.payload,prompt:plain.replace(job.token,()=>job.payload.prompt)};
 }else result=plan(plain);
 if(result.refs.length===0&&edit&&result.people.length===0&&/Apply the uploaded identity reference only to /.test(data.prompt)){
 const target=data.prompt.match(/Apply the uploaded identity reference only to (.+?)\.Preserve|Apply the uploaded identity reference only to (.+?)\. Preserve/);
 const who=(target?.[1]||target?.[2]||"").toLowerCase();
 const p=db.people.find(x=>aliases(x).includes(who));
 if(p&&!empty.test(plain)&&!plain.includes("[RL:")&&!pov.test(plain))Object.assign(result,plan(p.name+", "+plain));
 }
 const headers=new Headers(opt.headers);
 let body, dest=url;
 if(result.refs.length){
 dest=root+"edits";
 headers.delete("content-type");
 body=new FormData();
 for(const k of ["model","size","n"])body.set(k,data[k]);
 body.set("prompt",result.prompt);
 result.refs.forEach(({img},i)=>body.append("image[]",file(img.data),"ref-"+(i+1)+".jpg"));
 }else if(edit){
 // Keep the native reference unless the scene explicitly excludes people.
 if(!empty.test(plain)&&!result.people.length&&!/\[RL:[a-f0-9]+:none\]/i.test(plain))return;
 dest=root+"generations";
 headers.set("Content-Type","application/json");
 body=JSON.stringify({model:data.model,size:data.size,n:1,prompt:result.prompt});
 }else body=JSON.stringify({...data,prompt:result.prompt});
 return {dest,options:{...opt,body,headers,redirect:"error"},record:{...result,at:Date.now(),route:dest.slice(root.length),status:"发送中"}};
}
const safe=s=>String(s).replace(/(?:bearer\s+|sk-|api[_ -]?key\s*[:=]\s*)[^\s,"]+/ig,"[已隐藏]").slice(0,200);
async function wrapped(url,opt){
 let req;
 const job=jobNow&&typeof opt?.body==="string"&&opt.body.includes(jobNow.token)?jobNow:null;
 try{req=prepare(url,opt,job)}catch{if(!job)api.ui.toast("映迹预处理失败，保留原请求")}
 if(job&&!req){job.blocked=true;throw Error("不匹配的生图配置")}
 if(job)job.record=req.record;
 if(!req)return native.apply(this,arguments);
 const {dest,options,record}=req;
 db.logs.unshift(record);db.logs.length=Math.min(10,db.logs.length);
 function update(s){record.status=s;save().catch(()=>{});renderLog?.()}
 try{
 const res=await native.call(window,dest,options);
 if(res.ok)update("HTTP "+res.status+" · 接口已响应");
 else{
 let msg="";
 try{
 const error=(await res.clone().json()).error;
 msg=String(error?.message||error?.code||"");
 const secret=new Headers(opt.headers).get("authorization")?.replace(/^Bearer\s+/i,"");
 if(secret)msg=msg.replaceAll(secret,"[隐藏]");msg=safe(msg);
 }catch{}
 update("HTTP "+res.status+" "+(msg||safe(res.statusText)));
 }
 return res;
 }catch(e){update("网络错误 / "+safe(e.name));throw e}
}
function sync(){
 if(live&&db.enabled&&window.fetch===native)window.fetch=wrapped;
 if(!db.enabled&&window.fetch===wrapped)window.fetch=native;
}
window[key]={stop(){live=false;if(window.fetch===wrapped)window.fetch=native;contexts.clear();renderLog=null}};
ready.then(sync).catch(()=>api.ui.toast("映迹读取失败"));
async function photo(f){
 if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>20000000)throw Error("仅支持 20 MB 内的 JPG、PNG、WebP");
 const im=await createImageBitmap(f), canvas=document.createElement("canvas"), ratio=Math.min(1,1280/Math.max(im.width,im.height));
 canvas.width=Math.max(1,Math.round(im.width*ratio));canvas.height=Math.max(1,Math.round(im.height*ratio));
 const g=canvas.getContext("2d");g.fillStyle="white";g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(im,0,0,canvas.width,canvas.height);im.close();
 return {data:canvas.toDataURL("image/jpeg",.87),tags:["face"]};
}
function validate(x){
 if(![version,"1.1.0","1.0.0"].includes(x.version)||!Array.isArray(x.people)||!Array.isArray(x.logs)||x.logs.length>10||!Number.isInteger(x.limit)||x.limit<1||x.limit>12)throw Error("备份格式不符");
 for(const p of x.people){
 if(!p.name||!Array.isArray(p.images)||[p.name,p.alias,p.id,p.role,p.bind,...all.concat("arm","hand").map(k=>p[k])].some(v=>typeof v!=="string"))throw Error("人物格式不符");
 }
 for(const im of [...x.people.flatMap(p=>p.images),...x.logs.flatMap(l=>l.refs.map(r=>r.img))]){
 if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(im.data)||!Array.isArray(im.tags))throw Error("图片格式不符");
 }
 return {...fresh(),people:x.people,logs:x.logs,limit:x.limit,style:String(x.style),assist:!!x.assist,focus:String(x.focus||"")};
}
async function mount(el,ctx){
 await ready;
 const host=document.createElement("div");host.style.height="100%";el.replaceChildren(host);
 const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>
 *{box-sizing:border-box}main{height:100%;overflow:auto;background:#f4f4ef;color:#243630;font:14px/1.6 system-ui;padding:18px 15px 90px}section{max-width:680px;margin:auto}header,nav,.row{display:flex;align-items:center;gap:7px;flex-wrap:wrap}header{justify-content:space-between}h2{margin:6px 0}small{color:#60746a}nav{margin:14px 0}button,select,input,textarea{font:inherit;border-radius:11px;background:white;border:1px solid #dbe3de;padding:9px;color:inherit;max-width:100%}button{cursor:pointer}button.on{background:#23564b;color:white}article{background:white;padding:14px;border-radius:18px;margin:12px 0}label{display:block;margin:9px 0}input:not([type=checkbox]),textarea,select{display:block;width:100%}img{width:90px;height:104px;border-radius:10px;object-fit:contain;background:#edf1ec}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.6 system-ui}.bad{color:#a44532}summary{cursor:pointer;padding:10px 0}output{color:#236651}textarea,input,select{font-size:16px}textarea{min-height:100px}button{min-height:44px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}.tile{border:1px solid #dbe3de;border-radius:12px;padding:7px;overflow-wrap:anywhere}.tile img{width:100%;height:145px}.tile small{display:block}.row button{flex:1}article{overflow-wrap:anywhere}details{margin-top:10px}h3{margin:14px 0 7px}</style>
 <main><section><header><h2>映迹 <small> v${version}</small></h2><button>关闭</button></header><small></small><nav></nav><output aria-live="polite"></output><div></div></section></main>`;
 const q=s=>root.querySelector(s), area=q("section>div");
 q("header button").onclick=()=>ctx.ui.closeApp();
 showSave=text=>q("output").textContent=text;let sample=lastScene;let tab=0, current=db.people[0], contacts=[],users=[];
 try{[contacts,users]=await Promise.all([ctx.character.list(),ctx.persona.getUserPersonas()])}catch{}
 function node(parent,tag,text=""){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
 function btn(parent,label,fn,cls=""){const b=node(parent,"button",label);b.className=cls;b.onclick=async()=>{try{await fn()}catch(e){ctx.ui.toast(safe(e.message))}};return b}
 function field(parent,label,obj,k,opts,then){
 const l=node(parent,"label",label), a=node(l,opts?"select":typeof obj[k]==="boolean"?"input":k==="face"||k==="style"?"textarea":"input");
 if(opts)for(const [v,t] of opts)a.add(new Option(t,v));
 if(typeof obj[k]==="boolean"){a.type="checkbox";a.checked=obj[k]}else a.value=obj[k]??"";
 a.onchange=()=>{obj[k]=a.type==="checkbox"?a.checked:k==="limit"?+a.value:a.value.trim();then?.();if(obj===db||db.people.includes(obj))save().catch(()=>{})};
 return a;
 }
 function preview(parent,img){const n=node(parent,"img");n.src=img.data;n.alt="参考图"}
 function draw(){
 q("section>small").textContent=db.enabled?"已启用 · "+db.model:"未启用 · 在接入页配置";
 q("nav").replaceChildren();area.replaceChildren();
 ["人物","接入","记录","备份"].forEach((t,i)=>btn(q("nav"),t,()=>{tab=i;draw()},tab===i?"on":""));
 const box=node(area,"article");
 if(tab===0){
 const row=node(box,"div");row.className="row";
 for(const p of db.people)btn(row,p.name||"未命名",()=>{current=p;draw()},p===current?"on":"");
 btn(row,"＋ 人物",()=>{current={id:crypto.randomUUID(),name:"人物"+(db.people.length+1),role:"角色",bind:"",alias:"",images:[],lock:false,face:"",hair:"",body:"",arm:"",hand:"",outfit:""};db.people.push(current);draw();return save()});
 const p=current;
 if(!p)return void node(box,"p","先添加出镜人物，再为每张图勾选能看清的部位。");
 field(box,"身份",p,"role",["用户","角色","其他"].map(t=>[t,t]),()=>{p.bind="";draw()});
 if(p.role!=="其他"){
 const list=p.role==="用户"?users:contacts;
 field(box,"绑定 Roche 身份",p,"bind",[["","按名称匹配"],...list.map(o=>[o.id,o.name||o.handle||o.id])],()=>{
 const o=list.find(x=>String(x.id)===p.bind);if(o){p.name=o.name||o.handle||p.name;p.alias=o.handle||p.alias}draw()});
 }
 field(box,"姓名",p,"name",null,draw);field(box,"别名（逗号分隔）",p,"alias");
 node(box,"h3","人物参考模式");
 const modes=node(box,"div");modes.className="row";
 const explanation=node(box,"small");
 function paint(){
 Array.from(modes.children).forEach((b,i)=>{const active=!!p.lock===!!i;b.className=active?"on":"";b.setAttribute("aria-pressed",String(active))});
 explanation.textContent=p.lock?"强锁脸 · 脸入镜时强调五官比例与轮廓一致。":"自然参考 · 保留身份，表情、视线和动作随剧情变化。";
 }
 for(const lock of [false,true])btn(modes,lock?"强锁脸":"自然参考",()=>{p.lock=lock;paint();return save()});
 paint();
 for(const k of Object.keys(parts).slice(0,-1))field(box,parts[k],p,k);
 btn(box,"保存人物资料",()=>save(),"on");
 node(box,"p","上传后请校对部位标签，默认仅勾选脸。");
 const up=node(box,"input");up.type="file";up.multiple=true;up.accept="image/jpeg,image/png,image/webp";
 up.onchange=async()=>{try{for(const f of up.files)p.images.push(await photo(f))}catch(e){ctx.ui.toast(e.message)}draw();await save()};
 for(const img of p.images){
 const r=node(box,"div");r.className="row";preview(r,img);
 for(const [k,t] of Object.entries(parts)){
 const l=node(r,"label",t),c=node(l,"input");c.type="checkbox";c.checked=img.tags.includes(k);c.onchange=()=>{img.tags=c.checked?[...img.tags,k]:img.tags.filter(x=>x!==k);save()};
 }
 btn(r,"删除图",()=>{p.images=p.images.filter(x=>x!==img);draw();return save()},"bad");
 }
 btn(box,"删除人物",()=>{if(confirm("删除图库中的此人物？历史快照会保留。")){db.people=db.people.filter(x=>x!==p);current=db.people[0];draw();return save()}},"bad");
 }else if(tab===1){
 node(box,"p","仅用于确认支持 image[] 的直连服务。相同地址和模型的其他插件请求也可能匹配。请勿填写密钥。");
 const draft={base:db.base,model:db.model};
 field(box,"与 Roche 相同的根地址，例如 https://api.openai.com/v1",draft,"base");
 field(box,"与 Roche 完全一致的模型名",draft,"model");
 field(box,"无标注时的默认主角（跨会话）",db,"focus",[["","不推断"],...db.people.map(p=>[p.id,p.name])]);
 field(box,"每次最多提交",db,"limit",Array.from({length:12},(_,i)=>[i+1,String(i+1)]));
 field(box,"画风补充",db,"style");
 field(box,"利用原聊天模型标注出镜者（会发送姓名及别名）",db,"assist");
 btn(box,"保存并启用",()=>{if(!/^[\w./:-]+$/.test(draft.model)||/sk-/i.test(draft.model))throw Error("请核对模型名称");db.base=baseURL(draft.base);db.model=draft.model;db.enabled=true;sync();draw();return save()},"on");
 btn(box,"停止接入",()=>{db.enabled=false;contexts.clear();sync();draw();return save()});
 node(box,"h3","预演与生图");
 node(box,"small","先预演选图，再点「生成图片」确认发送。使用 Roche 全局 OpenAI 兼容配置，需直连，按服务商标准计费。");
 const trial=node(box,"textarea");trial.placeholder="输入人物和场景";trial.value=sample;
 const start=btn(box,"预演匹配",runPreview,"on");
 const out=node(box,"div");out.setAttribute("aria-live","polite");
 const resultBox=node(box,"div");
 function display(){
 resultBox.replaceChildren();
 if(jobNow){node(resultBox,"p","正在生成，请勿刷新或重复提交…");return}
 if(!lastOutput)return;
 const {message,src,scene}=lastOutput;
 node(resultBox,"h3",message);
 node(resultBox,"small","上次请求 · "+scene.slice(0,70));
 if(src){
 const im=node(resultBox,"img");im.style.cssText="display:block;width:100%;height:auto;margin:12px 0";im.alt="生成结果";im.referrerPolicy="no-referrer";
 im.onerror=()=>{im.remove();node(resultBox,"p","图片加载失败，请检查网络或图片链接是否过期。")};
 im.src=src;
 node(resultBox,"small","长按图片保存。这里只临时保留最近一张，刷新页面前请先保存。");
 }
 }
 refreshResult=display;display();
 trial.oninput=()=>{lastScene=sample=trial.value;out.replaceChildren()};
 async function generate(r,scene){
 if(jobNow)return;
 if(!live||!db.enabled||window.fetch!==wrapped)return ctx.ui.toast("请先保存并启用映迹，必要时刷新 Roche");
 if(!ctx.ai?.generateImage)return ctx.ui.toast("当前 Roche 没有提供生图功能");
 if(scene!==trial.value)return runPreview();
 const payload=structuredClone({refs:r.refs,people:r.people,prompt:r.prompt});
 if(!confirm("向 "+db.base+" 发送提示词和 "+r.refs.length+" 张参考图，用 "+db.model+" 生成一张图片？可能产生费用。"+(lastOutput?.src?"请先保存上次结果。":"")))return;
 const job=jobNow={token:"LENS_"+crypto.randomUUID(),payload,base:db.base,model:db.model};
 lastOutput=null;display();resultBox.scrollIntoView?.({block:"nearest"});
 try{
 const src=await ctx.ai.generateImage({prompt:job.token,config:{imageProvider:"openai",corsProxy:false}});
 if(!job.record)lastOutput={scene,message:job.blocked?"已拦截，未发送。请核对 Roche 全局生图根地址、模型及请求格式。":"未捕获到生图请求，请检查 Roche 全局生图开关和 API 配置。"};
 else if(typeof src==="string"&&/^(data:image\/(png|jpeg|webp|gif);base64,|https:\/\/)/i.test(src))lastOutput={scene,src,message:"生成完成 · 参考图 "+payload.refs.length+" 张"};
 else lastOutput={scene,message:"没有取得图片 · "+job.record.status+"。请查看记录，不会自动重试。"};
 }catch{lastOutput={scene,message:job.blocked?"已拦截，未发送。请核对 Roche 全局生图地址和模型。":"生成失败 · "+(job.record?.status||"请检查 Roche 原生生图配置")}}
 finally{jobNow=null;refreshResult?.();if(refreshResult===display)resultBox.scrollIntoView?.({block:"nearest"})}
 }
 function runPreview(){
 lastScene=sample=trial.value;out.replaceChildren();
 if(!sample.trim())return void node(out,"p","请先填写场景。");
 const r=plan(sample,true);
 node(out,"h3","选中 "+r.refs.length+" 张 · 尚未发送");
 if(!r.rows.length)node(out,"p",empty.test(sample)?"识别为无人场景。":"未识别出镜人物，请核对姓名、别名或默认主角。");
 for(const info of r.people)node(out,"p",info);
 const grid=node(out,"div");grid.className="grid";
 r.refs.forEach(({person,img},i)=>{
 const d=node(grid,"div");d.className="tile";preview(d,img);
 node(d,"strong","#"+(i+1)+" "+person);
 const row=r.rows.find(x=>x.p.images.includes(img));
 node(d,"small","匹配 "+img.tags.filter(k=>row.v.includes(k)||k==="full"&&row.v.includes("body")).map(k=>parts[k]).join("、"));
 });
 const scene=sample;
 const submit=btn(out,"生成图片",()=>generate(r,scene),"on");
 submit.style.cssText="width:100%;margin-top:12px;font-size:16px";
 node(out,"small","确认后调用生图接口 · 可能产生费用");
 const skipped=[];
 for(const {p,ranked} of r.rows){
 if(!ranked.length)node(out,"p",p.name+" 没有对应部位的参考图，将使用已有文字特征。");
 p.images.forEach((img,i)=>{if(!r.refs.some(x=>x.img===img))skipped.push([img,p.name+" · 图 "+(i+1),ranked.some(x=>x.img===img)?"超过提交上限":img.tags.length?"可见部位不匹配":"没有标签"])});
 }
 if(skipped.length){
 const more=node(out,"details");node(more,"summary","未选图片及原因（"+skipped.length+"）");
 for(const [img,title,reason] of skipped){const d=node(more,"div");d.className="row";preview(d,img);node(d,"small",title+" · "+reason)}
 }
 const det=node(out,"details");node(det,"summary","查看预演提示词");node(det,"pre",r.prompt);
 }
 if(sample)runPreview();
 }else if(tab===2){
 node(box,"p","最近 10 次接管请求 · HTTP 成功不代表出图成功。");
 btn(box,"清空记录",()=>{db.logs=[];draw();return save()});
 for(const l of db.logs){
 const a=node(area,"article");node(a,"small",new Date(l.at).toLocaleString()+" / "+l.route);
 node(a,"h3",l.refs.length+" 张 · "+l.status);
 node(a,"p",l.people.join("，"));
 const r=node(a,"div");r.className="row";
 for(const ref of l.refs){const d=node(r,"div");preview(d,ref.img);node(d,"div",ref.person)}
 const det=node(a,"details");node(det,"summary","最终提示词");node(det,"pre",l.prompt);
 }
 }else{
 node(box,"p","JSON 包含人物照片、特征和历史提示词。请私密保存。导入会覆盖本地图库与记录并关闭接入。");
 btn(box,"清除全部本地数据",async()=>{if(confirm("清除映迹图库、设置和全部记录？")){db=fresh();current=null;contexts.clear();sync();draw();await save()}},"bad");
 btn(box,"导出 JSON",()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({...db,base:"",model:"",enabled:false})],{type:"application/json"}));a.download="lens-"+version+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)});
 const inp=node(box,"input");inp.type="file";inp.accept=".json";inp.onchange=async()=>{try{const data=validate(JSON.parse(await inp.files[0].text()));if(confirm("确定覆盖图库与记录？")){db=data;contexts.clear();sync();current=db.people[0];draw();await save()}}catch{ctx.ui.toast("导入失败，请检查备份和可用空间")}};
 }
 }
 renderLog=()=>{if(tab===2)draw()};draw();
}
window.RochePlugin.register({id,name,version,chat:{contextProvider},apps:[{id,name,icon:"photo_library",mount,unmount(){refreshResult=null;showSave=null;renderLog=null}}]});
})();
