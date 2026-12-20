// Starting styles for text boxes. The user writes the words; these only set sizes and places.
import { newLayer } from './store.js';

export const TEXT_STYLES = [
  {
    id: 'headline', name: 'Headline', span: [2, 1], fill: null,
    layers: () => [newLayer({ text: 'Your headline', size: 96, weight: 600, lh: 1, ls: -0.02, pos: 'tl' })],
  },
  {
    id: 'headline-line', name: 'Headline + line', span: [2, 1], fill: null,
    layers: () => [
      newLayer({ text: 'Your headline', size: 88, weight: 600, lh: 1, ls: -0.02, pos: 'tl' }),
      newLayer({ text: 'A short line', size: 22, weight: 500, upper: true, ls: 0.08, pos: 'bl' }),
    ],
  },
  {
    id: 'number', name: 'Number', span: [1, 1], fill: 'auto',
    layers: () => [
      newLayer({ text: '24', size: 200, weight: 600, lh: 0.9, ls: -0.04, pos: 'bl' }),
      newLayer({ text: 'projects shipped', size: 26, weight: 400, pos: 'bl' }),
    ],
  },
  {
    id: 'quote', name: 'Quote', span: [2, 1], fill: 'auto',
    layers: () => [
      newLayer({ text: '“A line someone said about your work.”', font: 'fraunces', size: 50, weight: 400, italic: true, lh: 1.15, pos: 'tl' }),
      newLayer({ text: '— Their name', size: 22, weight: 500, pos: 'bl' }),
    ],
  },
  {
    id: 'caption', name: 'Caption', span: [1, 1], fill: 'auto',
    layers: () => [newLayer({ text: 'A short caption', size: 30, weight: 500, lh: 1.2, pos: 'bl' })],
  },
  {
    id: 'list', name: 'List', span: [1, 2], fill: 'auto',
    layers: () => [
      newLayer({ text: 'Services', size: 22, weight: 500, upper: true, ls: 0.08, pos: 'tl' }),
      newLayer({ text: 'Branding\nWeb design\nMotion\nPrint', size: 44, weight: 500, lh: 1.25, pos: 'bl' }),
    ],
  },
  {
    id: 'cta', name: 'Call to action', span: [2, 1], fill: 'auto',
    layers: () => [
      newLayer({ text: 'See more work', size: 56, weight: 600, ls: -0.02, pos: 'mc' }),
      newLayer({ text: 'yourname.com', size: 26, weight: 400, pos: 'mc' }),
    ],
  },
];
export const styleById = (id) => TEXT_STYLES.find((s) => s.id === id);
