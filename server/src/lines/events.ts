/** Reactions to gifts, and to what happens between the player and an NPC (SocialEvent). */
import { CONFESS_ITEM, ITEMS, type GiftTaste, type ItemId, type NpcMood } from '../../../shared/index';
import type { Line, LineCtx, SocialEvent } from '../npcLines';
import { line, own, pick, type ByTrait } from './voice';

const GIFT: ByTrait<Record<GiftTaste, string>> = {
  cheerful: {
    love: '{item}! Trời ơi, sao {u} biết {i} mê món này? {I} phải ôm nó chạy một vòng đã!', like: 'Ôi, {item}! Vừa đúng thứ {i} cần, cảm ơn {u} nhé!',
    neutral: 'Quà à? Có quà là vui rồi, cảm ơn {u}!', dislike: 'Ha ha... {item} à. Ừm, tấm lòng thì {i} nhận, còn cái này thì... khó quá.',
  },
  gruff: {
    love: '...{item}. Ai mách {u} đấy? Hừ. {I} giữ. Đừng có đòi lại.', like: '{item} à. Dùng được. Cảm ơn.',
    neutral: 'Để đó đi. Lần sau khỏi bày vẽ.', dislike: '{U} mang {item} tới đây thật đấy à? Cất đi giùm {i}.',
  },
  shy: {
    love: 'Cho... cho {i} ạ? {item}... {I} thích lắm. {I} sẽ giữ thật cẩn thận.', like: 'Ôi, {item}. {U} để ý {i} cần gì sao... Cảm ơn {u}.',
    neutral: 'Cảm ơn {u}. Lâu rồi không ai tặng gì cho {i}.', dislike: 'À... {item}. {I}... cảm ơn {u}. {I} hơi sợ thứ này một chút.',
  },
  calm: {
    love: '{item}. Lâu lắm rồi {i} mới lại được cầm nó. {U} chu đáo quá.', like: '{item} thì lúc nào cũng quý. Cảm ơn {u}.',
    neutral: 'Của ít lòng nhiều. {I} nhận nhé.', dislike: '{I} hiểu ý tốt của {u}. Chỉ là {i} với {item} không hợp nhau lắm.',
  },
  playful: {
    love: '{item}! Khai mau, {u} lén đọc nhật ký của {i} phải không? Thích quá đi mất!', like: 'Ồ, {item}! {U} đang hối lộ {i} đấy à? Thành công rồi đấy.',
    neutral: 'Quà bí ẩn! Bí ẩn ở chỗ {i} chưa biết dùng làm gì.', dislike: '{item}? {U} trả đũa vụ {i} trêu hôm trước đúng không! Được lắm.',
  },
  stern: {
    love: '{item}. {I}... không biết nói gì. {I} sẽ không quên chuyện này.', like: '{item}. Có ích. {U} suy nghĩ chu đáo đấy.',
    neutral: '{I} nhận. Nhưng {u} nên giữ đồ cho mình trước đã.', dislike: '{item}. {I} không dùng thứ này. Lần sau hỏi trước.',
  },
  dreamy: {
    love: '{item}... đêm qua {i} vừa mơ thấy nó. {U} mang giấc mơ tới cho {i} thật này.', like: '{item}. Nó có một câu chuyện riêng, {i} nghe được đấy. Cảm ơn {u}.',
    neutral: 'Món quà nào cũng là một mẩu thời gian của người tặng. {I} giữ nhé.', dislike: '{item} làm {i} nhớ tới một giấc mơ buồn... Xin lỗi {u} nhé.',
  },
  practical: {
    love: '{item}! {I} tính mua mãi mà không nỡ. {U} vừa giúp {i} bớt hẳn một nỗi lo đấy.', like: '{item}, đúng thứ đang thiếu. {U} biết chọn quà thật.',
    neutral: 'Cảm ơn {u}. Kiểu gì cũng có lúc dùng tới.', dislike: 'Nói thật nhé: {item} thì {i} chẳng dùng được vào việc gì. Phí của {u}.',
  },
};
const FLOWERS = ['Hoa... cho {i} sao? Giữa thời buổi này mà {u} vẫn tìm được hoa.', 'Đẹp quá. {I} sẽ cắm ở chỗ sáng nhất, ai đi qua cũng thấy.', 'Bó hoa này {u} tự hái à? Có cả cỏ dại nữa. {I} thích cả cỏ dại.'];
const GIFT_MOOD: Record<GiftTaste, NpcMood> = { love: 'surprised', like: 'happy', neutral: 'neutral', dislike: 'sad' };

