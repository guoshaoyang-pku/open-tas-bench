// Transpiled from upstream src/shogi.ts (na2hiro/Shogi.js, MIT, commit 22aaeb859d8a)
/** @license
 * Shogi.js
 * Copyright (c) 2014 na2hiro (https://github.com/na2hiro)
 * This software is released under the MIT License.
 * http://opensource.org/licenses/mit-license.php
 */
import Color from "./Color.mjs";
import {getMoveDefinitions} from "./moveDefinitions.mjs";
import Piece from "./Piece.mjs";
import {fromPreset, fromSfen, toCSA, toSfen} from "./Serialization.mjs";

/**
 * 将棋盤を管理するクラス
 */
export class Shogi {
            static getIllegalUnpromotedRow(kind      ) {
        switch (kind) {
            case "FU":
            case "KY":
                return 1;
            case "KE":
                return 2;
            default:
                return 0;
        }
    }

    /**
     * 手番の相手側から数えた段数
     */
            static getRowToOppositeEnd(y        , color       ) {
        return color === Color.Black ? y : 10 - y;
    }

    /**
     * 盤面
     */
           board           ;
    /**
     * 持ち駒
     */
           hands           ;
    /**
     * 次の手番
     */
           turn       ;
    /**
     * 編集モードかどうか
     */
           flagEditMode         ;
    constructor(setting               ) {
        this.initialize(setting);
    }

    /**
     * 盤面を初期化する
     * @param {ISettingType} setting 初期局面(なければ平手)
     */
           initialize(setting               = {preset: "HIRATE"})       {
        fromPreset(this, setting);
        this.flagEditMode = false;
    }

    /**
     * SFENによる盤面表現の文字列で盤面を初期化する
     * @param {string} sfen
     */
           initializeFromSFENString(sfen        )       {
        fromSfen(this, sfen);
    }

    /**
     * CSAによる盤面表現の文字列を返す
     * @returns {string}
     */
           toCSAString()         {
        return toCSA(this);
    }

    /**
     * SFENによる盤面表現の文字列を返す
     * @param {number} moveCount
     * @returns {string}
     */
           toSFENString(moveCount = 1)         {
        return toSfen(this, moveCount);
    }

    /**
     * 編集モード切り替え
     * * 通常モード：移動時に手番と移動可能かどうかチェックし，移動可能範囲は手番側のみ返す．
     * * 編集モード：移動時に手番や移動可能かはチェックせず，移動可能範囲は両者とも返す．
     */
           editMode(flag         )       {
        this.flagEditMode = flag;
    }

    /**
     * (fromx, fromy)から(tox, toy)へ移動し，promoteなら成り，駒を取っていれば持ち駒に加える．．
     */
           move(fromx        , fromy        , tox        , toy        , promote = false)       {
        const piece = this.get(fromx, fromy);
        if (piece == null) {
            throw new Error("no piece found at " + fromx + ", " + fromy);
        }
        this.checkTurn(piece.color);
        if (!this.flagEditMode) {
            if (
                !this.getMovesFrom(fromx, fromy).some((move) => {
                    return move.to.x === tox && move.to.y === toy;
                })
            ) {
                throw new Error(
                    "cannot move from " + fromx + ", " + fromy + " to " + tox + ", " + toy
                );
            }
        }
        if (this.get(tox, toy) != null) {
            this.capture(tox, toy);
        }
        // 行き所のない駒
        const deadEnd =
            Shogi.getIllegalUnpromotedRow(piece.kind) >=
            Shogi.getRowToOppositeEnd(toy, piece.color);
        if (promote || deadEnd) {
            piece.promote();
        }
        this.set(tox, toy, piece);
        this.set(fromx, fromy, null);
        this.nextTurn();
    }

    /**
     * moveの逆を行う．つまり(tox, toy)から(fromx, fromy)へ移動し，駒を取っていたら戻し，promoteなら成りを戻す．
     */
           unmove(
        fromx        ,
        fromy        ,
        tox        ,
        toy        ,
        promote = false,
        capture       
    )       {
        const piece = this.get(tox, toy);
        if (piece == null) {
            throw new Error("no piece found at " + tox + ", " + toy);
        }
        this.checkTurn(Piece.oppositeColor(piece.color));
        let captured       ;
        if (capture) {
            captured = this.popFromHand(Piece.unpromote(capture), piece.color);
            captured.inverse();
        }
        const editMode = this.flagEditMode;
        this.editMode(true);
        this.move(tox, toy, fromx, fromy);
        if (promote) {
            piece.unpromote();
        }
        if (capture) {
            if (Piece.isPromoted(capture)) {
                captured.promote();
            }
            this.set(tox, toy, captured);
        }
        this.editMode(editMode);
        this.prevTurn();
    }

