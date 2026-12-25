/** Greetings: one line by personality and relationship, then what is on their mind (quest, raid, absence, weather, night, job). */
import type { NpcRole, Romance } from '../../../shared/index';
import type { Line, LineCtx } from '../npcLines';
import { fearsNight, folkTalk, forFolk, repute, rulerTalk } from './race';
import { folkOf } from './raceVoice';
import { face, line, pick, type ByTrait } from './voice';

/** Index = relationship level: người lạ, người quen, bạn bè, bạn thân, tri kỷ. */
const HELLO: ByTrait<string[][]> = {
  cheerful: [
    ['Ồ, khách mới! Chào {u}, {i} tên {given}, vào đây cho đỡ nắng gió.', 'Chào {u}! Mặt lạ thế này chắc mới tới {loc} lần đầu nhỉ?'],
    ['A, {p}! {I} nhớ mặt {u} rồi đấy nhé.', 'Lại gặp {u} rồi, vui quá! Hôm nay đi đâu thế?'],
    ['{p} đấy à! Lại đây, {i} đang có chuyện vui muốn kể.', 'Đúng lúc quá, {i} vừa nhắc tới {u} xong!'],
    ['{p}! {I} ngóng {u} từ sáng tới giờ đấy.', 'Nhìn thấy {u} là {i} biết hôm nay sẽ là một ngày đẹp.'],
    ['Người {i} thích gặp nhất đây rồi! Ngồi xuống, đừng vội đi.', 'Cả {loc} này ai cũng biết: {p} tới là {i} cười tới tối.'],
  ],
  gruff: [
    ['Gì? {I} đang bận.', 'Người lạ à. Cần gì thì nói nhanh.'],
    ['Lại là {u}. Vẫn còn sống à, khá đấy.', 'Ừ, {p}. Nói đi.'],
    ['Tới rồi đấy à. Đứng đó làm gì, lại đây.', 'Hừm, {p}. Trông gầy đi đấy, ăn uống kiểu gì thế?'],
    ['Còn biết đường về đây cơ à. {I} tưởng {u} quên lối rồi.', '{p}. Ngồi đi. Chỗ đó {i} không cho ai khác ngồi đâu.'],
    ['Đi đâu cũng phải báo một tiếng chứ. {I} không lo, chỉ là... thôi, về là được.', '{I} chẳng nói lời hay được. Nhưng thấy {u} là {i} yên tâm.'],
  ],
  shy: [
    ['Ơ... chào {u}. {U} tìm ai ạ?', 'À... chào. {I} tên {given}. Xin lỗi, {i} không quen nói chuyện với người lạ.'],
    ['Chào {p}. {I}... nhớ tên {u} rồi.', 'Lại gặp {u}. Hôm nay... trời cũng được nhỉ.'],
    ['{p} tới rồi. {I} có để dành chỗ này cho {u}.', 'Chào {p}. Có {u} ở đây {i} đỡ thấy ồn ào hơn, lạ thật.'],
    ['{I} nhận ra tiếng bước chân của {u} từ đầu lối vào.', '{p}... may quá, {i} đang định hỏi thăm xem {u} có ổn không.'],
    ['Với người khác {i} phải nghĩ mãi mới nói được một câu. Với {u} thì không.', '{p}. Chỉ cần {u} ghé qua, {i} vui cả ngày rồi.'],
  ],
  calm: [
    ['Chào {u}. Cứ thong thả, ở đây không ai giục cả.', 'Mời {u} nghỉ chân. {I} tên {given}.'],
    ['Chào {p}. Đường đi có êm không?', '{U} lại ghé. {loc} vẫn yên, may thật.'],
    ['{p}, {u} tới là tốt rồi. Ngồi một lát với {i}.', 'Trông {u} hơi mệt. Thở một chút rồi hẵng nói chuyện.'],
    ['{I} vẫn giữ thói quen nhìn ra đường vào giờ này, chờ {u}.', '{p}, có chuyện gì trong lòng thì cứ để ở đây cho nhẹ.'],
    ['Bên {u}, im lặng cũng là một cách trò chuyện.', '{U} về rồi. Vậy là hôm nay trọn vẹn.'],
  ],
  playful: [
    ['Ái chà, người lạ! Để {i} đoán: {u} bị lạc, đúng không?', 'Dừng lại! Mật khẩu là gì? Đùa thôi, chào {u}.'],
    ['{p}! Hôm nay chưa bị con gì cắn à? Tiếc nhỉ, {i} vừa cược là có.', 'Lại là {u}! {I} bắt đầu nghi là {u} thích chỗ này rồi đấy.'],
    ['Bắt quả tang {p} đến thăm {i}! Khai mau, có mang quà không?', 'Đoán xem ai vừa giấu cái ghế của {u} nào? Không phải {i} đâu nhé.'],
    ['{p}! Không có {u}, {i} chẳng biết trêu ai cho đáng.', '{I} tập làm mặt nghiêm cả sáng, thấy {u} cái là hỏng hết.'],
    ['Đồng phạm của {i} tới rồi! Hôm nay ta bày trò gì đây?', 'Cả đời {i} trêu đủ người, chỉ có {u} là trêu lại được {i}.'],
  ],
  stern: [
    ['Chào. Vào {loc} thì giữ trật tự, đó là quy định duy nhất của {i}.', 'Xưng tên đi. {I} tên {given}.'],
    ['{p}. {U} đã trở lại, đúng như đã nói. Tốt.', 'Chào {p}. Vũ khí kiểm tra chưa? Đồ ăn đủ chưa?'],
    ['{p}, {i} tin {u}. Ở đây không nhiều người được nghe câu đó.', 'Đúng lúc lắm. {I} quý người biết giữ giờ như {u}.'],
    ['{I} không hay khen. Nhưng {u} xứng đáng, nên {i} nói.', 'Báo cáo đi: có bị thương không? ... Tốt. Giờ thì ngồi xuống đây.'],
    ['Nếu phải giao mạng cho một người, {i} chọn {u}. {I} nói thật.', '{p}. Với {u}, {i} cho phép mình bớt nghiêm một chút.'],
  ],
  dreamy: [
    ['Chào người lữ khách. Gió nào đưa {u} tới {loc} vậy?', 'Đêm qua {i} mơ thấy một người lạ đi tới từ phía rừng. Có khi là {u}.'],
    ['{p}... cái tên nghe như một nơi có nắng.', 'Chào {p}. {U} có thấy đám mây hình con thuyền ngoài kia không?'],
    ['{p}, {u} về đúng lúc trời đổi màu. Lại đây xem với {i}.', '{I} vừa nghĩ ra nửa câu thơ. Thấy {u}, tự nhiên có nốt nửa còn lại.'],
    ['Mỗi lần {u} đi, {i} lại đặt tên {u} cho một ngôi sao, để biết đường mà ngóng.', 'Có những người đi tới đâu, chỗ ấy ấm lên. {p} là người như thế.'],
    ['Nếu đời là một chuyến đi dài, {i} mừng vì đoạn này có {u}.', '{I} không cần đoán giấc mơ nữa. {U} tới là đủ rồi.'],
  ],
  practical: [
    ['Chào {u}. Mua, bán hay hỏi đường? Nói rõ thì nhanh cho cả hai.', '{I} tên {given}. {U} cần gì, {i} xem có giúp được không.'],
    ['{p} à. Lần này đi có lãi không?', 'Chào {p}. Trời còn sáng được một lúc, tranh thủ đi.'],
    ['{p}, {i} vừa tính lại: quen {u} là món hời nhất tháng này.', 'Tới đúng lúc đấy. {I} có để riêng cho {u} ít tin hữu ích.'],
    ['Danh sách việc hôm nay của {i} có dòng "xem {p} đã về chưa". Gạch được rồi.', '{I} chừa phần cho {u} trong bữa trưa. Khỏi cảm ơn, đồ thừa thì phí.'],
    ['Thứ gì {i} cũng định giá được, trừ {u}.', '{I} tính đủ đường lui cho {loc}. Đường nào cũng có chỗ cho {u}.'],
  ],
};

