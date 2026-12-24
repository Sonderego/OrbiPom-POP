# Nexys A7-100T 物理引脚约束（基于 Digilent Nexys-A7-100T-Master.xdc）
# 配置 Bank 电压与 CFGBVS 均为 3.3 V
# Nexys A7-100T, based on Digilent's Nexys-A7-100T-Master.xdc.
# Configuration bank VCCO and CFGBVS are both tied to 3.3 V on this board.
set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]

# 100 MHz 主时钟与 CPU_RESET 复位按键（低电平有效）
set_property -dict { PACKAGE_PIN E3 IOSTANDARD LVCMOS33 } [get_ports clk]
# clk_wiz_0.xdc already defines the 100 MHz clock on this input.
set_property -dict { PACKAGE_PIN C12 IOSTANDARD LVCMOS33 } [get_ports rstn]

# VGA 同步信号与 12-bit R-2R RGB444 色彩通道
set_property -dict { PACKAGE_PIN B11 IOSTANDARD LVCMOS33 } [get_ports hs]
set_property -dict { PACKAGE_PIN B12 IOSTANDARD LVCMOS33 } [get_ports vs]

set_property -dict { PACKAGE_PIN A3 IOSTANDARD LVCMOS33 } [get_ports {red[0]}]
set_property -dict { PACKAGE_PIN B4 IOSTANDARD LVCMOS33 } [get_ports {red[1]}]
set_property -dict { PACKAGE_PIN C5 IOSTANDARD LVCMOS33 } [get_ports {red[2]}]
set_property -dict { PACKAGE_PIN A4 IOSTANDARD LVCMOS33 } [get_ports {red[3]}]

set_property -dict { PACKAGE_PIN C6 IOSTANDARD LVCMOS33 } [get_ports {green[0]}]
set_property -dict { PACKAGE_PIN A5 IOSTANDARD LVCMOS33 } [get_ports {green[1]}]
set_property -dict { PACKAGE_PIN B6 IOSTANDARD LVCMOS33 } [get_ports {green[2]}]
set_property -dict { PACKAGE_PIN A6 IOSTANDARD LVCMOS33 } [get_ports {green[3]}]

set_property -dict { PACKAGE_PIN B7 IOSTANDARD LVCMOS33 } [get_ports {blue[0]}]
set_property -dict { PACKAGE_PIN C7 IOSTANDARD LVCMOS33 } [get_ports {blue[1]}]
set_property -dict { PACKAGE_PIN D7 IOSTANDARD LVCMOS33 } [get_ports {blue[2]}]
set_property -dict { PACKAGE_PIN D8 IOSTANDARD LVCMOS33 } [get_ports {blue[3]}]

# 板载 5 个方向按键（左/右/中/上/下）
set_property -dict { PACKAGE_PIN P17 IOSTANDARD LVCMOS33 } [get_ports btnl]
set_property -dict { PACKAGE_PIN M17 IOSTANDARD LVCMOS33 } [get_ports btnr]
set_property -dict { PACKAGE_PIN N17 IOSTANDARD LVCMOS33 } [get_ports btnc]
set_property -dict { PACKAGE_PIN M18 IOSTANDARD LVCMOS33 } [get_ports btnu]
set_property -dict { PACKAGE_PIN P18 IOSTANDARD LVCMOS33 } [get_ports btnd]

# 状态指示灯 LD0(吸顶)、LD1(能量>=5)、LD2(越界结束)
set_property -dict { PACKAGE_PIN H17 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN K15 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN J13 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]

# J5 USB Host 键盘接口（经板载 USB-HID 转 PS/2 桥接，需开启内部上拉）
# J5 USB Host keyboard through the on-board USB HID to PS/2 bridge.
set_property -dict { PACKAGE_PIN F4 IOSTANDARD LVCMOS33 PULLTYPE PULLUP } [get_ports ps2_clk]
set_property -dict { PACKAGE_PIN B2 IOSTANDARD LVCMOS33 PULLTYPE PULLUP } [get_ports ps2_data]

# J8 单声道音频输出（A11 为 PWM 开漏输出，D12 为功放关断控制）
# J8 mono audio output. A11 is open-drain, D12 enables the amplifier.
set_property -dict { PACKAGE_PIN A11 IOSTANDARD LVCMOS33 } [get_ports aud_pwm]
set_property -dict { PACKAGE_PIN D12 IOSTANDARD LVCMOS33 } [get_ports aud_sd]
