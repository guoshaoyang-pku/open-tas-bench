import { HEADER_H, PANEL_W, PANEL_X, SH, SW, TOWER_KEYS } from "./config.mjs";
export const inRect = (r, x, y)=>x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
export const WAVE_BTN = {
    x: SW / 2 - 100,
    y: 8,
    w: 200,
    h: 36
};
export const PAUSE_BTN = {
    x: SW - 92,
    y: 9,
    w: 36,
    h: 32
};
export const MUTE_BTN = {
    x: SW - 48,
    y: 9,
    w: 36,
    h: 32
};
export const BTN_H = 90;
export const BTN_GAP = 4;
export const TOWER_BTNS = TOWER_KEYS.map((kind, i)=>({
        kind,
        r: {
            x: PANEL_X + 5,
            y: HEADER_H + BTN_GAP + i * (BTN_H + BTN_GAP),
            w: PANEL_W - 10,
            h: BTN_H
        }
    }));
export const OVERLAY_MAIN = {
    x: SW / 2 - 130,
    y: SH / 2 + 70,
    w: 260,
    h: 48
};
export const OVERLAY_SECOND = {
    x: SW / 2 - 130,
    y: SH / 2 + 128,
    w: 260,
    h: 40
};
export const FIELD = {
    x: 0,
    y: HEADER_H,
    w: PANEL_X,
    h: SH - HEADER_H
};