const LOVE: ByTrait<Record<Romance, string[]>> = {
  cheerful: {
    dating: ['{p} tới rồi! Cả buổi {i} cứ cười một mình, ai cũng hỏi có chuyện gì.', 'Đưa tay đây nào, tay {u} lạnh thế! Để {i} ủ cho.'],
    promised: ['Người thương của {i} về rồi! Hôm nay kể {i} nghe trước hay {i} kể trước?', 'Chiếc nhẫn làm {i} vui suốt. Mà thấy {u} còn vui hơn.'],
  },
  gruff: {
    dating: ['Tới muộn. ... {I} không giận. Chỉ là đứng ngóng hơi lâu.', 'Đưa cái túi đây {i} xách. Đừng cãi.'],
    promised: ['Về rồi à. Cơm còn nóng. {I} hâm lại hai lần, đừng nói với ai.', '{I} vẫn đeo nhẫn. Lúc làm việc cũng đeo. Hỏi gì nữa?'],
  },
  shy: {
    dating: ['{p}... {i} vừa nghĩ tới {u} thì {u} tới. Trùng hợp thật.', 'Hôm nay {i}... đứng gần {u} một chút nhé.'],
    promised: ['Mừng {u} về. {I} nói câu này trước gương mấy lần rồi mà vẫn ngượng.', 'Có người hỏi về chiếc nhẫn. {I} kể tên {u}, không ngập ngừng chút nào.'],
  },
  calm: {
    dating: ['{U} đây rồi. Trà vẫn còn ấm, {i} pha cho hai người.', 'Cứ đứng cạnh {i} một lát đã. Chuyện khác để sau.'],
    promised: ['Mừng {u} về nhà. Chỗ nào có hai ta thì là nhà mà.', 'Ngày dài mấy cũng được, miễn cuối ngày có {u}.'],
  },
  playful: {
    dating: ['Xin lỗi, chỗ này chỉ dành cho người yêu của {i}. Ơ, là {u} à? Mời vào!', 'Nhắm mắt lại, xòe tay ra... Rồi, giờ {i} nắm tay {u} được rồi đấy.'],
    promised: ['Người thương ơi, {i} nhớ {u} đúng ba lần: sáng, trưa và cả lúc không để ý.', 'Hứa rồi thì không trả lại được đâu nhé, {i} giấu hóa đơn rồi.'],
  },
  stern: {
    dating: ['{p}. {I} đã xong việc sớm để có thời gian cho {u}.', '{I} đếm ngày {u} đi. Đúng hẹn, {i} rất vui.'],
    promised: ['Lời hứa với {u} là lời hứa {i} giữ kỹ nhất.', 'Mừng {u} về. Áo rách chỗ vai rồi, để {i} vá cho.'],
  },
  dreamy: {
    dating: ['Trời hôm nay có màu của những ngày {u} ở đây.', '{I} để dành cho {u} một bông hoa ép. Nó nở đúng hôm hai ta đi dạo.'],
    promised: ['Có {u} rồi, {i} thôi ước sao rơi. Để phần điều ước cho người khác.', 'Người thương của {i} về, đêm nay chắc sao sẽ sáng hơn.'],
  },
  practical: {
    dating: ['{I} sắp xếp lại lịch rồi: giờ này là giờ của {u}.', 'Hai người chung một ấm trà, đỡ củi hẳn. Đấy là cớ thôi, {i} muốn ngồi cạnh {u}.'],
    promised: ['{I} tính rồi: bên nhau thì việc gì cũng còn một nửa, vui thì gấp đôi.', 'Về rồi à, người thương. Nước nóng có sẵn, băng gạc cũng có, mong là không phải dùng.'],
  },
};

