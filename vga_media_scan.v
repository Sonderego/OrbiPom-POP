// =============================================================================
// VGA 扫描与像素时钟复位控制：vga_media_scan
// 功能：
//   1) 例化 clk_wiz_0 将 100 MHz 板载时钟倍/分频为 50 MHz 像素时钟 pclk；
//   2) 对外部低有效复位 rstn 与 PLL locked 信号执行“异步复位、同步释放”生成 scan_rstn；
//   3) 调用 DST 生成 800x600@72Hz 行/场同步与使能，统计像素坐标 (x, y) 与帧尾脉冲 frame_end；
//   4) 将 visible/hs/vs 延迟 1 拍 pclk 输出，以匹配 stack_video 中块 ROM 的 1 拍读取延迟。
// =============================================================================
module vga_media_scan (
    input clk,
    input rstn,
    output pclk,
    output scan_rstn,
    output reg [9:0] x,
    output reg [9:0] y,
    output frame_end,
    output reg visible,
    output reg hs,
    output reg vs
);
    wire locked;
    wire hen, ven, raw_hs, raw_vs;
    reg prev_hen, prev_ven;
    // 两级同步器用于跨时钟域“异步置零、同步释放”
    (* ASYNC_REG = "TRUE" *) reg [1:0] button_release = 2'b00;
    (* ASYNC_REG = "TRUE" *) reg [1:0] lock_release = 2'b00;

    clk_wiz_0 pixel_clock (
        .clk_in1(clk), .reset(~rstn), .clk_out1(pclk), .locked(locked)
    );

    always @(posedge pclk or negedge rstn) begin
        if (!rstn)
            button_release <= 2'b00;
        else
            button_release <= {button_release[0], 1'b1};
    end

    always @(posedge pclk or negedge locked) begin
        if (!locked)
            lock_release <= 2'b00;
        else
            lock_release <= {lock_release[0], 1'b1};
    end

    // 再经一级 pclk 寄存器输出同步复位，确保块 ROM 使能端只看到无毛刺的同步跳变
    // The pixel logic and its ROM enable only see clocked reset transitions.
    reg pixel_reset_n = 1'b0;
    always @(posedge pclk)
        pixel_reset_n <= button_release[1] & lock_release[1];
    assign scan_rstn = pixel_reset_n;

    DST scan (
        .rstn(scan_rstn), .pclk(pclk),
        .hen(hen), .ven(ven), .hs(raw_hs), .vs(raw_vs)
    );

    // ven 下降沿（进入垂直消隐期第一拍）触发单拍 frame_end，供游戏逻辑推进一帧
    // Change video frames at the start of vertical blanking.
    assign frame_end = prev_ven && !ven;

    always @(posedge pclk) begin
        if (!scan_rstn) begin
            x <= 10'd0;
            y <= 10'd0;
            prev_hen <= 1'b0;
            prev_ven <= 1'b0;
            visible <= 1'b0;
            hs <= 1'b0;
            vs <= 1'b0;
        end else begin
            prev_hen <= hen;
            prev_ven <= ven;

            // 仅在有效显示区内递增 x；每条有效扫描线结束(prev_hen && !hen)时递增 y
            if (hen && ven)
                x <= x + 1'b1;
            else
                x <= 10'd0;

            if (!ven)
                y <= 10'd0;
            else if (prev_hen && !hen)
                y <= y + 1'b1;

            // BRAM samples (x,y) on this same edge. Delay sync and enable
            // by one pixel clock so they stay aligned with its RGB output.
            visible <= hen && ven;
            hs <= raw_hs;
            vs <= raw_vs;
        end
    end
endmodule
