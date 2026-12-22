/**
 * Dates: per plan and step (1 arriving, 2 talking, 3 before leaving) a few scenes, each with one reply per tone. A date shows
 * three of them: the tone this personality likes, the one it dislikes and one more, shuffled by the seed. A couple says
 * mình / bạn. No scene may name the time of day (only `stars` is always at night) or say which gender anyone has.
 */
import { NPC_TRAITS, npcHash, type DatePlanId, type DateTone, type NpcMood } from '../../../shared/index';
import type { DateScript, Line, LineCtx } from '../npcLines';
import { fill, line, pick, type ByTrait } from './voice';

interface Scene { scene: string; say: string; mood?: NpcMood; joke: string; sweet: string; honest: string; quiet: string }

const DATES: Record<DatePlanId, [Scene[], Scene[], Scene[]]> = {
  walk: [
    [
      {
        scene: 'Hai người đi chậm qua {spot}. {npc} bước cố tình lệch nhịp, rồi lại vô thức bước đều theo bạn.', say: 'Đường này ngày nào {i} cũng đi. Vậy mà hôm nay thấy nó ngắn hẳn lại.',
        joke: 'Tại chân mình dài đấy. Hay mình đi lùi cho lâu hơn?', sweet: 'Đi với bạn thì đường nào mình cũng muốn nó dài thêm.', honest: 'Nói thật, mình hồi hộp từ lúc rủ bạn tới giờ.', quiet: '(Đi chậm lại một chút, ngang bước với {npc}.)',
      },
      {
        scene: '{npc} dừng lại ở {spot}, nhặt một viên sỏi tròn và đặt vào tay bạn.', say: 'Hồi nhỏ {i} hay sưu tầm sỏi. Viên này đẹp, cho {u} đấy.',
        joke: 'Mình sẽ nuôi nó thật tốt. Nó ăn gì thế?', sweet: 'Từ giờ đây là viên sỏi quý nhất mình có.', honest: 'Mình chưa từng được ai tặng sỏi. Mà mình thích.', quiet: '(Nắm viên sỏi trong tay, mỉm cười.)',
      },
      {
        scene: 'Từ {spot} nhìn ra là {view}. {npc} đứng né sang bên để bạn thấy rõ hơn.', say: 'Chỗ này {i} ít khi dẫn ai tới. Người ta hay đi vội quá, chẳng ai chịu đứng lại.',
        joke: 'Vé vào cửa bao nhiêu? Mình chỉ mang theo mỗi cái duyên thôi.', sweet: 'Cảnh đẹp thật. Nhưng mình đang nhìn người đứng cạnh cơ.', honest: 'Mình cũng thuộc loại hay đi vội. Cảm ơn bạn đã giữ mình lại.', quiet: '(Đứng yên cạnh {npc}, cùng nhìn thật lâu.)',
      },
    ],
    [
      {
        scene: 'Có chú chó hoang gầy đi theo hai người một đoạn. {npc} ngồi xuống, bẻ cho nó nửa miếng bánh.', say: 'Nó nhìn ai cũng dè chừng. Chắc từng tin nhầm người. {U} đã bao giờ như thế chưa?',
        joke: 'Rồi, có lần mình tin một cái cầu gỗ. Ướt hết cả người.', sweet: 'Có, nhưng rồi mình gặp bạn, và thấy tin người vẫn đáng.', honest: 'Rồi. Mất một thời gian dài mình mới dám thân với ai nữa.', quiet: '(Ngồi xuống cạnh, chìa tay cho chú chó ngửi.)',
      },
      {
        scene: 'Một cơn gió thổi qua, {npc} khẽ rùng mình rồi làm như không có gì.', say: 'Nếu ngày mai mọi thứ bình yên trở lại, {u} sẽ làm gì đầu tiên?',
        joke: 'Ngủ. Ba ngày. Ai gọi dậy mình cắn.', sweet: 'Mình sẽ tới đón bạn, rồi mình đi đâu cũng được.', honest: 'Mình không biết. Mình quen lo lắng quá rồi, chắc phải học lại cách sống yên.', quiet: '(Khoác áo của mình lên vai {npc}, rồi nghĩ một lúc.)',
      },
      {
        scene: 'Trên bức tường cũ có hai dòng tên khắc cạnh nhau đã mờ. {npc} đưa ngón tay lần theo nét chữ.', say: 'Không biết hai người này giờ ở đâu. {I} cứ mong là họ vẫn đi cùng nhau.',
        joke: 'Hoặc họ đang cãi nhau xem ai khắc chữ xấu hơn.', sweet: 'Hôm nào mình khắc tên hai đứa mình bên cạnh nhé.', honest: 'Có thể họ lạc nhau rồi. Nhưng lúc khắc chữ này, họ đã hạnh phúc thật.', quiet: '(Đặt tay lên bức tường, cạnh tay {npc}.)',
      },
    ],
    [
      {
        scene: 'Vòng đi dạo đã gần hết. {npc} đi chậm hẳn lại, ngón tay khẽ chạm vào tay bạn.', say: 'Tới chỗ rẽ kia là hết đường rồi. {I} chẳng thích chỗ rẽ đó chút nào.', mood: 'blush',
        joke: 'Hay là mình giả vờ lạc? Mình diễn giỏi lắm.', sweet: 'Đưa tay đây. Có rẽ thì mình cũng rẽ cùng nhau.', honest: 'Mình cũng không muốn về. Đi với bạn, lần đầu mình quên nhìn sau lưng.', quiet: '(Nắm lấy tay {npc}, không nói gì.)',
      },
      {
        scene: 'Về lại chỗ cũ, {npc} vuốt phẳng nếp áo dù nó chẳng nhăn.', say: 'Hôm nay... {u} có thấy chán không? {I} toàn dẫn đi mấy chỗ bình thường.',
        joke: 'Chán chứ, chán tới mức mai mình muốn chán thêm lần nữa.', sweet: 'Chỗ bình thường nào có bạn cũng thành chỗ đáng nhớ.', honest: 'Không hề. Mình thích những thứ bình thường, dạo này chúng hiếm quá.', quiet: '(Lắc đầu, rồi nhìn {npc} thật lâu.)',
      },
      {
        scene: '{npc} hái một bông cỏ ven đường, loay hoay mãi rồi cài lên túi áo bạn.', say: 'Đấy. Để ai nhìn vào cũng biết hôm nay {u} có hẹn.',
        joke: 'Quái mà thấy cái này chắc nó nhường đường cho mình.', sweet: 'Mình sẽ ép nó vào sổ, giữ mãi cái ngày hôm nay.', honest: 'Mình hơi ngại, nhưng cũng hơi tự hào.', quiet: '(Khẽ chạm vào bông cỏ, đỏ mặt cười.)',
      },
    ],
  ],
  dinner: [
    [
      {
        scene: 'Chiếc bàn nhỏ, hai cái ghế lệch nhau. {npc} giành chiếc ghế khập khiễng, nhường bạn chiếc còn chắc.', say: '{U} ngồi đi. {I} gọi món rồi, mà chẳng biết có hợp ý {u} không.',
        joke: 'Miễn món đó không cắn lại mình là được.', sweet: 'Bạn chọn thì món gì cũng thành món ngon.', honest: 'Mình dễ ăn lắm. Có người ngồi cùng đã là hơn mọi ngày rồi.', quiet: '(Kê một miếng gỗ dưới chân ghế của {npc} cho khỏi lệch.)',
      },
      {
        scene: 'Hơi nóng từ nồi hầm bay lên giữa hai người. {npc} múc cho bạn trước, phần nhiều thịt hơn.', say: 'Ăn lúc còn nóng. Chuyện gì cũng để sau bữa ăn hãy tính.',
        joke: 'Khoan, sao bát mình nhiều thịt thế? Bạn định vỗ béo mình à?', sweet: 'Lâu lắm rồi mới có người múc cho mình bát đầu tiên.', honest: 'Mình thấy bạn nhường thịt cho mình rồi. Chia đôi nhé, mình không thích ăn phần hơn.', quiet: '(Lặng lẽ gắp một miếng thịt trả lại bát {npc}.)',
      },
      {
        scene: '{npc} thắp một ngọn nến cụt, che tay cho nó khỏi tắt.', say: 'Cây nến này {i} để dành lâu lắm rồi, chờ một dịp đáng để thắp.',
        joke: 'Thế thì ăn nhanh kẻo nến hết, mình lại gắp nhầm vào mũi bạn.', sweet: 'Ánh nến làm mắt bạn đẹp lạ. Mình nói thế có sến không?', honest: 'Mình vui vì được là cái dịp đó, thật lòng đấy.', quiet: '(Đưa tay che gió cùng {npc}, để ngọn nến đứng yên.)',
      },
    ],
    [
      {
        scene: 'Bàn bên có người cười to, {npc} cũng bật cười theo rồi quay sang bạn.', say: 'Bữa ăn nào {u} nhớ nhất trong đời?',
        joke: 'Lần mình ăn nhầm nấm lạ. Nhớ cả đêm luôn.', sweet: 'Bữa này. Mình đang ngồi trong nó đây.', honest: 'Bữa cuối cả nhà còn đủ người. Mình không biết đó là bữa cuối.', quiet: '(Nhìn vào bát canh một lúc rồi mỉm cười, chưa trả lời ngay.)',
      },
      {
        scene: '{npc} xoay chiếc thìa trong tay, chọn từng chữ một.', say: 'Có người bảo {i} đừng nên gắn bó với ai hay phải đi xa. {U} nghĩ sao?',
        joke: 'Người đó chắc chưa nếm món hầm ở đây. Ai nếm rồi cũng quay lại.', sweet: 'Đi xa tới đâu, mình cũng có lý do để quay về rồi.', honest: 'Họ không sai. Có hôm mình suýt không về được. Nhưng mình vẫn muốn gắn bó với bạn.', quiet: '(Đặt tay mình lên tay {npc}, giữ thật chặt.)',
      },
      {
        scene: 'Món tráng miệng chỉ có một đĩa quả mọng. {npc} đẩy nó ra đúng giữa bàn.', say: 'Quả cuối cùng bao giờ cũng khó xử nhỉ. {U} ăn đi.',
        joke: 'Oẳn tù tì đi! Ai thua phải ăn, à không, ai thắng.', sweet: 'Quả ngọt nhất phải để cho người mình thương chứ.', honest: 'Mình muốn ăn lắm. Nhưng mình muốn thấy bạn ăn hơn.', quiet: '(Cắt đôi quả mọng, đẩy một nửa sang phía {npc}.)',
      },
    ],
    [
      {
        scene: 'Bát đã cạn mà không ai đứng dậy. {npc} chống cằm nhìn bạn.', say: 'Quán sắp dọn rồi đấy. Mà {i} thì chưa muốn cho {u} về.', mood: 'blush',
        joke: 'Hay mình trốn dưới gầm bàn? Chủ quán không để ý đâu.', sweet: 'Vậy thì đừng cho mình về. Mình cũng đang mong thế.', honest: 'Mình cũng tiếc. Những buổi như thế này là thứ giúp mình đi tiếp.', quiet: '(Rót thêm chén trà cho {npc}, ngồi lại.)',
      },
      {
        scene: '{npc} gói phần bánh còn lại vào khăn, buộc thật cẩn thận rồi đưa bạn.', say: 'Mang theo ăn đường. Đừng có đợi đói lả mới nhớ ra.',
        joke: 'Có kèm bản đồ chỉ đường tới cái miệng không?', sweet: 'Lúc nào mở ra mình cũng sẽ nghĩ tới bạn.', honest: 'Mình hay quên ăn thật. Có người nhắc, mình thấy ấm lòng.', quiet: '(Nhận gói bánh bằng cả hai tay.)',
      },
      {
        scene: 'Hai người đứng ở cửa quán. {npc} chỉnh lại cổ áo cho bạn, lâu hơn mức cần thiết.', say: 'Lần sau tới lượt {u} chọn món. {I} ăn được tất, chỉ sợ ăn một mình.',
        joke: 'Vậy lần sau là món nướng do mình nướng. Chuẩn bị nước chữa cháy nhé.', sweet: 'Vậy từ nay mình sẽ không để bạn phải ăn một mình.', honest: 'Mình cũng sợ ăn một mình. Trước giờ chưa dám nói với ai.', quiet: '(Đứng yên cho {npc} chỉnh áo, khẽ gật đầu.)',
      },
    ],
  ],
  stars: [
    [
      {
        scene: 'Hai người trải tấm chăn cũ ở chỗ khuất ánh đèn. {npc} rót trà, hơi ấm lan vào tay.', say: 'Nằm xuống đi, cổ đỡ mỏi. Trời đêm nay có khi còn đông hơn cả {loc}.',
        joke: 'Mình đếm được một, hai... thôi, coi như có nhiều.', sweet: 'Trời đông sao thế mà mình chỉ muốn ngồi gần một người.', honest: 'Lâu rồi mình không nhìn lên. Ban đêm mình toàn lo nhìn quanh.', quiet: '(Nằm xuống cạnh {npc}, nghe tiếng trà rót.)',
      },
      {
        scene: '{npc} chỉ lên một vệt sáng mờ vắt ngang trời, vai khẽ chạm vai bạn.', say: 'Người ta bảo đó là một dòng sông. {U} nghĩ ai chèo thuyền ở trên ấy?',
        joke: 'Một ông lái đò lười, vì mình chưa thấy ông ấy nhúc nhích bao giờ.', sweet: 'Hai người nào đó, cũng đang nhìn xuống và chỉ vào tụi mình.', honest: 'Mình không biết. Nhưng mình thích nghe bạn hỏi những câu như thế.', quiet: '(Nhìn theo tay {npc}, tựa vai lại gần hơn.)',
      },
      {
        scene: 'Gió đêm lạnh, {npc} kéo tấm chăn phủ lên vai cả hai người.', say: 'Chăn này nhỏ quá. Hồi đan nó, {i} không nghĩ sẽ có người thứ hai.',
        joke: 'Vậy chân ai người nấy lo nhé, chăn mình giành trước!', sweet: 'Nhỏ thế này lại hay, mình có cớ ngồi sát bạn.', honest: 'Mình cũng từng nghĩ sẽ không có ai cạnh mình lúc này.', quiet: '(Khẽ kéo phần chăn rộng hơn về phía {npc}.)',
      },
    ],
    [
      {
        scene: 'Một vệt sao băng xẹt qua. {npc} nhắm mắt lại, môi mấp máy.', say: '{I} ước xong rồi. {U} ước gì, kể được không?',
        joke: 'Mình ước có thêm một ấm trà. Hơi phí, nhưng khát quá.', sweet: 'Mình không ước nữa. Điều mình muốn đang ngồi ngay đây.', honest: 'Mình ước còn nhiều đêm yên thế này. Mình sợ ngày nào đó hết.', quiet: '(Đặt một ngón tay lên môi, rồi mỉm cười.)',
      },
      {
        scene: 'Xa xa có tiếng tru dài rồi tắt hẳn. {npc} xích lại gần hơn một chút.', say: 'Hồi nhỏ sợ bóng tối, {i} hay tưởng tượng mỗi ngôi sao là một cửa sổ có người thức. {U} có từng sợ bóng tối không?', mood: 'neutral',
        joke: 'Không, bóng tối sợ mình. Tại mình ngáy to.', sweet: 'Từ khi có bạn thì không. Bạn là cái cửa sổ sáng của mình.', honest: 'Có chứ, tới giờ vẫn sợ. Mình chỉ giỏi giấu thôi.', quiet: '(Nắm tay {npc}, để hai bàn tay ấm lên.)',
      },
      {
        scene: '{npc} dùng ngón tay nối mấy ngôi sao lại, vẽ một hình chẳng giống cái gì.', say: 'Đấy, chòm sao này {i} mới đặt. Tên của nó là {p}.',
        joke: 'Mình trông méo thế kia cơ à? Mũi mình đâu?', sweet: 'Vậy ngôi sao cạnh nó mang tên bạn nhé, để hai đứa ở gần nhau.', honest: 'Chưa ai làm điều gì như vậy cho mình. Mình không biết nói gì luôn.', quiet: '(Vẽ lại chòm sao ấy lên lòng bàn tay {npc}.)',
      },
    ],
    [
      {
        scene: 'Trà đã nguội. {npc} vẫn chưa thu chăn lại, mắt nhìn lên trời.', say: 'Nếu một ngày {i} không còn ở đây, {u} cứ nhìn lên chỗ kia. Chỗ ấy {i} giữ trước rồi.', mood: 'sad',
        joke: 'Không được, chỗ ấy phải trả tiền thuê đấy. Ở lại đây với mình rẻ hơn.', sweet: 'Mình không cần chỗ trên ấy. Mình chỉ cần bạn ở đây, cạnh mình.', honest: 'Đừng nói thế. Mình sợ mất bạn thật, không đùa đâu.', quiet: '(Siết nhẹ tay {npc}, không để bạn ấy nói tiếp.)',
      },
      {
        scene: '{npc} tựa đầu lên vai bạn, nói rất khẽ.', say: 'Im lặng với người khác thì {i} thấy ngượng. Với {u} thì lại như đang trò chuyện.', mood: 'blush',
        joke: 'Tại mình nói thầm trong bụng đấy, bạn nghe được à?', sweet: 'Vai này từ nay để dành cho bạn, lúc nào mỏi thì tựa.', honest: 'Mình cũng thấy vậy. Ở cạnh bạn, mình không phải cố gắng gì cả.', quiet: '(Khẽ nghiêng đầu, tựa vào tóc {npc}.)',
      },
      {
        scene: 'Sương xuống làm chăn hơi ẩm. {npc} gấp chăn mà cứ gấp rồi lại mở ra.', say: 'Hay mình ngồi thêm tới khi ngôi sao kia lặn nhé? Chỉ ngôi đó thôi.',
        joke: 'Ngôi đó á? Nó mà lặn thì tóc mình bạc hết rồi. Đồng ý!', sweet: 'Ngôi nào cũng được, miễn là ngồi với bạn.', honest: 'Mai mình phải đi sớm. Nhưng mình muốn ở lại, thật đấy.', quiet: '(Trải lại tấm chăn, vỗ vỗ chỗ bên cạnh.)',
      },
    ],
  ],
  fishing: [
    [
      {
        scene: 'Hai chiếc cần câu gác cạnh nhau bên mép nước. {npc} loay hoay gỡ sợi dây rối.', say: '{I} câu dở lắm, nói trước cho {u} khỏi thất vọng.',
        joke: 'Yên tâm, có mình ở đây thì bạn chỉ dở thứ nhì thôi.', sweet: 'Mình tới vì bạn chứ có tới vì cá đâu.', honest: 'Mình cũng chẳng giỏi. Có hôm ngồi cả buổi, mang về đúng một cái bình rỗng.', quiet: '(Cầm lấy sợi dây rối, cùng gỡ từng nút.)',
      },
      {
        scene: '{npc} chia nước quả ra hai cốc, đặt cốc đầy hơn về phía bạn.', say: 'Câu cá có cái hay: chẳng làm gì cả mà vẫn được tính là bận.',
        joke: 'Suỵt, mình đang bận kinh khủng đây.', sweet: 'Mình muốn được bận kiểu này với bạn cả đời.', honest: 'Mình cần những lúc thế này. Lúc nào cũng căng ra thì mệt lắm.', quiet: '(Chạm cốc khẽ một cái, rồi nhìn mặt nước.)',
      },
      {
        scene: 'Mặt nước phẳng lặng, in bóng hai người ngồi cạnh nhau. {npc} ném một mẩu vụn xuống, bóng rung lên.', say: 'Nhìn kìa, dưới nước cũng có hai người đang nhìn mình. Trông họ hợp nhau đấy chứ?', mood: 'blush',
        joke: 'Người bên trái đẹp, còn người bên phải thì giống mình.', sweet: 'Hợp chứ. Mình thấy họ sẽ ở bên nhau lâu lắm.', honest: 'Hợp. Có lúc mình vẫn tự hỏi sao bạn lại chọn mình.', quiet: '(Ngồi sát lại, để hai cái bóng chạm vào nhau.)',
      },
    ],
    [
      {
        scene: 'Phao khẽ động rồi lại thôi. {npc} nín thở, nắm chặt tay áo bạn.', say: 'Nó đi rồi... {U} có hay tiếc những thứ suýt có được không?',
        joke: 'Có, mình vẫn tiếc con cá to bằng này hôm nọ. À không, to bằng này cơ.', sweet: 'Không, vì nhờ lỡ mấy thứ đó mà mình đi tới chỗ bạn.', honest: 'Có. Có người mình đã không kịp giữ lại. Mình nghĩ về chuyện đó hoài.', quiet: '(Khẽ lắc đầu, đặt tay lên tay {npc}.)',
      },
      {
        scene: '{npc} giật cần, kéo lên một chiếc ủng cũ đầy bùn. Cả hai nhìn nó một lúc.', say: 'Chiến lợi phẩm đầu tiên của tụi mình đấy. Giữ hay thả?',
        joke: 'Giữ! Câu thêm chiếc nữa là đủ đôi, đi dự tiệc được rồi.', sweet: 'Giữ lại đi. Sau này nhìn nó là nhớ ngay hôm nay.', honest: 'Thả đi, mùi kinh lắm. Nhưng mặt bạn lúc nãy thì mình sẽ nhớ mãi.', quiet: '(Úp chiếc ủng lên cọc, cắm vào đó một bông hoa dại.)',
      },
      {
        scene: 'Đàn cá nhỏ lượn sát bờ. {npc} đặt cần xuống, nhìn chúng bơi thành vòng.', say: 'Đi cả đàn mà không con nào lạc. {I} thấy ghen tị. {U} có hay thấy một mình không?', mood: 'neutral',
        joke: 'Có mấy con xác sống bám theo suốt, muốn một mình cũng khó.', sweet: 'Trước thì có. Giờ mỗi lần thấy một mình, mình nghĩ tới bạn.', honest: 'Có, nhiều đêm lắm. Mình ít khi thừa nhận chuyện đó.', quiet: '(Ngả đầu vào vai {npc}, nhìn đàn cá.)',
      },
    ],
    [
      {
        scene: 'Cuối cùng cũng có một con cá nhỏ xíu mắc câu. {npc} nâng nó trong tay rồi nhìn bạn.', say: 'Bé thế này nướng chẳng bõ. Thả nó về với nhà nó nhé?',
        joke: 'Thả đi, dặn nó về gọi họ hàng to béo tới đây.', sweet: 'Mình thương bạn cũng vì những lúc như thế này đấy.', honest: 'Ừ, thả đi. Tụi mình lấy của nơi này nhiều quá rồi.', quiet: '(Khum tay dưới tay {npc}, cùng thả con cá xuống nước.)',
      },
      {
        scene: 'Giỏ cá vẫn trống trơn. {npc} cuộn dây câu lại, cười nhìn bạn.', say: 'Về mà người ta hỏi được mấy con thì {i} biết nói sao đây?',
        joke: 'Cứ nói tụi mình nhường. Lòng tốt mà, ai nỡ cười.', sweet: 'Nói là câu được một buổi thật đẹp, thế là lãi rồi.', honest: 'Cứ nói thật thôi: không con nào, mà vui.', quiet: '(Xách chiếc giỏ trống, chìa tay còn lại cho {npc}.)',
      },
      {
        scene: '{npc} cởi giày, thả chân xuống nước, vỗ vỗ chỗ trống bên cạnh.', say: 'Nước mát lắm. Ngồi với {i} thêm một lát thôi, rồi ai về việc nấy.', mood: 'blush',
        joke: 'Cá mà ngất vì chân mình thì đừng trách nhé.', sweet: 'Một lát của bạn, mình đổi cả ngày cũng được.', honest: 'Một lát thôi thì mình không đủ. Mình muốn gặp bạn nhiều hơn.', quiet: '(Tháo giày, ngồi xuống, để hai bàn chân chạm nhau dưới nước.)',
      },
    ],
  ],
};

