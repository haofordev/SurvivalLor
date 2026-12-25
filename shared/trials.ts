/*
 * Trials of the gods (gods.ts): what each one asks, and how a running trial is shown. Server: godTrials.ts.
 *
 * - C2S godTrial at the patron's shrine or temple starts trial rank + 1 in a private room of one player. Nobody dies in there: at 0 hp,
 *   out of time or on leaving, the trial is lost; hp, needs, statuses, gear and ammunition come back as they were at the start. Trying again
 *   waits TRIAL_RETRY_SEC.
 * - While it runs: S2C trial (about 5 times a second while something moves), null when it is over. Marks are drawn on the floor of the
 *   room; the nearest mark with `act` within TRIAL_ACT_RANGE shows its [E] prompt and sends C2S trialAct { id }.
 * - Bags, trade, crafting, market and travel are closed during a trial; fighting, skills, dashing and leaving (E at the exit) work.
 */
import type { GodId } from './gods';

export const TRIAL_ACT_RANGE = 1.8;
export const TRIAL_RETRY_SEC = 60;

export type MarkLook = 'idle' | 'good' | 'bad' | 'hot' | 'cold' | 'off';
export interface TrialMark {
  id: string;
  x: number;
  y: number;
  /** Circle on the floor of this radius. */
  r?: number;
  icon?: string;
  label?: string;
  /** Colour: idle = god colour, good green, bad red, hot orange, cold blue, off grey. Missing = idle. */
  look?: MarkLook;
  /** [E] prompt; missing = nothing to do here. */
  act?: string;
  /** Sight cone: direction (radians, tile axes), half angle, length. */
  cone?: { a: number; half: number; len: number };
  /** A line from the mark to this point (beam, chain, path). */
  to?: { x: number; y: number };
  /** Small bar 0..1 over the mark. */
  bar?: number;
}
export interface TrialView {
  god: GodId;
  n: 1 | 2 | 3;
  name: string;
  /** What to do right now. */
  text: string;
  /** Seconds left; missing = no clock. */
  left?: number;
  /** Main gauge 0..1 with the good band. */
  bar?: { v: number; label: string; band?: [number, number] };
  marks: TrialMark[];
}
/** Something a blessing shows for a while (ore veins, chests, a path to follow). A new one replaces the last. */
export interface SenseView {
  sec: number;
  marks: { x: number; y: number; icon: string; label?: string }[];
  /** Points of a way to follow, from the player on. */
  path?: { x: number; y: number }[];
}

export interface GodTrialDef { name: string; desc: string }
export const TRIALS: Record<GodId, [GodTrialDef, GodTrialDef, GodTrialDef]> = {
  solara: [
    { name: 'Giữ Lửa', desc: 'Đêm dài hai phút, một chậu lửa và những bóng đen muốn dập nó. Nhặt củi, tiếp lửa, đừng để lửa tắt trước bình minh.' },
    { name: 'Đoàn Hành Hương', desc: 'Dắt ba người hành hương qua hành lang tối. Họ chỉ đi trong quầng sáng của bạn, còn bóng tối thì bám theo.' },
    { name: 'Tia Sáng Đầu Tiên', desc: 'Xoay các tấm gương để đưa một tia nắng tới ba hoa đăng đã tắt.' },
  ],
  thalor: [
    { name: 'Cuộc Đua Dòng Chảy', desc: 'Bơi qua mười vòng nước theo thứ tự. Dòng chảy đẩy bạn đi, thuận dòng thì nhanh, ngược dòng thì lỡ.' },
    { name: 'Nhịp Triều', desc: 'Triều rút thì xuống bãi nhặt ngọc, triều lên thì phải đứng trên đá. Nhặt đủ tám viên.' },
    { name: 'Trái Tim Vực Thẳm', desc: 'Hạ kẻ canh giữ dưới đáy sâu khi hơi thở cạn dần. Bọt khí nổi lên không ở yên một chỗ.' },
  ],
  sylvara: [
    { name: 'Khu Vườn Khát', desc: 'Sáu luống cây khô dần, một con suối và hai bàn tay. Giữ cho cây sống tới khi chúng nở hoa.' },
    { name: 'Lùa Nai Về Rừng', desc: 'Năm chú nai sợ người. Đi vòng sau lưng để chúng tự chạy về vòng rừng, không được chạm vào chúng.' },
    { name: 'Cơn Điên Của Muông Thú', desc: 'Ba con thú hóa dại. Đừng giết: dụ chúng qua vòng hoa cho tới khi chúng nguôi.' },
  ],
  durgrim: [
    { name: 'Nhịp Búa', desc: 'Kéo bễ giữ lửa trong khoảng đúng rồi nện búa. Mười hai nhát chuẩn thì thành thép.' },
    { name: 'Tiếng Vọng Trong Đá', desc: 'Gõ vào vách và nghe tiếng vọng. Tìm ba mạch quặng giấu kín với mười hai nhát gõ.' },
    { name: 'Chống Trời', desc: 'Bốn cây cột đang nứt, người đá thì không ngừng nện. Giữ mái vòm đứng vững chín mươi giây.' },
  ],
  nyxara: [
    { name: 'Lối Đi Không Tiếng', desc: 'Lấy ngọn nến ở cuối sảnh rồi quay ra. Lính canh chỉ thấy cái gì ở trong tầm nhìn của chúng.' },
    { name: 'Ký Ức Của Nến', desc: 'Bảy ngọn nến sáng lên theo thứ tự. Nhớ và thắp lại, mỗi lượt dài hơn.' },
    { name: 'Ba Pho Tượng', desc: 'Mỗi pho tượng nói một câu, chỉ một câu là thật. Chọn đúng cánh cửa ba lần liền.' },
  ],
  vaelor: [
    { name: 'Đấu Trong Bão', desc: 'Đấu tay đôi với một chiến binh bão trong khi sét đánh xuống sàn.' },
    { name: 'Mắt Bão', desc: 'Chỉ trong mắt bão mới có gió lặng. Nó trôi và hẹp dần, còn quái thì không chờ.' },
    { name: 'Dẫn Sét', desc: 'Kẻ mang khiên không sợ vũ khí. Sét luôn tìm bạn: đứng sao cho nó đánh vào hắn.' },
  ],
  morrigan: [
    { name: 'Hồn Bước Theo Sau', desc: 'Một linh hồn bước đúng chỗ bạn đứng ba giây trước. Dắt nó qua cầu tro, mọi bẫy bạn né thì nó cũng phải né.' },
    { name: 'Ba Cánh Cổng', desc: 'Nghe lời kể của từng linh hồn rồi đưa họ tới đúng cổng. Sai hai lần là hết.' },
    { name: 'Ngọn Nến Đời Mình', desc: 'Máu của bạn là sáp nến, cháy dần. Gỡ xích cho bảy linh hồn trước khi nến tàn.' },
  ],
  ssethis: [
    { name: 'Đúng Liều', desc: 'Rót ba loại độc để có đúng liều. Thừa một giọt là chết, thiếu một giọt là vô ích.' },
    { name: 'Dưới Mắt Mẹ Rắn', desc: 'Khi mắt nhắm thì bước, khi mắt mở thì đứng im. Đi hết điện thờ.' },
    { name: 'Nọc Và Thuốc', desc: 'Mỗi vết cắn cần một thứ thuốc. Nhìn màu nọc, chạy tới đúng vạc, trụ qua chín vết.' },
  ],
};
