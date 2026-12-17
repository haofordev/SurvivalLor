/** Controls help card (H). */
import {
  EARLY_DAYS,
  FOG_DAMAGE_MULT,
  FOG_DAMAGE_TAKEN_MULT,
  FOG_GATHER_MULT,
  HUNTERS_PER_TRIP_BASE,
  ITEMS,
  MONSTERS,
  NEST_LOOT_MIN_SHARE,
  NEST_REWARD,
  NEST_TIER_BONUS,
  STAMINA_FULL_REGEN_SEC,
  nestGarrison,
} from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

const CONTROLS: [string, string][] = [
  ['W A S D / Mũi tên', 'Di chuyển'],
  ['Chuột', 'Hướng nhìn'],
  ['Chuột trái', 'Đánh / thu thập (giữ để đánh liên tục)'],
  ['Space', 'Đánh mục tiêu gần nhất'],
  ['1 – 6', 'Chọn ô trên thanh công cụ'],
  ['F', 'Dùng vật phẩm đang cầm (ăn, uống Bình nước, băng bó) · đứng sát sông, hồ: uống nước'],
  ['I / Tab', 'Túi đồ'],
  ['C', 'Chế tạo, nâng cấp công cụ / vũ khí (trong hàng rào nhà có sẵn mọi trạm)'],
  ['E / Chuột phải', 'Nhà: nâng cấp, gia cố, sửa, kho đồ · mở rương báu, rương'],
  ['R', 'Sửa nhà nhanh bằng gỗ (đứng trong hàng rào)'],
  ['M', 'Bản đồ toàn thế giới'],
  ['T', 'Thiên phú (điểm kỹ năng)'],
  ['G', 'Thành (lập thành, mời bạn bè)'],
  ['P', 'Danh sách người chơi, mời giao dịch'],
  ['K', 'Chợ (đổi đồ với người chơi khác)'],
  ['B', 'Cửa hàng (mua tài nguyên bằng xu, bán lại nửa giá)'],
  ['Enter', 'Trò chuyện (Tab: đổi kênh Tất cả / Chợ / Thành)'],
  ['/nick <biệt danh>', 'Gõ trong chat để đổi biệt danh (/nick để xóa)'],
  ['H', 'Ẩn / hiện bảng này'],
  ['Esc', 'Đóng bảng'],
];

const pct = (x: number) => Math.round(x * 100);

export class HelpPanel extends Panel {
  /** Tips whose numbers depend on the day (hunters per trip, nest garrison). */
  private readonly earlyTip = el('div');
  private readonly nestTip = el('div');
  private day = -1;

