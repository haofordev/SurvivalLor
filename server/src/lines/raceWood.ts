/** Elf, dwarf, goblin, slime (race.ts FolkTalk). Tips must stay true to docs/GAME_RULES.md and the shared tables. */
import type { FolkTalk } from './race';

/** Measured, musical, amused by haste; time is counted in trees. */
export const ELF: FolkTalk = {
  hello: [
    'Đặt chân nhẹ thôi, {u}. Rễ ở đây còn đang ngủ.',
    'Gió báo có người tới từ nửa giờ trước. Chào {u}, {i} là {given}.',
    '{U} thở như người chạy trốn thời gian. Nghỉ đi, nó không đuổi tới tận đây đâu.',
  ],
  again: [
    '{p}! Lá ngoài lối vào vừa xôn xao, {i} biết ngay là {u}.',
    'Mới gặp {u} hôm nọ. Hay là mùa trước nhỉ? {I} hay nhầm hai thứ đó.',
    '{U} đi mà không gãy cành khô nào nữa rồi. Vài chục năm nữa là ra dáng Elf.',
  ],
  kin: 'Người của Cây Mẹ đây mà. Giọng {u} vẫn còn vần của Tán Cây, {i} nghe là nhớ nhà.',
  place: [
    'Nhà ở đây không ai đóng đinh. Bọn {i} xin cây một chỗ, rồi đợi cành uốn thành phòng, mất chừng sáu mươi năm.',
    'Cầu treo ở {home} rung theo bước chân người đi. Người gác nghe nhịp là biết ai đang say.',
    'Cây Mẹ già hơn mọi cuốn sách. Mỗi vị trưởng lão qua đời, trên thân cây lại thêm một mắt gỗ biết khép.',
    'Đêm xuống, mỗi hiên nhà treo một chiếc đèn lá. Đèn nào tắt là hàng xóm sang gõ cửa hỏi thăm.',
    'Người lùn khoe tường đá của họ đứng được nghìn năm. Tường nhà {i} thì nghìn năm vẫn còn lớn thêm.',
  ],
  origin: [
    '{I} sinh vào năm hoa trăng nở hai lần. Mẹ {i} bảo đó là điềm lành, bà ngoại bảo đó là do mưa nhiều.',
    'Bảy mươi năm đầu đời {i} học đàn. Rồi thầy nói {i} có đôi tai rất tốt, để làm nghề khác.',
  ],
  past: [
    '{I} từng quen một người thợ săn loài người, thân lắm. {I} đi học nghề một chuyến, lúc về ghé thăm thì cháu nội người ấy ra mở cửa.',
    'Hôm bầu trời đỏ lên vì thí nghiệm của loài người, ba trăm cây bên rìa rừng cháy trong một đêm. {I} vẫn thuộc tên từng cây.',
  ],
  secret: 'Người ta tưởng Elf không vội vì còn nhiều thời gian. Thật ra {i} không vội vì sợ. Đi nhanh quá, những người như {u} sẽ thành ký ức trước khi {i} kịp nhìn kỹ.',
  dream: '{I} muốn trồng một cây ngay trên nền nhà máy cũ, rồi đợi nó cao bằng ống khói. Bốn trăm năm thôi, {i} sắp xếp được.',
  mood: [
    'Hôm nay có một chiếc lá rơi, bay mãi mới tới đất. Cả buổi {i} chỉ xem có thế, và không thấy phí chút nào.',
    'Dây đàn lại chùng. Trời sắp ẩm, hoặc {i} sắp buồn. Để mai xem đoán nào đúng.',
    'Bọn trẻ thi trèo lên ngọn cao nhất. {I} phải làm mặt nghiêm, dù kỷ lục vẫn là của {i}.',
  ],
  work: [
    'Gai Máu là những Elf tin rằng rừng chỉ cần được tưới bằng máu người lạ. Dẹp bớt chúng, Hội Đồng Tán Cây sẽ nhớ tên {u}.',
    'Lá trăng mọc trên dây leo quanh Tán Cây Cổ, tay không cũng hái được. Hái chừa gốc, mùa sau nó lại lên.',
    'Kéo căng cung thì giữ hết một hơi thở hãy thả. Mũi tên đầy lực xuyên được cả con đứng sau.',
    'Hội Đồng quý người biết sửa hơn người biết phá. Vá giúp một công trình trong thành, chút lòng thành ấy được ghi lại đấy.',
  ],
  rumor: ['Lũ chim kể lại, mà chim thì không biết thêu dệt:', 'Rễ cây nối nhau rất xa, nên {i} nghe được rằng:', 'Một bài hát mới về từ phía xa, trong đó có câu:'],
  low: [
    'Rừng nhớ từng nhát rìu, {u} ạ, và rừng đã nhắc tới {u}. Đứng đó, đừng chạm vào cây.',
    'Mấy mũi tên trên cao kia đang nhìn {u}. Muốn chúng nhìn chỗ khác thì hãy làm một việc tốt cho Hội Đồng.',
  ],
  high: [
    'Trưởng lão đã khắc tên {u} lên cầu lá thứ chín. Cả đời {i} mới thấy khắc tên người ngoài đúng ba lần.',
    '{p}, hôm nay nhạc công đổi bài khi thấy {u} bước vào. Đó là bài dành cho người nhà.',
  ],
  away: [
    '{I} ghé {visiting} vài hôm. Nhà cửa ở đây đứng im thin thít, chẳng đung đưa gì cả, đêm {i} nằm mãi không ngủ được.',
    'Xa Tán Cây, {i} mang theo một chiếc lá khô trong túi áo. Ở {visiting} ai cũng tốt, chỉ có gió là nói giọng lạ.',
  ],
  envoy: '{I} đứng ngoài cổng thay mặt Hội Đồng. Rừng tha thứ chậm, nhưng có tha thứ. Hãy để lại một món cống phẩm, coi như một hạt giống.',
};

