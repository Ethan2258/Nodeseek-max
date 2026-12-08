"use strict";
// 页面打开过程中不跳、不闪（2026-11-01）：发帖页的精简编辑器要等站点建好 CodeMirror 才搭得起来，在那之前原生编辑器先按搭好后的样子占位；
// 个人主页站点先只给一个转圈 gif + Loading，拿到资料才换成内容，在那之前放和内容同样大小的骨架
const test=require("node:test"),assert=require("node:assert/strict");
const {webkit,devices}=require("playwright"),{launch,open}=require("./harness.cjs"),P=require("./fixtures/pages.cjs");
const seed={"nspp:settings:www.nodeseek.com":{"attendance":{enabled:false},"modern-theme":{font:"system"}}};
const engines=(process.env.NSMAX_MOBILE_ENGINES||"chromium,webkit").split(",");
// 站点晚一步建 CodeMirror：原始网页里只有空的 #code-mirror-editor，700ms 后才插进 .CodeMirror（真站要等编辑器脚本加载完）
const lateCodeMirror=`document.addEventListener("DOMContentLoaded",()=>setTimeout(()=>{const host=document.querySelector("#code-mirror-editor");const el=document.createElement("div");el.className="CodeMirror cm-s-default";el.innerHTML='<div class="CodeMirror-scroll" style="min-height:300px"><div class="CodeMirror-sizer"><div class="CodeMirror-code"><pre class="CodeMirror-line"> </pre></div></div></div><textarea></textarea>';let v="";el.CodeMirror={getValue:()=>v,setValue:x=>{v=x},on(){},off(){},refresh(){},focus(){},getSelection:()=>"",getCursor:()=>({line:0,ch:0}),replaceRange(){},getWrapperElement:()=>el,getScrollerElement:()=>el.firstChild,setOption(){},getOption(){}};host.append(el);},700));
window.__nsmaxEditorLog=[];const tick=()=>{const body=document.querySelector(".md-editor > #editor-body"),pane=document.querySelector(".md-editor .content-area");if(body&&pane&&document.documentElement.hasAttribute("data-nsmax-theme")){const b=body.getBoundingClientRect(),p=pane.getBoundingClientRect();window.__nsmaxEditorLog.push({compact:body.parentElement.classList.contains("nsmax-compact-reply"),body:b.height,top:p.top-b.top,pane:p.height});}requestAnimationFrame(tick)};requestAnimationFrame(tick);`;
// 照真站：服务器只给 #user-space-mount（转圈图 + Loading），站点脚本拿到资料后整块换成 .nsk-container
const spaceMount=(options,delay)=>{const html=P.spaceTopicsPage(options),m=html.match(/<section id="nsk-frame">([\s\S]*?)<\/section>/);
 return html.replace(m[0],`<section id="nsk-frame"><div id="user-space-mount"><img src="/avatar/1.png" alt class="loading-img"><span>Loading</span></div><script>setTimeout(()=>{const t=document.createElement("template");t.innerHTML=${JSON.stringify(m[1])};document.getElementById("user-space-mount").replaceWith(t.content);},${delay});</script></section>`);};
