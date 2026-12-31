"use strict";
const el = (id) => document.getElementById(id);
const node = (tag, text) => {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
};
function button(label, title, click) {
  const b = node("button", label);
  b.title = title;
  b.onclick = click;
  return b;
}
const databases = new Map(),
  tabs = [],
  reports = [];
let selected,
  recent = [],
  base,
  restoring = true,
  queue = Promise.resolve();
function log(text) {
  el("logs").textContent += new Date().toLocaleTimeString() + "  " + text + "\n";
  el("logs").scrollTop = el("logs").scrollHeight;
}
function warn(e) {
  el("notice").hidden = false;
  el("notice").textContent = e.message || String(e);
  log(el("notice").textContent);
}
function work(label, operation) {
  queue = queue.then(async () => {
    el("notice").hidden = true;
    el("status").textContent = label;
    try {
      await operation();
    } catch (e) {
      warn(e);
    } finally {
      el("status").textContent = "就绪";
    }
  });
  return queue;
}
async function invoke(request) {
  const result = await window.runExplorer(request);
  if (result.error) throw new Error(result.error);
  return result;
}
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  el("theme").textContent = dark ? "浅色模式" : "深色模式";
}
theme(matchMedia("(prefers-color-scheme:dark)").matches);
el("theme").onclick = () => {
  theme(!document.documentElement.classList.contains("dark"));
  persist();
};
el("about").onclick = () => el("info").showModal();
el("logBtn").onclick = () => (el("console").hidden = !el("console").hidden);
el("clear").onclick = () => (el("logs").textContent = "");
function persist() {
  if (restoring || !window.workspaceState) return;
  const pinned = tabs.filter((t) => t.layer && t.pinned).map((t) => [t.db.path, t.layer.path]);
  window
    .workspaceState({
      open: [...databases.keys()],
      recent,
      pinned,
      dark: document.documentElement.classList.contains("dark"),
    })
    .then((r) => {
      if (r?.error) warn(new Error(r.error));
    })
    .catch(warn);
}
function renderRecent() {
  for (const id of ["recent", "recentList"]) {
    el(id).replaceChildren();
    for (const path of recent.slice(0, id === "recent" ? 3 : 10)) {
      el(id).append(
        button(path, path, () => {
          el("recentDialog").close();
          work("打开数据库…", () => openDb(path));
        }),
      );
    }
  }
  el("recentBtn").disabled = !recent.length;
}
el("recentBtn").onclick = () => el("recentDialog").showModal();
el("forget").onclick = () => {
  recent = [];
  renderRecent();
  persist();
};
function focusTab(t) {
  selected = t;
  el("overview").hidden = !!t;
  el("location").textContent = t?.db ? t.db.path + (t.layer?.path || "") : "";
  for (const item of tabs) {
    if (item.layer) {
      const duplicates = tabs.filter((other) => other.layer?.name === item.layer.name);
      item.label.firstElementChild.textContent =
        duplicates.length > 1 ? item.layer.name + " · " + item.db.name : item.layer.name;
    }
    item.view.hidden = item !== t;
    item.label.setAttribute("aria-current", String(t === item));
    item.label.classList.toggle("temp", !!item.layer && !item.pinned);
  }
  for (const db of databases.values()) {
    db.container
      .querySelectorAll(".layer")
      .forEach((b) => b.setAttribute("aria-current", String(t?.db === db && b.title === t.layer?.path)));
  }
  t?.label.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function closeTab(t) {
  const i = tabs.indexOf(t);
  if (i < 0) return;
  tabs.splice(i, 1);
  t.label.remove();
  if (t.view === el("bench")) t.view.hidden = true;
  else t.view.remove();
  focusTab(selected === t ? tabs[Math.min(i, tabs.length - 1)] : selected);
  persist();
}
function addTab(t, name) {
  t.label = node("div");
  const title = button(name, (t.db?.path || "") + (t.layer?.path || ""), () => focusTab(t));
  title.ondblclick = () => {
    t.pinned = true;
    focusTab(t);
    persist();
  };
  t.label.append(
    title,
    button("×", "关闭标签", () => closeTab(t)),
  );
  el("tabs").append(t.label);
  if (!t.view) {
    t.view = node("div");
    t.view.className = "panel";
    el("views").append(t.view);
  }
  tabs.push(t);
  focusTab(t);
  persist();
  return t;
}
function renderTree(db) {
  const list = db.container.querySelector(".children");
  const expanded = new Set([...list.querySelectorAll("details[open]")].map((x) => x.dataset.key));
  list.replaceChildren();
  const search = el("filter").value.trim().toLowerCase();
  const groups = new Map([["", list]]);
  for (const layer of db.layers) {
    if (search && !(db.name + layer.path).toLowerCase().includes(search)) continue;
    let key = "",
      parent = list;
    for (const name of layer.path.split("/").filter(Boolean).slice(0, -1)) {
      key += "/" + name;
      if (!groups.has(key)) {
        const group = node("details");
        group.dataset.key = key;
        group.open = !!search || expanded.has(key);
        group.append(node("summary", name));
        groups.set(key, group);
        parent.append(group);
      }
      parent = groups.get(key);
    }
    const b = button(layer.name, layer.path, () => work("读取表结构…", () => openLayer(db, layer)));
    b.className = "layer";
    b.ondblclick = () => work("固定标签…", () => openLayer(db, layer, true));
    b.oncontextmenu = (e) => {
      e.preventDefault();
      const menu = el("menu");
      menu.hidden = false;
      menu.style.left = Math.min(e.clientX, innerWidth - 130) + "px";
      menu.style.top = Math.min(e.clientY, innerHeight - 50) + "px";
      menu.firstElementChild.onclick = () => benchmark(db, layer);
    };
    parent.append(b);
  }
  if (!list.childElementCount) list.append(node("p", search ? "无匹配项" : "没有可用表"));
  if (search) db.container.open = true;
}
document.addEventListener("click", () => (el("menu").hidden = true));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") el("menu").hidden = true;
});
el("filter").oninput = () => {
  databases.forEach(renderTree);
  focusTab(selected);
};
function forgetDb(db) {
  for (const t of [...tabs]) if (t.db === db) closeTab(t);
  db.container.remove();
  databases.delete(db.path);
  el("count").textContent = databases.size;
  updateTargets();
  persist();
}
async function openDb(path, refresh = false) {
  if (!path) return;
  if (path.error) throw new Error(path.error);
  const old = databases.get(path);
  if (!refresh && el("filter").value) {
    el("filter").value = "";
    el("filter").oninput();
  }
  if (old && !refresh) {
    old.container.open = true;
    old.container.scrollIntoView({ block: "nearest" });
    return;
  }
  const db = await invoke({ path, action: "catalog" });
  if (old) forgetDb(old);
  db.path = path;
  databases.set(path, db);
  const root = (db.container = node("details")),
    summary = node("summary");
  root.open = true;
  const name = node("b", db.name);
  name.title = path;
  summary.append(
    name,
    node("small", db.layers.length),
    button("ⓘ", "系统表与文件", () => work("读取文件…", () => files(db))),
    button("↻", "刷新并关闭此库标签", () => work("刷新…", () => openDb(path, true))),
    button("×", "关闭此库", () => work("关闭…", () => forgetDb(db))),
  );
  const list = node("div");
  list.className = "children";
  root.append(summary, list);
  el("tree").append(root);
  renderTree(db);
  el("count").textContent = databases.size;
  if (!restoring) recent = [path, ...recent.filter((p) => p !== path)].slice(0, 10);
  renderRecent();
  updateTargets();
  persist();
  log(path + " · " + db.layers.length + " 个图层和表");
}
el("open").onclick = el("choose").onclick = () =>
  work("打开数据库…", async () => openDb(await window.chooseGdb()));
