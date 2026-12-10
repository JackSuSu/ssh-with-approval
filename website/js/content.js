/*
 * SSH with Approval 官网文案字典（中英双语）
 * ------------------------------------------------------------------
 * 来源：WenAn《官网文案-双语.md》（2026-12-10）。
 * 规则：
 *   - 标有「文案」的条目 = 文案原文，请勿改写。
 *   - 标有「补充」的条目 = 文案里没有、页面结构需要的文字（图示标签、按钮、无障碍文本等），
 *     由 GuanWang 按同样风格补上，可交给 WenAn 复核或替换。
 * 值中可以包含少量 HTML（<code>、<br>、<span>），会以 innerHTML 写入。
 * 修改文案只需改这个文件，页面结构不用动。
 */
window.SWA_CONTENT = {
  zh: {
    /* ===== 页面元信息 ===== */
    'meta.title': 'SSH with Approval — Approve before it runs', // 品牌
    'meta.description': 'SSH with Approval 是一个装在你电脑上的本地 MCP 服务。你在常用的 AI 客户端里说出想做什么，它把需求变成 Linux 命令，通过 SSH 在服务器上执行，再用大白话告诉你结果。', // 文案（首屏副标题前半）

    /* ===== 通用 / 无障碍（补充） ===== */
    'a11y.skip': '跳到正文',
    'a11y.home': 'SSH with Approval 首页',
    'a11y.nav': '主导航',
    'a11y.menuOpen': '打开菜单',
    'a11y.menuClose': '关闭菜单',
    'a11y.lang': '语言',
    'a11y.footerNav': '页脚导航',

    /* ===== 1. 导航栏（文案） ===== */
    'nav.what': '它是什么',
    'nav.how': '工作原理',
    'nav.safety': '安全审批',
    'nav.clients': '支持的客户端',
    'nav.install': '安装',
    'nav.faq': '常见问题',
    'nav.github': 'GitHub',
    'nav.download': '下载',

    /* ===== 标注（文案） ===== */
    'label.githubPrivate': '私有仓库，外部暂时无法打开',
    'label.downloadTbd': '待定 · npm 包尚未发布',

    /* ===== 2. 首屏（文案） ===== */
    'hero.headline': '用平常的话管理服务器，<br>运行之前，先经你批准。',
    'hero.sub': 'SSH with Approval 是一个装在你电脑上的本地 MCP 服务。你在常用的 AI 客户端里说出想做什么，它把需求变成 Linux 命令，通过 SSH 在服务器上执行，再用大白话告诉你结果。会修改或删除东西的命令，要你点头之后才会运行。',
    'hero.btnPrimary': '了解工作原理',
    'hero.btnSecondary': '查看支持的客户端',
    'hero.visualAlt': '官方封面中的审批卡片：终端窗口显示 systemctl restart nginx，下方提示 Approval required（This command will modify system state.），并有一个 Approve 按钮。', // 补充（图片替代文本）

    /* ===== 3. 它是什么（文案） ===== */
    'what.title': '说人话，拿结果',
    'what.body': '你不需要记住命令，也不用盯着一屏输出。像和同事聊天一样说出需求，AI 负责把它变成命令、执行，再把结果整理成你看得懂的话。它没有固定场景，你想让服务器做什么，都可以直接说。',
    'what.exampleTitle': '对话示例', // 补充（取自文案小标题「对话示例 / Example」）
    'what.userRole': '用户',
    'what.userMsg': '帮我看看服务器配置',
    'what.replyRole': '回复',
    'what.replyMsg': '4 核、16GB 内存、128GB 硬盘',
    'what.note': '它不是终端图形界面，也不是云端中转服务。SSH 会话一直留在你自己电脑上的这个进程里。',

    /* ===== 4. 工作原理（文案） ===== */
    'how.title': '全程在你的电脑上完成',
    'how.s1Title': '你在 AI 客户端里提需求',
    'how.s1Body': '在 Grok Build、Claude Desktop、Codex 等你常用的客户端里，用平常的话说明想做什么。',
    'how.s2Title': 'AI 把需求变成命令',
    'how.s2Body': 'AI 理解你的意思，写出对应的 Linux 命令。',
    'how.s3Title': '本机的 Node MCP 服务执行',
    'how.s3Body': '客户端在你电脑上启动这个 Node 服务，由它通过 SSH 连接你的服务器。会改动东西的命令，会先停下来等你批准。',
    'how.s4Title': '用大白话回复你',
    'how.s4Body': '执行结果整理成简短清楚的回答，而不是一堆原始输出。',
    'how.callout': '不经过任何云端中转。命令和 SSH 会话都从你自己的电脑发出。',
    /* 架构图标签（补充） */
    'arch.aria': '架构示意：在你的电脑上，AI 客户端通过 stdio 连接本机的 Node MCP 服务 SSH with Approval；该服务通过 SSH 连接你的服务器。',
    'arch.local': '你的电脑',
    'arch.client': 'AI 客户端',
    'arch.clientSub': '你常用的对话',
    'arch.node': 'Node MCP 服务',
    'arch.remote': '远程',
    'arch.server': '你的服务器',

    /* ===== 5. 安全审批（文案） ===== */
    'safety.title': '只读的直接做，会改动的先问你',
    'safety.thRisk': '风险等级',
    'safety.thExamples': '例子',
    'safety.thAction': '服务怎么处理',
    'safety.read': '只读',
    'safety.readAction': '直接执行，并记录审计',
    'safety.mutate': '修改',
    'safety.mutateExample3': '用 <span class="op">&gt;</span> 写文件',
    'safety.mutateAction': '不执行，先请你批准',
    'safety.destroy': '破坏性',
    'safety.destroyAction': '同样先请你批准，审计里记为更高风险',
    'safety.moreTitle': '其他安全设计', // 文案小标题
    'safety.f1': '不在只读名单里的命令都要批准。判断不了的命令，一律按需要批准处理。',
    'safety.f2': '批准针对的是那一条具体命令，批准时不能改动命令。批准只能由你来点，AI 不能替你点。',
    'safety.f3': '主机指纹会对照 OpenSSH 的 <code>known_hosts</code> 检查，没有关闭这个检查的选项。指纹缺失或不一致时，拒绝连接。',
    'safety.f4': '登录密码只保存在内存里，不会写进审计日志、返回结果或磁盘。',
    'safety.f5': '命令里夹带密码、令牌或私钥的，会被拒绝，也不会被保存。',
    'safety.f6': '<code>vim</code>、不带 <code>-b</code> 的 <code>top</code> 这类交互式程序不会执行。',

    /* ===== 6. 审批流程（文案） ===== */
    'flow.kicker': '审批流程',
    'flow.title': '每一处改动，都由你决定',
    'flow.singleTitle': '单条命令',
    'flow.singleBody': 'AI 提出一条会改动东西的命令，服务先停下来。支持审批卡片的客户端会直接弹出卡片；其他客户端会返回一个待批准的请求。你选择批准，命令只执行一次；你选择拒绝，命令不会执行。',
    'flow.planTitle': '计划审批',
    'flow.planBody': '要在一台或多台主机上执行一串命令时，可以先存成一个“计划”。计划里的主机和命令是固定的。你批准后，只执行存好的这个计划，而且只执行一次；换成别的命令或别的主机，都不会执行。',
    'flow.deniedTitle': '拒绝或超时',
    'flow.deniedBody': '被拒绝或超时的请求不会执行。',

    /* ===== 7. 审计日志（文案） ===== */
    'audit.kicker': '审计日志',
    'audit.title': '做过什么，都有记录',
    'audit.body': '每次执行都会记一条审计，包括时间、主机、用户、命令、风险等级、批准结果和简短结果。日志保存在你电脑上的本地文件里（默认 <code>~/.local/<wbr>state/<wbr><span class="nw">ssh-with-approval/</span><wbr>audit.jsonl</code>，只有你本人能读写）。账号密码会被去掉，输出里常见的其他敏感信息也会先遮盖，再写入日志。',
    /* 审计示意图（补充） */
    'audit.aTime': '时间',
    'audit.aHost': '主机',
    'audit.aUser': '用户',
    'audit.aCommand': '命令',
    'audit.aRisk': '风险等级',
    'audit.aApproval': '批准结果',
    'audit.aResult': '简短结果',
    'audit.pathLabel': '默认路径',
    'audit.caption': '每条审计记录包含的内容（示意，非真实日志）',
    'audit.listAria': '审计日志记录的内容',

    /* ===== 8. MCP 工具一览（文案） ===== */
    'tools.title': 'MCP 工具一览',
    'tools.connect': '用服务器 IP、用户名和密码登录，建立会话',
    'tools.exec': '执行命令；如果需要批准，就先停下来',
    'tools.approve': '批准或拒绝一条待处理的命令，只能用一次',
    'tools.plan': '提交一个计划：主机、具体命令和说明，不会执行',
    'tools.apply': '批准或拒绝已存的计划，只执行这个计划一次',
    'tools.disconnect': '关闭会话，并清掉它的待批准请求',
    'tools.sessions': '查看当前会话',
    'tools.audit': '查看最近的审计记录',

    /* ===== 9. 支持的客户端（文案） ===== */
    'clients.title': '在你常用的 AI 客户端里就能用',
    'clients.lead': '以下是 2026 年 12 月 10 日对照各客户端官方文档核对的结果。它们都能在你的电脑上启动这个本地 Node 服务。',
    'clients.supported': '确认支持',
    'clients.conditional': '有条件支持',
    'clients.codexIde': 'Codex IDE 扩展',
    'clients.doubao': '豆包工作',
    'clients.qwen': '千问办公桌面端',
    'clients.kimi': 'Kimi Code 桌面端',
    'clients.minimax': 'MiniMax Code 桌面端',
    'clients.antigravity': '谷歌 Antigravity',
    'clients.antigravityNote': '桌面 App、IDE、命令行',
    'clients.traeNote': '运行环境选 Local',
    'clients.workbuddy': 'WorkBuddy 桌面端',
    'clients.chatgpt': 'ChatGPT 桌面端',
    'clients.chatgptBody': '官方文档写了支持 STDIO，但有社区反馈说普通 Chat 会话用不了本地 MCP 工具。',

    /* ===== 10. 安装与接入（文案） ===== */
    'install.kicker': '安装与接入',
    'install.title': '三步接入你的 AI 客户端',
    'install.s1': '第 1 步：准备',
    'install.s1Body': '安装 Node.js 20 或更新版本，并确认你的电脑上有这台服务器的 <code>known_hosts</code> 记录。',
    'install.s2': '第 2 步：本地构建',
    'install.s3': '第 3 步：在客户端里配置',
    'install.s3Body': '在客户端的 MCP 配置里，把启动命令设为 <code>node</code>，参数设为 <code>dist/index.js</code> 的绝对路径。例如 Grok Build 使用 <code>~/.cursor/mcp.json</code>：',
    'install.note1': '其他客户端的配置方法见项目文档。请保持 <code>ssh_approve</code> 和 <code>ssh_apply</code> 的审批提示开启，不要让它自动运行。',
    'install.note2': '登录时使用服务器 IP、用户名和密码。不要把密码写进配置文件或聊天里。',
    /* 代码窗口标签、复制按钮（补充） */
    'install.terminal': '终端',
    'copy': '复制',
    'copied': '已复制',

    /* ===== 11. 常见问题（文案） ===== */
    'faq.title': '常见问题',
    'faq.q1': '它会把我的服务器交给云端吗？',
    'faq.a1': '不会。服务在你自己的电脑上运行，SSH 会话也从这台电脑发出，不经过云端中转。',
    'faq.q2': 'AI 会不会自己执行危险命令？',
    'faq.a2': '会修改或删除东西的命令，必须你批准之后才会执行。批准只能由你来点。',
    'faq.q3': '我的密码安全吗？',
    'faq.a3': '密码只保存在内存里，不会写进审计日志、返回结果或磁盘。',
    'faq.q4': '我需要会用 Linux 命令吗？',
    'faq.a4': '不需要。你用平常的话说明需求，AI 负责写命令，结果也会用大白话告诉你。不过批准之前，建议看一眼它准备执行的命令。',
    'faq.q5': '怎么登录服务器？',
    'faq.a5': '用服务器 IP、账号用户名和密码。私钥或 ssh-agent 也可以作为补充方式。',
    'faq.q6': '支持哪些 AI 客户端？',
    'faq.a6': '见上方“支持的客户端”。',
    'faq.q7': '现在能下载吗？',
    'faq.a7': 'npm 包尚未发布，下载入口待定。',

    /* ===== 12. 页脚（文案） ===== */
    'footer.copyright': '© 2026 SSH with Approval'
  },

  en: {
    'meta.title': 'SSH with Approval — Approve before it runs',
    'meta.description': 'SSH with Approval is a local MCP server that runs on your own computer. Tell the AI client you already use what you want, and it turns your request into Linux commands, runs them on your server over SSH, and replies in plain language.',

    'a11y.skip': 'Skip to content',
    'a11y.home': 'SSH with Approval home',
    'a11y.nav': 'Main navigation',
    'a11y.menuOpen': 'Open menu',
    'a11y.menuClose': 'Close menu',
    'a11y.lang': 'Language',
    'a11y.footerNav': 'Footer navigation',

    'nav.what': 'What it is',
    'nav.how': 'How it works',
    'nav.safety': 'Safe approvals',
    'nav.clients': 'Supported clients',
    'nav.install': 'Install',
    'nav.faq': 'FAQ',
    'nav.github': 'GitHub',
    'nav.download': 'Download',

    'label.githubPrivate': 'Private repository, not accessible to the public yet',
    'label.downloadTbd': 'To be announced · npm package not published yet',

    'hero.headline': 'Manage your servers in plain language.<br>Approve before it runs.',
    'hero.sub': 'SSH with Approval is a local MCP server that runs on your own computer. Tell the AI client you already use what you want, and it turns your request into Linux commands, runs them on your server over SSH, and replies in plain language. Anything that changes or deletes something waits for your yes.',
    'hero.btnPrimary': 'See how it works',
    'hero.btnSecondary': 'See supported clients',
    'hero.visualAlt': 'Approval card from the official cover: a terminal window shows systemctl restart nginx, with an “Approval required” notice (This command will modify system state.) and an Approve button below.',

    'what.title': 'Ask in plain words, get a plain answer',
    'what.body': 'You don\'t need to remember commands or read through a screen of output. Say what you need the way you\'d ask a colleague. The AI turns it into commands, runs them, and sums up the result in words you understand. There is no fixed set of scenarios. Whatever you want from your server, just ask.',
    'what.exampleTitle': 'Example conversation',
    'what.userRole': 'You',
    'what.userMsg': 'Help me check the server specs',
    'what.replyRole': 'Reply',
    'what.replyMsg': '4 cores, 16GB memory, 128GB disk',
    'what.note': 'It is not a terminal GUI and not a cloud relay. The SSH session stays in this process on your own computer.',

    'how.title': 'Everything happens on your computer',
    'how.s1Title': 'You ask in your AI client',
    'how.s1Body': 'In the client you already use, such as Grok Build, Claude Desktop or Codex, say what you want in plain language.',
    'how.s2Title': 'The AI turns it into commands',
    'how.s2Body': 'The AI understands your request and writes the matching Linux commands.',
    'how.s3Title': 'The local Node MCP server runs them',
    'how.s3Body': 'The client starts this Node server on your computer, and it connects to your server over SSH. Commands that change something stop and wait for your approval.',
    'how.s4Title': 'You get a plain-language answer',
    'how.s4Body': 'The result comes back as a short, clear answer instead of raw output.',
    'how.callout': 'No cloud relay in between. Commands and the SSH session both start from your own computer.',
    'arch.aria': 'Architecture: on your computer, your AI client talks over stdio to the local Node MCP server, SSH with Approval, which connects to your server over SSH.',
    'arch.local': 'Your computer',
    'arch.client': 'AI client',
    'arch.clientSub': 'The chat you already use',
    'arch.node': 'Node MCP server',
    'arch.remote': 'Remote',
    'arch.server': 'Your server',

    'safety.title': 'Read-only runs right away. Changes ask you first.',
    'safety.thRisk': 'Risk level',
    'safety.thExamples': 'Examples',
    'safety.thAction': 'What the server does',
    'safety.read': 'Read-only',
    'safety.readAction': 'Runs it and records it in the audit log',
    'safety.mutate': 'Mutating',
    'safety.mutateExample3': 'writing a file with <span class="op">&gt;</span>',
    'safety.mutateAction': 'Does not run it; asks for your approval first',
    'safety.destroy': 'Destructive',
    'safety.destroyAction': 'Also asks first; logged at a higher risk level',
    'safety.moreTitle': 'More safeguards',
    'safety.f1': 'Any command not on the read-only list needs approval. If a command can\'t be classified with confidence, it is treated as needing approval.',
    'safety.f2': 'Approval applies to that exact command, and the command can\'t be edited at approval time. Only you can approve; the AI can\'t approve for you.',
    'safety.f3': 'Host keys are checked against your OpenSSH <code>known_hosts</code>. There is no way to turn this check off. A missing or mismatched key refuses the connection.',
    'safety.f4': 'Your login password is kept in memory only. It is never written to the audit log, to results, or to disk.',
    'safety.f5': 'Commands that contain a password, token, or private key are refused and not stored.',
    'safety.f6': 'Interactive programs such as <code>vim</code>, or <code>top</code> without <code>-b</code>, are refused.',

    'flow.kicker': 'Approval flow',
    'flow.title': 'Every change is your call',
    'flow.singleTitle': 'A single command',
    'flow.singleBody': 'When the AI proposes a command that changes something, the server stops. Clients that support approval cards show one right there; other clients return a pending request. If you approve, the command runs once. If you deny, it doesn\'t run.',
    'flow.planTitle': 'Plan approval',
    'flow.planBody': 'For a sequence of commands across one or more hosts, the commands can be saved as a plan. The hosts and commands in a plan are fixed. When you approve, only that saved plan runs, and only once. A different command list or host list does not run.',
    'flow.deniedTitle': 'Denied or expired',
    'flow.deniedBody': 'A denied or expired request does not run.',

    'audit.kicker': 'Audit log',
    'audit.title': 'A record of everything that ran',
    'audit.body': 'Every run adds an audit entry with the time, host, user, command, risk level, approval decision, and a short result. The log is a local file on your computer (by default <code>~/.local/<wbr>state/<wbr><span class="nw">ssh-with-approval/</span><wbr>audit.jsonl</code>, readable only by you). The account password is removed, and other common secrets in output are masked before anything is written.',
    'audit.aTime': 'Time',
    'audit.aHost': 'Host',
    'audit.aUser': 'User',
    'audit.aCommand': 'Command',
    'audit.aRisk': 'Risk level',
    'audit.aApproval': 'Approval decision',
    'audit.aResult': 'Short result',
    'audit.pathLabel': 'Default path',
    'audit.caption': 'What each audit entry contains (illustration, not a real log)',
    'audit.listAria': 'What the audit log records',

    'tools.title': 'MCP tools',
    'tools.connect': 'Log in with the server IP, username, and password to open a session',
    'tools.exec': 'Run a command, or stop if it needs approval',
    'tools.approve': 'Approve or deny a pending command; single use',
    'tools.plan': 'Propose a plan of hosts and exact commands; does not run it',
    'tools.apply': 'Approve or deny a saved plan; runs only that plan, once',
    'tools.disconnect': 'Close the session and drop its pending approvals',
    'tools.sessions': 'List current sessions',
    'tools.audit': 'Read recent audit entries',

    'clients.title': 'Works in the AI clients you already use',
    'clients.lead': 'Checked against each client\'s official documentation on December 10, 2026. Each of these can start this local Node server on your computer.',
    'clients.supported': 'Supported',
    'clients.conditional': 'Conditional',
    'clients.codexIde': 'Codex IDE extension',
    'clients.doubao': 'Doubao Work',
    'clients.qwen': 'QwenWork desktop',
    'clients.kimi': 'Kimi Code desktop',
    'clients.minimax': 'MiniMax Code desktop',
    'clients.antigravity': 'Google Antigravity',
    'clients.antigravityNote': 'desktop app, IDE, CLI',
    'clients.traeNote': 'runtime set to Local',
    'clients.workbuddy': 'WorkBuddy desktop',
    'clients.chatgpt': 'ChatGPT desktop',
    'clients.chatgptBody': 'The official docs describe STDIO support, but community reports say ordinary Chat sessions can\'t use local MCP tools.',

    'install.kicker': 'Install and connect',
    'install.title': 'Connect your AI client in three steps',
    'install.s1': 'Step 1: Prepare',
    'install.s1Body': 'Install Node.js 20 or later, and make sure your computer has a <code>known_hosts</code> entry for the server.',
    'install.s2': 'Step 2: Build locally',
    'install.s3': 'Step 3: Configure your client',
    'install.s3Body': 'In your client\'s MCP settings, set the command to <code>node</code> and the argument to the absolute path of <code>dist/index.js</code>. For example, Grok Build uses <code>~/.cursor/mcp.json</code>:',
    'install.note1': 'See the project docs for other clients. Keep the approval prompt on for <code>ssh_approve</code> and <code>ssh_apply</code>; don\'t let them run automatically.',
    'install.note2': 'Log in with the server IP, username, and password. Don\'t put the password in a config file or in the chat.',
    'install.terminal': 'Terminal',
    'copy': 'Copy',
    'copied': 'Copied',

    'faq.title': 'FAQ',
    'faq.q1': 'Does it send my server access to the cloud?',
    'faq.a1': 'No. The server runs on your own computer, and the SSH session starts from it. Nothing goes through a cloud relay.',
    'faq.q2': 'Can the AI run a dangerous command on its own?',
    'faq.a2': 'Commands that change or delete something run only after you approve them, and only you can approve.',
    'faq.q3': 'Is my password safe?',
    'faq.a3': 'The password is kept in memory only. It is never written to the audit log, results, or disk.',
    'faq.q4': 'Do I need to know Linux commands?',
    'faq.a4': 'No. Describe what you need in plain language; the AI writes the commands and explains the result in plain words. Still, it\'s worth glancing at the command before you approve it.',
    'faq.q5': 'How do I log in to my server?',
    'faq.a5': 'With the server IP, account username, and password. A private key or ssh-agent can also be used.',
    'faq.q6': 'Which AI clients are supported?',
    'faq.a6': 'See "Supported clients" above.',
    'faq.q7': 'Can I download it now?',
    'faq.a7': 'The npm package hasn\'t been published yet. The download link is to be announced.',

    'footer.copyright': '© 2026 SSH with Approval'
  }
};
