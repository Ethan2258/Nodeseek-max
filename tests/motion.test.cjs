"use strict";
// 打开、关闭、切换的顺畅度（2026-12-24）：弹窗后面的页面点不到、点外面能关；关掉时淡出不是一帧没了；手机上的设置、侧滑菜单滑进滑出、跟手；
// 换深浅色整页一起变；手机上几处以前不一致的尺寸
const test=require("node:test"),assert=require("node:assert/strict");
const {webkit,devices}=require("playwright"),{launch,open}=require("./harness.cjs"),P=require("./fixtures/pages.cjs");
const ready=p=>p.waitForFunction(()=>performance.getEntriesByName("nsmax:deferred-start").length&&!document.documentElement.hasAttribute("data-nsmax-mounting"));
const seed={"nsmax:migrate:font-sbsb":true,"nspp:settings:www.nodeseek.com":{"attendance":{enabled:false},"modern-theme":{font:"system"}}};
const desktop=(width=1440,height=900)=>({viewport:{width,height},seed});
const phone=(width=390,height=844)=>({viewport:{width,height},device:{...devices["iPhone 13"],viewport:{width,height}},seed});
const engines=(process.env.NSMAX_MOBILE_ENGINES||"chromium,webkit").split(",");
// 从现在起每一帧记一次某个元素的样子（在页面里量，不受测试进程快慢影响）：__watch(找元素的函数, 记什么) → __frames()
const watcher=`window.__watch=(find,read,ms=900)=>{const out=[];const t0=performance.now();window.__done=new Promise(done=>{const tick=()=>{const e=find();out.push(e&&e.getClientRects().length?read(e,getComputedStyle(e)):null);if(performance.now()-t0<ms)requestAnimationFrame(tick);else done(out)};requestAnimationFrame(tick)})}`;
// 把动画定在某一刻再量：__hold(找元素的函数, [第几毫秒…], 记什么)。CI 上的 WebKit 用软件画，第一帧能有几百毫秒，短动画整个夹在两帧之间，逐帧记什么也看不到
const holder=`window.__hold=(find,at,read)=>{window.__held=(async()=>{for(let i=0;i<600;i++){const e=find(),list=e&&e.getClientRects().length?e.getAnimations().filter(a=>a.effect.getComputedTiming().duration>0):[];if(list.length){const all=[...list,...(document.querySelector(".global-mask")?.getAnimations()||[])],out=[];for(const ms of at){for(const a of all){a.pause();a.currentTime=ms}out.push(read(e,getComputedStyle(e)))}for(const a of all)a.play();return out}await new Promise(r=>requestAnimationFrame(r))}return null})();}`;
const hold=(page,find,at,read)=>page.evaluate(`window.__hold(${find},${JSON.stringify(at)},${read})`);
const held=page=>page.evaluate(()=>window.__held);
const watch=(page,find,read,ms)=>page.evaluate(`window.__watch(${find},${read},${ms||900})`);
const frames=page=>page.evaluate(()=>window.__done);
const panel='()=>document.getElementById("nspp-settings")?.shadowRoot?.querySelector("dialog")';
// 打开的动画放完（不按固定毫秒等，机器慢也不会量在半路上）
const settled=(page,find)=>page.waitForFunction(`(()=>{const e=(${find})();return e&&e.getAnimations().every(a=>a.playState==="finished")})()`);
const openSettings=page=>page.getByRole("button",{name:"NodeSeek Max 设置",exact:true}).click();
let chromium;
test.before(async()=>{chromium=await launch();});
test.after(async()=>{await chromium?.close();});

test("电脑：开着设置点后面的帖子标题只关设置、不跳走，后面的行也不跟着悬停；点面板里面不关；抽奖弹窗有填的内容，点外面不关",async()=>{
 const {context,page,errors}=await open(chromium,"https://www.nodeseek.com/",{...desktop(),html:P.listPage()});
 try{
  await ready(page);
  const at=await page.locator(".post-list-item .post-title > a").nth(3).evaluate(e=>{const r=e.getBoundingClientRect();return{x:r.left+4,y:r.top+r.height/2};});
  const behind=()=>page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest(".post-list-item"),at);
  assert.equal(await behind(),true);
  await openSettings(page);
  await page.waitForFunction(`(${panel})()?.open`);
  const box=await page.evaluate(`(()=>{const r=(${panel})().getBoundingClientRect();return{left:r.left,top:r.top,right:r.right}})()`);
  assert.ok(at.x<box.left,"标题露在面板外面，点得到");
  assert.equal(await behind(),false,"面板开着时后面的页面被挡住");
  await page.mouse.click(box.left+200,box.top+24);
  assert.equal(await page.evaluate(`(${panel})().open`),true,"点面板里面不关");
  await page.mouse.click(at.x,at.y);
  await page.waitForFunction(`!(${panel})().open`);
  await page.waitForFunction(()=>!document.querySelector("[data-nsmax-leaving]"));
  assert.equal(new URL(page.url()).pathname,"/","没有点进帖子");
  await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="NodeSeek Max 设置");
  assert.equal(await behind(),true,"关掉以后照常能点");
  assert.equal(await page.locator("[data-nsmax-shield]").count(),0);
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 const draft=await open(chromium,"https://www.nodeseek.com/new-discussion",{...desktop(),html:P.newPostPage()});
 try{
  await ready(draft.page);
  await draft.page.locator(".nsmax-lucky-trigger").click();
  await draft.page.locator(".nsmax-lucky-dialog input[type=text]").first().fill("50 鸡腿");
  await draft.page.mouse.click(60,250);
  assert.equal(await draft.page.locator(".nsmax-lucky-dialog[open]").count(),1);
  assert.equal(await draft.page.locator(".nsmax-lucky-dialog input[type=text]").first().inputValue(),"50 鸡腿");
  await draft.page.keyboard.press("Escape");
  await draft.page.waitForFunction(()=>!document.querySelector(".nsmax-lucky-dialog,[data-nsmax-shield]"));
  assert.deepEqual(draft.errors,[]);
 }finally{await draft.context.close();}
});

