/**
 * "Kể về bạn đi": the NPC's own story in parts, one more per relationship level: a deflection, how they came to the work,
 * where they come from, what they hide, what they still want. Built from role, trait and shared pieces, fixed per NPC.
 */
import type { NpcRole } from '../../../shared/index';
import type { Line, LineCtx } from '../npcLines';
import { folkTalk, forFolk, rulerTalk } from './race';
import { folkOf, type FolkId } from './raceVoice';
import { face, line, own, pick, type ByTrait } from './voice';

const STRANGER: ByTrait<string[]> = {
  cheerful: ['Chuyện của {i} dài lắm, kể từ đâu bây giờ! Cứ biết {i} tên {given}, thích cười, ghét ăn cơm một mình. Ghé chơi nhiều rồi {i} kể tiếp.'],
  gruff: ['Hỏi làm gì? {I} tên {given}, làm việc ở {loc}. Thế là đủ cho người mới gặp.'],
  shy: ['Về {i} á? Ơ... chẳng có gì đáng kể đâu. {I} tên {given}. Để... để khi khác nhé.'],
  calm: ['Đời {i} cũng như con đường ngoài kia, có đoạn êm, có đoạn xóc. {U} còn ghé lại thì {i} sẽ kể dần.'],
  playful: ['{I} vốn là hoàng tộc một nước xa xôi... Không tin à? Thế thì lần sau {i} bịa chuyện khác hay hơn.'],
  stern: ['Chuyện riêng thì {i} chỉ nói với người {i} tin. {U} chưa tới lúc đó. Đừng buồn, ai cũng vậy cả.'],
  dreamy: ['{I} là ai ư? Có hôm {i} thấy mình là gió, có hôm là chiếc lá. Hôm nay thì là {given}, đang nói chuyện với {u}.'],
  practical: ['Tên {given}, sức khỏe tốt, chưa nợ ai đồng nào. Muốn biết thêm thì phải quen lâu hơn chút.'],
};