  constructor(
    onClose: () => void,
    logout: () => void,
    private readonly getDay: () => number,
  ) {
    super('❓ Hướng dẫn', 'panel-help', onClose);
    const table = el('div', { class: 'help-table' });
    for (const [key, desc] of CONTROLS) table.append(el('kbd', { text: key }), el('span', { text: desc }));
    const bow = ITEMS.bow;
    this.body.append(
      table,
      el('div', { class: 'tips' }, [
        el('div', {
          text: `⚡ Thể lực hồi đầy sau khoảng ${Math.round(STAMINA_FULL_REGEN_SEC / 60)} phút; ăn hoặc uống nước để hồi nhanh: F khi cầm đồ ăn hoặc ${ITEMS.water.name} ${ITEMS.water.icon}, hoặc F khi đứng sát sông, hồ.`,
        }),
        el('div', { text: '🏠 Mỗi người có sẵn một ngôi nhà có hàng rào. Nâng cấp nhà để rào rộng hơn, giáp dày hơn, kho to hơn; từ cấp 4 nhà có tháp tự bắn quái.' }),
        el('div', { text: '🛡 Giáp nhà là hàng rào: quái đánh vào rào làm mất giáp, đêm càng về sau mỗi đòn càng đau. Sửa bằng gỗ (R), gia cố bằng đá.' }),
        el('div', {
          text: `🚧 Không đánh xuyên hàng rào được. Cung ${bow.icon} bắn qua rào: ${bow.damage ?? 0} sát thương mỗi phát, xa ${bow.ranged?.range ?? 0} ô, mỗi phát tốn 1 mũi tên ${ITEMS.arrow.icon} (chế tạo ở C).`,
        }),
        el('div', { text: '🌙 Đêm ngắn: 1–2 con quái kéo đến đánh rào, khoảng 10 đòn rồi bỏ đi. Bắn cung qua rào để hạ chúng sớm, nhà đỡ mất giáp. Mũi tên đỏ ⚔ ở mép màn hình chỉ hướng quái đang tới phá nhà. Đồng hồ góc phải cho biết bao lâu nữa trời tối.' }),
        el('div', {
          text:
            `🌫️ Màn sương: ban đêm, ra khỏi hàng rào là sát thương −${pct(1 - FOG_DAMAGE_MULT)}% (chặt cây, đập đá chỉ còn ${pct(FOG_GATHER_MULT)}%) ` +
            `và nhận ×${FOG_DAMAGE_TAKEN_MULT} sát thương. Đêm hãy thủ trong rào: bắn cung, sửa nhà (R).`,
        }),
        this.earlyTip,
        this.nestTip,
        el('div', { text: '🧭 Mỗi vùng nhà có tài nguyên riêng (rừng, núi đá, đồng cỏ): thiếu gì thì giao dịch với người khác (P), đổi ở Chợ (K), hoặc mua ở Cửa hàng (B).' }),
        el('div', {
          text: '🤝 Giao dịch (P): mời người đang online, ở đâu trên bản đồ cũng được. Mỗi bên chọn đồ đưa ra; giao dịch chỉ xong khi cả hai cùng bấm Sẵn sàng (đổi gì cũng phải bấm lại). Đồ đã nâng cấp giữ nguyên cấp.',
        }),
        el('div', { text: '⚒ Nâng cấp công cụ, vũ khí trong bảng Chế tạo (C) khi đứng trong rào nhà: tối đa +5, mỗi cấp mạnh thêm.' }),
        el('div', { text: '🛠️ Công cụ, vũ khí mỗi loại chỉ chế tạo một lần: đã có (trong túi hoặc kho nhà) thì chỉ nâng cấp được.' }),
        el('div', { text: '🧰 Rương báu giấu khắp bản đồ, chỉ hiện khi đến thật gần. Bấm E để mở.' }),
        el('div', { text: '🩸 Đêm trăng máu: quái kéo đến nhà 3 đợt, hãy cùng thành phòng thủ.' }),
        el('div', { text: '👹 Hộ vệ cổ đại canh giữ hang ổ trên bản đồ: tránh vùng tròn đỏ khi nó dậm đất.' }),
      ]),
      el('div', { class: 'help-footer' }, [el('button', { class: 'btn btn-small btn-ghost', text: 'Đăng xuất', onclick: logout })]),
    );
    this.refresh(true);
  }

  override refresh(force = false): void {
    const day = Math.max(1, Math.floor(this.getDay()));
    if (!force && day === this.day) return;
    this.day = day;
    const hunters = HUNTERS_PER_TRIP_BASE + Math.min(day, EARLY_DAYS);
    this.earlyTip.textContent =
      `☠ Ngày 1–${EARLY_DAYS}: ra khỏi vòng tròn đỏ quanh nhà thì có tối đa ${hunters} con quái săn kéo đến, và mọi con quái gần đó đuổi theo bạn. ` +
      'Chạy về trong vòng đỏ là chúng bỏ đi: trong vòng đỏ quái không đánh bạn (trừ quái đến phá nhà ban đêm).';
    const lord = MONSTERS.nest_lord;
    this.nestTip.textContent =
      `👑 Mỗi ổ quái có ${nestGarrison(day)} quái canh mỗi ngày: con nào chết thì sáng hôm sau mới có lại. Diệt hết thì ${lord.name} xuất hiện; hạ ${lord.name} là diệt ổ: ` +
      `ai góp từ ${pct(NEST_LOOT_MIN_SHARE)}% sát thương được ${NEST_REWARD.coinMin}–${NEST_REWARD.coinMax} xu ${ITEMS.coin.icon}, ` +
      `${NEST_REWARD.shards} ${ITEMS.ancient_shard.icon} ${ITEMS.ancient_shard.name.toLowerCase()} và ${lord.xp} XP. ` +
      `Sáng hôm sau ổ mọc lại, mạnh hơn ${pct(NEST_TIER_BONUS)}% mỗi lần bị diệt (thưởng cũng tăng theo).`;
  }
}
