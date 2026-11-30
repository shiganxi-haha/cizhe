/**
 * 遮词 · 云同步适配层（Supabase 版）
 *
 * 把 Supabase 的 JS 客户端包装成站点在用的那套接口，业务代码（app.js /
 * reader/sync.js）不需要知道底层是哪家后端。换后端时只替换本文件。
 *
 * 依赖：
 *   vendor/supabase.js  —— Supabase 官方 UMD 包，暴露 window.supabase
 *   cloud.config.js     —— 项目 URL 与 anon key（可公开的前端凭据）
 */
(function () {
  "use strict";

  const DEFAULT_BUCKET = "cizhe";
  const PHONE_PREFIX = "+86";

  function normalizeError(error) {
    if (!error) return { message: "云服务返回了未知错误" };
    if (typeof error === "string") return { message: error };
    return {
      message: error.message || error.error_description || error.error || "",
      code: error.code || error.status || "",
      status: error.status || 0,
      details: error.details || error.hint || ""
    };
  }

  // 统一成 { data, error }，并把网络异常也收成 error 对象，避免上层漏掉。
  function wrap(promise) {
    return Promise.resolve(promise).then(
      (result) => result || { data: null, error: null },
      (error) => ({ data: null, error: normalizeError(error) })
    );
  }

  // Supabase 要求 E.164 格式（+8613800138000），站点内部用的是 11 位纯数字。
  function toE164(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("86") && digits.length === 13) return `+${digits}`;
    return `${PHONE_PREFIX}${digits}`;
  }

  // 登录标识统一走邮箱；phone 分支保留给未来接入短信通道时用。
  function credentials({ email, phone, password }) {
    const payload = { password };
    const mail = String(email || "").trim().toLowerCase();
    if (mail) {
      payload.email = mail;
    } else if (phone) {
      payload.phone = toE164(phone);
    }
    return payload;
  }

  function createAuth(client) {
    return {
      async signUp(params) {
        return wrap(client.auth.signUp(credentials(params)));
      },

      async signInWithPassword(params) {
        return wrap(client.auth.signInWithPassword(credentials(params)));
      },

      // 发一封重置邮件。redirectTo 必须落在 Supabase 后台的 Redirect URLs 白名单里，
      // 否则链接会被改写到 Site URL（默认是 localhost:3000）。
      async resetPasswordForEmail(email, redirectTo) {
        const mail = String(email || "").trim().toLowerCase();
        return wrap(client.auth.resetPasswordForEmail(mail, redirectTo ? { redirectTo } : undefined));
      },

      // 从重置链接的 hash 里取回会话。Supabase 的 recovery 链接形如
      // #access_token=…&refresh_token=…&type=recovery，需要手动换 session
      // （createClient 里刻意关掉了 detectSessionInUrl）。
      async adoptRecovery(hash) {
        const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
        const accessToken = params.get("access_token");
        const refreshToken = params.get("refresh_token");
        if (!accessToken || !refreshToken) {
          return { data: null, error: { message: "重置链接不完整，请重新申请一封" } };
        }
        return wrap(client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }));
      },

      // 改密码。调用前必须已经处于登录态（recovery 会话或用旧密码登录）。
      async updatePassword(password) {
        return wrap(client.auth.updateUser({ password }));
      },

      // 站点期望 data 直接是 session 对象（带 user），这里把 Supabase 的
      // { data: { session } } 拍平。
      async getSession() {
        const { data, error } = await client.auth.getSession();
        if (error) return { data: null, error: normalizeError(error) };
        return { data: (data && data.session) || null, error: null };
      },

      async signOut() {
        return wrap(client.auth.signOut());
      }
    };
  }

  function createDatabase(client) {
    // Supabase 的查询构造器本身就是 PostgREST 风格（select / insert / upsert /
    // update / eq / gt / order / range / maybeSingle），与站点现有写法一致。
    return {
      from(table) {
        return client.from(table);
      }
    };
  }

  function createStorage(client, bucket) {
    return {
      userPath(userId, path) {
        return [userId, path].filter(Boolean).join("/");
      },

      async upload(path, body, options = {}) {
        return wrap(client.storage.from(bucket).upload(path, body, {
          contentType: options.contentType || "application/octet-stream",
          upsert: options.upsert !== false,
          cacheControl: "3600"
        }));
      },

      async download(path) {
        return wrap(client.storage.from(bucket).download(path));
      },

      async remove(paths) {
        const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
        if (!list.length) return { data: [], error: null };
        return wrap(client.storage.from(bucket).remove(list));
      }
    };
  }

  function createCloud(options = {}) {
    const config = window.CIZHE_CLOUD_CONFIG || {};
    // 容错：接受带 /rest/v1/ 后缀或结尾斜杠的写法，统一成站点根地址。
    const url = String(options.url || config.url || "")
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/rest\/v1$/, "");
    const anonKey = String(options.anonKey || config.anonKey || "").trim();
    const bucket = options.bucket || config.bucket || DEFAULT_BUCKET;

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      throw new Error("Supabase 客户端没有加载成功");
    }
    if (!/^https:\/\/.+\.supabase\.co$/.test(url) || !anonKey || /^YOUR-/.test(anonKey)) {
      throw new Error("后端还没配置好：请在 cloud.config.js 里填 Supabase 项目地址和 anon key");
    }

    const client = window.supabase.createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });

    return {
      endpoint: url,
      auth: createAuth(client),
      database: createDatabase(client),
      storage: createStorage(client, bucket),
      raw: client
    };
  }

  window.CizheCloud = { createCloud };
})();
