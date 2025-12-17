import type { Artwork } from './types';
import img1 from './assets/img1.png';
import img2 from './assets/img2.png';

export const artworks: Artwork[] = [
  {
    id: '1',
    title: 'Artwork 1',
    imageUrl: img1,
    frameColor: '#1a1a2e',
    glowColor: '#4da6ff',
  },
  {
    id: '2',
    title: 'Artwork 2',
    imageUrl: img2,
    frameColor: '#1a1a2e',
    glowColor: '#00ff88',
  },
];
