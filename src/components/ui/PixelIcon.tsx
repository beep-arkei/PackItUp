import React from 'react';

export type PixelIconName =
  | 'folder'
  | 'folder-open'
  | 'file'
  | 'plus'
  | 'minus'
  | 'close'
  | 'check'
  | 'chevron-right'
  | 'chevron-down'
  | 'chevron-up'
  | 'search'
  | 'save'
  | 'export'
  | 'upload'
  | 'download'
  | 'undo'
  | 'redo'
  | 'trash'
  | 'copy'
  | 'eye'
  | 'eye-off'
  | 'grid'
  | 'list'
  | 'tree'
  | 'layers'
  | 'group'
  | 'alert'
  | 'play'
  | 'pause'
  | 'loop'
  | 'scissors'
  | 'volume'
  | 'music'
  | 'cube'
  | 'pencil'
  | 'eraser'
  | 'pipette'
  | 'fill'
  | 'line'
  | 'rect'
  | 'mirror-x'
  | 'mirror-y'
  | 'sliders'
  | 'film'
  | 'palette'
  | 'font'
  | 'text'
  | 'code'
  | 'settings'
  | 'refresh'
  | 'filter'
  | 'pin'
  | 'external'
  | 'image'
  | 'zoom-in'
  | 'zoom-out'
  | 'lock'
  | 'unlock'
  | 'split'
  | 'merge'
  | 'shuffle'
  | 'info'
  | 'roadmap'
  | 'credits'
  | 'menu'
  | 'home'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-right'
  | 'arrow-left'
  | 'drag'
  | 'clipboard'
  | 'link'
  | 'sparkles'
  | 'mic'
  | 'stop'
  | 'pixelize'
  | 'waveform'
  | 'wand'
  | 'checker'
  | 'marquee'
  | 'move'
  | 'circle'
  | 'dodge'
  | 'dither'
  | 'tile'
  | 'outline'
  | 'flip-h'
  | 'flip-v'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'glue'
  | 'silence'
  | 'dice';

