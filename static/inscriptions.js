"use strict";

const workspaceInscriptions = [
  // ===== 古赋 / 辞赋 / 骈文（16 篇） =====
  {
    lines: ["天高地迥，觉宇宙之无穷；", "兴尽悲来，识盈虚之有数。"],
    author: "唐 · 王勃", work: "《滕王阁序》", genre: "古赋", stage: "高中语文",
    note: "由登高远眺的浩渺空间，转入盛衰有时的人生悟道。上句写天地辽阔，下句道世事盈虚，于慷慨激昂中见深沉哲思，气格高远。"
  },
  {
    lines: ["落霞与孤鹜齐飞，", "秋水共长天一色。"],
    author: "唐 · 王勃", work: "《滕王阁序》", genre: "古赋", stage: "高中语文",
    note: "动静相生，青红相映。晚霞与孤鹜上下齐飞，秋水与长天浑然一色，以凝练十四字勾勒出盛唐气象与千古绝唱的秋江画卷。"
  },
  {
    lines: ["寄蜉蝣于天地，", "渺沧海之一粟。"],
    author: "宋 · 苏轼", work: "《赤壁赋》", genre: "古赋", stage: "高中语文",
    note: "以朝生暮死的蜉蝣、沧海一粟比喻人生须臾与渺小，将时间之短与空间之大并置，为后文“变与不变”的超然豁达蓄足深势。"
  },
  {
    lines: ["唯江上之清风，与山间之明月，", "耳得之而为声，目遇之而成色。"],
    author: "宋 · 苏轼", work: "《赤壁赋》", genre: "古赋", stage: "高中语文",
    note: "清风明月取之无禁、用之不竭，乃造物者之无尽藏。东坡在逆境中放下物我执念，以审美的自由化解人生的困顿。"
  },
  {
    lines: ["山高月小，水落石出。", "曾日月之几何，而江山不可复识矣。"],
    author: "宋 · 苏轼", work: "《后赤壁赋》", genre: "古赋", stage: "高中语文",
    note: "八字白描冬夜赤壁的清峻骨感，随即感慨时光流转、物候遽变。简劲清寒之中，透出对岁月沧桑的幽微体悟。"
  },
  {
    lines: ["后人哀之而不鉴之，", "亦使后人而复哀后人也。"],
    author: "唐 · 杜牧", work: "《阿房宫赋》", genre: "古赋", stage: "高中语文",
    note: "以顶针回环之笔收束全篇，由秦亡推及晚唐，警世如钟。语调峭拔深沉，道尽“以史为鉴”的永恒历史警示。"
  },
  {
    lines: ["悟已往之不谏，", "知来者之可追。"],
    author: "东晋 · 陶渊明", work: "《归去来兮辞》", genre: "古赋", stage: "高中语文",
    note: "过去虽不可挽回，未来仍可重新把握。语出《论语》而化为自励心声，在迷途知返间彰显清醒笃定的生命自觉。"
  },
  {
    lines: ["木欣欣以向荣，", "泉涓涓而始流。"],
    author: "东晋 · 陶渊明", work: "《归去来兮辞》", genre: "古赋", stage: "高中语文",
    note: "叠词“欣欣”“涓涓”描摹春日草木舒展、清泉初涌的生机，既写自然复苏之美，也映照诗人挣脱尘网后的轻盈心境。"
  },
  {
    lines: ["路曼曼其修远兮，", "吾将上下而求索。"],
    author: "战国 · 屈原", work: "《离骚》", genre: "古赋", stage: "高中语文",
    note: "前路漫长遥远，仍矢志不渝地上下追寻真理与理想。两句熔铸了中华士人百折不挠的探索精神与崇高人格。"
  },
  {
    lines: ["亦余心之所善兮，", "虽九死其犹未悔。"],
    author: "战国 · 屈原", work: "《离骚》", genre: "古赋", stage: "高中语文",
    note: "只要是内心认定的美善与正道，纵然历经九死亦绝不悔改。直抒胸臆，铿锵决绝，展现出孤忠耿介的赤子之心。"
  },
  {
    lines: ["袅袅兮秋风，", "洞庭波兮木叶下。"],
    author: "战国 · 屈原", work: "《九歌·湘夫人》", genre: "古赋", stage: "高中语文",
    note: "秋风微起，洞庭生波，黄叶飘落。不着一“愁”字而清秋萧瑟、盼人不至的绵长惆怅已盈满画外，历来被奉为“木叶”意象之祖。"
  },
  {
    lines: ["翩若惊鸿，婉若游龙。", "荣曜秋菊，华茂春松。"],
    author: "三国 · 曹植", work: "《洛神赋》", genre: "古赋", stage: "高中语文",
    note: "连用惊鸿、游龙、秋菊、春松四喻，兼写灵动之态与明丽之姿，辞采瑰丽而不失清雅，极尽古典审美意境。"
  },
  {
    lines: ["星月皎洁，明河在天，", "四无人声，声在树间。"],
    author: "宋 · 欧阳修", work: "《秋声赋》", genre: "古赋", stage: "高中语文",
    note: "夜空澄澈，银河高悬，四野静寂而风声飒然起于林间。以静衬动，化无形秋声为可感之境，空灵萧爽。"
  },
  {
    lines: ["风烟俱净，天山共色。", "从流飘荡，任意东西。"],
    author: "南朝 · 吴均", work: "《与朱元思书》", genre: "古赋", stage: "初中语文",
    note: "富春江上烟消云散，天与山同呈一色，小舟随波任性东西。骈散相间，写出放怀山水、摆脱世俗羁绊的自在悠然。"
  },
  {
    lines: ["观古今于须臾，", "抚四海于一瞬。"],
    author: "西晋 · 陆机", work: "《文赋》", genre: "古赋", stage: "高中语文",
    note: "在片刻凝思间纵览古今变迁，于一瞬神游中触及四海八荒。精妙道出艺术想象超越时空的磅礴力量。"
  },
  {
    lines: ["仲春令月，时和气清；", "原隰郁茂，百草滋荣。"],
    author: "东汉 · 张衡", work: "《归田赋》", genre: "古赋", stage: "高中语文",
    note: "二月好时节，风和气清，原野郁郁葱葱，百草欣欣滋长。开抒情小赋清朗先声，满溢归返自然的恬适欢愉。"
  },

  // ===== 古文（28 篇） =====
  {
    lines: ["不以物喜，", "不以己悲。"],
    author: "宋 · 范仲淹", work: "《岳阳楼记》", genre: "古文", stage: "初中语文",
    note: "不因外物顺逆而喜，不因个人得失而悲。寥寥八字，凝练出“古仁人”超脱荣辱、宠辱不惊的精神境界。"
  },
  {
    lines: ["先天下之忧而忧，", "后天下之乐而乐。"],
    author: "宋 · 范仲淹", work: "《岳阳楼记》", genre: "古文", stage: "初中语文",
    note: "把天下苍生的忧乐置于个人之前与之后，由登楼览景升华至家国情怀，成为千载以来士大夫精神的最高标杆。"
  },
  {
    lines: ["醉翁之意不在酒，", "在乎山水之间也。"],
    author: "宋 · 欧阳修", work: "《醉翁亭记》", genre: "古文", stage: "初中语文",
    note: "全篇文眼所在。借“醉”写乐，表面寄情琅琊山水，深层实为与民同乐的宽阔胸襟与贬谪中的从容自适。"
  },
  {
    lines: ["野芳发而幽香，", "佳木秀而繁阴。"],
    author: "宋 · 欧阳修", work: "《醉翁亭记》", genre: "古文", stage: "初中语文",
    note: "短短十二字分写春花之幽芳、夏木之浓荫，对仗工整而语气温润，宛如展开一幅淡雅清新的山林四时图。"
  },
  {
    lines: ["仰观宇宙之大，", "俯察品类之盛。"],
    author: "东晋 · 王羲之", work: "《兰亭集序》", genre: "古文", stage: "高中语文",
    note: "仰望苍穹之浩大，俯视万物之繁盛。视线一仰一俯间，由眼前兰亭雅集拓展至宇宙天地，气象开阔而从容。"
  },
  {
    lines: ["世之奇伟、瑰怪、非常之观，", "常在于险远，而人之所罕至焉。"],
    author: "宋 · 王安石", work: "《游褒禅山记》", genre: "古文", stage: "高中语文",
    note: "世间最奇伟瑰丽的风景，往往藏于险峻幽远之地。以游山喻治学成事，点明唯有兼具志向、毅力与外助，方能抵达至境。"
  },
  {
    lines: ["不积跬步，无以至千里；", "不积小流，无以成江海。"],
    author: "战国 · 荀子", work: "《劝学》", genre: "古文", stage: "高中语文",
    note: "以半步成千里、细流汇江海作比，正反互衬，说明任何深厚造诣都源于日积月累、锲而不舍的踏实功夫。"
  },
  {
    lines: ["青，取之于蓝，而青于蓝；", "冰，水为之，而寒于水。"],
    author: "战国 · 荀子", work: "《劝学》", genre: "古文", stage: "高中语文",
    note: "靛青出于蓝草却胜于蓝草，坚冰凝于清水却寒于清水。开篇设喻精警，揭示后天学习能够不断超越既有边界的道理。"
  },
  {
    lines: ["古之学者必有师。", "师者，所以传道受业解惑也。"],
    author: "唐 · 韩愈", work: "《师说》", genre: "古文", stage: "高中语文",
    note: "开篇立论斩钉截铁，以“传道、受业、解惑”六字精准定义师道本质，破除耻学于师的陋习，千百年来影响深远。"
  },
  {
    lines: ["水击三千里，", "抟扶摇而上者九万里。"],
    author: "战国 · 庄子", work: "《逍遥游》", genre: "古文", stage: "高中语文",
    note: "大鹏振翅击水三千里，乘旋风直上九万里长空。想象奇伟雄阔，展现出不受拘束、志在青云的磅礴气势。"
  },
  {
    lines: ["且夫水之积也不厚，", "则其负大舟也无力。"],
    author: "战国 · 庄子", work: "《逍遥游》", genre: "古文", stage: "高中语文",
    note: "水蓄积得不够深厚，便无力承载巨舟。既是万物皆“有所待”的哲理，也常被借以自勉：唯有厚积，方能薄发。"
  },
  {
    lines: ["学而不思则罔，", "思而不学则殆。"],
    author: "春秋 · 孔子", work: "《论语·为政》", genre: "古文", stage: "初中语文",
    note: "只读书不思考就会迷惘无得，只空想不学习就会陷入困顿。寥寥十二字，精准揭示学与思相辅相成的治学之道。"
  },
  {
    lines: ["逝者如斯夫，", "不舍昼夜。"],
    author: "春秋 · 孔子", work: "《论语·子罕》", genre: "古文", stage: "初中语文",
    note: "孔子立于川上，感叹光阴如流水昼夜奔逝不息。语句质朴却余韵无穷，既有惜时之叹，亦有生生不息的宇宙观照。"
  },
  {
    lines: ["富贵不能淫，贫贱不能移，", "威武不能屈。"],
    author: "战国 · 孟子", work: "《孟子·滕文公下》", genre: "古文", stage: "初中语文",
    note: "排比三句层层递进，以财富、困境与强权三重考验淬炼人格，塑造出顶天立地、守正不阿的“大丈夫”典范。"
  },
  {
    lines: ["故天将降大任于是人也，", "必先苦其心志，劳其筋骨。"],
    author: "战国 · 孟子", work: "《生于忧患，死于安乐》", genre: "古文", stage: "初中语文",
    note: "成大器者必先经受精神与筋骨的磨砺。在逆境中动心忍性、增益其所不能，赋予磨难积极而庄重的成长意义。"
  },
  {
    lines: ["受任于败军之际，", "奉命于危难之间。"],
    author: "三国 · 诸葛亮", work: "《出师表》", genre: "古文", stage: "初中语文",
    note: "追忆当年临危受命的艰难岁月，对仗工稳而情感真挚，字字饱含鞠躬尽瘁、死而后已的赤诚担当。"
  },
  {
    lines: ["非淡泊无以明志，", "非宁静无以致远。"],
    author: "三国 · 诸葛亮", work: "《诫子书》", genre: "古文", stage: "初中语文",
    note: "不看轻名利则难以澄明志向，不保持内心沉静则难以行稳致远。双重否定语气沉着有力，乃修身治学之箴言。"
  },
  {
    lines: ["山不在高，有仙则名。", "水不在深，有龙则灵。"],
    author: "唐 · 刘禹锡", work: "《陋室铭》", genre: "古文", stage: "初中语文",
    note: "以山水起兴，顺势引出“斯是陋室，惟吾德馨”。外在居所简朴与否并不重要，内在德行与精神丰盈才是真正的高贵。"
  },
  {
    lines: ["出淤泥而不染，", "濯清涟而不妖。"],
    author: "宋 · 周敦颐", work: "《爱莲说》", genre: "古文", stage: "初中语文",
    note: "莲花生于淤泥却洁身自守，经清水洗涤却不显媚俗。借物喻人，勾画出不随流俗、亦不炫耀的高洁君子风骨。"
  },
  {
    lines: ["芳草鲜美，落英缤纷。", "复行数十步，豁然开朗。"],
    author: "东晋 · 陶渊明", work: "《桃花源记》", genre: "古文", stage: "初中语文",
    note: "由桃林缤纷之美步入山洞狭隘，再陡然迎来“豁然开朗”的明净世界。节奏张弛有度，寄托着对平和理想生活的向往。"
  },
  {
    lines: ["潭中鱼可百许头，", "皆若空游无所依。"],
    author: "唐 · 柳宗元", work: "《小石潭记》", genre: "古文", stage: "初中语文",
    note: "不直接说潭水清澈，只写游鱼仿佛悬游于虚空之中。侧面烘托出澄澈见底的水光，笔法空灵绝妙。"
  },
  {
    lines: ["庭下如积水空明，", "水中藻、荇交横，盖竹柏影也。"],
    author: "宋 · 苏轼", work: "《记承天寺夜游》", genre: "古文", stage: "初中语文",
    note: "全句不着一“月”字，却将月光比作清澈积水、竹柏倒影比作水中藻荇，清雅通透，宛若琉璃世界。"
  },
  {
    lines: ["雾凇沆砀，天与云与山与水，", "上下一白。"],
    author: "明 · 张岱", work: "《湖心亭看雪》", genre: "古文", stage: "初中语文",
    note: "连用三个“与”字，把天、云、山、水融为茫茫一片纯白。极简白描之中，尽显雪夜西湖的苍茫静谧与文人孤怀。"
  },
  {
    lines: ["高峰入云，清流见底。", "两岸石壁，五色交辉。"],
    author: "南朝 · 陶弘景", work: "《答谢中书书》", genre: "古文", stage: "初中语文",
    note: "仰视则峰峦直插云霄，俯察则清溪明澈见底，石壁映日斑斓生辉。十六字极富色彩与空间层次，堪称山水小品典范。"
  },
  {
    lines: ["庭有枇杷树，吾妻死之年所手植也，", "今已亭亭如盖矣。"],
    author: "明 · 归有光", work: "《项脊轩志》", genre: "古文", stage: "高中语文",
    note: "全篇最动人的留白。不言悲痛，只静静道来亡妻手植之树如今已亭亭如盖，物在人非的绵长思念尽在不言之中。"
  },
  {
    lines: ["求木之长者，必固其根本；", "欲流之远者，必浚其泉源。"],
    author: "唐 · 魏征", work: "《谏太宗十思疏》", genre: "古文", stage: "高中语文",
    note: "树高必先固根，水远必先疏源。起笔以自然常理喻治国与人生，说明凡事欲求长远，皆须从根本处下功夫。"
  },
  {
    lines: ["苍山负雪，明烛天南。", "望晚日照城郭，汶水、徂徕如画。"],
    author: "清 · 姚鼐", work: "《登泰山记》", genre: "古文", stage: "高中语文",
    note: "“负”字化静山为有骨力之巨人，“烛”字写积雪反光照亮南天。壮阔雄浑中兼有如画清致，展现冬日泰山绝景。"
  },
  {
    lines: ["以中有足乐者，", "不知口体之奉不若人也。"],
    author: "明 · 宋濂", work: "《送东阳马生序》", genre: "古文", stage: "初中语文",
    note: "因为内心有足以自乐的精神追求，便全然不觉衣食简朴不如他人。平实真切，道出精神富足胜过物质奢华的真谛。"
  },

  // ===== 古词（25 篇） =====
  {
    lines: ["但愿人长久，", "千里共婵娟。"],
    author: "宋 · 苏轼", work: "《水调歌头》", genre: "古词", stage: "初中语文",
    note: "从离愁别绪中超脱而出，化遗憾为对天下人的美好祝愿：纵然相隔千里，只要彼此平安，便能共赏同一轮明月。"
  },
  {
    lines: ["大江东去，浪淘尽，", "千古风流人物。"],
    author: "宋 · 苏轼", work: "《念奴娇·赤壁怀古》", genre: "古词", stage: "高中语文",
    note: "开篇如惊涛拍岸，将滚滚长江与千古英雄熔于一炉，空间阔大、时间深远，奠定豪放词雄浑苍茫的千古风骨。"
  },
  {
    lines: ["竹杖芒鞋轻胜马，谁怕？", "一蓑烟雨任平生。"],
    author: "宋 · 苏轼", work: "《定风波》", genre: "古词", stage: "高中语文",
    note: "遇雨而不狼狈，拄杖穿草鞋反觉比骑马更轻快。风雨既指自然骤雨，亦喻人生宦海风波，一派旷达洒脱之气。"
  },
  {
    lines: ["会挽雕弓如满月，", "西北望，射天狼。"],
    author: "宋 · 苏轼", work: "《江城子·密州出猎》", genre: "古词", stage: "初中语文",
    note: "拉满雕弓如圆月，凝望西北射落天狼星。以雄健意象抒发报效家国、建功立业的豪迈壮志，意气风发。"
  },
  {
    lines: ["十年生死两茫茫，", "不思量，自难忘。"],
    author: "宋 · 苏轼", work: "《江城子·乙卯正月二十日夜记梦》", genre: "古词", stage: "高中语文",
    note: "十年阴阳相隔，并非刻意去想，却自然铭刻于心、无法忘怀。不用繁辞雕饰，纯以白描直击肺腑，堪称悼亡绝唱。"
  },
  {
    lines: ["想当年，金戈铁马，", "气吞万里如虎。"],
    author: "宋 · 辛弃疾", work: "《永遇乐·京口北固亭怀古》", genre: "古词", stage: "高中语文",
    note: "追怀刘裕北伐的赫赫军威，短短十字声势逼人，金铁交鸣，既见英雄气概，更映衬词人壮志难酬的沉郁慨叹。"
  },
  {
    lines: ["众里寻他千百度。", "蓦然回首，那人却在，灯火阑珊处。"],
    author: "宋 · 辛弃疾", work: "《青玉案·元夕》", genre: "古词", stage: "高中语文",
    note: "在喧嚣繁华的元宵灯海中苦苦追寻，不经意回头，却见那人静立于灯火稀疏处。王国维喻之为治学立业的最高第三境。"
  },
  {
    lines: ["了却君王天下事，", "赢得生前身后名。"],
    author: "宋 · 辛弃疾", work: "《破阵子·为陈同甫赋壮词以寄之》", genre: "古词", stage: "初中语文",
    note: "梦中沙场点兵、收复失地，渴望成就匡扶天下的大业与千秋美名。豪情直冲云霄，与末句“可怜白发生”形成强烈悲壮反差。"
  },
  {
    lines: ["把吴钩看了，栏杆拍遍，", "无人会，登临意。"],
    author: "宋 · 辛弃疾", work: "《水龙吟·登建康赏心亭》", genre: "古词", stage: "高中语文",
    note: "抚剑端详，拍遍栏杆，满腔报国之志却无人理解。以极具张力的动作细节，将英雄无用武之地的孤愤刻画得淋漓尽致。"
  },
  {
    lines: ["多情自古伤离别，", "更那堪，冷落清秋节！"],
    author: "宋 · 柳永", work: "《雨霖铃》", genre: "古词", stage: "高中语文",
    note: "由个人离愁推及古今同悲，再叠加凄清秋景，以“更那堪”三字层层推进，婉转凄切，写尽别离之苦。"
  },
  {
    lines: ["云树绕堤沙，怒涛卷霜雪，", "天堑无涯。"],
    author: "宋 · 柳永", work: "《望海潮》", genre: "古词", stage: "高中语文",
    note: "“绕”字见堤岸蜿蜒绿树如云，“卷”字状钱塘怒涛雪浪翻腾，一柔一刚，尽展江南杭州的壮美风物。"
  },
  {
    lines: ["二十四桥仍在，", "波心荡，冷月无声。"],
    author: "宋 · 姜夔", work: "《扬州慢》", genre: "古词", stage: "高中语文",
    note: "昔日繁华的二十四桥虽在，如今唯有冷月在波心无声摇荡。清空幽冷的意境里，藏着深沉的黍离之悲与沧桑之感。"
  },
  {
    lines: ["寻寻觅觅，冷冷清清，", "凄凄惨惨戚戚。"],
    author: "宋 · 李清照", work: "《声声慢》", genre: "古词", stage: "高中语文",
    note: "连用十四叠字，从动作到环境再到内心，如泣如诉、如珠落玉盘，将国破家亡后的孤寂哀婉推向极致。"
  },
  {
    lines: ["莫道不销魂，", "帘卷西风，人比黄花瘦。"],
    author: "宋 · 李清照", work: "《醉花阴》", genre: "古词", stage: "高中语文",
    note: "西风卷帘，秋菊清瘦，而思念中的人竟比黄花更显清减。构思新奇精炼，以花喻人，成为婉约词传诵千古的名句。"
  },
  {
    lines: ["九万里风鹏正举。", "风休住，蓬舟吹取三山去！"],
    author: "宋 · 李清照", work: "《渔家傲》", genre: "古词", stage: "初中语文",
    note: "化用庄子大鹏扶摇意象，愿借劲风乘一叶小舟飞向蓬莱仙山。打破婉约常格，尽显李清照罕见的雄奇豪迈之气。"
  },
  {
    lines: ["问君能有几多愁？", "恰似一江春水向东流。"],
    author: "南唐 · 李煜", work: "《虞美人》", genre: "古词", stage: "高中语文",
    note: "以奔流不绝的一江春水比喻无尽愁思，化抽象哀愁为可感之滔滔洪流，气象阔大而哀婉动人。"
  },
  {
    lines: ["浊酒一杯家万里，", "燕然未勒归无计。"],
    author: "宋 · 范仲淹", work: "《渔家傲·秋思》", genre: "古词", stage: "初中语文",
    note: "独饮浊酒，乡关万里，然战功未立、边患未平，岂敢轻言归去。苍凉悲壮中，交织着思乡深情与报国担当。"
  },
  {
    lines: ["无可奈何花落去，", "似曾相识燕归来。"],
    author: "宋 · 晏殊", work: "《浣溪沙》", genre: "古词", stage: "初中语文",
    note: "繁花飘落无可挽留，旧燕归来又添欣喜。工巧天然，在淡淡惆怅中蕴含重逢的温润慰藉，耐人寻味。"
  },
  {
    lines: ["两情若是久长时，", "又岂在朝朝暮暮。"],
    author: "宋 · 秦观", work: "《鹊桥仙》", genre: "古词", stage: "高中语文",
    note: "一扫牛郎织女七夕悲别旧调，以议论点睛：真挚深沉的情感经得起时空考验，无需囿于朝夕相伴的形式。"
  },
  {
    lines: ["莫等闲、白了少年头，", "空悲切！"],
    author: "宋 · 岳飞", work: "《满江红》", genre: "古词", stage: "初中语文",
    note: "切莫虚度光阴，待到双鬓斑白时才徒然悲叹。词情激越、声若洪钟，历来激励着无数少年珍惜韶华、奋发有为。"
  },
  {
    lines: ["零落成泥碾作尘，", "只有香如故。"],
    author: "宋 · 陆游", work: "《卜算子·咏梅》", genre: "古词", stage: "初中语文",
    note: "纵使梅花凋零化作泥尘，那缕清芬依然如旧。托物言志，写尽历经打压却矢志不渝的坚贞气节。"
  },
  {
    lines: ["无风水面琉璃滑，", "不觉船移，微动涟漪。"],
    author: "宋 · 欧阳修", work: "《采桑子》", genre: "古词", stage: "初中语文",
    note: "风平浪静时湖面如琉璃般光洁，船行无声，只见细微涟漪轻轻荡开。静谧细腻，令人心神俱静。"
  },
  {
    lines: ["叶上初阳干宿雨，", "水面清圆，一一风荷举。"],
    author: "宋 · 周邦彦", work: "《苏幕遮》", genre: "古词", stage: "高中语文",
    note: "朝阳晒干荷叶上的夜雨，清润圆洁的荷叶在微风中亭亭擎起。王国维盛赞此句“真能得荷之神理者”。"
  },
  {
    lines: ["尽挹西江，细斟北斗，", "万象为宾客。"],
    author: "宋 · 张孝祥", work: "《念奴娇·过洞庭》", genre: "古词", stage: "高中语文",
    note: "舀尽西江作美酒，借北斗七星为酒勺，邀天地万象共饮。想象奇绝豪迈，表里澄澈，心境直与宇宙同宽。"
  },
  {
    lines: ["人生若只如初见，", "何事秋风悲画扇。"],
    author: "清 · 纳兰性德", work: "《木兰花·拟古决绝词柬友》", genre: "古词", stage: "高中语文",
    note: "若世间情谊皆能停驻在初见时的清澈美好，又何来秋风团扇的变迁惆怅。辞意哀婉深挚，最能拨动人心。"
  },

  // ===== 古诗（32 篇） =====
  {
    lines: ["日月之行，若出其中；", "星汉灿烂，若出其里。"],
    author: "东汉 · 曹操", work: "《观沧海》", genre: "古诗", stage: "初中语文",
    note: "以奇特想象写沧海吞吐日月、涵纳银河，把壮阔海景与诗人囊括宇内、建功立业的雄心融为一体。"
  },
  {
    lines: ["山不厌高，海不厌深。", "周公吐哺，天下归心。"],
    author: "东汉 · 曹操", work: "《短歌行》", genre: "古诗", stage: "高中语文",
    note: "高山不辞土石，大海不拒百川，愿效周公礼贤下士。气象恢宏，坦荡真挚地抒发了广纳英才、一统天下的抱负。"
  },
  {
    lines: ["采菊东篱下，", "悠然见南山。"],
    author: "东晋 · 陶渊明", work: "《饮酒（其五）》", genre: "古诗", stage: "初中语文",
    note: "一“见”字写无意抬眸间与南山不期而遇，物我两忘、天人合一，是古典田园诗“无我之境”的巅峰。"
  },
  {
    lines: ["久在樊笼里，", "复得返自然。"],
    author: "东晋 · 陶渊明", work: "《归园田居（其一）》", genre: "古诗", stage: "高中语文",
    note: "将官场尘俗比作束缚心性的樊笼，重返田园如倦鸟归林。语浅情真，满溢冲破羁绊、回归本真的自由喜悦。"
  },
  {
    lines: ["海内存知己，", "天涯若比邻。"],
    author: "唐 · 王勃", work: "《送杜少府之任蜀州》", genre: "古诗", stage: "初中语文",
    note: "四海之内只要心意相通，纵隔天涯亦如近邻。一洗送别诗的悲戚儿女态，昂扬豁达，彰显初唐清健之气。"
  },
  {
    lines: ["江畔何人初见月？", "江月何年初照人？"],
    author: "唐 · 张若虚", work: "《春江花月夜》", genre: "古诗", stage: "高中语文",
    note: "面对澄明江月发出对宇宙与生命起源的深邃叩问。清丽空灵而不流于颓唐，于时间流逝中透出对生命的澄澈珍爱。"
  },
  {
    lines: ["大漠孤烟直，", "长河落日圆。"],
    author: "唐 · 王维", work: "《使至塞上》", genre: "古诗", stage: "初中语文",
    note: "“直”字写孤烟劲拔，“圆”字绘落日浑茫。线条极简而构图雄浑，王国维誉之为“千古壮观”。"
  },
  {
    lines: ["明月松间照，", "清泉石上流。"],
    author: "唐 · 王维", work: "《山居秋暝》", genre: "古诗", stage: "高中语文",
    note: "皓月穿松洒下清辉，山泉绕石潺潺流动。有声有色、动静相宜，真正做到“诗中有画”，清幽脱俗。"
  },
  {
    lines: ["长风破浪会有时，", "直挂云帆济沧海。"],
    author: "唐 · 李白", work: "《行路难（其一）》", genre: "古诗", stage: "初中语文",
    note: "历经歧路彷徨之后陡然昂扬，坚信终有一日能乘长风、破巨浪、渡沧海。浪漫豪迈，极具鼓舞人心的力量。"
  },
  {
    lines: ["天生我材必有用，", "千金散尽还复来。"],
    author: "唐 · 李白", work: "《将进酒》", genre: "古诗", stage: "高中语文",
    note: "高度自信与洒脱不羁交融而出，既是对自身才华的笃定信念，也是对世俗功利的豪迈蔑视。"
  },
  {
    lines: ["安能摧眉折腰事权贵，", "使我不得开心颜！"],
    author: "唐 · 李白", work: "《梦游天姥吟留别》", genre: "古诗", stage: "高中语文",
    note: "宁可放舟名山，也绝不低眉弯腰逢迎权贵。声情并茂、掷地有声，树起了独立傲岸的人格丰碑。"
  },
  {
    lines: ["我寄愁心与明月，", "随君直到夜郎西。"],
    author: "唐 · 李白", work: "《闻王昌龄左迁龙标遥有此寄》", genre: "古诗", stage: "初中语文",
    note: "把无形牵挂托付明月，伴随远谪的友人一路西行。想象奇丽温柔，赋予明月以深情厚谊。"
  },
  {
    lines: ["会当凌绝顶，", "一览众山小。"],
    author: "唐 · 杜甫", work: "《望岳》", genre: "古诗", stage: "初中语文",
    note: "青年杜甫仰望泰山而生的凌云壮志：定要登上最高峰巅，俯瞰群山皆小。既写山势巍峨，更见攀登不止的气魄。"
  },
  {
    lines: ["无边落木萧萧下，", "不尽长江滚滚来。"],
    author: "唐 · 杜甫", work: "《登高》", genre: "古诗", stage: "高中语文",
    note: "漫山秋叶萧萧飘落，万里长江滚滚奔流。对仗雄浑沉郁，既有秋日肃杀与韶光易逝之叹，亦有生生不息的宏阔境界。"
  },
  {
    lines: ["感时花溅泪，", "恨别鸟惊心。"],
    author: "唐 · 杜甫", work: "《春望》", genre: "古诗", stage: "初中语文",
    note: "以乐景衬哀情，忧国伤时之际，见繁花反觉落泪，闻鸟鸣愈添惊心。沉郁顿挫，字字皆是家国深痛。"
  },
  {
    lines: ["安得广厦千万间，", "大庇天下寒士俱欢颜！"],
    author: "唐 · 杜甫", work: "《茅屋为秋风所破歌》", genre: "古诗", stage: "初中语文",
    note: "自家茅屋尚且漏雨难眠，却心系天下寒士的冷暖安居。由己及人，推小我至大爱，闪烁着崇高的人道光辉。"
  },
  {
    lines: ["出师未捷身先死，", "长使英雄泪满襟。"],
    author: "唐 · 杜甫", work: "《蜀相》", genre: "古诗", stage: "高中语文",
    note: "叹诸葛亮功业未竟而身陨五丈原，令千古仁人志士同掬一泪。悲怆深沉，兼具历史厚重与个人身世共鸣。"
  },
  {
    lines: ["同是天涯沦落人，", "相逢何必曾相识！"],
    author: "唐 · 白居易", work: "《琵琶行》", genre: "古诗", stage: "高中语文",
    note: "浔阳江头一曲琵琶，打通了诗人与歌女的命运共鸣。真情流露、自然天成，成为世间知音相惜的千古名言。"
  },
  {
    lines: ["乱花渐欲迷人眼，", "浅草才能没马蹄。"],
    author: "唐 · 白居易", work: "《钱塘湖春行》", genre: "古诗", stage: "初中语文",
    note: "“渐欲”“才能”二词精准捕捉早春野花初放、新草刚萌的微妙瞬间，鲜活灵动，洋溢着踏青赏春的欢喜。"
  },
  {
    lines: ["沉舟侧畔千帆过，", "病树前头万木春。"],
    author: "唐 · 刘禹锡", work: "《酬乐天扬州初逢席上见赠》", genre: "古诗", stage: "初中语文",
    note: "旧舟之旁千帆竞发，病树之前万木逢春。于坎坷沉沦中焕发昂扬生机，蕴含新陈代谢、生生不息的辩证哲理。"
  },
  {
    lines: ["忽如一夜春风来，", "千树万树梨花开。"],
    author: "唐 · 岑参", work: "《白雪歌送武判官归京》", genre: "古诗", stage: "初中语文",
    note: "以春风吹开漫山梨花妙喻边塞奇雪，化苦寒为明媚，想象奇绝而浪漫，尽显盛唐边塞诗的豪迈情怀。"
  },
  {
    lines: ["气蒸云梦泽，", "波撼岳阳城。"],
    author: "唐 · 孟浩然", work: "《望洞庭湖赠张丞相》", genre: "古诗", stage: "初中语文",
    note: "水汽蒸腾笼罩云梦大泽，浪涛汹涌仿佛摇撼岳阳古城。“蒸”“撼”二字力透纸背，写出洞庭湖吞天沃日的磅礴气势。"
  },
  {
    lines: ["日暮乡关何处是？", "烟波江上使人愁。"],
    author: "唐 · 崔颢", work: "《黄鹤楼》", genre: "古诗", stage: "初中语文",
    note: "暮色渐沉，故乡在何方？只见苍茫烟波在江面弥漫。景与情自然交融，思乡之愁随暮霭江雾绵延不绝。"
  },
  {
    lines: ["沧海月明珠有泪，", "蓝田日暖玉生烟。"],
    author: "唐 · 李商隐", work: "《锦瑟》", genre: "古诗", stage: "高中语文",
    note: "明月沧海映珠泪，暖日蓝田起玉烟。意象朦胧瑰丽、凄美迷离，如梦似幻地折射出美好而难以企及的追忆。"
  },
  {
    lines: ["春蚕到死丝方尽，", "蜡炬成灰泪始干。"],
    author: "唐 · 李商隐", work: "《无题》", genre: "古诗", stage: "初中语文",
    note: "以“丝”谐“思”，以蜡泪喻相思，比喻精绝深挚。由男女深情升华为矢志不渝、无私奉献的经典礼赞。"
  },
  {
    lines: ["报君黄金台上意，", "提携玉龙为君死。"],
    author: "唐 · 李贺", work: "《雁门太守行》", genre: "古诗", stage: "初中语文",
    note: "借燕昭王筑黄金台招贤典故，抒发将士手提宝剑、誓死报效知遇之恩的炽烈豪情，悲壮慷慨。"
  },
  {
    lines: ["海日生残夜，", "江春入旧年。"],
    author: "唐 · 王湾", work: "《次北固山下》", genre: "古诗", stage: "初中语文",
    note: "残夜未消而红日已从海上涌出，旧年未尽而春意已先入江南。一“生”一“入”赋予时序蓬勃生机，蕴含辞旧迎新之哲理。"
  },
  {
    lines: ["山重水复疑无路，", "柳暗花明又一村。"],
    author: "宋 · 陆游", work: "《游山西村》", genre: "古诗", stage: "初中语文",
    note: "山峦重叠、溪水迂回仿佛已无前路，转弯处却见绿柳繁花、又现村庄。既写江南山行之趣，更喻困境中总藏转机。"
  },
  {
    lines: ["不畏浮云遮望眼，", "自缘身在最高层。"],
    author: "宋 · 王安石", work: "《登飞来峰》", genre: "古诗", stage: "初中语文",
    note: "不怕浮云遮挡远望的视线，只因自己已立于最高处。站位高则视野明，洋溢着青年改革家高瞻远瞩的自信与豪情。"
  },
  {
    lines: ["落红不是无情物，", "化作春泥更护花。"],
    author: "清 · 龚自珍", work: "《己亥杂诗（其五）》", genre: "古诗", stage: "初中语文",
    note: "以落花自喻：辞官离去并非绝情，而是化作春泥继续滋养新生花朵。格局宽广深沉，满含薪火相传的家国赤诚。"
  },
  {
    lines: ["人生自古谁无死？", "留取丹心照汗青。"],
    author: "宋 · 文天祥", work: "《过零丁洋》", genre: "古诗", stage: "初中语文",
    note: "直面生死而慷慨激昂，以赤诚丹心辉映青史。大义凛然、气贯长虹，千载之下读来依然令人肃然起敬。"
  },
  {
    lines: ["落木千山天远大，", "澄江一道月分明。"],
    author: "宋 · 黄庭坚", work: "《登快阁》", genre: "古诗", stage: "高中语文",
    note: "秋风落尽千山木叶，长天更显高远寥廓；澄澈江水蜿蜒如带，月色格外清朗分明。境界空阔高洁，一洗尘俗烦忧。"
  }
];

