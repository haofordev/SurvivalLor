/**
 * Lore notes (atlas 2026-12-18, atlas.ts NoteState): papers in buildings and camps that tell the world's story bit by
 * bit (the infection, the hospital, the research lab, the radio). Agent N writes the entries (Vietnamese, short,
 * 2–5 sentences each, about 20 of them) and places them via mapgen's note sites (W picks spots by `where`).
 * Keys are stable ids saved in SelfState.lore.
 *
 * The story in short: the research lab ran "Dự án Bình Minh" (a fast-healing agent from a forest fungus, tested on
 * animals, then on volunteers); samples leaked into the river through the water plant; the hospital overflowed with
 * "sốt đỏ" patients who rose again; the city was evacuated and the bridges blown to slow the spread; a radio operator
 * stayed at the tower broadcasting a signal; monsters gathered in lairs around eggs, cores and totems; a few hoped the
 * lake island was clean. Two keys are used by the radio story quest chain (server quests.ts): `radio_log` (at the radio
 * tower, the first step) and `lab_final` (inside the research lab, the last step).
 */
import type { LocationKind } from './atlas';
import type { LayerZoneId } from './zones';

export interface LoreDef {
  title: string;
  text: string;
  /** Location kinds where this note may lie (mapgen picks one location of these kinds). Missing = any camp / cabin. */
  where?: LocationKind[];
  /** A note of a layer region: lies at one of its landmarks (server mapgenLayers.ts), never on the surface. */
  zone?: LayerZoneId;
  /** Chapter order in the journal (lower first). */
  order: number;
}

/** Lore keys the radio story chain needs (quests.ts): the operator's log, and the truth inside the lab. */
export const LORE_STORY_START = 'radio_log';
export const LORE_STORY_END = 'lab_final';

