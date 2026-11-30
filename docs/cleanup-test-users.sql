-- 遮词 · 清理测试账号
--
-- 用途：删掉联调期间建的测试用户，连同它们的词库快照和 Storage 上传文件。
-- 保留 cizhe.live.test2@gmail.com（带 7 个词，可作为演示账号）。
--
-- 在 Supabase 控制台的 SQL Editor 里整段执行一次即可。
-- 注意 storage.objects 没有指向 auth.users 的外键，不会跟着级联，所以要先删。

-- 1) 先清该用户目录下的存储对象（路径首段就是 user id）
delete from storage.objects
where bucket_id = 'cizhe'
  and (storage.foldername(name))[1] in (
    select id::text from auth.users
    where email in (
      'cizhe.check.2026@gmail.com',
      'cizhe.probe4@gmail.com',
      'cizhe.live.test1@gmail.com',
      'cizhe.page.test5@gmail.com'
    )
  );

-- 2) 再删用户。cizhe_snapshots / cizhe_reader_docs / cizhe_reader_records
--    都带 on delete cascade，会一起清掉。
delete from auth.users
where email in (
  'cizhe.check.2026@gmail.com',
  'cizhe.probe4@gmail.com',
  'cizhe.live.test1@gmail.com',
  'cizhe.page.test5@gmail.com'
);

-- 3) 核对：应该只剩 test2 和真正的使用者
select email, created_at from auth.users order by created_at;
