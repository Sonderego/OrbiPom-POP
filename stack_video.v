// =============================================================================
// 实时像素渲染器：stack_video
// 功能：根据当前 VGA 扫描坐标 (x, y) 实时绘制 800x600 游戏画面。
// 时序对齐：输出 pixel_rgb 经 1 拍 pclk 寄存（与 BRAM 同步读延迟一致），
//          正好与 vga_media_scan 延迟 1 拍后的 visible/hs/vs 对齐。
// 画面分区：
//   - 棋盘区：x=[32, 544), y=[96, 544)，8 列 x 7 行，每格 64x64 像素；
//   - 入场区：x=[32, 544), y=[32, 96)，展示待投下的当前山团团；
//   - 主菜单画廊：x=[128, 448), y=[256, 320)，居中并列展示 5 种山团团；
//   - 右侧信息栏：x=[564, 772)，含 NEXT 预览、SCORE/BEST、7 格能量条与 3 张技能卡。
// =============================================================================
// Pixel coordinates are from the 800 x 600 VGA scan. Each cell is 64 x 64.
module stack_video (
    input pclk, input [9:0] x, y, input [167:0] board, input [55:0] flash_mask,
    input [2:0] column, input [2:0] piece, next_piece, input [2:0] charges,
    input upward, input [11:0] score, best,
    input menu, ready, game_over, blocked, entering,
    input [55:0] moving, input [2:0] motion_step, input [3:0] clear_step,
    input selecting, picked, input [2:0] cursor_row, input [5:0] first_cell,
    input [4:0] chain, output [11:0] pixel_rgb
);
    // 1. 屏幕区域划分与格内局部坐标 (u, v) 计算
    // Equal 28-pixel outer margins, with a 16-pixel gutter beside the grid.
    wire board_lane = x >= 32 && x < 544;
    wire panel = x >= 564 && x < 772;
    wire in_board = board_lane && y >= 96 && y < 544;
    wire [9:0] board_x = x - 10'd32;
    wire [2:0] col = board_x[8:6];
    wire [9:0] board_y = y - 10'd96;
    wire [2:0] row = board_y[8:6];
    wire [5:0] index = {row,col};
    wire [9:0] preview_x = x - 10'd636;
    wire [9:0] preview_y = y - 10'd84;
    wire preview = preview_x < 64 && preview_y < 64;
    wire selected_col = board_lane && col == column;
    // 平滑位移偏移量：吸顶时每格 8 帧（每帧 8 px），下落时每格 4 帧（每帧 16 px）
    wire [5:0] offset = upward ? {motion_step,3'b000} : {motion_step[1:0],4'b0000};
    wire [8:0] entry_top = 9'd32 + (entering ? offset : 6'd0);
    wire incoming = (ready || entering) && selected_col &&
                    y >= entry_top && y < entry_top + 10'd64;
    // 主菜单 5 角色展示栏：5 * 64 = 320 px，居中于弹窗 [64, 512) 内部
    wire [9:0] gallery_x = x - 10'd128;
    wire gallery = menu && gallery_x < 10'd320 && y >= 256 && y < 320;
    wire [2:0] gallery_id = gallery_x[8:6] + 3'd1;
    // The low six bits give local coordinates inside a 64-pixel sprite.
    wire [5:0] u = preview ? preview_x[5:0] : gallery ? gallery_x[5:0] : board_x[5:0];
    wire [5:0] v = preview ? preview_y[5:0] : gallery ? y[5:0] : board_y[5:0];
    // 2. 逆向纹理采样：根据当前像素反推运动中的方块来源格及其贴图行号 texture_v。
    //    source_v[6]=1 表示偏移跨过了 64 px 网格边界，需要从上/下相邻格 neighbor 取图。
    // Trace the screen pixel back to its source cell and texture row.
    // Bit 6 indicates that the lookup crossed a 64-pixel cell boundary.
    wire [6:0] source_v = upward ? {1'b0,v} + offset : {1'b0,v} - offset;
    wire [5:0] neighbor = upward ? index + 6'd8 : index - 6'd8;
    wire neighbor_exists = upward ? row < 6 : row != 0;
    wire from_neighbor = source_v[6] && neighbor_exists && moving[neighbor];
    wire from_here = !source_v[6] && moving[index];
    wire [2:0] here = board[3*index +: 3];
    wire [2:0] board_tile = from_neighbor ? board[3*neighbor +: 3] :
                            (from_here || !moving[index] ? here : 3'd0);
    wire [2:0] tile = incoming ? piece : preview ? next_piece : gallery ? gallery_id :
                      (in_board ? board_tile : 3'd0);
    wire [5:0] texture_v = incoming && entering ? v - offset :
                           in_board && (from_here || from_neighbor) ? source_v[5:0] : v;
    // 3. 贴图同步块 ROM：5 张 64x64 RGB444 贴图 = 20480 像素，skin(0~4) 为 3 bit 索引
    // One 64 x 64 RGB444 texture per OrbiPom, in a synchronous block ROM.
    (* rom_style = "block" *) reg [11:0] textures [0:20479];
    initial $readmemh("stack_sprites.mem", textures);
    wire [2:0] skin = tile != 0 ? tile - 3'd1 : 3'd0;
    reg [11:0] texture_pixel, base_pixel, rgb;
    reg show_texture;
    // 4. 文字行选择器：按 (x, y) 选出当前 16 字符行缓冲 line、行内偏移 local_x 与字号(2x/4x)
    // Select a line of text, then one character and one dot of its glyph.
    reg [127:0] line;
    reg [9:0] local_x;
    reg large_text;
    wire overlay_box = x >= 64 && x < 512 && y >= 192 && y < 384;
    wire overlay = (menu || game_over) && overlay_box;
    wire [7:0] score_h = 8'd48 + score[11:8], best_h = 8'd48 + best[11:8];
    wire [7:0] score_t = 8'd48 + score[7:4], best_t = 8'd48 + best[7:4];
    wire [7:0] score_u = 8'd48 + score[3:0], best_u = 8'd48 + best[3:0];
    // At most 18 natural clear waves fit in a board of 56 pieces.
    wire [7:0] chain_digit = chain >= 10 ? 8'd38 + chain : 8'd48 + chain;
    always @* begin
        line = 0;
        local_x = 0;
        large_text = 0;
        if (x >= 28 && x < 412 && y < 36) begin
            line = "OrbiPom!POP!    ";
            local_x = x - 28;
            large_text = 1;
        end else if (overlay) begin
            if (menu && x >= 212 && x < 372 && y >= 224 && y < 240) begin
                local_x = x - 212;
                line = "3 IN A ROW      ";
            end else if (game_over && x >= 168 && x < 424 && y >= 256 && y < 288) begin
                local_x = x - 168;
                large_text = 1;
                line = "OVERFLOW        ";
            end else if (x >= 180 && x < 404 && y >= 336 && y < 352) begin
                local_x = x - 180;
                line = menu ? "SPACE TO START  " : "SPACE TO RETRY  ";
            end
        end else if (panel && x >= 584) begin
            local_x = x - 584;
            case (y[9:4])
                4: begin
                    if (x >= 638) begin
                        local_x = x - 638;
                        line = "NEXT            ";
                    end
                end
                12: line = {"SCORE   ",score_h,score_t,score_u,40'd0};
                14: line = {"BEST    ",best_h,best_t,best_u,40'd0};
                18: line = {"ENERGY  ",(8'd48 + {5'd0,charges}),"/7",40'd0};
                23: line = "1  SWAP   3     ";
                27: line = "2  FLIP   5     ";
                31: line = "3  ROW    7     ";
                default: ;
            endcase
        end else if (y >= 552 && y < 568 && x >= 32 && x < 288) begin
            local_x = x - 32;
            if (game_over) line = "OVERFLOW        ";
            else if (menu) line = "MATCH 3 ACROSS  ";
            else if (selecting) line = picked ? "PICK SECOND     " : "PICK FIRST      ";
            else if (upward) line = "PULL UP         ";
            else if (ready) line = blocked ? "COLUMN FULL     " : "CHOOSE COLUMN   ";
        end
        if (chain >= 2 && !menu && !game_over && y >= 552 && y < 568 &&
            x >= 400 && x < 544) begin
            local_x = chain >= 10 ? x - 400 : x - 416;
            line = chain >= 10 ? {"1",chain_digit," Combo!",56'd0} :
                                 {chain_digit," Combo!",64'd0};
        end
        if (!menu && x >= 650 && x < 772 && y >= 10 && y < 26) begin
            local_x = x - 650;
            line = "ESC MENU        ";
        end
        if (y >= 578 && y < 594) begin
            large_text = 0;
            line = 0;
            if (x >= 28 && x < 204) begin local_x = x-28; line = selecting ? "ARROWS MOVE     " : "AD MOVE         "; end
            if (x >= 230 && x < 414) begin local_x = x-230; line = selecting ? "SPACE PICK      " : "SPACE DROP      "; end
            if (x >= 430 && x < 618) begin local_x = x-430; line = selecting ? "1 CANCEL        " : "123 SKILLS      "; end
            if (x >= 634 && x < 772) begin local_x = x-634; line = "R RESTART       "; end
        end
    end
    // 5. 字符点阵查询：每个字形 5x7 点阵，普通文字按 2x 放大(16x16 占位)，大标题按 4x 放大(32x32 占位)
    wire [3:0] char_index = large_text ? local_x[8:5] : local_x[7:4];
    wire [7:0] character = line[(15-char_index)*8 +: 8];
    wire ink;
    wire [9:0] glyph_y = y < 36 ? (large_text ? y - 10'd4 : y - 10'd10) :
                          y >= 578 ? y - 10'd2 : y >= 552 ? y - 10'd8 : y;
    stack_font font(character, large_text ? local_x[4:2] : local_x[3:1],
                              large_text ? glyph_y[4:2] : glyph_y[3:1], ink);
    // 6. 消除特效与 UI 组件高亮掩码
    //    tile_face 保留四周 5 px 透明边框；dot_order 利用 4x4 拜耳有序抖动分 16 帧溶解贴图
    // Each tile has the same cream backing. The lane and charge meter use mint.
    wire tile_face = tile != 0 && u >= 5 && u < 59 && texture_v >= 5 && texture_v < 59;
    wire marked = in_board && flash_mask[index];
    // A repeating 4 x 4 dot pattern removes a few more pixels on each frame.
    wire [3:0] dot_order = {u[0] ^ v[0],v[0],u[1] ^ v[1],v[1]};
    wire dissolved = marked && (clear_step == 15 || dot_order < clear_step);
    wire rim = marked && clear_step < 4 && (u < 8 || u >= 56 || v < 8 || v >= 56);
    wire [6:0] meter, filled;
    genvar segment;
    generate for (segment=0; segment<7; segment=segment+1) begin : energy_bar
        assign meter[segment] = x >= 586+24*segment && x < 606+24*segment;
        assign filled[segment] = meter[segment] && charges > segment;
    end endgenerate
    wire swap_card = y >= 352 && y < 400;
    wire flip_card = y >= 416 && y < 464;
    wire row_card = y >= 480 && y < 528;
    wire skill = panel && (swap_card || flip_card || row_card);
    // The three skill keys share the same offset in each 64-pixel band.
    wire [5:0] key_y = y[5:0] - 6'd42;
    wire keycap = skill && x >= 576 && x < 604 && key_y < 28;
    wire affordable = (swap_card && charges >= 3) || (flip_card && charges >= 5) ||
                      (row_card && charges == 7);
    wire cursor_edge = u < 4 || u >= 60 || v < 4 || v >= 60;
    wire first_edge = u == 5 || u == 58 || v == 5 || v == 58;
    wire cursor_mark = in_board && selecting && col == column && row == cursor_row && cursor_edge;
    wire first_mark = in_board && selecting && picked && index == first_cell && first_edge;

    // 7. 分层合成纯色背景层 rgb（从底层背景到顶层文字逐层覆盖）
    always @* begin
        rgb = 12'h213;
        if (y < 34 || y >= 572) rgb = 12'h324;
        if (panel && ((y >= 48 && y < 160) || (y >= 172 && y < 252) ||
                      (y >= 264 && y < 548))) rgb = 12'h435;
        if (x >= 584 && x < 752 && y >= 214 && y < 216) rgb = 12'h657;
        if (skill && x >= 572 && x < 764)
            rgb = affordable ? 12'h365 : 12'h324;
        if (keycap) rgb = affordable ? 12'hAFC : 12'h757;
        if (x >= 28 && x < 548 && y >= 92 && y < 548) rgb = 12'h958;
        if (in_board) begin
            rgb = (col[0] ^ row[0]) ? 12'h435 : 12'h434;
            if (ready && selected_col) rgb = 12'h465;
            if (u == 0 || v == 0) rgb = 12'h646;
        end
        if (incoming && ready && v >= 60 && u >= 8 && u < 56)
            rgb = blocked ? 12'hF87 : 12'hBEB;
        if (y >= 320 && y < 334 && (|meter)) rgb = (|filled) ? 12'hBEB : 12'h657;
        if (cursor_mark) rgb = 12'h9FE;
        if (first_mark) rgb = 12'hFC7;
        if (overlay) begin
            rgb = 12'h435;
            if (y < 196 || y >= 380 || x < 68 || x >= 508) rgb = 12'hC9A;
            if (x >= 164 && x < 412 && y >= 328 && y < 360) rgb = 12'h654;
        end
        if (rim && !dissolved && tile_face && !overlay) rgb = 12'hFED;
        if (ink) begin
            rgb = 12'hFED;
            if ((large_text && y < 36 && x >= 284) ||
                (panel && (y[9:4] == 4 || y[9:4] == 18))) rgb = 12'hBEB;
            if (panel && (y[9:4] == 12 || y[9:4] == 14) && x < 710) rgb = 12'hDBD;
            if (skill && affordable && x < 604) rgb = 12'h234;
            if (skill && x >= 740) rgb = affordable ? 12'hAFC : 12'hDBD;
            if (chain >= 2 && y >= 552 && y < 568 && x >= 400) rgb = 12'hFD8;
        end
    end
    // 8. 贴图优先选择与 1 拍寄存输出（与 BRAM 同步读同时到达输出端）
    wire use_texture = tile_face && !cursor_mark && !first_mark && (!overlay || gallery) && !ink && !rim && !dissolved;
    always @(posedge pclk) begin
        texture_pixel <= textures[{skin,texture_v,u}];
        base_pixel <= rgb;
        show_texture <= use_texture;
    end
    assign pixel_rgb = show_texture ? texture_pixel : base_pixel;
endmodule
