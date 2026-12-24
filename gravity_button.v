// =============================================================================
// 板载按键同步与消抖模块：gravity_button
// 两级寄存器同步消除亚稳态，电平持续稳定 10 ms（50 MHz 下 500,000 拍）才更新输出
// =============================================================================
// Synchronize and debounce each active-high Nexys A7 pushbutton.
module gravity_button #(
    parameter [18:0] DEBOUNCE_LAST = 19'd499999  // 10 ms at 50 MHz
)(
    input pclk,
    input rstn,
    input raw_button,
    output reg pressed
);
    (* ASYNC_REG = "TRUE" *) reg [1:0] sync_button = 2'b00; // 两级 CDC 同步触发器
    reg [18:0] stable_count;

    always @(posedge pclk) begin
        sync_button <= {sync_button[0], raw_button};

        if (!rstn) begin
            pressed <= 1'b0;
            stable_count <= 19'd0;
        end else if (sync_button[1] == pressed) begin
            stable_count <= 19'd0;
        end else if (stable_count == DEBOUNCE_LAST) begin
            pressed <= sync_button[1];
            stable_count <= 19'd0;
        end else begin
            stable_count <= stable_count + 1'b1;
        end
    end
endmodule
