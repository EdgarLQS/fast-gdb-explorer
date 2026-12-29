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
check();
