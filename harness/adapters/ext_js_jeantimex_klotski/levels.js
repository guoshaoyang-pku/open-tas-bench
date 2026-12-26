"use strict";

const fs = require("fs");
const path = require("path");

const UPSTREAM_GAMES = JSON.parse(
  fs.readFileSync(path.join(__dirname, "vendor", "hrd-games.json"), "utf8")
);

const CURATED_SPECS = [
  {
    level_id: "hrd_01_heng_dao_li_ma",
    upstream_name: "横刀立马",
    english_name: "Heng Dao Li Ma (Classic)",
    difficulty: "hard",
    note: "Classic 5x4 Hua Rong Dao: 1x 2x2, 4x 2x1, 1x 1x2, 4x 1x1",
  },
  {
    level_id: "hrd_02_zhi_hui_ruo_ding",
    upstream_name: "指挥若定",
    english_name: "Zhi Hui Ruo Ding (Composed Command)",
    difficulty: "hard",
    note: "Lowered vertical flanks: 1x 2x2, 4x 2x1, 1x 1x2, 4x 1x1",
  },
  {
    level_id: "hrd_03_qi_tou_bing_jin",
    upstream_name: "齐头并进",
    english_name: "Qi Tou Bing Jin (Advance Abreast)",
    difficulty: "medium",
    note: "Four 1x1 pawns lined across row 2 blocking Cao Cao",
  },
  {
    level_id: "hrd_04_jin_zai_zhi_chi",
    upstream_name: "近在咫尺",
    english_name: "Jin Zai Zhi Chi (Within Reach)",
    difficulty: "hard",
    note: "2x2 starts at [3,2] right beside exit, tricky maneuver required",
  },
  {
    level_id: "hrd_05_xiao_yan_chu_chao",
    upstream_name: "小燕出巢",
    english_name: "Xiao Yan Chu Chao (Swallow Leaves Nest)",
    difficulty: "expert",
    note: "Horizontal-heavy layout (3x 1x2, 2x 2x1), long optimal path",
  },
  {
    level_id: "hrd_06_yong_chuang_wu_guan",
    upstream_name: "勇闯五关",
    english_name: "Yong Chuang Wu Guan (Brave Five Passes)",
    difficulty: "easy",
    note: "Five horizontal 1x2 bars stacked below Cao Cao (0x 2x1)",
  },
  {
    level_id: "hrd_07_si_mian_chu_ge",
    upstream_name: "四面楚歌",
    english_name: "Si Mian Chu Ge (Surrounded)",
    difficulty: "medium",
    note: "2x2 starts centered at [1,1], encircled on all sides",
  },
  {
    level_id: "hrd_08_zou_tou_wu_lu",
    upstream_name: "走投无路",
    english_name: "Zou Tou Wu Lu (No Way Out)",
    difficulty: "unsolvable",
    note: "5x vertical 2x1 pieces, 0x 1x2; famously unsolvable parity trap",
  },
];

function getCuratedLevels() {
  return CURATED_SPECS.map((spec) => {
    const found = UPSTREAM_GAMES.find((g) => g.name === spec.upstream_name);
    if (!found) {
      throw new Error(`Upstream puzzle not found: ${spec.upstream_name}`);
    }
    return {
      ...spec,
      boardSize: [5, 4],
      escapePoint: [3, 1],
      blocks: found.blocks.map((b) => ({
        shape: [b.shape[0], b.shape[1]],
        position: [b.position[0], b.position[1]],
        ...(b.directions ? { directions: b.directions.slice() } : {}),
      })),
    };
  });
}

module.exports = { getCuratedLevels };