window.openDropped = (paths) => {
  if (!paths.length) warn(new Error("无法识别路径，请使用「打开 GDB」"));
  for (const path of paths) work("打开数据库…", () => openDb(path));
};
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  if (window.chrome?.webview?.postMessageWithAdditionalObjects)
    window.chrome.webview.postMessageWithAdditionalObjects("drop", Array.from(e.dataTransfer.files));
  else window.openDropped([]);
});
function table(headers, rows) {
  const grid = node("div"),
    t = node("table"),
    head = t.createTHead().insertRow();
  grid.className = "grid";
  headers.forEach((label) => head.append(node("th", label)));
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
async function files(db, layer, onlyIndexes = false) {
  if (!db.inventory) db.inventory = await invoke({ action: "inventory", path: db.path });
  const items = db.inventory.files
    .filter(
      (f) =>
        (!layer || f.table === layer.name) && (!onlyIndexes || /\.(spx|atx|gdbindexes)$/i.test(f.name)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const types = {
    gdbtable: "记录与字段",
    gdbtablx: "记录偏移",
    gdbindexes: "索引定义",
    atx: "属性索引",
    spx: "空间索引",
  };
  const grid = items.length
    ? table(
        ["逻辑表", "文件", "用途", "字节"],
        items.map((f) => [
          f.table || "—",
          f.name,
          types[f.name.split(".").pop()],
          f.bytes.toLocaleString(),
        ]),
      )
    : node("p", "未找到关联文件。逻辑表映射需要启用 GDAL。");
  if (layer) return grid;
  const found = tabs.find((t) => t.db === db && !t.layer);
  if (found) return focusTab(found);
  const t = addTab({ db }, db.name);
  t.view.append(
    node("h3", "系统表检查"),
    table(["表名", "行数", "状态", "说明"], db.inventory.system),
    node("h3", "物理文件"),
    grid,
  );
}
async function openLayer(db, layer, pinned = false) {
  const existing = tabs.find((t) => t.db === db && t.layer === layer);
  if (existing) {
    existing.pinned ||= pinned;
    focusTab(existing);
    persist();
    return;
  }
  const data = await invoke({ action: "schema", path: db.path, layer: layer.path });
  const temp = tabs.find((t) => t.layer && !t.pinned);
  if (temp && !pinned) closeTab(temp);
  const t = addTab({ db, layer, pinned }, layer.name);
  const nav = node("div"),
    panes = [];
  nav.className = "subnav";
  t.view.append(nav);
  function pane(name, init) {
    const content = node("div");
    content.className = "pane";
    content.hidden = true;
    let ready = false;
    const show = async () => {
      if (!ready) {
        await init(content);
        ready = true;
      }
      for (const [key, body] of panes) {
        key.setAttribute("aria-current", String(key === b));
        body.hidden = key !== b;
      }
    };
    const b = button(name, name, () => work("读取" + name + "…", show));
    panes.push([b, content, show]);
    nav.append(b);
    t.view.append(content);
  }
  pane("表结构", (view) => {
    const srs = node("details");
    srs.append(node("summary", "空间参考 · WKT"), node("pre", data.srs || "无空间参考"));
    view.append(
      node("p", db.name + "  /  " + layer.path.slice(1) + "  ·  " + data.fields.length + " 个字段"),
      table(
        ["字段名", "类型", "别名", "可空", "域"],
        data.fields.map(([n, k, a, opt, d]) => [n, k, a, opt ? "是" : "否", d]),
      ),
      srs,
    );
  });
  pane("属性数据", (view) => attributes(t, view, data));
  pane("索引", async (view) => view.append(await files(db, layer, true)));
  pane("文件信息", async (view) => view.append(await files(db, layer)));
  nav.append(button("性能测试 ↗", "测试当前图层", () => benchmark(db, layer)));
  await panes[0][2]();
}
async function attributes(t, view, schema) {
  const tools = node("div"),
    holder = node("div"),
    find = node("input"),
    range = node("span");
  tools.className = "tools";
  find.type = "search";
  find.placeholder = "搜索本页";
  let offset = 0,
    page;
  const prev = button("上一页", "上一页", () => work("读取上一页…", () => load(offset - 100)));
  const next = button("下一页", "下一页", () => work("读取下一页…", () => load(offset + 100)));
  const copy = button("复制", "复制当前可见行和列名", async () => {
    const text = [...holder.querySelectorAll("tr")]
      .map((row) => [...row.cells].map((c) => c.textContent).join("\t"))
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const tmp = node("textarea");
      tmp.value = text;
      view.append(tmp);
      tmp.select();
      const ok = document.execCommand("copy");
      tmp.remove();
      if (!ok) return warn(new Error("无法访问剪贴板，请选择表格内容复制"));
    }
    copy.textContent = "已复制";
    setTimeout(() => (copy.textContent = "复制"), 1200);
  });
  tools.append(prev, range, next, find, copy);
  function draw() {
    const key = find.value.toLowerCase();
    const visible = page.rows.filter(
      (row) => !key || row.some((v) => String(v).toLowerCase().includes(key)),
    );
    holder.replaceChildren(table(["FID", ...schema.fields.map((f) => f[0])], visible));
    range.textContent = page.rows.length ? offset + 1 + "–" + (offset + page.rows.length) : "无记录";
    prev.disabled = !offset;
    next.disabled = !page.more;
  }
  async function load(start) {
    if (start < 0 || (start > offset && !page?.more)) return;
    prev.disabled = next.disabled = true;
    try {
      page = await invoke({ action: "preview", path: t.db.path, layer: t.layer.path, offset: start });
      offset = start;
    } finally {
      if (page) draw();
    }
  }
  find.oninput = draw;
  await load(0);
  view.replaceChildren(tools, holder);
}

let targets = [],
  target;
function updateTargets(db = target?.db, layer = target?.layer) {
  targets = [...databases.values()].flatMap((d) => d.layers.map((l) => ({ db: d, layer: l })));
  el("target").replaceChildren(
    ...targets.map(({ db, layer }, i) => new Option(db.path + " · " + layer.path, i)),
  );
  const index = targets.findIndex((t) => t.db === db && t.layer === layer);
  el("target").selectedIndex = index;
  if (index < 0) {
    target = null;
    el("query").hidden = true;
    el("diagnosis").hidden = true;
    el("result").replaceChildren();
  }
}
async function setTarget(item) {
  target = item;
  el("query").hidden = true;
  el("diagnosis").hidden = true;
  el("result").replaceChildren();
  if (!item) {
    el("history").open = true;
    return;
  }
  const { db, layer } = item;
  const data = await invoke({ action: "schema", path: db.path, layer: layer.path });
  el("query").reset();
  el("field").replaceChildren(
    ...data.fields
      .filter((f) => ["Int32", "Int64", "Real", "String"].includes(f[1]))
      .map((f) => new Option(f[0], f[0])),
  );
  if (!el("field").options.length) throw new Error("此表没有可用于对比的字段");
  el("query").hidden = false;
}
function benchmark(db, layer) {
  return work("准备性能测试…", async () => {
    const existing = tabs.find((t) => t.view === el("bench"));
    if (existing) focusTab(existing);
    else addTab({ view: el("bench") }, "性能测试");
    const choice = layer ? targets.find((t) => t.db === db && t.layer === layer) : target || targets[0];
    if (!choice || target?.db !== choice.db || target?.layer !== choice.layer || el("query").hidden) {
      el("target").selectedIndex = targets.indexOf(choice);
      await setTarget(choice);
    }
  });
}
el("target").onchange = () => {
  const item = targets[el("target").selectedIndex];
  work("读取表结构…", () => setTarget(item));
};
el("benchBtn").onclick = () => benchmark(selected?.db, selected?.layer);
const ms = (v) => v.toFixed(4) + " ms";
function showResult(r) {
  const engines = [["fast-gdb " + r.sdk, r.fast, r.count]];
  if (r.gdal) engines.push(["GDAL " + r.gdalVersion, r.gdal, r.gdalCount]);
  const out = el("result");
  out.replaceChildren(
    node("h3", r.request.layer + " · " + r.request.field),
    table(
      ["引擎", "命中", "中位数", "P95", "执行路径"],
      engines.map(([name, m, n]) => [name, n, ms(m.median), ms(m.p95), m.actual]),
    ),
  );
  for (const [name, m] of engines) {
    const bar = node("meter");
    bar.max = Math.max(0.000001, ...engines.map((e) => e[1].median));
    bar.value = m.median;
    out.append(node("span", name + " · " + ms(m.median)), bar);
  }
  out.append(
    node(
      "p",
      !r.consistent
        ? "结果不一致，已禁用加速比"
        : !r.gdal
          ? "单引擎测试，未启用 GDAL"
          : "结果一致 · GDAL / fast-gdb 耗时比 " + (r.speedup?.toFixed(3) ?? "—"),
    ),
  );
  if (r.difference)
    out.append(
      node(
        "p",
        "排序后首次差异 · 基准 FID " +
          r.difference.referenceFid +
          " / " +
          r.difference.engine +
          " FID " +
          r.difference.observedFid,
      ),
    );
  out.append(saveButton(r));
}
el("query").onsubmit = (event) => {
  event.preventDefault();
  work("测试中…", async () => {
    el("result").replaceChildren();
    const req = {
      action: "benchmark",
      path: target.db.path,
      layer: target.layer.path,
      where: el("where").value.trim(),
      field: el("field").value,
      repeats: Number(el("repeats").value),
      autoOrder: el("strategy").value === "auto",
    };
    if (el("bbox").value.trim()) {
      const coords = el("bbox").value.split(",");
      if (coords.length !== 4 || coords.some((c) => !c.trim() || !Number.isFinite(Number(c))))
        throw new Error("请输入四个以逗号分隔的坐标");
      req.bbox = coords.map(Number);
    }
    el("diagnosis").hidden = true;
    const r = await invoke(req);
    r.time = new Date().toISOString();
    showResult(r);
    el("diagnosis").hidden = false;
    el("raw").textContent = JSON.stringify(r, null, 2);
    reports.unshift(r);
    historyList();
    log(req.layer + " · fast-gdb 中位数 " + ms(r.fast.median));
  });
};
function saveButton(r) {
  const button = node("button", "导出 JSON");
  button.disabled = !window.saveReport;
  button.onclick = () =>
    work("保存报告…", async () => {
      const result = await window.saveReport(r);
      if (result?.error) throw new Error(result.error);
      if (result) log("已保存报告（含本地路径及查询条件）");
    });
  return button;
}
function signature(r) {
  const q = r.request,
    e = r.environment;
  return JSON.stringify([
    q.path,
    q.layer,
    q.field,
    q.where,
    q.bbox,
    q.autoOrder,
    q.repeats,
    e.arch,
    e.platform,
    e.build,
    r.count,
    r.resultKey,
    !!r.gdal,
    r.gdalVersion,
  ]);
}
function historyList() {
  el("reports").replaceChildren();
  for (const r of reports) {
    const item = node("article"),
      q = r.request;
    item.append(
      node("b", r.time + " · fast-gdb " + r.sdk + " · " + ms(r.fast.median)),
      node(
        "p",
        [
          q.path,
          q.layer,
          q.field,
          q.where,
          q.bbox,
          r.count + " 条",
          r.consistent ? "已通过本轮校验" : "不一致",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    const select = node("button", base === r ? "当前基准" : "设为基准"),
      compare = node("button", "对比");
    select.disabled = !r.consistent;
    select.onclick = () => {
      base = r;
      el("compare").textContent = "已选择基准 " + r.time;
      historyList();
    };
    compare.disabled = !base || base === r;
    compare.onclick = () => {
      el("compare").textContent =
        !r.consistent || signature(base) !== signature(r) || !base.fast.median || !r.resultKey
          ? "查询、环境或结果不可比"
          : "相对基准 fast-gdb " +
            base.sdk +
            " → " +
            r.sdk +
            "，中位耗时变化 " +
            ((r.fast.median / base.fast.median - 1) * 100).toFixed(2) +
            "%";
    };
    item.append(select, compare, saveButton(r));
    el("reports").append(item);
  }
}
el("importBtn").onclick = () => el("import").click();
el("import").onchange = () =>
  work("导入报告…", async () => {
    const input = el("import"),
      files = Array.from(input.files);
    input.value = "";
    const loaded = [];
    for (const file of files) {
      if (file.size > 1048576) throw new Error("报告超过 1 MiB");
      const r = JSON.parse(await file.text());
      if (
        r?.format !== 1 ||
        r.request?.action !== "benchmark" ||
        !Number.isFinite(r.fast?.median) ||
        r.fast.median < 0 ||
        typeof r.consistent !== "boolean" ||
        !r.environment?.platform ||
        typeof r.request.layer !== "string" ||
        typeof r.request.path !== "string" ||
        !Number.isInteger(r.count)
      )
        throw new Error("报告格式无效");
      loaded.push(r);
    }
    reports.unshift(...loaded);
    historyList();
  });

async function start() {
  renderRecent();
  if (!window.explorerEnvironment) {
    el("intro").textContent = "请在桌面应用中打开数据库。";
    return;
  }
  const info = await window.explorerEnvironment();
  el("env").textContent = JSON.stringify(info, null, 2);
  if (!info.fastGdb || !window.chooseGdb) {
    el("intro").textContent = "此构建未包含 SDK，请使用一键启动脚本或完整便携包。";
    return;
  }
  const state = await window.workspaceState();
  if (state.error) warn(new Error(state.error));
  document.body.classList.add("connected");
  if (typeof state.dark === "boolean") theme(state.dark);
  recent = Array.isArray(state.recent) ? state.recent : [];
  renderRecent();
  for (const path of state.open || []) {
    try {
      await openDb(path);
    } catch (e) {
      warn(e);
    }
  }
  for (const [path, key] of state.pinned || []) {
    const db = databases.get(path),
      layer = db?.layers.find((l) => l.path === key);
    if (layer)
      try {
        await openLayer(db, layer, true);
      } catch (e) {
        warn(e);
      }
  }
  restoring = false;
  el("open").disabled = el("choose").disabled = false;
  log("已连接桌面程序 · " + info.platform + " " + info.arch);
}
work("恢复工作区…", start);