/** Blunt, oath-bound, measures everything, beer and grudges. */
export const DWARF: FolkTalk = {
  hello: [
    'Đứng thẳng lên cho {i} xem. Ừ, khung xương tốt, giày thì vứt đi được rồi. Chào {u}.',
    '{given}, con nhà bảy đời giữ lửa. {U} nói tên đi, ở đây không ai uống bia với người không tên.',
    'Cúi đầu xuống kìa! ... Muộn rồi. Cái xà đó cũng chào {u} đấy.',
  ],
  again: [
    '{p}! Cốc của {u} vẫn treo trên móc, chưa ai dám đụng vào.',
    'Nghe tiếng giày là {i} biết. Đế bên trái của {u} mòn hơn bên phải đúng một phân.',
    'Ngồi xuống, {u}. {I} đang cần người làm chứng là cái đe này không hề nghiêng.',
  ],
  kin: 'Râu đá phù hộ! Người trong núi với nhau thì khỏi khách sáo. {U} thuộc thị tộc nào, bia đậm hay bia nhạt?',
  place: [
    'Cột nào ở {home} cũng khắc một lời thề. Cột càng to thì người thề càng say.',
    'Lửa ở Đại Lò chưa tắt từ thời ông cố của ông cố {i}. Người trông lửa làm đám cưới cũng làm ngay cạnh lò.',
    'Ở đây nhà nào cũng biết hàng xóm đục đẽo gì, vì cả quả núi rung theo. Ngủ quen rồi thì yên quá lại mất ngủ.',
    'Đi lạc thì áp tay vào vách. Vách ấm là gần lò rèn, vách lạnh là gần mộ, vách ướt là {u} tìm ra hầm bia rồi.',
    'Bọn yêu tinh Rễ Sắt đào hầm ngay dưới sàn nhà {i}. {I} không giận. {I} chỉ ghi vào Sổ Thù thôi, trang bốn mươi hai.',
  ],
  origin: [
    'Thử thách ra nghề của {i} là rèn một cái khóa mà cha {i} không mở được. Ông mở được. Bằng rìu.',
    '{I} sinh ngay giữa ca làm. Mẹ {i} nghỉ đúng một buổi, rồi treo nôi lên cần trục.',
  ],
  past: [
    'Đợt sập hầm Bắc, bọn {i} gõ vào đá suốt ba ngày để người bên kia biết là đang đào tới. Ngày thứ tư, họ vẫn gõ lại. {I} chưa nghe tiếng nào hay hơn.',
    'Anh họ {i} bỏ lời thề, theo bọn Kẻ Phá Thề. Tên anh ấy bị đục khỏi vách nhà. Chỗ đó giờ lõm vào, ngày nào {i} cũng đi ngang.',
  ],
  secret: 'Đừng nói với ai trong thị tộc: {i} sợ hầm tối. Ngày nào {i} cũng xuống, ngày nào cũng sợ, rồi ngày nào cũng xuống. {I} nghĩ can đảm chắc chỉ là vậy.',
  dream: '{I} muốn đúc một quả chuông mà gõ ở {home} thì ngoài đồng cỏ của loài người cũng nghe. Để hai bên biết giờ nào nghỉ tay uống bia.',
  mood: [
    'Lò đủ nóng, bia đủ lạnh. Đừng hỏi thêm kẻo xui.',
    'Sáng nay {i} cãi nhau với một tảng đá. Tới trưa thì nó nứt. {I} thắng.',
    'Vợ chồng nhà bên lại giận nhau, búa gõ lệch nhịp cả buổi. Nhức hết cả răng.',
  ],
  work: [
    'Quặng mithril trong Đại Sảnh Lò Đá phải dùng cuốc mà đập. Tay không gõ vào chỉ tổ làm đá nó cười.',
    'Rèn đồ mà tay nghề vừa đủ thì hay ra món kém. Hơn yêu cầu vài chục cấp thợ, lúc ấy hãy mơ tới kiệt tác.',
    'Đồ hỏng thì sửa chứ đừng bỏ. Mang tới đúng công trình làm ra nó, tốn ít nguyên liệu mà giữ nguyên cấp nâng.',
    'Kẻ Phá Thề còn lảng vảng ngoài hầm. Hạ chúng thì Lò Đá coi trọng {u} hơn, chuyện đó khắc vào đá được.',
  ],
  rumor: ['Chuyện này nghe ở quán bia, cốc thứ hai thôi, nên còn tin được:', 'Đá truyền âm xa lắm. {I} áp tai vào vách và nghe thấy:', '{I} thề trên cái đe nhà mình là có người kể:'],
  low: [
    'Tên {u} nằm trong Sổ Thù, trang mới nhất, mực còn ướt. Muốn gạch đi thì làm việc cho ra mồ hôi vào.',
    'Bia ở đây hết rồi. Hết với riêng {u} thôi.',
  ],
  high: [
    'Vua Borin cho {u} được chạm vào Đại Lò. {I} làm mười hai năm mới được chạm. {I} không ghen. Có ghen một chút.',
    'Từ nay ai trong núi hỏi thì cứ nói {u} là người của thị tộc {i}. Có thiếu râu thì {i} cũng bỏ qua.',
  ],
  away: [
    '{I} sang {visiting} xem người ta xây dựng. Có bức tường nghiêng nửa phân. {I} không nói gì cả. {I} đã nói với năm người.',
    'Bia ở {visiting} uống như nước rửa cốc. {I} uống bốn cốc cho chắc rồi mới dám kết luận.',
  ],
  envoy: 'Vua cử {i} ra ngồi ngoài cổng, vì {i} kiên nhẫn nhất. {I} đã đếm hết gạch. Có cống phẩm thì đặt lên cân, đủ là {i} gạch bớt một dòng trong Sổ Thù.',
};

