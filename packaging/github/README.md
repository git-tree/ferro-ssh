# Ferro SSH

Ferro SSH 是一个现代化的跨平台 SSH 客户端，使用 **Rust + Tauri 2 + React + xterm.js** 构建。它把连接管理、交互式终端、SFTP 文件面板、服务器状态和 AI 助手放在同一个工作台里。

当前版本 **0.9.3**。

- 更新官网：<https://git-tree.github.io/ferro-ssh/>
- Windows 安装包：<https://github.com/git-tree/ferro-ssh/releases/latest/download/Ferro-SSH-Setup-x64.exe>
- 发布页：<https://github.com/git-tree/ferro-ssh/releases/latest>
- 源码：<https://github.com/git-tree/ferro-ssh>

## 功能

- SSH 密码与 OpenSSH 私钥认证，主机指纹确认，凭据保存在系统凭据管理器
- 多标签会话、同一连接多开、并发平铺、同步输入、水平 / 垂直 / 四分格布局
- SFTP 文件浏览、上传下载、文件夹下载、远程文本编辑与 LF / CRLF 转换
- 实时目录跟随、服务器 CPU / 内存 / 磁盘 / 进程状态
- 17 套终端配色（含 6 套国风中国色）、输出高亮、全局背景图片
- AI 助手读取当前终端输出，确认后才把命令写回会话
- 签名应用内升级：启动后检查 GitHub 发布的 `latest.json`，下载并安装新版本

## 下载与更新

Windows 10 / 11 x64 用户可从 [更新官网](https://git-tree.github.io/ferro-ssh/) 或 [GitHub Releases](https://github.com/git-tree/ferro-ssh/releases/latest) 下载安装包。

已安装的 Ferro SSH 会检查：

1. `https://github.com/git-tree/ferro-ssh/releases/latest/download/latest.json`
2. 备用更新清单

发现更高版本后，可在应用内下载签名安装包并重启完成升级。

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

## 许可

本仓库目前未附加单独的开源许可证文件。
