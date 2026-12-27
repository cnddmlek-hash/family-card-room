// 게임 등록표
import gostop from './gostop.js';
import seotda from './seotda.js';
import onecard from './onecard.js';
import oldmaid from './oldmaid.js';
import blackjack from './blackjack.js';
import highlow from './highlow.js';
import holdem from './holdem.js';
import indianpoker from './indianpoker.js';
import memory from './memory.js';

export const GAMES = [gostop, seotda, onecard, oldmaid, blackjack, highlow, holdem, indianpoker, memory];
export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));
