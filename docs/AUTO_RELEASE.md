# OWPick 自动发布流程

此流程只在明确请求发布时正式发布，不会因为日常数据更新或普通代码提交自动发布。

1. 完成代码修改、测试，按原有规则更新 desktop/package.json、desktop/package-lock.json 和界面版本。
2. 用户明确要求发布新版时，在 main 的同一次提交里更新 `release-request.json`（例如 `{"version":"2.0.4"}`）和 `release-notes.md`（“这次改了什么 / 从旧版升级 / 下载”）。必须使用比最新正式版更高的版本号。
3. GitHub Actions 的“OWPick 自动打包与发布”将运行 Python、JS 测试、打包 Windows 安装器并验证 watcher、版本、SHA512、大小与 blockmap。只有 main 中明确变化的发布请求才触发正式发布。
4. Actions 首先创建草稿 Release，上传三个文件，重新下载逐字节比较，再正式发布为 latest。不会覆盖已有标签或 Release；main 在构建期间发生变化则中止而不是发布不明快照。
5. 在 Actions 和 Releases 确认成功，并下载公开的 latest.yml 核对版本后再向用户报告。流程使用 GitHub Actions 当次运行自动生成的仓库权限，不需要个人 Token。

测试分支 `ci/automated-release` 只运行打包校验，不发布版本。若测试或发布失败，检查该次日志并解决原因；若已有草稿，不自动覆盖或删除，不重传现有正式版。真实新版本发布成功前，不把构建成功称为正式发布成功。
