/** "Hỏi về nghề": useful tips per profession (keep them true to docs/GAME_RULES.md), one of them only for close friends. */
import { BASIC_CLASSES, CLASSES, NEXT_CLASSES, STAGE_NEEDS, type NpcRole } from '../../../shared/index';
import type { Line, LineCtx } from '../npcLines';
import { folkTalk, oh, rulerTalk } from './race';
import { line, pick, type ByTrait } from './voice';

const OPEN: ByTrait<string[]> = {
  cheerful: ['Ôi, hỏi trúng chỗ ngứa rồi!', 'Chuyện nghề à, {i} nói cả ngày không hết!'],
  gruff: ['Nghe cho kỹ, {i} không nhắc lại.', 'Nghề này nói thì dễ.'],
  shy: ['{U} muốn nghe thật à... vậy {i} kể nhé.', 'Nói về nghề thì {i} đỡ ngại hơn.'],
  calm: ['Nghề nào cũng cần kiên nhẫn.', '{I} kể một điều nhỏ thôi, mà dùng được lâu.'],
  playful: ['Bí mật nghề nghiệp đấy, ghé tai lại đây!', 'Câu này đáng giá một đồng vàng, nhưng hôm nay miễn phí.'],
  stern: ['Ghi nhớ điều này.', 'Làm nghề thì phải làm cho đúng.'],
  dreamy: ['Nghề của {i} cũng giống như kể một câu chuyện.', 'Lúc làm việc, {i} quên cả ngày tháng.'],
  practical: ['Nói ngắn gọn cho dễ dùng.', 'Đây, một mẹo tiết kiệm cho {u}.'],
};

