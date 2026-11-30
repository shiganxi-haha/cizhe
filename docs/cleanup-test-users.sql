-- 遮词 · 清理测试账号（v4）
--
-- 用途：删掉联调期间建的测试用户，连同它们的词库快照和 Storage 上传文件。
-- 保留 cizhe.live.test2@gmail.com（带 7 个词，作演示账号）。
--
-- 用法：整段粘贴 → Ctrl+A 全选 → Run。
--   （SQL Editor 只执行被选中的部分；编辑器里如果只有几行，说明没粘全。）
--
-- 三处邮箱清单必须保持一致；不依赖临时表，任何一段单独执行也不会报错。

-- 1) 清这些账号在 Storage 里的文件（对象路径首段就是 user id）
--    先用 storage.allow_delete_query 放行 protect_delete 触发器；
--    若被拦，只输出 notice，不中断后面的删用户。
do $$
declare
  removed int := 0;
begin
  perform set_config('storage.allow_delete_query', 'true', true);

  delete from storage.objects
  where bucket_id = 'cizhe'
    and (storage.foldername(name))[1] = any (
      select id::text
      from auth.users
      where email = any (array[
        'cizhe.check.2026@gmail.com',
        'cizhe.probe3@gmail.com',
        'cizhe.probe4@gmail.com',
        'cizhe.live.test1@gmail.com',
        'cizhe.page.test5@gmail.com'
      ])
    );

  get diagnostics removed = row_count;
  raise notice 'Storage 已清理 % 个对象', removed;
exception when others then
  raise notice 'Storage 清理被跳过（%）。请按 user id 去 Storage → cizhe 手工删文件夹。', sqlerrm;
end $$;

-- 2) 删用户。cizhe_snapshots / cizhe_reader_docs / cizhe_reader_records
--    都带 on delete cascade，会一起清掉。
delete from auth.users
where email = any (array[
  'cizhe.check.2026@gmail.com',
  'cizhe.probe3@gmail.com',
  'cizhe.probe4@gmail.com',
  'cizhe.live.test1@gmail.com',
  'cizhe.page.test5@gmail.com'
]);

-- 3) 核对：应该只剩 test2 和真正的使用者
select email, created_at from auth.users order by created_at;