export function giftText(c: LineCtx, taste: GiftTaste, item: ItemId): Line {
  if (item === CONFESS_ITEM && taste === 'love') return line(c, [pick(c, 'flowers', FLOWERS)], 'blush');
  const name = ITEMS[item].name;
  const t = c.persona.trait;
  const text = GIFT[t][taste].replace(/(^|[.!?] )\{item\}/g, '$1{Item}');
  return line(c, [text], taste === 'love' && (t === 'shy' || c.romance) ? 'blush' : taste === 'dislike' && t === 'gruff' ? 'angry' : GIFT_MOOD[taste], { item: name.charAt(0).toLowerCase() + name.slice(1), Item: name });
}

type Told = Exclude<SocialEvent, 'levelUp' | 'dateBroken' | 'workshop' | 'train'>;
const EVENTS: ByTrait<Record<Told, string>> = {
  cheerful: {
    confess: 'Thật á? {U} nói lại lần nữa đi! ... Có, có chứ! {I} đợi câu này lâu lắm rồi, tưởng phải tự nói trước cơ!',
    promise: '{I} đang cười hay đang khóc thế này? Kệ đi! {I} hứa: vui cũng có nhau, đói cũng có nhau.',
    breakup: 'Vậy à... {I} không cười nổi lúc này đâu. Nhưng mai {i} sẽ lại cười, và mình vẫn chào nhau nhé.',
    keepsake: 'Xòe tay ra, nhắm mắt lại! Đấy, quà của {i} cho {u}. Đừng làm mất nhé!', care: 'Ngồi yên nào, ăn hết phần này đã! {I} nấu cả buổi đấy.',
    dateEndGood: 'Hôm nay vui quá, {i} chưa muốn về tí nào! Lần tới {u} chọn chỗ nhé?', dateEndOk: 'Cảm ơn {u} đã đi với {i}. Lần sau mình cười nhiều hơn nữa nha!', dateEndBad: 'Hôm nay hơi chệch nhịp nhỉ. Không sao, lần sau mình làm lại!',
  },
  gruff: {
    confess: '... {U} nói cái gì? Giữa ban ngày ban mặt... Hừ. Được. Tức là... {i} cũng thế. Đừng bắt {i} nói lại.',
    promise: 'Nhẫn à. Tay {i} thô lắm, đeo cái này trông buồn cười. ... {I} không tháo ra đâu. Nghe chưa.',
    breakup: 'Ừ. Biết rồi. {I} không giữ ai cả. ... Đi đường cẩn thận.',
    keepsake: 'Cầm lấy. Tiện tay làm thôi, đừng nghĩ nhiều.', care: 'Mặt mũi thế kia mà bảo ổn. Ngồi xuống. Ăn. Không cãi.',
    dateEndGood: 'Cũng... không tệ. Lần sau đi nữa. {I} rảnh. Lúc nào cũng rảnh.', dateEndOk: 'Thế là được rồi. Về cẩn thận, {i} đứng đây nhìn tới khi {u} khuất.', dateEndBad: 'Thôi, về. Hôm nay {i} dở, {u} cũng dở. Hòa.',
  },
  shy: {
    confess: '{I}... {i} có nghe nhầm không? ... {I} cũng thích {u}. Lâu rồi. {I} chỉ không biết nói thế nào thôi.',
    promise: '{I} tập câu trả lời này cả trăm lần rồi, giờ lại quên hết... Vâng. {I} hứa. Suốt đời.',
    breakup: '... {I} hiểu mà. Cảm ơn {u} đã nói thẳng. Cho {i} yên một lúc nhé.',
    keepsake: 'Cái này... {i} làm cho {u}. Hơi xấu. Nếu {u} không thích thì... {u} thích à? Thật à?', care: '{I} có hâm nóng đồ ăn cho {u}... Ăn từ từ thôi nhé, {i} ngồi đây.',
    dateEndGood: 'Hôm nay {i} nói nhiều hơn cả tháng cộng lại... Vì đi với {u} đấy. Mình đi nữa nhé?', dateEndOk: 'Cảm ơn {u}. {I}... thích đi cạnh {u}, chỉ thế thôi cũng được.', dateEndBad: '{I} xin lỗi, hôm nay {i} căng thẳng quá. Lần sau... mình đi chỗ vắng hơn nhé?',
  },
  calm: {
    confess: '{I} đã đoán {u} sẽ nói, chỉ không biết là hôm nay. Ừ, {i} cũng thương {u}. Mình cứ đi chậm thôi, cùng nhau.',
    promise: 'Lời hứa thì không cần to tiếng. {I} ở đây, hôm nay, ngày mai và những ngày sau nữa.',
    breakup: 'Có những đoạn đường chỉ đi chung được tới thế. {I} không giận đâu. Giữ sức khỏe nhé.',
    keepsake: '{I} để dành cái này cho {u}. Lúc nào mệt thì cầm lên, nhớ là có chỗ để về.', care: 'Gác hết việc lại một lát. Ăn đi, {i} trông chừng cho.',
    dateEndGood: 'Một buổi thật trọn vẹn. {I} sẽ nhớ cả những lúc mình không nói gì.', dateEndOk: 'Cảm ơn {u} đã dành thời gian cho {i}. Thong thả rồi mình lại đi.', dateEndBad: 'Hôm nay lòng ai cũng hơi động. Về nghỉ đi, mai sẽ khác.',
  },
  playful: {
    confess: 'Khoan, {u} đùa {i} đúng không? Không đùa? ... Trời ạ, lần đầu {i} hết câu để trêu. Đồng ý! Đồng ý nhanh kẻo {u} đổi ý!',
    promise: 'Hứa nhé: {i} sẽ trêu {u} tới khi cả hai rụng hết răng. Đó là lời thề nghiêm túc nhất đời {i} đấy.',
    breakup: '{I} định nói đùa một câu, mà chẳng nghĩ ra. ... Thôi, vẫn là bạn nhé. Cho {i} vài hôm.',
    keepsake: 'Tặng {u}! Đừng lo, lần này trong hộp không có con ếch nào đâu.', care: 'Há miệng ra nào, thuyền cập bến đây! ... Thôi được rồi, {u} tự ăn đi, {i} ngồi canh.',
    dateEndGood: '{I} tuyên bố: hôm nay {u} thắng, giải thưởng là một buổi hẹn nữa với {i}!', dateEndOk: 'Bảy điểm! Ba điểm còn lại để dành, không thì lần sau {u} hết cớ rủ {i}.', dateEndBad: 'Buổi hẹn hôm nay như món canh quên muối. Không sao, lần sau {i} mang muối.',
  },
  stern: {
    confess: '{I} không nói đùa chuyện này, và {i} tin {u} cũng không. Câu trả lời là có. {I} sẽ nghiêm túc với {u}.',
    promise: '{I} hứa ít, vì {i} giữ hết những gì đã hứa. Lời này {i} giữ tới cuối đời.',
    breakup: '{I} tôn trọng quyết định của {u}. Lời hứa làm bạn thì {i} vẫn giữ.',
    keepsake: 'Cầm theo. Đây không phải quà xã giao: {i} muốn {u} trở về.', care: 'Vết thương xem rồi, ăn xong thì nghỉ. Đây là mệnh lệnh. ... Nhờ {u} đấy.',
    dateEndGood: 'Lâu rồi {i} mới quên nhìn đồng hồ. {I} muốn có thêm những buổi như hôm nay.', dateEndOk: 'Một buổi tốt. Cảm ơn {u} đã đúng hẹn.', dateEndBad: 'Hôm nay không như {i} mong. {I} cũng có lỗi. Lần sau mình nói thẳng với nhau hơn.',
  },
  dreamy: {
    confess: 'Nghe này, tim {i} đang đập nhịp của một bài hát chưa có lời. {U} vừa viết câu đầu tiên đấy. {I} đồng ý.',
    promise: 'Nếu có kiếp sau, {i} sẽ là ngọn đèn nhà {u}. Còn kiếp này, {i} là người thắp nó, mỗi tối.',
    breakup: 'Vậy là một giấc mơ đẹp tới lúc tỉnh. {I} không tiếc đâu, vì nó đẹp thật.',
    keepsake: '{I} gói một chút ánh trăng cho {u}. Trông thì giống đồ bình thường, nhưng {u} biết rồi đấy.', care: 'Ngồi xuống đây, để cả thế giới chờ ngoài cửa. {I} chăm {u} một lát.',
    dateEndGood: '{I} sẽ cất hôm nay vào chỗ những ngày không bao giờ phai.', dateEndOk: 'Buổi hẹn như trang sách còn dang dở. Lần sau mình viết tiếp nhé.', dateEndBad: 'Hôm nay mây che mất trăng rồi. Trăng vẫn ở đó, {u} đừng lo.',
  },
  practical: {
    confess: '{I} đã cân nhắc chuyện này từ lâu: lợi thì nhiều, hại thì không thấy. Nói gọn lại là... {i} thương {u}. Đồng ý.',
    promise: 'Chung kho, chung bếp, chung đường về. {I} tính rồi, cả đời với {u} vẫn thấy ít.',
    breakup: '{I} hiểu. Chia tay thì chia cho rõ: buồn là phần {i}, còn {u} đừng áy náy.',
    keepsake: 'Đồ dùng được đấy, không phải để trưng đâu. Mang theo mà dùng, {i} yên tâm hơn.', care: 'Người khỏe thì việc mới xong. Ăn hết đi, {i} tính đúng khẩu phần cho {u} rồi.',
    dateEndGood: 'Tổng kết: không tốn bao nhiêu mà vui cả ngày. Phải làm thường xuyên mới được.', dateEndOk: 'Ổn cả. Lần sau mình lên kế hoạch kỹ hơn chút là đẹp.', dateEndBad: 'Hôm nay lỗ rồi. Nhưng làm ăn lâu dài thì có hôm lỗ hôm lãi, {i} không bỏ đâu.',
  },
};
const EVENT_MOOD: Record<Told, NpcMood> = { confess: 'blush', promise: 'blush', breakup: 'sad', keepsake: 'happy', care: 'happy', dateEndGood: 'blush', dateEndOk: 'happy', dateEndBad: 'sad' };

