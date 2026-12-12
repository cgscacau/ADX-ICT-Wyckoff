// Dados do jogo: torres, inimigos, fases. Tudo declarativo, para criar conteúdo novo sem tocar na lógica.
export const TILE = 64;
export const COLS = 18;
export const ROWS = 9;

export type DmgType = 'physical' | 'lightning' | 'fire' | 'ice';
export type TowerId = 'sword' | 'thunder' | 'lotus' | 'cauldron' | 'array';
export type EnemyId = 'fox' | 'wolf' | 'jiangshi' | 'wraith' | 'boss';
export type Targeting = 'first' | 'strong' | 'weak';

export interface TowerLevel {
  cost: number; // custo de construção (nível 1) ou de upgrade (demais níveis)
  dmg: number;
  range: number; // em tiles
  cooldown: number; // segundos
  extra: number; // sword: -, thunder: saltos, lotus: lentidão, cauldron: raio splash (tiles), array: bônus de dano
}

export interface TowerDef {
  id: TowerId;
  name: string;
  persona: string; // quem é o personagem da torre (imortal/divindade)
  role: string; // função em 1-2 palavras
  glyph: string;
  color: number;
  kind: 'single' | 'chain' | 'aoe' | 'slow' | 'aura';
  dmgType: DmgType;
  desc: string;
  levels: TowerLevel[];
}

export const TOWERS: Record<TowerId, TowerDef> = {
  sword: {
    id: 'sword', name: 'Espada Voadora', persona: 'Imortal da Espada', role: 'Alvo único', glyph: '劍', color: 0x7fd6ff, kind: 'single', dmgType: 'physical',
    desc: 'Imortal da espada (剑仙): comanda espadas de qi que perseguem um alvo. Rápido e barato; fraco contra espectros.',
    levels: [
      { cost: 60, dmg: 12, range: 2.8, cooldown: 0.45, extra: 0 },
      { cost: 70, dmg: 20, range: 3.0, cooldown: 0.40, extra: 0 },
      { cost: 110, dmg: 34, range: 3.3, cooldown: 0.35, extra: 0 },
    ],
  },
  thunder: {
    id: 'thunder', name: 'Talismã do Trovão', persona: 'Duque do Trovão', role: 'Raio em cadeia', glyph: '雷', color: 0xffe066, kind: 'chain', dmgType: 'lightning',
    desc: 'Divindade do trovão (雷公): tambores e martelo lançam raios que saltam entre inimigos. Ótimo contra hordas e espectros.',
    levels: [
      { cost: 100, dmg: 20, range: 2.6, cooldown: 1.0, extra: 3 },
      { cost: 120, dmg: 32, range: 2.8, cooldown: 1.0, extra: 4 },
      { cost: 180, dmg: 50, range: 3.0, cooldown: 0.9, extra: 5 },
    ],
  },
  lotus: {
    id: 'lotus', name: 'Lótus de Gelo', persona: 'Fada do Lótus Gélido', role: 'Lentidão em área', glyph: '蓮', color: 0xb388ff, kind: 'slow', dmgType: 'ice',
    desc: 'Fada do gelo sobre um lótus: pulso gélido que reduz a velocidade de todos no alcance.',
    levels: [
      { cost: 80, dmg: 4, range: 2.3, cooldown: 1.2, extra: 0.35 },
      { cost: 90, dmg: 8, range: 2.5, cooldown: 1.1, extra: 0.45 },
      { cost: 140, dmg: 14, range: 2.8, cooldown: 1.0, extra: 0.55 },
    ],
  },
  cauldron: {
    id: 'cauldron', name: 'Caldeirão Celestial', persona: 'Sábio da Fornalha', role: 'Fogo em área', glyph: '爐', color: 0xff7043, kind: 'aoe', dmgType: 'fire',
    desc: 'Alquimista imortal: seu caldeirão celeste lança fogo divino em área. Devastador contra jiangshi.',
    levels: [
      { cost: 140, dmg: 38, range: 3.0, cooldown: 1.7, extra: 1.0 },
      { cost: 150, dmg: 62, range: 3.2, cooldown: 1.6, extra: 1.15 },
      { cost: 220, dmg: 100, range: 3.4, cooldown: 1.5, extra: 1.3 },
    ],
  },
  array: {
    id: 'array', name: 'Formação de Qi', persona: 'Mestre das Formações', role: 'Aura de dano', glyph: '陣', color: 0x69f0ae, kind: 'aura', dmgType: 'physical',
    desc: 'Sábio em meditação: não ataca, mas sua formação de qi amplifica o dano das torres próximas.',
    levels: [
      { cost: 120, dmg: 0, range: 2.0, cooldown: 1, extra: 0.2 },
      { cost: 100, dmg: 0, range: 2.3, cooldown: 1, extra: 0.3 },
      { cost: 160, dmg: 0, range: 2.6, cooldown: 1, extra: 0.45 },
    ],
  },
};
export const TOWER_ORDER: TowerId[] = ['sword', 'thunder', 'lotus', 'cauldron', 'array'];

