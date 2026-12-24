# OrbiPom！POP！

中国科学技术大学数字电路实验 Lab8 游戏设计项目。玩家在 8 列 × 7 行的棋盘上投放山团团，用横向消除积攒能量，再用换位、重力反转和清底行创造连击。游戏使用 Verilog 实现，运行于 Nexys A7-100T，支持 VGA 显示、USB 键盘和外接音箱。

![OrbiPom！POP！游戏画面](gameplay.png)

[观看带音效的三连击演示](OrbiPom_POP_demo.mp4) · [查看上板指南](上板指南.md) · [下载 FPGA 位流](https://github.com/Sonderego/OrbiPom-POP/releases/latest)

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

## 核心文件

| 文件 | 用途 |
| --- | --- |
| [OrbiPom_POP.v](OrbiPom_POP.v) | 顶层，连接输入、游戏、显示和音频 |
| [stack_game.v](stack_game.v) | 棋盘状态、投放、横向匹配、计分及技能 |
| [stack_video.v](stack_video.v) | VGA 界面、贴图、动画及连击提示 |
| [stack_sound.v](stack_sound.v) | 开局、投放、消除和技能等事件的音效 |
| [nexys_stack.xdc](nexys_stack.xdc) | Nexys A7-100T 引脚和时钟约束 |
| [sim/skill_tb.v](sim/skill_tb.v) | 检查横向消除、纵向保留、技能、连击和越界 |
