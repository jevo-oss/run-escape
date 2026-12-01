import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

import { GAME_CACHE_NAME } from "../../cache";
import { ARCHIVE_HEART_FLOOR } from "../../content/archiveHeart";
import { lintFloor } from "../../core/floorLint";
import { SOLID_FLAGS } from "../../core/world/ArenaGrid";
import { findReachable, getCollisionFlags } from "../collision";
import { MAP_SQUARE_SIZE, createTileGrid, writeLocs, writeTerrain } from "../format";
import { BuildContext, getRecipeArena } from "../recipe";
import {
    ARCHIVE_CHARS,
    ARCHIVE_HEART,
    ARCHIVE_HEART_BOSS_ARENA,
    ARCHIVE_HEART_RECIPE,
    GATE,
    SOLID_LOCS,
    WALK_THROUGH,
    buildArchiveHeart,
    countArchiveTiles,
} from "./archiveHeart";

// It builds without the cache, as the Owl's Court does: what blocks and how big it is is all the
// build asks, and the recipe's table says
const sizes = new Map(SOLID_LOCS.map(([id, sizeX, sizeY]) => [id, { sizeX, sizeY }]));
const walkThrough = new Set(WALK_THROUGH);
const emptySquare = (() => {
    const grid = createTileGrid(64, 64);
    return { terrain: writeTerrain(grid, 0, 0), locs: writeLocs(grid, 0, 0) };
})();
const context: BuildContext = {
    maps: { getTerrainData: () => emptySquare.terrain, getLocData: () => emptySquare.locs },
    locs: (id) => ({
        name: String(id),
        ...(sizes.get(id) ?? { sizeX: 1, sizeY: 1 }),
        clipType: walkThrough.has(id) ? 0 : 2,
        blocksProjectile: !walkThrough.has(id),
        drawn: true,
    }),
};

