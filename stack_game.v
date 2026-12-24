// =============================================================================
// 核心游戏逻辑：stack_game
// 棋盘规格：8 列 x 7 行 = 56 格；每格 3 bit（0=空，1~5=五种山团团），共 168 bit。
// 格索引 I = 8*r + c：0 为左上角（第 0 行第 0 列），55 为右下角（第 6 行第 7 列）。
// 主流程：TITLE -> AIM -> (ENTRY ->) SETTLE -> CHECK -> (FLASH -> COUNT -> SETTLE)
// 技能分支：AIM <-> PICK_FIRST -> PICK_SECOND -> CHECK（换位）
//          AIM -> SETTLE(upward=1，吸顶) / AIM -> FLASH(清底行)
// =============================================================================
// One cell is three bits. Cell 0 is the top left, cell 55 the bottom right.
module stack_game (
    input clk, rstn, frame_tick,
    input left_press, right_press, drop_press, flip_press, new_press, menu_press,
    input swap_press, row_press, up_press, down_press,
    output reg [167:0] board,        // 56 格棋盘状态（3 bit/格，小端索引）
    output reg [55:0] flash_mask,    // 待消除格子的位掩码，在 FLASH/COUNT 阶段有效
    output reg [2:0] column,         // 当前选中列（0~7，供投放或换位光标使用）
    output reg [2:0] piece, next_piece, // 当前待投放角色与右侧 NEXT 预览角色
    output selecting, picked,        // 换位技能状态：正在选格 / 已选定第一格
    output reg [2:0] cursor_row,     // 换位光标所在行（0~6）
    output reg [5:0] first_cell,     // 换位时记下的第一个格子索引（0~55）
    output reg [2:0] charges,        // 技能能量点数（0~7）
    output reg upward,               // 1 表示处于重力翻转（吸顶）阶段
    output reg [11:0] score, best,   // 当前分数与最高分（3 位十进制 BCD 码，000~999）
    output menu, ready, game_over, blocked, entering,
    output reg [55:0] moving,        // 当前正在平移/下落/上浮动画中的格子掩码
    output reg [2:0] motion_step,    // 格内动画步进计数（下落 0~3，吸顶 0~7）
    output [3:0] clear_step,         // 消除动画进度（0~15），供渲染层点阵擦除使用
    output reg [4:0] chain           // 当前连锁轮次（>=2 时显示 Combo）
);
    // 状态机编码：
    //   TITLE(0) 标题页；AIM(1) 等待操作；SETTLE(2) 方块按重力整体移动；
    //   CHECK(3) 横向三连检测；FLASH(4) 16 帧消除擦除动画；COUNT(5) 逐格清零并计分；
    //   OVER(6) 越界结束；ENTRY(7) 新块落入第 0 行；PICK_FIRST(8)/PICK_SECOND(9) 换位选格
    localparam TITLE = 0, AIM = 1, SETTLE = 2, CHECK = 3,
               FLASH = 4, COUNT = 5, OVER = 6, ENTRY = 7, PICK_FIRST = 8, PICK_SECOND = 9;
    reg [3:0] state;
    wire [5:0] cursor = {cursor_row,column};
    assign picked = state == PICK_SECOND;
    assign selecting = state == PICK_FIRST || picked;
    reg [3:0] delay_frames;          // 消除动画倒计时，或吸顶结算完后的短暂停顿帧数
    reg [5:0] count_index;           // COUNT 阶段逐格扫描棋盘的下标（0~55）
    reg [15:0] random_bits;
    wire [55:0] occupied, matches, can_move, gap_above, gap_below;
    reg [5:0] banner_frames;         // Combo 提示横幅在 AIM 状态保留的帧数
    // The renderer uses eight frames up and four frames down per cell.
    wire [2:0] last_motion_step = upward ? 3'd7 : 3'd3;
    assign entering = state == ENTRY;
    assign clear_step = state == COUNT ? 4'd15 : 4'd15 - delay_frames;
    wire [167:0] shifted;

    assign menu = state == TITLE;
    assign ready = state == AIM;
    assign game_over = state == OVER;
    // All player drops enter from the ceiling. Row 0 is still inside the bay.
    wire [5:0] entry = {3'd0, column}; // 当前选中列顶部第 0 行格位，用于入场与满列判定
    assign blocked = occupied[entry];

    // 16-bit 自由运行 LFSR 伪随机数发生器（每拍移位，通过玩家操作时机采样随机性）
    // A free-running shift register samples the timing of each player's moves.
    always @(posedge clk) begin
        if (!rstn)
            random_bits <= 16'hACE1;
        else
            random_bits <= {random_bits[14:0], random_bits[15] ^ random_bits[13]
                                             ^ random_bits[12] ^ random_bits[10]};
    end
    // 将 8-bit 随机数近似均匀划分为 5 个区间，映射为 5 种角色编号(1~5)
    function [2:0] color_from_byte;
        input [7:0] value;
        begin
            if (value < 8'd51) color_from_byte = 3'd1;
            else if (value < 8'd102) color_from_byte = 3'd2;
            else if (value < 8'd153) color_from_byte = 3'd3;
            else if (value < 8'd204) color_from_byte = 3'd4;
            else color_from_byte = 3'd5;
        end
    endfunction

    // -------------------------------------------------------------------------
    // 组合逻辑网络：横向三连匹配检测 & 重力单步位移计算
    // 1) triples[9:0] 两端各留 2 bit 哨兵 0，避免行首/行尾跨行回绕；
    //    triples[c+2] 为 1 表示从 (r, c) 起连续 3 格同色，4/5 连由重叠三连自然覆盖。
    // 2) gap_above/gap_below 沿列递推前方是否存在空位，整列紧邻块同步移动一格。
    // -------------------------------------------------------------------------
    // Each row is independent when searching for horizontal runs.
    // A run of four or more consists of overlapping triples.
    genvar r, c;
    generate
        for (r = 0; r < 7; r = r + 1) begin : rows
            wire [9:0] triples;
            assign triples[1:0] = 0;
            assign triples[9:8] = 0;
            for (c = 0; c < 8; c = c + 1) begin : columns
                localparam I = 8*r+c;
                wire [2:0] here = board[3*I +: 3];
                assign occupied[I] = |here;
                if (c < 6) begin
                    assign triples[c+2] = occupied[I] &&
                        here == board[3*(I+1) +: 3] && here == board[3*(I+2) +: 3];
                end
                // 只要当前格属于任意一组连续三连（左、中、右起点之一）即标记消除
                assign matches[I] = |triples[c +: 3];

                // All cells take one step simultaneously. A solid wall counts
                // as occupied, so a piece can never leave the board.
                wire [2:0] above, below;
                if (r == 0) assign above = 0;
                else assign above = board[3*(I-8) +: 3];
                if (r == 6) assign below = 0;
                else assign below = board[3*(I+8) +: 3];
                // A packed group moves together if there is space ahead of it.
                if (r == 0) assign gap_above[I] = 0;
                else assign gap_above[I] = above == 0 || gap_above[I-8];
                if (r == 6) assign gap_below[I] = 0;
                else assign gap_below[I] = below == 0 || gap_below[I+8];
                assign can_move[I] = occupied[I] && (upward ? gap_above[I] : gap_below[I]);
                wire arrives;
                if (r == 0) assign arrives = upward && can_move[I+8];
                else if (r == 6) assign arrives = !upward && can_move[I-8];
                else assign arrives = upward ? can_move[I+8] : can_move[I-8];
                assign shifted[3*I +: 3] = arrives ? (upward ? below : above) :
                                            (can_move[I] ? 3'd0 : here);
            end
        end
    endgenerate

    // -------------------------------------------------------------------------
    // 主状态机：
    //   - 全局复位、Esc 回标题、R/空格重开；
    //   - COUNT 状态在消隐期内连续 56 个 pclk 完成棋盘清零与 BCD 加分；
    //   - 其余游戏流程仅在 frame_tick(约 72 Hz)时推进，保证动画速度固定。
    // -------------------------------------------------------------------------
    always @(posedge clk) begin
        if (!rstn) begin
            cursor_row <= 6;
            first_cell <= 0;
            moving <= 0;
            motion_step <= 0;
            chain <= 0;
            banner_frames <= 0;
            state <= TITLE;
            board <= 0;
            flash_mask <= 0;
            column <= 3;
            piece <= 1;
            next_piece <= 2;
            charges <= 0;
            upward <= 0;
            score <= 0;
            best <= 0;
            delay_frames <= 0;
            count_index <= 0;
        end else if (frame_tick && menu_press) begin
            // Esc 返回主菜单，清零当前局并保留最高分 best
            moving <= 0;
            motion_step <= 0;
            chain <= 0;
            banner_frames <= 0;
            state <= TITLE;
            board <= 0;
            flash_mask <= 0;
            charges <= 0;
            upward <= 0;
            if (score > best) best <= score;
            score <= 0;
        end else if (frame_tick && (new_press ||
                     ((menu || game_over) && drop_press))) begin
            // Restart keeps the best score until the board is reset.
            moving <= 0;
            motion_step <= 0;
            chain <= 0;
            banner_frames <= 0;
            state <= AIM;
            board <= 0;
            flash_mask <= 0;
            column <= 3;
            piece <= color_from_byte(random_bits[7:0]);
            next_piece <= color_from_byte(random_bits[15:8]);
            charges <= 0;
            upward <= 0;
            score <= 0;
            delay_frames <= 0;
        end else if (state == COUNT) begin
            // 利用场消隐期在 56 个像素时钟内逐格清零并完成 BCD 加分，不占用可见帧时间
            // 56 pixel clocks inside vertical blanking: one point per marked cell.
            if (flash_mask[count_index]) begin
                board[3*count_index +: 3] <= 0;
                if (score != 12'h999) begin
                    if (score[3:0] != 9)
                        score[3:0] <= score[3:0] + 1'b1;
                    else begin
                        score[3:0] <= 0;
                        if (score[7:4] != 9)
                            score[7:4] <= score[7:4] + 1'b1;
                        else begin
                            score[7:4] <= 0;
                            score[11:8] <= score[11:8] + 1'b1;
                        end
                    end
                end
            end
            if (count_index == 55) begin
                state <= SETTLE;
                flash_mask <= 0;
                delay_frames <= 0;
            end else count_index <= count_index + 1'b1;
        end else begin
            if (score > best) best <= score;
            if (frame_tick) begin
                case (state)
                    AIM: begin
                        if (banner_frames != 0) banner_frames <= banner_frames - 1'b1;
                        else chain <= 0;
                        // 技能优先级：换位(3点) -> 清底行(7点且底行非空) -> 重力翻转(5点) -> 投放
                        if (swap_press && charges >= 3) begin
                            cursor_row <= 6;
                            state <= PICK_FIRST;
                        end else if (row_press && charges == 7 && (|occupied[55:48])) begin
                            // 清底行仅按块计分（chain=0 识别为直接清行），不回复能量也不计 Combo
                            // Direct removal scores per tile. Only natural matches earn energy.
                            flash_mask <= {occupied[55:48],48'd0};
                            charges <= 0;
                            chain <= 0;
                            delay_frames <= 15;
                            state <= FLASH;
                        end else if (flip_press && charges >= 5) begin
                            chain <= 0;
                            upward <= 1;
                            charges <= charges - 3'd5;
                            delay_frames <= 0;
                            state <= SETTLE;
                        end else if (drop_press && blocked) begin
                            chain <= 0;
                            state <= OVER; // 第 0 行已满仍继续向该列投放，判定越界结束
                        end else if (drop_press) begin
                            chain <= 0;
                            motion_step <= 1;
                            state <= ENTRY;
                        end else if (left_press && !right_press && column != 0)
                            column <= column - 1'b1;
                        else if (right_press && !left_press && column != 7)
                            column <= column + 1'b1;
                    end
                    PICK_FIRST, PICK_SECOND: begin
                        // 换位光标选格：按 1 取消不扣费；两次选定不同非空格后立即交换并进入 CHECK
                        if (swap_press) state <= AIM; // Cancel before spending.
                        else if (drop_press && occupied[cursor]) begin
                            if (!picked) begin
                                first_cell <= cursor;
                                state <= PICK_SECOND;
                            end else if (cursor != first_cell) begin
                                board[3*first_cell +: 3] <= board[3*cursor +: 3];
                                board[3*cursor +: 3] <= board[3*first_cell +: 3];
                                charges <= charges - 3'd3;
                                chain <= 0;
                                state <= CHECK;
                            end
                        end else if (left_press && column != 0) column <= column - 1'b1;
                        else if (right_press && column != 7) column <= column + 1'b1;
                        else if (up_press && cursor_row != 0) cursor_row <= cursor_row - 1'b1;
                        else if (down_press && cursor_row != 6) cursor_row <= cursor_row + 1'b1;
                    end
                    ENTRY: begin
                        // 新方块从棋盘上方滑入第 0 行（4 帧完成），落入后交由 SETTLE 继续下落
                        if (motion_step == last_motion_step) begin
                            board[3*entry +: 3] <= piece;
                            piece <= next_piece;
                            next_piece <= color_from_byte(random_bits[7:0]);
                            motion_step <= 0;
                            delay_frames <= 0;
                            state <= SETTLE;
                        end else motion_step <= motion_step + 1'b1;
                    end
                    SETTLE: begin
                        // 按重力方向推进动画；每走满一格将 shifted 写回 board，全部落稳后进入 CHECK
                        if (delay_frames != 0)
                            delay_frames <= delay_frames - 1'b1;
                        else if (motion_step == last_motion_step) begin
                            board <= shifted;
                            moving <= 0;
                            motion_step <= 0;
                        end else if (|can_move) begin
                            moving <= can_move;
                            motion_step <= motion_step + 1'b1;
                        end else state <= CHECK;
                    end
                    CHECK: begin
                        // 结算一次消除轮次：无论本轮同时消掉几组，只加 1 点能量、chain 加 1
                        if (|matches) begin
                            chain <= chain + 1'b1;
                            banner_frames <= 48;
                            flash_mask <= matches;
                            // One simultaneous clear is one charge, including a chain wave.
                            if (charges < 7) charges <= charges + 1'b1;
                            delay_frames <= 15;
                            state <= FLASH;
                        end else if (upward) begin
                            // 吸顶阶段在顶部已无更多消除，短暂停顿 8 帧后恢复向下重力回落
                            // The ceiling is settled. Return the remaining blocks together.
                            upward <= 0;
                            delay_frames <= 8;
                            state <= SETTLE;
                        end else state <= AIM;
                    end
                    FLASH: begin
                        // 等待 16 帧点阵擦除动画播放完毕，再进入 COUNT 清格计分
                        if (delay_frames == 0) begin
                            count_index <= 0;
                            state <= COUNT;
                        end else delay_frames <= delay_frames - 1'b1;
                    end
                    default: ;   // Title and game-over screens wait for a key.
                endcase
            end
        end
    end
endmodule