for(const engine of engines){
 let browser;
 test.before(async()=>{browser=engine==="webkit"?await webkit.launch():await launch();});
 test.after(async()=>{await browser?.close();});
 test(`${engine} 发帖页：精简编辑器搭好前后输入框位置、编辑区高度不变`,async()=>{
  for(const [width,mobile] of [[1440,false],[900,false],[390,true],[320,true]]){
   const html=P.newPostPage({mobile}).replace(/<textarea placeholder="鼓励友善发言，禁止人身攻击" aria-label="正文"><\/textarea>/,"");
   const options=mobile?{viewport:{width,height:844},device:{...devices["iPhone 13"],viewport:{width,height:844}},seed}:{viewport:{width,height:900},seed};
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/new-discussion",{...options,html,init:lateCodeMirror});
   try{
    await page.waitForFunction(()=>window.__nsmaxEditorLog.some(e=>e.compact)&&window.__nsmaxEditorLog.filter(e=>e.compact).length>5,null,{timeout:10000});
    const log=await page.evaluate(()=>window.__nsmaxEditorLog);
    const before=log.filter(e=>!e.compact),after=log.filter(e=>e.compact).at(-1);
    assert.ok(before.length>0,`${width}: 没看到搭好之前的样子`);
    for(const e of before){
     assert.ok(Math.abs(e.body-after.body)<=1,`${width}px 编辑区高度 ${e.body} → ${after.body}`);
     assert.ok(Math.abs(e.top-after.top)<=1,`${width}px 输入框离编辑区顶 ${e.top} → ${after.top}`);
     assert.ok(Math.abs(e.pane-after.pane)<=1,`${width}px 输入框高度 ${e.pane} → ${after.pane}`);
    }
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
 test(`${engine} 个人主页：资料到之前是和资料卡一样大的骨架，不是转圈图加 Loading`,async()=>{
  for(const [width,mobile] of [[1440,false],[390,true]]){
   const options=mobile?{viewport:{width,height:844},device:{...devices["iPhone 13"],viewport:{width,height:844}},seed}:{viewport:{width,height:900},seed};
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/space/10#/discussions",{...options,html:spaceMount({mobile},1500)});
   try{
    await page.waitForSelector("#user-space-mount > .nsmax-space-skeleton",{timeout:5000});
    const before=await page.evaluate(()=>{const mount=document.getElementById("user-space-mount"),head=mount.querySelector(".nsmax-space-skel-head").getBoundingClientRect();
     return{loading:[...mount.querySelectorAll(":scope > .loading-img, :scope > span")].some(e=>e.getClientRects().length),top:head.top,left:head.left,width:head.width,height:head.height,lines:mount.querySelectorAll(".nsmax-skeleton-line").length};});
    assert.equal(before.loading,false,`${width}px：转圈图和 Loading 不显示`);
    assert.ok(before.lines>20);
    await page.waitForSelector("#nsk-frame .head-container .nsmax-space-top",{timeout:5000});
    const after=await page.evaluate(()=>{const head=document.querySelector("#nsk-frame .head-container").getBoundingClientRect();return{top:head.top,left:head.left,width:head.width,height:head.height,skeleton:!!document.querySelector(".nsmax-space-skeleton")};});
    assert.equal(after.skeleton,false);
    for(const key of ["top","left","width","height"])assert.ok(Math.abs(before[key]-after[key])<=2,`${width}px 资料卡 ${key}：骨架 ${before[key]} → 内容 ${after[key]}`);
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });

 // 2026-12-08 手机用户反馈：「手机编辑网页那里那个框太小了」「预览无法拖动」。
 // 发帖页和就地编辑主帖的正文框在手机上约半屏（以前和回复框一样 150px）；回复框还是 150px。
 // 预览框带着站点的 .post-content 类，站点给它写了 overflow: hidden，长内容只露出头几行、手指划不动：现在框里能滚，手机上还跟着内容长到六成屏高
 test(`${engine} 手机发帖 / 编辑帖子：正文框约半屏，预览能用手指划着看完`,async()=>{
  const phone={viewport:{width:390,height:844},device:{...devices["iPhone 13"],viewport:{width:390,height:844}},seed};
  const long=Array.from({length:40},(_,i)=>`第 ${i+1} 段：预览里要能一直划到最后一段。`).join("\n\n");
  const measure=page=>page.evaluate(()=>{const ed=document.querySelector(".md-editor"),pane=ed.querySelector(".nsmax-editor-surface > [data-nsmax-editor-pane]"),p=ed.querySelector(".nsmax-editor-preview");
   return{view:innerHeight,mode:ed.getAttribute("data-nsmax-editor-mode"),pane:pane?Math.round(pane.getBoundingClientRect().height):0,preview:p.hidden?0:Math.round(p.getBoundingClientRect().height),overflow:getComputedStyle(p).overflowY,scroll:p.scrollHeight,client:p.clientHeight,top:p.scrollTop,last:p.lastElementChild?.textContent||""};});
  const previewLong=async(page,cm)=>{
   if(cm)await page.evaluate(t=>{const c=document.querySelector(".md-editor .CodeMirror").CodeMirror;c.setValue(t);},long);
   else await page.locator(".md-editor textarea").first().fill(long);
   await page.locator(".nsmax-editor-controls button[aria-label='预览']").click();
   await page.waitForFunction(()=>document.querySelector(".nsmax-editor-preview:not([hidden]) p"));
  };
  // 手指在预览框里往上划：框里跟着滚（Chromium 发真的触摸事件；WebKit 没有发触摸事件的接口，只看框是不是能滚的样式）
  const swipe=async(page,context,label)=>{
   const before=await measure(page);
   assert.equal(before.overflow,"auto",`${label}：预览框能滚 ${JSON.stringify(before)}`);
   assert.ok(before.scroll>before.client+100,`${label}：内容比框长 ${JSON.stringify(before)}`);
   if(engine==="webkit")return;
   await page.locator(".nsmax-editor-preview").evaluate(p=>p.scrollIntoView({block:"center",behavior:"instant"}));
   const box=await page.locator(".nsmax-editor-preview").boundingBox();
   const cdp=await context.newCDPSession(page);
   const x=Math.round(box.x+box.width/2),from=Math.round(box.y+box.height-30),to=Math.round(box.y+30);
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y:from}]});
   for(let i=1;i<=10;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:Math.round(from+(to-from)*i/10)}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await page.waitForTimeout(200);
   const after=await measure(page);
   assert.ok(after.top>50,`${label}：手指划过预览框里没跟着滚 ${JSON.stringify(after)}`);
  };
  // 发帖页（站点晚一步建 CodeMirror，和真站一样）：框约半屏
  {
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/new-discussion",{...phone,html:P.newPostPage({mobile:true}).replace(/<textarea placeholder="鼓励友善发言，禁止人身攻击" aria-label="正文"><\/textarea>/,""),init:lateCodeMirror});
   try{
    await page.waitForSelector(".md-editor.nsmax-compact-reply .nsmax-editor-surface > [data-nsmax-editor-pane] .CodeMirror",{timeout:10000});
    const s=await measure(page);
    assert.ok(s.pane>=260&&s.pane<=520&&Math.abs(s.pane-Math.min(520,Math.max(260,s.view/2)))<=2,`发帖页正文框约半屏 ${JSON.stringify(s)}`);
    await previewLong(page,true);
    const p=await measure(page);
    assert.ok(p.preview>=s.pane-1&&p.preview<=Math.max(s.pane,p.view*0.6)+1,`发帖页预览至少和输入框一样高、最多六成屏高 ${JSON.stringify(p)}`);
    await swipe(page,context,"发帖页");
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
  // 帖子页回复框（CodeMirror）：还是 150px；预览跟着内容长到六成屏高再在框里滚
  {
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{...phone,html:P.postPage({mobile:true,editorMode:"real"}).replace(/<textarea placeholder="鼓励友善发言，禁止人身攻击" aria-label="回复内容"><\/textarea>/,""),init:lateCodeMirror});
   try{
    await page.waitForSelector(".md-editor.nsmax-compact-reply .nsmax-editor-surface > [data-nsmax-editor-pane] .CodeMirror",{timeout:10000});
    const s=await measure(page);
    assert.equal(s.pane,150,`回复框还是 150px ${JSON.stringify(s)}`);
    await page.locator(".md-editor").scrollIntoViewIfNeeded();
    await previewLong(page,true);
    const p=await measure(page);
    assert.ok(Math.abs(p.preview-Math.round(p.view*0.6))<=2,`回复框预览长到六成屏高 ${JSON.stringify(p)}`);
    await swipe(page,context,"回复框");
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
  // 楼主在帖子页里就地编辑主帖：和发帖页一样约半屏
  {
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{...phone,html:P.postPage({mobile:true,editorMode:"edit-discussion"})});
   try{
    await page.waitForSelector(".md-editor[data-nsmax-editor-mode='edit-discussion'] .nsmax-editor-surface > [data-nsmax-editor-pane]",{timeout:10000});
    const s=await measure(page);
    assert.ok(s.pane>=260&&s.pane<=520,`编辑主帖的正文框约半屏 ${JSON.stringify(s)}`);
    // 纯文本框会跟着内容长高：打几个字、删光，都不再被压回 150px（以前脚本写死 150px）
    const input=page.locator(".md-editor textarea").first();
    await input.fill("改一个字");
    await page.waitForTimeout(100);
    assert.equal((await measure(page)).pane,s.pane,"打字后正文框高度不变");
    await input.fill("");
    await page.waitForTimeout(100);
    assert.equal((await measure(page)).pane,s.pane,"删光后正文框高度不变");
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
 // 电脑上预览框和输入框一样高，内容长时在框里滚（以前一样被站点的 overflow: hidden 截掉、滚轮滚不动）。
 // 电脑上发帖 / 编辑帖子的正文框也不再只有 150px：约四成屏高（240–520px），回复框还是 150px
 test(`${engine} 电脑发帖：正文框约四成屏高，预览长内容在框里滚，框和输入框一样高`,async()=>{
  if(engine==="webkit")return;
  const paneHeight=page=>page.locator(".nsmax-editor-surface > [data-nsmax-editor-pane]").first().evaluate(e=>Math.round(e.getBoundingClientRect().height));
  for(const [edit,expect] of [[false,()=>150],[true,h=>Math.min(520,Math.max(240,h*0.4))]]){
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{viewport:{width:1280,height:720},seed,html:P.postPage(edit?{editorMode:"edit-discussion"}:{})});
   try{
    await page.waitForSelector(".md-editor.nsmax-compact-reply .nsmax-editor-surface > [data-nsmax-editor-pane]");
    if(edit)await page.waitForSelector(".md-editor[data-nsmax-editor-mode='edit-discussion']");
    const h=await paneHeight(page);
    assert.ok(Math.abs(h-expect(720))<=2,`帖子页${edit?"编辑主帖":"回复框"}：正文框 ${h}px`);
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
  const {context,page,errors}=await open(browser,"https://www.nodeseek.com/new-discussion",{viewport:{width:1440,height:900},seed,html:P.newPostPage()});
  try{
   await page.waitForSelector(".md-editor.nsmax-compact-reply .nsmax-editor-controls");
   assert.ok(Math.abs(await paneHeight(page)-360)<=2,`发帖页正文框约四成屏高 ${await paneHeight(page)}`);
   await page.locator(".md-editor textarea").first().fill(Array.from({length:60},(_,i)=>`第 ${i+1} 段`).join("\n\n"));
   const pane=await page.locator(".nsmax-editor-surface > [data-nsmax-editor-pane]").evaluate(e=>Math.round(e.getBoundingClientRect().height));
   await page.locator(".nsmax-editor-controls button[aria-label='预览']").click();
   const preview=page.locator(".nsmax-editor-preview");
   const s=await preview.evaluate(p=>({h:Math.round(p.getBoundingClientRect().height),overflow:getComputedStyle(p).overflowY,scroll:p.scrollHeight,client:p.clientHeight}));
   assert.ok(Math.abs(s.h-pane)<=1,`预览框和输入框一样高 ${pane} / ${JSON.stringify(s)}`);
   assert.equal(s.overflow,"auto");
   assert.ok(s.scroll>s.client+100,JSON.stringify(s));
   await preview.hover();
   await page.mouse.wheel(0,400);
   await page.waitForFunction(()=>document.querySelector(".nsmax-editor-preview").scrollTop>50,null,{timeout:3000});
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 });

 // 私信「预览」（2026-12-08，和回复框「预览无法拖动」同一类）：以前预览按内容长高，聊天卡片高度固定、超出截掉——
 // 写长一点点「预览」，上面的消息被挤没，预览下半截看不到也滚不动。现在预览和输入框一样高，内容多在框里滚
 test(`${engine} 私信预览：和输入框一样高，长内容在框里滚，聊天卡片不被撑破`,async()=>{
  const long=Array.from({length:40},(_,i)=>`第 ${i+1} 段：私信预览里要能一直划到最后一段。`).join("\n\n");
  for(const [width,height,mobile] of [[390,844,true],[320,568,true],[1440,900,false]]){
   const options=mobile?{viewport:{width,height},device:{...devices["iPhone 13"],viewport:{width,height}},seed}:{viewport:{width,height},seed};
   const {context,page,errors}=await open(browser,"https://www.nodeseek.com/notification#/message?mode=talk&to=10",{...options,html:P.nativeTalkPage({mobile})});
   try{
    await page.waitForSelector(".nspp-message-editor textarea",{timeout:10000});
    const state=()=>page.evaluate(()=>{const chat=document.querySelector(".nspp-messages-chat"),composer=document.querySelector(".nspp-messages-composer"),p=document.querySelector(".nspp-message-editor-preview");
     return{composer:Math.round(composer.getBoundingClientRect().height),overflow:chat.scrollHeight-chat.clientHeight,preview:p.hidden?0:Math.round(p.getBoundingClientRect().height),oy:getComputedStyle(p).overflowY,scroll:p.scrollHeight,client:p.clientHeight,top:p.scrollTop};});
    await page.locator(".nspp-message-editor textarea").first().fill(long);
    const input=await page.locator(".nspp-message-editor textarea").first().evaluate(t=>Math.round(t.getBoundingClientRect().height));
    const edit=await state();
    await page.locator("button.nspp-message-editor-tab",{hasText:"预览"}).click();
    await page.waitForFunction(()=>document.querySelector(".nspp-message-editor-preview:not([hidden]) p"));
    const view=await state();
    const label=`${width}×${height}`;
    assert.ok(Math.abs(view.preview-input)<=1,`${label}：预览和输入框一样高 ${input} / ${JSON.stringify(view)}`);
    assert.ok(Math.abs(view.composer-edit.composer)<=1,`${label}：切到预览输入区不变高 ${edit.composer} → ${view.composer}`);
    assert.ok(view.overflow<=2,`${label}：聊天卡片没被撑破 ${JSON.stringify(view)}`);
    assert.equal(view.oy,"auto",label);
    assert.ok(view.scroll>view.client+100,`${label}：${JSON.stringify(view)}`);
    if(engine!=="webkit"){
     const preview=page.locator(".nspp-message-editor-preview");
     if(mobile){
      const box=await preview.boundingBox(),cdp=await context.newCDPSession(page);
      const x=Math.round(box.x+box.width/2),from=Math.round(box.y+box.height-10),to=Math.round(box.y+10);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y:from}]});
      for(let i=1;i<=10;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:Math.round(from+(to-from)*i/10)}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
     }else{
      await preview.hover();
      await page.mouse.wheel(0,300);
     }
     await page.waitForFunction(()=>document.querySelector(".nspp-message-editor-preview").scrollTop>20,null,{timeout:3000});
    }
    assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 });
}