describe("the Archive's Heart", () => {
    const map = buildArchiveHeart(context);
    const { grid } = map;
    const size = ARCHIVE_HEART_RECIPE.squaresX * MAP_SQUARE_SIZE;
    const base = ARCHIVE_HEART_RECIPE.margin * MAP_SQUARE_SIZE;
    const flags = getCollisionFlags(grid, context.locs);
    const solid = (x: number, y: number) =>
        (flags[base + x + (base + y) * size] & SOLID_FLAGS) !== 0;
    const { start, middle, box, ascii, islands, gates, platform, heart, bridge } = ARCHIVE_HEART;
    const charAt = (x: number, y: number) => ascii[box.y1 - y]?.[x - box.x0] ?? ".";
    const reached = findReachable(
        flags,
        size,
        size,
        { x0: 0, y0: 0, x1: size - 1, y1: size - 1 },
        base + start.x,
        base + start.y,
    );
    const reachable = (x: number, y: number) => reached[base + x + (base + y) * size] === 1;

    it("lays its floor over the box, a row a string, mirrored east to west", () => {
        expect(ascii.length).toBe(box.y1 - box.y0 + 1);
        for (const row of ascii) {
            expect(row.length).toBe(box.x1 - box.x0 + 1);
        }
        // East and west mirror each other, but for what says which side it's on
        const side = (ch: string) =>
            ch
                .replace(/[acik]/, "q")
                .replace(/[bdjl]/, "q")
                .replace(/[ACIK]/, "Q")
                .replace(/[BDJL]/, "Q")
                .replace(/[WXYZ]/, "R");
        for (let y = box.y0; y <= box.y1; y++) {
            for (let dx = 0; dx <= middle.x - box.x0; dx++) {
                const west = side(charAt(middle.x - dx, y))
                    .replace(/[24]/, "s")
                    .replace(/[ew]/, "z");
                const east = side(charAt(middle.x + dx, y))
                    .replace(/[24]/, "s")
                    .replace(/[ew]/, "z");
                expect(`${middle.x - dx},${y} ${west}`).toBe(`${middle.x - dx},${y} ${east}`);
            }
        }
    });

    it("is an octagon 27 across with the Heart, the seams and their stones in it", () => {
        const counts = countArchiveTiles();
        expect(platform.x1 - platform.x0 + 1).toBe(27);
        expect(counts[ARCHIVE_CHARS.heart]).toBe(25);
        for (const s of ["n", "e", "s", "w"] as const) {
            // 3 wide from the Heart to the rim, two stones of 3 by 2 among them
            expect(counts[ARCHIVE_CHARS.seam[s]] + counts[ARCHIVE_CHARS.stone[s]]).toBe(3 * 11);
            expect(counts[ARCHIVE_CHARS.stone[s]]).toBe(12);
        }
        // The corners are cut off, the straight faces as long as the diagonal ones
        expect(charAt(platform.x0, platform.y0)).toBe(".");
        expect(charAt(platform.x0, middle.y)).not.toBe(".");
        expect(charAt(middle.x, platform.y1)).toBe(ARCHIVE_CHARS.seam.n);
        for (let x = heart.x0; x <= heart.x1; x++) {
            expect(charAt(x, heart.y0)).toBe(ARCHIVE_CHARS.heart);
        }
    });

    it("has four islands of 7 by 7, apart from the platform, with their scenery blocked", () => {
        for (const island of Object.values(islands)) {
            expect(island.x1 - island.x0 + 1).toBe(7);
            expect(island.y1 - island.y0 + 1).toBe(7);
            const mx = (island.x0 + island.x1) >> 1;
            const my = (island.y0 + island.y1) >> 1;
            expect(solid(mx, my)).toBe(false);
            // Not walked to from the start: only a gate's (to come) gets there
            expect(reachable(mx, my)).toBe(false);
        }
        const scenery = ascii.join("").replace(/[^IJKL]/g, "").length;
        // A brazier and two shelves of 3 each
        expect(scenery).toBe(4 * 7);
        for (let y = box.y0; y <= box.y1; y++) {
            for (let x = box.x0; x <= box.x1; x++) {
                if ("IJKL".includes(charAt(x, y))) {
                    expect(solid(x, y)).toBe(true);
                }
            }
        }
    });

    it("walks from the start up the bridge to the whole platform, and nowhere else", () => {
        expect(reachable(start.x, start.y)).toBe(true);
        for (let y = box.y0; y <= box.y1; y++) {
            for (let x = box.x0; x <= box.x1; x++) {
                const ch = charAt(x, y);
                const onFoot = ch !== "." && !/[ijklIJKL]/.test(ch);
                expect(`${x},${y} ${ch} ${reachable(x, y)}`).toBe(`${x},${y} ${ch} ${onFoot}`);
            }
        }
        expect(charAt(start.x, start.y)).toBe(ARCHIVE_CHARS.bridge);
        expect(bridge.y1 + 1).toBe(platform.y0);
    });

    it("pairs a gate on each diagonal face with one off its island, each with an open mouth", () => {
        expect(gates.map((g) => g.corner).sort()).toEqual(["ne", "nw", "se", "sw"]);
        for (const pair of gates) {
            for (const gate of [pair.rim, pair.island]) {
                expect(charAt(gate.x, gate.y)).toBe(".");
                expect(
                    grid.locs.some(
                        (l) => l.id === GATE && l.x === base + gate.x && l.y === base + gate.y,
                    ),
                ).toBe(true);
                expect(solid(gate.mouth.x, gate.mouth.y)).toBe(false);
            }
            expect(reachable(pair.rim.mouth.x, pair.rim.mouth.y)).toBe(true);
            expect(/[ijkl]/.test(charAt(pair.island.mouth.x, pair.island.mouth.y))).toBe(true);
        }
    });

    it("stands where the map says, its boss arena the platform", () => {
        const arena = getRecipeArena(ARCHIVE_HEART_RECIPE);
        expect(ARCHIVE_HEART.origin).toEqual({ x: arena.baseX, y: arena.baseY });
        expect(ARCHIVE_HEART_BOSS_ARENA).toEqual({
            baseX: arena.baseX + platform.x0,
            baseY: arena.baseY + platform.y0,
            size: 27,
        });
    });

    it("passes the floor's checks but for its islands, and fits a phone at rest", () => {
        const lint = lintFloor(ARCHIVE_HEART_FLOOR, {
            x: start.x - box.x0,
            y: start.y - box.y0,
        });
        // The islands are reached by their gates, which the floor's checks don't know
        expect(lint.warnings.filter((w) => !/pieces|can't be reached/.test(w))).toEqual([]);
        expect(lint.warnings.join(" ")).toContain("5 pieces");
        expect(lint.triangles.rest).toBeLessThan(69000);
    });
});

describe.skipIf(!existsSync(`caches/${GAME_CACHE_NAME}`))("the Archive's Heart's loc table", () => {
    it("matches the cache", async () => {
        const { stdout } = await promisify(execFile)(
            process.execPath,
            ["--import", "tsx", "scripts/scaperune/check-solid-locs.ts"],
            { encoding: "utf8", timeout: 120000 },
        );
        expect(stdout).toContain("The Archive's Heart's loc table matches the cache");
    }, 130000);
});
