/** Small talk ("Hôm nay thế nào?") and how a rumor is told ("Có tin gì lạ không?"). */
import type { Line, LineCtx } from '../npcLines';
import { fearsNight, folkTalk, forFolk, oh, rulerTalk } from './race';
import { line, pick, type ByTrait } from './voice';

const DAY: ByTrait<string[]> = {
  cheerful: ['Tuyệt! Sáng nay {i} nhặt được một cái cúc áo màu xanh, coi như lộc.', 'Vui lắm. Bọn trẻ vừa dạy {i} một trò mới, {i} thua liền năm ván.', 'Ngày đẹp trời thì phải có chuyện đẹp chứ. {U} tới là có rồi đấy.'],
  gruff: ['Vẫn sống. Hỏi khó hơn đi.', 'Việc thì nhiều, người thì lười. Như mọi ngày.', 'Lưng đau. Nhưng than thì được gì.'],
  shy: ['{I} ổn... Hôm nay nói được với ba người rồi, tính cả {u}.', 'Cũng tốt. Có con chim cứ đậu ngoài cửa, {i} không dám cử động sợ nó bay.', 'Bình thường thôi ạ. À, mà... cảm ơn {u} đã hỏi.'],
  calm: ['Một ngày bình thường. Dạo này {i} thấy bình thường là quý nhất.', '{I} vừa pha trà. Hơi trà bay thẳng, tức là trời sẽ lặng gió.', 'Ổn cả. Việc nào tới thì làm việc đó, xong rồi nghỉ.'],
  playful: ['Hôm nay {i} đổi chỗ hai chiếc giày của ông gác cổng. Suỵt!', 'Chán chết! May mà có {u} tới để {i} trêu.', '{I} đang thi nhịn cười với cái cột kia. Nó thắng rồi.'],
  stern: ['Đúng kế hoạch. Còn hai việc nữa là xong phần hôm nay.', 'Ổn. {I} đã đi kiểm tra một vòng, chỗ nào cũng khóa kỹ.', 'Người ta lơ là lúc yên ổn. {I} thì không.'],
  dreamy: ['Nắng rơi trên mái nhà nghe như có tiếng. {U} thử im một chút xem.', '{I} ngồi nhìn mây cả buổi. Có đám giống con mèo đang đuổi con thuyền.', 'Hôm nay có mùi của một chuyện sắp xảy ra. Chuyện vui, {i} đoán thế.'],
  practical: ['Lãi được chút thời gian, tính ra là ngày tốt.', '{I} vừa kiểm kho. Thiếu hai cuộn dây, thừa một cái xẻng. Kỳ thật.', 'Cũng được. Ăn đủ, việc đủ, không ai ốm.'],
};
const NIGHT: ByTrait<string[]> = {
  cheerful: ['Đêm rồi mà {i} vẫn chưa buồn ngủ! Kể chuyện ma không? À thôi, ngoài kia thiếu gì.', 'Có đèn, có người, thì đêm cũng vui như ngày.'],
  gruff: ['Đêm hôm còn đi lung tung. Vào sát ánh đèn mà đứng.', 'Suỵt. Nghe tiếng chân ngoài kia kìa.'],
  shy: ['{I} không thích đêm lắm... Có {u} đứng đây thì đỡ hơn.', 'Đêm yên quá, {i} nghe được cả tim mình đập.'],
  calm: ['Đêm nào rồi cũng sáng. {I} thức được bao nhiêu đêm là biết bấy nhiêu lần.', 'Thắp ngọn đèn nhỏ thôi. Đủ thấy mặt nhau là được.'],
  playful: ['Bóng của {u} trên tường giống hệt con gấu. Đừng quay lại, nó đang vẫy tay đấy!', 'Đêm là lúc hợp nhất để hù nhau. {I} hứa hôm nay không hù. Có lẽ thế.'],
  stern: ['Ban đêm không phải lúc tán gẫu. Nhưng một phút thì được.', 'Đêm xuống là phải nhớ: cửa, đèn, vũ khí. Đúng thứ tự đó.'],
  dreamy: ['{U} nhìn kìa, có ngôi sao cứ nhấp nháy như đang gọi ai.', 'Ban đêm mọi thứ đều thì thầm. {I} thích nghe hơn là ngủ.'],
  practical: ['Dầu đèn đắt lắm, nói nhanh kẻo tốn.', 'Đêm thì ngắn, mà chuẩn bị cho nó thì mất cả ngày. Đời là thế.'],
};
const WEATHER: Record<string, string[]> = {
  rain: ['Mưa lất phất thế này, rau ngoài ruộng thích lắm.', 'Nghe mưa gõ mái mà nhớ nhà cũ.'],
  heavy_rain: ['Mưa thế này đứng ngoài một lúc là ướt sũng, vào sát mái đi {u}.', 'Mưa to quá, {i} phải nói to lên {u} mới nghe được nhỉ.'],
  fog: ['Sương dày quá, sáng nay {i} chào nhầm một cái cột.', 'Sương thế này quái tới sát mới thấy. Đừng đi xa nhé.'],
  storm: ['Bão đấy. Nghe gió kìa, đứng cho chắc vào.', 'Sấm to thế mà có người vẫn ngủ được, {i} phục thật.'],
  cold: ['Rét cắt da. {U} mặc thế kia có đủ ấm không?', 'Lạnh tới mức {i} nói ra khói. Lại gần bếp lửa mà đứng.'],
  heat: ['Nóng như trong lò. Uống nước đi, đừng đợi khát mới uống.', 'Nắng này phơi thịt nửa buổi là khô.'],
};
const RAID = [
  'Đêm qua chúng kéo tới đông lắm. Sáng nay ai cũng đi một vòng, gọi tên nhau cho đủ.',
  'Chỗ rào kia mới vá đấy. Đêm qua cả {loc} không ai ngủ.',
  'Tai {i} vẫn còn ù vì tiếng chuông báo động đêm qua.',
];
const RAID_TAIL: ByTrait<string> = {
  cheerful: 'Nhưng còn ngồi đây kể được là thắng rồi!', gruff: 'Đêm nay chúng tới nữa thì càng biết tay.', shy: '{I} vẫn còn run một chút...', calm: 'Qua rồi. Thở đều lại đã.',
  playful: '{I} đã ném trúng một con bằng cái nồi. Nồi móp, nhưng danh dự còn nguyên.', stern: 'Rút kinh nghiệm: vá rào trước khi trời tối.', dreamy: 'Vậy mà sáng ra vẫn có chim hót, lạ thật.', practical: 'Tính cả gỗ lẫn băng gạc, đêm đó tốn kém ra phết.',
};
const LOVE = ['Đang nghĩ tới {u} thì {u} tới. Hôm nay còn cần gì nữa đâu.', 'Ngày của {i} chia làm hai: trước khi {u} tới và sau khi {u} tới.', 'Hôm nay {i} làm hỏng việc hai lần vì mải nghĩ. Tại {u} cả đấy.'];

