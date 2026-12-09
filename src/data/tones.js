// items: [chữ Hán, pinyin, nghĩa, thanh]
export const TONE_SETS = [
  { syl: 'ma', items: [['妈', 'mā', 'mẹ', 1], ['麻', 'má', 'tê/gai', 2], ['马', 'mǎ', 'ngựa', 3], ['骂', 'mà', 'mắng', 4]] },
  { syl: 'mai', items: [['买', 'mǎi', 'mua', 3], ['卖', 'mài', 'bán', 4]] },
  { syl: 'shi', items: [['诗', 'shī', 'thơ', 1], ['时', 'shí', 'thời gian', 2], ['史', 'shǐ', 'lịch sử', 3], ['是', 'shì', 'là', 4]] },
  { syl: 'tang', items: [['汤', 'tāng', 'canh', 1], ['糖', 'táng', 'đường', 2], ['躺', 'tǎng', 'nằm', 3], ['烫', 'tàng', 'nóng bỏng', 4]] },
  { syl: 'qi', items: [['七', 'qī', 'bảy', 1], ['骑', 'qí', 'cưỡi', 2], ['起', 'qǐ', 'dậy', 3], ['气', 'qì', 'khí', 4]] },
  { syl: 'wen', items: [['温', 'wēn', 'ấm', 1], ['文', 'wén', 'văn', 2], ['稳', 'wěn', 'vững', 3], ['问', 'wèn', 'hỏi', 4]] },
  { syl: 'yu', items: [['鱼', 'yú', 'cá', 2], ['雨', 'yǔ', 'mưa', 3], ['玉', 'yù', 'ngọc', 4]] },
  { syl: 'jiao', items: [['教', 'jiāo', 'dạy', 1], ['嚼', 'jiáo', 'nhai', 2], ['脚', 'jiǎo', 'chân', 3], ['叫', 'jiào', 'gọi', 4]] },
];

// Đường nét thanh điệu (SVG path, viewBox 0 0 60 46)
export const TONE_PATHS = {
  1: 'M6 8 L54 8',
  2: 'M6 28 L54 8',
  3: 'M6 22 L24 38 L54 12',
  4: 'M6 6 L54 40',
};
