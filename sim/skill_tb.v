// =============================================================================
// 核心逻辑仿真平台：skill_tb
// 覆盖测试：能量上限、不足扣费拦截、吸顶无消回落、吸顶+落回连锁、7 格满列与越界、
//          中途 Esc 保留最高分、同轮双消单充、三连击、仅横消/T型/纵排不消、换位、清底行、
//          行首行尾防回绕、5 种方块随机映射及第 5 种方块消除。
// =============================================================================
`timescale 1ns/1ps
module skill_tb;
    reg clk=0, rstn=0, frame_tick=0;
    reg drop_press=0, flip_press=0, new_press=0;
    reg menu_press=0, swap_press=0, row_press=0, up_press=0, down_press=0, right_press=0, left_press=0;
    wire [167:0] board;
    wire [2:0] charges;
    wire [11:0] score;
    wire ready, over, upward, blocked;
    stack_game game(.clk(clk), .rstn(rstn), .frame_tick(frame_tick),
        .swap_press(swap_press), .up_press(up_press), .down_press(down_press), .row_press(row_press),
        .left_press(left_press), .right_press(right_press), .drop_press(drop_press), .menu_press(menu_press),
        .flip_press(flip_press), .new_press(new_press), .board(board),
        .charges(charges), .score(score), .ready(ready), .game_over(over),
        .upward(upward), .blocked(blocked));
    always #5 clk = ~clk;
    // 发送一拍 frame_tick 并预留 64 个时钟，保证 COUNT(56 拍) 在单帧内完成
    task frame;
        begin
            frame_tick=1; @(negedge clk); frame_tick=0;
            repeat (64) @(negedge clk);
        end
    endtask
    // 持续推进帧直到棋盘彻底稳定回到 AIM 状态且重力朝下
    task settle;
        integer frames;
        begin
            frames=0;
            while (!ready && !over && frames<500) begin frame; frames=frames+1; end
            if (ready !== 1 || upward !== 0) $fatal(1,"did not return to floor");
        end
    endtask
    // 直接指定列与角色颜色投放一枚方块并等待落稳
    task drop_at;
        input [2:0] col;
        input [2:0] color;
        begin
            game.column=col; game.piece=color; drop_press=1;
            frame; drop_press=0; settle;
        end
    endtask
    task flip;
        begin flip_press=1; frame; flip_press=0; end
    endtask
    integer i;
    reg [167:0] saved;
    initial begin
        // 1. 开局初始化、连续 8 轮独立三消验证充能上限(7)与能量不足拦截
        repeat(2) @(negedge clk); rstn=1; new_press=1; frame; new_press=0;
        if (charges!==0) $fatal(1,"initial charge");
        // Eight separate triples. The eighth tests the cap.
        for(i=0;i<8;i=i+1) begin
            drop_at(0,4); drop_at(1,4); drop_at(2,4);
            if (game.chain !== 1) $fatal(1,"independent clear counted as a chain");
            if (charges !== (i>=6 ? 7 : i+1)) $fatal(1,"charge per wave");
            if (i<4) begin
                flip;
                if (!ready || upward || charges!==i+1) $fatal(1,"undercharged flip");
            end
        end
        // 2. 吸顶(5 点)但顶部无匹配：保持列内上下顺序原样落回
        drop_at(3,1); drop_at(3,2); saved=board;
        flip;
        if (!upward || charges!==2) $fatal(1,"skill cost");
        repeat(40) frame;
        if(board[11:9]!==2 || board[35:33]!==1) $fatal(1,"ceiling order");
        settle;
        if(board!==saved || score!==12'h024 || charges!==2) $fatal(1,"no-match return");
        // 3. 吸顶四连消 + 落回底部三连消(2 Combo)及横幅自动过期
        // Fixture: four blocks clear at the ceiling; then three clear at the floor.
        game.board=168'h0034ca00265200008b000040000000000000000000; game.charges=5;
        flip; settle;
        if(board!==168'h00204a00004b000000000000000000000000000000 || score!==12'h031 || charges!==2 || game.chain!==2)
            $fatal(1,"ceiling/floor chain");
        repeat(50) frame;
        if(game.chain!==0) $fatal(1,"chain banner did not expire");
        // 4. 第 7 块满列合法、第 8 块越界结束、Esc 保留最高分、消除中途按 Esc 安全复位
        new_press=1; frame; new_press=0;
        for(i=0;i<7;i=i+1) drop_at(4,1+i%2);
        if(!blocked || over) $fatal(1,"seventh block is legal");
        drop_at(5,1);
        game.column=4; saved=board; drop_press=1; frame; drop_press=0;
        if(!over || board!==saved) $fatal(1,"eighth block overflow");
        menu_press=1; frame; menu_press=0;
        if(!game.menu || game.best!==12'h031) $fatal(1,"Esc from overflow");
        drop_press=1; frame; drop_press=0;
        if(!ready || board!==0 || charges!==0) $fatal(1,"restart");
        drop_at(0,4); drop_at(1,4);
        game.column=2; game.piece=4; drop_press=1; frame; drop_press=0;
        for(i=0; i<80 && !game.flash_mask; i=i+1) frame;
        if (!game.flash_mask) $fatal(1,"expected flash");
        menu_press=1; new_press=1; frame; menu_press=0; new_press=0;
        if(!game.menu || board!==0 || game.flash_mask!==0 || score!==0 ||
           game.best!==12'h031) $fatal(1,"Esc during clear");
        // 5. 同轮同时消两组只充 1 点且 chain=1；连续 3 波触发 3 Combo
        new_press=1; frame; new_press=0;
        // Two triples form on the ceiling together: six points, one wave.
        game.board=168'h0a2061010008000000000000000000000000000000; game.charges=5;
        flip; settle;
        if (game.chain!==1 || score!==6 || charges!==1) $fatal(1,"simultaneous triples");
        new_press=1; frame; new_press=0;
        game.board=168'h0d271909a8a40cb4a1098310060600000000000000; game.charges=5;
        flip; settle;
        if (game.chain!==3 || score!==9 || board!==168'h0d269909b2110c8600098000060000000000000000)
            $fatal(1,"three consecutive waves");
        // 6. 仅横向消除规则：T 型只消横向、纵向同色三块不消
        new_press=1; frame; new_press=0;
        // T-shape: only the horizontal triple clears; the vertical pieces drop down.
        game.board[3*51 +: 3]=1; game.board[3*50 +: 3]=1; game.board[3*52 +: 3]=1;
        game.board[3*43 +: 3]=1; game.board[3*35 +: 3]=1;
        game.state=3; frame; settle;
        if(board!==((168'd1 << (3*51)) | (168'd1 << (3*43))) || score!==12'h003 || charges!==1 || game.chain!==1)
            $fatal(1,"T-shape horizontal only");
        // Three identical pieces stacked vertically must not clear.
        new_press=1; frame; new_press=0;
        drop_at(7,3); drop_at(7,3); drop_at(7,3);
        if(board!==((168'd3 << (3*55)) | (168'd3 << (3*47)) | (168'd3 << (3*39))) || score!==0 || charges!==0)
            $fatal(1,"vertical drop must not clear");
        new_press=1; frame; new_press=0;
        game.charges=2;
        swap_press=1; row_press=1; frame; swap_press=0; row_press=0;
        if(!ready || charges!==2) $fatal(1,"undercharged skills");
        // Swap the far right piece with bottom left to complete a horizontal triple.
        drop_at(0,2); drop_at(1,1); drop_at(2,1); drop_at(7,1);
        game.charges=6; swap_press=1; frame; swap_press=0;
        if(!game.selecting || game.picked) $fatal(1,"swap start");
        up_press=1; frame; up_press=0; drop_press=1; frame; drop_press=0;
        if(game.picked) $fatal(1,"picked an empty tile");
        down_press=1; frame; down_press=0; drop_press=1; frame; frame; drop_press=0;
        if(!game.picked || charges!==6) $fatal(1,"picked same tile");
        swap_press=1; frame; swap_press=0;
        if(!ready || charges!==6) $fatal(1,"cancel cost");
        swap_press=1; frame; swap_press=0; drop_press=1; frame; drop_press=0;
        left_press=1; repeat(7) frame; left_press=0; drop_press=1; frame; drop_press=0;
        settle;
        if(charges!==4 || score!==12'h003 || board!==(168'd2 << 165)) $fatal(1,"swap and match");
        game.charges=6; row_press=1; frame; row_press=0;
        if(!ready || charges!==6) $fatal(1,"row cost");
        game.charges=7; row_press=1; frame; row_press=0; settle;
        if(board!==0 || charges!==0 || score!==12'h004) $fatal(1,"partial bottom row");
        game.charges=7; row_press=1; frame; row_press=0;
        if(!ready || charges!==7) $fatal(1,"empty row cost");
        // Drop the surviving upper layer by one row without changing column order.
        game.board[3*48 +: 12]={3'd1,3'd3,3'd2,3'd1};
        game.board[3*40 +: 12]={3'd0,3'd4,3'd2,3'd4};
        row_press=1; frame; row_press=0; settle;
        if(board!==(168'o424 << 144) || charges!==0 || score!==12'h008 || game.chain!==0)
            $fatal(1,"row clear and settle");
        // Adjacent packed indices on opposite sides of the board must not match.
        game.board=0; game.board[3*47 +: 3]=1;
        game.board[3*48 +: 3]=1; game.board[3*49 +: 3]=1; #1;
        if(game.matches!==0) $fatal(1,"row wrap");
        // Fifth tile type: uniform RNG mapping, distinct from type 1, clears on 3-in-a-row.
        if(game.color_from_byte(8'd0)!==3'd1 || game.color_from_byte(8'd50)!==3'd1 ||
           game.color_from_byte(8'd51)!==3'd2 || game.color_from_byte(8'd101)!==3'd2 ||
           game.color_from_byte(8'd102)!==3'd3 || game.color_from_byte(8'd152)!==3'd3 ||
           game.color_from_byte(8'd153)!==3'd4 || game.color_from_byte(8'd203)!==3'd4 ||
           game.color_from_byte(8'd204)!==3'd5 || game.color_from_byte(8'd255)!==3'd5)
            $fatal(1,"color_from_byte 5-way mapping");
        new_press=1; frame; new_press=0;
        drop_at(0,5); drop_at(1,1); drop_at(2,5);
        if(board!==((168'd5 << (3*48)) | (168'd1 << (3*49)) | (168'd5 << (3*50))) || score!==0)
            $fatal(1,"tile 5 must not match tile 1");
        new_press=1; frame; new_press=0;
        drop_at(0,5); drop_at(1,5); drop_at(2,5);
        if(board!==0 || score!==12'h003 || charges!==1)
            $fatal(1,"tile 5 horizontal match");
        $display("PASS 8x7, horizontal match only, 5 tiles, skills, energy, swap cursor, chains and overflow");
        $finish;
    end
endmodule
