// 게임 등록표 — 가족 카드방 13가지 게임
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

export const GAMES = [gostop, seotda, onecard, oldmaid, blackjack, highlow, holdem, indianpoker, memory, hula, sevenpoker, omok, ataxx];
export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));
