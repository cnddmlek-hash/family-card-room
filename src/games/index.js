// 놀이방 fcr-v11 · 25종
import race from './race.js';
import travel from './travel.js';
import flick from './flick.js';
import yacht from './yacht.js';
import croc from './croc.js';
import pool from './pool.js';
import gostop from './gostop.js';
import seotda from './seotda.js';
import onecard from './onecard.js';
import oldmaid from './oldmaid.js';
import blackjack from './blackjack.js';
import highlow from './highlow.js';
import holdem from './holdem.js';
import indianpoker from './indianpoker.js';
import memory from './memory.js';
import hula from './hula.js';
import sevenpoker from './sevenpoker.js';
import omok from './omok.js';
import ataxx from './ataxx.js';
import minesweeper from './minesweeper.js';
import connect4 from './connect4.js';
import liar from './liar.js';
import chosung from './chosung.js';
import drawquiz from './drawquiz.js';
import yutnori from './yutnori.js';

// 로비 카테고리 칩 (이 순서대로 표시)
export const GAME_CATS = ['화투', '트럼프', '보드·퍼즐', '파티·퀴즈'];

export const GAMES = [
  gostop, seotda, onecard, oldmaid, blackjack, highlow, holdem, indianpoker,
  memory, hula, sevenpoker, omok, ataxx,
  minesweeper, connect4, liar, chosung, drawquiz, yutnori,
  race, travel, flick, yacht, croc, pool,
];

// 기존 13게임 카테고리 (신규 게임은 각 모듈에 cat 필드가 이미 있다)
const CAT_BY_ID = {
  gostop: '화투', seotda: '화투',
  onecard: '트럼프', oldmaid: '트럼프', blackjack: '트럼프', highlow: '트럼프',
  holdem: '트럼프', indianpoker: '트럼프', hula: '트럼프', sevenpoker: '트럼프',
  memory: '보드·퍼즐', omok: '보드·퍼즐', ataxx: '보드·퍼즐',
};
for (const g of GAMES) if (!g.cat) g.cat = CAT_BY_ID[g.id] || '보드·퍼즐';

export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));
