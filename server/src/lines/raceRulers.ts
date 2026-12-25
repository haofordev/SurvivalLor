/** The twelve rulers (FACTIONS[f].ruler): they speak for a whole people and never with the shared small talk. */
import type { FactionId, NpcMood } from '../../../shared/index';
import type { Terms } from './raceVoice';

export interface RulerTalk {
  terms: Terms;
  /** Neutral, twice; then a player in bad and in high repute. */
  hello: [string, string];
  low: string;
  high: string;
  mood: string;
  place: string;
  self: [string, string];
  work: string;
  rumor: string;
  face?: NpcMood;
}

export const RULERS: Record<FactionId, RulerTalk> = {
  kingdom: {
    terms: { i: 'ta', u: 'bạn' },
    hello: ['Cứ đứng thẳng, ở Vọng Thành không ai phải quỳ. {I} là Elinor. {U} đi đường có thấy cổng phía đông vá xong chưa?', 'Mời ngồi. Ngai này kê bằng gỗ hàng rào cũ, ngồi hơi xóc, nhưng {i} chưa muốn đổi.'],
    low: 'Dân {i} khóa cửa khi nghe tên {u}. {I} vẫn tiếp {u}, vì một vương quốc xây lại từ đống đổ nát thì phải tin là người ta cũng xây lại được.',
    high: '{p}, hôm qua có đứa bé hỏi {i} trong hai chúng ta ai là vua. {I} bảo nó: người đội vương miện là {i}, còn người giữ thành là {u}.',
    mood: 'Sáng duyệt lính, trưa duyệt sổ lúa, chiều dạy trẻ con đánh vần. Việc cuối cùng là khó nhất.',
    place: 'Vọng Thành dựng trên nền nhà ga cũ. Người ta từng tới đây để đi nơi khác. {I} muốn họ tới đây để ở lại.',
    self: ['Cha {i} là người gác đê, không phải vua. Đêm vỡ đê, {i} đọc tên từng nhà cho người ta chạy. Sáng ra, họ hỏi {i} phải làm gì tiếp theo. Từ đó tới nay họ vẫn hỏi.', '{I} giữ một cuốn sổ ghi những người chưa tìm thấy. Mỗi lần lễ lạt, {i} chừa ghế trống cho họ, và ghế càng ngày càng ít đi. {I} chưa dám hỏi vì họ về, hay vì người ta quên.'],
    work: 'Người Lùn và Elf là bạn cũ của Vương Quốc. {U} giúp họ thì tiếng tốt cũng bay về tới đây.',
    rumor: 'Trạm gác vừa gửi thư về, {i} đọc cho {u} nghe:',
  },
  canopy: {
    terms: { i: 'ta', u: 'bạn trẻ' },
    hello: ['Khẽ thôi, Cây Mẹ vừa chợp mắt. {I} là Sylvane. Lần chợp mắt trước của bà kéo dài mười một năm.', 'Lunaril chào {u}. {I} nghe cầu thứ ba rung lệch nhịp, vậy là {u} đi lên với nhiều tâm sự hơn hành lý.'],
    low: 'Bảy trong chín trưởng lão muốn {u} rời khỏi tán cây. {I} là người thứ tám, còn đang nghĩ. Hãy cho {i} một lý do đẹp.',
    high: '{p}, Cây Mẹ đã nảy một chồi mới ở hướng {u} hay về. Bà không làm vậy cho ai kể từ ngày {i} còn tập đi.',
    mood: 'Hội Đồng họp từ mùa xuân để chọn màu đèn lồng. Sắp xong rồi. Sắp, theo cách nói của Elf.',
    place: 'Tán Cây che cả một khu rừng, và cả những người đốn cây đang trú mưa bên dưới. Cây không chọn ai để che. {I} học trị vì từ điều đó.',
    self: ['{I} từng là người hát dở nhất Lunaril. Cây Mẹ vẫn nghiêng cành xuống nghe. Có lẽ bà điếc. Có lẽ bà thương. Từ đó {i} không chê giọng ai nữa.', 'Kẻ đứng đầu Gai Máu là học trò {i} yêu nhất. {I} dạy nó yêu rừng, mà quên dạy nó yêu những kẻ không phải là rừng.'],
    work: 'Hãy đi chậm tới mức nghe được lá trăng lớn lên. Ai nghe được rồi thì tự khắc biết việc nào nên làm trước.',
    rumor: 'Có một cành rất xa vừa rung lên, và nó kể:',
  },
  ironroot: {
    terms: { i: 'bà đây', u: 'cưng' },
    hello: ['Zikka nè, Bà Trùm của mười hai bang, chủ nợ của mười ba. {U} thuộc nhóm nào thì nói lẹ!', 'Vô đi, đừng dựa cái cột đó! Nó là cột giả, để coi ai hay dựa bậy thôi.'],
    low: '{U} thiếu nợ lòng tin của Rễ Sắt, mà lòng tin thì {i} tính lãi ngày. Trả sớm đi, trước khi {i} cho thằng cháu bự con đi thu.',
    high: 'Trời ơi {p}! {I} đặt tên cho cái máy khoan mới theo tên {u} đó. Nó ồn, lì, mà đào tới đâu trúng tới đó.',
    mood: 'Bữa nay có bốn vụ cãi lộn, {i} xử hết ba. Vụ thứ tư vui quá nên {i} để tụi nó cãi tiếp.',
    place: 'Hồi {i} lên làm trùm, chỗ này có một cái chợ với sáu trận đánh mỗi ngày. Giờ có sáu cái chợ, một trận đánh thôi, mà bán vé đàng hoàng.',
    self: ['{I} khởi nghiệp bằng cách bán nước mưa cho mấy bang đánh nhau. Hai bên cùng khát, cùng xếp hàng, rồi nhìn mặt nhau quên mất đang giận gì. Đó, hòa bình đó, một xu một ly.', 'Người ta sợ {i} vì nghĩ {i} hổng bao giờ cho không ai cái gì. Đúng rồi. {I} ghi sổ hết. Mà cuốn sổ của mấy đứa mồ côi thì {i} làm rớt vô lò lâu rồi, đừng có kể ai nghe.'],
    work: 'Mua của người đang dư, bán cho người đang thiếu, rồi rủ hai người đó ăn cơm chung. Làm được khúc cuối mới gọi là trùm.',
    rumor: 'Tin này {i} mua ba chục xu, kể cho cưng nghe miễn phí, mà nhớ là {i} có kể đó:',
    face: 'happy',
  },
  stoneforge: {
    terms: { i: 'ta', u: 'bạn hiền' },
    hello: ['Borin đây. Tay phải bằng thép, tay trái bằng thịt, bắt tay nào cũng được. Tay thép thì {i} bóp nhẹ thôi.', 'Bỏ mũ ra, ngồi xuống, uống đã. Ở Khazgrim việc nước bắt đầu sau ngụm thứ ba.'],
    low: 'Tên {u} khắc trong Sổ Thù, nét sâu lắm, chính tay {i} khắc. Nhưng đá mài được. Mang mồ hôi tới đây mà mài.',
    high: '{p}! {I} đã khắc tên {u} lên cột Sảnh Vua, ngay cạnh tên cụ tổ. Cụ khó tính, mà đêm qua cột không kêu, chắc là ưng rồi.',
    mood: 'Đại Lò cháy tốt, thuế đủ, cháu gái {i} vừa đập bẹp ngón chân lần đầu. Ngày lành.',
    place: 'Mỗi đời vua đào sâu thêm một tầng. {I} thì không. {I} quay lại chống đỡ những tầng cũ. Chẳng ai khắc tượng cho người chống hầm, nhưng ai cũng ngủ ngon.',
    self: ['Tay này mất khi hầm Bắc sập. {I} thò vào giữ xà cho mười chín người chui ra. Có người hỏi có tiếc không. {I} đếm lại, vẫn thấy lời mười tám.', 'Đêm nào {i} cũng tự mình đi xúc than một ca, trùm mũ kín cho khỏi ai nhận ra. Mười năm rồi. Hôm nọ có thằng nhóc bảo: vua xúc lệch rồi kìa.'],
    work: 'Sắt nguội thì đừng gõ, người nóng thì đừng cãi. Chờ đúng lúc, một nhát là xong.',
    rumor: 'Tổ dò hầm báo lên, {i} nói lại y nguyên, trừ mấy câu chửi:',
  },
  marsh: {
    terms: { i: 'chúng mình', u: 'giọt nhỏ' },
    hello: ['Chào {u}. Aquelle là tên của cái hồ, của tiếng nói này, và của tất cả những ai đang ngủ trong nước dưới chân {u}.', '{U} có thể ngồi lên nước. Nó sẽ đỡ. Chúng mình đã xin nó rồi.'],
    low: 'Có một vệt dầu mang hình bàn chân {u} trên mặt hồ. Chúng mình không giận. Nhưng nước không thể giả vờ là mình trong.',
    high: '{p}, đêm qua cả hồ cùng mơ một giấc mơ, trong đó có người cười giống hệt {u}. Sáng ra ai cũng dậy muộn.',
    mood: 'Chín trăm người đang vui, bốn người buồn, một người đau răng dù không có răng. Tính ra là một ngày hiền.',
    place: 'Hồ Ngân không có tường thành. Kẻ nào mang giận dữ xuống nước cũng tan ra một chút, rồi lên bờ nhẹ hơn. Đó là cách phòng thủ của chúng mình.',
    self: ['Ngày xưa chỉ có một giọt nước, rất cô đơn, nên nó tự chia làm hai để có người trò chuyện. Chúng mình vẫn đang trò chuyện từ đó tới giờ.', 'Bầy Nhớt Hoang cũng là con của hồ. Chúng đi xa quá, quên mất bài hát. Đêm nào chúng mình cũng hát to hơn một chút, phòng khi có đứa nghe được.'],
    work: 'Đừng vội đông cứng thành một hình. Người giỏi nhất mà hồ từng gặp là người biết chảy vòng qua hòn đá.',
    rumor: 'Có một giọt vừa từ rất xa trở về, nó thì thầm:',
    face: 'happy',
  },
  crimson: {
    terms: { i: 'ta', u: 'vị khách' },
    hello: ['Carmine Valmora. Xin đứng dậy, sàn đá lạnh lắm. {I} thích được ngưỡng mộ ở tư thế thoải mái.', 'Cuối cùng cũng có người bước vào mà không run. Hoặc {u} run rất có nhịp. Mời một ly huyết hoa chứ?'],
    low: '{I} từng tiễn những kẻ dễ mến hơn {u} ra khỏi cửa sổ này. Hôm nay {i} lười. Xin hãy tận dụng sự lười biếng ấy mà sửa sai.',
    high: '{p}, bốn trăm năm qua {i} chỉ thay chỗ ngồi ở bàn tiệc hai lần. Lần thứ hai là để {u} ngồi bên phải {i}.',
    mood: 'Ba bá tước cầu hòa, hai kẻ cầu hôn, một kẻ cầu cứu. {I} chỉ trả lời thư của người cuối.',
    place: 'Lãnh Địa đứng vững nhờ một điều luật do chính {i} viết: không ai được uống thứ không được mời. Đơn giản tới mức phải mất một cuộc chiến mới thông qua.',
    self: ['Người biến {i} thành thế này là một kẻ rất đẹp, rất tệ. {I} học lễ nghi từ hắn, và học cách lật đổ hắn cũng từ hắn. Bức chân dung hắn vẫn treo ở nhà kho, hướng vào tường.', 'Chỗ đẹp nhất lâu đài là một căn bếp không ai dùng. {I} vẫn vào đó, đun một ấm nước, nghe nó sôi. Hồi còn là người, {i} là con gái bà nấu bếp.'],
    work: 'Đừng bao giờ ra tay lúc đang giận, {u} sẽ quên mất phần thú vị nhất: để đối phương tự nhận ra mình thua.',
    rumor: 'Thiên hạ kể với {i} mọi thứ, vì họ tưởng {i} đang chán. Chẳng hạn:',
  },
  serpent: {
    terms: { i: 'ta', u: 'người đi đường' },
    hello: ['Sethira chào {u}. Đi hai chân qua cả sa mạc, vậy hẳn câu hỏi {u} mang theo phải nặng hơn hành lý.', 'Hãy ngồi, uống nước mạch. Kẻ khát không nói được lời thật, nên đền này cho uống trước, hỏi sau.'],
    low: '{I} ngửi thấy vị đắng quanh tên {u}. Đắng thì chưa phải là độc. Còn pha loãng được, nếu {u} chịu khuấy đủ lâu.',
    high: '{p}, đêm lễ vừa rồi {i} thấy {u} trong làn khói: không có vảy, không có đuôi, mà cả đàn rắn vẫn nằm yên dưới chân. {god} hẳn đang mỉm cười.',
    mood: 'Sáng nay {i} chữa một vết cắn, phán xử một vết cắn khác, và xin lỗi vì vết thứ ba. {I} cũng có ngày như vậy.',
    place: 'Nagarath chôn dưới cát để giữ nước, không phải để trốn. Ai biết đường xuống thì được uống. Đường xuống thì {i} chỉ cho mọi kẻ hỏi tử tế.',
    self: ['{I} được chọn làm tư tế vì là đứa duy nhất không khóc khi bị rắn thánh cắn. Thật ra {i} sợ tới mức quên cả khóc. Sáu mươi năm rồi chưa nói với ai.', 'Nữ Hoàng Medusa từng ngồi ở chỗ này, tóc còn là tóc. Bà ấy nhìn thẳng vào điều không nên nhìn. {I} giữ một chiếc lược của bà, để nhớ mà cúi mắt đúng lúc.'],
    work: 'Thuốc và độc cùng một gốc, chỉ khác nhau ở bàn tay đong. Hãy tập bàn tay trước khi tìm cây quý.',
    rumor: 'Trong làn khói hương tối qua, {i} thấy:',
  },
  dragonspine: {
    terms: { i: 'ta', u: 'kẻ leo núi' },
    hello: ['Vharok. {U} leo tới tận đây bằng chính chân mình? Vậy là được quyền nói ba câu. Câu hay thì thêm câu thứ tư.', 'Lại gần. Gần nữa. Ai không chịu nổi hơi nóng của {i} thì cũng không chịu nổi sự thật của {i}.'],
    low: 'Mười hai gia tộc đã nhổ vào lửa khi nghe tên {u}. {I} thì chưa. Đánh một trận cho ra hồn đi, để {i} khỏi phải nhổ.',
    high: '{p}. Trước mặt mười hai gia tộc, {i} gọi {u} là người cùng tổ. Kẻ nào không phục thì gặp {i} ở đấu trường. Tới giờ sân vẫn trống.',
    mood: '{I} vừa phán ba vụ kiện bằng một cái nhìn. Vụ thứ tư phải dùng tới hai cái.',
    place: 'Drakmar không có ngai. Có một tảng đá, ai cũng được ngồi, miễn là hất được {i} xuống trước. Đứa trẻ nào cũng thử một lần. {I} giả vờ lung lay cho chúng vui.',
    self: ['Trên cổ {i} có vết sẹo do anh trai để lại. {I} thắng trận đó, thắng luôn ngôi vị. Mỗi năm {i} vẫn mang rượu ra mộ anh, kể rằng thắng chẳng vui như hai anh em từng tưởng.', 'Kho báu của Long chủ, ai cũng đồn là vàng. {I} mở cho {u} biết: toàn răng sữa. Của lũ nhóc trong thành, chúng tin {i} giữ thì răng mới mọc chắc.'],
    work: 'Trước trận đánh, nhìn chân kẻ địch, đừng nhìn mặt. Mặt biết nói dối. Chân thì chưa từng học.',
    rumor: 'Gió đỉnh núi nghe được mọi thứ dưới kia. Hôm nay nó gầm rằng:',
  },
  forsaken: {
    terms: { i: 'ta', u: 'người lữ hành' },
    hello: ['Ossian, vua của những ai không được chôn cho tử tế. Xin đừng tránh nhìn vương miện. Nó gắn vào xương rồi, {i} cũng ngại lắm.', 'Mời vào. Sảnh này lạnh, {i} biết. {I} giữ một cái lò sưởi cho khách còn hơi ấm, hình như ở góc kia, dưới lớp bụi.'],
    low: 'Dân {i} sợ người sống quên họ. {U} còn tệ hơn thế: {u} khiến họ mong được quên. Hãy sửa đi, {i} có rất nhiều thời gian để chờ.',
    high: '{p}. {I} đọc tên {u} trong lễ gọi hồn, dù {u} chưa chết. Cả đại lộ cùng đáp lại. Chưa từng có ai được gọi sớm như vậy.',
    mood: 'Có một ông cụ hôm nay nhớ ra tên vợ mình. Triều đình nghỉ nửa buổi để ăn mừng.',
    place: 'Mortwyn xây bằng những viên đá mà người sống để lại trên mộ. Mỗi viên là một lần có người nhớ tới. Vì thế thành này không bao giờ sập được.',
    self: ['{I} chết trong một trận đánh vô nghĩa, tranh nhau một cây cầu. Lúc tỉnh dậy, việc đầu tiên {i} làm là sửa cây cầu ấy, cùng với người đã giết {i}. Giờ ông ấy là tể tướng.', 'Tên ai {i} cũng thuộc, bốn mươi nghìn cái. Chỉ có tên cha {i} đặt cho lúc mới sinh thì mất rồi. Ossian là tên khắc trên thanh kiếm {i} cầm khi ngã xuống. Có khi là tên của thanh kiếm.'],
    work: 'Hãy hỏi tên kẻ {u} giúp, và hỏi cả tên kẻ {u} phải hạ. Việc nào có tên thì mới tồn tại lâu hơn mình được.',
    rumor: 'Người mới tới đêm qua, trước khi quên, kịp nói với {i} một điều:',
    face: 'sad',
  },
  abyssal: {
    terms: { i: 'ta', u: 'quý vị' },
    hello: ['Lilivane, Nữ hoàng, trưởng thẩm phán, kiêm nhà phê bình kịch khắt khe nhất Pandemora. {U} chọn nói chuyện với ai trong ba người?', 'Mời ngồi. Chiếc ghế ấy khiến người ta nói thật. Nói đùa đấy, nó chỉ êm thôi. Nhưng {u} vừa định thú nhận gì phải không?'],
    low: 'Vụ kiện mang tên {u} dài mười bốn trang, và {i} đã đọc từng trang. {I} tuyên: hoãn án. Lý do: tò mò xem {u} sẽ làm gì tiếp.',
    high: '{p}, {i} đã xé bản khế ước giữa hai ta. Giữa những người tin nhau, giấy tờ là một sự xúc phạm. Cả tòa đã ngất mất ba người.',
    mood: 'Tối nay công chiếu vở mới. {I} viết. Mọi người sẽ khen. {I} đã cấm họ khen, và giờ họ sẽ khen là {i} khiêm tốn.',
    place: 'Pandemora từng là chợ bán linh hồn. {I} mua lại hết trong một đêm, trả tự do hết trong một đêm, rồi nợ suốt trăm năm. Món hời nhất đời {i}.',
    self: ['Người ta thêu dệt rằng Succubus như {i} lên ngôi nhờ nhan sắc. {I} lên ngôi nhờ đọc hết chín vạn trang luật của Asmodai và tìm ra một lỗi dấu phẩy.', '{I} đi được vào giấc mơ của bất cứ ai. Từ ngày lên ngôi, {i} thôi không vào nữa. Ai cũng cần có một nơi mà vua chúa không bước tới. Đêm của {i} vì thế hơi vắng.'],
    work: 'Điều khoản quan trọng nhất trong mọi khế ước là cách kết thúc nó. Ai không cho {u} đọc phần đó thì đừng ký.',
    rumor: 'Hậu trường nhà hát là nơi tin tức chín nhanh nhất. Hôm nay:',
    face: 'happy',
  },
  atlantis: {
    terms: { i: 'ta', u: 'khách của triều' },
    hello: ['Thalassa, Nữ hoàng của mười một dòng chảy. {U} tới vào lúc triều đứng, đó là giờ biển lắng nghe. Hãy nói.', 'Ngọc trên ngai này không phải để khoe. Mỗi viên là một ngôi nhà chưa kịp nổi lên. {I} ngồi cạnh họ để khỏi quên.'],
    low: 'Mười một dòng đều mang về cùng một lời than về {u}. Biển rộng lượng, nhưng biển cũng nhớ. Hãy trả lại cho nó một điều lành.',
    high: '{p}, {i} đã lệnh cho hải đăng cũ thắp lại một đêm. Trên bờ không ai hiểu vì sao có ánh sáng dưới đáy biển. Là để chào {u}.',
    mood: 'Cá voi mẹ đưa con qua vòm phía bắc. Cả triều bỏ họp ra xem. {I} giả vờ giận, rồi ra xem trước.',
    place: 'Thần {god} kéo thành này xuống để cứu nó khỏi lửa. Tổ tiên {i} nguyền rủa ngài trăm năm, rồi cảm ơn ngài trăm năm. Tới đời {i}, {i} chỉ hỏi ngài: có phải hỏi ý chúng tôi trước không?',
    self: ['Năm lên ngôi, {i} xin một đặc ân duy nhất: được lên mặt nước một buổi sáng. {I} thấy mặt trời, và hiểu vì sao các cụ khóc. {I} không kể lại, chỉ nói là trời nhiều mây.', 'Đoàn Chìm do em họ {i} cầm đầu. Nó muốn dìm cả đất liền cho công bằng. {I} hiểu nỗi đau ấy, và vì hiểu nên {i} phải là người chặn nó.'],
    work: 'Đừng chống dòng. Hãy hỏi nó đi đâu, rồi nhờ nó một đoạn. Cả một đế chế sống được nhờ phép lịch sự ấy.',
    rumor: 'Sứ giả của dòng thứ bảy vừa vào chầu, tâu rằng:',
  },
  divine: {
    terms: { i: 'tôi', u: 'người lên cân' },
    hello: ['Aurel. Tôi giữ cân, không giữ cửa. Mọi người đều được vào. Không phải ai cũng thích con số họ thấy.', 'Đừng nín thở, cân này không đo cân nặng. Tuy vậy, chiếc ba lô kia thì đúng là quá nặng.'],
    low: 'Đĩa cân của {u} chạm sàn. {I} đã chứng kiến nhiều người nhấc nó lên lại. Không ai nhấc bằng lời xin lỗi. Họ nhấc bằng việc làm.',
    high: '{p}. Cân đứng yên khi {u} bước lên. Không nghiêng. Tôi đã làm việc này bốn nghìn năm và phải đi tìm sách hướng dẫn.',
    mood: 'Hai vị thần vừa cãi nhau xem ai hiền hơn. Tôi được mời làm trọng tài. {I} đã cáo ốm. Thiên sứ không ốm được, nhưng họ mải cãi nên không để ý.',
    place: 'Elysar là nơi các vị thần nhận lời thỉnh cầu, và nơi chúng tôi giải thích vì sao phải chờ. Thử thách ở mỗi ngôi đền là thật, phần thưởng cũng thật.',
    self: ['Tôi từng cân nhầm một người. Một hạt bụi trên đĩa. Người ấy bị từ chối vì hạt bụi đó. Từ hôm ấy tôi tự lau cân mỗi sáng, và không giao việc đó cho ai.', 'Morvath, Ishkara, Belthas: tôi đã cân cả ba. Cả ba đều nặng tình thương. {I} vẫn nghĩ mãi, vì sao tình thương mà cũng làm gãy được cán cân.'],
    work: 'Theo một vị thần không phải để xin sức mạnh, mà để chọn xem mình muốn mạnh vì điều gì. Chọn xong rồi hãy tới bàn thờ.',
    rumor: 'Có một lời cầu nguyện nặng hơn thường lệ, trong đó nhắc:',
  },
};
