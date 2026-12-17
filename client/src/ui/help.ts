/** Controls help card (H). */
import { EARLY_DAYS } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

const CONTROLS: [string, string][] = [
  ['W A S D / Mũi tên', 'Di chuyển'],
  ['Chuột', 'Hướng nhìn'],
  ['Chuột trái', 'Đánh / thu thập (giữ để đánh liên tục)'],
  ['Space', 'Đánh mục tiêu gần nhất'],
  ['1 – 6', 'Chọn ô trên thanh công cụ'],
  ['F', 'Dùng vật phẩm đang cầm (ăn, băng bó)'],
  ['I / Tab', 'Túi đồ'],
  ['C', 'Chế tạo (trong hàng rào nhà có sẵn mọi trạm)'],
  ['E / Chuột phải', 'Nhà: nâng cấp, gia cố, sửa, kho đồ · mở rương báu, rương'],
  ['R', 'Sửa nhà nhanh bằng gỗ (đứng trong hàng rào)'],
  ['M', 'Bản đồ toàn thế giới'],
  ['T', 'Thiên phú (điểm kỹ năng)'],
  ['G', 'Thành (lập thành, mời bạn bè)'],
  ['K', 'Chợ (đổi đồ với người chơi khác)'],
  ['Enter', 'Trò chuyện (Tab: đổi kênh Tất cả / Chợ / Thành)'],
  ['/nick <biệt danh>', 'Gõ trong chat để đổi biệt danh (/nick để xóa)'],
  ['Con lăn chuột', 'Phóng to / thu nhỏ'],
  ['H', 'Ẩn / hiện bảng này'],
  ['Esc', 'Đóng bảng'],
];

export class HelpPanel extends Panel {
  constructor(onClose: () => void, logout: () => void) {
    super('❓ Hướng dẫn', 'panel-help', onClose);
    const table = el('div', { class: 'help-table' });
    for (const [key, desc] of CONTROLS) table.append(el('kbd', { text: key }), el('span', { text: desc }));
    this.body.append(
      table,
      el('div', { class: 'tips' }, [
        el('div', { text: '🏠 Mỗi người có sẵn một ngôi nhà có hàng rào. Nâng cấp nhà để rào rộng hơn, giáp dày hơn, kho to hơn; từ cấp 4 nhà có tháp tự bắn quái.' }),
        el('div', { text: '🛡 Giáp nhà là hàng rào: quái đánh vào rào làm mất giáp, đêm càng về sau mỗi đòn càng đau. Sửa bằng gỗ (R), gia cố bằng đá.' }),
        el('div', { text: '🚧 Không đánh xuyên hàng rào được: muốn chém quái thì ra ngoài rào. Cung 🏹 bắn được qua rào, mỗi phát tốn 1 mũi tên 🪶 (chế tạo ở C).' }),
        el('div', { text: `☠ Ngày 1–${EARLY_DAYS}: đừng đi quá vòng tròn đỏ quanh nhà, ra xa là vào vùng ổ quái. Ổ quái có quái canh cả ngày lẫn đêm.` }),
        el('div', { text: '🌙 Đêm ngắn: 1–2 con quái kéo đến đánh rào, khoảng 10 đòn rồi bỏ đi. Hạ chúng sớm để nhà đỡ mất giáp. Đồng hồ góc phải cho biết bao lâu nữa trời tối.' }),
        el('div', { text: '🧭 Mỗi vùng nhà có tài nguyên riêng (rừng, núi đá, đồng cỏ): thiếu gì thì đổi ở Chợ (K).' }),
        el('div', { text: '🧰 Rương báu giấu khắp bản đồ, chỉ hiện khi đến thật gần. Bấm E để mở.' }),
        el('div', { text: '🩸 Đêm trăng máu: quái kéo đến nhà 3 đợt, hãy cùng thành phòng thủ.' }),
        el('div', { text: '👹 Hộ vệ cổ đại canh giữ hang ổ trên bản đồ: tránh vùng tròn đỏ khi nó dậm đất.' }),
      ]),
      el('div', { class: 'help-footer' }, [el('button', { class: 'btn btn-small btn-ghost', text: 'Đăng xuất', onclick: logout })]),
    );
  }
}