export interface EnemyDef {
  id: EnemyId; name: string; hp: number; speed: number; // tiles/s
  armor: number; reward: number; leak: number; radius: number; color: number;
  resist: Partial<Record<DmgType, number>>; // multiplicador de dano recebido
  slowResist: number; // 0..1
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  fox: { id: 'fox', name: 'Raposa Espiritual', hp: 38, speed: 2.0, armor: 0, reward: 4, leak: 1, radius: 11, color: 0xffab40, resist: {}, slowResist: 0 },
  wolf: { id: 'wolf', name: 'Lobo Demoníaco', hp: 85, speed: 1.25, armor: 0, reward: 6, leak: 1, radius: 14, color: 0xb0bec5, resist: {}, slowResist: 0 },
  jiangshi: { id: 'jiangshi', name: 'Jiangshi', hp: 210, speed: 0.8, armor: 3, reward: 12, leak: 2, radius: 15, color: 0x66bb6a, resist: { fire: 1.5 }, slowResist: 0 },
  wraith: { id: 'wraith', name: 'Espectro', hp: 130, speed: 1.4, armor: 0, reward: 10, leak: 2, radius: 13, color: 0x9575cd, resist: { physical: 0.4 }, slowResist: 0 },
  boss: { id: 'boss', name: 'Senhor Demônio', hp: 1800, speed: 0.6, armor: 4, reward: 120, leak: 6, radius: 24, color: 0xe53935, resist: {}, slowResist: 0.5 },
};

export type WaveGroup = [enemy: EnemyId, count: number, gap: number, delay?: number];
export type Wave = WaveGroup[];

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  waypoints: [number, number][]; // coordenadas em tiles; pode começar/terminar fora da grade
  startMoney: number;
  lives: number;
  hpScale: number; // multiplicador de vida da fase
  waves: Wave[];
  decorSeed: number;
  theme: { ground: number; ground2: number; path: number; accent: number };
}

const w = (...g: WaveGroup[]): Wave => g;