const ORIGIN: Record<NpcRole, [string, string]> = {
  trader: ['{I} bắt đầu với một chiếc xe kéo và hai bao muối. Muối bán hết, xe gãy trục đúng ở {loc}, thế là {i} ở lại.', 'Ngày xưa {i} giữ sổ cho một tiệm tạp hóa. Tiệm không còn, nhưng cuốn sổ thì {i} vẫn viết tiếp.'],
  quest: ['Hồi đầu ai nhờ gì {i} cũng ghi lên một tấm bảng gỗ. Bảng đầy quá, người ta bèn bảo {i} đứng cạnh nó luôn.', '{I} từng chạy thư giữa các làng. Sau cú ngã gãy chân, {i} chuyển sang nhờ những đôi chân khỏe hơn, như {u}.'],
  medic: ['{I} học nghề từ một cuốn sách thiếu mất nửa số trang. Nửa còn lại, bệnh nhân dạy {i}.', 'Người đầu tiên {i} băng bó là em ruột mình. Từ hôm đó {i} không để túi thuốc rời người nữa.'],
  smith: ['Lò đầu tiên của {i} là một cái thùng phuy thủng. Món đầu tiên {i} rèn là cái đinh, cong vẹo, vẫn giữ tới giờ.', 'Cả nhà {i} làm thợ. Tiếng búa là bài hát ru của {i} đấy.'],
  scout: ['{I} lạc trong rừng bảy ngày. Ngày thứ tám thì {i} thuộc khu rừng ấy hơn cả nhà mình.', 'Người ta cần một người chạy nhanh để báo tin. {I} chạy nhanh, đơn giản thế thôi.'],
  radio: ['Trước đây {i} sửa máy hát. Rồi một đêm có giọng nói phát ra từ cái loa chưa cắm điện. {I} ngồi trực từ đó.', '{I} được giao trực đài ba ngày. Chẳng ai tới thay ca cả, nên {i} vẫn trực.'],
  elder: ['Khi mọi người tới đây chỉ có hai căn nhà. Căn dột hơn là của {i}.', 'Chẳng ai bầu {i} làm già làng cả. Chỉ là một hôm nhìn quanh, {i} thấy mình già nhất.'],
  guard: ['Đêm đầu tiên {i} cầm giáo, tay run tới mức giáo gõ vào hàng rào như gõ mõ. Giờ thì hết run rồi. Gần hết.', '{I} từng ngủ quên trong một phiên gác. Không ai chết, may thật. Nhưng từ đó {i} không ngủ quên nữa.'],
  hunter: ['Cây cung đầu tiên của {i} làm từ cành ổi, bắn trượt một con nai đứng yên. Con nai còn quay lại nhìn {i}.', 'Nhà {i} đông miệng ăn. {I} học săn vì đói, rồi giữ nghề vì thích sự yên tĩnh.'],
  farmer: ['{I} mang tới đây đúng một nắm hạt cà rốt trong túi áo. Cả luống ngoài kia là con cháu của nắm hạt ấy.', 'Cha {i} bảo: đất không biết nói dối. {I} thử nói dối đất một mùa, trồng ẩu. Cha đúng.'],
  engineer: ['Hồi nhỏ {i} tháo tung cái đồng hồ của nhà. Lắp lại thì nó chạy ngược. Mẹ {i} treo nó lên tường, bảo là để nhớ mà học tiếp.', '{I} từng xây cầu. Rồi {i} phải tự tay phá cây cầu ấy để chặn bầy quái. Từ đó {i} chỉ thích sửa thôi.'],
  innkeeper: ['Quán này trước là nhà kho. Một đêm mưa có sáu người xin ngủ nhờ, sáng ra họ quét sạch kho để trả ơn. Thế là thành quán.', '{I} thích nghe tiếng bát đũa. Nhà vắng tiếng bát đũa thì buồn lắm, nên {i} mở quán.'],
  carpenter: ['Thầy {i} bắt {i} bào một tấm ván suốt ba tháng. Tới khi soi mặt được vào tấm ván, thầy mới cho cầm đục.', 'Món đầu tiên {i} đóng là cái nôi cho em gái. Nó hơi nghiêng, nhưng em {i} ngủ ngon lắm.'],
  alchemist: ['Lông mày bên trái của {i} từng cháy sạch. Bình thuốc hôm đó thì lại thành công, nên {i} thấy cũng đáng.', '{I} đi tìm thuốc cho mẹ, tìm mãi hóa ra thành nghề. Mẹ {i} khỏi bệnh rồi, vẫn chê thuốc {i} đắng.'],
  cook: ['Nồi canh đầu tiên {i} nấu, cả nhà khen ngon rồi lén đổ đi. {I} thấy hết. Vì cái nồi canh đó mà {i} thành đầu bếp.', '{I} nấu cho đoàn người sơ tán suốt một mùa đông, chỉ có khoai với muối. Vậy mà giờ ai cũng nhắc bữa ăn ấy.'],
  instructor: ['{I} thua trận đầu tiên trong đời sau đúng hai nhịp thở. Người thắng {i} sau này thành thầy của {i}.', 'Học trò đầu của {i} giờ giỏi hơn {i} rồi. Đó là ngày {i} biết mình dạy được.'],
  explorer: ['Bà {i} kể ở cuối bản đồ có một cây to bằng cả ngôi làng. {I} đi tìm, thấy thật. Thế là không dừng lại được nữa.', '{I} vẽ tấm bản đồ đầu tiên bằng than củi, trên lưng áo một người bạn. Bạn ấy vẫn chưa giặt cái áo.'],
  captain: ['{I} say sóng suốt năm đầu đi biển. Thuyền trưởng cũ cười {i} cả năm, rồi trao lại con thuyền cho {i}.', 'Con thuyền này {i} vớt lên từ bãi cạn. Người ta bảo nó bỏ đi rồi. {I} không thích câu đó.'],
  enchanter: ['Một đêm mưa, chiếc nhẫn của mẹ {i} tự sáng lên. {I} dành cả tuổi trẻ để hiểu vì sao, và mới hiểu được một nửa.', '{I} từng làm cái thìa biết phát sáng. Vô dụng, nhưng trẻ con ở {loc} thích lắm.'],
  summoner: ['Con chó của {i} mất năm {i} mười tuổi. Đêm nào nó cũng về nằm cuối giường. Người khác sợ, còn {i} thì học cách chào nó.', 'Người ta nghĩ {i} nói chuyện một mình. Thật ra có người trả lời đấy, chỉ là họ nói rất khẽ.'],
};