// 以前没有测试打开过这个提示框；它的「稍后提醒」是 <form method="dialog"> 的提交，浏览器自己关对话框、不经过脚本里的 close()
test("有新版本的提示框：点「稍后提醒」、点外面、按 Esc 都能关，关掉以后页面照常能点，没有留下挡板；提示框在正中间",async()=>{
 const newer=`{const at=window.GM_xmlhttpRequest;window.GM_xmlhttpRequest=details=>/\\.meta\\.js/.test(details.url)?(setTimeout(()=>details.onload({status:200,responseText:"// ==UserScript==\\n// @version 99.0.0\\n// ==/UserScript=="}),0),{abort(){}}):at(details);}`;
 for(const device of [desktop(),phone()]){
  const touch=!!device.device;
  const {context,page,errors}=await open(chromium,"https://www.nodeseek.com/",{...device,html:P.listPage(),scriptSource:newer+require("node:fs").readFileSync(process.env.NSMAX_SCRIPT_PATH||require("node:path").join(__dirname,"../nodeseek-max.user.js"),"utf8")});
  const box=page.locator(".nspp-confirm-dialog");
  const ask=async()=>{
   await openSettings(page);
   await page.waitForFunction(`(${panel})()?.open`);
   if(!await box.count())await page.locator("#nspp-settings").getByRole("button",{name:"检查更新",exact:true}).first().click();
   await box.waitFor({state:"visible"});
  };
  const closed=async(label)=>{
   await page.waitForFunction(()=>!document.querySelector(".nspp-confirm-dialog"),null,{timeout:3000});
   await page.keyboard.press("Escape");
   await page.waitForFunction(`!(${panel})()?.open`);
   await page.waitForFunction(()=>!document.querySelector("[data-nsmax-leaving]"));
   assert.equal(await page.locator("[data-nsmax-shield]").count(),0,`${label}：挡板收走了`);
   assert.equal(await page.evaluate(()=>!!document.elementFromPoint(innerWidth/2,300)?.closest("#nsk-body,#nsk-frame")),true,`${label}：后面的页面点得到`);
   assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute("data-nsmax-mobile-lock")),false,`${label}：页面能滚`);
  };
  try{
   await ready(page);
   await ask();
   const at=await box.evaluate(async e=>{await Promise.all(e.getAnimations().map(a=>a.finished));const r=e.getBoundingClientRect(),all=[...document.querySelectorAll("body>[data-nsmax-shield]")].at(-1).getBoundingClientRect();return{side:r.left-all.left-(all.right-r.right),end:r.top-all.top-(all.bottom-r.bottom),left:r.left,button:e.querySelector("button").offsetHeight}});
   assert.ok(Math.abs(at.side)<=1&&Math.abs(at.end)<=1&&at.left>=16,`在正中间：${JSON.stringify(at)}`);
   if(touch)assert.equal(at.button,44);
   await box.getByRole("button",{name:"稍后提醒",exact:true}).click();await closed("稍后提醒");
   await ask();await page.keyboard.press("Escape");await closed("Esc");
   await ask();await page.mouse.click(touch?195:200,touch?60:880);await closed("点外面");
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
});

