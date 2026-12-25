# OrbiPom！POP！

中国科学技术大学数字电路实验 Lab8 游戏设计项目。玩家在 8 列 × 7 行的棋盘上投放山团团，用横向消除积攒能量，再用换位、重力反转和清底行创造连击。FPGA 版使用 Verilog 实现，运行于 Nexys A7-100T，支持 VGA 显示、USB 键盘和外接音箱；仓库内同时提供纯静态网页版，可直接通过浏览器游玩。

![OrbiPom！POP！游戏画面](gameplay.png)

[在线试玩（Web 版）](https://sonderego.github.io/OrbiPom-POP/) · [Web 版说明](web/README.md) · [观看带音效的三连击演示](OrbiPom_POP_demo.mp4) · [查看上板指南](上板指南.md) · [下载 FPGA 位流](https://github.com/Sonderego/OrbiPom-POP/releases/latest)

## 游戏规则

- 棋盘上方显示当前要投放的山团团，右侧 **NEXT** 显示下一只。五种山团团使用各自的贴图。
- 同一种山团团在**同一行连续至少 3 只**时整段消除。竖排相同的山团团保留在棋盘上。
- 每消除一只得 1 分，每轮自然匹配获得 1 点能量，能量最多存 7 点。一次操作触发第二轮消除时显示 **2 Combo!**，后续按轮数递增。
- 一列填满后仍可选其他列或使用技能。再向满列投放会结束本局。

## 操作

| 按键 | 操作 |
| --- | --- |
| 空格 / Enter | 从标题页开始游戏 |
| A / D 或 ← / → | 选择投放列 |
| 空格 | 投放当前山团团 |
| 1 | **换位（3 点）**。方向键移动光标，按空格依次选择两个有方块的位置。确认第二只前再按 1 可以取消。 |
| 2 | **重力反转（5 点）**。全盘上浮并按横向规则消除，随后落回底部并继续检查连锁。 |
| 3 | **清底行（7 点）**。清除最下一行，按消除数量计分。直接清行不充能。 |
| R / Esc | 重开本局 / 返回标题页 |

## 上板运行

1. 用 USB 数据线将电脑接到开发板的 **PROG（J6）**，将 USB 键盘接到 **HOST（J5）**，连接 VGA 显示器并打开板卡电源。需要音效时，用 3.5 mm 音频线将 **J8** 接到有源音箱的 AUX 输入。
2. 在 Vivado 2023.1 的 Tcl Console 中运行 `source {<仓库路径>/create_project.tcl}`，把 `<仓库路径>` 替换为克隆或解压后的实际路径。
3. 点击 **Generate Bitstream**。生成后进入 **Hardware Manager → Open Target → Auto Connect**，选择 **Program Device**，下载 `vivado/OrbiPom_POP.runs/impl_1/OrbiPom_POP.bit`。标题页按空格开局。

完整步骤与外设排查见 [上板指南](上板指南.md)。

## 网页版（GitHub Pages）

[web/](web/README.md) 目录是沿用 FPGA 玩法、提供可选 VGA 复古视效并附带扩展**挑战模式**、**零号委托（45 张卡牌 + 随机 5 伙伴首发 + 1000 分通关无尽）**、**今日挑战（同种子 PK）**、**120 秒极速模式（连击加时）**、**暂存槽（Hold）与连击加分**、**30 项成就系统**、**顶部红线 5 秒自救倒计时**、**《相见欢》BGM 独立开关**与 **8 套风景主题面板**的纯静态前端实现（零后端依赖，支持桌面键盘/鼠标与移动端触控、Web Audio 音效及离线 PWA）：

- **在线游玩**：开启仓库的 GitHub Pages（**Settings → Pages → Source: GitHub Actions**）后，可通过 [https://sonderego.github.io/OrbiPom-POP/](https://sonderego.github.io/OrbiPom-POP/) 访问。
- **本地预览**：在 `web/` 目录下启动任意静态服务器（例如 `python -m http.server 8000`），然后打开 `http://localhost:8000`。
- **规则测试**：运行 `node --test web/tests/game.test.js`。

## 核心文件

| 文件 | 用途 |
| --- | --- |
| [OrbiPom_POP.v](OrbiPom_POP.v) | 顶层，连接输入、游戏、显示和音频 |
| [stack_game.v](stack_game.v) | 棋盘状态、投放、横向匹配、计分及技能 |
| [stack_video.v](stack_video.v) | VGA 界面、贴图、动画及连击提示 |
| [stack_sound.v](stack_sound.v) | 开局、投放、消除和技能等事件的音效 |
| [nexys_stack.xdc](nexys_stack.xdc) | Nexys A7-100T 引脚和时钟约束 |
| [sim/skill_tb.v](sim/skill_tb.v) | 检查横向消除、纵向保留、技能、连击和越界 |
| [web/](web/README.md) | 纯静态网页版实现、资源与单元测试 |
| [.github/workflows/pages.yml](.github/workflows/pages.yml) | GitHub Pages 自动部署与 Web 单测工作流 |
