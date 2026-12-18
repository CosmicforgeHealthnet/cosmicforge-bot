// Run against fixture-server.py with dedicated local WebDriver sessions only.
import { readFileSync } from "node:fs";
const routes = readFileSync(
  new URL("./check-workspace.py", import.meta.url),
  "utf8",
)
  .split('routes = """')[1]
  .split('"""')[0]
  .trim()
  .split(/\s+/);
const base = "http://127.0.0.1:3001";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function firefox() {
  const ws = new WebSocket("ws://127.0.0.1:9228/session");
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });
  let id = 0;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      ws.onmessage = ({ data }) => {
        const r = JSON.parse(data);
        if (r.id === id) r.error ? reject(Error(r.message)) : resolve(r.result);
      };
      ws.send(JSON.stringify({ id: ++id, method, params }));
    });
  }
  await call("session.new", { capabilities: { alwaysMatch: {} } });
  const { context } = await call("browsingContext.create", { type: "tab" });
  return {
    navigate: (url) =>
      call("browsingContext.navigate", { url, context, wait: "complete" }),
    execute: async (expr) => {
      const r = await call("script.evaluate", {
        target: { context },
        expression: "JSON.stringify(" + expr + ")",
        awaitPromise: true,
      });
      if (!r.result) throw Error(r.exceptionDetails.text);
      return JSON.parse(r.result.value);
    },
    resize: (width) =>
      call("browsingContext.setViewport", {
        context,
        viewport: { width, height: 950 },
        devicePixelRatio: 1,
      }),
    close: async () => {
      await call("browsingContext.close", { context });
      await call("session.end");
      ws.close();
    },
  };
}
async function webkit() {
  const call = async (path, body) => {
    const r = await fetch("http://127.0.0.1:4464/session" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const { value } = await r.json();
    if (!r.ok) throw Error(value.message);
    return value;
  };
  const id = process.env.WEBKIT_SESSION_FILE
    ? JSON.parse(readFileSync(process.env.WEBKIT_SESSION_FILE)).value.sessionId
    : (await call("", { capabilities: { alwaysMatch: {} } })).sessionId;
  const post = (path, body) => call("/" + id + path, body);
  return {
    navigate: (url) => post("/url", { url }),
    resize: (width) => post("/window/rect", { width, height: 950 }),
    execute: (expr) =>
      post("/execute/sync", { script: "return " + expr, args: [] }),
    close: () =>
      fetch("http://127.0.0.1:4464/session/" + id, { method: "DELETE" }),
  };
}
const engine = process.argv[2];
const browser = await (engine === "firefox" ? firefox() : webkit());
try {
  await browser.navigate(base + "/");
  for (const width of [390, 1440]) {
    await browser.resize(width);
    for (const theme of ["light", "dark"]) {
      await browser.execute(
        `(localStorage.setItem("cf_session","1"),localStorage.setItem("cx-theme","${theme}"),true)`,
      );
      for (const path of routes) {
        await browser.navigate(base + path);
        const expected = path.startsWith("/dashboard/strategies")
          ? "/dashboard/auto-pilot"
          : path.split("?")[0];
        let result;
        for (let i = 0; i < 20; i++) {
          await delay(i === 0 ? 500 : 200);
          result = await browser.execute(
            `[location.pathname,innerWidth,document.documentElement.scrollWidth,document.documentElement.classList.contains('dark'),document.getElementById('root').innerText.trim().length, /something went wrong|unexpected application error/i.test(document.body.innerText)]`,
          );
          if (result[4] > 30 && result[0] === expected) break;
        }
        console.log(JSON.stringify([theme, width, path, ...result]));
        if (
          result[2] > result[1] + 1 ||
          result[3] !== (theme === "dark") ||
          result[4] < 12 ||
          result[5] ||
          result[0] !== expected
        )
          process.exitCode = 1;
      }
    }
  }
} finally {
  await browser.close();
}
