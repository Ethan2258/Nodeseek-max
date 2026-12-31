"use strict";
// 每轮整页整理（页面一变就把各模块的整理跑一遍）少查整页（2026-11-29）：帖子楼层多了以后，每轮都把整页每个元素拿来试一遍的查找
// 一个约 0.5–2ms（4 倍降速），一轮几十个。这里数次数（不看耗时，机器忙不忙都一样）：已经看过、不用管的链接不再往上找框，
// 没有备注时不查作者名，只读标签、代码块、资料卡不再用要试遍整页的选择器
const test=require("node:test"),assert=require("node:assert/strict");
const {launch,open}=require("./harness.cjs"),P=require("./fixtures/pages.cjs");
const seed={"nspp:settings:www.nodeseek.com":{"attendance":{enabled:false},"modern-theme":{font:"system"}}};
const ready=p=>p.waitForFunction(()=>performance.getEntriesByName("nsmax:deferred-start").length&&!document.documentElement.hasAttribute("data-nsmax-mounting"));
const longPost=()=>{
 const html=P.postPage(),start=html.indexOf('<li class="content-item" id="3">'),end=html.indexOf("</ul>",start),one=html.slice(start,end);
 let extra="";
 for(let i=4;i<40;i++)extra+=one.replace(/id="3"/,`id="${i}"`).replace(/href="#3"/,`href="#${i}"`).replace(/>#3</,`>#${i}<`).replace("线路怎么样？晚高峰丢包吗？",`第 ${i} 楼 <code>x</code><pre><code>echo ${i}</code></pre>`);
 return html.slice(0,end)+extra+html.slice(end);
};
// 页面上的查找按选择器计数（只在 window.__count 打开时记）
const counter=`(()=>{const c=window.__counts={};const add=k=>{if(window.__count)c[k]=(c[k]||0)+1;};
 const qsa=Document.prototype.querySelectorAll;Document.prototype.querySelectorAll=function(s){add("qsa "+s);return qsa.call(this,s);};
 const qs=Document.prototype.querySelector;Document.prototype.querySelector=function(s){add("qs "+s);return qs.call(this,s);};
 const cl=Element.prototype.closest;Element.prototype.closest=function(s){add("closest "+s);return cl.call(this,s);};})();`;
test("打开和关闭顶栏菜单、设置、新版本提示，输入 @ 名字时不重新整理整页",async()=>{
 const browser=await launch();
 try{
  const newer=`{const at=window.GM_xmlhttpRequest;window.GM_xmlhttpRequest=details=>/\\.meta\\.js/.test(details.url)?(setTimeout(()=>details.onload({status:200,responseText:"// ==UserScript==\\n// @version 99.0.0\\n// ==/UserScript=="}),0),{abort(){}}):at(details);}`;
  const source=require("node:fs").readFileSync(process.env.NSMAX_SCRIPT_PATH||require("node:path").join(__dirname,"../nodeseek-max.user.js"),"utf8");
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html:longPost(),seed,viewport:{width:1440,height:900},scriptSource:newer+source});
  try{
   await ready(page);
   await page.waitForTimeout(800);
   const since=await page.evaluate(()=>performance.getEntriesByName("nsmax:batch").length);
   for(const name of ["深浅色","关键词屏蔽"]){
    await page.getByRole("button",{name,exact:true}).click();
    await page.waitForSelector(".nsmax-pop");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".nsmax-pop",{state:"detached"});
   }
   await page.getByRole("button",{name:"NodeSeek Max 设置",exact:true}).click();
   const settings=page.locator("#nspp-settings"),box=page.locator("dialog.nspp-confirm-dialog");
   if(!await box.count())await settings.getByRole("button",{name:"检查更新",exact:true}).click();
   await box.getByRole("button",{name:"稍后提醒",exact:true}).click();
   await box.waitFor({state:"detached"});
   await page.keyboard.press("Escape");
   await settings.locator("dialog").waitFor({state:"hidden"});
   await page.locator(".md-editor textarea").first().click();
   await page.keyboard.type("@buy");
   await page.waitForSelector(".nsmax-mention:not([hidden]) .nsmax-mention-item");
   assert.match(await page.locator(".nsmax-mention").innerText(),/buyer/);
   await page.waitForTimeout(650);
   assert.deepEqual(await page.evaluate(n=>performance.getEntriesByName("nsmax:batch").slice(n).map(e=>e.detail),since),[]);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
test("同一个面板连续更新只查一次归属，夹在同一批里的站点正文仍会被处理",async()=>{
 const browser=await launch();
 try{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html:P.postPage(),seed});
  try{
   await ready(page);
   const title=page.locator(".nsmax-hot-panel .nsmax-hot-text").first();
   await title.waitFor();
   const checks=await title.evaluate(async el=>{
    const closest=el.closest;
    let n=0;
    el.closest=function(s){if(s.includes(".nsmax-hot-panel"))n++;return closest.call(this,s);};
    try{
     for(let i=0;i<200;i++)el.textContent="热榜第 "+i+" 次变动";
     document.querySelector(".nsk-post .post-title").insertAdjacentHTML("beforeend","<small>只读</small>");
     await Promise.resolve();
     return n;
    }finally{delete el.closest;}
   });
   assert.equal(checks,1);
   await page.waitForSelector(".nsk-post .post-title small.nspp-readonly",{state:"attached",timeout:4000});
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
test("帖子页多层楼：一轮整页整理里，看过的链接不再往上找框，没备注不查作者名，只读标签 / 代码块 / 资料卡不用试遍整页的选择器",async()=>{
 const browser=await launch();
 try{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html:longPost(),seed,viewport:{width:1440,height:900},init:counter});
  try{
   await ready(page);
   await page.waitForTimeout(600);
   const batches=()=>page.evaluate(()=>performance.getEntriesByName("nsmax:batch").length);
   const before=await batches();
   // 页面里插一块（站点改动页面就是这样）：引起一轮整理
   await page.evaluate(()=>{window.__count=true;document.querySelector("#nsk-body-left").append(Object.assign(document.createElement("div"),{className:"probe"}));});
   await page.waitForFunction(n=>performance.getEntriesByName("nsmax:batch").length>n,before);
   await page.waitForTimeout(500);
   const counts=await page.evaluate(()=>{window.__count=false;return window.__counts;});
   const sum=re=>Object.entries(counts).filter(([k])=>re.test(k)).reduce((a,[,v])=>a+v,0);
   assert.ok(await batches()>before,"确实跑了一轮整理");
   assert.equal(sum(/^closest \.post-title, \.post-item, \.nsmax-hot-panel/),0,"看过的链接（用户名、楼号……）不再每轮往上找一遍框");
   assert.equal(sum(/^qsa \.author-info > a\[href\*="\/space\/"\]/),0,"一条备注都没有：不查作者名");
   assert.equal(sum(/^qsa \.post-title span/),0,"只读标签先找标题");
   assert.equal(sum(/^qsa \.post-content pre code/),0,"代码块从 pre 找起");
   assert.equal(sum(/^qsa #nsk-right-panel-container \.user-card, #left-slide-panel/),0,"资料卡先按 id 取右栏");
   assert.equal(sum(/^qs #nsk-right-panel-container \.user-card \.user-stat/),0,"右栏统计先按 id 取右栏");
   // 改法不改结果：后来接上的楼层里的代码块照样高亮，只读标签照样标上
   await page.evaluate(()=>{
    const li=document.createElement("li");li.className="content-item";li.id="99";li.innerHTML='<article class="post-content"><pre><code class="language-js">const late = 1;</code></pre></article>';
    document.querySelector("#nsk-body-left ul.comments").append(li);
    document.querySelector(".nsk-post .post-title").insertAdjacentHTML("beforeend","<small>只读</small>");
   });
   await page.waitForFunction(()=>document.querySelector('li[id="99"] pre code')?.dataset.highlighted||document.querySelector('li[id="99"] pre code.hljs'));
   await page.waitForFunction(()=>document.querySelector(".nsk-post .post-title small.nspp-readonly"));
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
// 整页整理一步出错不连累后面的步骤（2026-12-02）：以前一轮整理的三十几步排在一个 try 里，真站上哪一步碰到没见过的结构一出错，
// 后面的全跳过（帖子页连回复框都没整理），还每 8 秒弹一次「部分页面增强未能应用」。这里在右栏放一个读文字就出错的空 div，
// 让「整理右栏」那一步（排在回复框整理前面很远）出错：回复框照样整理好、不弹提示，诊断信息里记着是哪一步、同一个错只记一条
const trap=`(()=>{if(window.top!==window)return;window.__trap=true;
 const plant=()=>{const side=document.getElementById("nsk-right-panel-container");if(!side)return false;
  const div=document.createElement("div");Object.defineProperty(div,"textContent",{get(){if(window.__trap)throw new Error("测试：这一步出错");return "";}});side.append(div);return true;};
 new MutationObserver((records,observer)=>{if(plant())observer.disconnect();}).observe(document,{childList:true,subtree:true});
 window.__copied=[];Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.__copied.push(text);}}});})();`;
test("整页整理里一步出错：后面的步骤照常做（回复框整理好）、不弹「部分页面增强未能应用」，诊断信息记下是哪一步、不重复记",async()=>{
 const browser=await launch();
 try{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html:P.postPage(),seed,viewport:{width:1440,height:900},init:trap});
  try{
   await ready(page);
   await page.waitForSelector(".md-editor.nsmax-compact-reply .nsmax-editor-heading",{timeout:5e3});
   // 再让页面变几次，整理多跑几轮（每轮那一步都会再出错）
   for(let i=0;i<3;i++){await page.evaluate(()=>document.querySelector("#nsk-body-left").append(Object.assign(document.createElement("p"),{className:"probe-"+Date.now()})));await page.waitForTimeout(300);}
   assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll(".nsmax-toast")).some(t=>t.textContent.includes("部分页面增强未能应用"))),false,"一步出错不再弹整页的失败提示");
   await page.evaluate(async()=>{window.__trap=false;await window.__gmMenus["NodeSeek Max：复制导航诊断信息"]();});
   await page.waitForFunction(()=>window.__copied.length>0);
   const report=JSON.parse(await page.evaluate(()=>window.__copied[0]));
   const sidebar=report.errors.filter(line=>line.startsWith("nsmaxTidySidebar: 测试：这一步出错"));
   assert.equal(sidebar.length,1,`同一处同一个错只记一条：${JSON.stringify(report.errors)}`);
   assert.match(sidebar[0],/（\d+ 次）$/,"反复出错时带次数");
   assert.equal(new Set(report.errors).size,report.errors.length);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
// 自动翻页（2026-12-21）：首页一页近百行，接四页就是四百行。以前每接一小批都把整个列表重扫十来遍，接完最多 0.5 秒又整页整理一轮，越往下滑越顿。
// 这里不看耗时，数接行的那一下碰了几行旧的，看整页整理有没有等滚动停下
const listSeed={"nspp:settings:www.nodeseek.com":{"infinite-scroll":{posts:true},"attendance":{enabled:false},"modern-theme":{font:"system"}}};
const listPages=(current,count,edit=html=>html)=>edit(P.listPage({count}).replace(/<div class="nsk-pager (pager-top|pager-bottom)">[\s\S]*?<\/div><\/div>/g,(_,side)=>`<div class="nsk-pager ${side}"><span class="pager-pos pager-cur">${current}</span><a class="pager-pos" href="/page-${current+1}">${current+1}</a><a class="pager-next" href="/page-${current+1}">下一页</a></div>`)).replace(/\/post-(\d+)-/g,(_,id)=>`/post-${Number(id)+1000*(current-1)}-`);
const more=page=>page.evaluate(()=>[...document.querySelectorAll("button.nspp-action")].find(b=>/下一页/.test(b.textContent)).click());
const rows=n=>[n=>document.querySelectorAll("ul.post-list>.post-list-item").length>=n,n];
// 从接第一行到这一下结束（微任务）之间，查找、改属性碰到多少次已经在列表上的旧行；接上的行在下一帧画之前是什么样
const appendProbe=`(()=>{if(window.top!==window)return;const old=new WeakSet(),touched=window.__touched={};let on=false;window.__painted=[];
 const isOld=el=>{const row=el?.closest0?.(".post-list-item");return !!row&&old.has(row);};
 // 一行的样子：去掉只做记号的属性（入场标记、抽奖检测的帖子编号、屏幕外的行趁空闲提前排好的 data-nsmax-cv-done）和时间的提示文字
 window.__look=row=>{const c=row.cloneNode(true);for(const name of ["data-nsmax-append-in","data-nsmax-special-id","data-nsmax-cv-done"])c.removeAttribute(name);for(const t of c.querySelectorAll("time"))t.removeAttribute("title");return c.outerHTML;};
 Element.prototype.closest0=Element.prototype.closest;
 const add=(k,n)=>{if(on&&n)touched[k]=(touched[k]||0)+n;};
 for(const proto of [Document.prototype,Element.prototype]){const all=proto.querySelectorAll,one=proto.querySelector;
  proto.querySelectorAll=function(s){const r=all.call(this,s);if(on)add("qsa "+s,[...r].filter(isOld).length);return r;};
  proto.querySelector=function(s){if(on&&this!==document&&isOld(this))add("qs "+s,1);return one.call(this,s);};}
 const append=Element.prototype.append;Element.prototype.append=function(...nodes){
  if(window.__probe&&this.matches("ul.post-list")){if(!on){on=true;for(const row of this.children)old.add(row);queueMicrotask(()=>{on=false;});}
   const html=()=>nodes.map(window.__look);
   requestAnimationFrame(()=>{const first=html();window.__painted.push(...nodes.map((n,i)=>({first:first[i],node:n})));});}
  return append.apply(this,nodes);};})();`;
test("自动翻页接上下一页：接行的那一下不再翻旧的行，新行画出来之前就整理好，后面的整页整理不再改它们",async()=>{
 const browser=await launch();
 try{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{html:listPages(1,40),pages:{"/page-2":listPages(2,40),"/page-3":listPages(3,40)},seed:listSeed,viewport:{width:1440,height:900},init:appendProbe});
  try{
   await ready(page);await more(page);await page.waitForFunction(...rows(80));
   // 等屏幕外的行趁空闲提前排好（挂载后 0.8 秒开始）也跑起来：慢的机器上它正好赶在接第 3 页时
   await page.waitForSelector("ul.post-list>.post-list-item[data-nsmax-cv-done]",{state:"attached"});await page.waitForTimeout(300);
   const before=await page.evaluate(()=>{window.__probe=true;return performance.getEntriesByName("nsmax:batch").length;});
   await more(page);await page.waitForFunction(...rows(120));
   await page.waitForFunction(n=>performance.getEntriesByName("nsmax:batch").length>n,before);await page.waitForTimeout(700);
   const got=await page.evaluate(()=>({touched:window.__touched,count:window.__painted.length,changed:window.__painted.map(({first,node})=>[first,window.__look(node)]).filter(([first,now])=>first!==now).slice(0,2)}));
   assert.equal(got.count,40,"第 3 页的 40 行都记到了");
   assert.deepEqual(got.touched,{},"接第 3 页时没碰前两页的 80 行");
   assert.deepEqual(got.changed,[],"画出来以后样子没再变过");
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
test("自动翻页接完：还在滚动时不跑整页整理，停稳了再跑；这期间页面有别的变动照旧马上排",async()=>{
 const browser=await launch();
 try{
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{html:listPages(1,40),pages:{"/page-2":listPages(2,40),"/page-3":listPages(3,40),"/page-4":listPages(4,40)},seed:listSeed,viewport:{width:1440,height:900},
   init:`(()=>{if(window.top!==window)return;window.__scrolls=[];addEventListener("scroll",()=>window.__scrolls.push(performance.now()),true);
    window.__roll=ms=>{const end=performance.now()+ms;let d=6;const step=()=>{if(performance.now()>end)return;scrollBy(0,d=-d);requestAnimationFrame(step);};requestAnimationFrame(step);};})();`});
  try{
   await ready(page);await page.evaluate(()=>scrollTo(0,300));await page.waitForTimeout(900);
   const marks=since=>page.evaluate(since=>performance.getEntriesByName("nsmax:batch").map(e=>e.startTime).filter(t=>t>since).map(t=>({at:t-since,quiet:t-Math.max(0,...window.__scrolls.filter(s=>s<=t))})),since);
   // 1. 一直在滚 1.1 秒：这期间不整理，停下以后整理
   let since=await page.evaluate(()=>{window.__roll(1100);return performance.now();});
   await more(page);await page.waitForFunction(...rows(80));
   await page.waitForFunction(since=>performance.getEntriesByName("nsmax:batch").some(e=>e.startTime>since),since);
   const first=(await marks(since))[0];
   assert.ok(first.quiet>=200||first.at>=1400,`整页整理在滚动停稳以后（离最后一下滚动 ${Math.round(first.quiet)}ms，离开始 ${Math.round(first.at)}ms）`);
   await page.waitForTimeout(700);
   // 2. 一直滚着不停：最多等 1.5 秒也会整理，不会一直欠着
   since=await page.evaluate(()=>{window.__roll(4000);return performance.now();});
   await more(page);await page.waitForFunction(...rows(120));
   await page.waitForFunction(since=>performance.getEntriesByName("nsmax:batch").some(e=>e.startTime>since),since,{timeout:3500});
   await page.waitForTimeout(3000);
   // 3. 滚着的时候页面别处也变了（站点插了东西）：不跟着等
   since=await page.evaluate(()=>{window.__roll(1300);return performance.now();});
   await more(page);await page.waitForFunction(...rows(160));
   const inserted=await page.evaluate(()=>{document.querySelector("#nsk-body-left").append(Object.assign(document.createElement("div"),{className:"probe"}));return performance.now();});
   await page.waitForFunction(since=>performance.getEntriesByName("nsmax:batch").some(e=>e.startTime>since),inserted);
   const urgent=(await marks(inserted))[0];
   assert.ok(urgent.at<900,`别的变动照旧马上整理（${Math.round(urgent.at)}ms）`);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }finally{await browser.close();}
});
// 取来的下一页不直接放进来：清理改成接一行清一行以后，危险的东西照样一个不留（列表、评论都是）
test("自动翻页取来的页面：行内事件、srcdoc、脚本、框架和 javascript: 地址都去掉，相对地址补全",async()=>{
 const bad='<b id="bad" onclick="window.__hit=1">x</b><img id="bad-img" src="/missing.png" onerror="window.__hit=1"><a id="bad-link" href="javascript:window.__hit=1">x</a><a id="rel" href="../space/9">x</a><a id="hash" href="#7">x</a><iframe srcdoc="<script>parent.__hit=1</script>"></iframe><script>window.__hit=1</script><object data="/x"></object><form id="bad-form" action="javascript:window.__hit=1"></form><svg><a id="bad-svg" xlink:href="javascript:window.__hit=1"></a></svg>';
 const browser=await launch();
 try{
  for(const kind of ["list","post"]){
   const post=P.postPage().replace(/<div class="nsk-pager post-(top|bottom)-pager">[\s\S]*?<\/div><\/div>/g,(_,s)=>`<div class="nsk-pager post-${s}-pager"><span class="pager-pos pager-cur">1</span><a class="pager-next" href="/post-1000-2">下一页</a></div>`);
   const url=kind==="list"?"https://www.nodeseek.com/":"https://www.nodeseek.com/post-1000-1";
   const html=kind==="list"?listPages(1,3):post;
   const pages=kind==="list"?{"/page-2":listPages(2,3,h=>h.replace('class="post-title">','class="post-title">'+bad))}:{"/post-1000-2":P.postPage().replace(/<ul class="comments">[\s\S]*?<\/ul>/,`<ul class="comments"><li class="content-item" id="51" onmouseover="window.__hit=1"><article class="post-content">${bad}</article></li></ul>`)};
   const {context,page,errors}=await open(browser,url,{html,pages,seed:listSeed,viewport:{width:1440,height:900}});
   try{
    await ready(page);await more(page);await page.waitForSelector("#bad",{state:"attached"});await page.waitForTimeout(300);
    const got=await page.evaluate(()=>{const row=document.querySelector("#bad").closest("li");const all=[row,...row.querySelectorAll("*")];
     for(const el of row.querySelectorAll("#bad"))el.click();row.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));
     return {events:all.flatMap(el=>[...el.attributes].filter(a=>/^on/i.test(a.name)||a.name==="srcdoc"||/^\s*javascript:/i.test(a.value)).map(a=>a.name)),tags:row.querySelectorAll("script,iframe,object,embed").length,
      link:row.querySelector("#bad-link").hasAttribute("href"),rel:row.querySelector("#rel").getAttribute("href"),hash:row.querySelector("#hash").getAttribute("href"),hit:window.__hit};});
    assert.deepEqual(got,{events:[],tags:0,link:false,rel:"https://www.nodeseek.com/space/9",hash:"#7",hit:undefined},kind);
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