const PAST = [
  'Nhà {i} ngày trước ở ngay rìa thành phố. Cửa sổ bếp nhìn ra ga tàu, chiều nào {i} cũng đếm toa. Giờ {i} vẫn hay đếm mọi thứ, như một thói quen.',
  '{I} có một người anh em đi theo đoàn sơ tán khác. Mỗi khi có người lạ tới, {i} vẫn nhìn mặt họ thật kỹ.',
  'Mẹ {i} hay hát lúc gấp quần áo. {I} quên lời mất rồi, chỉ còn nhớ điệu. Thỉnh thoảng {i} ngân lại, sợ quên nốt.',
  'Có mùa đông {i} đi bộ mười hai ngày với một đôi giày rách. Người cho {i} đôi giày mới không để lại tên. {I} vẫn nợ người đó một lời cảm ơn.',
  '{I} từng có một khu vườn nhỏ, chỉ trồng hoa, chẳng ăn được gì. Lúc phải đi, {i} tiếc nó hơn tiếc nhà.',
  'Tối cuối cùng ở nhà cũ, cả xóm mang đồ ăn ra đường ăn chung vì không mang theo được. Vừa khóc vừa ăn, vậy mà là bữa ngon nhất đời {i}.',
  '{I} giữ một chiếc chìa khóa. Cánh cửa của nó không còn nữa. Nhưng vứt đi thì {i} không nỡ.',
  'Hồi mới tới {loc}, {i} không nói chuyện với ai suốt cả tháng. Rồi có đứa trẻ con dúi cho {i} một củ khoai nướng. {I} ở lại vì củ khoai đó đấy.',
  'Em út của {i} viết thư giỏi lắm, chữ đẹp như in. Lá cuối cùng {i} nhận được đã lâu rồi. {I} thuộc từng dấu phẩy.',
  '{I} từng lạc đường trong sương với một ông cụ mù. Ông cụ dẫn đường, còn {i} thì tả cảnh cho cụ nghe. Hai người cùng về tới nơi.',
  'Ngày xưa {i} hay cãi nhau với cha vì chuyện vặt. Bây giờ có những câu {i} nói ra, nghe y hệt giọng ông.',
  'Có lần {i} giận bạn thân, bỏ đi không chào. Sáng hôm sau làng bạn ấy phải di tản. Từ đó, dù bực tới đâu {i} cũng chào người ta tử tế.',
];

const SECRET: ByTrait<[string, string]> = {
  cheerful: ['Nói {u} nghe thôi nhé: {i} cười nhiều vì sợ khoảng lặng. Lúc yên quá, {i} hay nghĩ tới những người đã đi xa. Có {u} ở đây thì yên một chút cũng không sao.', 'Có hôm {i} mệt lắm mà vẫn cười, vì cả {loc} quen thấy {i} vui rồi. Trước mặt {u}, {i} được phép không cười, đúng không?'],
  gruff: ['{I} nói năng khó nghe, {i} biết. Từng có người hiền lành với tất cả mọi người, rồi mất hết. {I} học cách xù lông. Với {u} thì... {i} đang tập lại.', '{I} giữ hết quà người ta tặng, cả cái khăn xấu nhất. Nói ra là {i} chối đấy.'],
  shy: ['{I} hay viết sẵn những điều muốn nói với {u} ra giấy. Tới lúc gặp thì quên sạch. Hôm nay... {i} nhớ được câu này: cảm ơn {u}.', 'Hồi nhỏ {i} nói lắp, bị trêu nhiều nên thôi không nói nữa. {U} là người đầu tiên chờ {i} nói hết câu.'],
  calm: ['Người ta khen {i} bình tĩnh. Thật ra đêm nào {i} cũng thức dậy một lần, đi một vòng xem mọi người còn đủ không rồi mới ngủ lại được.', '{I} từng nóng tính lắm. Một lần nổi giận, {i} để mất một người. Sự điềm đạm này, {i} trả giá mới có.'],
  playful: ['{I} đùa suốt để không ai hỏi {i} có ổn không. {U} hỏi rồi. Ừ thì... hôm nay {i} ổn. Thật đấy, lần này không đùa.', 'Trò đùa đầu tiên {i} bày ra là để em {i} khỏi khóc trong hầm trú. Nó cười. Từ hôm đó {i} thấy đùa cũng là một cách cứu người.'],
  stern: ['{I} khắt khe với người khác, vì có lần {i} dễ dãi với chính mình và người khác phải trả giá. {I} chưa kể chuyện này cho ai ở đây.', '{I} có một cuốn sổ ghi tên những người {i} đã hứa bảo vệ. Tên {u} ở trang mới nhất.'],
  dreamy: ['{I} mơ mộng vì ngoài đời có những thứ {i} chưa dám nhìn thẳng. Kể ra với {u}, tự nhiên thấy nó nhỏ lại.', 'Mỗi ngôi sao {i} đặt tên đều là tên một người {i} từng quen. Trời càng về khuya, {i} càng đỡ thấy cô đơn.'],
  practical: ['{I} tính toán từng đồng vì đã có mùa đông {i} đếm từng hạt gạo cho cả nhà. Đếm sai một lần. {I} không muốn sai lần nữa.', 'Có một thứ {i} giữ mà chẳng dùng được vào việc gì: cái cúc áo của mẹ. {I} chưa bao giờ ghi nó vào sổ.'],
};