/** DAY lines about sun, cloud and birds. */
const SKY_DAY: Partial<Record<LineCtx['persona']['trait'], number[]>> = { dreamy: [0, 1], cheerful: [2], shy: [1] };

export function moodLine(c: LineCtx): Line {
  const t = c.persona.trait;
  const king = rulerTalk(c);
  if (king && (!c.raided || c.n % 2)) return line(c, [king.mood], king.face ?? 'neutral');
  if (c.raided && c.n % 2 === 0) return line(c, [pick(c, 'raid', RAID, c.n >> 1), RAID_TAIL[t]], t === 'cheerful' || t === 'playful' ? 'happy' : 'sad');
  if (c.romance && c.n % 3 === 0) return line(c, [pick(c, 'moodLove', LOVE)], 'blush');
  const f = folkTalk(c);
  if (f && !c.romance && c.n % 2 === 0) return line(c, [pick(c, 'folkMood', f.mood, c.n >> 1)]);
  const w = WEATHER[c.weather];
  return line(c, [oh(c), w && c.n % 2 === 1 ? pick(c, 'weather', w, c.n >> 1) : null, pick(c, 'talk', c.night && fearsNight(c) ? NIGHT[t] : forFolk(c, DAY[t], SKY_DAY[t]))]);
}

const RUMOR: ByTrait<string[]> = {
  cheerful: ['Có chứ! {I} nghe được chuyện này hay lắm:', 'Ghé tai lại, tin nóng đây:'],
  gruff: ['Nghe đây, đừng hỏi ai nói:', '{I} không thích buôn chuyện. Nhưng cái này có ích:'],
  shy: ['{I} vô tình nghe thấy thôi nhé...', 'Không biết có nên nói không, nhưng...'],
  calm: ['Có người đi đường kể lại rằng:', 'Tin này {i} đã nghe hai lần, nên chắc cũng có phần thật:'],
  playful: ['Bí mật quốc gia đấy, đổi một nụ cười mới nói! ... Được rồi:', 'Đố {u} biết {i} vừa nghe được gì? Thôi nói luôn, {i} nhịn không nổi:'],
  stern: ['Tin chưa kiểm chứng, nghe rồi tự xét:', 'Người gác báo lại thế này:'],
  dreamy: ['Gió kể cho {i} nghe một nơi...', 'Có một chỗ người ta chỉ dám nói khẽ:'],
  practical: ['Tin này đáng giá, {i} cho không {u}:', 'Ghi lại đi, dùng được đấy:'],
};
const MARKED = ['{I} đánh dấu lên bản đồ cho {u} rồi đấy.', 'Đưa bản đồ đây... rồi, chỗ {i} khoanh ấy.'];
const NO_RUMOR: ByTrait<string[]> = {
  cheerful: ['Hết tin mất rồi! {U} đi khắp nơi rồi còn gì, phải kể lại cho {i} nghe mới đúng.'],
  gruff: ['Không. {U} biết nhiều hơn {i} rồi.'],
  shy: ['Dạo này... {i} không nghe được gì mới cả. Xin lỗi {u}.'],
  calm: ['Dạo này yên ắng, không có tin gì. Mà không có tin cũng là tin tốt.'],
  playful: ['Tin mới nhất: có người tên {p} vừa hỏi {i} có tin gì không. Hết!'],
  stern: ['Không có gì mới. Có thì {i} đã báo.'],
  dreamy: ['Gió hôm nay im lặng. Chắc nó cũng kể hết chuyện rồi.'],
  practical: ['Hết hàng. Tin tức cũng như rau, phải chờ mẻ mới.'],
};

export function rumorLine(c: LineCtx, rumor?: { hint: string; marked: boolean } | null): Line {
  const t = c.persona.trait;
  if (!rumor) return line(c, [pick(c, 'norumor', NO_RUMOR[t])]);
  const f = folkTalk(c);
  const open = rulerTalk(c)?.rumor ?? (f && c.n % 2 === 0 ? pick(c, 'folkRumor', f.rumor, c.n >> 1) : pick(c, 'rumor', RUMOR[t]));
  return line(c, [open, '{hint}', rumor.marked && pick(c, 'marked', MARKED)], undefined, { hint: rumor.hint });
}
