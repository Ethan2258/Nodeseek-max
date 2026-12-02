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