test("电脑：设置、屏蔽词菜单、深浅色菜单、抽奖弹窗、资料卡关掉时淡出再收走；淡出途中点不到、焦点已经还回去，马上再开也正常；减弱动态时当场收走",async()=>{
 const fade='(e,s)=>+s.opacity';
 const faded=(list,label)=>{
  const gone=list.indexOf(null);
  assert.ok(gone>0,`${label}：最后收走了 ${JSON.stringify(list)}`);
  assert.ok(list.slice(0,gone).some(v=>v>0.02&&v<0.98),`${label}：中间有半透明的帧 ${JSON.stringify(list)}`);
  assert.ok(list.slice(gone).every(v=>v===null),`${label}：收走以后不再闪出来 ${JSON.stringify(list)}`);
 };
 const {context,page,errors}=await open(chromium,"https://www.nodeseek.com/",{...desktop(),html:P.listPage(),init:watcher});
 try{
  await ready(page);
  await openSettings(page);await page.waitForFunction(`(${panel})()?.open`);await settled(page,panel);
  await watch(page,panel,fade);await page.keyboard.press("Escape");
  const mid=await page.evaluate(`(()=>{const d=(${panel})();return{open:d.open,inert:d.inert,focus:document.activeElement?.getAttribute("aria-label")}})()`);
  assert.equal(mid.open,false,"关掉是当场的");assert.equal(mid.focus,"NodeSeek Max 设置");
  faded(await frames(page),"设置");
  // 淡出途中再打开
  await openSettings(page);await page.waitForFunction(`(${panel})()?.open`);await settled(page,panel);
  await page.evaluate(`(()=>{const d=(${panel})();d.close();document.querySelector('[aria-label="NodeSeek Max 设置"]').click()})()`);
  await page.waitForTimeout(500);await settled(page,panel);
  assert.deepEqual(await page.evaluate(`(()=>{const d=(${panel})(),s=getComputedStyle(d);return{open:d.open,inert:d.inert,opacity:s.opacity,display:s.display,leaving:d.hasAttribute("data-nsmax-leaving"),inline:d.style.display}})()`),{open:true,inert:false,opacity:"1",display:"flex",leaving:false,inline:""});
  await page.keyboard.press("Escape");await page.waitForFunction(`!(${panel})().matches(":popover-open")`);
  for(const [name,kind] of [["关键词屏蔽","keywords"],["深浅色","colors"]]){
   const button=page.getByRole("button",{name,exact:true});
   await button.click();await page.waitForSelector(`.nsmax-pop[data-kind=${kind}]`);await settled(page,'()=>document.querySelector(".nsmax-pop")');
   await watch(page,'()=>document.querySelector(".nsmax-pop")',fade);await page.keyboard.press("Escape");
   assert.equal(await button.getAttribute("aria-expanded"),"false");
   faded(await frames(page),name);
   assert.equal(await page.locator(".nsmax-pop").count(),0);
  }
  // 两个菜单换着开：前一个马上让位，不叠在一起
  await page.getByRole("button",{name:"关键词屏蔽",exact:true}).click();await page.waitForSelector(".nsmax-pop[data-kind=keywords]");
  await page.getByRole("button",{name:"深浅色",exact:true}).click();
  assert.deepEqual(await page.locator(".nsmax-pop").evaluateAll(list=>list.map(e=>e.dataset.kind)),["colors"]);
  await page.keyboard.press("Escape");
  await page.emulateMedia({reducedMotion:"reduce"});
  await openSettings(page);await page.waitForFunction(`(${panel})()?.open`);
  assert.equal(await page.evaluate(`(()=>{const d=(${panel})();d.close();return d.matches(":popover-open")||d.getClientRects().length>0})()`),false,"减弱动态：当场收走");
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 const post=await open(chromium,"https://www.nodeseek.com/post-1000-1",{...desktop(),html:P.postPage(),init:watcher});
 try{
  await ready(post.page);
  await post.page.mouse.move(5,5);
  await post.page.locator(".nsmax-author-who a, .nsmax-author-name").first().hover();
  await post.page.waitForSelector(".nsmax-person-pop");await settled(post.page,'()=>document.querySelector(".nsmax-person-pop")');
  await watch(post.page,'()=>document.querySelector(".nsmax-person-pop")',fade);await post.page.keyboard.press("Escape");
  faded(await frames(post.page),"资料卡");
  assert.equal(await post.page.locator(".nsmax-person-pop").count(),0);
  assert.deepEqual(post.errors,[]);
 }finally{await post.context.close();}
});

test("换深浅色：底色、标题、版块文字同一帧一起变，不会有深底配深字的一瞬间；换完不留标记，减弱动态时也一样",async()=>{
 for(const reducedMotion of ["no-preference","reduce"])for(const size of [desktop(),phone()]){
  const mobile=size.viewport.width<700;
  const {context,page,errors}=await open(chromium,"https://www.nodeseek.com/",{...size,html:P.listPage({mobile}),init:watcher});
  try{
   await page.emulateMedia({reducedMotion});
   await ready(page);
   const look='(e,s)=>[s.backgroundColor,getComputedStyle(document.querySelector(".post-list-item .post-title > a")).color,getComputedStyle(document.querySelector("#nsk-head ul.nav-menu>li>a, ul.mobile-nav a")).color].join(" | ")';
   for(const name of ["深色","浅色"]){
    await page.getByRole("button",{name:"深浅色",exact:true}).click();
    const item=page.getByRole("menuitemradio",{name,exact:true});
    await item.waitFor();await settled(page,'()=>document.querySelector(".nsmax-pop")');
    await watch(page,"()=>document.body",look);await item.click();
    const seen=[...new Set(await frames(page))];
    assert.equal(seen.length,2,`${mobile?"手机":"电脑"} ${reducedMotion} 换到${name}：只有换之前、换之后两种样子 ${JSON.stringify(seen)}`);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute("data-nsmax-dark")),name==="深色");
   }
   await page.waitForFunction(()=>!document.documentElement.hasAttribute("data-nsmax-color-switch"));
   // 在设置里选：面板和后面的页面也是同一帧一起变
   await openSettings(page);await page.waitForFunction(`(${panel})()?.open`);await settled(page,panel);
   const both='(e,s)=>[getComputedStyle(document.body).backgroundColor,s.backgroundColor,getComputedStyle(e.querySelector("h2")).color].join(" | ")';
   await watch(page,panel,both);await page.locator("#nspp-settings").getByRole("radio",{name:"深色",exact:true}).click();
   const seen=[...new Set(await frames(page))];
   assert.equal(seen.length,2,`${mobile?"手机":"电脑"} ${reducedMotion} 在设置里换：${JSON.stringify(seen)}`);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
});

// 换颜色时停在原地的那一下（2026-12-28）：颜色变量挂在 <html> 上，一换整页每个元素都要重算样式，95 行的首页 4000 多个，画面停 0.1 秒（4 倍降速 0.4 秒）才开始淡。
// 屏幕外的行、楼层先不算，淡完再趁空闲补
const switchTo=async(page,name)=>{
 await page.getByRole("button",{name:"深浅色",exact:true}).click();
 const item=page.getByRole("menuitemradio",{name,exact:true});
 await item.waitFor();await settled(page,'()=>document.querySelector(".nsmax-pop")');
 return item;
};
const longPost=()=>P.postPage().replace(/<ul class="comments">[\s\S]*?<\/ul>/,()=>`<ul class="comments">${Array.from({length:60},(_,i)=>P.comment(i+1,20+i%9,"用户"+i%9,`第 ${i+1} 条回复，<a href="https://example.com/${i}">链接</a>`)).join("")}</ul>`);
const LONG=[["https://www.nodeseek.com/",()=>P.listPage({count:95}),"ul.post-list>li.post-list-item"],["https://www.nodeseek.com/post-1000-1",longPost,"ul.comments>li.content-item"]];
test("换深浅色：画面开始淡之前只算屏幕上看得到的，屏幕外的行、楼层等淡完再算",async()=>{
 // 记下点下去、开始淡这两刻
 const init='{const start=Document.prototype.startViewTransition;Document.prototype.startViewTransition=function(change){performance.mark("t:go");const fade=start.call(this,change);fade.ready.then(()=>performance.mark("t:fade"));return fade;}}';
 for(const [url,html,rows] of LONG){
  const {context,page,errors}=await open(chromium,url,{...desktop(1280,900),html:html(),init});
  try{
   await ready(page);
   await page.waitForFunction(rows=>[...document.querySelectorAll("#nsk-body-left "+rows)].every(row=>row.hasAttribute("data-nsmax-cv-done")),rows,{timeout:20e3});
   const [all,far]=await page.evaluate(rows=>{
    const drawn=[...document.querySelectorAll("body, body *")].filter(e=>e.checkVisibility()),off=new Set([...document.querySelectorAll("#nsk-body-left "+rows)].filter(row=>{const r=row.getBoundingClientRect();return r.bottom<=0||r.top>=innerHeight}));
    return[drawn.length,drawn.filter(e=>off.has(e.closest(rows))).length];
   },rows);
   assert.ok(far>all*.6,`大半在屏幕外：${far} / ${all}`);
   const cdp=await context.newCDPSession(page),events=[];cdp.on("Tracing.dataCollected",({value})=>events.push(...value));
   const item=await switchTo(page,"深色");
   await cdp.send("Tracing.start",{transferMode:"ReportEvents",traceConfig:{includedCategories:["devtools.timeline","blink.user_timing"]}});
   await item.click();
   await page.waitForFunction(()=>performance.getEntriesByName("t:fade").length&&!document.documentElement.hasAttribute("data-nsmax-color-switch"));
   const done=new Promise(resolve=>cdp.once("Tracing.tracingComplete",resolve));await cdp.send("Tracing.end");await done;
   const when=name=>events.find(e=>e.name===name).ts,from=when("t:go"),to=when("t:fade");
   const most=Math.max(...events.filter(e=>e.name==="UpdateLayoutTree"&&e.ts>=from&&e.ts<=to).map(e=>e.args.elementCount||0));
   assert.ok(most>0&&most<all*.5,`${url} 一次算了 ${most} 个，整页 ${all} 个，屏幕外的行里有 ${far} 个`);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
});

for(const engine of engines){
 let browser;
 test(`${engine} 停在长页面中间换深浅色：页面不变长变短、正在看的行不动；马上往下滚，滚到的行看得见；最后每一行都换好，不留东西`,async()=>{
  for(const [url,html,rows] of LONG){
   const {context,page,errors}=await open(browser,url,{...desktop(1280,900),html:html(),css:"*{overflow-anchor:none!important}",init:watcher});
   try{
    await ready(page);
    await page.waitForFunction(rows=>[...document.querySelectorAll("#nsk-body-left "+rows)].every(row=>row.hasAttribute("data-nsmax-cv-done")),rows,{timeout:20e3});
    const list="#nsk-body-left "+rows;
    await page.evaluate(list=>{const all=document.querySelectorAll(list);all[30].scrollIntoView({block:"start",behavior:"instant"});scrollBy({top:-80,behavior:"instant"});},list);
    await page.waitForTimeout(400);
    const place=`()=>[document.documentElement.scrollHeight,Math.round(document.querySelectorAll(${JSON.stringify(list)})[32].getBoundingClientRect().top*10)/10].join(" / ")`;
    const before=await page.evaluate(`(${place})()`);
    let item=await switchTo(page,"深色");
    await watch(page,"()=>document.body",place,1500);await item.click();
    assert.deepEqual([...new Set(await frames(page))],[before],`${url} 换的时候`);
    const state=()=>page.evaluate(list=>{const all=[...document.querySelectorAll(list)],look=row=>getComputedStyle(row.querySelector(".post-title a, article.post-content p")).color;return{looks:[...new Set(all.map(look))],left:all.filter(row=>row.hasAttribute("style")).length,cv:[...new Set(all.map(row=>getComputedStyle(row).contentVisibility))]}},list);
    await page.waitForFunction(list=>![...document.querySelectorAll(list)].some(row=>row.hasAttribute("style")),list);
    const dark=await state();
    assert.deepEqual([dark.left,dark.cv],[0,["visible"]],`${url} ${JSON.stringify(dark)}`);
    // 点完马上往下滚：滚到的行当场画出来，颜色也是换好的
    item=await switchTo(page,"浅色");
    const seen=await page.evaluate(async list=>{
     [...document.querySelectorAll('[role="menuitemradio"]')].find(e=>/浅色/.test(e.textContent)&&!/深/.test(e.textContent)).click();
     const frame=()=>new Promise(requestAnimationFrame);
     while(document.documentElement.hasAttribute("data-nsmax-dark"))await frame();
     scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"});await frame();await frame();await frame();
     const rows=[...document.querySelectorAll(list)].filter(row=>{const r=row.getBoundingClientRect();return r.bottom>60&&r.top<innerHeight});
     return{rows:rows.length,blank:rows.filter(row=>!row.querySelector(".post-title a, article.post-content p").checkVisibility({contentVisibilityAuto:true})).length};
    },list);
    assert.ok(seen.rows>0);assert.equal(seen.blank,0,`${url} 滚到的行是空白的：${JSON.stringify(seen)}`);
    await page.waitForFunction(list=>![...document.querySelectorAll(list)].some(row=>row.hasAttribute("style"))&&!document.documentElement.hasAttribute("data-nsmax-color-switch"),list);
    const light=await state();
    assert.deepEqual([light.left,light.cv],[0,["visible"]],`${url} ${JSON.stringify(light)}`);
    // 列表里有一行是看过的，字色淡一档：深色、浅色各有几种字色一样多，没有哪一行还留着换之前的
    assert.equal(light.looks.length,dark.looks.length);
    assert.deepEqual(light.looks.filter(look=>dark.looks.includes(look)),[],JSON.stringify([dark.looks,light.looks]));
    // 换完马上滚到别处、紧接着又换：刚才在屏幕外、现在看得见的行，哪一帧都不能空着；停在最后选的那个颜色，也不留东西
    await switchTo(page,"深色");
    const blank=await page.evaluate(async list=>{
     const root=document.documentElement,pick=name=>[...document.querySelectorAll('[role="menuitemradio"]')].find(e=>e.textContent.trim().startsWith(name)).click(),frame=()=>new Promise(requestAnimationFrame);
     const empty=()=>[...document.querySelectorAll(list)].filter(row=>{const r=row.getBoundingClientRect();return r.bottom>60&&r.top<innerHeight&&!row.querySelector(".post-title a, article.post-content p").checkVisibility({contentVisibilityAuto:true})}).length;
     pick("深色");while(!root.hasAttribute("data-nsmax-dark"))await frame();
     scrollTo({top:0,behavior:"instant"});await frame();await frame();
     document.querySelector('.nsmax-header-action[aria-label*="深浅色"], button[aria-label*="深浅色"]').click();
     while(![...document.querySelectorAll('[role="menuitemradio"]')].length)await frame();
     pick("浅色");let most=0;
     for(const from=performance.now();performance.now()-from<900;){await frame();most=Math.max(most,empty());}
     return most;
    },list);
    assert.equal(blank,0,`${url} 滚过去又换一次`);
    await page.waitForFunction(()=>!document.documentElement.hasAttribute("data-nsmax-color-switch")&&!document.documentElement.hasAttribute("data-nsmax-dark"));
    await page.waitForFunction(list=>![...document.querySelectorAll(list)].some(row=>row.hasAttribute("style")),list);
    assert.deepEqual((await state()).looks,light.looks);
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
 // 屏幕外的楼层淡完才一批批放开。还没轮到的那一层里的「#楼号」这时就点：里面没有版面，浏览器不知道跳到哪
 test(`${engine} 刚换完深浅色就点「#楼号」：屏幕外楼层里的那一条照样跳得到`,async()=>{
  const floors=Array.from({length:40},(_,i)=>i===29?P.comment(30,130,"user30",'<a href="/space/129">@user29</a> <a href="/post-1000-1#29">#29</a> 楼中楼里的一条'):P.comment(i+1,101+i,"user"+(i+1),i===1?'看 <a href="/post-1000-1#30" class="far">#30</a> 说的':"第 "+(i+1)+" 层，写得长一点，长到要折行才放得下，不然一屏能装下太多层。".repeat(3)));
  const html=P.postPage().replace(/<ul class="comments">[\s\S]*?<\/ul>/,()=>'<ul class="comments">'+floors.join("")+"</ul>");
  // 空闲的时候一直轮不到：等着放开的楼层就一直藏着，点下去的时机才是固定的
  const init='(()=>{if(window.top!==window)return;const idle=window.requestIdleCallback?.bind(window),timer=window.setTimeout.bind(window);window.__hold=false;if(idle)window.requestIdleCallback=(run,options)=>window.__hold?0:idle(run,options);window.setTimeout=(run,ms,...rest)=>window.__hold&&ms===200?0:timer(run,ms,...rest);})();';
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{...desktop(1280,900),html,init});
  try{
   await ready(page);
   await page.waitForSelector(".nsmax-nested-replies > li[id='30']",{state:"attached"});
   await page.waitForFunction(()=>[...document.querySelectorAll("#nsk-body-left ul.comments > li.content-item")].every(row=>row.hasAttribute("data-nsmax-cv-done")),null,{timeout:20e3});
   await page.evaluate(()=>document.getElementById("2").scrollIntoView({block:"center",behavior:"instant"}));
   await page.waitForTimeout(400);
   const item=await switchTo(page,"深色");
   await page.evaluate(()=>{window.__hold=true});
   await item.click();
   await page.waitForFunction(()=>document.documentElement.hasAttribute("data-nsmax-dark")&&!document.documentElement.hasAttribute("data-nsmax-color-switch"));
   await page.waitForTimeout(300);
   assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById("29")).contentVisibility),"hidden","这一层还没放开");
   await page.locator("a.far").click();
   await page.waitForTimeout(900);
   const s=await page.evaluate(()=>{const r=document.getElementById("30").getBoundingClientRect();return{hash:location.hash,top:Math.round(r.top),height:Math.round(r.height),screen:innerHeight}});
   assert.equal(s.hash,"#30");
   assert.ok(s.height>10&&s.top>=0&&s.top<s.screen-20,JSON.stringify(s));
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 });
 test(`${engine} 帖子里有表情贴图：换深浅色时楼层不变高变矮（以前深色每张贴图高 4px，下面的楼层跟着挪）`,async()=>{
  const face='<img class="sticker" src="/static/image/sticker/ac/01.png" alt="ac01">';
  const html=P.postPage().replace(/<ul class="comments">[\s\S]*?<\/ul>/,()=>`<ul class="comments">${[face,"前面的字 "+face+" 后面的字",face+face+"<br>"+face].map((body,i)=>P.comment(i+1,20+i,"用户"+i,body)).join("")}${P.comment(4,30,"用户4","没有贴图")}</ul>`);
  for(const size of [desktop(),phone()]){
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{...size,html,beforeNavigate:page=>page.route("**/sticker/ac/01.png",route=>route.fulfill({contentType:"image/svg+xml",body:"<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><circle cx='60' cy='60' r='50' fill='#fa0'/></svg>"}))});
   try{
    await ready(page);
    await page.waitForFunction(()=>[...document.querySelectorAll("img.sticker")].every(image=>image.naturalWidth));
    const read=()=>page.evaluate(()=>[...document.querySelectorAll("ul.comments>li.content-item")].map(li=>{const r=li.getBoundingClientRect();return[li.id,Math.round((r.top+scrollY)*10)/10,Math.round(r.height*10)/10].join(" ")}));
    const light=await read();
    await (await switchTo(page,"深色")).click();
    await page.waitForFunction(()=>document.documentElement.hasAttribute("data-nsmax-dark")&&!document.documentElement.hasAttribute("data-nsmax-color-switch"));
    assert.deepEqual(await read(),light);
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
 test.before(async()=>{browser=engine==="webkit"?await webkit.launch():await launch();});
 test.after(async()=>{await browser?.close();});
 test(`${engine} 手机：设置从底下滑上来、滑下去；侧滑菜单整块平移、遮罩淡入淡出；面板跟着手指走，划够了关、没划够弹回去`,async()=>{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{...phone(),html:P.listPage({mobile:true}),init:holder});
  try{
   await ready(page);
   const top='(e)=>Math.round(e.getBoundingClientRect().top)';
   await hold(page,panel,[0,60],top);await openSettings(page);
   const up=await held(page);
   assert.ok(up&&up[0]>=840&&up[1]>40&&up[1]<up[0],`打开时从底下滑上来 ${JSON.stringify(up)}`);
   await page.waitForFunction(`(${panel})().getBoundingClientRect().top===0`);
   await page.evaluate(`(${panel})().close();window.__hold(${panel},[0,60],${top})`);
   const down=await held(page);
   assert.ok(down&&down[0]===0&&down[1]>40,`关掉时滑下去再收走 ${JSON.stringify(down)}`);
   await page.waitForFunction(`!(${panel})().getClientRects().length`);
   const drawer=page.locator("#left-slide-panel"),menu=page.getByRole("button",{name:"打开菜单",exact:true}),side='()=>document.getElementById("left-slide-panel")';
   const state='(e)=>{const m=document.querySelector(".global-mask"),s=getComputedStyle(m);return{x:Math.round(e.getBoundingClientRect().left),left:e.offsetLeft,hidden:getComputedStyle(e).visibility==="hidden",mask:s.visibility==="hidden"?0:+(+s.opacity).toFixed(2)}}';
   const now=()=>page.evaluate(`(${state})(document.getElementById("left-slide-panel"))`);
   await hold(page,side,[0,40],state);await menu.tap();
   const slid=await held(page);
   assert.ok(slid&&slid[0].x<=-300&&slid[1].x<-20&&slid[1].x>-290,`打开时一路滑进来 ${JSON.stringify(slid)}`);
   assert.ok(slid[0].mask===0&&slid[1].mask>0.05&&slid[1].mask<0.95,`遮罩淡入 ${JSON.stringify(slid)}`);
   assert.ok(slid.every(v=>v.left===0&&!v.hidden),"动的是平移，不是 left（不用每帧重新排版）");
   await page.waitForFunction(()=>!document.getElementById("left-slide-panel").getAnimations().length&&!document.querySelector(".global-mask").getAnimations().length);
   assert.deepEqual(await now(),{x:0,left:0,hidden:false,mask:1});
   const touch=(type,x,y)=>drawer.dispatchEvent(type,{touches:type==="touchend"?[]:[{identifier:0,clientX:x,clientY:y}],changedTouches:[{identifier:0,clientX:x,clientY:y}]});
   // 划一点点就松手：跟着走了 40px，再弹回原位
   await touch("touchstart",250,300);await touch("touchmove",240,301);await touch("touchmove",200,303);
   const little=await now();assert.equal(little.x,-40,JSON.stringify(little));assert.ok(little.mask<0.95,JSON.stringify(little));
   await page.waitForTimeout(150);await touch("touchend",200,303);
   assert.equal(await drawer.getAttribute("aria-modal"),"true");
   await page.waitForFunction(()=>document.getElementById("left-slide-panel").getBoundingClientRect().left===0);
   // 上下划是滚动面板，不跟着横着走
   await touch("touchstart",250,300);await touch("touchmove",246,270);await touch("touchmove",150,240);
   assert.equal((await now()).x,0);await touch("touchend",150,240);assert.equal(await drawer.getAttribute("aria-modal"),"true");
   // 划够了：从手指停的地方接着滑出去，不跳回来再走
   await touch("touchstart",250,300);await touch("touchmove",240,301);await touch("touchmove",120,303);
   assert.equal((await now()).x,-120);
   await hold(page,side,[0,60],state);await touch("touchend",120,303);
   const out=await held(page);
   assert.equal(await drawer.getAttribute("aria-modal"),"false");
   assert.ok(out&&Math.abs(out[0].x+120)<=1&&out[1].x<-130&&!out[1].hidden,`接着往外滑 ${JSON.stringify(out)}`);
   await page.waitForFunction(()=>getComputedStyle(document.getElementById("left-slide-panel")).visibility==="hidden");
   const gone=await now();assert.ok(gone.x<=-300&&gone.mask===0,JSON.stringify(gone));
   await page.waitForFunction(()=>document.body.style.position!=="fixed");
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 });
 test(`${engine} 手机：在页面顶上不露出「回到顶部」；通知页标签和按钮排在一行；私信的刷新是圆的；几处输入框、下拉、按钮都是 44px 高`,async()=>{
  const at=async(url,html,run)=>{const {context,page,errors}=await open(browser,"https://www.nodeseek.com"+url,{...phone(),html});try{await ready(page);await run(page);assert.deepEqual(errors,[]);}finally{await context.close();}};
  await at("/post-1000-1",P.postPage({mobile:true}),async page=>{
   const shown=()=>page.evaluate(()=>getComputedStyle(document.querySelector("#fast-nav-button-group")).opacity);
   assert.equal(await shown(),"0","刚打开就在顶上，不用回顶部");
   await page.evaluate(()=>scrollTo(0,900));await page.waitForTimeout(400);await page.evaluate(()=>scrollTo(0,600));
   await page.waitForFunction(()=>getComputedStyle(document.querySelector("#fast-nav-button-group")).opacity==="1");
   await page.evaluate(()=>scrollTo(0,0));await page.waitForFunction(()=>getComputedStyle(document.querySelector("#fast-nav-button-group")).opacity==="0");
  });
  await at("/notification#/atMe",P.messageCenterPage({mobile:true}),async page=>{
   await page.waitForSelector(".nsmax-notice-refresh");
   const row=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),tab=r(".nsmax-message-tabs>a"),fresh=r(".nsmax-notice-refresh"),read=r(".nspp-messages-top-actions>button");return{tab:tab.top+tab.height/2,fresh:fresh.top+fresh.height/2,read:read.top+read.height/2,w:fresh.width,h:fresh.height};});
   assert.ok(Math.abs(row.fresh-row.read)<1&&Math.abs(row.fresh-row.tab)<6,JSON.stringify(row));assert.ok(Math.abs(row.w-32)<.5&&Math.abs(row.h-32)<.5,JSON.stringify(row));
   assert.equal(await page.locator(".nsmax-notice-refresh").getAttribute("aria-label"),"刷新通知");
  });
  await at("/notification#/message?mode=list",P.messageCenterPage({mobile:true}),async page=>{
   await page.waitForFunction(()=>document.querySelector(".nspp-messages-refresh")?.getClientRects().length);
   const size=await page.evaluate(()=>{const r=document.querySelector(".nspp-messages-refresh").getBoundingClientRect(),i=document.querySelector(".nspp-messages-sidebar .nspp-messages-search>input").getBoundingClientRect();return{w:r.width,h:r.height,input:i.height};});
   assert.ok(Math.abs(size.w-34)<.5&&Math.abs(size.h-34)<.5&&Math.abs(size.input-size.h)<.5,JSON.stringify(size));
  });
  for(const [url,html,selector] of [["/lucky",P.luckyPage({mobile:true}),".sample-panel>form input:not([type=checkbox])"],["/new-discussion",P.newPostPage({mobile:true}),".topic-select select"],["/setting",P.settingPage({mobile:true}),"[data-nsmax-setting-actions]>.btn"],["/board",P.boardRealPage({mobile:true}),".nsmax-checkin-button"]])await at(url,html,async page=>{
   await page.waitForSelector(selector);
   const heights=await page.locator(selector).evaluateAll(list=>list.filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect().height));
   assert.ok(heights.length&&heights.every(h=>Math.abs(h-44)<.5),`${url} ${JSON.stringify(heights)}`);
  });
 });
}

test("中文和数字混排的一行不用等宽字体：成员资料、签到四格、今日鸡腿、账簿和管理记录的时间",async()=>{
 for(const [url,html,selector] of [["/fans?type=follow",P.fansPage(),".nsmax-member-stats"],["/board",P.boardRealPage(),".nsmax-checkin-stats dd"],["/progress",P.progressPage(),".nsmax-progress-item-num"],["/credit",P.creditPage(),".credit-table tbody td:nth-child(4)"],["/ruling",P.rulingPage(),".ruling-log tbody td:last-child"]]){
  const {context,page,errors}=await open(chromium,"https://www.nodeseek.com"+url,{...desktop(),html});
  try{
   await ready(page);await page.waitForSelector(selector);
   const fonts=await page.locator(selector).evaluateAll(list=>list.map(e=>[getComputedStyle(e).fontFamily,getComputedStyle(e).fontVariantNumeric]));
   assert.ok(fonts.length&&fonts.every(([family,numeric])=>!/^ui-monospace/.test(family)&&numeric==="tabular-nums"),`${url} ${JSON.stringify(fonts[0])}`);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
});
