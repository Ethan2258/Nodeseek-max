"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { webkit, devices } = require("playwright");
const { launch, open } = require("./harness.cjs");
const P = require("./fixtures/pages.cjs");
const STATE = "nspp:state:www.nodeseek.com:sb-my-replies";
const SETTINGS = "nspp:settings:www.nodeseek.com";
const ready = page => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const state = (posts, joined = {}) => ({ "posts:1": posts, "joined:1": joined, "posts:1:synced": Date.now(), "posts:1:done": true });
const settings = { attendance: { enabled: false }, "modern-theme": { font: "system" } };
const rulesInit = rules => `localStorage.setItem("nsmax:lottery-rules", ${JSON.stringify(JSON.stringify(rules))});`;
const seed = value => ({ [SETTINGS]: settings, [STATE]: value });
const ruleLink = (post, time, start = 1) => `<p><a href="https://www.nodeseek.com/lucky?post=${post}&amp;time=${time}&amp;count=1&amp;start=${start}&amp;duplicate=false">开奖链接</a></p>`;
for (const engine of (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",")) {
  let browser;
  test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
  test.after(async () => { await browser?.close(); });

  test(`${engine} 已回复 / 已参与：首屏即显示，静止时不重写 DOM，也不增加查询`, async () => {
    for (const mobile of [false, true]) for (const dark of [false, true]) {
      const time = Date.now() + 864e5;
      const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", {
        html: P.listPage({ mobile, dark }), colorScheme: dark ? "dark" : "light",
        device: mobile ? { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } } : {},
        manager: mobile ? { type: "userscripts", delay: 10 } : undefined,
        seed: seed(state({ 1000: [3], 1002: [5, 12] })),
        init: rulesInit({ 1000: [{ start: 1, time }] }) + `
          localStorage.setItem("nsmax:special-posts",JSON.stringify({"1000":"lottery"}));
          const mark=performance.mark.bind(performance);
          performance.mark=(name,...args)=>{if(name==="nsmax:primary-ready")window.__replyTagsAtPrimary=document.querySelectorAll(".nsmax-replied-badge").length;return mark(name,...args)};
          window.__markerShifts=[];
          new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)__markerShifts.push({t:e.startTime,v:e.value})}).observe({type:"layout-shift",buffered:true});
        `
      });
      try {
        await ready(page);
        assert.equal(await page.locator(".nsmax-replied-badge").count(), 2);
        assert.equal(await page.locator(".nsmax-joined-badge").count(), 1);
        assert.equal(await page.evaluate(() => __replyTagsAtPrimary), 2);
        const badge = await page.locator(".nsmax-joined-badge").evaluate(e => ({ font: getComputedStyle(e).fontSize, radius: getComputedStyle(e).borderRadius, color: getComputedStyle(e).color, background: getComputedStyle(e).backgroundColor, border: getComputedStyle(e).borderColor, padding: getComputedStyle(e).padding }));
        assert.equal(badge.font, "11px"); assert.ok(parseFloat(badge.radius) >= 10);
        assert.equal(badge.color, dark ? "rgb(168, 171, 187)" : "rgb(85, 90, 106)");
        assert.equal(badge.background, dark ? "rgb(26, 27, 36)" : "rgb(250, 251, 252)");
        assert.equal(badge.border, dark ? "rgb(42, 44, 56)" : "rgb(224, 226, 232)");
        assert.equal(badge.padding, mobile ? "0px 7px" : "0px 8px");
        const labels=await page.locator("li.post-list-item").first().locator(".post-title").evaluate(e=>[...e.children].filter(n=>n.matches(".nsmax-prize-badge,.nsmax-joined-badge,.nsmax-replied-badge")).map(n=>n.textContent));
        assert.deepEqual(labels,["抽奖","已参与","已回复"]);
        // 电脑上空闲时排后台要查的帖子，每行记一次 data-nsmax-special-id：机器忙的时候这一步晚到一两秒，等它记完再看
        if (!mobile) await page.waitForFunction(() => document.querySelector("li.post-list-item[data-nsmax-special-id]"));
        await page.waitForTimeout(100);
        // 屏幕外的行趁空闲提前排好时，每行打一次 data-nsmax-cv-done，和标记无关，不算
        await page.evaluate(() => { window.__markerMutations=0;window.__markerObserver=new MutationObserver(rows=>__markerMutations+=rows.filter(row=>row.attributeName!=="data-nsmax-cv-done").length);__markerObserver.observe(document.querySelector("ul.post-list"),{subtree:true,childList:true,attributes:true,characterData:true}); });
        await page.waitForTimeout(650);
        const stable = await page.evaluate(() => { __markerObserver.disconnect(); const fcp=performance.getEntriesByName("first-contentful-paint")[0]?.startTime||0;return{mutations:__markerMutations,shifts:__markerShifts.filter(e=>e.t>fcp).reduce((n,e)=>n+e.v,0),overflow:document.documentElement.scrollWidth>innerWidth+1}; });
        assert.equal(stable.mutations, 0); assert.equal(stable.shifts, 0); assert.equal(stable.overflow, false);
        assert.equal(calls["/api/content/list-comments"], undefined);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 参与标记按起始楼层与开奖时间判断，未知历史记录保持未确认`, async () => {
    const future = Date.now() + 864e5, past = Date.now() - 864e5;
    for (const [floors, rule, joined, expected] of [
      [[3], { start: 5, time: future }, {}, 0],
      [[5], { start: 5, time: future }, {}, 1],
      [[8], { start: 5, time: past }, {}, 0],
      [[8], { start: 5, time: past }, { [`1000:5:${past}`]: 8 }, 1]
    ]) {
      const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: P.listPage(), seed: seed(state({ 1000: floors }, joined)), init: rulesInit({ 1000: [rule] }) });
      try {
        await ready(page);
        assert.equal(await page.locator(".nsmax-replied-badge").count(), 1);
        assert.equal(await page.locator(".nsmax-joined-badge").count(), expected);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 真实回帖才记参与：点参与不产生标记，新楼层到达后更新，跨标签页无需轮询`, async () => {
    const time = Date.now() + 864e5;
    const html = P.postPage().replace("<h2>配置说明</h2>", ruleLink(1000, time) + "<h2>配置说明</h2>");
    const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html, seed: seed(state({})), pages: { "/": P.listPage() } });
    try {
      await ready(page);
      await page.locator(".nsmax-lottery-join").click();
      assert.equal(await page.locator(".nsmax-replied-badge,.nsmax-joined-badge").count(), 0);
      await page.evaluate(() => {
        const row=document.querySelector("ul.comments>li.content-item").cloneNode(true);
        row.id="9";row.querySelector(".nsmax-author-col")?.remove();
        const name=row.querySelector(".author-info .author-name");name.href="/space/1";name.textContent="tester";
        row.querySelector("time").dateTime=new Date().toISOString();
        document.querySelector("ul.comments").append(row);
      });
      await page.waitForSelector('.nsmax-lottery-me[data-tone="joined"]');
      assert.match(await page.locator(".nsmax-lottery-me").textContent(), /你已参与 · 第 9 楼/);
      assert.equal(await page.locator(".nsmax-lottery-actions").evaluate(e => getComputedStyle(e).display), "none", "参与以后不再显示「回复参与」");
      assert.equal(await page.locator(".nsk-post .nsmax-replied-badge").count(), 1);
      assert.equal(await page.locator(".nsk-post .post-title .nsmax-joined-badge").count(), 1);
      const second = await context.newPage();
      await second.goto("https://www.nodeseek.com/");
      await ready(second);
      assert.equal(await second.locator(".nsmax-replied-badge").count(), 1);
      await page.evaluate(key => {
        const data=JSON.parse(localStorage.getItem(key));data["posts:1"]["1002"]=[12];localStorage.setItem(key,JSON.stringify(data));
      }, STATE);
      await second.waitForFunction(() => document.querySelectorAll(".nsmax-replied-badge").length === 2);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`${engine} 关闭功能、未登录或切换账号时不出现他人的回复与参与标记`, async () => {
    for (const mode of ["disabled", "guest", "other-account"]) {
      const currentSeed = seed(state({ 1000: [3] }));
      if (mode === "disabled") currentSeed[SETTINGS] = { ...settings, "sb-my-replies": { enabled: false } };
      const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", {
        html: P.listPage({ guest: mode === "guest" }), seed: currentSeed,
        init: mode === "other-account" ? 'document.addEventListener("DOMContentLoaded",()=>{window.__config__.user.member_id=2;});' : ""
      });
      try { await ready(page);assert.equal(await page.locator(".nsmax-replied-badge,.nsmax-joined-badge,.nsmax-my-replies").count(),0);assert.deepEqual(errors,[]); }
      finally { await context.close(); }
    }
  });

  // 2026-12-21：退出登录以后（记录还存着），首屏的标记收掉了，自动翻页接上来的新行以前又按那份记录标上
  test(`${engine} 退出登录、关掉「回帖足迹」时自动翻页接上来的行也不标；开着时新行画出来就有标记`, async () => {
    for (const mode of ["guest", "disabled", "on"]) {
      const enabled = mode === "on";
      const next = P.listPage().replace(/\/post-(\d+)-/g, (_, id) => `/post-${Number(id) + 1000}-`);
      const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", {
        html: P.listPage({ guest: mode === "guest" }), pages: { "/page-2": next },
        seed: { ...seed(state({ 1000: [3], 2001: [4] })), [SETTINGS]: { ...settings, "infinite-scroll": { posts: true }, "sb-my-replies": { enabled: mode !== "disabled" } } }
      });
      try {
        await ready(page);
        await page.locator("button.nspp-action").filter({ hasText: "加载下一页" }).evaluate((el) => el.click());
        await page.waitForSelector('.post-title a[href*="/post-2001-"]', { state: "attached" });
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const marked = () => page.evaluate(() => [...document.querySelectorAll(".post-list-item")].filter((row) => row.querySelector(".nsmax-replied-badge")).map((row) => row.querySelector(".post-title a").getAttribute("href").match(/post-(\d+)/)[1]));
        assert.deepEqual(await marked(), enabled ? ["1000", "2001"] : [], mode);
        await page.waitForTimeout(700);
        assert.deepEqual(await marked(), enabled ? ["1000", "2001"] : [], `${mode}：整页整理过后也一样`);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 已开奖旧帖以回复原始时间补齐参与证据，开奖后回复不标已参与`, async () => {
    const time = Date.now() - 864e5;
    for (const before of [true, false]) {
      const created = new Date(time + (before ? -36e5 : 36e5)).toISOString();
      const html = P.postPage().replaceAll('href="/space/11"', 'href="/space/1"').replaceAll("2026-10-03T04:00:00.000Z", created).replace("<h2>配置说明</h2>", ruleLink(1000, time) + "<h2>配置说明</h2>");
      const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html, seed: seed(state({})) });
      try {
        await ready(page);assert.equal(await page.locator(".nsmax-replied-badge").count(),1);
        assert.equal(await page.locator('.nsmax-lottery-me[data-tone="joined"]').count(),before?1:0);
        assert.deepEqual(errors,[]);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 我的回复按每页楼数跳转，引用其他帖的抽奖前往原帖并保留正确参与状态`, async () => {
    const html=P.postPage().replace("<h2>配置说明</h2>",ruleLink(9999,Date.now()+864e5)+"<h2>配置说明</h2>");
    const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html,seed:seed(state({1000:[15]})),init:'document.addEventListener("DOMContentLoaded",()=>{window.__config__.commmentPerPage=4;});',pages:{"/post-9999-1":P.postPage()}});
    try{
      await ready(page);assert.equal(await page.locator(".comment-container .nsmax-my-replies a").getAttribute("href"),"/post-1000-4#15");
      const card=page.locator(".nsmax-lottery");
      assert.equal(await card.locator(".nsmax-lottery-me[data-tone]").count(),0);
      assert.equal(await card.locator(".nsmax-lottery-prize").textContent(),"见原帖","别的帖子的抽奖不拿本帖标题当奖品");
      assert.equal(await card.getByRole("link",{name:"前往原帖参与",exact:true}).getAttribute("href"),"/post-9999-1","前往原帖是链接，能新标签页打开");
      await Promise.all([page.waitForURL("**/post-9999-1"),card.getByRole("link",{name:"前往原帖参与",exact:true}).click()]);
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  });

  test(`${engine} 开奖链接省略 post 时补齐当前帖，不丢失参与标记或查看模式`, async () => {
    const link=ruleLink(1000,Date.now()+864e5).replace("post=1000&amp;","");
    const html=P.postPage().replaceAll('href="/space/11"','href="/space/1"').replace("<h2>配置说明</h2>",link+"<h2>配置说明</h2>");
    const {context,page,errors}=await open(browser,"https://www.nodeseek.com/post-1000-1",{html,seed:seed(state({}))});
    try{
      await ready(page);
      const card=page.locator(".nsmax-lottery");
      assert.equal(await card.getAttribute("data-nsmax-post"),"1000");
      assert.equal(await card.locator('.nsmax-lottery-me[data-tone="joined"]').count(),1);
      assert.equal(await card.getByRole("button",{name:"回复参与",exact:true}).count(),0,"已参与时没有「回复参与」");
      const href=new URL(await card.locator(".nsmax-lottery-view").getAttribute("href"));
      assert.equal(href.searchParams.get("post"),"1000");assert.deepEqual(href.searchParams.getAll("mode"),["view"]);
      assert.equal(page.url(),"https://www.nodeseek.com/post-1000-1");assert.deepEqual(errors,[]);
    }finally{await context.close();}
  });

  test(`${engine} 抽奖奖品取原始标题，不混入已回复和已参与标签`, async () => {
    const time = Date.now() + 864e5;
    const html = P.postPage().replace("<h2>配置说明</h2>", ruleLink(1000, time) + "<h2>配置说明</h2>");
    const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", {
      html, seed: seed(state({ 1000: [1] })), init: rulesInit({ 1000: [{ start: 1, time }] })
    });
    try {
      await ready(page);
      assert.equal(await page.locator(".nsk-post .post-title .nsmax-joined-badge").count(), 1);
      assert.equal(await page.locator(".nsmax-lottery-prize").textContent(), "出一台香港 CN2 GIA 小鸡，年付 99");
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  // 2026-11-28：主帖里只有别的帖子的开奖链接（引用、推荐别人的抽奖）不再算本帖是抽奖帖，标题前不挂「抽奖」
  test(`${engine} 引用外帖的过期开奖不污染本帖状态，旧的错误结束缓存可恢复`, async () => {
    const past = Date.now() - 864e5, future = Date.now() + 864e5;
    for (const links of [[9999], [9999, 1000], [1000, 9999]]) {
      const html = P.postPage().replace("<h2>配置说明</h2>", links.map(post => ruleLink(post, post === 1000 ? future : past)).join("") + "<h2>配置说明</h2>");
      const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", {
        html, seed: seed(state({})), init: `localStorage.setItem("nsmax:lottery-times", JSON.stringify({1000:${past}}));localStorage.setItem("nsmax:lottery-ended",JSON.stringify(["1000"]));localStorage.setItem("nsmax:special-posts",JSON.stringify({1000:"lottery"}));localStorage.setItem("nsmax:lottery-rows",JSON.stringify({1000:{t:"旧记录"}}));`
      });
      try {
        await ready(page);
        assert.equal(await page.locator(".nsk-post .post-title .nsmax-prize-badge").count(), links.includes(1000) ? 1 : 0, JSON.stringify(links));
        assert.equal(await page.locator(".nsk-post .post-title .nsmax-ended-badge").count(), 0, JSON.stringify(links));
        const cached = await page.evaluate(() => ({ times: JSON.parse(localStorage.getItem("nsmax:lottery-times")), ended: JSON.parse(localStorage.getItem("nsmax:lottery-ended")) }));
        assert.equal(cached.times[1000], links.includes(1000) ? future : undefined);
        assert.deepEqual(cached.ended, []);
        // 以前版本按外帖链接记下的「抽奖帖」和「抽奖」分类行，打开第一页就撤掉；主帖有本帖链接的照留
        const marks = await page.evaluate(() => ({ kinds: JSON.parse(localStorage.getItem("nsmax:special-posts") || "{}")[1000] || "", row: !!JSON.parse(localStorage.getItem("nsmax:lottery-rows") || "{}")[1000] }));
        assert.deepEqual(marks, links.includes(1000) ? { kinds: "lottery", row: true } : { kinds: "", row: false }, JSON.stringify(links));
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 评论中的本帖开奖时间持续保留，后续评论页不凭缺失信息清空缓存`, async () => {
    const future = Date.now() + 864e5;
    for (const [pageNumber, inComments] of [[1, true], [2, false], [1, false]]) {
      let html = P.postPage().replace("<h2>配置说明</h2>", ruleLink(9999, Date.now() - 864e5) + "<h2>配置说明</h2>");
      if (inComments) html = html.replace("收了，私信你", '<a href="/lucky?post=1000">稍后补充开奖时间</a>').replace("价格不错，帮顶", ruleLink(1000, future));
      const { context, page, errors } = await open(browser, `https://www.nodeseek.com/post-1000-${pageNumber}`, {
        html, seed: seed(state({})), init: !inComments ? `localStorage.setItem("nsmax:lottery-times", JSON.stringify({1000:${future}}));` : ""
      });
      try {
        await ready(page);
        await page.evaluate(() => document.querySelector("ul.comments").append(document.createElement("li")));
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nsmax:lottery-times") || "{}")[1000]), future);
        assert.equal(await page.locator(".nsk-post .post-title .nsmax-ended-badge").count(), 0);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  test(`${engine} 开奖链接的域名别名仅在同一论坛内归一，不套用另一论坛的数据`, async () => {
    const time=Date.now()+864e5;
    for(const [host,href,card,anchorText] of [
      ["www.nodeseek.com",`https://nodeseek.com/lucky?post=1000&time=${time}`,true],
      ["www.deepflood.com",`HTTPS://DEEPFLOOD.COM/lucky?post=1000&time=${time}`,true],
      ["www.deepflood.com",`https://www.nodeseek.com/lucky?post=1000&time=${time}`,false],
      ["www.nodeseek.com",`https://www.deepflood.com/lucky?post=1000&time=${time}`,false],
      ["www.nodeseek.com",`https://www.deepflood.com/lucky?post=1000&time=${time}`,false,`/lucky?post=1000&time=${time}`]
    ]){
      const text=anchorText?`<a href="${href}">${anchorText}</a>`:href;
      const html=P.postPage().replace("<h2>配置说明</h2>",`<p>${text}</p><h2>配置说明</h2>`);
      const {context,page,errors}=await open(browser,`https://${host}/post-1000-1`,{html,seed:seed(state({}))});
      try{
        await ready(page);
        assert.equal(await page.locator(".nsmax-lottery").count(),card?1:0,JSON.stringify({host,href,errors}));
        if(card){const view=new URL(await page.locator(".nsmax-lottery-view").getAttribute("href"));assert.equal(view.host,host);assert.equal(view.searchParams.get("mode"),"view");}
        assert.deepEqual(errors,[]);
      }finally{await context.close();}
    }
  });
}
