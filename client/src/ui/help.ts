/** Controls help card (H). */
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
  ['C', 'Chế tạo'],
  ['B', 'Xây dựng (chuột trái đặt, giữ để kéo)'],
  ['X', 'Chế độ phá dỡ'],
  ['E / Chuột phải', 'Tương tác: mở rương, nhà chính'],
  ['T', 'Thiên phú (điểm kỹ năng)'],
  ['G', 'Thành (lập thành, mời bạn bè)'],
  ['M', 'Chợ (đổi đồ với người chơi khác)'],
  ['Chuột phải / Esc', 'Thoát chế độ xây / phá'],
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
        el('div', { text: '🌲 Chặt cây lấy gỗ, đập đá, hái bụi cây lấy quả mọng và sợi.' }),
        el('div', { text: '🌙 Ban đêm quái vật xuất hiện — hãy dựng lửa trại, tường và đuốc trước khi trời tối.' }),
        el('div', { text: '🏠 Xây Nhà chính để có lãnh địa riêng; nâng cấp để mở khóa rương, tường đá, tháp canh.' }),
        el('div', { text: '🛏️ Đặt giường để hồi sinh tại căn cứ của bạn.' }),
        el('div', { text: '🩸 Đêm trăng máu: quái vật đông và mạnh hơn — hãy cùng thành phòng thủ.' }),
        el('div', { text: '👹 Hộ vệ cổ đại canh giữ hang ổ trên bản đồ — tránh vùng tròn đỏ khi nó dậm đất.' }),
      ]),
      el('div', { class: 'help-footer' }, [el('button', { class: 'btn btn-small btn-ghost', text: 'Đăng xuất', onclick: logout })]),
    );
  }
}