const BACK: ByTrait<string[]> = {
  cheerful: ['Mấy ngày rồi {u} đi đâu thế? Có bao nhiêu chuyện {i} phải kể!', '{I} suýt dán thông báo tìm {u} khắp {loc} rồi đấy!'],
  gruff: ['{since} ngày không thấy mặt. Lần sau đi lâu thì nói trước.', 'Lâu thế. {I} đã phải đi hỏi lính gác. ... Thôi bỏ đi.'],
  shy: ['Đã {since} ngày rồi... {i} đếm, tại rảnh thôi.', 'Lâu không thấy {u}, {i} hơi lo. Chỉ hơi thôi.'],
  calm: ['{since} ngày rồi nhỉ. {U} vẫn lành lặn, thế là được.', 'Đi xa về, chắc {u} nhiều chuyện lắm. Cứ kể từ từ.'],
  playful: ['{since} ngày! {I} đã kịp bịa ra ba chuyện ly kỳ về chỗ {u} đang ở.', 'Ơ, vẫn sống! Trả lại {i} bài điếu văn viết dở nhé.'],
  stern: ['{since} ngày vắng mặt. {I} mong {u} có lý do chính đáng, và không có vết thương nào.', 'Đi lâu như vậy phải báo tin về. Có người lo.'],
  dreamy: ['{since} lần mặt trời lặn mà không có {u}. Lần nào {i} cũng nhìn ra đường.', '{U} đi lâu quá, gió đổi hướng mấy bận rồi.'],
  practical: ['{since} ngày rồi. {I} tính lượng nước {u} mang theo thì hôm qua đã phải lo.', 'Vắng {since} ngày, chuyện ở đây dồn lại cả đống. Ngồi xuống {i} tóm tắt.'],
};

