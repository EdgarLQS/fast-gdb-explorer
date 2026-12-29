"use strict";
const el = id => document.getElementById(id);
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  el("theme").textContent = dark ? "浅色模式" : "深色模式";
}
theme(matchMedia("(prefers-color-scheme: dark)").matches);
el("theme").onclick = () => theme(!document.documentElement.classList.contains("dark"));
el("about").onclick = () => document.querySelector("dialog").showModal();

function showEnvironment(active) {
  el("env").hidden = !active;
  el("logs").hidden = el("clear").hidden = active;
  el("envTab").setAttribute("aria-pressed", String(active));
  el("logTab").setAttribute("aria-pressed", String(!active));
}
el("logTab").onclick = () => showEnvironment(false);
el("envTab").onclick = () => showEnvironment(true);
el("clear").onclick = () => { el("logs").textContent = ""; };
function log(message) {
  const logs = el("logs");
  logs.textContent += new Date().toLocaleTimeString() + "   " + message + "\n";
  logs.scrollTop = logs.scrollHeight;
}
async function check() {
  el("check").disabled = true;
  try {
    const info = await window.explorerEnvironment();
    const enabled = info.fastGdb && typeof window.chooseGdb === "function";
    el("open").disabled = el("choose").disabled = !enabled;
    el("intro").textContent = enabled ? "打开本地 .gdb 文件夹，查看图层并测试查询。" : "当前构建未启用 fast-gdb SDK，仅可查看环境或导入报告。";
    el("version").textContent = "v" + info.version;
    el("platform").textContent = [info.platform, info.arch, info.build].join("  ·  ");
    el("detail").textContent = el("version").textContent + "   " + el("platform").textContent;
    for (const key of ["fastGdb", "gdal"]) {
      el(key).textContent = info[key] ? "已启用" : "未启用";
    }
    el("env").textContent = JSON.stringify(info, null, 2);
    document.body.classList.add("connected");
    el("status").textContent = "已连接本机";
    log("C++ 通信正常   " + el("platform").textContent);
  } catch (error) {
    document.body.classList.remove("connected");
    el("status").textContent = "未连接桌面程序";
    el("env").textContent = String(error);
    for (const key of ["fastGdb", "gdal", "version", "platform", "detail"]) el(key).textContent = "—";
    log("无法获取运行环境，请从桌面应用启动。");
  } finally {
    el("check").disabled = false;
  }
}
el("check").onclick = () => { showEnvironment(false); check(); };
showEnvironment(false);
log("已加载本地界面资源");