/** Fast southern chatter, bargains, gadgets, pride in thrift. */
export const GOBLIN: FolkTalk = {
  hello: [
    'Ê ê, đừng giẫm! Cái đó còn xài được. Cái gì ở đây cũng còn xài được hết á. Chào {u}, {i} là {given}!',
    'Khách mới! Khách mới được giảm giá. {I} tăng giá lên trước rồi mới giảm, công bằng quá trời.',
    'Đầu óc {u} ở trên cao đó có lạnh không? Cúi xuống đây nói chuyện nè.',
  ],
  again: [
    '{p}! {I} mới nói với cái ấm là {u} sắp tới. Nó hổng tin, giờ nó nợ {i} một xu.',
    'Trời đất, {u} còn nguyên hai tay hai chân luôn! Bữa trước {i} bán bảo hiểm cho {u} là lời rồi.',
    '{U} tới đúng lúc ghê, giữ giùm sợi dây đỏ này. Đừng buông nghen. Hỏi chi, cứ đừng buông.',
  ],
  kin: 'Ủa, tai nhọn mũi nhọn, người mình nè! Khỏi trả giá, {i} nói giá thiệt luôn. Nói chơi đó, trả giá đi, vậy mới vui!',
  place: [
    'Cả {home} dựng bằng đồ người ta vứt. Trần quán nấu ăn kia là đáy tàu, còn cái tàu ở đâu ra thì đừng hỏi.',
    'Đường ray chạy khắp hang đó. Có đoạn chưa nối, mà nhảy trúng thì vẫn tính là nối rồi.',
    'Nấm sáng rọi đèn cho cả khu, khỏi tốn dầu. Nấm tắt là nó đói, nấm nháy là {u} nên chạy.',
    'Mỗi bang giữ một dãy hàng. Bang Ốc Vít bán ốc, bang Ấm Sôi bán trà, bang Vô Tội bán đồ hổng rõ nguồn gốc.',
    'Người ta nói hang yêu tinh hôi. {I} đi lên trên kia rồi, cỏ với hoa mới hôi. Ở dưới này thơm mùi dầu máy.',
  ],
  origin: [
    'Hồi bé xíu {i} đổi cái răng sữa lấy một cây đinh, đổi cây đinh lấy cái bánh xe. Giờ {i} có nguyên cái sạp. Còn cái răng nghe đâu bán lại được ba xu!',
    'Nhà {i} mười bảy anh em, ngủ chung một cái nồi. Nồi lớn nghen! Ai dậy trễ thì thành người rửa nồi. {I} rửa sáu năm.',
  ],
  past: [
    'Có lần {i} ráp cái máy bay từ quạt trần. Nó bay thiệt đó! Hai giây. Vậy mà trong hai giây đó {i} thấy được cái ngọn cây của tụi Elf.',
    'Anh Ba của {i} theo Băng Mũ Đỏ, nói đi cướp mau giàu hơn đi buôn. {I} vẫn để dành cho ảnh một chỗ trong sạp, nhỏ thôi, phòng khi ảnh mỏi chân.',
  ],
  secret: '{I} nói nhỏ nè: {i} giữ một món hổng bao giờ bán. Người ta trả tới ba trăm xu lận. Nó là cái nút chai thôi, mà má đưa cho. Hồi đó {i} khóc, má hổng còn gì khác để dỗ.',
  dream: '{I} muốn làm cái cầu tuột từ ngọn cây của tụi Elf thẳng xuống {home}. Hai bên ghét nhau hoài, tuột chung một bữa là cười hết trơn.',
  mood: [
    'Lời hai xu, lỗ một xu, bị rượt một lần. Bữa nay ngon lành!',
    'Cái máy pha trà mới phun ra bánh mì. {I} đâu có bỏ bánh mì vô. Đang tính bán nó mắc hơn.',
    '{I} mới dọn sạp, kiếm lại được cái chân ghế mất hồi năm ngoái. Giờ thì thiếu cái ghế.',
  ],
  work: [
    'Coi nè: thương nhân sắp hết món nào là mua vô món đó cao giá nhất. Đi vòng vòng ngó kho người ta trước rồi hẵng bán.',
    'Nấm sáng mọc thành cụm trong Hang Rễ Sắt, tay không cũng hái được. Hái xong thì trả giá, đừng có ăn sống!',
    'Băng Mũ Đỏ làm xấu mặt cả tộc. {U} đập tụi nó thì Liên Minh ghi công, mỗi ngày ghi tới ba mươi mạng.',
    'Muốn được lòng Rễ Sắt thì buôn bán đều đều vô. Mỗi ngày một ít thôi, mua một lần cả đống cũng hổng được cộng thêm.',
  ],
  rumor: ['Tin này đáng năm xu, tính {u} không xu, còn nợ {i} năm xu nghen:', '{I} đâu có nghe lén, cái ống nước nó tự kể mà:', 'Hàng nóng, mới ra khỏi miệng người ta luôn:'],
  low: [
    'Bang chủ dặn: thấy {u} là đếm lại hàng. {I} đang đếm nè. Một, hai... đứng xa cái thúng ra coi!',
    'Giá cho {u} hả? Mắc hơn người ta. Giá niềm tin đó, mà niềm tin vô {u} thì bán hết rồi. Kiếm việc gì tốt làm đi rồi tính.',
  ],
  high: [
    'Cả bang gọi {u} là "đứa cao cao của mình" đó. Lên tới cỡ này là được xài chung khăn lau miệng rồi, vinh dự lắm nghen!',
    '{p} tới là {i} cất đồ dỏm, đem đồ thiệt ra liền. Ủa, nãy giờ hổng có ai nghe chớ?',
  ],
  away: [
    '{I} qua {visiting} buôn chuyến này. Dân ở đây vứt đồ còn tốt quá trời, {i} xúc động muốn khóc luôn á.',
    'Ở {visiting} người ta mua cái gì là trả đúng giá ghi trên bảng. Hổng trả giá! {I} sợ quá, hai đêm nay ngủ hổng yên.',
  ],
  envoy: '{I} là sứ giả đàng hoàng nghen, có cái nón nè! {U} lỡ làm mích lòng Bà Trùm chớ gì? Đưa cống phẩm đây, {i} đưa tận tay, hao hụt chút xíu thôi.',
};

