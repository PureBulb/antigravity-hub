# Antigravity Hub（全能综合面板）

将 **Token 监控**、**Billion-Context 上下文管理**、**界面深度汉化** 与 **自定义毛玻璃背景壁纸** 四大功能整合至单一轻量化 Sidecar 进程中的 Antigravity 插件，显著降低多 Sidecar 并发带来的内存开销。

---

## ✨ 核心功能模块

1. **📊 Token 监控 & CDP 原生悬浮胶囊栏**
   - 直接通过 CDP + Shadow DOM 在聊天主界面注入毛玻璃悬浮胶囊栏（完全不受新版 Antigravity `<agent-embed>` 实验开关关闭的影响，零对话冗余、不消耗额外回复 Token）。
   - 默认智能吸附在聊天输入框上方，支持**自由拖拽并记忆坐标**、**一键折叠为极简圆条**，**点击展开 6 项上下文构成明细与费用/缓存节省浮层**，并自动按窗口 URL 精准绑定当前会话。
   - 侧边栏提供概览卡片、上下文趋势折线图（带坐标刻度与悬停 Tooltip）、文件读取排行、命令统计、本地时区逐轮明细与悬浮胶囊一键开关/位置重置。
   - 支持 Gemini 等模型计费估算。
2. **🗜️ Billion-Context 集成**
   - 实时监测本地 `bili` 代理服务状态（`127.0.0.1:8787`），支持一键重启代理。
3. **🌐 界面汉化**
   - 通过 CDP 零侵入将 Antigravity 主界面实时汉化为简体中文。
   - 支持在侧边栏随时开关汉化、添加/删除自定义词典词条。
4. **🎨 背景壁纸与毛玻璃**
   - 支持上传本地图片或使用预设壁纸，实时调节透明度、模糊度与动态毛玻璃质感。
   - 已完整适配 **Antigravity 2.33+** 新增的 `--shell` / `--shell-canvas` 容器透明变量。

---

## 📦 安装方法

将本仓库目录复制到 Antigravity 插件目录，并确保已安装依赖后重启 Antigravity：

- **Linux / macOS**：`~/.gemini/config/plugins/antigravity-hub`
- **Windows**：`%USERPROFILE%\.gemini\config\plugins\antigravity-hub`

```bash
# Linux / macOS 示例
git clone https://github.com/PureBulb/antigravity-hub.git ~/.gemini/config/plugins/antigravity-hub
```

> **提示**：启用 `antigravity-hub` 后，建议在「自定义拓展（Customizations）」中关闭独立的 `token-monitor`、`ui-zh-cn`、`bg-wallpaper`、`billion-context` 插件，避免重复启动多个 Sidecar 进程。

---

## ⚙️ 必读：启动参数与环境变量配置

本插件的**界面汉化**与**背景壁纸**依赖 Electron 的 CDP 调试端口（`DevToolsActivePort`），**Billion-Context** 依赖本地代理环境变量。**如果未配置以下启动参数，对应功能将无法注入主界面。**

### 1. 开启 CDP 远程调试端口（汉化 & 壁纸必配）

启动 Antigravity 时必须附加参数：

```text
--remote-debugging-port=0
```

- **Linux（推荐持久化，防止软件更新覆盖 `/usr/share/applications/antigravity.desktop`）**：
  ```bash
  mkdir -p ~/.local/share/applications
  sed 's|^Exec=.*antigravity|& --remote-debugging-port=0|' \
    /usr/share/applications/antigravity.desktop \
    > ~/.local/share/applications/antigravity.desktop
  chmod +x ~/.local/share/applications/antigravity.desktop
  update-desktop-database ~/.local/share/applications 2>/dev/null || true
  ```
- **Windows**：
  1. 右键桌面或开始菜单中的 **Antigravity 快捷方式** → **属性**。
  2. 在 **目标（Target）** 路径末尾加上一个空格和 `--remote-debugging-port=0`，例如：
     ```text
     "C:\Users\<用户名>\AppData\Local\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
     ```
  3. 点击确定，**彻底退出** Antigravity（包括系统托盘）后重新通过该快捷方式启动。
- **macOS**：
  ```bash
  open -a Antigravity --args --remote-debugging-port=0
  ```

### 2. 配置 Billion-Context 代理环境变量（可选，使用上下文压缩时需要）

若需使用 Billion-Context（`bili` 代理监听 `127.0.0.1:8787`），启动 Antigravity 前需设置环境变量：

- **Linux / macOS**：
  ```bash
  export CLOUD_CODE_URL="http://127.0.0.1:8787/bili/https://daily-cloudcode-pa.googleapis.com"
  ```
  可创建启动脚本 `~/.local/bin/antigravity` 同时带上环境变量与 CDP 参数：
  ```bash
  #!/usr/bin/env bash
  export CLOUD_CODE_URL="http://127.0.0.1:8787/bili/https://daily-cloudcode-pa.googleapis.com"
  exec /opt/Antigravity/antigravity --remote-debugging-port=0 "$@"
  ```
- **Windows（PowerShell / 系统环境变量）**：
  新增用户环境变量：
  - 变量名：`CLOUD_CODE_URL`
  - 变量值：`http://127.0.0.1:8787/bili/https://daily-cloudcode-pa.googleapis.com`

---

## 🛠️ 常见问题排查

- **Q：侧边栏能打开，但背景壁纸和界面汉化没有任何效果？**
  - 检查是否以 `--remote-debugging-port=0` 启动了 Antigravity，且是否存在 `DevToolsActivePort` 文件：
    - Linux：`~/.config/Antigravity/DevToolsActivePort`
    - Windows：`%APPDATA%\Antigravity\DevToolsActivePort`
    - macOS：`~/Library/Application Support/Antigravity/DevToolsActivePort`
  - Antigravity 升级后可能会覆盖系统级 `.desktop` 或快捷方式，请重新确认启动参数仍在。
- **Q：升级 Antigravity 2.33+ 后壁纸被深色底遮挡？**
  - 请确认已更新到 `25a9999` 或更高版本，已内置 `.agy-shell` / `.agy-inset-shell` 的 `--shell: transparent` 与 `--shell-canvas: transparent` 覆写。
- **Q：更新代码后侧边栏界面没变化？**
  - 请重启 Antigravity 以重启 Sidecar 进程，或在面板中强制刷新。