/** The first words of a date, by personality. */
const START: ByTrait<string[]> = {
  cheerful: ['{I} chọn áo mãi mới xong đấy!', 'Đi thôi, đi thôi!'], gruff: ['Tới rồi à. Đi thôi.', 'Đừng có nhìn {i} như thế.'], shy: ['{I}... sẵn sàng rồi.', '{U} tới thật rồi...'], calm: ['Cứ từ từ thôi nhé.', 'Hôm nay {i} để việc lại hết rồi.'],
  playful: ['Đố {u} biết {i} háo hức cỡ nào!', '{U} đúng giờ thế, làm {i} mất cớ dỗi rồi.'], stern: ['Đúng hẹn. Tốt.', '{I} đã sắp xếp xong mọi việc.'], dreamy: ['{I} mơ thấy hôm nay rồi đấy.', 'Gió hôm nay hiền ghê.'], practical: ['{I} chừa hẳn thời gian cho {u} rồi.', 'Mọi thứ đủ cả, {i} kiểm hai lần.'],
};

const REACT: ByTrait<Record<'liked' | 'other' | 'disliked', string[]>> = {
  cheerful: {
    liked: ['Ha ha ha! Trời ơi, {i} đau cả bụng! {U} đúng là hợp với {i} nhất!', '{npc} cười tới chảy nước mắt. "Nói nữa đi, nói nữa đi!"'],
    other: ['Hì, {u} dễ thương thật.', 'Nghe {u} nói vậy, {i} vui lắm.'],
    disliked: ['Ơ... sao {u} im thế? {I} nói gì sai à?', '{npc} cười gượng, tìm chuyện khác để lấp chỗ trống.'],
  },
  gruff: {
    liked: ['... Ừ. Nói thẳng thế {i} thích. Đỡ phải đoán.', '{npc} gật đầu, nét mặt giãn hẳn ra. "Người thật lòng thời này hiếm lắm."'],
    other: ['Hừm. Cũng được.', '{npc} quay mặt đi, nhưng khóe miệng có nhếch lên một chút.'],
    disliked: ['Thôi, thôi, sến quá. Nổi hết da gà rồi này.', '{npc} gãi đầu, nhăn mặt. "Nói bình thường không được à?"'],
  },
  shy: {
    liked: ['{npc} thở ra nhẹ nhõm, nhích lại gần thêm một chút. "Thế này... dễ chịu thật."', '{I} thích những lúc không cần nói gì. {U} hiểu {i} ghê.'],
    other: ['{npc} đỏ mặt, gật gật đầu.', '{U}... nói vậy làm {i} không biết trả lời sao luôn.'],
    disliked: ['À... ừ... ha ha. {npc} cúi xuống, vò vạt áo.', '{U} đang trêu {i} à? {I} không biết nên cười hay không nữa...'],
  },
  calm: {
    liked: ['{npc} khẽ mỉm cười. "Ít người biết im lặng cho đúng lúc."', 'Như vậy là đủ rồi. Cảm ơn {u}.'],
    other: ['{I} nghe rồi. {I} sẽ nhớ câu đó.', '{npc} gật đầu chậm rãi, ánh mắt ấm lên.'],
    disliked: ['{npc} cười nhẹ, nhưng ánh mắt nhìn đi chỗ khác. "Lúc này {i} chỉ muốn yên một chút."', 'Ừ, vui thật. Mà... thôi, không có gì đâu.'],
  },
  playful: {
    liked: ['Ha! Câu đó hay hơn câu của {i}, đáng ghét thật! Làm lại đi!', '{npc} huých vai bạn, cười lém lỉnh. "Cuối cùng cũng gặp đối thủ xứng tầm."'],
    other: ['Ồ hố, ghi điểm đấy nhé!', '{U} làm {i} hết trêu được rồi, một chút xíu thôi.'],
    disliked: ['Ơ kìa, nghiêm trang thế! Mình đang đi chơi mà.', '{npc} chớp mắt. "Nặng nề quá, {i} chưa chuẩn bị cho đoạn này..."'],
  },
  stern: {
    liked: ['{I} quý người dám nói thật. Cảm ơn {u} đã tin {i}.', '{npc} nhìn thẳng vào mắt bạn, giọng dịu hẳn. "{I} sẽ giữ lời này cẩn thận."'],
    other: ['{npc} hắng giọng, tai hơi đỏ. "... {I} ghi nhận."', 'Được. {I} hiểu ý {u}.'],
    disliked: ['{npc} nhíu mày. "{I} đang hỏi nghiêm túc đấy."', 'Chuyện này không phải để đùa. Thôi, bỏ qua đi.'],
  },
  dreamy: {
    liked: ['{npc} ôm lấy ngực áo. "Câu đó... {i} sẽ chép lại, đọc mỗi tối."', '{U} nói như thơ ấy. Tim {i} vừa lỡ một nhịp.'],
    other: ['{npc} mỉm cười, mắt vẫn ở đâu đó rất xa.', 'Nghe {u} nói, {i} thấy lòng nhẹ như mây.'],
    disliked: ['À... ừ. Đời thật thì vẫn là đời thật nhỉ. {npc} thở dài khẽ.', 'Sao tự nhiên {i} thấy mình rơi từ trên mây xuống vậy...'],
  },
  practical: {
    liked: ['Nói rõ ràng như vậy là tốt nhất. {I} đỡ phải đoán, mà lại vui.', '{npc} gật đầu chắc nịch. "Thật lòng là thứ không mua được. {I} nhận."'],
    other: ['Ừm, câu đó cũng có giá đấy.', '{npc} bật cười. "{U} đúng là khó tính toán thật."'],
    disliked: ['{npc} chờ một lúc. "{U} không nói thì làm sao {i} biết được?"', 'Ơ, {i} vừa hỏi mà. Thôi, để lần khác vậy.'],
  },
};