/** Soft, literal, curious about bones and shapes; one shared pool of memory. */
export const SLIME: FolkTalk = {
  hello: [
    'Chào {u}. Bắt tay được không? Hơi ướt một chút. ... Đấy, {i} trả lại ngón tay cho {u} rồi.',
    'Blúp. À, xin lỗi, ý {i} là xin chào. {I} tên {given}, đang tập nói bằng miệng.',
    '{U} có xương thật à? Bao nhiêu cái? Chúng nó có hòa thuận với nhau không?',
  ],
  again: [
    '{p}! {I} tròn lên từ nãy tới giờ vì vui đấy, {u} có thấy không?',
    'Mặt nước vừa gợn đúng hình {u}, nên {i} ra đón.',
    '{I} đã học thêm một nét mặt mới để cho {u} xem. Đây. ... Nó là "ngạc nhiên". Hay "đau bụng", {i} chưa phân biệt được.',
  ],
  kin: 'Ồ, cùng một hồ rồi! Chạm một cái nhé. ... Ừ, giờ thì {i} biết hôm qua {u} ăn gì.',
  place: [
    'Ở {home}, ai mệt thì tan vào hồ chung. Sáng ra đông lại, có khi nhầm chút ký ức của người bên cạnh. Trả lại là xong.',
    'Pha lê ở đây lớn lên theo tiếng ngân. Hát buồn thì nó mọc nhọn, nên bọn {i} chỉ hát ru thôi.',
    'Nhà bọn {i} không có cầu thang, có dốc. Khách hai chân hay ngã, bọn {i} đứng dưới đỡ. Êm lắm.',
    'Mỗi vách pha lê giữ một âm thanh. Áp tai vào góc kia đi, có tiếng mưa của một trăm năm trước.',
    'Người ta hay nhầm bọn {i} với Bầy Nhớt Hoang. Dễ phân biệt lắm: {i} biết xin phép trước khi nuốt đồ của {u}.',
  ],
  origin: [
    '{I} là một giọt rơi từ trần động, đúng vào lúc có ai đó đang cười. Vì vậy {i} học cười trước khi học nhìn.',
    'Lần đầu giữ hình người, {i} quên mất cái lưng. Đi đứng cả ngày mới có người ngại ngùng nói cho biết.',
  ],
  past: [
    'Có một người thợ mỏ bị lạc, ngủ cạnh {i} ba đêm cho đỡ rét. Lúc về, chú ấy để lại chiếc cúc áo. Nó vẫn nổi trong người {i}, bên trái, {u} nhìn nghiêng là thấy.',
    'Năm nước đầm đổi màu, một góc hồ chung không ngân nữa. Bọn {i} vẫn chừa im lặng cho nó ở giữa bài hát, đúng bốn nhịp.',
  ],
  secret: '{I} hơi sợ mình không phải là một người, chỉ là nước đang bắt chước. Nhưng rồi {u} tới, {i} thấy nặng ở giữa ngực, chỗ chẳng có gì cả. Nước thì đâu có như vậy, phải không?',
  dream: '{I} muốn một lần giữ được hình bông tuyết trọn một ngày. Nó khó vô cùng, vì cứ thấy đẹp là {i} vui, mà vui thì tan mất.',
  mood: [
    'Hôm nay {i} trong lắm, nhìn xuyên qua đọc được cả sách.',
    'Trưa nay {i} lỡ nuốt cái thìa. Nó đang trôi ở đây này. Chờ chút, rồi nó cũng ra thôi.',
    'Bọn {i} vừa tập ngân ba giọng. Giọng thứ tư là do cái hang tự hát thêm.',
  ],
  work: [
    'Mảnh lăng kính nằm trong những cụm pha lê, phải có cuốc mới lấy được. Gõ xong thì cảm ơn một câu, pha lê nghe được đấy.',
    'Bầy Nhớt Hoang quên mất cách nói chuyện rồi. {U} ngăn chúng lại thì Cộng Đồng biết ơn, mà bọn {i} cũng đỡ buồn.',
    'Trong Động Pha Lê có bùn độc, giẫm vào vừa chậm vừa đau. Thuốc giải làm từ túi độc và quả mọng, mang theo vài lọ.',
    'Tộc Slime thân mềm nên khát chậm hơn. Ai có xương thì nhớ mang thêm nước, đừng nhìn {i} mà bắt chước.',
  ],
  rumor: ['Có một gợn sóng đi rất xa mới tới được hồ này, nó mang theo chuyện:', 'Người bên cạnh {i} trong hồ biết chuyện này, nên sáng ra {i} cũng biết:', 'Vách pha lê ngân lại lời một người lữ hành:'],
  low: [
    'Nước đục lên khi {u} tới gần. {I} không ghét {u} đâu. Chỉ là {i} đang lùi, lùi thật chậm cho lịch sự.',
    'Hồ nhớ hết, mà hồ thì là tất cả bọn {i}. {U} làm một việc hiền lành đi, hồ sẽ trong lại.',
  ],
  high: [
    'Mẫu Thể cho phép {u} thả một ký ức vào hồ chung. Chọn cái nào vui vui ấy nhé, vì ai cũng sẽ mơ thấy nó.',
    'Bọn trẻ bên {i} đang tập giữ hình giống {p}. Có đứa được cái mũi rồi, hơi to thôi.',
  ],
  away: [
    '{I} đang thăm {visiting}. Ở đây khô quá, tối phải ngủ trong một cái xô. Người ta cho mượn cái xô đẹp nhất, {i} cảm động lắm.',
    'Đi xa hồ, trong đầu chỉ còn một giọng thôi. Ở {visiting} {i} mới biết giọng của riêng mình nghe ra sao.',
  ],
  envoy: 'Mẫu Thể bảo {i} ngồi ngoài cổng đợi {u}. {I} đợi giỏi lắm, đã thành vũng rồi. {U} đưa cống phẩm thì {i} mang vào, nước sẽ bớt đục.',
};