    /**
     * (tox, toy)へcolorの持ち駒のkindを打つ．
     */
           drop(tox        , toy        , kind      , color        = this.turn)       {
        this.checkTurn(color);
        if (this.get(tox, toy) != null) {
            throw new Error("there is a piece at " + tox + ", " + toy);
        }
        if (
            !this.getDropsBy(color).some((move       ) => {
                return move.to.x === tox && move.to.y === toy && move.kind === kind;
            })
        ) {
            throw new Error("Cannot move");
        }
        const piece = this.popFromHand(kind, color);
        this.set(tox, toy, piece);
        this.nextTurn();
    }

    /**
     * dropの逆を行う，つまり(tox, toy)の駒を駒台に戻す．
     */
           undrop(tox        , toy        )       {
        const piece = this.get(tox, toy);
        if (piece == null) {
            throw new Error("there is no piece at " + tox + ", " + toy);
        }
        this.checkTurn(Piece.oppositeColor(piece.color));
        this.pushToHand(piece);
        this.set(tox, toy, null);
        this.prevTurn();
    }

    /**
     * (x, y)の駒の移動可能な動きをすべて得る
     * 盤外，自分の駒取りは除外．二歩，王手放置などはチェックせず．
     */
           getMovesFrom(x        , y        )          {
        // 盤外かもしれない(x, y)にcolorの駒が移動しても問題がないか
        const legal = function (x        , y        , color       ) {
            if (x < 1 || 9 < x || y < 1 || 9 < y) {
                return false;
            }
            const piece = this.get(x, y);
            return piece == null || piece.color !== color;
        }.bind(this);
        const shouldStop = function (x        , y        , color       ) {
            const piece = this.get(x, y);
            return piece != null && piece.color !== color;
        }.bind(this);
        const piece = this.get(x, y);
        if (piece == null) {
            return [];
        }
        const moveDef = getMoveDefinitions(piece.kind);
        const ret = [];
        const from = {x, y};
        const unit = piece.color === Color.Black ? 1 : -1;
        if (moveDef.just) {
            for (const def of moveDef.just) {
                const to = {x: from.x + def[0] * unit, y: from.y + def[1] * unit};
                if (legal(to.x, to.y, piece.color)) {
                    ret.push({from, to});
                }
            }
        }
        if (moveDef.fly) {
            for (const def of moveDef.fly) {
                const to = {x: from.x + def[0] * unit, y: from.y + def[1] * unit};
                while (legal(to.x, to.y, piece.color)) {
                    ret.push({from, to: {x: to.x, y: to.y}});
                    if (shouldStop(to.x, to.y, piece.color)) {
                        break;
                    }
                    to.x += def[0] * unit;
                    to.y += def[1] * unit;
                }
            }
        }
        return ret;
    }

    /**
     * colorが打てる動きを全て得る
     */
           getDropsBy(color       )          {
        const ret = [];
        const places                                = [];
        const fuExistsArray = [];
        for (let i = 1; i <= 9; i++) {
            let fuExists = false;
            for (let j = 1; j <= 9; j++) {
                const piece = this.get(i, j);
                if (piece == null) {
                    places.push({x: i, y: j});
                } else if (piece.color === color && piece.kind === "FU") {
                    fuExists = true;
                }
            }
            fuExistsArray.push(fuExists);
        }
        const done                             = {};
        for (const hand of this.hands[color]) {
            const kind = hand.kind;
            if (done[kind]) {
                continue;
            }
            done[kind] = true;
            const illegalUnpromotedRow = Shogi.getIllegalUnpromotedRow(kind);
            for (const place of places) {
                if (kind === "FU" && fuExistsArray[place.x - 1]) {
                    continue; // 二歩
                }
                if (illegalUnpromotedRow >= Shogi.getRowToOppositeEnd(place.y, color)) {
                    continue; // 行き所のない駒
                }
                ret.push({to: place, color, kind});
            }
        }
        return ret;
    }

