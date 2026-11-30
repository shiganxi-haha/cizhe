import fs from "node:fs";
import vm from "node:vm";

const calls = [];
const session = { user: { id: "u-1", phone: "+8618976797789" } };

const fakeClient = {
  auth: {
    async signUp(args) { calls.push(["signUp", args]); return { data: { user: { id: "u-1" }, session }, error: null }; },
    async signInWithPassword(args) { calls.push(["signIn", args]); return { data: { user: { id: "u-1" }, session }, error: null }; },
    async getSession() { return { data: { session }, error: null }; },
    async signOut() { calls.push(["signOut"]); return { error: null }; }
  },
  from(table) { calls.push(["from", table]); return { table }; },
  storage: {
    from(bucket) {
      calls.push(["bucket", bucket]);
      return {
        async upload(path, body, opts) { calls.push(["upload", path, opts]); return { data: { path }, error: null }; },
        async download(path) { calls.push(["download", path]); return { data: { text: async () => "{}" }, error: null }; },
        async remove(paths) { calls.push(["remove", paths]); return { data: paths, error: null }; }
      };
    }
  }
};

const context = {
  window: { CIZHE_CLOUD_CONFIG: { url: "https://demo.supabase.co", anonKey: "anon-key", bucket: "cizhe" } },
  console
};
context.window.supabase = { createClient: (url, key, opts) => { calls.push(["createClient", url, key, opts]); return fakeClient; } };
vm.createContext(context);
vm.runInContext(fs.readFileSync("vendor/cloud-adapter.js", "utf8"), context);

const cloud = context.window.CizheCloud.createCloud(context.window.CIZHE_CLOUD_CONFIG);

const checks = [];
const eq = (label, actual, expected) => checks.push([label, JSON.stringify(actual) === JSON.stringify(expected), actual, expected]);

const up = await cloud.auth.signUp({ phone: "18976797789", password: "123456" });
eq("signUp 返回 user", up.data.user.id, "u-1");
eq("signUp 手机号转 E.164", calls.find((c) => c[0] === "signUp")[1].phone, "+8618976797789");

await cloud.auth.signInWithPassword({ phone: "+8618976797789", password: "x" });
eq("已有 +86 前缀不重复加", calls.find((c) => c[0] === "signIn")[1].phone, "+8618976797789");

const got = await cloud.auth.getSession();
eq("getSession 拍平成 session", got.data && got.data.user.id, "u-1");

eq("userPath 拼 owner 前缀", cloud.storage.userPath("u-1", "cizhe-reader/docs/a.json"), "u-1/cizhe-reader/docs/a.json");

await cloud.storage.upload("u-1/a.json", "body", { contentType: "application/json", upsert: true });
const upCall = calls.filter((c) => c[0] === "upload").pop();
eq("upload 透传 contentType", upCall[2].contentType, "application/json");
eq("upload 默认 upsert", upCall[2].upsert, true);

await cloud.storage.remove(["a", "b"]);
eq("remove 去空后传数组", calls.filter((c) => c[0] === "remove").pop()[1], ["a", "b"]);

eq("database 直接转发表名", cloud.database.from("cizhe_snapshots").table, "cizhe_snapshots");

// 未配置时应抛错而不是静默失败
let threw = false;
try {
  context.window.CIZHE_CLOUD_CONFIG = { url: "https://YOUR-PROJECT.supabase.co", anonKey: "YOUR-ANON-KEY" };
  const cloud2 = context.window.CizheCloud.createCloud({});
  cloud2.auth.getSession();
} catch (error) {
  threw = /还没配置好/.test(error.message);
}
eq("占位配置直接报错", threw, true);

let failed = 0;
for (const [label, ok, actual, expected] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `  → got ${JSON.stringify(actual)} want ${JSON.stringify(expected)}`}`);
}
console.log(failed ? `\n${failed} 项失败` : "\n全部通过");
process.exit(failed ? 1 : 0);
