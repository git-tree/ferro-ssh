# Ferro SSH

Ferro SSH 是一个现代化的 SSH 工作台，使用 **Rust + Tauri 2 + React + xterm.js** 构建。它把连接管理、交互式终端、SFTP 文件面板、服务器状态和 **AI 加持的终端** 放在同一个窗口里，适合同时管理多台 Linux 服务器。

它强调四件事：**占用资源低**、**响应快**、**界面好看**，以及让 AI 先看懂当前终端。

当前版本 **0.9.23**。文件面板里的文件名和大小信息加大，方便看清。0.9.22：软件更新里的新版本时间改成本地日期时间，不再显示原始时区字符串。0.9.21：右侧预览改成接近 VS Code 的缩略图，可点击或拖动跳转；远程文本编辑不再限制 32 MB，大文件先读开头，往下滚动再继续读取。0.9.20：点击查找不再闪退，搜索可以正常高亮。0.9.19：远程编辑器可上下拖动调整高度，短行右侧不再出现黑块，并在右侧提供文件预览。SFTP 上传不再限制单文件大小，大文件按块发送。更换默认软件图标后，窗口、任务栏和快捷方式会一起换成选中的脸。双击远程文件会在 SSH 终端上方打开编辑器，支持查找、替换和语法高亮。大文件会分段读取。上传进度显示在文件面板顶部，上传过程中仍可刷新目录、切换路径和使用终端。上传不再限制单文件大小。上传文件前会先确认，确认后才开始上传。SSH 标签和子会话需要双击关闭按钮才会关闭。连接中心文件夹禁用右键菜单，SSH 可右键复制命令、主机地址、复制连接、编辑和删除。折叠和展开连接中心的按钮保持在同一位置。更换默认图标时任务栏图标一起更新。背景图片设置可恢复默认。浅色主题下全局背景重新可见。首次关闭 SSH 会确认，之后不再提示。SSH 列表改为双击连接，单击只选中；同步输入只作用于当前窗口。文件面板支持按住 Ctrl 多选、按住 Shift 连选，并可一起下载文件和文件夹。SSH 标签可以拖动调整顺序。备份恢复会还原文件夹位置，默认主题跟随系统。提供轻量安装包，以及可无网安装的全量安装包。服务器状态和快捷指令面板都可以拖动调宽。关闭软件时会弹出确认框。安装和升级会请求管理员权限，升级时会显示下载进度。

