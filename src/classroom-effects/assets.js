import dawn from './backgrounds/dawn.svg';
import mountains from './backgrounds/mountains.svg';
import ocean from './backgrounds/ocean.svg';
import studio from './backgrounds/studio.svg';
import bunny from './stickers/bunny.svg';
import cat from './stickers/cat.svg';
import glasses from './stickers/glasses.svg';
import crown from './stickers/crown.svg';
import cheeks from './stickers/cheeks.svg';
import bow from './stickers/bow.svg';
import star from './stickers/star.svg';

export const backgrounds = {
  dawn: { name: 'Bình minh', src: dawn },
  mountains: { name: 'Đồi xanh', src: mountains },
  ocean: { name: 'Sóng biển', src: ocean },
  studio: { name: 'Góc học tập', src: studio },
};

export const stickers = {
  bunny: { name: 'Tai thỏ', src: bunny, anchor: 10, width: 0.95, offset: -0.43 },
  cat: { name: 'Tai mèo', src: cat, anchor: 10, width: 1.12, offset: -0.24 },
  glasses: { name: 'Kính tim', src: glasses, anchor: 168, width: 1.08, offset: 0.05 },
  crown: { name: 'Vương miện', src: crown, anchor: 10, width: 0.68, offset: -0.24 },
  cheeks: { name: 'Má hồng', src: cheeks, anchor: 2, width: 0.98, offset: 0 },
  bow: { name: 'Nơ', src: bow, anchor: 54, width: 0.48, offset: -0.1 },
  star: { name: 'Sao', src: star, anchor: 284, width: 0.39, offset: -0.14 },
};