const DREAM: Record<NpcRole, string> = {
  trader: 'Sau này {i} muốn mở một tiệm có biển hiệu đàng hoàng, cửa kính, bên trong có kẹo cho trẻ con. Kẹo thì không tính tiền.',
  quest: '{I} mơ một ngày tấm bảng nhờ việc trống trơn. Hôm đó {i} sẽ ngồi uống trà cả buổi mà không thấy áy náy.',
  medic: '{I} muốn có một căn phòng sáng, giường sạch, và nhiều ngày liền chẳng có ai phải nằm lên đó.',
  smith: '{I} muốn một ngày được rèn toàn lưỡi cày với chuông gió, không phải gươm giáo nữa.',
  scout: '{I} muốn đi hết con đường ven biển mà không phải ngoái lại nhìn sau lưng lần nào.',
  radio: '{I} mơ bật máy lên, và có người ở đầu bên kia nói: chúng tôi vẫn ở đây.',
  elder: 'Già rồi, chỉ mong thấy lũ trẻ ở {loc} lớn lên mà không biết tiếng còi báo động là gì.',
  guard: '{I} muốn một đêm được ngủ thẳng giấc, sáng dậy cổng vẫn mở và chẳng ai thấy lạ.',
  hunter: '{I} muốn dựng một căn nhà nhỏ cạnh rừng, sáng ra nai tới ăn trước cửa mà {i} không cần với lấy cung.',
  farmer: '{I} muốn trồng một vườn cây ăn quả. Cây lâu lớn lắm, phải tin là mình còn ở lại mới dám trồng.',
  engineer: '{I} muốn thắp đèn cho cả {loc}. Mỗi nhà một bóng, tối nhìn từ đồi xuống như sao rơi.',
  innkeeper: '{I} muốn quán có tầng hai, có ban công. Và một phòng luôn để trống cho {u}.',
  carpenter: '{I} muốn đóng một chiếc bàn thật dài, đủ cho cả {loc} ngồi ăn chung một bữa.',
  alchemist: '{I} muốn tìm ra bình thuốc chữa được thứ đã biến người ta thành xác sống. Chưa ai tin là có. {I} thì tin.',
  cook: '{I} muốn viết một cuốn sách dạy nấu ăn, để những món này không biến mất cùng người nấu.',
  instructor: '{I} muốn dạy một lớp học trò không cần dùng tới điều {i} dạy. Học cho khỏe người, cho vui thôi.',
  explorer: '{I} muốn vẽ xong tấm bản đồ không còn chỗ trống nào, rồi viết ở góc: tới đây không còn gì phải sợ.',
  captain: '{I} muốn đưa thuyền đi mãi về phía mặt trời mọc, xem bên kia còn ai thắp hải đăng không.',
  enchanter: '{I} muốn phù phép một thứ thật nhỏ, để người đi xa chạm vào là biết ở nhà vẫn có người chờ.',
  summoner: '{I} muốn một ngày mở được cánh cửa thật êm, để những linh hồn còn quanh quẩn được về nhà.',
};
const DREAM_TAIL: ByTrait<string[]> = {
  cheerful: ['Hôm đó nhất định phải có {u}, thiếu là {i} không khai tiệc đâu!'],
  gruff: ['Đừng có cười. Và... nhớ có mặt hôm đó.'],
  shy: ['{I} chưa nói với ai cả. Chỉ {u} thôi.'],
  calm: ['Không vội. Có người cùng chờ thì chờ bao lâu cũng được.'],
  playful: ['Còn {u} thì được làm phó ban trò vui. Chức to đấy!'],
  stern: ['{I} nói ra rồi, tức là {i} sẽ làm. {U} làm chứng nhé.'],
  dreamy: ['{U} có thấy nó không? {I} kể mà như đang nhìn thấy rồi.'],
  practical: ['{I} tính rồi: thêm {u} một tay thì sớm được phân nửa thời gian.'],
};
const LOVE_STORY = [
  'Trước đây {i} kể chuyện đời mình toàn dùng chữ "tôi". Dạo này kể tới đoạn sau là tự nhiên có thêm {u} trong đó.',
  'Hồi mới quen {u}, {i} hay kiếm cớ đứng gần lối vào hơn. {U} không nhận ra thật à?',
  '{I} từng nghĩ thời buổi này thương ai là dại. Giờ {i} thấy không thương ai mới là phí.',
  'Có hôm {i} đi ngang chỗ hai đứa mình từng ngồi, đứng lại cười một mình. Người ta nhìn {i} như nhìn người ốm.',
];