const RAIDED: ByTrait<string> = {
  cheerful: 'Đêm qua quái đánh vào đây, mà mọi người vẫn đứng vững cả! {I} còn run tay đây này.',
  gruff: 'Đêm qua chúng nó mò vào. Rào nát mấy chỗ. Đừng giẫm lên đống gỗ kia.',
  shy: 'Đêm qua... có quái. {I} trốn trong nhà, nghe tiếng cào suốt. Giờ có người tới, đỡ sợ hơn.',
  calm: 'Đêm qua có một trận. Mệt, nhưng trời vẫn sáng.',
  playful: 'Đêm qua có khách không mời, ăn mặc rách rưới, không biết gõ cửa. Bọn {i} đã tiễn cả đám.',
  stern: 'Đêm qua {loc} bị tấn công. Hàng rào phải sửa xong trước khi trời tối.',
  dreamy: 'Đêm qua tiếng chuông báo động át cả tiếng dế. Sáng nay chim vẫn hót, lạ thật.',
  practical: 'Đêm qua bị đánh. Thiệt hại: vài tấm rào, ít gỗ. Người thì còn đủ, thế là lãi.',
};

const NIGHT: ByTrait<string[]> = {
  cheerful: ['Khuya rồi mà còn gặp {u}, đỡ buồn hẳn!', 'Tối thế này đi một mình không sợ à? Lại gần đèn đi.'],
  gruff: ['Đêm hôm không ở trong nhà, lang thang làm gì?', 'Nói nhỏ thôi. Đêm nay ngoài kia có tiếng động.'],
  shy: ['Tối rồi... {u} đứng gần chỗ sáng một chút nhé.', '{I} không ngủ được. Còn {u}?'],
  calm: ['Đêm yên thế này hiếm lắm. Ngồi nghe một chút đi.', 'Khuya rồi, {u} nhớ nghỉ ngơi.'],
  playful: ['Suỵt! Giờ này chỉ có xác sống, lính gác và {u} còn thức thôi đấy.', 'Đi đêm có ngày gặp ma. Hoặc gặp {i}, còn đáng ngại hơn.'],
  stern: ['Trời tối rồi. Đừng rời ánh đèn nếu không cần thiết.', 'Giờ này ra ngoài là xác sống bám theo ngay. Ở lại đây tới sáng thì hơn.'],
  dreamy: ['Đêm nay trời sâu quá, như có ai vừa kéo tấm màn lên.', 'Ban đêm, tiếng người nghe gần hơn, {u} có thấy thế không?'],
  practical: ['Đêm nay đi ra ngoài thì lỗ. Quái đông, đồ rơi chẳng bao nhiêu.', 'Tối rồi. Đuốc còn đủ không? Tháo vát mấy cũng cần thấy đường.'],
};

/** Bad weather; clear and fog days only now and then. */
const WEATHER: Record<string, string[]> = {
  rain: ['Mưa rồi, đứng vào đây kẻo ướt.', 'Mưa thế này thùng hứng nước nhà ai cũng đầy.'],
  heavy_rain: ['Mưa như trút, {u} ướt hết rồi kìa. Lại gần lửa cho khô.', 'Mưa to quá, nói to lên {i} mới nghe được!'],
  storm: ['Bão tới nơi rồi mà {u} còn ngoài đường à? Vào đây mau.', 'Nghe sấm kìa. Bão thế này đừng đi đâu xa.'],
  fog: ['Sương dày quá, {i} nhìn mãi mới ra {u}.', 'Sương mù thế này, quái tới sát mặt mới thấy. Cẩn thận.'],
  cold: ['Rét cắt da. {U} mặc thế này có đủ ấm không?', 'Lạnh thế này thì áo ấm với lửa trại quý hơn vàng.'],
  heat: ['Nắng cháy đầu. Uống nước đi đã rồi nói.', 'Nóng thế này mau khát lắm, {u} mang đủ nước chưa?'],
};

