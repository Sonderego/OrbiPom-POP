# Run from the Vivado 2023.1 Tcl Console, with the welcome screen open.
set stack_dir [file dirname [file normalize [info script]]]
set project_dir [file join $stack_dir vivado]
set project_file [file join $project_dir OrbiPom_POP.xpr]
if {[file exists $project_file]} {
    open_project $project_file
} else {
    create_project OrbiPom_POP $project_dir -part xc7a100tcsg324-1
    foreach source {DST.v vga_media_scan.v gravity_button.v gravity_keyboard.v stack_game.v stack_sound.v stack_font.v stack_video.v OrbiPom_POP.v} {
        add_files -norecurse [file join $stack_dir $source]
    }
    add_files -fileset constrs_1 -norecurse [file join $stack_dir nexys_stack.xdc]
    set_property top OrbiPom_POP [get_filesets sources_1]
    create_ip -name clk_wiz -vendor xilinx.com -library ip -module_name clk_wiz_0
    set_property -dict [list CONFIG.PRIM_IN_FREQ {100.000} \
        CONFIG.PRIM_SOURCE {Single_ended_clock_capable_pin} \
        CONFIG.CLKOUT1_REQUESTED_OUT_FREQ {50.000} \
        CONFIG.USE_RESET {true} CONFIG.RESET_TYPE {ACTIVE_HIGH} CONFIG.USE_LOCKED {true}] \
        [get_ips clk_wiz_0]
    generate_target all [get_ips clk_wiz_0]
    update_compile_order -fileset sources_1
}
foreach memory {stack_sprites.mem stack_effects.mem} {
    if {![llength [get_files -quiet *$memory]]} {
        add_files -norecurse [file join $stack_dir $memory]
    }
}
puts "Project ready: $project_file"