/** PAST lines that only fit some peoples: city and evacuation stories nobody but humans has, bodies that wear no shoes, … */
const PAST_NOT: Record<number, 'all' | FolkId[]> = {
  0: 'all', 1: 'all', 5: 'all', 11: 'all', 2: ['slime', 'celestial'], 10: ['slime', 'celestial'], 3: ['lamia', 'slime', 'atlantean', 'celestial'],
  7: ['undead', 'vampire', 'slime', 'atlantean', 'celestial'],
};

export function selfLine(c: LineCtx): Line {
  const king = rulerTalk(c);
  if (king) return line(c, [king.self[c.n % 2]!], king.face ?? 'neutral');
  if (c.romance && c.n % 3 === 2) return line(c, [pick(c, 'loveStory', LOVE_STORY)], 'blush');
  // The newest part, or on odd talks an earlier one.
  const part = c.level === 0 ? 0 : c.n % 2 === 0 ? c.level : 1 + ((c.n >> 1) % c.level);
  const t = c.persona.trait;
  const f = folkTalk(c);
  if (f) {
    const me = folkOf(c)!;
    const past = forFolk(c, PAST, PAST.map((_, i) => i).filter((i) => PAST_NOT[i] === 'all' || PAST_NOT[i]?.includes(me)));
    if (part === 1) return line(c, [own(c, 'origin', f.origin)]);
    if (part === 2) return line(c, [own(c, 'past', [...f.past, ...f.past, ...past])], 'sad');
    if (part === 3) return line(c, [own(c, 'secret', [f.secret, ...SECRET[t]])], t === 'shy' ? 'blush' : 'sad');
    if (part === 4) return line(c, [own(c, 'dream', [f.dream, DREAM[c.npc.role]]), own(c, 'dreamTail', DREAM_TAIL[t])], face(c));
  }
  switch (part) {
    case 0: return line(c, [own(c, 'stranger', STRANGER[t])]);
    case 1: return line(c, [own(c, 'origin', ORIGIN[c.npc.role])]);
    case 2: return line(c, [own(c, 'past', PAST)], 'sad');
    case 3: return line(c, [own(c, 'secret', SECRET[t])], t === 'shy' ? 'blush' : 'sad');
    default: return line(c, [DREAM[c.npc.role], own(c, 'dreamTail', DREAM_TAIL[t])], face(c));
  }
}