const JOB: Record<NpcRole, string[]> = {
  trader: ['Hàng mới về, xem thử không?', 'Cần mua hay bán gì thì cứ bày ra đây.'],
  quest: ['Quanh đây lúc nào cũng có việc cần người.', 'Bảng việc của {i} chẳng bao giờ trống.'],
  medic: ['Có đau ở đâu không, để {i} xem.', 'Vết thương nhỏ cũng phải rửa sạch đấy.'],
  smith: ['Lò đang đỏ, có gì cần sửa thì đưa đây.', 'Lưỡi vũ khí của {u} cùn chưa? {I} nghe tiếng là biết.'],
  scout: ['{I} vừa đi dò đường về, giày còn dính bùn.', 'Có vài lối mòn chưa ai vẽ lên bản đồ đâu.'],
  radio: ['{I} vẫn đang dò sóng, có tiếng rè nhưng chưa có tiếng người.', 'Máy phát còn chạy, thế là còn hy vọng.'],
  elder: ['{loc} đỡ quạnh quẽ khi có người ghé.', 'Ngồi xuống nghe chuyện cũ một lát nào.'],
  guard: ['{I} đang trông lối vào, nhưng nói chuyện một chút thì được.', 'Vòng tuần vừa rồi yên ắng.'],
  hunter: ['Sáng nay {i} thấy dấu chân thú còn mới.', '{I} đang vuốt lại dây cung.'],
  farmer: ['Luống rau vừa nhú mầm, đi cẩn thận kẻo giẫm.', 'Đất hôm nay ẩm vừa, gieo gì cũng lên.'],
  engineer: ['{I} đang tháo cái này ra xem nó hỏng ở đâu.', 'Thừa ra hai con ốc... chắc không sao đâu.'],
  innkeeper: ['Bếp đang nóng, ngồi xuống đã.', 'Còn chỗ trống cạnh bếp đấy.'],
  carpenter: ['Coi chừng dăm gỗ dính áo.', 'Tấm ván này thẳng thớ, hiếm lắm đấy.'],
  alchemist: ['Đừng chạm vào cái lọ xanh. Lọ đỏ cũng đừng.', 'Mẻ thuốc này sắp tới lúc rồi, {i} vừa nói vừa trông.'],
  cook: ['Nồi nước dùng vừa sôi, thơm không?', '{U} ăn gì chưa đấy?'],
  instructor: ['Hôm nay tập chưa? Đứng cho vững {i} xem nào.', '{I} đang ôn lại mấy thế cơ bản.'],
  explorer: ['{I} đang vẽ nốt một góc bản đồ.', 'Ba lô của {i} lúc nào cũng sẵn sàng.'],
  captain: ['Hôm nay nước êm, thuyền đi được.', '{I} vừa kiểm lại dây neo.'],
  enchanter: ['Đợi chút, dòng chữ này sắp nguội rồi.', 'Vũ khí của {u} đang ngân lên kìa, {u} không nghe à?'],
  summoner: ['Đừng để ý bóng trắng sau lưng {i}, nó hiền lắm.', 'Nến vừa lay, chắc có linh hồn nào đi ngang.'],
};

const OFFER: ByTrait<string[]> = {
  cheerful: ['À mà {i} đang có việc nhờ, {u} giúp một tay nhé?', 'Có việc này hay lắm, giao cho {u} là hợp nhất!'],
  gruff: ['Có việc đây. Làm thì làm, không thì thôi.', '{I} cần người làm được việc. {U} chắc là được.'],
  shy: ['{I}... có chuyện muốn nhờ, nếu {u} không bận.', 'Có việc này {i} ngại nói mãi. {U} nghe thử được không?'],
  calm: ['Khi nào {u} rảnh, {i} có việc muốn nhờ. Không vội.', 'Có một việc cần người cẩn thận, {i} nghĩ tới {u}.'],
  playful: ['Muốn nhận một nhiệm vụ tối mật không? Thật ra cũng không mật lắm.', '{I} có việc cho {u} đây, bảo đảm không nhàm chán!'],
  stern: ['{I} có nhiệm vụ. Nhận rồi thì phải làm cho xong.', 'Việc này quan trọng. {I} chỉ giao cho người đáng tin.'],
  dreamy: ['Có một việc cứ lởn vởn trong đầu {i}. Có lẽ nó đang đợi {u}.', 'Mỗi người đi qua đây đều mang theo một câu chuyện. {U} nhận thêm một chuyện của {i} nhé?'],
  practical: ['Có việc, có công, sòng phẳng. Xem thử không?', '{I} có việc trả công đàng hoàng, {u} cân nhắc đi.'],
};
const READY: ByTrait<string[]> = {
  cheerful: ['Khoan, nhìn mặt {u} là biết xong việc rồi! Giỏi quá!', 'Xong rồi à? {I} biết ngay là {u} làm được mà!'],
  gruff: ['Xong rồi hả. Làm được đấy. Cầm lấy công.', 'Hừm, nhanh hơn {i} tưởng. Đây, phần của {u}.'],
  shy: ['{U} làm xong thật rồi... Cảm ơn nhé, {i} mừng lắm.', 'Cảm ơn {u}. {I} có chuẩn bị chút quà công, mong là vừa ý.'],
  calm: ['{U} đã làm xong việc {i} nhờ. {I} rất cảm kích.', 'Việc trọn vẹn rồi. Đây là phần của {u}.'],
  playful: ['Trống đâu, kèn đâu! Người hùng về tới nơi rồi!', 'Xong rồi á? {I} thua cược mất bữa tối rồi đây này.'],
  stern: ['Hoàn thành đúng như đã hứa. {I} ghi nhận.', 'Làm tốt lắm. Nhận thưởng đi, {u} xứng đáng.'],
  dreamy: ['Vậy là câu chuyện ấy đã có đoạn kết, nhờ {u}.', '{U} mang về cả một luồng gió mới. Đây, chút lòng thành của {i}.'],
  practical: ['Kiểm rồi, đủ và đúng. Công của {u} đây.', 'Xong việc, trả công ngay. {I} không để nợ qua đêm.'],
};