export const LORE: Record<string, LoreDef> = {
  first_day: {
    title: 'Trang nhật ký rách',
    text: 'Ngày thứ nhất sau khi còi báo động tắt. Không ai trả lời radio. Tôi khóa cửa và đếm số đồ hộp còn lại.',
    where: ['cabin', 'camp'],
    order: 0,
  },
  lab_memo: {
    title: 'Bản ghi nhớ nội bộ: Dự án Bình Minh',
    text:
      'Mẫu nấm lấy từ rừng phía bắc giúp vết thương trên chuột lành trong vài giờ. Ban giám đốc muốn thử trên người tình nguyện ngay quý này. ' +
      'Nhóm an toàn sinh học phản đối, nhưng ngân sách đã duyệt. Mọi tài liệu phải mang dấu MẬT.',
    where: ['lab', 'district'],
    order: 1,
  },
  lab_shipment: {
    title: 'Phiếu giao hàng bị nhàu',
    text:
      'Lô 14: hai mươi thùng mẫu "BM-7", giữ lạnh, giao cho nhà máy xử lý chất thải. Người nhận ký vội, không ai kiểm tra niêm phong. ' +
      'Bên dưới có ai đó viết tay: "Thùng số 9 bị rò."',
    where: ['factory', 'district'],
    order: 2,
  },
  water_plant_report: {
    title: 'Báo cáo ca đêm, nhà máy nước',
    text:
      'Chỉ số đục ở bể lắng tăng gấp ba, nước có mùi ngai ngái như nấm mốc. Tôi đã báo lên trên nhưng được bảo cứ cấp nước bình thường. ' +
      'Hai đồng nghiệp ca sáng xin nghỉ vì sốt.',
    where: ['water_plant'],
    order: 3,
  },
  water_warning: {
    title: 'Tờ rơi dán ở giếng làng',
    text:
      'ĐỪNG UỐNG NƯỚC MÁY. Đun sôi mọi thứ, hoặc lọc qua than và cát. Ai sốt đỏ mặt thì cách ly ngay, đừng để họ ngủ cạnh người khác.',
    where: ['village', 'water_plant', 'town'],
    order: 4,
  },
  hospital_overflow: {
    title: 'Bảng phân ca khoa cấp cứu',
    text:
      'Ba trăm giường, sáu trăm bệnh nhân. Ai cũng sốt cao, da đỏ, rồi lịm đi. Phòng xác đã đầy từ thứ Ba. ' +
      'Bác sĩ trưởng ra lệnh khóa tầng hầm và không ai được xuống đó nữa.',
    where: ['hospital'],
    order: 5,
  },
  nurse_diary: {
    title: 'Nhật ký của một y tá',
    text:
      'Bệnh nhân giường 12 đã ngừng thở lúc 3 giờ sáng. Lúc 3 giờ 40, anh ta ngồi dậy. Tôi đã khóa cửa phòng và chạy. ' +
      'Nếu ai đọc được trang này: những gì dưới tầng hầm không còn là người nữa.',
    where: ['hospital', 'district'],
    order: 6,
  },
  evacuation_notice: {
    title: 'Thông báo sơ tán khẩn cấp',
    text:
      'Theo lệnh của ủy ban, toàn bộ cư dân thành phố di chuyển theo các trục đường chính tới điểm tập kết phía nam trước 18 giờ. ' +
      'Mỗi người chỉ mang một túi. Vật nuôi không được lên xe.',
    where: ['city', 'district', 'town'],
    order: 7,
  },
  police_report: {
    title: 'Biên bản trực ban đồn cảnh sát',
    text:
      'Mất liên lạc với ba tổ tuần tra trong khu chợ. Người dân tấn công lẫn nhau, cắn xé, không phản ứng với súng hơi cay. ' +
      'Đồn đã rút hết súng đạn ra xe. Chúng tôi sẽ chặn ở cầu.',
    where: ['district', 'town'],
    order: 8,
  },
  bridge_note: {
    title: 'Mảnh giấy công binh',
    text:
      'Lệnh phá các cây cầu qua sông để chặn đàn bị nhiễm. Thuốc nổ chỉ đủ cho một nửa nhịp cầu. ' +
      'Ai sửa lại được thì cần gỗ, đá và vài thanh sắt cho khung chịu lực.',
    where: ['bridge', 'camp', 'village'],
    order: 9,
  },
  radio_log: {
    title: 'Sổ trực đài',
    text:
      'Ngày 12: vẫn phát tín hiệu mỗi giờ, chưa ai trả lời. Ngày 15: bắt được một tín hiệu lặp lại từ hướng bệnh viện, mã của phòng thí nghiệm. ' +
      'Có người còn sống dưới đó, hoặc một cái máy vẫn còn chạy. Tôi phải biết đó là gì.',
    where: ['radio_tower'],
    order: 10,
  },
  radio_last: {
    title: 'Bản ghi cuối của người trực đài',
    text:
      'Nếu tôi không về, hãy giữ máy phát chạy. Tín hiệu này là cách duy nhất để những người còn sót lại tìm thấy nhau. ' +
      'Đừng đi một mình vào khu bệnh viện.',
    where: ['camp', 'radio_tower', 'town'],
    order: 11,
  },
  hunter_lairs: {
    title: 'Sổ tay thợ săn: ổ quái',
    text:
      'Quái không đi lang thang vô cớ. Chúng tụ về ổ: trong hang, nhà máy, cống ngầm. Phá được thứ nằm giữa ổ thì cả ổ tan. ' +
      'Đi đông người. Ai góp sức thì chia phần.',
    where: ['camp', 'cabin'],
    order: 12,
  },
  hunter_totems: {
    title: 'Sổ tay thợ săn: trứng, lõi và cột vật tổ',
    text:
      'Có ổ giữ trứng, có ổ giữ một cái lõi đập như tim, có ổ dựng cột vật tổ che chắn cho cả bầy. ' +
      'Cột vật tổ còn đứng thì đánh gì cũng khó, phải hạ cột trước. Ổ càng sâu trong núi, trong thành phố thì càng dữ.',
    where: ['cave', 'mine', 'camp'],
    order: 13,
  },
  miner_note: {
    title: 'Lời nhắn của thợ mỏ',
    text:
      'Mạch quặng sắt chạy dọc sườn núi phía tây. Chúng tôi bỏ mỏ khi tiếng gõ dưới tầng sâu không dừng lại vào ban đêm. ' +
      'Cuốc sắt mới đập nổi quặng tốt, đừng phí cuốc đá.',
    where: ['mine', 'cave', 'pass'],
    order: 14,
  },
  farmer_note: {
    title: 'Thư người nông dân',
    text:
      'Ruộng vẫn xanh, cây không bị gì cả. Chỉ có người và thú là phát bệnh. Tôi chôn hạt giống dưới gốc cây đa cạnh nhà kho, ' +
      'ai cần thì cứ lấy mà trồng lại.',
    where: ['farm', 'village'],
    order: 15,
  },
  child_drawing: {
    title: 'Bức vẽ của trẻ con',
    text: 'Một ngôi nhà, một mặt trời, bốn người nắm tay nhau. Mặt sau viết nguệch ngoạc: "Bố ơi, con đợi bố ở trại phía nam."',
    where: ['town', 'village', 'camp'],
    order: 16,
  },
  survivor_camp: {
    title: 'Nội quy trại',
    text:
      'Một: không ai ra ngoài một mình sau khi trời tối. Hai: ai bị cắn phải nói ngay. Ba: nước phải lọc, đồ ăn phải nấu chín. ' +
      'Bốn: chia đều, kể cả với người lạ.',
    where: ['camp'],
    order: 17,
  },
  island_rumor: {
    title: 'Lời đồn về hòn đảo',
    text:
      'Người ta nói hòn đảo giữa hồ chưa bị nhiễm vì nước sâu ngăn quái lại. Không cầu nào ra được đó, chỉ có thuyền. ' +
      'Ông lái đò cũ giữ bản vẽ đóng thuyền, nhưng ông đã đi về phía sông.',
    where: ['village', 'camp', 'town'],
    order: 18,
  },
  island_letter: {
    title: 'Lá thư trên đảo',
    text:
      'Chúng tôi đến được đây sau ba ngày chèo thuyền. Đảo yên tĩnh, nhưng đêm qua có tiếng động dưới lòng đất. ' +
      'Có lẽ không nơi nào thật sự an toàn nữa.',
    where: ['island'],
    order: 19,
  },
  lab_final: {
    title: 'Báo cáo cuối cùng của Dự án Bình Minh',
    text:
      'BM-7 không chữa lành: nó giữ cho cơ thể chuyển động sau khi chết. Rò rỉ ở nhà máy nước đã đưa nó vào sông và vào mọi vòi nước của thành phố. ' +
      'Tôi để lại công thức và mẫu kháng thể trong két này. Ai đọc được: tín hiệu radio sẽ dẫn người còn sống tới đây. Hãy làm điều chúng tôi đã không làm được.',
    where: ['lab'],
    order: 20,
  },
  // Notes of the layers (2026-12-23), two per region. The voice behind the fungus of "Dự án Bình Minh" was a fallen god's.
  canopy_1: {
    title: 'Biên bản họp hội đồng',
    text: 'Trưởng lão thứ ba đề nghị cắt mọi thang cây xuống mặt đất cho tới khi người dưới kia hết bệnh. Biểu quyết: bảy thuận, bảy chống. Lá phiếu cuối cùng còn để trống.',
    zone: 'canopy',
    order: 30,
  },
  canopy_2: {
    title: 'Thư cài trong tổ chim',
    text: 'Con chim lớn bay về phía cột khói rồi không trở lại. Tôi giữ tổ cho nó. Nếu bạn đọc thư này thì đừng lấy chiếc lông xanh, nó nhận ra tổ nhờ chiếc lông đó.',
    zone: 'canopy',
    order: 31,
  },
  ironroot_1: {
    title: 'Sổ nợ của người lái goòng',
    text: 'Nợ Zikka: hai thùng nấm. Zikka nợ: một lời xin lỗi. Tuyến số bảy đã sập, goòng cuối vẫn còn hàng. Ai lấy thì ghi tên vào đây, tôi tính lãi sau.',
    zone: 'ironroot',
    order: 32,
  },
  ironroot_2: {
    title: 'Lời dặn bên rừng nấm',
    text: 'Đừng hắt hơi. Đừng cười to. Bào tử giống hệt loại nấm mà mấy người áo trắng trên kia từng xuống xin. Họ xin đúng một giỏ, rồi quay lại với cả xe.',
    zone: 'ironroot',
    order: 33,
  },
  stonehalls_1: {
    title: 'Bệ tượng trống',
    text: 'Bệ này dành cho vị vua sẽ mở lại cửa bắc. Đã chín đời vua đi ngang qua nó và nhìn chỗ khác.',
    zone: 'stonehalls',
    order: 34,
  },
  stonehalls_2: {
    title: 'Nhật ký người đo nhịp núi',
    text: 'Suốt ba trăm năm nhịp núi là bốn mươi hai lần một khắc. Từ khi loài người khoan xuống ở phía đông, nó nhanh dần. Tôi không nghĩ đó là tiếng của chúng ta.',
    zone: 'stonehalls',
    order: 35,
  },
  grotto_1: {
    title: 'Khắc trên vách tím',
    text: 'Tôi vào đây tìm pha lê để bán. Một giọt nước hỏi tôi tên gì. Tôi ở lại ba tháng để dạy nó đếm. Bây giờ nó dạy lại tôi cách ngồi yên.',
    zone: 'grotto',
    order: 36,
  },
  grotto_2: {
    title: 'Lời giọt nước kể',
    text: 'Chúng tôi nhớ mọi thứ đã chảy qua mình. Năm ấy nước từ sông xuống có vị của kim loại và của sợ hãi. Chúng tôi giữ nó lại dưới đáy, không cho đi tiếp.',
    zone: 'grotto',
    order: 37,
  },
  serpent_1: {
    title: 'Tấm đất sét trong sân cột',
    text: 'Nữ hoàng nhìn thẳng vào kẻ phản bội và khóc suốt lúc hắn hóa đá. Người đời chỉ kể lại nửa đầu của câu chuyện.',
    zone: 'serpent',
    order: 38,
  },
  serpent_2: {
    title: 'Sổ tay vườn độc dược',
    text: 'Một giọt thì ngủ, hai giọt thì mơ, ba giọt thì thôi. Có người từ mặt đất xin phương thuốc làm người chết ngồi dậy. Tôi nói không có. Họ đã không tin.',
    zone: 'serpent',
    order: 39,
  },
  crypts_1: {
    title: 'Lá thư chưa giao',
    text: 'Gửi mẹ. Con vẫn làm việc, chỉ là xương hơi kêu khi trời lạnh. Ở đây ai cũng nhớ tên mình, đó là luật duy nhất. Mẹ đừng để ai quên tên con nhé.',
    zone: 'crypts',
    order: 40,
  },
  crypts_2: {
    title: 'Bia của người quét mộ',
    text: 'Kẻ sống dậy trên kia không phải người của chúng tôi. Họ không có tên, không biết đau, không ai gọi họ về. Mỗi đêm tôi đào thêm một ngôi mộ trống, để khi nhớ ra thì họ có chỗ mà nằm.',
    zone: 'crypts',
    order: 41,
  },
  abyss_1: {
    title: 'Khế ước bị trả lại',
    text: 'Bên A muốn chấm dứt mọi bệnh tật trên đời. Bên B từ chối ký: điều khoản không ghi ai được phép còn sống. Asmodai cũng có những thứ ông ta không mua.',
    zone: 'abyss',
    order: 42,
  },
  abyss_2: {
    title: 'Khắc trên lan can',
    text: 'Tôi đã nhìn xuống vực chín trăm ngày. Hôm qua có người dưới đó vẫy tay. Người đó mặc áo của tôi.',
    zone: 'abyss',
    order: 43,
  },
  reef_1: {
    title: 'Nhật ký hải trình tàu Hải Âu',
    text: 'Chở hai trăm người từ bến phía nam. Trong khoang có mấy người sốt đỏ, thuyền phó giấu tôi tới nửa đêm. Tôi đã tự tay mở van. Xin biển giữ họ hộ tôi.',
    zone: 'reef',
    order: 44,
  },
  reef_2: {
    title: 'Vỏ ốc có chữ',
    text: 'Con tàu không tên thả sáu thùng xuống rồi mới chìm. Chúng tôi trồng san hô lên năm thùng. Thùng thứ sáu trôi về phía rãnh sâu.',
    zone: 'reef',
    order: 45,
  },
  atlantis_1: {
    title: 'Bảng quan sát sao',
    text: 'Đêm cuối cùng còn thấy trời, sao thứ bảy tắt. Thần Thủy Triều tới từng nhà và bảo hít một hơi thật sâu. Ngài không nói dối, ngài chỉ không nói là bao lâu.',
    zone: 'atlantis',
    order: 46,
  },
  atlantis_2: {
    title: 'Vé nhà hát cá voi',
    text: 'Ghế hàng hai, cạnh lối đi. Năm nay chỉ có một con tới, và nó hát phần của cả đàn. Không ai trong chúng tôi dám đứng dậy trước.',
    zone: 'atlantis',
    order: 47,
  },
  dragonsky_1: {
    title: 'Khắc bằng móng vuốt',
    text: 'Ta đếm bốn mươi lần đốt lửa sưởi quả trứng này. Con ta không nở. Bão Tố vẫn hỏi thăm nó mỗi mùa đông như thể nó chỉ đang ngủ.',
    zone: 'dragonsky',
    order: 48,
  },
  dragonsky_2: {
    title: 'Mảnh yên cũ',
    text: 'Đừng gọi là cưỡi. Nó cho tôi đi cùng. Lần cuối bay thấp, tôi thấy thành phố dưới kia tắt đèn theo từng dãy phố, và nó tự quay đầu trở lên mây.',
    zone: 'dragonsky',
    order: 49,
  },
  divine_1: {
    title: 'Tấm thẻ bên suối',
    text: 'Câu hỏi dành cho tôi là: nếu không ai biết, ngươi có làm không. Tôi trả lời rất nhanh. Tôi mất mười năm để hiểu vì sao suối bật cười.',
    zone: 'divine',
    order: 50,
  },
  divine_2: {
    title: 'Ghi chép của người quét thềm',
    text: 'Tám vị thần, hai tòa án, một chiếc ghế trống ở giữa. Không ai nói về ba cái tên đã bị cạo khỏi thềm. Nhưng khi quét ngang qua, chổi vẫn vướng vào nét khắc.',
    zone: 'divine',
    order: 51,
  },
  fallen_1: {
    title: 'Lời thề khắc ngược',
    text: 'Ta đã hứa sẽ không để ai phải chết. Ta giữ lời. Hãy nhìn xem họ vẫn đi lại kia, và đừng bảo rằng ta sai.',
    zone: 'fallen',
    order: 52,
  },
  fallen_2: {
    title: 'Tro viết thành chữ',
    text: 'Người áo trắng nghe thấy tiếng ta trong giấc mơ và gọi nó là phát minh. Họ đặt tên cho nó theo ánh sáng đầu ngày. Ta vẫn thấy cái tên ấy buồn cười.',
    zone: 'fallen',
    order: 53,
  },
};