/** General tips, then one (last) told from Bạn thân on. */
const TIPS: Record<NpcRole, { all: string[]; close: string }> = {
  trader: {
    all: [
      'Kho còn nhiều thì giá rẻ, sắp hết thì giá đắt gấp đôi. Mua lúc hàng mới đầy là lời nhất.',
      'Bán thì ngược lại: chỗ nào đang thiếu món đó, người ta mua được nửa giá gốc. Kho đầy rồi thì chỉ còn một phần tư.',
      'Mỗi vùng thiếu một thứ khác nhau. Chịu khó mang hàng từ nơi này sang nơi khác là sống được.',
    ],
    close: 'Kho của {i} chừng mười lăm phút là đầy lại từ con số không. Mua một nửa, dạo một vòng rồi quay lại, {u} trả ít hơn hẳn.',
  },
  quest: {
    all: [
      'Nhận nhiều việc một lúc cũng được, nhưng tối đa năm việc thôi, ôm quá thì hỏng cả.',
      'Việc dọn ổ quái trả công cao nhất, mà cũng nên rủ người đi cùng.',
      'Nhận việc đi tìm chỗ nào thì {i} đánh dấu chỗ đó lên bản đồ của {u} luôn.',
    ],
    close: 'Người trong vùng ai cũng có nỗi lo riêng. {U} thân với họ, họ mới nói ra, và quà cảm ơn thường không tệ đâu.',
  },
  medic: {
    all: [
      'Nước hồ uống thẳng thì năm lần có một lần đau bụng. Đun sôi hoặc lấy nước giếng là yên tâm.',
      'Bị quái cào chảy máu thì băng lại ngay, rồi dùng thuốc sát trùng. Để nhiễm trùng là vết thương không lành nổi.',
      'Thịt sống, cá sống, nấm sống đều dễ đau bụng. Nướng lên, mất có mấy giây thôi mà.',
      'Đau bụng thì trà thảo dược hoặc thuốc thảo dược là đủ, đừng phí thuốc quý.',
    ],
    close: 'Trước khi đi đánh nhau hãy dùng thuốc sát trùng: năm phút sau đó vết cào nào cũng không nhiễm trùng được. Ít người biết lắm.',
  },
  smith: {
    all: [
      'Đồ sứt mẻ dưới một phần năm độ bền là phải sửa. Về không thì nó chỉ còn là cục sắt, tuy không mất.',
      'Hai quặng với một than ra một thỏi. Muốn thép thì hai thỏi sắt với hai than, lò phải cấp ba.',
      'Từ đồ bậc ba trở lên phải có bản vẽ. Bản vẽ kiếm ở thương nhân, ổ quái, hầm ngục.',
      'Tay nghề càng vượt yêu cầu, món đồ ra lò càng dễ đẹp. Đừng vội rèn thứ vừa đủ sức.',
    ],
    close: 'Đủ bộ bốn món cùng bậc, mũ, áo, găng, giày, thì cứng cáp hơn hẳn. Đừng tiếc một chiếc găng cao bậc mà phá bộ.',
  },
  scout: {
    all: [
      'Chỗ nào chưa đi qua thì bản đồ còn sương. Người cùng thị trấn đi thì bản đồ của {u} cũng sáng theo.',
      'Nước nông lội qua được, chỉ chậm chân. Nước sâu thì phải có thuyền.',
      'Đi trên đường cái nhanh hơn đi giữa đồng một chút, lại dễ thấy quái từ xa.',
    ],
    close: 'Bị đuổi ngoài trời thì cứ giữ hơi mà chạy: không con thú thường nào theo kịp người đang chạy hết sức. Chỉ đừng để cạn thể lực.',
  },
  radio: {
    all: [
      'Máy phát ăn gỗ, than hoặc xăng. Một can xăng chạy được mười phút, than thì một phút rưỡi.',
      'Pin mặt trời trời nắng thì khỏe, gặp bão gần như vô dụng. Phải có ắc quy đi kèm.',
      'Các món điện cách nhau tám ô trở lại là tự nối với nhau. Đừng đặt xa quá.',
    ],
    close: 'Tín hiệu ấy không phải tiếng máy hỏng. Có người cố ý phát nó. {I} nghe đủ lâu để phân biệt được.',
  },
  elder: {
    all: [
      'Già rồi mới hiểu: người còn sống tới giờ là người biết quay về trước khi trời tối.',
      'Cứ ba đêm lại có một đêm trăng máu. Lũ quái kéo tới ba đợt, tường phải vá xong từ chiều.',
      'Đừng ăn cả chồng đồ để lâu. Hết độ tươi là hỏng cả chồng, chẳng chừa cái nào.',
    ],
    close: 'Những tờ giấy bỏ lại quanh vùng này đều kể về Dự án Bình Minh. Đọc cho đủ, {u} sẽ hiểu vì sao người già hay thở dài.',
  },
  guard: {
    all: [
      'Đêm thứ mấy thì có bấy nhiêu xác sống tới nhà {u}, tối đa mười con. Cứ thế mà chuẩn bị tường.',
      'Quái gặp tường là đập, mỗi con đập mười lăm nhát rồi bỏ đi. Tường dày là qua đêm được.',
      'Khi làng bị đánh, giữ rào chắn trước. Rào còn thì dân còn.',
      'Thấy quái vung tay có tia đỏ là lùi một bước. Nó đánh hụt, mình đánh trả.',
    ],
    close: 'Đứng giữ làng cùng bọn {i} đi, sáng ra ai góp sức cũng có công. Cứu người bị thương hay sửa rào cũng được tính, không cần giỏi đánh.',
  },
  hunter: {
    all: [
      'Kéo căng cung rồi hẵng thả. Đầy lực thì mũi tên mạnh gấp đôi và xuyên thêm một con.',
      'Sói đi theo bầy: đánh một con là cả đàn quanh đó lao vào. Đếm trước rồi hãy bắn.',
      'Nai chạy khi {u} tới gần sáu ô. Bắn từ xa, đừng đuổi.',
      'Lợn rừng không đánh ai trước đâu. Nhưng chọc nó rồi thì tránh sang bên, đừng chạy thẳng.',
    ],
    close: 'Con nào có khiên trước mặt thì vòng ra sau mà đánh. Cả cua rạn lẫn lính xác sống đều hở lưng.',
  },
  farmer: {
    all: [
      'Cây chỉ lớn khi đất còn ướt. Mỗi lần tưới được năm phút, mưa thì trời tưới hộ.',
      'Bón phân thì cây lớn nhanh gấp rưỡi hơn. Đồ ôi, xương vụn cứ cho vào thùng ủ.',
      'Cà rốt bảy phút là nhổ, khoai chín phút nhưng được nhiều củ hơn.',
    ],
    close: 'Thảo dược cũng trồng được, có sáu phút thôi. Trồng một luống cạnh nhà, khỏi vào rừng tìm thuốc lúc đang ốm.',
  },
  engineer: {
    all: [
      'Tháp canh bắn quái trong bảy ô. Đặt sao cho nó nhìn được chỗ tường yếu nhất.',
      'Tường đá chịu đòn gấp hai lần rưỡi tường gỗ. Có đá thì đừng tiếc.',
      'Sửa công trình rẻ hơn dựng lại nhiều. Thấy nứt là vá ngay.',
      'Tủ lạnh phải có điện mới giữ đồ tươi lâu. Mất điện thì cũng chỉ như thùng đá.',
    ],
    close: 'Đặt bẫy gai ngay trước cửa, quái dồn vào đó mà đập. Vừa đỡ tường vừa khỏi tốn tên.',
  },
  innkeeper: {
    all: [
      'Người ngủ đủ thì tay khỏe, chân nhanh. Mệt lả mà ra trận là tự bó tay mình.',
      'Ăn một bữa nóng rồi hẵng đi, no đủ chất thì vết thương mau lành hơn.',
      'Có lều thì ban ngày ngủ ngoài trời được, miễn quanh đó không có quái.',
    ],
    close: 'Cả thị trấn cùng ngủ thì đêm qua nhanh lắm, trừ đêm trăng máu. Rủ nhau đi ngủ sớm cũng là một chiến thuật.',
  },
  carpenter: {
    all: [
      'Xưởng của {i} cho thuê được. Có gỗ, có dây là tự tay làm cung, nỏ, mũi tên.',
      'Xưởng mộc lên cấp ba thì đóng được thuyền, nhưng phải có bản thiết kế.',
      'Tháp canh phải dựng gần xưởng mộc. Nhiều người dựng xưởng tít góc kia rồi mới ngớ ra.',
      'Tường gỗ sáu gỗ một tấm. Chặt đủ rồi hẵng dựng một lượt, đừng để hở nửa chừng.',
    ],
    close: 'Gỗ lõi trong Rừng Xanh Thẳm mới là gỗ thật. Đồ bậc ba nào cũng cần tới nó, lấy dư ra mà để dành.',
  },
  alchemist: {
    all: [
      'Các bình thuốc dùng chung hai mươi giây nghỉ. Đừng uống bình thể lực ngay trước lúc cần bình máu.',
      'Đi vùng dữ thì nấu thuốc chống trước: đầm lầy, băng giá, sa mạc, núi lửa đều có loại riêng, tác dụng mười phút.',
      'Túi độc của nhện là nguyên liệu quý: thuốc giải và bình cuồng nộ đều cần nó.',
      'Uống xong nhớ giữ bình rỗng. Cát, đất sét thì nhiều, công nặn bình mới mệt.',
    ],
    close: 'Bình tập trung uống ngay trước lúc ra đòn lớn, chí mạng tăng hẳn trong hai phút. Nhiều người uống sớm quá, phí nửa bình.',
  },
  cook: {
    all: [
      'Xiên nướng chỉ cần thịt nướng, nấm và quả mọng, mà no hơn ăn từng thứ một.',
      'Món hầm thợ săn cho no đủ chất tới mười phút. Đi hầm ngục thì mang theo nó.',
      'Thịt khô với cá hun khói không bao giờ hỏng. Đi xa cứ mang hai thứ đó.',
      'Bánh cuốn cay làm người ta đánh hăng hơn, nhưng cũng mau khát hơn. Nhớ mang nước.',
    ],
    close: 'Khi gộp hai chồng đồ ăn, cả chồng tính theo cái cũ hơn. Cứ để riêng đồ mới, đừng gộp vội.',
  },
  instructor: {
    all: [], // built from the class data below
    close: 'Đừng so bậc lớp với người khác. Bậc nào cũng tới được mọi lớp, chỉ có người bỏ cuộc giữa chừng là không.',
  },
  explorer: {
    all: [
      'Mỗi vùng có một cột dịch chuyển. Chạm vào một lần, sau này trả ít xu là tới, miễn không đang đánh nhau.',
      'Cổng vùng chỉ mở cho người đủ cấp. Bù lại quái cũng không qua được, chạy qua cổng là thoát.',
      'Rương chỉ hiện ra khi {u} tới gần. Đi chậm qua phế tích, đừng chạy vèo một cái.',
      'Ổ quái dọn xong là sạch hẳn, lại mở ra hầm ngục bên dưới. Nhớ quay lại cửa ổ nhận phần của mình.',
    ],
    close: 'Yêu tinh kho báu hiếm lắm, thấy là phải đuổi: nó chỉ chạy, không đánh, và biến mất sau bốn mươi giây.',
  },
  captain: {
    all: [
      'Đi thuyền của {i} thì trả tiền theo đường xa gần. Tự có thuyền gỗ thì khỏi trả, nhưng phải tự chèo.',
      'Quần Đảo Thiên Không phải cấp tám mươi lăm mới lên bờ được. {I} chở được người, không cãi được cổng đá.',
      'Nước quanh đảo mặn chát, không uống được. Mang nước ngọt từ đất liền.',
      'Biển ở đây hay bão. Thấy mây đen thì neo lại, bão nào rồi cũng tan.',
    ],
    close: 'Rồng Pha Lê hay lượn giữa mấy hòn đảo. Thấy trời lóe xanh thì đừng ngắm lâu, nó cũng đang ngắm {u} đấy.',
  },
  enchanter: {
    all: [
      'Đá rèn đổi được các dòng phụ của món đồ, còn món đồ, độ hiếm và cấp nâng vẫn giữ nguyên.',
      'Độ hiếm và bậc là hai chuyện khác nhau. Kiếm bậc thấp mà hiếm vẫn có thể thua kiếm bậc cao tầm thường.',
      'Trượng phép xoay vòng lửa, băng, sét. Gặp quái kỵ lửa thì canh đúng nhịp mà đánh.',
      'Mỗi con quái sợ một hệ. Mở Sổ quái ra xem trước khi chọn vũ khí.',
    ],
    close: 'Đừng đổi dòng phụ lúc còn đồ bậc thấp. Để dành đá rèn cho món {u} sẽ mặc thật lâu.',
  },
  summoner: {
    all: [
      'Mảnh kỹ năng đem tới tế đàn thì viết thành cuộn được. Tế đàn càng cao, cuộn càng quý.',
      'Quân triệu hồi đi theo chủ, và mỗi con chiếm một phần sức. Gọi cho khéo, đừng gọi cho đông.',
      'Cuộn tiến hóa cũng viết được ở tế đàn: mười hai mảnh, hai trăm xu và ba phần bột xương là ra cuộn đầu tiên.',
      'Thấy quân mình yếu thì thu hồi về cho nó nghỉ. Linh hồn cũng biết đau.',
    ],
    close: 'Bảo quân phòng thủ khi {u} cần chạy, bảo chúng tấn công khi {u} đã đứng vững. Người mới hay làm ngược lại.',
  },
};

