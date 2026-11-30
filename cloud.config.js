/**
 * 遮词 · 后端配置
 *
 * 这里只放可公开的前端凭据：Supabase 项目的 URL 和 publishable key（旧称 anon key）。
 * publishable key 是设计上公开的（真正的权限由数据库的行级策略控制），
 * 不要在这里放 service_role / secret key —— 它绕过所有行级策略。
 */
window.CIZHE_CLOUD_CONFIG = {
  url: "https://fgyjtqeaonkrdtopymem.supabase.co",
  anonKey: "sb_publishable_0zExllBjG7sea4KAMZmh7g_bcSyB9bb",
  bucket: "cizhe"
};