/** Fairies: tiny, quick, curious; everything is measured in petals and dares. They live among the elves of the canopy. */
export const FAIRY: FolkTalk = {
  hello: [
    'Oa, {u} to thế! À không, tại {i} nhỏ. Chào {u}, {i} là {given}.',
    'Đứng yên nào, phấn của {i} dính lên mũi {u} rồi. Hắt hơi là ba ngày gặp may đấy.',
    '{U} có mang gì ngọt không? Không à? Thôi, {i} vẫn chào.',
  ],
  again: [
    '{p}! {I} đang đếm xem mất mấy cánh hoa thì {u} quay lại. Mười bảy!',
    'Lại là {u}! {I} đã kể cho cả bụi hoa nghe về {u} rồi, giờ tụi nó đòi gặp.',
    'Vai của {u} trống kìa. {I} đậu nhờ một lát nhé.',
  ],
  kin: 'Ơ, cánh của {u} cũng rung khi vui kìa! Người mình đây rồi. Tối nay ra đua với đom đóm không?',
  place: [
    'Nhà {i} ở trong một cái nụ. Sáng nó nở thì phải dậy, muốn ngủ nướng cũng chịu.',
    'Elf cho bọn {i} ở nhờ các tầng lá cao nhất. Đổi lại, bọn {i} gọi hoa dậy đúng mùa.',
    'Ở {home}, đèn lá nào nhấp nháy tức là có người của {i} đang ngủ quên trong đó.',
    'Gió ở Tán Cây có đường hẳn hoi. Bay nhầm làn là bị chim mắng.',
    'Dưới gốc Cây Mẹ có một vòng nấm. Đừng bước vào lúc trăng tròn, bọn {i} đang họp.',
  ],
  origin: [
    '{I} sinh ra từ tiếng cười đầu tiên của một mùa xuân. Nghe điêu nhỉ? Mẹ {i} bảo thế mà.',
    'Hồi nhỏ {i} rơi khỏi tổ, được một con ong chở về. Từ đó {i} không bao giờ ăn trộm mật nữa. Ít khi thôi.',
  ],
  past: [
    '{I} từng có một vườn hoa ngoài bìa rừng. Đêm trời đỏ, hoa héo cả. {I} còn giữ một hạt, chưa dám gieo.',
    'Có lần {i} đậu nhầm vào mũ một tên xác sống. Bay đi được, nhưng cánh trái giờ vẫn hơi lệch.',
  ],
  secret: 'Bọn {i} cười nhiều vì cười thì cánh mới sáng. Hôm nào {u} thấy {i} không sáng, đừng hỏi gì cả, cứ ngồi cạnh là được.',
  dream: '{I} muốn bay tới Quần Đảo Thiên Không, hái một ngôi sao bé thôi, về treo trong nụ nhà mình.',
  mood: [
    'Hôm nay {i} thắng một con chuồn chuồn. Nó bảo nó nhường. Còn lâu!',
    'Trời ẩm thì cánh nặng. {I} phơi cả buổi mới bay nổi một đoạn.',
    'Có đứa giấu mất chiếc giày của {i}. {I} đang giả vờ không biết, để nó sốt ruột.',
  ],
  work: [
    'Nấm và thảo dược mọc lại sau chừng hai mươi phút. Hái một vòng rồi quay lại là có tiếp.',
    'Ban đêm đừng ra xa nhà nhé. Từ trên cao {i} thấy xác sống kéo theo người đi lạc, đông lắm.',
    'Bọn Gai Máu hay chặn đường trong rừng. Dẹp bớt chúng thì Hội Đồng Tán Cây quý {u} hơn đấy.',
    'Gieo hạt xong nhớ tưới. Cây khát thì đứng im, chờ cả ngày cũng không lớn.',
  ],
  rumor: ['Hoa mách nhau, {i} nghe lỏm được:', 'Bí mật nhé, mà thật ra ai cũng biết rồi:', 'Một con bướm thề với {i} rằng:'],
  low: [
    'Hoa khép lại khi {u} đi qua. {I} cũng đứng xa một chút vậy.',
    'Người ta dặn {i} đừng nói chuyện với {u}. {I} đang không nói đấy nhé, chỉ nghĩ to thôi.',
  ],
  high: [
    'Bọn {i} đặt tên {u} cho một loài hoa rồi! Nó hơi có gai, nhưng thơm lắm.',
    '{p}! Tối nay vòng nấm có một chỗ dành cho {u}. Người ngoài chưa ai được mời đâu.',
  ],
  away: [
    '{I} sang {visiting} chơi. Ở đây cửa sổ nhiều kính quá, {i} đâm vào ba lần rồi.',
    '{visiting} vui, mà ít hoa. {I} ngủ tạm trong một chiếc mũ, mong chủ nó không đội.',
  ],
  envoy: '{I} được cử ra đây vì bay nhanh, lỡ {u} nổi giận còn chạy kịp. Để lại chút cống phẩm đi, Hội Đồng mềm lòng lắm.',
};