interface PixelRect {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

const ICON_RECTS: Record<PixelIconName, PixelRect[]> = {
  folder: [
    { x: 1, y: 3, w: 6, h: 1 },
    { x: 1, y: 4, w: 14, h: 1 },
    { x: 1, y: 5, w: 1, h: 8 },
    { x: 14, y: 5, w: 1, h: 8 },
    { x: 1, y: 12, w: 14, h: 1 },
  ],
  'folder-open': [
    { x: 1, y: 3, w: 5, h: 1 },
    { x: 1, y: 4, w: 13, h: 1 },
    { x: 1, y: 5, w: 1, h: 7 },
    { x: 2, y: 7, w: 13, h: 1 },
    { x: 2, y: 12, w: 12, h: 1 },
    { x: 14, y: 8, w: 1, h: 4 },
    { x: 1, y: 8, w: 1, h: 4 },
  ],
  file: [
    { x: 3, y: 1, w: 7, h: 1 },
    { x: 10, y: 2, w: 1, h: 1 },
    { x: 11, y: 3, w: 1, h: 1 },
    { x: 12, y: 4, w: 1, h: 10 },
    { x: 9, y: 2, w: 1, h: 3 },
    { x: 9, y: 4, w: 3, h: 1 },
    { x: 3, y: 2, w: 1, h: 12 },
    { x: 3, y: 14, w: 10, h: 1 },
  ],
  plus: [
    { x: 7, y: 3, w: 2, h: 10 },
    { x: 3, y: 7, w: 10, h: 2 },
  ],
  minus: [{ x: 3, y: 7, w: 10, h: 2 }],
  close: [
    { x: 3, y: 3, w: 2, h: 2 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 7, y: 7, w: 2, h: 2 },
    { x: 9, y: 9, w: 2, h: 2 },
    { x: 11, y: 11, w: 2, h: 2 },
    { x: 11, y: 3, w: 2, h: 2 },
    { x: 9, y: 5, w: 2, h: 2 },
    { x: 5, y: 9, w: 2, h: 2 },
    { x: 3, y: 11, w: 2, h: 2 },
  ],
  check: [
    { x: 12, y: 4, w: 2, h: 2 },
    { x: 10, y: 6, w: 2, h: 2 },
    { x: 8, y: 8, w: 2, h: 2 },
    { x: 6, y: 10, w: 2, h: 2 },
    { x: 4, y: 8, w: 2, h: 2 },
    { x: 2, y: 6, w: 2, h: 2 },
  ],
  'chevron-right': [
    { x: 5, y: 3, w: 2, h: 2 },
    { x: 7, y: 5, w: 2, h: 2 },
    { x: 9, y: 7, w: 2, h: 2 },
    { x: 7, y: 9, w: 2, h: 2 },
    { x: 5, y: 11, w: 2, h: 2 },
  ],
  'chevron-down': [
    { x: 3, y: 5, w: 2, h: 2 },
    { x: 5, y: 7, w: 2, h: 2 },
    { x: 7, y: 9, w: 2, h: 2 },
    { x: 9, y: 7, w: 2, h: 2 },
    { x: 11, y: 5, w: 2, h: 2 },
  ],
  'chevron-up': [
    { x: 3, y: 9, w: 2, h: 2 },
    { x: 5, y: 7, w: 2, h: 2 },
    { x: 7, y: 5, w: 2, h: 2 },
    { x: 9, y: 7, w: 2, h: 2 },
    { x: 11, y: 9, w: 2, h: 2 },
  ],
  search: [
    { x: 4, y: 2, w: 5, h: 1 },
    { x: 4, y: 10, w: 5, h: 1 },
    { x: 2, y: 4, w: 1, h: 5 },
    { x: 10, y: 4, w: 1, h: 5 },
    { x: 3, y: 3, w: 1, h: 1 },
    { x: 9, y: 3, w: 1, h: 1 },
    { x: 3, y: 9, w: 1, h: 1 },
    { x: 9, y: 9, w: 1, h: 1 },
    { x: 10, y: 10, w: 2, h: 2 },
    { x: 12, y: 12, w: 2, h: 2 },
  ],
  save: [
    { x: 2, y: 2, w: 10, h: 1 },
    { x: 12, y: 3, w: 2, h: 11 },
    { x: 2, y: 2, w: 1, h: 12 },
    { x: 2, y: 13, w: 12, h: 1 },
    { x: 5, y: 3, w: 5, h: 3 },
    { x: 4, y: 9, w: 8, h: 4 },
  ],
  export: [
    { x: 7, y: 2, w: 2, h: 8 },
    { x: 5, y: 4, w: 2, h: 1 },
    { x: 9, y: 4, w: 2, h: 1 },
    { x: 2, y: 9, w: 1, h: 5 },
    { x: 13, y: 9, w: 1, h: 5 },
    { x: 2, y: 13, w: 12, h: 1 },
  ],
  upload: [
    { x: 7, y: 2, w: 2, h: 9 },
    { x: 5, y: 4, w: 2, h: 2 },
    { x: 9, y: 4, w: 2, h: 2 },
    { x: 2, y: 12, w: 12, h: 2 },
  ],
  download: [
    { x: 7, y: 2, w: 2, h: 8 },
    { x: 5, y: 8, w: 2, h: 2 },
    { x: 9, y: 8, w: 2, h: 2 },
    { x: 2, y: 12, w: 12, h: 2 },
  ],
  undo: [
    { x: 4, y: 4, w: 2, h: 2 },
    { x: 2, y: 6, w: 2, h: 2 },
    { x: 4, y: 8, w: 2, h: 2 },
    { x: 4, y: 6, w: 8, h: 2 },
    { x: 11, y: 8, w: 2, h: 4 },
    { x: 8, y: 11, w: 5, h: 2 },
  ],
  redo: [
    { x: 10, y: 4, w: 2, h: 2 },
    { x: 12, y: 6, w: 2, h: 2 },
    { x: 10, y: 8, w: 2, h: 2 },
    { x: 4, y: 6, w: 8, h: 2 },
    { x: 3, y: 8, w: 2, h: 4 },
    { x: 3, y: 11, w: 5, h: 2 },
  ],
  trash: [
    { x: 5, y: 1, w: 6, h: 1 },
    { x: 2, y: 3, w: 12, h: 1 },
    { x: 3, y: 5, w: 1, h: 9 },
    { x: 12, y: 5, w: 1, h: 9 },
    { x: 3, y: 13, w: 10, h: 1 },
    { x: 6, y: 6, w: 1, h: 6 },
    { x: 9, y: 6, w: 1, h: 6 },
  ],
  copy: [
    { x: 5, y: 2, w: 9, h: 1 },
    { x: 13, y: 2, w: 1, h: 9 },
    { x: 5, y: 2, w: 1, h: 3 },
    { x: 10, y: 10, w: 4, h: 1 },
    { x: 2, y: 5, w: 9, h: 1 },
    { x: 2, y: 5, w: 1, h: 9 },
    { x: 10, y: 5, w: 1, h: 9 },
    { x: 2, y: 13, w: 9, h: 1 },
  ],
  eye: [
    { x: 4, y: 4, w: 8, h: 1 },
    { x: 4, y: 11, w: 8, h: 1 },
    { x: 2, y: 6, w: 2, h: 4 },
    { x: 12, y: 6, w: 2, h: 4 },
    { x: 6, y: 6, w: 4, h: 4 },
  ],
  'eye-off': [
    { x: 4, y: 4, w: 8, h: 1 },
    { x: 4, y: 11, w: 8, h: 1 },
    { x: 2, y: 6, w: 2, h: 4 },
    { x: 12, y: 6, w: 2, h: 4 },
    { x: 2, y: 2, w: 2, h: 2 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 7, y: 7, w: 2, h: 2 },
    { x: 9, y: 9, w: 2, h: 2 },
    { x: 12, y: 12, w: 2, h: 2 },
  ],
  grid: [
    { x: 2, y: 2, w: 5, h: 5 },
    { x: 9, y: 2, w: 5, h: 5 },
    { x: 2, y: 9, w: 5, h: 5 },
    { x: 9, y: 9, w: 5, h: 5 },
  ],
  list: [
    { x: 2, y: 3, w: 2, h: 2 },
    { x: 5, y: 3, w: 9, h: 2 },
    { x: 2, y: 7, w: 2, h: 2 },
    { x: 5, y: 7, w: 9, h: 2 },
    { x: 2, y: 11, w: 2, h: 2 },
    { x: 5, y: 11, w: 9, h: 2 },
  ],
  tree: [
    { x: 2, y: 2, w: 4, h: 3 },
    { x: 3, y: 5, w: 1, h: 8 },
    { x: 4, y: 7, w: 3, h: 1 },
    { x: 7, y: 6, w: 7, h: 3 },
    { x: 4, y: 12, w: 3, h: 1 },
    { x: 7, y: 11, w: 7, h: 3 },
  ],
  layers: [
    { x: 4, y: 2, w: 8, h: 2 },
    { x: 2, y: 4, w: 12, h: 2 },
    { x: 2, y: 8, w: 12, h: 2 },
    { x: 2, y: 12, w: 12, h: 2 },
  ],
  group: [
    { x: 1, y: 1, w: 14, h: 1 },
    { x: 1, y: 14, w: 14, h: 1 },
    { x: 1, y: 1, w: 1, h: 14 },
    { x: 14, y: 1, w: 1, h: 14 },
    { x: 4, y: 4, w: 3, h: 3 },
    { x: 9, y: 4, w: 3, h: 3 },
    { x: 4, y: 9, w: 8, h: 3 },
  ],
  alert: [
    { x: 7, y: 2, w: 2, h: 2 },
    { x: 5, y: 4, w: 6, h: 2 },
    { x: 3, y: 6, w: 10, h: 2 },
    { x: 1, y: 8, w: 14, h: 6 },
    { x: 7, y: 5, w: 2, h: 5 },
    { x: 7, y: 11, w: 2, h: 2 },
  ],
  play: [
    { x: 4, y: 2, w: 2, h: 12 },
    { x: 6, y: 4, w: 2, h: 8 },
    { x: 8, y: 5, w: 2, h: 6 },
    { x: 10, y: 6, w: 2, h: 4 },
    { x: 12, y: 7, w: 1, h: 2 },
  ],
  pause: [
    { x: 3, y: 2, w: 4, h: 12 },
    { x: 9, y: 2, w: 4, h: 12 },
  ],
  loop: [
    { x: 3, y: 4, w: 9, h: 2 },
    { x: 10, y: 2, w: 2, h: 6 },
    { x: 2, y: 6, w: 2, h: 4 },
    { x: 4, y: 10, w: 9, h: 2 },
    { x: 4, y: 8, w: 2, h: 6 },
    { x: 12, y: 6, w: 2, h: 4 },
  ],
  scissors: [
    { x: 2, y: 3, w: 3, h: 3 },
    { x: 2, y: 10, w: 3, h: 3 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 5, y: 9, w: 2, h: 2 },
    { x: 7, y: 7, w: 2, h: 2 },
    { x: 9, y: 5, w: 3, h: 2 },
    { x: 12, y: 3, w: 2, h: 2 },
    { x: 9, y: 9, w: 3, h: 2 },
    { x: 12, y: 11, w: 2, h: 2 },
  ],
  volume: [
    { x: 2, y: 6, w: 3, h: 4 },
    { x: 5, y: 4, w: 2, h: 8 },
    { x: 7, y: 2, w: 1, h: 12 },
    { x: 10, y: 5, w: 1, h: 6 },
    { x: 12, y: 3, w: 1, h: 10 },
  ],
  music: [
    { x: 6, y: 2, w: 7, h: 2 },
    { x: 6, y: 2, w: 2, h: 10 },
    { x: 11, y: 2, w: 2, h: 8 },
    { x: 3, y: 10, w: 5, h: 4 },
    { x: 9, y: 8, w: 4, h: 4 },
  ],
  cube: [
    { x: 5, y: 1, w: 6, h: 1 },
    { x: 3, y: 2, w: 2, h: 1 },
    { x: 11, y: 2, w: 2, h: 1 },
    { x: 1, y: 3, w: 2, h: 10 },
    { x: 13, y: 3, w: 2, h: 10 },
    { x: 3, y: 5, w: 2, h: 1 },
    { x: 11, y: 5, w: 2, h: 1 },
    { x: 5, y: 6, w: 6, h: 1 },
    { x: 7, y: 7, w: 2, h: 7 },
    { x: 3, y: 13, w: 2, h: 1 },
    { x: 11, y: 13, w: 2, h: 1 },
    { x: 5, y: 14, w: 6, h: 1 },
  ],
  pencil: [
    { x: 11, y: 2, w: 3, h: 3 },
    { x: 9, y: 4, w: 3, h: 3 },
    { x: 7, y: 6, w: 3, h: 3 },
    { x: 5, y: 8, w: 3, h: 3 },
    { x: 3, y: 10, w: 3, h: 3 },
    { x: 2, y: 12, w: 2, h: 2 },
  ],
  eraser: [
    { x: 6, y: 3, w: 6, h: 4 },
    { x: 4, y: 6, w: 6, h: 4 },
    { x: 2, y: 9, w: 6, h: 4 },
    { x: 2, y: 13, w: 12, h: 1 },
  ],
  pipette: [
    { x: 10, y: 2, w: 4, h: 4 },
    { x: 8, y: 4, w: 3, h: 3 },
    { x: 6, y: 6, w: 3, h: 3 },
    { x: 4, y: 8, w: 3, h: 3 },
    { x: 2, y: 11, w: 3, h: 3 },
  ],
  fill: [
    { x: 5, y: 2, w: 2, h: 5 },
    { x: 3, y: 5, w: 6, h: 2 },
    { x: 2, y: 7, w: 8, h: 4 },
    { x: 4, y: 11, w: 4, h: 2 },
    { x: 11, y: 8, w: 2, h: 2 },
    { x: 12, y: 10, w: 2, h: 3 },
  ],
  line: [
    { x: 2, y: 12, w: 2, h: 2 },
    { x: 4, y: 10, w: 2, h: 2 },
    { x: 6, y: 8, w: 2, h: 2 },
    { x: 8, y: 6, w: 2, h: 2 },
    { x: 10, y: 4, w: 2, h: 2 },
    { x: 12, y: 2, w: 2, h: 2 },
  ],
  rect: [
    { x: 2, y: 3, w: 12, h: 1 },
    { x: 2, y: 12, w: 12, h: 1 },
    { x: 2, y: 3, w: 1, h: 10 },
    { x: 13, y: 3, w: 1, h: 10 },
  ],
  'mirror-x': [
    { x: 7, y: 1, w: 2, h: 3 },
    { x: 7, y: 6, w: 2, h: 4 },
    { x: 7, y: 12, w: 2, h: 3 },
    { x: 1, y: 5, w: 4, h: 6 },
    { x: 11, y: 5, w: 4, h: 6 },
  ],
  'mirror-y': [
    { x: 1, y: 7, w: 3, h: 2 },
    { x: 6, y: 7, w: 4, h: 2 },
    { x: 12, y: 7, w: 3, h: 2 },
    { x: 5, y: 1, w: 6, h: 4 },
    { x: 5, y: 11, w: 6, h: 4 },
  ],
  sliders: [
    { x: 2, y: 3, w: 12, h: 1 },
    { x: 4, y: 2, w: 3, h: 3 },
    { x: 2, y: 8, w: 12, h: 1 },
    { x: 9, y: 7, w: 3, h: 3 },
    { x: 2, y: 13, w: 12, h: 1 },
    { x: 5, y: 12, w: 3, h: 3 },
  ],
  film: [
    { x: 2, y: 2, w: 12, h: 12 },
    { x: 4, y: 4, w: 8, h: 3 },
    { x: 4, y: 9, w: 8, h: 3 },
  ],
  palette: [
    { x: 4, y: 2, w: 8, h: 1 },
    { x: 2, y: 4, w: 1, h: 8 },
    { x: 13, y: 4, w: 1, h: 5 },
    { x: 4, y: 13, w: 6, h: 1 },
    { x: 10, y: 9, w: 3, h: 4 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 9, y: 5, w: 2, h: 2 },
    { x: 5, y: 9, w: 2, h: 2 },
  ],
  font: [
    { x: 2, y: 2, w: 12, h: 2 },
    { x: 7, y: 4, w: 2, h: 10 },
    { x: 4, y: 12, w: 8, h: 2 },
  ],
  text: [
    { x: 2, y: 3, w: 12, h: 2 },
    { x: 2, y: 7, w: 10, h: 2 },
    { x: 2, y: 11, w: 7, h: 2 },
  ],
  code: [
    { x: 4, y: 4, w: 2, h: 2 },
    { x: 2, y: 6, w: 2, h: 4 },
    { x: 4, y: 10, w: 2, h: 2 },
    { x: 10, y: 4, w: 2, h: 2 },
    { x: 12, y: 6, w: 2, h: 4 },
    { x: 10, y: 10, w: 2, h: 2 },
    { x: 7, y: 5, w: 2, h: 6 },
  ],
  settings: [
    { x: 6, y: 1, w: 4, h: 2 },
    { x: 6, y: 13, w: 4, h: 2 },
    { x: 1, y: 6, w: 2, h: 4 },
    { x: 13, y: 6, w: 2, h: 4 },
    { x: 3, y: 3, w: 10, h: 10 },
    { x: 6, y: 6, w: 4, h: 4 },
  ],
  refresh: [
    { x: 4, y: 2, w: 8, h: 2 },
    { x: 11, y: 2, w: 2, h: 5 },
    { x: 2, y: 4, w: 2, h: 5 },
    { x: 4, y: 12, w: 8, h: 2 },
    { x: 3, y: 9, w: 2, h: 5 },
    { x: 12, y: 7, w: 2, h: 5 },
  ],
  filter: [
    { x: 1, y: 2, w: 14, h: 2 },
    { x: 3, y: 4, w: 10, h: 2 },
    { x: 5, y: 6, w: 6, h: 2 },
    { x: 7, y: 8, w: 2, h: 6 },
  ],
  pin: [
    { x: 5, y: 2, w: 6, h: 2 },
    { x: 6, y: 4, w: 4, h: 4 },
    { x: 3, y: 8, w: 10, h: 2 },
    { x: 7, y: 10, w: 2, h: 4 },
  ],
  external: [
    { x: 9, y: 2, w: 5, h: 2 },
    { x: 12, y: 2, w: 2, h: 5 },
    { x: 8, y: 5, w: 2, h: 2 },
    { x: 6, y: 7, w: 2, h: 2 },
    { x: 2, y: 4, w: 5, h: 1 },
    { x: 2, y: 4, w: 1, h: 10 },
    { x: 2, y: 13, w: 10, h: 1 },
    { x: 11, y: 9, w: 1, h: 5 },
  ],
  image: [
    { x: 2, y: 2, w: 12, h: 1 },
    { x: 2, y: 13, w: 12, h: 1 },
    { x: 2, y: 2, w: 1, h: 12 },
    { x: 13, y: 2, w: 1, h: 12 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 4, y: 10, w: 2, h: 2 },
    { x: 6, y: 8, w: 2, h: 4 },
    { x: 8, y: 9, w: 4, h: 3 },
  ],
  'zoom-in': [
    { x: 4, y: 2, w: 5, h: 1 },
    { x: 4, y: 10, w: 5, h: 1 },
    { x: 2, y: 4, w: 1, h: 5 },
    { x: 10, y: 4, w: 1, h: 5 },
    { x: 6, y: 4, w: 1, h: 5 },
    { x: 4, y: 6, w: 5, h: 1 },
    { x: 10, y: 10, w: 2, h: 2 },
    { x: 12, y: 12, w: 2, h: 2 },
  ],
  'zoom-out': [
    { x: 4, y: 2, w: 5, h: 1 },
    { x: 4, y: 10, w: 5, h: 1 },
    { x: 2, y: 4, w: 1, h: 5 },
    { x: 10, y: 4, w: 1, h: 5 },
    { x: 4, y: 6, w: 5, h: 1 },
    { x: 10, y: 10, w: 2, h: 2 },
    { x: 12, y: 12, w: 2, h: 2 },
  ],
  lock: [
    { x: 5, y: 2, w: 6, h: 2 },
    { x: 4, y: 4, w: 2, h: 3 },
    { x: 10, y: 4, w: 2, h: 3 },
    { x: 3, y: 7, w: 10, h: 7 },
  ],
  unlock: [
    { x: 5, y: 2, w: 6, h: 2 },
    { x: 10, y: 4, w: 2, h: 3 },
    { x: 3, y: 7, w: 10, h: 7 },
  ],
  split: [
    { x: 2, y: 2, w: 5, h: 12 },
    { x: 9, y: 2, w: 5, h: 12 },
  ],
  merge: [
    { x: 3, y: 2, w: 2, h: 6 },
    { x: 11, y: 2, w: 2, h: 6 },
    { x: 3, y: 7, w: 10, h: 2 },
    { x: 7, y: 9, w: 2, h: 5 },
  ],
  shuffle: [
    { x: 2, y: 4, w: 4, h: 2 },
    { x: 6, y: 6, w: 4, h: 2 },
    { x: 10, y: 4, w: 4, h: 2 },
    { x: 12, y: 2, w: 2, h: 6 },
    { x: 2, y: 10, w: 4, h: 2 },
    { x: 10, y: 10, w: 4, h: 2 },
    { x: 12, y: 8, w: 2, h: 6 },
  ],
  info: [
    { x: 7, y: 2, w: 2, h: 2 },
    { x: 6, y: 6, w: 3, h: 6 },
    { x: 5, y: 12, w: 6, h: 2 },
  ],
  roadmap: [
    { x: 2, y: 3, w: 3, h: 3 },
    { x: 5, y: 4, w: 3, h: 1 },
    { x: 8, y: 7, w: 3, h: 3 },
    { x: 6, y: 8, w: 2, h: 1 },
    { x: 11, y: 10, w: 3, h: 3 },
  ],
  credits: [
    { x: 3, y: 3, w: 10, h: 1 },
    { x: 3, y: 12, w: 10, h: 1 },
    { x: 2, y: 4, w: 1, h: 8 },
    { x: 13, y: 4, w: 1, h: 8 },
    { x: 5, y: 6, w: 6, h: 1 },
    { x: 5, y: 9, w: 4, h: 1 },
  ],
  menu: [
    { x: 2, y: 3, w: 12, h: 2 },
    { x: 2, y: 7, w: 12, h: 2 },
    { x: 2, y: 11, w: 12, h: 2 },
  ],
  home: [
    { x: 7, y: 2, w: 2, h: 2 },
    { x: 5, y: 4, w: 6, h: 2 },
    { x: 3, y: 6, w: 10, h: 2 },
    { x: 3, y: 8, w: 10, h: 6 },
    { x: 6, y: 10, w: 4, h: 4 },
  ],
  'arrow-up': [
    { x: 7, y: 3, w: 2, h: 10 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 9, y: 5, w: 2, h: 2 },
  ],
  'arrow-down': [
    { x: 7, y: 3, w: 2, h: 10 },
    { x: 5, y: 9, w: 2, h: 2 },
    { x: 9, y: 9, w: 2, h: 2 },
  ],
  'arrow-right': [
    { x: 3, y: 7, w: 10, h: 2 },
    { x: 9, y: 5, w: 2, h: 2 },
    { x: 9, y: 9, w: 2, h: 2 },
  ],
  'arrow-left': [
    { x: 3, y: 7, w: 10, h: 2 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 5, y: 9, w: 2, h: 2 },
  ],
  drag: [
    { x: 5, y: 3, w: 2, h: 2 },
    { x: 9, y: 3, w: 2, h: 2 },
    { x: 5, y: 7, w: 2, h: 2 },
    { x: 9, y: 7, w: 2, h: 2 },
    { x: 5, y: 11, w: 2, h: 2 },
    { x: 9, y: 11, w: 2, h: 2 },
  ],
  clipboard: [
    { x: 5, y: 1, w: 6, h: 2 },
    { x: 3, y: 3, w: 10, h: 1 },
    { x: 3, y: 3, w: 1, h: 11 },
    { x: 12, y: 3, w: 1, h: 11 },
    { x: 3, y: 13, w: 10, h: 1 },
    { x: 5, y: 6, w: 6, h: 1 },
    { x: 5, y: 9, w: 6, h: 1 },
  ],
  link: [
    { x: 2, y: 6, w: 5, h: 1 },
    { x: 2, y: 9, w: 5, h: 1 },
    { x: 2, y: 6, w: 1, h: 4 },
    { x: 9, y: 6, w: 5, h: 1 },
    { x: 9, y: 9, w: 5, h: 1 },
    { x: 13, y: 6, w: 1, h: 4 },
    { x: 5, y: 7, w: 6, h: 2 },
  ],
  sparkles: [
    { x: 7, y: 2, w: 2, h: 4 },
    { x: 7, y: 10, w: 2, h: 4 },
    { x: 2, y: 7, w: 4, h: 2 },
    { x: 10, y: 7, w: 4, h: 2 },
    { x: 11, y: 2, w: 2, h: 2 },
    { x: 3, y: 12, w: 2, h: 2 },
  ],
  mic: [
    { x: 6, y: 1, w: 4, h: 8 },
    { x: 5, y: 2, w: 6, h: 6 },
    { x: 3, y: 6, w: 1, h: 3 },
    { x: 12, y: 6, w: 1, h: 3 },
    { x: 4, y: 9, w: 8, h: 1 },
    { x: 7, y: 10, w: 2, h: 3 },
    { x: 5, y: 13, w: 6, h: 2 },
  ],
  stop: [{ x: 3, y: 3, w: 10, h: 10 }],
  pixelize: [
    { x: 2, y: 2, w: 4, h: 4 },
    { x: 8, y: 2, w: 3, h: 3 },
    { x: 12, y: 2, w: 2, h: 2 },
    { x: 2, y: 8, w: 3, h: 3 },
    { x: 7, y: 7, w: 3, h: 3 },
    { x: 11, y: 7, w: 3, h: 3 },
    { x: 2, y: 12, w: 2, h: 2 },
    { x: 6, y: 11, w: 3, h: 3 },
    { x: 11, y: 11, w: 3, h: 3 },
  ],
  waveform: [
    { x: 1, y: 7, w: 2, h: 2 },
    { x: 4, y: 4, w: 2, h: 8 },
    { x: 7, y: 2, w: 2, h: 12 },
    { x: 10, y: 5, w: 2, h: 6 },
    { x: 13, y: 7, w: 2, h: 2 },
  ],
  wand: [
    { x: 11, y: 2, w: 2, h: 2 },
    { x: 9, y: 4, w: 2, h: 2 },
    { x: 7, y: 6, w: 2, h: 2 },
    { x: 5, y: 8, w: 2, h: 2 },
    { x: 3, y: 10, w: 2, h: 2 },
    { x: 2, y: 12, w: 2, h: 2 },
    { x: 5, y: 2, w: 1, h: 3 },
    { x: 4, y: 3, w: 3, h: 1 },
    { x: 12, y: 7, w: 1, h: 3 },
    { x: 11, y: 8, w: 3, h: 1 },
  ],
  checker: [
    { x: 2, y: 2, w: 4, h: 4 },
    { x: 10, y: 2, w: 4, h: 4 },
    { x: 6, y: 6, w: 4, h: 4 },
    { x: 2, y: 10, w: 4, h: 4 },
    { x: 10, y: 10, w: 4, h: 4 },
  ],
  marquee: [
    { x: 2, y: 2, w: 3, h: 1 },
    { x: 7, y: 2, w: 2, h: 1 },
    { x: 11, y: 2, w: 3, h: 1 },
    { x: 2, y: 13, w: 3, h: 1 },
    { x: 7, y: 13, w: 2, h: 1 },
    { x: 11, y: 13, w: 3, h: 1 },
    { x: 2, y: 3, w: 1, h: 2 },
    { x: 2, y: 7, w: 1, h: 2 },
    { x: 2, y: 11, w: 1, h: 2 },
    { x: 13, y: 3, w: 1, h: 2 },
    { x: 13, y: 7, w: 1, h: 2 },
    { x: 13, y: 11, w: 1, h: 2 },
  ],
  move: [
    { x: 7, y: 1, w: 2, h: 14 },
    { x: 1, y: 7, w: 14, h: 2 },
    { x: 6, y: 2, w: 4, h: 1 },
    { x: 5, y: 3, w: 6, h: 1 },
    { x: 6, y: 13, w: 4, h: 1 },
    { x: 5, y: 12, w: 6, h: 1 },
    { x: 2, y: 6, w: 1, h: 4 },
    { x: 3, y: 5, w: 1, h: 6 },
    { x: 13, y: 6, w: 1, h: 4 },
    { x: 12, y: 5, w: 1, h: 6 },
  ],
  circle: [
    { x: 5, y: 2, w: 6, h: 1 },
    { x: 5, y: 13, w: 6, h: 1 },
    { x: 2, y: 5, w: 1, h: 6 },
    { x: 13, y: 5, w: 1, h: 6 },
    { x: 3, y: 3, w: 2, h: 1 },
    { x: 11, y: 3, w: 2, h: 1 },
    { x: 3, y: 12, w: 2, h: 1 },
    { x: 11, y: 12, w: 2, h: 1 },
    { x: 3, y: 4, w: 1, h: 1 },
    { x: 12, y: 4, w: 1, h: 1 },
    { x: 3, y: 11, w: 1, h: 1 },
    { x: 12, y: 11, w: 1, h: 1 },
  ],
  dodge: [
    { x: 5, y: 2, w: 6, h: 1 },
    { x: 3, y: 4, w: 1, h: 4 },
    { x: 12, y: 4, w: 1, h: 4 },
    { x: 4, y: 3, w: 1, h: 1 },
    { x: 11, y: 3, w: 1, h: 1 },
    { x: 4, y: 8, w: 1, h: 1 },
    { x: 11, y: 8, w: 1, h: 1 },
    { x: 5, y: 9, w: 6, h: 1 },
    { x: 6, y: 4, w: 4, h: 4 },
    { x: 7, y: 10, w: 2, h: 4 },
  ],
  dither: [
    { x: 2, y: 2, w: 2, h: 2 },
    { x: 6, y: 2, w: 2, h: 2 },
    { x: 10, y: 2, w: 2, h: 2 },
    { x: 4, y: 4, w: 2, h: 2 },
    { x: 8, y: 4, w: 2, h: 2 },
    { x: 12, y: 4, w: 2, h: 2 },
    { x: 2, y: 6, w: 2, h: 2 },
    { x: 6, y: 6, w: 2, h: 2 },
    { x: 10, y: 6, w: 2, h: 2 },
    { x: 4, y: 8, w: 2, h: 2 },
    { x: 8, y: 8, w: 2, h: 2 },
    { x: 12, y: 8, w: 2, h: 2 },
    { x: 2, y: 10, w: 2, h: 2 },
    { x: 6, y: 10, w: 2, h: 2 },
    { x: 10, y: 10, w: 2, h: 2 },
    { x: 4, y: 12, w: 2, h: 2 },
    { x: 8, y: 12, w: 2, h: 2 },
    { x: 12, y: 12, w: 2, h: 2 },
  ],
  tile: [
    { x: 1, y: 1, w: 4, h: 4 },
    { x: 6, y: 1, w: 4, h: 4 },
    { x: 11, y: 1, w: 4, h: 4 },
    { x: 1, y: 6, w: 4, h: 4 },
    { x: 6, y: 6, w: 4, h: 4 },
    { x: 11, y: 6, w: 4, h: 4 },
    { x: 1, y: 11, w: 4, h: 4 },
    { x: 6, y: 11, w: 4, h: 4 },
    { x: 11, y: 11, w: 4, h: 4 },
  ],
  outline: [
    { x: 2, y: 2, w: 12, h: 1 },
    { x: 2, y: 13, w: 12, h: 1 },
    { x: 2, y: 3, w: 1, h: 10 },
    { x: 13, y: 3, w: 1, h: 10 },
    { x: 5, y: 5, w: 6, h: 6 },
  ],
  'flip-h': [
    { x: 7, y: 2, w: 2, h: 12 },
    { x: 2, y: 7, w: 4, h: 2 },
    { x: 4, y: 5, w: 2, h: 2 },
    { x: 4, y: 9, w: 2, h: 2 },
    { x: 10, y: 7, w: 4, h: 2 },
    { x: 10, y: 5, w: 2, h: 2 },
    { x: 10, y: 9, w: 2, h: 2 },
  ],
  'flip-v': [
    { x: 2, y: 7, w: 12, h: 2 },
    { x: 7, y: 2, w: 2, h: 4 },
    { x: 5, y: 4, w: 2, h: 2 },
    { x: 9, y: 4, w: 2, h: 2 },
    { x: 7, y: 10, w: 2, h: 4 },
    { x: 5, y: 10, w: 2, h: 2 },
    { x: 9, y: 10, w: 2, h: 2 },
  ],
  'rotate-cw': [
    { x: 4, y: 3, w: 8, h: 2 },
    { x: 10, y: 1, w: 2, h: 2 },
    { x: 12, y: 3, w: 2, h: 2 },
    { x: 10, y: 5, w: 2, h: 2 },
    { x: 2, y: 5, w: 2, h: 6 },
    { x: 4, y: 11, w: 8, h: 2 },
    { x: 12, y: 8, w: 2, h: 3 },
  ],
  'rotate-ccw': [
    { x: 4, y: 3, w: 8, h: 2 },
    { x: 4, y: 1, w: 2, h: 2 },
    { x: 2, y: 3, w: 2, h: 2 },
    { x: 4, y: 5, w: 2, h: 2 },
    { x: 12, y: 5, w: 2, h: 6 },
    { x: 4, y: 11, w: 8, h: 2 },
    { x: 2, y: 8, w: 2, h: 3 },
  ],
  glue: [
    { x: 2, y: 5, w: 5, h: 6 },
    { x: 9, y: 5, w: 5, h: 6 },
    { x: 7, y: 7, w: 2, h: 2 },
    { x: 7, y: 3, w: 2, h: 2 },
    { x: 7, y: 11, w: 2, h: 2 },
  ],
  silence: [
    { x: 1, y: 7, w: 4, h: 2 },
    { x: 11, y: 7, w: 4, h: 2 },
    { x: 6, y: 7, w: 4, h: 1 },
    { x: 6, y: 9, w: 4, h: 1 },
    { x: 6, y: 4, w: 1, h: 8 },
    { x: 9, y: 4, w: 1, h: 8 },
  ],
  dice: [
    { x: 2, y: 2, w: 12, h: 1 },
    { x: 2, y: 13, w: 12, h: 1 },
    { x: 2, y: 3, w: 1, h: 10 },
    { x: 13, y: 3, w: 1, h: 10 },
    { x: 5, y: 5, w: 2, h: 2 },
    { x: 9, y: 5, w: 2, h: 2 },
    { x: 7, y: 7, w: 2, h: 2 },
    { x: 5, y: 9, w: 2, h: 2 },
    { x: 9, y: 9, w: 2, h: 2 },
  ],
};

// Cutout overrides for crisp hollow shapes (e.g. alert, film, settings, lock, home)
const HOLLOW_RECTS: Partial<Record<PixelIconName, PixelRect[]>> = {
  alert: [
    { x: 7, y: 5, w: 2, h: 5 },
    { x: 7, y: 11, w: 2, h: 2 },
  ],
  film: [
    { x: 4, y: 4, w: 8, h: 3 },
    { x: 4, y: 9, w: 8, h: 3 },
  ],
  settings: [{ x: 6, y: 6, w: 4, h: 4 }],
  home: [{ x: 6, y: 10, w: 4, h: 4 }],
  save: [
    { x: 5, y: 3, w: 5, h: 3 },
    { x: 4, y: 9, w: 8, h: 4 },
  ],
};

interface PixelIconProps {
  name: PixelIconName;
  size?: 16 | 20;
  className?: string;
  title?: string;
}

export const PixelIcon: React.FC<PixelIconProps> = ({
  name,
  size = 16,
  className = '',
  title,
}) => {
  const rects = ICON_RECTS[name] ?? ICON_RECTS.file;
  const cutouts = HOLLOW_RECTS[name];

  if (cutouts) {
    const outer = rects.filter(
      (r) => !cutouts.some((c) => c.x === r.x && c.y === r.y && c.w === r.w && c.h === r.h)
    );
    const maskId = `pm-${name}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="currentColor"
        shapeRendering="crispEdges"
        aria-hidden={title ? undefined : true}
        className={`shrink-0 inline-block ${className}`}
      >
        {title && <title>{title}</title>}
        <mask id={maskId}>
          <rect x="0" y="0" width="16" height="16" fill="white" />
          {cutouts.map((c, idx) => (
            <rect key={idx} x={c.x} y={c.y} width={c.w ?? 1} height={c.h ?? 1} fill="black" />
          ))}
        </mask>
        <g mask={`url(#${maskId})`}>
          {outer.map((r, idx) => (
            <rect key={idx} x={r.x} y={r.y} width={r.w ?? 1} height={r.h ?? 1} />
          ))}
        </g>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden={title ? undefined : true}
      className={`shrink-0 inline-block ${className}`}
    >
      {title && <title>{title}</title>}
      {rects.map((r, idx) => (
        <rect key={idx} x={r.x} y={r.y} width={r.w ?? 1} height={r.h ?? 1} />
      ))}
    </svg>
  );
};
