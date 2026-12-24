// =============================================================================
// 顶层模块：OrbiPom_POP
// 数据流：100 MHz 时钟 -> vga_media_scan(生成 50 MHz 像素时钟与 800x600 扫描坐标)
//        -> PS/2 键盘与板载按键消抖 -> 帧同步沿锁存 -> stack_game(核心状态机)
//        -> stack_video(VGA 像素渲染) + stack_sound(音频 PWM 合成)
// =============================================================================
module OrbiPom_POP (
    input clk, rstn,                      // 100 MHz 系统时钟，低电平有效复位(CPU_RESET)
    input btnl, btnr, btnc, btnu, btnd,   // 板载 5 个方向按键(左/右/中/上/下，高电平有效)
    input ps2_clk, ps2_data,              // J5 USB-HID 转 PS/2 键盘时钟与数据线
    output hs, vs,                        // VGA 行同步、场同步信号
    output [3:0] red, green, blue,        // 12-bit RGB444 色彩输出
    output [2:0] led,                     // 状态指示灯：{越界结束, 能量>=5, 正在吸顶}
    output aud_pwm, aud_sd                // J8 单声道音频 PWM 输出(开漏)与功放使能
);
    // -------------------------------------------------------------------------
    // 1. VGA 显示扫描与全局 50 MHz 像素时钟域复位
    // -------------------------------------------------------------------------
    wire pclk, reset_n, frame_tick, visible;
    wire [9:0] x, y;
    vga_media_scan display (
        .clk(clk), .rstn(rstn), .pclk(pclk), .scan_rstn(reset_n),
        .x(x), .y(y), .frame_end(frame_tick), .visible(visible), .hs(hs), .vs(vs)
    );

    // -------------------------------------------------------------------------
    // 2. 输入采集：PS/2 键盘解码 + 板载按键消抖 + 跨帧按键沿锁存
    // -------------------------------------------------------------------------
    wire left_key, right_key, space_key, enter_key, r_key, esc_key;
    wire up_key, down_key, swap_key, flip_key, row_key;
    wire menu, ready, game_over, blocked, upward, selecting, picked;
    wire [2:0] cursor_row;
    wire [5:0] first_cell;
    gravity_keyboard keyboard (
        .pclk(pclk), .rstn(reset_n), .ps2_clk(ps2_clk), .ps2_data(ps2_data),
        .key_left(left_key), .key_right(right_key), .key_flip(space_key),
        .key_confirm(enter_key), .key_restart(r_key), .key_menu(esc_key),
        .key_up(up_key), .key_down(down_key), .key_swap(swap_key), .key_pull(flip_key), .key_row(row_key)
    );
    wire [4:0] raw_buttons = {btnd, btnu, btnc, btnr, btnl};
    wire [4:0] buttons;
    genvar i;
    generate
        for (i = 0; i < 5; i = i + 1) begin : debounce
            gravity_button button(pclk, reset_n, raw_buttons[i], buttons[i]);
        end
    endgenerate

    // held[11:0] 位域映射（按下期间保持高电平）：
    //   [0] 左移(A/Left/BTNL)  [1] 右移(D/Right/BTNR) [2] 投放/确认(Space/BTNC)
    //   [3] 重力翻转(2)        [4] 重开(R/BTND)       [5] 菜单(Esc)
    //   [6] 换位技能(1)        [7] 清底行技能(3)      [8] 光标上移(Up)
    //   [9] 光标下移(Down)     [10] Enter             [11] BTNU(菜单开局/游戏内翻转)
    wire [11:0] held = {buttons[3], enter_key, down_key, up_key, row_key, swap_key, esc_key,
                        r_key | buttons[4], flip_key, space_key | buttons[2],
                        right_key | buttons[1], left_key | buttons[0]};

    // 游戏状态机仅在每帧结束的 frame_tick 脉冲(约 72 Hz)时采样按键。
    // 为防止两帧之间短按丢失、同时避免长按被重复触发：
    //   - held & ~previous 捕获 50 MHz 域的上升沿；
    //   - pending 将上升沿保留到下一个 frame_tick 到来并随即清零。
    reg [11:0] previous, pending;
    wire [11:0] press = pending | (held & ~previous);
    always @(posedge pclk) begin
        if (!reset_n) begin
            previous <= 0;
            pending <= 0;
        end else begin
            previous <= held;
            pending <= frame_tick ? 12'd0 : press;
        end
    end

    // -------------------------------------------------------------------------
    // 3. 核心游戏逻辑与渲染/音效连接
    // -------------------------------------------------------------------------
    wire [167:0] board;
    wire [55:0] flash_mask;
    wire [2:0] column;
    wire [2:0] piece, next_piece;
    wire [2:0] charges;
    wire [11:0] score, best, scene_rgb;
    wire entering;
    wire [55:0] moving;
    wire [2:0] motion_step;
    wire [3:0] clear_step;
    wire [4:0] chain;
    stack_game game (
        .clk(pclk), .rstn(reset_n), .frame_tick(frame_tick),
        .left_press(press[0]), .right_press(press[1]), .drop_press(press[2] || ((press[10] || press[11]) && (menu || game_over))),
        .swap_press(press[6]), .row_press(press[7]), .up_press(press[8]), .down_press(press[9]),
        .flip_press(press[3] || press[11]), .new_press(press[4]), .menu_press(press[5]), .board(board),
        .flash_mask(flash_mask), .column(column), .piece(piece), .next_piece(next_piece),
        .charges(charges), .upward(upward), .score(score), .best(best),
        .entering(entering), .moving(moving), .motion_step(motion_step),
        .selecting(selecting), .picked(picked), .cursor_row(cursor_row), .first_cell(first_cell),
        .clear_step(clear_step), .chain(chain),
        .menu(menu), .ready(ready), .game_over(game_over), .blocked(blocked)
    );
    stack_video video (
        .pclk(pclk),
        .x(x), .y(y), .board(board), .flash_mask(flash_mask), .column(column),
        .piece(piece), .next_piece(next_piece), .charges(charges), .upward(upward),
        .entering(entering), .moving(moving), .motion_step(motion_step),
        .selecting(selecting), .picked(picked), .cursor_row(cursor_row), .first_cell(first_cell),
        .clear_step(clear_step), .chain(chain),
        .score(score), .best(best), .menu(menu), .ready(ready), .game_over(game_over),
        .blocked(blocked), .pixel_rgb(scene_rgb)
    );

    // -------------------------------------------------------------------------
    // 4. 音效 PWM 合成与板级输出接口
    // -------------------------------------------------------------------------
    wire pwm;
    stack_sound sound (
        .pclk(pclk), .rstn(reset_n), .menu(menu), .game_over(game_over),
        .ready(ready), .entering(entering), .upward(upward), .selecting(selecting),
        .picked(picked), .clearing(|flash_mask), .chain(chain),
        .restart(frame_tick && press[4] && !press[5]), .pwm(pwm)
    );
    // Nexys A7 的 J8 音频口在 A11 引脚有板载外部上拉电阻，采用开漏输出：
    // 高电平释放为高阻态(1'bz)，低电平拉低(1'b0)。
    // J8 has an external pull-up on A11. Drive low or release the pin.
    assign aud_pwm = pwm ? 1'bz : 1'b0;
    assign aud_sd = reset_n;

    // 消隐区强制输出纯黑，防止同步期干扰显示器黑电平参考
    assign {red, green, blue} = visible ? scene_rgb : 12'h000;
    // LD2: 越界结束, LD1: 能量>=5(可发动重力翻转), LD0: 吸顶状态
    assign led = {game_over, (charges >= 5), upward};
endmodule
