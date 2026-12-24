// =============================================================================
// 音效合成与 PWM 输出：stack_sound
// 时钟：50 MHz（所有毫秒定时、采样率分频与 PWM 调制均基于 pclk）。
// 发声方式（两路二选一）：
//   1) 三角波合成（START/DROP/SWAP/FLIP/OVER）：按相位累加器 + 淡入淡出包络生成；
//   2) 16 kHz PCM 采样（ROW/POP/COMBO）：从 stack_effects.mem 块 ROM 顺序读取 8-bit 采样。
// 输出：8-bit 195.3125 kHz PWM（静音保持 50% 占空比=128，避免板载滤波器直流偏置跳变）。
// =============================================================================
// 50 MHz pixel clock. All counters use this clock, including the PWM output.
module stack_sound (
    input pclk, rstn,
    input menu, game_over, ready, entering, upward, selecting, picked, clearing,
    input restart,
    input [4:0] chain,
    output reg pwm
);
    localparam QUIET = 0, START = 1, DROP = 2, SWAP = 3, FLIP = 4,
               ROW = 5, POP = 6, COMBO = 7, OVER = 8;

    // 1. 状态跳变边沿检测：保证持续多帧的状态（如 16 帧消除）或长按只在起始瞬间触发一次音效
    // Detect actual game transitions. Holding a key or flashing for 16 frames
    // must trigger a sound only once. Cancelled swaps return directly to AIM.
    reg was_menu, was_over, was_entering, was_upward, was_picked, was_clearing;
    always @(posedge pclk) begin
        if (!rstn) begin
            was_menu <= 1;
            was_over <= 0;
            was_entering <= 0;
            was_upward <= 0;
            was_picked <= 0;
            was_clearing <= 0;
        end else begin
            was_menu <= menu;
            was_over <= game_over;
            was_entering <= entering;
            was_upward <= upward;
            was_picked <= picked;
            was_clearing <= clearing;
        end
    end

    reg [3:0] trigger;
    always @* begin
        trigger = QUIET;
        if ((ready && (was_menu || was_over)) || restart) trigger = START;
        else if (game_over && !was_over) trigger = OVER;
        else if (clearing && !was_clearing) begin
            if (chain == 0) trigger = ROW;
            else if (chain == 1) trigger = POP;
            else trigger = COMBO;
        end else if (upward && !was_upward) trigger = FLIP;
        else if (was_picked && !selecting && !ready) trigger = SWAP;
        else if (entering && !was_entering) trigger = DROP;
    end

    // 2. 1 ms 共享计时器（50,000 个 pclk）：跟踪当前音效已播放毫秒数 age_ms，新事件可抢占旧音效
    // One millisecond is 50,000 pixel clocks. Short effects share one timer.
    reg [3:0] effect;
    reg [15:0] ms_count;
    reg [8:0] age_ms, duration_ms;
    reg [11:0] pitch;
    always @(posedge pclk) begin
        if (!rstn || menu) begin
            effect <= QUIET;
            age_ms <= 0;
            ms_count <= 0;
        end else if (trigger != QUIET) begin
            effect <= trigger;
            age_ms <= 0;
            ms_count <= 0;
        end else if (effect != QUIET) begin
            if (ms_count == 49999) begin
                ms_count <= 0;
                if (age_ms + 1'b1 >= duration_ms) effect <= QUIET;
                else age_ms <= age_ms + 1'b1;
            end else ms_count <= ms_count + 1'b1;
        end
    end

    // 3. 音效音高与持续时间表：pitch 为每个 PWM 周期(约 195.3 kHz)的 18-bit 相位增量，
    //    约合 0.745 Hz/单位；采样音效只需提供 duration_ms 控制播放时长。
    // Pitch is the phase increment per PWM period. One unit is about 0.745 Hz.
    // The sampled effects below only need a duration here.
    always @* begin
        pitch = 0;
        duration_ms = 0;
        case (effect)
            START: begin
                duration_ms = 192;
                if (age_ms < 60) pitch = 702;       // C5
                else if (age_ms < 120) pitch = 884; // E5
                else pitch = 1052;                  // G5
            end
            DROP: begin
                duration_ms = 65;
                pitch = 12'd760 - (age_ms << 3);
            end
            SWAP: begin
                duration_ms = 90;
                pitch = age_ms < 42 ? 12'd1181 : 12'd790;
            end
            FLIP: begin
                duration_ms = 210;
                pitch = 12'd340 + (age_ms << 2);
            end
            ROW:   duration_ms = 224;
            POP:   duration_ms = 160;
            COMBO: duration_ms = 208;
            OVER: begin
                duration_ms = 440;
                if (age_ms < 110) pitch = 702;
                else if (age_ms < 220) pitch = 526;
                else if (age_ms < 330) pitch = 418;
                else pitch = 351;
            end
            default: ;
        endcase
    end

    // 4. 三角波生成与 ADSR 简化包络：前 4 ms 渐入、末 16 ms 渐出，消除起止爆音
    // A triangle wave starts at the midpoint. Fade in for 4 ms and out for
    // the last 16 ms to soften the attack and the end of each effect.
    reg [17:0] phase;
    wire [4:0] magnitude = phase[16] ? ~phase[15:11] : phase[15:11];
    wire [8:0] remaining = duration_ms - age_ms;
    reg [3:0] volume;
    always @* begin
        if (effect == QUIET) volume = 0;
        else if (age_ms < 4) volume = {age_ms[1:0],2'b00};
        else if (remaining < 16) volume = remaining[3:0];
        else volume = 15;
    end
    wire [8:0] level = magnitude * volume;
    wire [7:0] tone = phase[17] ? 8'd128 - level[8:4] : 8'd128 + level[8:4];

    // 5. PCM 采样播放引擎：50 MHz / 3125 = 16 kHz 采样率；
    //    effects ROM 共 5 个 4096 字节槽位：0=ROW, 4096=POP, 8192=2连, 12288=3连, 16384=4连+
    // 50 MHz / 3125 = 16 kHz. Each byte is a sample, with 128 for silence.
    (* rom_style = "block" *) reg [7:0] effects [0:20479];
    initial $readmemh("stack_effects.mem", effects);
    (* DONT_TOUCH = "TRUE" *) reg [11:0] sample_count; // 保留计数寄存器以确保单周期 BRAM 读使能时序稳定
    reg [14:0] pop_index;
    reg [7:0] chime;
    wire sample_tick = sample_count == 3124;
    wire popping = effect == POP || effect == COMBO || effect == ROW;

    always @(posedge pclk) begin
        if (!rstn || menu) begin
            sample_count <= 0;
            pop_index <= 0;
        end else begin
            if (sample_tick) sample_count <= 0;
            else sample_count <= sample_count + 1'b1;

            // Each 4096-byte block fits a complete pop or sequence of pops.
            if (trigger == ROW) pop_index <= 0;
            else if (trigger == POP) pop_index <= 4096;
            else if (trigger == COMBO) begin
                if (chain == 2) pop_index <= 8192;
                else if (chain == 3) pop_index <= 12288;
                else pop_index <= 16384;
            end else if (sample_tick && popping) pop_index <= pop_index + 1'b1;
        end
    end
    // 地址更新后的下一拍（sample_count == 0）再从块 ROM 锁存样本，避免读到旧地址数据
    // Read once on the clock after the addresses advance. Only the
    // registered sample counter controls the block RAM read enable.
    always @(posedge pclk) begin
        if (sample_count == 0) chime <= effects[pop_index];
    end

    wire [7:0] sample = menu ? 8'd128 : (popping ? chime : tone);

    // 6. 8-bit PWM 调制级：每 256 个 pclk(195.3125 kHz) 锁存一次占空比 duty
    // Latch one duty cycle per 256 clocks (195.3125 kHz). Silence stays at
    // 50% so the DC bias of the board's audio filter does not change.
    reg [7:0] pwm_count, duty;
    always @(posedge pclk) begin
        if (!rstn) begin
            phase <= 0;
            pwm_count <= 0;
            duty <= 128;
            pwm <= 0;
        end else begin
            pwm_count <= pwm_count + 1'b1;
            pwm <= pwm_count < duty;
            if (effect == QUIET || trigger != QUIET) phase <= 0;
            else if (pwm_count == 255) phase <= phase + pitch;
            if (pwm_count == 255) duty <= sample;
        end
    end
endmodule