export function dateScene(c: LineCtx, plan: DatePlanId, step: number, seed: number): DateScript {
  const at = npcHash(`${c.npc.id}|${plan}|${step}|${seed}`);
  const list = DATES[plan][Math.max(0, Math.min(2, Math.floor(step) - 1)) as 0 | 1 | 2];
  const s = list[at % list.length]!;
  const { likes, dislikes } = NPC_TRAITS[c.persona.trait];
  const rest = (['joke', 'sweet', 'honest', 'quiet'] as DateTone[]).filter((t) => t !== likes && t !== dislikes);
  const tones: DateTone[] = [likes, dislikes, rest[(at >>> 4) % rest.length]!];
  for (let i = 2; i > 0; i--) {
    const j = (at >>> (6 + i * 3)) % (i + 1);
    [tones[i], tones[j]] = [tones[j]!, tones[i]!];
  }
  const opening = step <= 1 ? START[c.persona.trait][(at >>> 16) % 2]! : null;
  const said = line(c, [opening, s.say], s.mood ?? 'happy');
  return { scene: fill(c, s.scene), say: said.text, mood: said.mood, replies: tones.map((tone) => ({ tone, text: fill(c, s[tone]) })) };
}

const REACT_MOOD: Record<'liked' | 'other' | 'disliked', NpcMood> = { liked: 'blush', other: 'happy', disliked: 'sad' };
export function reactionText(c: LineCtx, how: 'liked' | 'other' | 'disliked'): Line {
  const t = c.persona.trait;
  return line(c, [pick(c, `react|${how}`, REACT[t][how])], how === 'liked' && (t === 'cheerful' || t === 'playful') ? 'happy' : how === 'disliked' && t === 'stern' ? 'neutral' : REACT_MOOD[how]);
}
