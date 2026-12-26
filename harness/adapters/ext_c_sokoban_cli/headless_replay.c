#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>

/* Pull in headless keyboard shim BEFORE upstream src/move.h */
#include "shim/keyboard.h"
#include "lib/types.h"
#include "src/logic.h"
#include "src/move.h"

static Map load_map_safe(const char *filename) {
    Map map = {0};
    FILE *fp = fopen(filename, "r");
    if (!fp) {
        fprintf(stderr, "error: cannot open map %s\n", filename);
        exit(2);
    }
    char buf[512];
    int cap = 0;
    while (fgets(buf, sizeof(buf), fp)) {
        size_t len = strlen(buf);
        while (len > 0 && (buf[len - 1] == '\n' || buf[len - 1] == '\r')) {
            buf[--len] = '\0';
        }
        if (len == 0) continue;
        if ((int)len > map.width) map.width = (int)len;
        if (map.height == cap) {
            cap = cap ? cap * 2 : 32;
            map.field = (char **)realloc(map.field, (size_t)cap * sizeof(char *));
        }
        map.field[map.height] = (char *)calloc(len + 1, sizeof(char));
        memcpy(map.field[map.height], buf, len);
        map.height++;
    }
    fclose(fp);

    /* Pad shorter rows to uniform width and replace '.' with ' ' like upstream parse_file_map */
    for (int y = 0; y < map.height; y++) {
        size_t cur = strlen(map.field[y]);
        if ((int)cur < map.width) {
            char *row = (char *)calloc((size_t)map.width + 1, sizeof(char));
            memcpy(row, map.field[y], cur);
            for (int x = (int)cur; x < map.width; x++) row[x] = ' ';
            free(map.field[y]);
            map.field[y] = row;
        }
        for (int x = 0; x < map.width; x++) {
            if (map.field[y][x] == '.') map.field[y][x] = ' ';
        }
    }
    return map;
}

static int cmp_box_pos(const void *a, const void *b) {
    const int *pa = (const int *)a;
    const int *pb = (const int *)b;
    if (pa[1] != pb[1]) return pa[1] - pb[1];
    return pa[0] - pb[0];
}