/** Advice about the class tree, straight from shared/class. */
function classTips(c: LineCtx): string[] {
  const basic = BASIC_CLASSES[c.n % BASIC_CLASSES.length]!;
  const next = NEXT_CLASSES[basic]!.map((id) => CLASSES[id]).filter((s) => !s.hidden);
  const at = (c.n >> 2) % Math.max(1, next.length);
  const some = [0, 1, 2].map((k) => next[(at + k) % next.length]!).filter((s, k, a) => a.indexOf(s) === k);
  const mid = some[0]!;
  const later = NEXT_CLASSES[mid.id]!.map((id) => CLASSES[id]).filter((s) => !s.hidden).map((s) => s.name);
  return [
    `Con đường nào cũng có mấy ngã rẽ: thức tỉnh ở cấp 5, chọn chuyên môn ở cấp ${STAGE_NEEDS[2].level}, rồi tới các mốc ${STAGE_NEEDS[3].level}, ${STAGE_NEEDS[4].level}, ${STAGE_NEEDS[5].level} và ${STAGE_NEEDS[6].level}. Đã rẽ rồi thì không quay lại.`,
    `${CLASSES[basic].name} tới cấp ${STAGE_NEEDS[2].level} có thể thành ${some.map((s) => s.name).join(', ')}${next.length > some.length ? ' và còn nữa' : ''}. Xem kỹ cây lớp trước khi chọn.`,
    ...(later.length ? [`Ai theo ${mid.name} thì tới cấp ${STAGE_NEEDS[3].level} sẽ gặp ngã rẽ tiếp: ${later.join(' hoặc ')}. Nghĩ từ bây giờ là vừa.`] : []),
    `Tiến hóa không chỉ cần cấp. Lần đầu phải có thông thạo ${STAGE_NEEDS[2].mastery}, một cuộn tiến hóa và ${STAGE_NEEDS[2].materials?.coin ?? 0} xu. Thông thạo lên nhờ đánh quái, hoặc tập với {i}.`,
    'Lớp mới không xóa cái cũ: nội tại và kỹ năng của các lớp đã đi qua vẫn còn nguyên. Học gì cũng không phí.',
  ];
}

export function workLine(c: LineCtx): Line {
  const king = rulerTalk(c);
  if (king && c.n % 2 === 0) return line(c, [king.work], king.face ?? 'neutral');
  const t = TIPS[c.npc.role];
  const tips = c.npc.role === 'instructor' ? classTips(c) : t.all;
  const list = [...tips, ...(folkTalk(c)?.work ?? []), ...(c.level >= 3 ? [t.close] : [])];
  return line(c, [oh(c) ?? pick(c, 'open', OPEN[c.persona.trait]), pick(c, 'tip', list)]);
}