    /**
     * (x, y)に行けるcolor側のkindの駒の動きを得る
     */
           getMovesTo(x        , y        , kind      , color        = this.turn)          {
        const to = {x, y};
        const ret = [];
        for (let i = 1; i <= 9; i++) {
            for (let j = 1; j <= 9; j++) {
                const piece = this.get(i, j);
                if (!piece || piece.kind !== kind || piece.color !== color) {
                    continue;
                }
                const moves = this.getMovesFrom(i, j);
                if (moves.some((move) => move.to.x === x && move.to.y === y)) {
                    ret.push({from: {x: i, y: j}, to});
                }
            }
        }
        return ret;
    }

    /**
     * (x, y)の駒を得る
     */
           get(x        , y        )        {
        return this.board[x - 1][y - 1];
    }

    /**
     * keyを種類，valueを枚数とするオブジェクトとして持ち駒の枚数一覧を返す．
     */
           getHandsSummary(color       )              {
        const ret              = {
            FU: 0,
            KY: 0,
            KE: 0,
            GI: 0,
            KI: 0,
            KA: 0,
            HI: 0,
        };
        for (const hand of this.hands[color]) {
            ret[hand.kind]++;
        }
        return ret;
    }

    // 以下editModeでの関数

    /**
     * (x, y)の駒を取ってcolorの持ち駒に加える
     */
           captureByColor(x        , y        , color       )       {
        if (!this.flagEditMode) {
            throw new Error("cannot edit board without editMode");
        }
        const piece = this.get(x, y);
        this.set(x, y, null);
        piece.unpromote();
        if (piece.color !== color) {
            piece.inverse();
        }
        this.pushToHand(piece);
    }

    /**
     * (x, y)の駒をフリップする(先手→先手成→後手→後手成→)
     * 成功したらtrueを返す
     */
           flip(x        , y        )          {
        if (!this.flagEditMode) {
            throw new Error("cannot edit board without editMode");
        }
        const piece = this.get(x, y);
        if (!piece) {
            return false;
        }
        if (Piece.isPromoted(piece.kind)) {
            piece.unpromote();
            piece.inverse();
        } else if (Piece.canPromote(piece.kind)) {
            piece.promote();
        } else {
            piece.inverse();
        }
        return true;
    }

    /**
     * 手番を設定する
     */
           setTurn(color       )       {
        if (!this.flagEditMode) {
            throw new Error("cannot set turn without editMode");
        }
        this.turn = color;
    }

    // 以下private method

    /**
     * (x, y)に駒を置く
     */
            set(x        , y        , piece       )       {
        this.board[x - 1][y - 1] = piece;
    }

    /**
     * (x, y)の駒を取って反対側の持ち駒に加える
     */
            capture(x        , y        )       {
        const piece = this.get(x, y);
        this.set(x, y, null);
        piece.unpromote();
        piece.inverse();
        this.pushToHand(piece);
    }

    /**
     * 駒pieceを持ち駒に加える
     */
            pushToHand(piece       )       {
        this.hands[piece.color].push(piece);
    }

    /**
     * color側のkindの駒を取って返す
     */
            popFromHand(kind      , color       )        {
        const hand = this.hands[color];
        for (let i = 0; i < hand.length; i++) {
            if (hand[i].kind !== kind) {
                continue;
            }
            const piece = hand[i];
            hand.splice(i, 1); // remove at i
            return piece;
        }
        throw new Error(color + " has no " + kind);
    }

    /**
     * 次の手番に行く
     */
            nextTurn()       {
        if (this.flagEditMode) {
            return;
        }
        this.turn = this.turn === Color.Black ? Color.White : Color.Black;
    }

    /**
     * 前の手番に行く
     */
            prevTurn()       {
        if (this.flagEditMode) {
            return;
        }
        this.nextTurn();
    }

    /**
     * colorの手番で問題ないか確認する．編集モードならok．
     */
            checkTurn(color       )       {
        if (!this.flagEditMode && color !== this.turn) {
            throw new Error("cannot move opposite piece");
        }
    }
}

                    
                                                                                 
  

                               
                   
            
                     
                                                          
                             
      
 

                        
                                  
                               
                
                  
 

export {Color, Piece};
