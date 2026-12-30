# OWPick 匿名意见反馈（自建后端，尚未部署）

本分支默认不连接任何网络反馈服务。用户可以填写本机草稿并复制；没有配置 HTTPS 端点之前，匿名提交按钮始终关闭。

## 部署步骤（仅所有者，需单独决定是否部署）
1. 登录自己的 Cloudflare 账号，转到本目录。安装/使用 Wrangler 4.36.0+。
2. 复制 `wrangler.toml.example` 为本地 `wrangler.toml`（不要提交个人配置或凭证）。
3. `npx wrangler d1 create owpick-feedback`。将返回的 database_id 填入配置，确认 rate limit namespace_id 在账号内独立。
4. `npx wrangler d1 migrations apply owpick-feedback --remote`。
5. `npx wrangler deploy`，记录实际 HTTPS 地址。
6. 将 `ui/feedback-config.js` 中空地址改为自己的 `https://实际服务地址/feedback`，先分别在真实 Web 和 Electron 中验证 CORS、同意和提交，再考虑发布。正式 Web origin 为 https://miraiqwq.github.io，桌面 owpick://app。不要开启通配 origin；本地测试需要明确添加自己的测试 origin。Electron 若发送不同 origin，应先验证实际值再调整，并不建议允许 null。
7. 登录 Cloudflare 管理后台的 D1 数据库 Console（仅拥有账号数据库权限的管理员）查看 `SELECT id,received_at,category,version,message,context_json FROM feedback ORDER BY received_at DESC LIMIT 100;`。不要向公众暴露任何 GET 或查询接口。禁用公开预览/共享权限，读取反馈所用账号开启 MFA。勿直接执行反馈里的任何内容或链接。

## 隐私与风控
- 公开接口仅允许 POST /feedback 与必要的 CORS OPTIONS；只接受白名单字段、最大 16KB JSON、2000 字正文；不接收截图附件、账号、设备 ID、用户名、文件路径、原始对局记录。用户自愿填写的正文无法保证不含其主动写入的私人信息，提交前已提示检查。
- 默认不附上下文；用户主动开启后，仅有英雄 ID、地图 ID、段位区间和模式，预览确认后才发送。
- D1 仅保存随机回执 ID、接收日期、反馈类型、版本、正文、可选 context。限流仅使用 Cloudflare 短期边缘计数，IP 不写入 D1；平台基础设施仍可能处理连接信息。建议禁用请求日志及不必要的观测功能。匿名限流不是绝对全局限制，同一网络共享 IP 的用户可能受共同限额影响；观察滥用时可增加 Cloudflare WAF/额外全局请求限额。
- 建议保留 90 天后由管理员执行 `DELETE FROM feedback WHERE received_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days');`；此版本不自动定时清理。D1 备份保留另视 Cloudflare 配置。
- 前端没有密钥或 Cloudflare 管理凭证；提交不携带 Cookie，失败保留草稿，不显示虚假成功。用户不需要 GitHub 或 Cloudflare 账号。
- 任何公开网站都可伪造 Origin 发请求，所以 CORS 不是身份认证。此服务本身就是匿名写入端，防刷依赖限流与运营侧防护。管理后台并不通过该 Worker 暴露。

参考：[Cloudflare Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)。

## 测试
Node.js 22: 在仓库根目录运行 `node --test tests/feedback.test.js tests/profile-ui.test.js`。单元测试使用假 D1、假限流器，不部署服务，也不提交真实数据。
