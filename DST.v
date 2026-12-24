// =============================================================================
// 可重载递减计数器：CntS
// 当 ce 有效且计到 0 时重载为 d，用于产生可编程长度的 VGA 时序段
// =============================================================================
module CntS #(parameter WIDTH = 16, parameter RST_VLU = 0)(
    input clk,
    input rstn,
    input [WIDTH-1:0] d,
    input ce,
    output reg [WIDTH-1:0] q
);
    always @(posedge clk) begin
        if (!rstn)
            q <= RST_VLU;
        else if (ce) begin
            if (q == 0)
                q <= d;
            else
                q <= q - 1'b1;
        end
    end
endmodule

// =============================================================================
// VGA 显示时序发生器：DST（800x600 @ 72 Hz，像素时钟 50 MHz）
// 行总周期：120(SW) + 64(BP) + 800(EN) + 56(FP) = 1040 像素
// 场总周期：6(SW)   + 23(BP) + 600(EN) + 37(FP) = 666 行
// 注：各 *_t 参数均为“实际周期数 - 1”，因为计数器包含 0 这一拍。
// =============================================================================
module DST (
    input rstn,
    input pclk,
    output reg hen,
    output reg ven,
    output reg hs,
    output reg vs
);
    // 800x600 @ 72 Hz. Each interval includes the cycle at count zero.
    localparam [9:0] HSW_t = 10'd119, HBP_t = 10'd63,
                     HEN_t = 10'd799, HFP_t = 10'd55;
    localparam [9:0] VSW_t = 10'd5,   VBP_t = 10'd22,
                     VEN_t = 10'd599, VFP_t = 10'd36;
    localparam [1:0] SW = 2'b00, BP = 2'b01, EN = 2'b10, FP = 2'b11;

    reg [1:0] h_state, v_state;
    reg [9:0] d_h, d_v;
    wire [9:0] q_h, q_v;
    wire ce_v;

    // 仅在水平前肩最后一拍(FP 且 q_h==0)使能场计数器步进一行
    // Only the last pixel of the horizontal front porch ends a line.
    assign ce_v = (h_state == FP) && (q_h == 0);

    CntS #(.WIDTH(10), .RST_VLU(HSW_t)) hcnt (
        .clk(pclk), .rstn(rstn), .d(d_h), .ce(1'b1), .q(q_h)
    );
    CntS #(.WIDTH(10), .RST_VLU(VSW_t)) vcnt (
        .clk(pclk), .rstn(rstn), .d(d_v), .ce(ce_v), .q(q_v)
    );

    // 组合预取下一阶段的重载初值，保证当前阶段 q==0 时无缝切换
    // At zero, load the count for the next interval.
    always @(*) begin
        hs = (h_state == SW);
        hen = (h_state == EN);
        case (h_state)
            SW:      d_h = HBP_t;
            BP:      d_h = HEN_t;
            EN:      d_h = HFP_t;
            default: d_h = HSW_t;
        endcase

        vs = (v_state == SW);
        ven = (v_state == EN);
        case (v_state)
            SW:      d_v = VBP_t;
            BP:      d_v = VEN_t;
            EN:      d_v = VFP_t;
            default: d_v = VSW_t;
        endcase
    end

    // 行/场状态均按 SW -> BP -> EN -> FP 循环推进
    // Both state variables follow SW -> BP -> EN -> FP -> SW.
    always @(posedge pclk) begin
        if (!rstn) begin
            h_state <= SW;
            v_state <= SW;
        end else begin
            if (q_h == 0)
                h_state <= h_state + 2'b01;
            if (ce_v && q_v == 0)
                v_state <= v_state + 2'b01;
        end
    end
endmodule
