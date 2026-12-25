// 消除！山团团！ 13-character voice catalog & priority/cooldown/ducking player.
// Generated from web/assets/voices/manifest.json so file:// works without fetch().
'use strict';
(function () {
  const CATALOG = Object.freeze({
  "1": {
    "id": 1,
    "key": "p1",
    "name": "祀",
    "cv": "幽舞越山",
    "clips": {
      "enter": [
        {
          "file": "p1/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "惹了麻烦，才想起来找我？",
          "durationSec": 3.318
        },
        {
          "file": "p1/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "接下来不许跟我说话，不然我没法专心了。",
          "durationSec": 3.216
        }
      ],
      "skill": [
        {
          "file": "p1/skill_1.mp3",
          "label": "战技1",
          "transcript": "忌用色不均！",
          "durationSec": 1.253
        },
        {
          "file": "p1/skill_2.mp3",
          "label": "战技2",
          "transcript": "忌杂乱无章！",
          "durationSec": 1.339
        },
        {
          "file": "p1/skill_3.mp3",
          "label": "连携技2",
          "transcript": "还想浪费我的笔墨！",
          "durationSec": 1.355
        }
      ],
      "ult": [
        {
          "file": "p1/ult_1.mp3",
          "label": "终结技1",
          "transcript": "无风起浪，海沸山摇！",
          "durationSec": 2.196
        },
        {
          "file": "p1/ult_2.mp3",
          "label": "终结技2",
          "transcript": "横剑走笔，斗转星移！",
          "durationSec": 2.198
        },
        {
          "file": "p1/ult_3.mp3",
          "label": "终结技3",
          "transcript": "山河为墨，鬼斧神工！",
          "durationSec": 2.111
        }
      ],
      "special": [
        {
          "file": "p1/special_1.mp3",
          "label": "作战开始1",
          "transcript": "再磨蹭，天就要黑了。",
          "durationSec": 1.969
        },
        {
          "file": "p1/special_2.mp3",
          "label": "作战胜利2",
          "transcript": "又有了不少灵感，今天这趟门倒是出对了。",
          "durationSec": 3.03
        }
      ]
    }
  },
  "2": {
    "id": 2,
    "key": "p2",
    "name": "洛茜",
    "cv": "吴哲茹",
    "clips": {
      "enter": [
        {
          "file": "p2/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "这是在管理员面前表现的机会！",
          "durationSec": 1.968
        },
        {
          "file": "p2/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "狼群的洛茜……管理员，有什么任务要交给我？",
          "durationSec": 4.12
        }
      ],
      "skill": [
        {
          "file": "p2/skill_1.mp3",
          "label": "战技1",
          "transcript": "撕咬吧，狼魂！",
          "durationSec": 1.489
        },
        {
          "file": "p2/skill_2.mp3",
          "label": "战技3",
          "transcript": "灼热的爪痕！",
          "durationSec": 1.117
        },
        {
          "file": "p2/skill_3.mp3",
          "label": "连携技1",
          "transcript": "想往哪儿跑！",
          "durationSec": 0.782
        }
      ],
      "ult": [
        {
          "file": "p2/ult_1.mp3",
          "label": "终结技1",
          "transcript": "沸腾吧，群狼之血！",
          "durationSec": 2.052
        },
        {
          "file": "p2/ult_2.mp3",
          "label": "终结技2",
          "transcript": "就是利刃化身！",
          "durationSec": 1.23
        },
        {
          "file": "p2/ult_3.mp3",
          "label": "终结技3",
          "transcript": "群狼之魂，与我同在！",
          "durationSec": 1.972
        }
      ],
      "special": [
        {
          "file": "p2/special_1.mp3",
          "label": "作战开始1",
          "transcript": "这就是我们要的成果。",
          "durationSec": 1.245
        },
        {
          "file": "p2/special_2.mp3",
          "label": "作战胜利1",
          "transcript": "狼群之名，终将响彻大地！",
          "durationSec": 2.209
        }
      ]
    }
  },
  "3": {
    "id": 3,
    "key": "p3",
    "name": "莱万汀",
    "cv": "阎么么",
    "clips": {
      "enter": [
        {
          "file": "p3/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "我讨厌麻烦，但更讨厌无聊。",
          "durationSec": 3.221
        },
        {
          "file": "p3/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "有我一个人就够了。",
          "durationSec": 1.01
        }
      ],
      "skill": [
        {
          "file": "p3/skill_1.mp3",
          "label": "战技1",
          "transcript": "熔火！",
          "durationSec": 0.525
        },
        {
          "file": "p3/skill_2.mp3",
          "label": "战技2",
          "transcript": "烧尽！",
          "durationSec": 0.591
        },
        {
          "file": "p3/skill_3.mp3",
          "label": "战技3",
          "transcript": "被吞没吧！",
          "durationSec": 0.888
        }
      ],
      "ult": [
        {
          "file": "p3/ult_1.mp3",
          "label": "终结技1",
          "transcript": "火焰，照亮黄昏！",
          "durationSec": 2.118
        },
        {
          "file": "p3/ult_2.mp3",
          "label": "终结技2",
          "transcript": "焚烧黑暗！",
          "durationSec": 1.039
        },
        {
          "file": "p3/ult_3.mp3",
          "label": "终结技3",
          "transcript": "你的末日到了！",
          "durationSec": 1.151
        }
      ],
      "special": [
        {
          "file": "p3/special_1.mp3",
          "label": "编入队伍2",
          "transcript": "我是剑，我是火焰。",
          "durationSec": 2.492
        },
        {
          "file": "p3/special_2.mp3",
          "label": "长时间待机",
          "transcript": "你可以再浪费一会儿时间，反正有我在。",
          "durationSec": 3.143
        }
      ]
    }
  },
  "4": {
    "id": 4,
    "key": "p4",
    "name": "汤汤",
    "cv": "静宸",
    "clips": {
      "enter": [
        {
          "file": "p4/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "嘿，米莎，你要去哪里？带上我呀！",
          "durationSec": 2.406
        },
        {
          "file": "p4/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "大当家在此！你、你、还有你，都听我指挥！",
          "durationSec": 4.465
        }
      ],
      "skill": [
        {
          "file": "p4/skill_1.mp3",
          "label": "战技1",
          "transcript": "锁定你了！",
          "durationSec": 0.792
        },
        {
          "file": "p4/skill_2.mp3",
          "label": "战技2",
          "transcript": "踏潮来咯！",
          "durationSec": 1.176
        },
        {
          "file": "p4/skill_3.mp3",
          "label": "连携技1",
          "transcript": "你有破绽！",
          "durationSec": 0.772
        }
      ],
      "ult": [
        {
          "file": "p4/ult_1.mp3",
          "label": "终结技1",
          "transcript": "看见你了！",
          "durationSec": 1.294
        },
        {
          "file": "p4/ult_2.mp3",
          "label": "终结技2",
          "transcript": "这招叫——站住别跑！",
          "durationSec": 2.98
        },
        {
          "file": "p4/ult_3.mp3",
          "label": "终结技3",
          "transcript": "随波而逝吧！",
          "durationSec": 1.579
        }
      ],
      "special": [
        {
          "file": "p4/special_1.mp3",
          "label": "作战开始1",
          "transcript": "哪个不长眼的，来来比划比划！",
          "durationSec": 1.884
        },
        {
          "file": "p4/special_2.mp3",
          "label": "作战胜利1",
          "transcript": "打得可真痛快！",
          "durationSec": 1.856
        }
      ]
    }
  },
  "5": {
    "id": 5,
    "key": "p5",
    "name": "伊冯",
    "cv": "侯小菲",
    "clips": {
      "enter": [
        {
          "file": "p5/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "管理员，今天咱们去哪里玩？",
          "durationSec": 2.202
        },
        {
          "file": "p5/enter_2.mp3",
          "label": "行动准备2",
          "transcript": "数据同步完毕，我随时可以出发！",
          "durationSec": 2.346
        }
      ],
      "skill": [
        {
          "file": "p5/skill_1.mp3",
          "label": "战技1",
          "transcript": "降温了哦！",
          "durationSec": 0.654
        },
        {
          "file": "p5/skill_2.mp3",
          "label": "战技2",
          "transcript": "给你消消火！",
          "durationSec": 1.033
        },
        {
          "file": "p5/skill_3.mp3",
          "label": "战技3",
          "transcript": "冷静一下吧！",
          "durationSec": 0.845
        }
      ],
      "ult": [
        {
          "file": "p5/ult_1.mp3",
          "label": "终结技1",
          "transcript": "来，一起跳个舞吧！",
          "durationSec": 1.776
        },
        {
          "file": "p5/ult_2.mp3",
          "label": "终结技2",
          "transcript": "感受我“超载的热情”吧！",
          "durationSec": 1.641
        },
        {
          "file": "p5/ult_3.mp3",
          "label": "终结技3",
          "transcript": "送你一场烟花秀！",
          "durationSec": 1.636
        }
      ],
      "special": [
        {
          "file": "p5/special_1.mp3",
          "label": "连携技1",
          "transcript": "去吧，速冻仔！",
          "durationSec": 1.312
        },
        {
          "file": "p5/special_2.mp3",
          "label": "长时间待机",
          "transcript": "小暴鸽，好好警戒，不要偷懒哦！",
          "durationSec": 2.386
        }
      ]
    }
  },
  "6": {
    "id": 6,
    "key": "p6",
    "name": "诀",
    "cv": "唐雅菁",
    "clips": {
      "enter": [
        {
          "file": "p6/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "现在，你是指挥官，我相信你。",
          "durationSec": 1.737
        },
        {
          "file": "p6/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "随时听从调遣。",
          "durationSec": 2.823
        }
      ],
      "skill": [
        {
          "file": "p6/skill_1.mp3",
          "label": "战技1",
          "transcript": "以阵破阵！",
          "durationSec": 0.863
        },
        {
          "file": "p6/skill_2.mp3",
          "label": "战技2",
          "transcript": "封锁区域！",
          "durationSec": 0.966
        },
        {
          "file": "p6/skill_3.mp3",
          "label": "战技3",
          "transcript": "人随阵势！",
          "durationSec": 0.947
        }
      ],
      "ult": [
        {
          "file": "p6/ult_1.mp3",
          "label": "终结技1",
          "transcript": "盈缺复转，以我为阵！",
          "durationSec": 1.919
        },
        {
          "file": "p6/ult_2.mp3",
          "label": "终结技2",
          "transcript": "天地三才，我先人见！",
          "durationSec": 1.96
        },
        {
          "file": "p6/ult_3.mp3",
          "label": "终结技3",
          "transcript": "平山海，定风波！",
          "durationSec": 1.738
        }
      ],
      "special": [
        {
          "file": "p6/special_1.mp3",
          "label": "作战开始1",
          "transcript": "作战目标已确认，肃清区域！",
          "durationSec": 1.909
        },
        {
          "file": "p6/special_2.mp3",
          "label": "作战胜利1",
          "transcript": "足以媲美特勤队的成果，了不起。",
          "durationSec": 2.347
        }
      ]
    }
  },
  "7": {
    "id": 7,
    "key": "p7",
    "name": "庄方宜",
    "cv": "秦紫翼",
    "clips": {
      "enter": [
        {
          "file": "p7/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "迎敌或是迎客，都得整装后再出发。",
          "durationSec": 3.008
        },
        {
          "file": "p7/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "你找我帮忙，想必是遇上棘手的问题了，直说就好。",
          "durationSec": 4.583
        }
      ],
      "skill": [
        {
          "file": "p7/skill_1.mp3",
          "label": "战技1",
          "transcript": "落青霆！",
          "durationSec": 0.872
        },
        {
          "file": "p7/skill_2.mp3",
          "label": "战技2",
          "transcript": "式剑去！",
          "durationSec": 0.773
        },
        {
          "file": "p7/skill_3.mp3",
          "label": "战技3",
          "transcript": "风雷动！",
          "durationSec": 0.582
        }
      ],
      "ult": [
        {
          "file": "p7/ult_1.mp3",
          "label": "终结技1",
          "transcript": "惊霆无声，流电掣雨！",
          "durationSec": 2.435
        },
        {
          "file": "p7/ult_2.mp3",
          "label": "终结技2",
          "transcript": "雷雨并作，化育万物！",
          "durationSec": 2.36
        },
        {
          "file": "p7/ult_3.mp3",
          "label": "终结技3",
          "transcript": "青霄碧落，乌云尽扫！",
          "durationSec": 2.516
        }
      ],
      "special": [
        {
          "file": "p7/special_1.mp3",
          "label": "作战开始1",
          "transcript": "不怕苦战，只怕无谓之战。",
          "durationSec": 2.44
        },
        {
          "file": "p7/special_2.mp3",
          "label": "作战胜利1",
          "transcript": "赢这一次，其实不算很难。",
          "durationSec": 2.302
        }
      ]
    }
  },
  "8": {
    "id": 8,
    "key": "p8",
    "name": "提弗洛斯",
    "cv": "皛四白",
    "clips": {
      "enter": [
        {
          "file": "p8/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "带好自己的武器和工具，半途跑回来取就太丢人了。",
          "durationSec": 3.96
        },
        {
          "file": "p8/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "说吧，你要委托我做什么。",
          "durationSec": 1.987
        }
      ],
      "skill": [
        {
          "file": "p8/skill_1.mp3",
          "label": "战技1",
          "transcript": "等待，观察，攻击！",
          "durationSec": 1.521
        },
        {
          "file": "p8/skill_2.mp3",
          "label": "战技2",
          "transcript": "你逃不掉的。",
          "durationSec": 0.814
        },
        {
          "file": "p8/skill_3.mp3",
          "label": "战技3",
          "transcript": "好时机。",
          "durationSec": 0.57
        }
      ],
      "ult": [
        {
          "file": "p8/ult_1.mp3",
          "label": "终结技1",
          "transcript": "胆小鬼，我会盯住你。",
          "durationSec": 2.238
        },
        {
          "file": "p8/ult_2.mp3",
          "label": "终结技2",
          "transcript": "你无法离开我的视线。",
          "durationSec": 1.583
        },
        {
          "file": "p8/ult_3.mp3",
          "label": "终结技3",
          "transcript": "你应该，惧怕我！",
          "durationSec": 1.954
        }
      ],
      "special": [
        {
          "file": "p8/special_1.mp3",
          "label": "作战开始1",
          "transcript": "不要紧张，我们能应对。",
          "durationSec": 1.761
        },
        {
          "file": "p8/special_2.mp3",
          "label": "作战胜利2",
          "transcript": "不该沉醉在胜利的喜悦中，得警惕。",
          "durationSec": 2.778
        }
      ]
    }
  },
  "9": {
    "id": 9,
    "key": "p9",
    "name": "管理员",
    "cv": "木雅瑞林",
    "clips": {
      "enter": [
        {
          "file": "p9/enter_1.mp3",
          "label": "行动准备",
          "transcript": "终末地一定会继续前行。",
          "durationSec": 1.739
        },
        {
          "file": "p9/enter_2.mp3",
          "label": "编入队伍",
          "transcript": "我会保护终末地的。",
          "durationSec": 1.231
        }
      ],
      "skill": [
        {
          "file": "p9/skill_1.mp3",
          "label": "战技1",
          "transcript": "迎击！",
          "durationSec": 0.463
        },
        {
          "file": "p9/skill_2.mp3",
          "label": "战技2",
          "transcript": "交给我！",
          "durationSec": 0.477
        },
        {
          "file": "p9/skill_3.mp3",
          "label": "战技3",
          "transcript": "击溃他们！",
          "durationSec": 0.684
        }
      ],
      "ult": [
        {
          "file": "p9/ult_1.mp3",
          "label": "终结技1",
          "transcript": "没有，第二次机会！",
          "durationSec": 1.649
        },
        {
          "file": "p9/ult_2.mp3",
          "label": "终结技2",
          "transcript": "将迈向终结！",
          "durationSec": 1.097
        }
      ],
      "special": [
        {
          "file": "p9/special_1.mp3",
          "label": "终结技3",
          "transcript": "闹剧，该结束了！",
          "durationSec": 1.633
        },
        {
          "file": "p9/special_2.mp3",
          "label": "干员资料",
          "transcript": "熟悉的感觉……",
          "durationSec": 1.111
        }
      ]
    }
  },
  "10": {
    "id": 10,
    "key": "p10",
    "name": "别礼",
    "cv": "闲踏梧桐",
    "clips": {
      "enter": [
        {
          "file": "p10/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "要出发了吗？再等我一下……",
          "durationSec": 2.691
        },
        {
          "file": "p10/enter_2.mp3",
          "label": "行动准备2",
          "transcript": "行动手册里写的是……啊，马上就好！",
          "durationSec": 4.126
        }
      ],
      "skill": [
        {
          "file": "p10/skill_1.mp3",
          "label": "战技1",
          "transcript": "回应我！",
          "durationSec": 0.614
        },
        {
          "file": "p10/skill_2.mp3",
          "label": "连携技1",
          "transcript": "感受寒冬吧！",
          "durationSec": 2.14
        },
        {
          "file": "p10/skill_3.mp3",
          "label": "处决1",
          "transcript": "请，停下吧！",
          "durationSec": 1.848
        }
      ],
      "ult": [
        {
          "file": "p10/ult_1.mp3",
          "label": "终结技1",
          "transcript": "最大功率，启动！",
          "durationSec": 2.948
        },
        {
          "file": "p10/ult_2.mp3",
          "label": "终结技2",
          "transcript": "这里就是终点！",
          "durationSec": 2.17
        },
        {
          "file": "p10/ult_3.mp3",
          "label": "终结技3",
          "transcript": "请，请和世界告别吧！",
          "durationSec": 2.506
        }
      ],
      "special": [
        {
          "file": "p10/special_1.mp3",
          "label": "编入队伍1",
          "transcript": "到我出场了吗？",
          "durationSec": 1.361
        },
        {
          "file": "p10/special_2.mp3",
          "label": "长时间待机",
          "transcript": "无朝所指，无数时刻……不对……无数时刻……还是不对。",
          "durationSec": 8.44
        }
      ]
    }
  },
  "11": {
    "id": 11,
    "key": "p11",
    "name": "梨诺",
    "cv": "多多poi",
    "clips": {
      "enter": [
        {
          "file": "p11/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "嗯哼，可以上台了吗？",
          "durationSec": 1.459
        },
        {
          "file": "p11/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "我可是舞蹈、演唱、临场应变都拿满分的全面偶像！",
          "durationSec": 3.835
        }
      ],
      "skill": [
        {
          "file": "p11/skill_1.mp3",
          "label": "战技1",
          "transcript": "献给所有人！",
          "durationSec": 1.255
        },
        {
          "file": "p11/skill_2.mp3",
          "label": "战技2",
          "transcript": "由我歌唱！",
          "durationSec": 0.932
        },
        {
          "file": "p11/skill_3.mp3",
          "label": "战技3",
          "transcript": "奏响我的旋律！",
          "durationSec": 1.249
        }
      ],
      "ult": [
        {
          "file": "p11/ult_1.mp3",
          "label": "终结技1",
          "transcript": "由我点亮每一颗心！",
          "durationSec": 2.515
        },
        {
          "file": "p11/ult_2.mp3",
          "label": "终结技2",
          "transcript": "见证星光的闪耀！",
          "durationSec": 1.811
        },
        {
          "file": "p11/ult_3.mp3",
          "label": "终结技3",
          "transcript": "为世界送上璀璨！",
          "durationSec": 2.52
        }
      ],
      "special": [
        {
          "file": "p11/special_1.mp3",
          "label": "作战开始1",
          "transcript": "就这么上吧！Twinkle twinkle!",
          "durationSec": 4.131
        },
        {
          "file": "p11/special_2.mp3",
          "label": "作战胜利2",
          "transcript": "圆满的谢幕，这也在我的预期内。",
          "durationSec": 2.683
        }
      ]
    }
  },
  "12": {
    "id": 12,
    "key": "p12",
    "name": "陈千语",
    "cv": "吱毛",
    "clips": {
      "enter": [
        {
          "file": "p12/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "准备？嘿，我的剑可没有懈怠的时候！",
          "durationSec": 2.676
        },
        {
          "file": "p12/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "轮到我们了？该出手时就出手嘛！",
          "durationSec": 2.624
        }
      ],
      "skill": [
        {
          "file": "p12/skill_1.mp3",
          "label": "战技1",
          "transcript": "破！",
          "durationSec": 0.363
        },
        {
          "file": "p12/skill_2.mp3",
          "label": "战技2",
          "transcript": "起！",
          "durationSec": 0.523
        },
        {
          "file": "p12/skill_3.mp3",
          "label": "战技3",
          "transcript": "绝！",
          "durationSec": 0.316
        }
      ],
      "ult": [
        {
          "file": "p12/ult_1.mp3",
          "label": "终结技1",
          "transcript": "当破即破！",
          "durationSec": 0.962
        },
        {
          "file": "p12/ult_2.mp3",
          "label": "终结技2",
          "transcript": "当断即断！",
          "durationSec": 0.878
        },
        {
          "file": "p12/ult_3.mp3",
          "label": "终结技3",
          "transcript": "当弃即弃！",
          "durationSec": 0.982
        }
      ],
      "special": [
        {
          "file": "p12/special_1.mp3",
          "label": "作战开始1",
          "transcript": "剑疾有光，光若奔夜！",
          "durationSec": 2.15
        },
        {
          "file": "p12/special_2.mp3",
          "label": "作战胜利4",
          "transcript": "好险，快，先抢救伤员！",
          "durationSec": 2.433
        }
      ]
    }
  },
  "13": {
    "id": 13,
    "key": "p13",
    "name": "佩丽卡",
    "cv": "陈婷婷",
    "clips": {
      "enter": [
        {
          "file": "p13/enter_1.mp3",
          "label": "行动准备1",
          "transcript": "全员待命，随时可以出发。",
          "durationSec": 2.206
        },
        {
          "file": "p13/enter_2.mp3",
          "label": "编入队伍1",
          "transcript": "指挥权限暂时交给你了，管理员。",
          "durationSec": 2.351
        }
      ],
      "skill": [
        {
          "file": "p13/skill_1.mp3",
          "label": "战技1",
          "transcript": "已定位！",
          "durationSec": 0.456
        },
        {
          "file": "p13/skill_2.mp3",
          "label": "战技2",
          "transcript": "轰击指令！",
          "durationSec": 0.664
        },
        {
          "file": "p13/skill_3.mp3",
          "label": "战技3",
          "transcript": "清除！",
          "durationSec": 0.442
        }
      ],
      "ult": [
        {
          "file": "p13/ult_1.mp3",
          "label": "终结技1",
          "transcript": "歼灭坐标，权限七！",
          "durationSec": 1.829
        },
        {
          "file": "p13/ult_2.mp3",
          "label": "终结技2",
          "transcript": "目标锁定，开火！",
          "durationSec": 1.675
        },
        {
          "file": "p13/ult_3.mp3",
          "label": "终结技3",
          "transcript": "帝江号，清空区域！",
          "durationSec": 1.994
        }
      ],
      "special": [
        {
          "file": "p13/special_1.mp3",
          "label": "作战开始1",
          "transcript": "各位，确认一下自己的状况吧。",
          "durationSec": 1.499
        },
        {
          "file": "p13/special_2.mp3",
          "label": "作战胜利2",
          "transcript": "先确认伤员的状态，采用安全队形，重整旗鼓。",
          "durationSec": 3.609
        }
      ]
    }
  }
});

  const PRIORITY = Object.freeze({
    skill: 1,
    enter: 2,
    ult: 3,
    special: 4,
  });

  function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.9;
    return Math.max(0, Math.min(1, n));
  }

  function defaultCreateAudio(src) {
    if (typeof Audio === 'undefined') return null;
    const a = new Audio(src);
    a.preload = 'none';
    return a;
  }

  function createPlayer(opts = {}) {
    const basePath = typeof opts.basePath === 'string' ? opts.basePath : './assets/voices/';
    const isEnabled = typeof opts.isEnabled === 'function' ? opts.isEnabled : () => true;
    const getVolume = typeof opts.getVolume === 'function' ? opts.getVolume : () => 0.9;
    const onDuck = typeof opts.onDuck === 'function' ? opts.onDuck : () => {};
    const onUnduck = typeof opts.onUnduck === 'function' ? opts.onUnduck : () => {};
    const createAudio = typeof opts.createAudio === 'function' ? opts.createAudio : defaultCreateAudio;
    const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    const petCooldownMs = Number.isFinite(opts.petCooldownMs) ? opts.petCooldownMs : 6000;
    const globalCooldownMs = Number.isFinite(opts.globalCooldownMs) ? opts.globalCooldownMs : 1600;
    const random = typeof opts.random === 'function' ? opts.random : Math.random;

    const audioCache = new Map();
    const lastPetAt = new Map();
    const lastPicked = new Map();
    let lastGlobalAt = -Infinity;
    let active = null;
    let nextToken = 1;

    function finishActive(token, shouldUnduck = true) {
      if (!active || active.token !== token) return;
      const cur = active;
      active = null;
      if (cur.timer) clearTimeout(cur.timer);
      if (cur.audio && cur.cleanup) cur.cleanup();
      if (shouldUnduck) onUnduck();
    }

    function stop() {
      if (!active) return;
      const cur = active;
      active = null;
      if (cur.timer) clearTimeout(cur.timer);
      if (cur.cleanup) cur.cleanup();
      try {
        cur.audio?.pause?.();
        if (cur.audio && 'currentTime' in cur.audio) cur.audio.currentTime = 0;
      } catch {}
      onUnduck();
    }

    function play(petId, category, options = {}) {
      const id = Number(petId);
      const force = !!options.force;
      const preview = !!options.preview;
      if (!preview && !isEnabled()) return null;

      const entry = CATALOG[String(id)];
      const list = entry?.clips?.[category];
      if (!Array.isArray(list) || !list.length) return null;

      const prio = PRIORITY[category] || 1;
      const t = now();

      if (!preview && !force) {
        if (active) {
          if (prio <= active.priority) return null;
        } else if (prio < PRIORITY.special) {
          const petLast = lastPetAt.has(id) ? lastPetAt.get(id) : -Infinity;
          if (t - petLast < petCooldownMs) return null;
          if (t - lastGlobalAt < globalCooldownMs) return null;
        }
      }

      const pickKey = id + ':' + category;
      let idx = Number.isInteger(options.index) && options.index >= 0 && options.index < list.length
        ? options.index
        : -1;
      if (idx < 0) {
        if (list.length === 1) {
          idx = 0;
        } else {
          const prevIdx = lastPicked.has(pickKey) ? lastPicked.get(pickKey) : -1;
          if (preview && prevIdx >= 0) {
            idx = (prevIdx + 1) % list.length;
          } else {
            let pick = Math.floor(random() * list.length);
            if (pick === prevIdx) pick = (pick + 1) % list.length;
            idx = pick;
          }
        }
      }
      lastPicked.set(pickKey, idx);
      const clip = list[idx];

      // Replace any lower-priority or previous preview clip without unduck flicker.
      const hadActive = !!active;
      if (active) {
        const cur = active;
        active = null;
        if (cur.timer) clearTimeout(cur.timer);
        if (cur.cleanup) cur.cleanup();
        try {
          cur.audio?.pause?.();
          if (cur.audio && 'currentTime' in cur.audio) cur.audio.currentTime = 0;
        } catch {}
      }

      let audio = audioCache.get(clip.file);
      if (!audio) {
        try {
          audio = createAudio(basePath + clip.file);
        } catch {
          audio = null;
        }
        if (audio) audioCache.set(clip.file, audio);
      }
      if (!audio) {
        if (hadActive) onUnduck();
        return null;
      }

      const token = nextToken++;
      const onEnd = () => finishActive(token, true);
      const onErr = () => finishActive(token, true);
      const cleanup = () => {
        try {
          audio.removeEventListener?.('ended', onEnd);
          audio.removeEventListener?.('error', onErr);
        } catch {}
      };
      try {
        audio.addEventListener?.('ended', onEnd);
        audio.addEventListener?.('error', onErr);
      } catch {}

      try {
        audio.volume = clamp01(getVolume());
        if ('currentTime' in audio) audio.currentTime = 0;
      } catch {}

      const safetyMs = Math.ceil((clip.durationSec || 3) * 1000) + 500;
      const timer = setTimeout(() => finishActive(token, true), safetyMs);
      if (typeof timer?.unref === 'function') timer.unref();
      active = { audio, priority: prio, token, timer, cleanup };

      if (!hadActive) onDuck();
      if (!preview) {
        lastPetAt.set(id, t);
        lastGlobalAt = t;
      }

      try {
        const p = audio.play?.();
        if (p && typeof p.catch === 'function') {
          p.catch(() => finishActive(token, true));
        }
      } catch {
        finishActive(token, true);
        return null;
      }

      return { petId: id, category, clip, index: idx };
    }

    function preview(petId, category, index = -1) {
      return play(petId, category, { preview: true, index });
    }

    function isPlaying() {
      return !!active;
    }

    return { play, preview, stop, isPlaying };
  }

  const OrbiVoices = {
    CATALOG,
    PRIORITY,
    createPlayer,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = OrbiVoices;
  if (typeof window !== 'undefined') window.OrbiVoices = OrbiVoices;
})();