/** Index = the level just reached. */
const LEVEL_UP: string[][] = [
  ['{I} sẽ nhớ mặt {u}.'],
  ['À, {p}, đúng không? {I} nhớ tên {u} rồi.', 'Gặp vài lần là quen mặt nhau rồi, {p} nhỉ.'],
  ['{p} này, từ nay cứ coi {i} là bạn. Cần gì thì nói, đừng ngại.', 'Ở {loc} có thêm một người để {u} tin được rồi đấy, là {i}.'],
  ['{I} không thân với nhiều người đâu. {U} là một trong số ít đó.', 'Có những chuyện {i} chỉ kể được cho {u} thôi, {p} ạ.'],
  ['Nếu ai hỏi {i} tin ai nhất trên đời này, {i} nói tên {u} mà không cần nghĩ.', 'Quen được {u} rồi thì {i} thấy cái thời này cũng không tệ tới thế.'],
];
const LEVEL_TAIL: ByTrait<string> = {
  cheerful: 'Phải ăn mừng mới được!', gruff: 'Đừng có làm mặt thế. {I} chỉ nói một lần.', shy: '{I}... nói ra được rồi.', calm: 'Biết vậy là đủ.',
  playful: 'Giờ thì {i} được trêu {u} thoải mái rồi nhé!', stern: '{I} nói là có suy nghĩ.', dreamy: 'Sao trời chắc cũng sắp đặt cả rồi.', practical: 'Mối này {i} giữ lâu dài.',
};
const BROKEN = ['Có chuyện rồi! Để hôm khác nhé, cẩn thận đấy {u}!', 'Thôi, buổi hẹn tạm dừng ở đây. An toàn trước đã.', 'Mình nói tiếp sau nhé, giờ không phải lúc.'];
const WORKSHOP: ByTrait<string> = {
  cheerful: 'Xưởng của {i} đây, cứ tự nhiên như ở nhà!', gruff: 'Dùng thì dùng. Xong nhớ dọn.', shy: '{U} cứ dùng đi... {i} đứng gọn sang một bên.', calm: 'Mời {u}. Làm thong thả, khéo hơn làm nhanh.',
  playful: 'Mời vào! Làm nổ thì nhớ gọi {i} ra xem.', stern: 'Đồ nghề để đâu trả lại đúng chỗ đó.', dreamy: 'Dụng cụ của {i} quen hơi người rồi, {u} cứ nhẹ tay là chúng nghe lời.', practical: 'Mười phút. Chuẩn bị sẵn nguyên liệu thì làm được khối việc.',
};
const TRAIN: ByTrait<string> = {
  cheerful: 'Nào, khởi động đi! Hôm nay {u} khá hơn hôm qua rồi đấy!', gruff: 'Lại. Lại nữa. ... Tạm được. Mai tới tiếp.', shy: '{U} thử nhấc khuỷu tay cao hơn chút... Đấy, đúng rồi.', calm: 'Thở ra khi ra đòn. Tốt lắm. Hôm nay tới đây thôi.',
  playful: 'Trúng {i} một cái là {u} thắng! ... Suýt nữa! Mai thử lại nhé.', stern: 'Thế đứng chắc hơn rồi. Về ôn lại một trăm lần nữa.', dreamy: 'Đừng nghĩ tới đòn đánh, hãy nghĩ tới dòng nước. Thấy chưa, {u} vừa làm được đấy.', practical: 'Bỏ hết động tác thừa, {u} nhanh hơn hẳn. Hôm nay đáng đồng tiền.',
};

export function eventText(c: LineCtx, ev: SocialEvent): Line {
  const t = c.persona.trait;
  switch (ev) {
    case 'levelUp': return line(c, [own(c, 'levelUp', LEVEL_UP[c.level] ?? LEVEL_UP[0]!), LEVEL_TAIL[t]], c.level >= 3 && c.persona.ageGroup !== 'old' ? 'blush' : 'happy');
    case 'dateBroken': return line(c, [pick(c, 'broken', BROKEN)], 'surprised');
    case 'workshop': return line(c, [WORKSHOP[t]]);
    case 'train': return line(c, [TRAIN[t]]);
    default: return line(c, [EVENTS[t][ev]], EVENT_MOOD[ev]);
  }
}