export const LEVELS: LevelDef[] = [
  {
    id: 1, name: 'Montanha Qingyun', subtitle: 'As portas da seita', decorSeed: 11,
    waypoints: [[-1, 2], [3, 2], [3, 6], [8, 6], [8, 2], [13, 2], [13, 6], [18, 6]],
    startMoney: 230, lives: 20, hpScale: 1.0,
    theme: { ground: 0x1d3a2f, ground2: 0x214536, path: 0x8d7b5a, accent: 0x7fd6ff },
    waves: [
      w(['fox', 6, 0.9]),
      w(['fox', 8, 0.7], ['wolf', 2, 1.2, 6]),
      w(['wolf', 6, 1.0]),
      w(['fox', 10, 0.5], ['wolf', 4, 1.0, 5]),
      w(['wolf', 8, 0.9], ['jiangshi', 1, 1, 8]),
      w(['jiangshi', 3, 1.8], ['fox', 10, 0.5, 4]),
      w(['wolf', 10, 0.7], ['jiangshi', 3, 1.5, 6]),
      w(['fox', 16, 0.35], ['jiangshi', 4, 1.4, 4]),
      w(['wolf', 12, 0.6], ['jiangshi', 5, 1.3, 5]),
      w(['boss', 1, 1], ['wolf', 10, 0.8, 6], ['fox', 12, 0.4, 14]),
    ],
  },
  {
    id: 2, name: 'Vale das Névoas', subtitle: 'Fantasmas na bruma', decorSeed: 23,
    waypoints: [[-1, 1], [15, 1], [15, 4], [2, 4], [2, 7], [18, 7]],
    startMoney: 340, lives: 20, hpScale: 1.05,
    theme: { ground: 0x26304a, ground2: 0x2b3654, path: 0x6d7a8f, accent: 0xb388ff },
    waves: [
      w(['wolf', 6, 1.0]),
      w(['wraith', 4, 1.2], ['fox', 8, 0.5, 5]),
      w(['wraith', 6, 1.0]),
      w(['jiangshi', 3, 1.8], ['wraith', 4, 1.0, 5]),
      w(['fox', 18, 0.3], ['wraith', 6, 0.9, 5]),
      w(['wraith', 10, 0.7], ['jiangshi', 3, 1.5, 7]),
      w(['wolf', 12, 0.6], ['wraith', 8, 0.8, 4], ['jiangshi', 3, 1.4, 10]),
      w(['jiangshi', 8, 1.2], ['wraith', 8, 0.7, 6]),
      w(['wraith', 14, 0.5], ['wolf', 10, 0.6, 5]),
      w(['boss', 1, 1], ['wraith', 8, 0.8, 5]),
      w(['wraith', 16, 0.45], ['jiangshi', 8, 1.0, 5]),
      w(['boss', 2, 6], ['wraith', 14, 0.5, 5], ['fox', 20, 0.3, 12]),
    ],
  },
  {
    id: 3, name: 'Pico do Trovão', subtitle: 'A tribulação final', decorSeed: 37,
    waypoints: [[3, -1], [3, 7], [7, 7], [7, 1], [11, 1], [11, 7], [15, 7], [15, -1]],
    startMoney: 400, lives: 20, hpScale: 1.2,
    theme: { ground: 0x3b2a2a, ground2: 0x463232, path: 0x9a8566, accent: 0xffe066 },
    waves: [
      w(['wolf', 8, 0.8], ['fox', 8, 0.5, 5]),
      w(['jiangshi', 4, 1.5], ['wolf', 6, 0.8, 4]),
      w(['wraith', 8, 0.8], ['fox', 12, 0.4, 6]),
      w(['jiangshi', 6, 1.3], ['wraith', 6, 0.9, 6]),
      w(['fox', 24, 0.25], ['wolf', 10, 0.6, 4]),
      w(['boss', 1, 1], ['jiangshi', 4, 1.4, 6]),
      w(['wraith', 14, 0.55], ['jiangshi', 6, 1.2, 5]),
      w(['wolf', 16, 0.5], ['wraith', 10, 0.6, 5], ['jiangshi', 6, 1.2, 10]),
      w(['jiangshi', 12, 0.9], ['fox', 20, 0.3, 6]),
      w(['boss', 2, 5], ['wraith', 12, 0.6, 6]),
      w(['wraith', 20, 0.4], ['wolf', 16, 0.5, 4], ['jiangshi', 8, 1.0, 9]),
      w(['jiangshi', 14, 0.8], ['wraith', 14, 0.5, 6]),
      w(['fox', 30, 0.2], ['wolf', 20, 0.4, 4], ['wraith', 12, 0.5, 9]),
      w(['boss', 3, 5], ['jiangshi', 10, 1.0, 5], ['wraith', 16, 0.45, 10]),
    ],
  },
];