int main(int argc, char **argv) {
    if (argc < 3) {
        fprintf(stderr, "usage: %s <map_file> <actions_string>\n", argv[0]);
        return 1;
    }
    const char *map_path = argv[1];
    const char *actions = argv[2];

    srand(0);
    Map map = load_map_safe(map_path);
    Object character = {0};
    Boxes boxes = {0};
    Goals goals = {0};
    GameState gs = {0};
    gs.current_map = map;
    gs.character = &character;
    gs.boxes = &boxes;
    gs.goals = &goals;
    gs.running = true;
    gs.win = false;
    gs.time = 0;

    /* Initialize character (1-indexed coords matching upstream src/setting.h) */
    bool found_player = false;
    for (int y = 0; y < gs.current_map.height && !found_player; y++) {
        for (int x = 0; x < gs.current_map.width; x++) {
            if (gs.current_map.field[y][x] == DOLL) {
                character.x = x + 1;
                character.y = y + 1;
                character.sx = character.x;
                character.sy = character.y;
                character.body = DOLL;
                character.redraw = true;
                gs.current_map.field[y][x] = ' ';
                found_player = true;
                break;
            }
        }
    }

    /* Count and initialize boxes */
    int nboxes = 0;
    for (int y = 0; y < gs.current_map.height; y++) {
        for (int x = 0; x < gs.current_map.width; x++) {
            if (gs.current_map.field[y][x] == BOX) nboxes++;
        }
    }
    boxes.lenght = nboxes;
    boxes.list = (Box *)calloc((size_t)(nboxes > 0 ? nboxes : 1), sizeof(Box));
    int bi = 0;
    for (int y = 0; y < gs.current_map.height; y++) {
        for (int x = 0; x < gs.current_map.width; x++) {
            if (gs.current_map.field[y][x] == BOX) {
                boxes.list[bi].x = x + 1;
                boxes.list[bi].y = y + 1;
                boxes.list[bi].id = bi + 1;
                boxes.list[bi].body = BOX;
                boxes.list[bi].enable = false;
                boxes.list[bi].redraw = true;
                gs.current_map.field[y][x] = ' ';
                bi++;
            }
        }
    }

    /* Count and initialize goals */
    int ngoals = 0;
    for (int y = 0; y < gs.current_map.height; y++) {
        for (int x = 0; x < gs.current_map.width; x++) {
            if (gs.current_map.field[y][x] == TARGET) ngoals++;
        }
    }
    goals.lenght = ngoals;
    goals.list = (Object *)calloc((size_t)(ngoals > 0 ? ngoals : 1), sizeof(Object));
    int gi = 0;
    for (int y = 0; y < gs.current_map.height; y++) {
        for (int x = 0; x < gs.current_map.width; x++) {
            if (gs.current_map.field[y][x] == TARGET) {
                goals.list[gi].x = x + 1;
                goals.list[gi].y = y + 1;
                goals.list[gi].body = TARGET;
                goals.list[gi].redraw = true;
                gi++;
            }
        }
    }

    /* Initial target evaluation via upstream logic */
    handle_boxes_on_target(gs.boxes, gs.goals);
    check_puzzle_solution(&gs);

    int moves = 0;
    int pushes = 0;
    int noop_moves = 0;
    int *prev_bx = (int *)calloc((size_t)(nboxes > 0 ? nboxes : 1), sizeof(int));
    int *prev_by = (int *)calloc((size_t)(nboxes > 0 ? nboxes : 1), sizeof(int));

    for (size_t i = 0; actions[i] != '\0'; i++) {
        char c = actions[i];
        int key = 0;
        if (c == 'U' || c == 'u') key = KEY_ARROW_UP;
        else if (c == 'D' || c == 'd') key = KEY_ARROW_DOWN;
        else if (c == 'L' || c == 'l') key = KEY_ARROW_LEFT;
        else if (c == 'R' || c == 'r') key = KEY_ARROW_RIGHT;
        else continue;

        int px0 = character.x, py0 = character.y;
        for (int b = 0; b < nboxes; b++) {
            prev_bx[b] = boxes.list[b].x;
            prev_by[b] = boxes.list[b].y;
        }

        /* Execute strictly through unmodified upstream simulation functions */
        move_character(&gs, gs.character, key);
        move_boxes(&gs, gs.boxes, gs.character, key);
        handle_boxes_on_target(gs.boxes, gs.goals);
        check_puzzle_solution(&gs);

        bool pushed = false;
        for (int b = 0; b < nboxes; b++) {
            if (boxes.list[b].x != prev_bx[b] || boxes.list[b].y != prev_by[b]) {
                pushed = true;
                break;
            }
        }
        bool moved = (character.x != px0 || character.y != py0);
        if (pushed) pushes++;
        if (!moved && !pushed) noop_moves++;
        moves++;
    }

    int boxes_on_goal = 0;
    for (int b = 0; b < nboxes; b++) {
        if (boxes.list[b].enable) boxes_on_goal++;
    }

    int (*sorted_boxes)[2] = (int (*)[2])calloc((size_t)(nboxes > 0 ? nboxes : 1), sizeof(int[2]));
    for (int b = 0; b < nboxes; b++) {
        sorted_boxes[b][0] = boxes.list[b].x;
        sorted_boxes[b][1] = boxes.list[b].y;
    }
    qsort(sorted_boxes, (size_t)nboxes, sizeof(int[2]), cmp_box_pos);

    /* Emit deterministic JSON */
    printf("{\"solved\":%s,\"moves\":%d,\"pushes\":%d,\"noop_moves\":%d,"
           "\"boxes_on_goal\":%d,\"total_boxes\":%d,"
           "\"width\":%d,\"height\":%d,"
           "\"player\":[%d,%d],\"boxes\":[",
           gs.win ? "true" : "false", moves, pushes, noop_moves,
           boxes_on_goal, nboxes, gs.current_map.width, gs.current_map.height,
           character.x, character.y);
    for (int b = 0; b < nboxes; b++) {
        if (b) printf(",");
        printf("[%d,%d]", sorted_boxes[b][0], sorted_boxes[b][1]);
    }
    printf("],\"state\":\"");
    /* Canonical final state serialization */
    for (int y = 0; y < gs.current_map.height; y++) {
        if (y) printf("|");
        for (int x = 0; x < gs.current_map.width; x++) {
            char ch = gs.current_map.field[y][x];
            bool is_goal = (ch == TARGET);
            bool is_box = false;
            for (int b = 0; b < nboxes; b++) {
                if (boxes.list[b].x == x + 1 && boxes.list[b].y == y + 1) {
                    is_box = true;
                    break;
                }
            }
            bool is_player = (character.x == x + 1 && character.y == y + 1);
            char out = (ch == WALL) ? '*' : (is_goal ? '?' : ' ');
            if (is_box) out = is_goal ? 'B' : '#';
            else if (is_player) out = is_goal ? 'P' : '@';
            putchar(out);
        }
    }
    printf("\"}\n");

    free(sorted_boxes);
    free(prev_bx);
    free(prev_by);
    free(boxes.list);
    free(goals.list);
    for (int y = 0; y < gs.current_map.height; y++) free(gs.current_map.field[y]);
    free(gs.current_map.field);
    return 0;
}