/** HELLO lines about wind, sun and cloud, per trait and level: not for people who live under rock or water. */
const SKY_HELLO: Partial<Record<keyof typeof HELLO, number[][]>> = { cheerful: [[0]], practical: [[], [1]], shy: [[], [1]], dreamy: [[], [1], [0]] };

/** The first words of a non-human or a ruler; null = the shared ones (couples, humans, every second talk). */
function ownHello(c: LineCtx): string | null {
  if (c.romance) return null;
  const how = repute(c);
  const r = rulerTalk(c);
  if (r) return how === 'low' ? r.low : how === 'high' && c.n % 2 ? r.high : pick(c, 'hello', r.hello);
  const f = folkTalk(c);
  if (!f) return null;
  if (how === 'low') return c.envoy ? f.envoy : pick(c, 'low', f.low);
  if (c.n % 2) return null;
  const k = c.n >> 1;
  if (c.visiting && k % 2 === 0) return pick(c, 'away', f.away, k);
  if (how === 'high' && k % 2 === 0) return pick(c, 'high', f.high, k >> 1);
  if (c.you === folkOf(c) && k % 3 === 0) return f.kin;
  return pick(c, 'folkHello', c.level < 2 ? f.hello : f.again, k);
}

export function greeting(c: LineCtx, quest: 'ready' | 'offer' | null): Line {
  const t = c.persona.trait;
  const lv = Math.max(0, Math.min(4, c.level));
  const hello = c.romance ? pick(c, 'love', LOVE[t][c.romance]) : ownHello(c) ?? pick(c, 'hello', forFolk(c, HELLO[t][lv]!, SKY_HELLO[t]?.[lv]));
  const more = { since: String(c.since) };
  if (quest === 'ready') return line(c, [hello, pick(c, 'ready', READY[t])], 'happy', more);
  // Rulers do not chat about ovens and vegetables.
  if (rulerTalk(c) && quest !== 'offer') return line(c, [hello], rulerTalk(c)!.face ?? 'neutral', more);
  if (c.raided) return line(c, [hello, RAIDED[t], quest && pick(c, 'offer', OFFER[t])], t === 'shy' ? 'sad' : 'neutral', more);
  if (c.since >= 3 && c.level >= 1) return line(c, [hello, pick(c, 'back', BACK[t]), quest && pick(c, 'offer', OFFER[t])], c.level >= 3 ? 'happy' : 'surprised', more);
  if (quest === 'offer') return line(c, [hello, pick(c, 'offer', OFFER[t])], face(c), more);
  // Nothing special: the sky, the hour or the job, in turns.
  const about: string[] = [pick(c, 'job', JOB[c.npc.role])];
  const sky = WEATHER[c.weather];
  if (sky) about.push(pick(c, 'sky', sky));
  if (c.night && fearsNight(c)) about.push(pick(c, 'night', NIGHT[t]));
  return line(c, [hello, about[c.n % about.length]], face(c), more);
}
