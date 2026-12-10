import type { Palette } from './core/mapping';

export type { Palette };

export const violetLime = [
  '#1C1C1C', '#242236', '#2B2656', '#393184', '#473EAD', '#544FC8', '#5D76D8', '#6CA0D3', '#6BACAC', '#609972',
  '#558034', '#4B761B', '#597D22', '#6B9040', '#82B078', '#9DD1BD', '#B1E7E7', '#C3E3CD', '#DECC86', '#F2BF57',
] as const;

export const prism = [
  '#1B1B1B', '#223019', '#2B421E', '#3A6422', '#457E28', '#566829', '#82672A', '#A86131', '#C35945', '#DE5547', '#CB5F6D',
  '#B170A0', '#A180CD', '#857BE9', '#8D99F7', '#9BB9FA', '#A5D0FC', '#A4E6F7', '#80DEE6', '#5ACED7', '#3BC2CD',
] as const;

export const spectrum = [
  '#1C1C1C', '#2F2224', '#562B2D', '#7A322D', '#9B3F2E', '#C25231', '#AA6F32', '#6F9544',
  '#24B768', '#1FA99B', '#2597C2', '#3D92EE', '#65B8F3', '#86DAF8', '#A0F6FD',
] as const;

export const logoCyan = ['#1E1E1C', '#3A3620', '#8E6459', '#A989BF', '#A7C6E5', '#95DEF1', '#39C1C9'] as const;

export const roseChrome = ['#1B1B1B', '#2A2321', '#795252', '#B98A65', '#E58D6E', '#EC8195', '#FE71AA', '#979644', '#6F9608'] as const;

export const rainbowRing = ['#262121', '#6B3A39', '#A04F48', '#948655', '#4CBC6D', '#33A6B8', '#5497F0', '#75B9F9'] as const;

export const coralRings = ['#1F1F1F', '#3A2928', '#713B3A', '#AC5F56', '#A67559', '#7B8E52', '#48C95E', '#01CF79'] as const;

export const oliveCoral = ['#1F1F1F', '#303524', '#4C5E2D', '#767735', '#A07641', '#E17364', '#EE7889'] as const;

export const lavenderRings = ['#1C1C1C', '#2C2945', '#3D3376', '#5045A5', '#6574CC', '#7495E6', '#7EB4DC'] as const;

export const violetSage = ['#1F1E20', '#2B2B39', '#4A4F78', '#7676A5', '#9D9BD8', '#85A798', '#93B995'] as const;

export const indigoDawn = ['#1C1B21', '#403193', '#5147A2', '#666BC2', '#7D9EE2', '#9AC7F0', '#D0EBEE', '#E1D9A7', '#F1C872'] as const;

export const ribbonPrism = ['#21211F', '#3B4126', '#597326', '#867B3B', '#E87B89', '#B98BD4', '#9EAAF8', '#C6E3F7', '#CEF4FC', '#5FC8CE'] as const;

export const catppuccinMocha = ['#1E1E2E', '#313244', '#585B70', '#CBA6F7', '#F5C2E7', '#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89DCEB'] as const;

export const catppuccinLatte = ['#EFF1F5', '#CCD0DA', '#ACB0BE', '#7287FD', '#8839EF', '#EA76CB', '#D20F39', '#FE640B', '#DF8E1D', '#40A02B', '#179299', '#04A5E5'] as const;
export const dracula = ['#282A36', '#44475A', '#6272A4', '#BD93F9', '#FF79C6', '#FF5555', '#FFB86C', '#F1FA8C', '#50FA7B', '#8BE9FD', '#F8F8F2'] as const;
export const nord = ['#2E3440', '#3B4252', '#4C566A', '#5E81AC', '#81A1C1', '#B48EAD', '#BF616A', '#D08770', '#EBCB8B', '#A3BE8C', '#8FBCBB', '#88C0D0', '#ECEFF4'] as const;
export const gruvbox = ['#282828', '#3C3836', '#458588', '#B16286', '#CC241D', '#FB4934', '#FE8019', '#FABD2F', '#B8BB26', '#8EC07C', '#83A598', '#EBDBB2'] as const;
export const tokyoNight = ['#1A1B26', '#24283B', '#565F89', '#9D7CD8', '#BB9AF7', '#F7768E', '#FF9E64', '#E0AF68', '#9ECE6A', '#73DACA', '#7DCFFF', '#C0CAF5'] as const;
export const rosePine = ['#191724', '#26233A', '#6E6A86', '#31748F', '#C4A7E7', '#EB6F92', '#F6C177', '#EBBCBA', '#9CCFD8', '#E0DEF4'] as const;

export type PaletteName =
  | 'violetLime'
  | 'prism'
  | 'spectrum'
  | 'logoCyan'
  | 'roseChrome'
  | 'rainbowRing'
  | 'coralRings'
  | 'oliveCoral'
  | 'lavenderRings'
  | 'violetSage'
  | 'indigoDawn'
  | 'ribbonPrism'
  | 'catppuccinMocha'
  | 'catppuccinLatte'
  | 'dracula'
  | 'nord'
  | 'gruvbox'
  | 'tokyoNight'
  | 'rosePine';

export const palettes: Record<PaletteName, Palette> = {
  violetLime,
  prism,
  spectrum,
  logoCyan,
  roseChrome,
  rainbowRing,
  coralRings,
  oliveCoral,
  lavenderRings,
  violetSage,
  indigoDawn,
  ribbonPrism,
  catppuccinMocha,
  catppuccinLatte,
  dracula,
  nord,
  gruvbox,
  tokyoNight,
  rosePine,
};

export const wrappedAccents = { lavender: '#9796F5', lime: '#C7EA67', coral: '#F08884' } as const;