[![Release](https://img.shields.io/github/v/release/git-tree/ferro-ssh?label=release)](https://github.com/git-tree/ferro-ssh/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20x64-blue)](https://github.com/git-tree/ferro-ssh/releases/latest)

- 更新官网：<https://git-tree.github.io/ferro-ssh/>
- 轻量安装包：<https://github.com/git-tree/ferro-ssh/releases/latest/download/Ferro-SSH-Setup-x64.exe>
- 全量安装包：<https://github.com/git-tree/ferro-ssh/releases/latest/download/Ferro-SSH-Full-Setup-x64.exe>
- 发布页：<https://github.com/git-tree/ferro-ssh/releases/latest>
- 源码：<https://github.com/git-tree/ferro-ssh>

![浅色首页：连接工作台，打开即用](docs/screenshots/welcome-light.png)

| 浅色终端 | 国风 · 中国色 |
| --- | --- |
| ![浅色 UTF-8 终端与 256 色输出](docs/screenshots/terminal-light.png) | ![浅色界面里的国风配色选择器](docs/screenshots/theme-guofeng-picker-light.png) |

![浅色工作台搭配国风 · 藕荷终端配色](docs/screenshots/terminal-guofeng-light.png)

## 为什么选 Ferro SSH

- **AI 加持的终端**：打开右侧 AI 面板后，助手会读取当前终端最近输出，解释报错、判断卡在哪一步，并给出下一条可执行命令。命令需要确认后才会写回 SSH。
- **占用资源低**：安装后大约 **9 MB**。后端使用 Rust + Tauri，不捆绑整套 Chromium。轻量安装包约 **3.2 MB**；全量安装包内嵌离线 WebView2，约 **288 MB**。
- **响应快**：原生 SSH 引擎和本地 PTY，窗口打开后即可连接、输入和切换面板。
- **界面好看**：浅色 / 暗色主题，17 套终端配色里有 6 套国风中国色（藕荷、青黛、竹青、藤黄、檀色、朱砂），再加上输出高亮、TTY Faces 表情和全局背景图。

## 功能演示

[![Ferro SSH 功能演示](docs/ferro-ssh-demo-poster.png)](https://github.com/git-tree/ferro-ssh/blob/main/docs/ferro-ssh-demo.mp4)

短视频以浅色界面为主，依次展示 AI 加持的终端、轻量安装、快速进入工作台、好看的界面，以及连接管理、SFTP、目录跟随、多会话平铺、同步输入和输出高亮。点击封面即可播放。

## 下载与更新

Windows 10 / 11 x64 用户可从 [更新官网](https://git-tree.github.io/ferro-ssh/) 或 [GitHub Releases](https://github.com/git-tree/ferro-ssh/releases/latest) 下载安装包。日常安装用轻量包 `Ferro-SSH-Setup-x64.exe`；无网环境用全量包 `Ferro-SSH-Full-Setup-x64.exe`。

已安装的 Ferro SSH 会检查：

1. `https://github.com/git-tree/ferro-ssh/releases/latest/download/latest.json`
2. 备用更新清单

发现更高版本后，可在应用内下载签名安装包并重启完成升级。

## 功能一览

| 模块 | 能力 |
| --- | --- |
| AI 终端 | 读取当前终端输出，解释报错并给出命令，确认后才写回会话 |
| 轻量 | 安装后约 9 MB，Rust + Tauri 原生后端；轻量包约 3.2 MB，全量包约 288 MB |
| 响应 | 原生 SSH / PTY，窗口打开后即可连接、输入和切换面板 |
| 连接 | 密码 / OpenSSH 私钥认证、主机指纹确认、快速连接、文件夹分组 |
| 终端 | 多标签、同一主机多开、并发平铺、同步输入、水平 / 垂直 / 四分格 |
| 指令 | 保存常用命令，按中文名一键发送；终端选中文本可添加到快捷指令；面板可拖动调宽 |
| 文件 | SFTP 浏览、上传下载、文件夹下载、远程编辑、LF / CRLF 转换、实时目录跟随 |
| 状态 | CPU、内存、Swap、磁盘、负载、运行时间和高占用进程；面板可拖动调宽 |
| 外观 | 明暗主题、17 套终端配色、输出高亮、全局背景图、TTY Faces 图标 |
| 安全 | 凭据进入系统凭据管理器，支持 AES-256-GCM 加密备份 |
| 更新 | 启动后检查 GitHub 发布，下载签名安装包并自动重启 |

## 界面截图

### 连接管理

支持文件夹分组、卡片 / 列表视图、搜索和多选并发连接。列表里单击只选中，双击才连接。连接中心文件夹右键不弹出菜单；右键 SSH 可复制命令、主机地址、复制连接、编辑和删除。

![浅色文件夹中的 SSH 卡片视图](docs/screenshots/folder-view-light.png)

| 浅色首页 | 浅色终端 |
| --- | --- |
| ![浅色欢迎页](docs/screenshots/welcome-light.png) | ![浅色 UTF-8 终端与 256 色输出](docs/screenshots/terminal-light.png) |

### 多会话与分屏

同一台服务器可以多开独立会话。多台机器可以放进同一个并发工作区平铺显示，也可以把其中一个终端放大到整个工作区。开启同步输入后，当前键入只会发到当前窗口里已连接的会话，其他窗口不会同步输入。

![两个 SSH 会话左右平铺](docs/screenshots/tiled-workspace.png)

| 同步输入 | 单终端放大 |
| --- | --- |
| ![同步输入同时发送到两个子终端](docs/screenshots/broadcast-input.png) | ![单个子终端放大到整个工作区](docs/screenshots/maximized-terminal.png) |

终端右键可复制、粘贴、查找、清屏，并把当前 SSH 水平切分、垂直切分或四分格。SSH 标签可以左右拖动调整顺序，首页固定在最前。标签、内部子会话和并发子终端都可以关闭、最大化或关闭所有，关闭前会先确认。

![同一 SSH 工作区内的多个会话](docs/screenshots/internal-sessions.png)

### SFTP 文件面板

连接后可在左侧打开远程目录。支持上传、下载、拖到文件夹上传、整份下载文件夹、右键重命名 / 改权限 / 删除，以及双击打开远程文本。双击后编辑器停靠在 SSH 终端上方，可查找、替换和保存。大文件会分段读取。上传前会先确认；确认后进度显示在文件面板顶部，上传过程中仍可刷新目录、切换路径和使用终端。上传不再限制单文件大小。按住 Ctrl 可多选，按住 Shift 可连选，选中的文件和文件夹可以一起下载。保存时可把 Windows 换行改成 Linux 的 LF，避免脚本因为 CRLF 无法执行。

![SFTP 远程文件面板](docs/screenshots/sftp-file-panel.png)

| 拖到文件夹上传 | 远程文件右键菜单 |
| --- | --- |
| ![拖本地文件到远程文件夹行后上传](docs/screenshots/folder-drop-upload-target.png) | ![下载、重命名、修改权限、复制路径和删除](docs/screenshots/file-context-menu.png) |

文件面板可以跟随终端当前目录。Bash / Zsh / Fish 会走实时 OSC 7 跟随；其他环境会回退到 `cd` 检测。

![实时目录跟随](docs/screenshots/realtime-cwd-follow.png)

### AI 助手

打开右侧 AI 面板后，助手会读取当前终端最近输出，解释报错、判断卡在哪一步，并给出下一条可执行命令。回答里的命令需要确认后才会写回 SSH。输入框支持 Enter 发送、Shift+Enter 换行，面板宽度也可以拖动调整。

![AI 助手读取终端输出并确认后发送命令](docs/screenshots/ai-assistant.png)

AI 接口兼容 OpenAI Chat Completions，可在设置里填写 Base URL、模型名称和 API Key。Key 只保存在本机，不会写进普通配置文件。

![AI 助手设置](docs/screenshots/settings-ai.png)

### 服务器状态

连接 SSH 后，顶部「状态」会打开右侧面板，显示主机名、内核、运行时间、负载、CPU、内存、Swap、磁盘分区和高占用进程，大约每 5 秒刷新一次。采集是只读的，不会改服务器配置。面板左侧可以拖动调宽，宽度会记住。

### 外观、配色与高亮

应用支持浅色 / 暗色主题。终端配色独立于界面主题，内置 17 套预设，其中包括 6 套国风中国色：藕荷、青黛、竹青、藤黄、檀色、朱砂。也可以自定义 20 个颜色槽位。

| 国风配色 | 快速切换 |
| --- | --- |
| ![浅色界面里的国风终端配色选择器](docs/screenshots/theme-guofeng-picker-light.png) | ![浅色界面里的国风快速主题面板](docs/screenshots/theme-guofeng-quick-light.png) |

![浅色工作台搭配国风 · 藕荷终端](docs/screenshots/terminal-guofeng-light.png)

输出高亮默认开启 13 条规则，普通 `ip a` 这类纯文本也能把 IP、MAC、路径、权限和错误状态标出来。规则可以停用、改颜色，也可以新增自定义正则。

![浅色主题下的 ip a 输出自动高亮](docs/screenshots/output-highlight-light.png)

还可以设置全局背景图片，调整不透明度、模糊、遮罩和铺放方式。连接中心、终端、文件面板和状态面板都会透出这张图。

![外观设置中的全局背景图片](docs/screenshots/feature-background-settings.png)

### 安全与备份

- SSH 密码和私钥口令保存在系统凭据管理器，不写入连接配置
- 首次连接确认主机指纹，指纹变化时默认不信任
- 可导出 / 导入 AES-256-GCM 加密备份，导入时合并而不是覆盖现有数据
- 支持每日自动滚动备份，并可从历史快照恢复

| 导出加密备份 | 导入加密备份 |
| --- | --- |
| ![设置备份密码并加密导出](docs/screenshots/backup-export.png) | ![从加密备份合并恢复](docs/screenshots/backup-import.png) |

更多界面截图在 [`docs/screenshots/`](docs/screenshots/)。

## 开发

需要 Node.js 20+、pnpm、Rust stable MSVC 工具链，以及 Windows 上的 Visual Studio Build Tools 与 WebView2。

```powershell
pnpm install
pnpm test
pnpm tauri dev
pnpm tauri build
```

Windows 安装包位于：

```
src-tauri\target\release\bundle\nsis\
```

推送 `v*` 标签后，GitHub Actions 会构建 Windows 安装包并发布到 Releases。签名私钥只保存在仓库 Secrets 中，不要提交到 Git。

当前已在 Windows 上构建和验证。macOS / Linux 代码按跨平台方式编写，但还没有在真机上完整验证。

## 许可

本项目使用 [MIT License](LICENSE)。你可以自由使用、复制、修改、合并、发布、分发和再授权，只需保留版权声明和许可声明。