(() => {
  const slotLength = 8 * 3600 * 1000;
  const tzOffset = 8 * 3600 * 1000;
  let lastSlot = -1;
  let rotationTimer = null;

  function shuffledOrder(cycle, count) {
    let seed = (Math.imul(cycle, 0x9e3779b9) ^ 0x4f1bbcdc) || 1;
    const order = Array.from({ length: count }, (_, index) => index);
    for (let index = count - 1; index > 0; index--) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const pick = Math.floor(((seed >>> 0) / 4294967296) * (index + 1));
      [order[index], order[pick]] = [order[pick], order[index]];
    }
    return order;
  }

  function pickCurrentInscription(nowMs = Date.now()) {
    const count = workspaceInscriptions.length;
    const slot = Math.floor((nowMs + tzOffset) / slotLength);
    const cycle = Math.floor(slot / count);
    const order = shuffledOrder(cycle, count);
    const previous = shuffledOrder(cycle - 1, count);
    if (order[0] === previous[count - 1]) {
      [order[0], order[1]] = [order[1], order[0]];
    }
    const offset = ((slot % count) + count) % count;
    const nextBoundary = (slot + 1) * slotLength - tzOffset;
    return { slot, item: workspaceInscriptions[order[offset]], nextBoundary };
  }

  function renderInscriptionCard(figure, item) {
    const verse = figure.querySelector(".inscription-verse");
    if (verse) {
      verse.replaceChildren(...item.lines.map(text => {
        const p = document.createElement("p");
        p.textContent = text;
        return p;
      }));
    }
    const cite = figure.querySelector("figcaption cite");
    const sourceText = item.author + item.work;
    if (cite) cite.textContent = sourceText;
    figure.setAttribute("aria-label", item.lines.join("") + " —— " + sourceText + "（悬停查看诗词赏析）");

    let card = figure.querySelector(".poem-appreciation");
    if (!card) {
      card = document.createElement("aside");
      card.className = "poem-appreciation";
      card.setAttribute("aria-label", "诗词赏析");
      figure.append(card);
    }
    const head = document.createElement("div");
    head.className = "poem-appreciation-head";
    const source = document.createElement("strong");
    source.className = "poem-appreciation-source";
    source.textContent = sourceText;
    head.append(source);

    const quote = document.createElement("p");
    quote.className = "poem-appreciation-quote";
    quote.textContent = item.lines.join("");

    const note = document.createElement("p");
    note.className = "poem-appreciation-note";
    note.textContent = item.note;

    card.replaceChildren(head, quote, note);
  }

  let manualIndex = 0;
  document.querySelector("#next-verse").addEventListener("click",()=>{
    manualIndex = (manualIndex + 1) % workspaceInscriptions.length;
    const figure = document.querySelector(".portal-inscription");
    renderInscriptionCard(figure, workspaceInscriptions[manualIndex]);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      figure.animate([{opacity:.35},{opacity:1}],{duration:260});
    }
  });

  function updateInscription() {
    clearTimeout(rotationTimer);
    const { slot, item, nextBoundary } = pickCurrentInscription();
    if (slot !== lastSlot) {
      lastSlot = slot;
      manualIndex = workspaceInscriptions.indexOf(item);
      document.querySelectorAll(".left-inscription").forEach(figure => renderInscriptionCard(figure, item));
    }
    rotationTimer = setTimeout(updateInscription, Math.max(1000, Math.min(nextBoundary - Date.now() + 120, 6 * 3600 * 1000)));
  }

  // Touch-friendly toggle while desktop uses pure hover without clicking.
  document.addEventListener("click", event => {
    const figure = event.target.closest?.(".left-inscription");
    if (figure) {
      if (window.matchMedia("(hover: none)").matches && !event.target.closest(".poem-appreciation")) {
        figure.classList.toggle("is-open");
      }
      return;
    }
    document.querySelectorAll(".left-inscription.is-open").forEach(node => node.classList.remove("is-open"));
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateInscription();
  });

  updateInscription();
})();

