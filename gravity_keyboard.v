// =============================================================================
// PS/2 底层字节接收器：gravity_ps2_rx
// 帧格式：1 个起始位(0) + 8 个数据位(LSB 在前) + 1 个奇校验位 + 1 个停止位(1)，共 11 bit。
// 采样：两级异步同步 + 连续 8 拍一致滤波去毛刺，在 ps2_clk 下降沿锁存数据，
//      若帧中途超过 2 ms(50 MHz 下 100,000 拍)无时钟边沿则超时丢弃残帧。
// =============================================================================
// Receive one PS/2 byte: start, eight data bits (LSB first), odd parity, stop.
module gravity_ps2_rx (
    input pclk,
    input rstn,
    input ps2_clk,
    input ps2_data,
    output reg [7:0] scan_code,
    output reg valid,
    output reg frame_error
);
    (* ASYNC_REG = "TRUE" *) reg [1:0] clk_sync = 2'b11;
    (* ASYNC_REG = "TRUE" *) reg [1:0] data_sync = 2'b11;
    reg [7:0] clk_samples;           // ps2_clk 8 拍滑动窗口滤波器
    reg filtered_clk, prev_clk;
    reg [3:0] bit_index;             // 当前正在接收的帧内位索引（0~10）
    reg [7:0] data_bits;
    reg parity_bit;
    reg [16:0] idle_ticks;
    wire clk_fall = prev_clk && !filtered_clk;

    always @(posedge pclk) begin
        clk_sync <= {clk_sync[0], ps2_clk};
        data_sync <= {data_sync[0], ps2_data};

        if (!rstn) begin
            clk_samples <= 8'hFF;
            filtered_clk <= 1'b1;
            prev_clk <= 1'b1;
        end else begin
            clk_samples <= {clk_samples[6:0], clk_sync[1]};
            if (&clk_samples)
                filtered_clk <= 1'b1;
            else if (~|clk_samples)
                filtered_clk <= 1'b0;
            prev_clk <= filtered_clk;
        end
    end

    always @(posedge pclk) begin
        if (!rstn) begin
            bit_index <= 4'd0;
            idle_ticks <= 17'd0;
            data_bits <= 8'd0;
            parity_bit <= 1'b0;
            scan_code <= 8'd0;
            valid <= 1'b0;
            frame_error <= 1'b0;
        end else begin
            valid <= 1'b0;
            frame_error <= 1'b0;
            if (clk_fall) begin
                idle_ticks <= 17'd0;
                case (bit_index)
                    4'd0: if (!data_sync[1]) bit_index <= 4'd1; // 检测起始位 0
                    4'd9: begin
                        parity_bit <= data_sync[1];
                        bit_index <= 4'd10;
                    end
                    4'd10: begin
                        bit_index <= 4'd0;
                        // 校验停止位为 1 且 9 位(8数据+1校验)奇偶性为奇(异或归约为 1)
                        if (data_sync[1] && (^{data_bits, parity_bit})) begin
                            scan_code <= data_bits;
                            valid <= 1'b1;
                        end else begin
                            frame_error <= 1'b1;
                        end
                    end
                    default: begin  // 数据位 1~8 右移拼装（LSB 先到）
                        data_bits <= {data_sync[1], data_bits[7:1]};
                        bit_index <= bit_index + 1'b1;
                    end
                endcase
            end else if (bit_index != 0) begin
                // Drop a partial byte after 2 ms without a clock edge at 50 MHz.
                if (idle_ticks == 17'd99999) begin
                    bit_index <= 4'd0;
                    idle_ticks <= 17'd0;
                    frame_error <= 1'b1;
                end else begin
                    idle_ticks <= idle_ticks + 1'b1;
                end
            end
        end
    end
endmodule

// =============================================================================
// PS/2 键盘 Set 2 扫描码解码器：gravity_keyboard
// 功能：解析通码/断码(F0)与扩展前缀(E0)，跳过 Pause 键(E1 起 8 字节)和键盘自检码，
//      输出游戏所需的实时按键保持信号（按下为 1，松开为 0）。
// =============================================================================
module gravity_keyboard (
    input pclk,
    input rstn,
    input ps2_clk,
    input ps2_data,
    output key_left,
    output key_right,
    output reg key_flip,
    output reg key_restart,
    output reg key_confirm,
    output reg key_menu, key_up, key_down, key_swap, key_pull, key_row
);
    wire [7:0] scan_code;
    wire valid, frame_error;
    reg extended_key, break_code;
    reg [2:0] pause_bytes;
    // 左右移动同时支持 A/D 与左右方向键，分开记录防止松开其中一个覆盖另一个
    reg a_down, d_down, left_arrow_down, right_arrow_down;

    gravity_ps2_rx receiver (
        .pclk(pclk), .rstn(rstn), .ps2_clk(ps2_clk), .ps2_data(ps2_data),
        .scan_code(scan_code), .valid(valid), .frame_error(frame_error)
    );

    assign key_left = a_down || left_arrow_down;
    assign key_right = d_down || right_arrow_down;

    // Set 2 协议：E0 为扩展键前缀；F0 表示紧随其后的为断码(松开)。
    // 遇到帧错误或总线错误/BAT 码(AA/00/FF)时清空所有按键状态防止卡键。
    // Set 2: E0 extends the scan code; F0 means the key was released.
    // Repeated make codes keep the key down until its break sequence arrives.
    always @(posedge pclk) begin
        if (!rstn || frame_error || (valid && (scan_code == 8'hAA || scan_code == 8'h00 || scan_code == 8'hFF))) begin
            extended_key <= 1'b0;
            break_code <= 1'b0;
            pause_bytes <= 3'd0;
            {a_down, d_down, left_arrow_down, right_arrow_down} <= 4'd0;
            {key_flip, key_restart, key_confirm, key_menu} <= 4'd0;
            {key_up,key_down,key_swap,key_pull,key_row} <= 5'd0;
        end else if (valid) begin
            if (pause_bytes != 0) begin
                pause_bytes <= pause_bytes - 1'b1;
            end else begin
                case (scan_code)
                    8'hE0: extended_key <= 1'b1;
                    8'hF0: break_code <= 1'b1;
                    8'hE1: begin  // Skip the remainder of the Pause sequence.
                        pause_bytes <= 3'd7;
                        extended_key <= 1'b0;
                        break_code <= 1'b0;
                    end
                    default: begin
                        case ({extended_key, scan_code})
                            9'h01C: a_down <= !break_code;
                            9'h023: d_down <= !break_code;
                            9'h16B: left_arrow_down <= !break_code;
                            9'h174: right_arrow_down <= !break_code;
                            9'h175: key_up <= !break_code;
                            9'h172: key_down <= !break_code;
                            9'h016: key_swap <= !break_code;     // 1
                            9'h01E: key_pull <= !break_code;     // 2
                            9'h026: key_row <= !break_code;      // 3
                            9'h029: key_flip <= !break_code;     // Space
                            9'h02D: key_restart <= !break_code;  // R
                            9'h05A: key_confirm <= !break_code;  // Enter
                            9'h076: key_menu <= !break_code;     // Esc
                            default: ;
                        endcase
                        extended_key <= 1'b0;
                        break_code <= 1'b0;
                    end
                endcase
            end
        end
    end
endmodule
