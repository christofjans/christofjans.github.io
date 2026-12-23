"use strict";

// Original poster masks. No draws from the shared city RNG.
const posterCampaigns = [
  "NYAN 麺屋ねこ", "BOBA 月うさぎ", "KITSU 電脳狐", "PENGO 宇宙便",
  "MOMO 桃もち", "KUMA 熊珈琲", "PUFF 雲の子", "TAMA 星たまご",
  "ROLL 回転寿司", "ZEST 柑橘水", "DRIP 夜珈琲", "FROST 氷菓", "KUSHI 串焼き",
  "IRIS 人工視覚", "NODE 神経回路", "PULSE 心臓工学", "BYTE 記憶素子", "ECHO 音響研究",
  "PRISM 光彩", "SOLE 高速靴", "MIST 香水", "RUBY 宝石店",
  "VINYL 深夜放送", "RUSH 遊戯場", "REEL 映画館", "BASS 地下音楽",
  "AERO 空港線", "RAIL 新特急", "LUNA 月旅行",
  "FORGE 重工業", "PEAK 山岳開発", "CUBE 都市建設",
];

// The first four groups are painted in this order using the city sequence.
// Campaigns follow the storefronts and share the poster rotation.
const VARIANTS = 16;
const Atlas = Object.freeze({
  VERTICAL_SIGN: 0,
  BANNER: VARIANTS,
  POSTER: 2 * VARIANTS,
  STOREFRONT: 3 * VARIANTS,
  CAMPAIGN: 4 * VARIANTS,
  FOREST: 4 * VARIANTS + posterCampaigns.length,
  POSTER_COUNT: VARIANTS + posterCampaigns.length,
});
