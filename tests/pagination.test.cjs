"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { launch, open } = require("./harness.cjs");
const P = require("./fixtures/pages.cjs");
const seed = {"nspp:settings:www.nodeseek.com":{"infinite-scroll":{posts:true},attendance:{enabled:false}}};
const ready = page => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const render = (current, count) => {
 const prev = current > 1 ? `<a class="pager-prev" href="/page-${current-1}">上一页</a>` : `<span class="pager-prev" aria-disabled="true">上一页</span>`;
 const pager = prev + [1,2,3,4].map(n => n === current ? `<span class="pager-pos pager-cur" aria-current="page">${n}</span>` : `<a class="pager-pos" href="/page-${n}">${n}</a>`).join("") + `<a class="pager-next" href="/page-${current+1}">下一页</a>`;
 let html = P.listPage({count}).replace(/<div class="nsk-pager (pager-top|pager-bottom)">[\s\S]*?<\/div><\/div>/g, (_,side) => `<div class="nsk-pager ${side}">${pager}</div>`);
 if (current > 1) html = html.replace(/\/post-(\d+)-/g, (_,id) => `/post-${Number(id)+1000*(current-1)}-`);
 return html;
};
for (const engine of (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",")) {
 let browser;
 test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
 test.after(async () => { await browser?.close(); });
 test(`${engine} 预取还在等后台空位，点「加载下一页」就用同一个请求，慢响应时也只取一次`, async () => {
  // 模拟另一个标签页已占满后台预取名额，站点没有限流。先滚一小段触发预取，仍然离页底很远。
  const requests=[];
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{
   seed,html:render(1,46),pages:{"/page-2":render(2,4),"/page-3":render(3,0)},
   init:'localStorage.setItem("nsmax:bg-tat",String(Date.now()+30000))',
   beforeNavigate:p=>p.on("request",r=>{if(new URL(r.url()).pathname==="/page-2")requests.push(r.url());})
  });
  try {
   await ready(page);
   await page.evaluate(()=>window.scrollTo({top:120,behavior:"instant"}));
   await page.waitForTimeout(250);
   assert.equal(requests.length,0);
   await page.locator("button.nspp-action").evaluate(b=>b.click());
   await page.waitForFunction(()=>document.querySelectorAll("ul.post-list>.post-list-item").length===50,null,{timeout:4500});
   assert.equal(requests.length,1);
   assert.deepEqual(errors,[]);
  } finally {await context.close();}
 });
 test(`${engine} 手动翻页时遇到慢响应，切换前后台、空闲预取都不会重复请求`,async()=>{
  let release;
  const gate=new Promise(r=>{release=r});
  let count=0;
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{
   seed,html:render(1,42),pages:{"/page-3":render(3,0)},
   init:'window.__background=true;Object.defineProperty(document,"hidden",{get:()=>window.__background})',
   beforeNavigate:p=>p.route("**/page-2",async r=>{count++;await gate;await r.fulfill({status:200,contentType:"text/html",body:render(2,4)}).catch(()=>{});})
  });
  try {
   await ready(page);
   await page.locator("button.nspp-action").evaluate(b=>b.click());
   await page.waitForTimeout(1500);
   await page.evaluate(()=>{window.__background=false;document.dispatchEvent(new Event("visibilitychange"));});
   await page.waitForTimeout(500);
   assert.equal(count,1);
   release();
   await page.waitForFunction(()=>document.querySelectorAll("ul.post-list>.post-list-item").length===46,null,{timeout:5000});
   assert.deepEqual(errors,[]);
  } finally {release();await context.close();}
 });
 test(`${engine} 自动翻页等着慢预取时点暂停，按钮立即恢复，手动接一页后仍然暂停`,async()=>{
  let release;
  const gate=new Promise(r=>{release=r});
  let asks=0;
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{
   seed,html:render(1,35),pages:{"/page-3":render(3,3)},
   beforeNavigate:p=>p.route("**/page-2",async r=>{if(++asks===1)await gate;await r.fulfill({status:200,contentType:"text/html",body:render(2,4)}).catch(()=>{});})
  });
  try {
   await ready(page);
   const requested=page.waitForRequest("**/page-2",{timeout:6500});
   await page.evaluate(()=>window.scrollTo({top:120,behavior:"instant"}));
   await requested;
   await page.evaluate(()=>window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:"instant"}));
   await page.waitForSelector('button.nspp-action[aria-busy="true"]',{timeout:3000});
   await page.locator('button[title="暂停自动翻页"]').evaluate(b=>b.click());
   await page.waitForSelector('button.nspp-action:enabled:not([aria-busy])',{timeout:2000});
   const more=page.locator("button.nspp-action");
   assert.equal(await more.textContent(),"已暂停，点击加载下一页");
   await more.evaluate(b=>b.click());
   await page.waitForFunction(()=>document.querySelectorAll("ul.post-list>.post-list-item").length===39,null,{timeout:5000});
   release();
   await page.waitForTimeout(300);
   assert.equal(await more.textContent(),"已暂停，点击加载下一页");
   assert.equal(await page.locator("ul.post-list>.post-list-item").count(),39);
   assert.equal(asks,2);
   assert.deepEqual(errors,[]);
  } finally {release();await context.close();}
 });
 test(`${engine} 列表末页：成功返回空列表后只留真实两页，不显示错误或继续请求占位页`, async () => {
  const asked=[];
  const {context,page,errors} = await open(browser,"https://www.nodeseek.com/",{seed,html:render(1,6),pages:{"/page-2":render(2,1),"/page-3":render(3,0)},beforeNavigate:p=>p.on("request",r=>asked.push(new URL(r.url()).pathname))});
  try {
   await ready(page); await page.locator("button.nspp-action").filter({hasText:"加载下一页"}).click({force:true});
   await page.waitForSelector('.pager-bottom[data-nsmax-last-page="2"]');
   assert.deepEqual(await page.locator(".pager-bottom .pager-pos:visible").allTextContents(),["1","2"]);
   assert.equal(await page.locator(".pager-bottom a.pager-next[href]").count(),0);
   assert.equal(await page.locator("button.nspp-action").isVisible(),false);
   assert.equal(await page.locator("ul.post-list>.post-list-item").count(),7);
   assert.equal(asked.filter(p=>p==="/page-3").length,1);assert.equal(asked.includes("/page-4"),false);assert.deepEqual(errors,[]);
  } finally { await context.close(); }
 });
 test(`${engine} 列表请求失败：保留合法分页和重试，重试成功后仍能识别末页`, async () => {
  let allow = false, failures = 0;
  const {context,page,errors} = await open(browser,"https://www.nodeseek.com/",{seed,html:render(1,6),pages:{"/page-3":render(3,0)},beforeNavigate:p=>p.route("**/page-2",async route=>{ if(!allow){failures++;await route.abort();}else await route.fulfill({status:200,contentType:"text/html",body:render(2,1)}); })});
  try {
   await ready(page); const more=page.locator("button.nspp-action"); await more.click({force:true});
   await page.waitForFunction(()=>document.querySelector("button.nspp-action")?.textContent.includes("加载失败"));
   assert.ok(failures>0); assert.equal(await page.locator(".pager-bottom[data-nsmax-last-page]").count(),0);
   assert.equal(await page.locator('.pager-bottom a[href="/page-3"]').isVisible(),true);
   allow=true; await more.click({force:true}); await page.waitForSelector('.pager-bottom[data-nsmax-last-page="2"]');
   assert.equal(await page.locator("ul.post-list>.post-list-item").count(),7); assert.deepEqual(errors,[]);
  } finally { await context.close(); }
 });
 test(`${engine} 标题小页码：随标题字号居中，保持标题和分页各自的点击链接`, async () => {
  for(const size of ["site","large","xlarge"]){
   const html=P.listPage().replace('title="0 comments" class="info-item info-comments-count"','title="726 comments" class="info-item info-comments-count"');
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{html,viewport:{width:1440,height:900},seed:{"nspp:settings:www.nodeseek.com":{"modern-theme":{font:"system",fontSize:size}}}});
   try {
    await ready(page);const state=await page.locator(".post-list-item").first().evaluate(row=>{const title=row.querySelector(".post-title>a"),pages=row.querySelector(".nsmax-topic-pages"),a=title.getBoundingClientRect(),b=pages.getBoundingClientRect();return {delta:(b.top+b.height/2)-(a.top+a.height/2),title:title.getAttribute("href"),pages:[...pages.querySelectorAll("a")].map(a=>a.getAttribute("href"))};});
    assert.ok(Math.abs(state.delta)<2.5,JSON.stringify({size,...state}));assert.equal(state.title,"/post-1000-1");assert.equal(state.pages.at(-1),"/post-1000-73");assert.deepEqual(errors,[]);
   } finally {await context.close();}
  }
 });
 // 站点设置里把「每页楼数」改成 20 的人：以前小页码还是按每页 10 楼算，多出一倍，后一半点进去是空页。
 // 配置在页面最底下，第一次打开先按 10 楼画、配置到了再改；记下来以后第一帧就是对的
 test(`${engine} 标题小页码按站点设置的每页楼数算`, async () => {
  const html=P.listPage().replace('title="0 comments" class="info-item info-comments-count"','title="726 comments" class="info-item info-comments-count"').replace("window.__config__ = {","window.__config__ = { commmentPerPage: 20,");
  const init='if(window.top===window){window.__last=[];new MutationObserver(()=>{const a=document.querySelector(".nsmax-topic-pages>a:last-child");const href=a?.getAttribute("href");if(href&&window.__last.at(-1)!==href)window.__last.push(href);}).observe(document,{childList:true,subtree:true});}';
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/",{html,init,viewport:{width:1440,height:900}});
  try {
   await ready(page);await page.waitForTimeout(300);
   assert.equal(await page.locator(".nsmax-topic-pages").first().locator("a").last().getAttribute("href"),"/post-1000-37");
   await page.reload({waitUntil:"domcontentloaded"});await ready(page);await page.waitForTimeout(300);
   assert.deepEqual(await page.evaluate(()=>window.__last),["/post-1000-37"],"第二次打开第一帧就对");assert.deepEqual(errors,[]);
  } finally {await context.close();}
 });
 // 站点自己拼的「#楼号」链接总按每页 10 楼写页码，改过每页楼数的人停在上面取到的是别的页，看到「这一层不存在」
 if(engine==="chromium")test("楼号悬停预览：按站点设置的每页楼数去取那一页", async () => {
  const config=html=>html.replace("window.__config__ = {","window.__config__ = { commmentPerPage: 20,");
  const second=P.postPage().replace('id="1"','id="21"').replace('id="2"','id="22"').replace('id="3"','id="23"');
  const html=config(P.postPage().replace("<p>价格不错，帮顶</p>",'<p>看 <a href="/post-1000-3#22">#22</a></p>'));
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html,viewport:{width:1440,height:900},pages:{"/post-1000-2":second,"/post-1000-3":P.postPage()}});
  try {
   await page.waitForSelector(".nsmax-editor-controls");await page.locator("li[id='2'] article a",{hasText:"#22"}).hover();
   await page.waitForFunction(()=>/^#22/.test(document.querySelector(".nsmax-floor-hover:not([hidden]) .nsmax-floor-hover-head")?.textContent||"")&&!/读取中/.test(document.querySelector(".nsmax-floor-hover-body").textContent),null,{timeout:5e3});
   assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll(".nsmax-floor-hover > *")].map(el=>el.textContent)),["#22 passerby","价格不错，帮顶"]);assert.deepEqual(errors,[]);
  } finally {await context.close();}
 });
 // 2026-11-22：账簿等站点（Vue）画的页码翻页时在原处换页码节点，上一轮插的「…」以前留在原位，翻到中间页成了「1 … … 49 50 51 … 100」
 test(`${engine} 站点前端画的页码翻页后：省略号按新页码重放，不留旧的`, async () => {
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/credit#/p-1",{html:P.creditPage(),viewport:{width:1440,height:900}});
  try {
   await ready(page);
   const nav=".credit-table .nsk-pager [role=navigation]";
   const shown=()=>page.evaluate(sel=>[...document.querySelector(sel).children].filter(el=>el.getClientRects().length&&/pager-pos|nsmax-pager-ellipsis/.test(el.className)).map(el=>el.classList.contains("nsmax-pager-ellipsis")?"…":el.textContent.replace(/\.\./,"").trim()).join(" "),nav);
   await page.waitForFunction(sel=>document.querySelector(sel+" .nsmax-pager-ellipsis"),nav);
   assert.equal(await shown(),"1 2 3 … 100");
   // 模拟站点按页码做 key 重画到第 50 页：2–5 拿掉，48–52 插在「100」前面
   await page.evaluate(sel=>{
    const box=document.querySelector(sel),link=n=>Object.assign(document.createElement("a"),{className:"pager-pos",href:`#/p-${n}`,textContent:String(n)});
    const last=[...box.querySelectorAll(".pager-pos")].find(el=>/100$/.test(el.textContent.trim()));
    for(const el of [...box.querySelectorAll(".pager-pos")]){const n=Number(el.textContent.trim());if(n>=2&&n<=5)el.remove();}
    box.querySelector(".pager-cur").replaceWith(link(1));
    for(let n=48;n<=52;n++)box.insertBefore(n===50?Object.assign(document.createElement("span"),{className:"pager-pos pager-cur",textContent:"50"}):link(n),last);
   },nav);
   await page.waitForFunction(sel=>document.querySelector(sel+" .pager-pos[data-nsmax-page-skip]")&&[...document.querySelectorAll(sel+" .pager-pos")].some(el=>el.textContent.trim()==="48"&&el.hasAttribute("data-nsmax-page-skip")),nav);
   await page.waitForTimeout(200);
   assert.equal(await shown(),"1 … 49 50 51 … 100");
   assert.deepEqual(errors,[]);
  } finally {await context.close();}
 });
 // 2026-12-21（真站查到）：每层的「点赞 加鸡腿 反对 引用 回复」是 new Vue({ 菜单选项 }) 直接建的，构造器就是空的 Vue；以前照着构造器建，
 // 建出来的没有菜单的方法，自动翻页接上来的楼层全退回「打开该评论原页」的链接，点一下就跳走。这里用同样结构的小 Vue 顶替，两种建法都试
 test(`${engine} 帖子自动翻页接上来的楼层：操作按钮是原站的，在原地点赞、引用，不跳到别的页`, async () => {
  const comments=ids=>ids.map(id=>({commentId:9000+id,floorIndex:id,likeCount:id,poster:{uid:1,name:"a",isMe:false}}));
  const base=P.postPage(),floor=base.match(/<li class="content-item" id="3">[\s\S]*?<\/li>/)[0];
  const next=base.replace(/<ul class="comments">[\s\S]*?<\/ul>/,`<ul class="comments">${[11,12].map(id=>floor.replaceAll('id="3"',`id="${id}"`).replaceAll('href="#3"',`href="#${id}"`)).join("")}</ul>`)
   .replace("</body>",`<script id="temp-script" type="application/json">${Buffer.from(JSON.stringify({postData:{comments:comments([11,12])}})).toString("base64")}</script></body>`);
  assert.ok(next.includes('id="temp-script"'));
  const init=component=>`(()=>{if(window.top!==window)return;window.__acts=[];
   function Vue(options={}){this.$options=Object.assign(Object.create(null),this.constructor.options,options);Object.assign(this,this.$options.data?.call(this));
    for(const [name,fn] of Object.entries(this.$options.methods||{}))this[name]=fn.bind(this);this.$parent=options.parent;if(this.$options.el)this.$mount(this.$options.el);}
   Vue.options={components:{},directives:{},filters:{},_base:Vue};
   Vue.prototype.$mount=function(el){const box=this.$options.render.call(this);el.replaceWith(box);box.__vue__=this;this.$el=box;return this;};Vue.prototype.$destroy=function(){};
   const menu={data(){return{commentArrayIndex:0,likeCount:0};},methods:{setIndex(n){this.commentArrayIndex=n;this.likeCount=__config__.postData.comments[n].likeCount;},act(name){window.__acts.push([name,__config__.postData.comments[this.commentArrayIndex].floorIndex]);}},
    render(){const box=document.createElement("div");box.className="comment-menu";for(const name of ["点赞","加鸡腿","反对","引用","回复"]){const item=document.createElement("div");item.className="menu-item";item.title=name;item.innerHTML='<svg class="iconpark-icon"><use href="#good-one"></use></svg><span></span>';item.lastChild.textContent=name==="加鸡腿"?this.likeCount:name;item.addEventListener("click",()=>this.act(name));box.append(item);}return box;}};
   function Menu(options){Vue.call(this,options);}Menu.prototype=Object.create(Vue.prototype,{constructor:{value:Menu}});Menu.options={...Vue.options,...menu};
   document.addEventListener("DOMContentLoaded",()=>{__config__.postData.comments=${JSON.stringify(comments([0,1,2,3]))};
    document.querySelectorAll(".comment-menu").forEach((el,i)=>{const vm=${component}?new Menu({}):new Vue({...menu});vm.setIndex(Math.min(i,3));vm.$mount(el);});});})();`;
  for(const component of [false,true]){
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html:base.replaceAll("/page-2","/post-1000-2"),pages:{"/post-1000-2":next},viewport:{width:1280,height:900},init:init(component)});
   try{
    await ready(page);await page.locator("button.nspp-action").filter({hasText:"加载下一页"}).evaluate(el=>el.click());
    await page.waitForSelector('li[id="12"] .comment-menu .menu-item',{state:"attached"});await page.waitForTimeout(500);
    const got=await page.evaluate(()=>{const menu=id=>[...document.querySelectorAll(`li[id="${id}"] .comment-menu .menu-item`)];
     menu(11).find(el=>el.title==="点赞").click();menu(12).find(el=>el.title==="引用").click();
     return {acts:window.__acts,links:document.querySelectorAll('li[id="11"] .comment-menu a,li[id="12"] .comment-menu a').length,count:menu(12).find(el=>el.title==="加鸡腿").querySelector("span").textContent,path:location.pathname,own:window.__config__.postData.comments.length};});
    assert.deepEqual(got,{acts:[["点赞",11],["引用",12]],links:0,count:"12",path:"/post-1000-1",own:6},component?"组件写法":"直接 new Vue 写法");
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
}
