# TTY Faces · 终端表情包

一套把终端提示符画成脸的 9 个表情，对应 9 种心情 / 状态。每个表情有两个版本：静图 SVG 和内嵌动效 SVG。

## 文件结构

```
tty-faces/
├─ preview.html        总览与对比页（直接双击打开）
├─ static/             静图 SVG × 9
├─ animated/           动效 SVG × 9（SMIL，内嵌在文件里）
├─ png/256, png/512    透明底 PNG（由静图导出）
└─ build.py            生成脚本，改参数后重新跑一遍即可
```

## 表情一览

| # | 名称 | 场景 | 字符 | 主色 | 文件 |
|---|------|------|------|------|------|
| 01 | 待机 | 默认 · 发呆 | `>_` | #FFF6E9 | `static/idle.svg` · `animated/idle.svg` |
| 02 | 眨眼 | 打招呼 · 友好 | `>_•` | #FFD36E | `static/wink.svg` · `animated/wink.svg` |
| 03 | 开心 | 成功 · 搞定 | `>_<` | #FF9E7A | `static/happy.svg` · `animated/happy.svg` |
| 04 | 猫猫 | 超开心 · 卖萌 | `>ω<` | #8BE9C4 | `static/cat.svg` · `animated/cat.svg` |
| 05 | 心动 | 喜欢 · 感谢 | `>_♥` | #FF8FB0 | `static/love.svg` · `animated/love.svg` |
| 06 | 惊讶 | 哇哦 · 震惊 | `>_○` | #7FB8FF | `static/wow.svg` · `animated/wow.svg` |
| 07 | 困惑 | 没听懂 · 404 | `>_?` | #B9A8FF | `static/confused.svg` · `animated/confused.svg` |
| 08 | 犯困 | 等待 · 划水 | `>_-` | #A9B4E0 | `static/sleepy.svg` · `animated/sleepy.svg` |
| 09 | 报错 | 出错 · 崩溃 | `>_×` | #FF7A7A | `static/error.svg` · `animated/error.svg` |

## 设计规范

- 画布 `viewBox="0 0 120 120"`，底板圆角 28，底色 `#221E33`，1px 描边 `rgba(255,255,255,0.09)`
- 左眼（也是提示符）：折线 `M26 40 L46 60 L26 80`，笔画 10，圆头圆角
- 嘴（也是光标）：`M48 86 H68`，同样笔画 10；只有「猫猫」用 ω 代替
- 右眼全部落在眼线 `y=60` 上，圆心 / 中心约 `x=86`，这是整张脸像不像的关键
- 腮红：`#FF8FA3`，55% 不透明度，左右各一段 `rx6 × ry3.2`（猫猫没有，位置让给光标方块）
- 主色只用于笔画和右眼，一张脸只有一个主色

| 名称 | 主色 |
|------|------|
| 待机 >_ | #FFF6E9 |
| 眨眼 >_• | #FFD36E |
| 开心 >_< | #FF9E7A |
| 猫猫 >ω< | #8BE9C4 |
| 心动 >_♥ | #FF8FB0 |
| 惊讶 >_○ | #7FB8FF |
| 困惑 >_? | #B9A8FF |
| 犯困 >_- | #A9B4E0 |
| 报错 >_× | #FF7A7A |

## 动效说明

- 动效全部是 SMIL（`<animate>` / `<animateTransform>`），写在 `animated/*.svg` 里，浏览器直接打开或 `<img src>` 都会播
- 不用 SMIL 的环境（部分设计工具、老旧 WebView）：用 `static/` 版本，或把两帧静图做逐帧切换
- 眨眼（wink）是「睁眼圆点 → 向下弧线」两帧交替，节奏 2.4s；其余动作见上表

## 用法

- **网页 / 文档**：`<img src="animated/wink.svg" width="48" height="48" alt="wink">`
- **应用图标 / favicon**：用 `static/` 版本；16px 以下优先「待机」「眨眼」「开心」这三个笔画最少的
- **当作状态标记**：把同一张脸放到按钮、终端提示符、加载态、错误提示里，见字符即知状态

## 重新生成

```bash
python build.py
```

修改 `build.py` 里 `MOODS` 的文案、颜色或各 `body_*` 的动画参数即可。