const tabs = [...document.querySelectorAll("[data-tab]")];
const reports = [];
let active, base, busy = false;
const node = (tag, text) => {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
};
function tab(id) {
  for (const button of tabs) {
    const selected = button.dataset.tab === id;
    button.setAttribute("aria-current", String(selected));
    el(button.dataset.tab).hidden = !selected;
  }
  document.querySelector(".panels").scrollTop = 0;
}
tabs.forEach(button => button.onclick = () => tab(button.dataset.tab));
function enable(id, value) {
  tabs.find(button => button.dataset.tab === id).disabled = !value;
}
function table(headers, rows) {
  const grid = node("div"), t = node("table"), head = t.createTHead().insertRow();
  grid.className = "grid";
  headers.forEach(label => head.append(node("th", label)));
  const body = t.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (value === null || typeof value === "object") {
        cell.className = "missing";
        cell.textContent = value === null ? "NULL" : value.unset ? "未设置" : value.bytes + " B";
      } else cell.textContent = String(value);
    }
  }
  grid.append(t);
  return grid;
}
async function work(label, fn) {
  if (busy) return;
  busy = true;
  const status = el("status").textContent;
  el("notice").hidden = true;
  el("status").textContent = label;
  el("run").disabled = true;
  try { await fn(); }
  catch (error) {
    el("notice").hidden = false;
    el("notice").textContent = error.message;
    log(error.message);
  } finally {
    el("status").textContent = status;
    el("run").disabled = busy = false;
  }
}
async function invoke(req) {
  const result = await window.runExplorer(req);
  if (result.error) throw new Error(result.error);
  return result;
}
function tree(layers) {
  const root = el("tree"), groups = new Map([["", root]]);
  root.replaceChildren();
  root.classList.add("loaded");
  for (const l of layers) {
    let key = "", parent = root;
    for (const component of l.path.split("/").filter(Boolean).slice(0,-1)) {
      key += "/" + component;
      if (!groups.has(key)) {
        const folder = node("details");
        folder.open = true;
        folder.append(node("summary", component));
        parent.append(folder);
        groups.set(key, folder);
      }
      parent = groups.get(key);
    }
    const button = node("button", l.name);
    button.title = l.path;
    button.onclick = () => work("读取图层…", () => selectLayer(l, button));
    parent.append(button);
  }
}
el("open").onclick = el("choose").onclick = () => work("打开数据库…", async () => {
  const path = await window.chooseGdb();
  if (!path) return;
  if (path.error) throw new Error(path.error);
  active = null;
  tab("overview");
  for (const id of ["preview","bench","files","diagnosis"]) enable(id,false);
  tree([]);
  el("database").textContent = "数据库";
  el("intro").textContent = "请选择可读取的 FileGDB 文件夹";
  const db = await invoke({action:"catalog"});
  el("database").textContent = db.name;
  el("database").title = path;
  tree(db.layers);
  el("intro").textContent = db.name + " · " + db.layers.length + " 个图层和表 · fast-gdb " + db.sdk;
  el("system").replaceChildren(table(["表名","行数","状态","说明"],db.system));
  const types = {gdbtable:"记录与字段",gdbtablx:"记录偏移",gdbindexes:"索引定义",atx:"属性索引",spx:"空间索引"};
  const files = db.files.sort((a,b) => a.name.localeCompare(b.name)).map(f =>
    [f.table || "—", f.name, types[f.name.split(".").pop()], f.bytes.toLocaleString()]);
  el("physical").replaceChildren(table(["逻辑表","文件","用途","字节"],files));
  enable("files",true);
  log(el("intro").textContent);
});
async function selectLayer(layer, button) {
  const data = await invoke({action:"preview",layer:layer.path});
  active = layer.path;
  document.querySelectorAll("#tree button").forEach(b => b.setAttribute("aria-current",String(b===button)));
  el("layerName").textContent = el("benchName").textContent = active;
  el("rows").replaceChildren(table(["FID", ...data.fields.map(f=>f[0])],data.rows));
  el("schema").replaceChildren(table(["字段","类型","别名","可空","域"],
    data.fields.map(([n,t,a,opt,d])=>[n,t,a,opt?"是":"否",d])));
  el("srs").textContent = data.srs || "无空间参考";
  el("field").replaceChildren(...data.fields.filter(f=>["Int32","Int64","Real","String"].includes(f[1]))
    .map(f=>new Option(f[0],f[0])));
  el("where").value = el("bbox").value = "";
  el("result").replaceChildren();
  el("diagnosis").replaceChildren(node("h3",active+" · 预览查询"),
    table(["指标","SDK 返回值"],[["预计路径",data.plan],["实际路径",data.actual],["返回记录",data.count],
      ["物化字节",data.bytes],["准备缓存命中",data.cacheHit?"是":"否"],["几何类型代码",data.geometryType]]));
  enable("preview",true);
  enable("diagnosis",true);
  enable("bench",!!el("field").options.length);
  tab("preview");
  log(active+" · 预览 "+data.count+" 条");
}
const ms = v => v.toFixed(4)+" ms";
function showResult(r) {
  const engines = [["fast-gdb "+r.sdk,r.fast,r.count]];
  if (r.gdal) engines.push(["GDAL "+r.gdalVersion,r.gdal,r.gdalCount]);
  const out = el("result");
  out.replaceChildren(node("h3",r.request.layer+" · "+r.request.field),
    table(["引擎","命中","中位数","P95","执行路径"],engines.map(([name,m,n])=>[name,n,ms(m.median),ms(m.p95),m.actual])));
  for (const [name,m] of engines) {
    const bar=node("meter");
    bar.max=Math.max(0.000001,...engines.map(e=>e[1].median));
    bar.value=m.median;
    out.append(node("span",name+" · "+ms(m.median)),bar);
  }
  out.append(node("p",!r.consistent?"结果不一致，已禁用加速比":!r.gdal?"单引擎测试，未启用 GDAL":
    "结果一致 · GDAL / fast-gdb 耗时比 "+(r.speedup?.toFixed(3) ?? "—")));
  if (r.difference) out.append(node("p","排序后首次差异 · 基准 FID "+r.difference.referenceFid+
    " / "+r.difference.engine+" FID "+r.difference.observedFid));
  out.append(saveButton(r));
}
el("query").onsubmit = event => {
  event.preventDefault();
  work("测试中…", async () => {
    el("result").replaceChildren();
    const req={action:"benchmark",layer:active,where:el("where").value.trim(),field:el("field").value,
      repeats:Number(el("repeats").value),autoOrder:el("strategy").value==="auto"};
    if (el("bbox").value.trim()) {
      const coords=el("bbox").value.split(",");
      if (coords.length!==4 || coords.some(c=>!c.trim() || !Number.isFinite(Number(c))))
        throw new Error("请输入四个以逗号分隔的坐标");
      req.bbox=coords.map(Number);
    }
    const r=await invoke(req);
    r.time=new Date().toISOString();
    showResult(r);
    el("diagnosis").replaceChildren(node("h3","最近一次测试 · "+active),node("pre",JSON.stringify(r,null,2)));
    reports.unshift(r);
    historyList();
    log(active+" · fast-gdb 中位数 "+ms(r.fast.median));
  });
};
function saveButton(r) {
  const button=node("button","导出 JSON");
  button.disabled=!window.saveReport;
  button.onclick=()=>work("保存报告…",async()=>{
    const result=await window.saveReport(r);
    if (result?.error) throw new Error(result.error);
    if (result) log("已保存报告（含本地路径及查询条件）");
  });
  return button;
}
function signature(r) {
  const q=r.request,e=r.environment;
  return JSON.stringify([q.path,q.layer,q.field,q.where,q.bbox,q.autoOrder,q.repeats,e.arch,e.platform,e.build,r.count,r.resultKey,!!r.gdal,r.gdalVersion]);
}
function historyList() {
  el("reports").replaceChildren();
  for (const r of reports) {
    const item=node("article"), q=r.request;
    item.append(node("b",r.time+" · fast-gdb "+r.sdk+" · "+ms(r.fast.median)),
      node("p",[q.path,q.layer,q.field,q.where,q.bbox,r.count+" 条",r.consistent?"已通过本轮校验":"不一致"].filter(Boolean).join(" · ")));
    const select=node("button",base===r?"当前基准":"设为基准"),compare=node("button","对比");
    select.disabled=!r.consistent;
    select.onclick=()=>{base=r;el("compare").textContent="已选择基准 "+r.time;historyList();};
    compare.disabled=!base || base===r;
    compare.onclick=()=>{
      el("compare").textContent=!r.consistent || signature(base)!==signature(r) || !base.fast.median || !r.resultKey ?
        "查询、环境或结果不可比" : "相对基准 fast-gdb "+base.sdk+" → "+r.sdk+"，中位耗时变化 "+
        ((r.fast.median/base.fast.median-1)*100).toFixed(2)+"%";
    };
    item.append(select,compare,saveButton(r));
    el("reports").append(item);
  }
}
el("importBtn").onclick=()=>el("import").click();
el("import").onchange=()=>work("导入报告…",async()=>{
  const input=el("import"), files=Array.from(input.files);
  input.value="";
  const loaded=[];
  for (const file of files) {
    if (file.size>1048576) throw new Error("报告超过 1 MiB");
    const r=JSON.parse(await file.text());
    if (r?.format!==1 || r.request?.action!=="benchmark" || !Number.isFinite(r.fast?.median) ||
        r.fast.median<0 || typeof r.consistent!=="boolean" || !r.environment?.platform ||
        typeof r.request.layer!=="string" || typeof r.request.path!=="string" || !Number.isInteger(r.count))
      throw new Error("报告格式无效");
    loaded.push(r);
  }
  reports.unshift(...loaded);
  historyList();
});
tab("overview");
check();
