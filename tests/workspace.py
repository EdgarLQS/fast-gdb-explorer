from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess, os, json, shutil, tempfile

# Optional desktop UI smoke test using a real, headless SDK build.
folder = Path(os.environ.get("EXPLORER_BUILD", "build/sdk"))
sample = os.environ["SAMPLE"]
temp = tempfile.TemporaryDirectory()
second = str(Path(temp.name) / "同名 数据库.gdb")
shutil.copytree(sample, second)
calls = []
errors = []
state = {}


def run(req):
    calls.append((req["action"], req["path"]))
    return json.loads(
        subprocess.check_output(
            [folder / "explorer-runner"], input=json.dumps(req).encode()
        )
    )


def workspace(*args):
    if args:
        state.update(args[0])
    return state


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))

    def new():
        page = b.new_page(viewport={"width": 1160, "height": 760})
        page.set_default_timeout(3500)
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.expose_function(
            "explorerEnvironment",
            lambda: json.loads(subprocess.check_output([folder / "check-environment"])),
        )
        page.expose_function("chooseGdb", lambda: sample)
        page.expose_function("runExplorer", run)
        page.expose_function("workspaceState", workspace)
        page.expose_function("saveReport", lambda report: True)
        page.set_content((folder / "page.html").read_text())
        return page

    page = new()
    page.click("#open")
    page.wait_for_selector("#tree b")
    page.evaluate("p=>openDropped([p])", second)
    page.wait_for_function('document.querySelectorAll("#tree>details").length===2')
    page.fill("#filter", "roads")
    roads = page.locator('[title="/TransportFD/roads"]')
    roads.first.dblclick()
    page.wait_for_selector(".pane th")
    print("initial", calls)
    assert all(a in ["catalog", "schema"] for a, b in calls)
    page.click('.subnav button:has-text("属性数据")')
    page.wait_for_selector(".pane .tools input")
    page.fill(".pane .tools input", "Planned")
    assert page.locator(".pane:visible tbody tr").count() == 1
    roads.last.click()
    page.wait_for_function('document.querySelectorAll("#tabs div").length===2')
    assert calls[-1] == ("schema", second)
    page.click("#tabs div:first-child button")
    assert page.input_value(".pane .tools input:visible") == "Planned"
    page.click('.subnav button:has-text("索引")')
    page.wait_for_selector('td:has-text("idx_name")')
    page.click("#benchBtn")
    page.select_option("#field", "name")
    page.fill("#where", "status = 'OPEN'")
    page.click("#run")
    page.wait_for_selector("#result button")
    assert "结果一致" in page.inner_text("#result")
    page.click('#tree>details:last-child button[title="关闭此库"]')
    page.wait_for_function('document.querySelectorAll("#tree>details").length===1')
    page.wait_for_function('document.getElementById("count").textContent==="1"')
    assert state["open"] == [sample] and state["pinned"] == [
        [sample, "/TransportFD/roads"]
    ]
    calls.clear()
    page.close()
    page = new()
    page.wait_for_selector(".pane th")
    print("restored", calls)
    assert not any(a == "preview" for a, b in calls)
    page.set_viewport_size({"width": 780, "height": 540})
    print(page.evaluate("[document.body.scrollWidth, document.body.scrollHeight]"))
    assert not errors, errors
    b.close()
temp.cleanup()
