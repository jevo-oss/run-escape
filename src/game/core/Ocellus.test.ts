import { existsSync } from "node:fs";

import {
    ARCHIVE_GATES,
    ARCHIVE_HEART_FLOOR,
    ARCHIVE_HEART_MIDDLE,
    ARCHIVE_HEART_SPAWN,
    OCELLUS_HITPOINTS,
} from "../content/archiveHeart";
import { getCharacter } from "../content/characters";
import { getMap, isCoopMap } from "../content/maps";
import {
    ARCHIVIST_ID,
    ASCENSION_CROSSBOWS,
    ASCENSION_CROSSBOWS_ID,
    OCELLUS_ID,
} from "../content/ocellus";
import { getPlayerStance } from "../content/stances";
import { emptyStats } from "../content/types";
import { getWeapon } from "../content/weapons";
import { getCollisionFlags } from "../scaperune/collision";
import { MAP_SQUARE_SIZE, createTileGrid, writeLocs, writeTerrain } from "../scaperune/format";
import {
    ARCHIVE_HEART,
    ARCHIVE_HEART_RECIPE,
    SOLID_LOCS,
    WALK_THROUGH,
    buildArchiveHeart,
} from "../scaperune/maps/archiveHeart";
import { BuildContext } from "../scaperune/recipe";
import { Sim, TICKS_PER_SECOND } from "./Sim";
import { createSave, isMapUnlocked } from "./save";
import { SOLID_FLAGS } from "./world/ArenaGrid";
import { makeGrid } from "./world/testGrid";

// Ocellus on the Archive's Heart, as far as it's built (docs/design/ocellus.md, 13: the hero and
// the crossbows, and the arena). On the real map, built without the cache as its own test does.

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

const O = ARCHIVE_HEART.origin;
const ROWS = (() => {
    const { grid } = buildArchiveHeart(context);
    const flags = getCollisionFlags(grid, context.locs);
    const size = ARCHIVE_HEART_RECIPE.squaresX * MAP_SQUARE_SIZE;
    const base = ARCHIVE_HEART_RECIPE.margin * MAP_SQUARE_SIZE;
    const rows: string[] = [];
    for (let row = 0; row < MAP_SQUARE_SIZE; row++) {
        const y = MAP_SQUARE_SIZE - 1 - row;
        let line = "";
        for (let x = 0; x < MAP_SQUARE_SIZE; x++) {
            line += flags[base + x + (base + y) * size] & SOLID_FLAGS ? "#" : ".";
        }
        rows.push(line);
    }
    return rows;
})();

function createSim(seed = 1): Sim {
    const map = getMap(OCELLUS_ID);
    return new Sim({
        grid: makeGrid(ROWS, O.x, O.y),
        mapId: OCELLUS_ID,
        characterId: ARCHIVIST_ID,
        metaStats: emptyStats(),
        seed,
        spawnX: map.spawn.x,
        spawnY: map.spawn.y,
    });
}

function run(sim: Sim, seconds: number, moveX = 0, moveY = 0): void {
    const ticks = Math.round(seconds * TICKS_PER_SECOND);
    for (let i = 0; i < ticks && !sim.runOver; i++) {
        sim.step(moveX, moveY);
    }
}

describe("the map", () => {
    test("is one fight, open from the start and solo, with the Archivist at the crossbows' top", () => {
        const map = getMap(OCELLUS_ID);
        expect(map.fight).toEqual({ character: ARCHIVIST_ID, weaponLevel: 5, solo: true });
        expect(isMapUnlocked(createSave(), OCELLUS_ID)).toBe(true);
        expect(isCoopMap(map)).toBe(false);
        expect(map.waves).toEqual([]);
        expect(map.events).toEqual([
            { at: 0, kind: "finalBoss", enemyId: OCELLUS_ID, hp: OCELLUS_HITPOINTS },
        ]);
        expect(map.spawn).toEqual(ARCHIVE_HEART_SPAWN);
        expect(map.floor).toBe(ARCHIVE_HEART_FLOOR);
        expect(map.hits?.throughArmor).toBe(true);
        expect(getWeapon(ASCENSION_CROSSBOWS_ID).levels).toHaveLength(5);
    });

    test("plays Artifacts of Old, and has Ascension ready for phase 3", () => {
        expect(getMap(OCELLUS_ID).music).toBe("Artifacts of Old");
        expect(existsSync("src/media/music/artifacts_of_old.ogg")).toBe(true);
        expect(existsSync("src/media/music/ascension.ogg")).toBe(true);
    });

    test("names the floor's parts as groups for the fight to act on", () => {
        const sim = createSim();
        const groups = sim.floor!.layout.groups;
        expect(groups.get("heart")).toHaveLength(25);
        for (const name of ["ne", "nw", "se", "sw"]) {
            expect(groups.get(`quadrant_${name}`)!.length).toBeGreaterThan(100);
            expect(groups.get(`island_${name}`)).toHaveLength(49);
        }
        for (const name of ["n", "e", "s", "w"]) {
            expect(groups.get(`seam_${name}`)).toHaveLength(21);
            expect(groups.get(`stones_${name}`)).toHaveLength(12);
        }
        expect(groups.get("bridge")).toHaveLength(27);
        // The gates' mouths are on the floor, the rim's walked to from the start
        for (const gate of ARCHIVE_GATES) {
            expect(sim.grid.isSolid(gate.rim.mouth.x, gate.rim.mouth.y)).toBe(false);
            expect(sim.grid.isSolid(gate.island.mouth.x, gate.island.mouth.y)).toBe(false);
        }
    });
});

describe("the Archivist", () => {
    test("is the fight's alone, in Guthix's vestments, a little faster", () => {
        const archivist = getCharacter(ARCHIVIST_ID);
        expect(archivist.only).toBe(OCELLUS_ID);
        expect(archivist.unlock).toBeUndefined();
        expect(archivist.startingWeapon).toBe(ASCENSION_CROSSBOWS_ID);
        expect(archivist.bonus).toEqual({ moveSpeed: 0.2 });
        expect(createSave().unlockedCharacters).not.toContain(ARCHIVIST_ID);
    });

    test("holds the crossbows as a pair, never offered on a level up", () => {
        const weapon = getWeapon(ASCENSION_CROSSBOWS_ID);
        expect(weapon.pickOnly).toBe(true);
        expect(weapon.levels.every((l) => l.objId === ASCENSION_CROSSBOWS.objId)).toBe(true);
        expect(weapon.levels.every((l) => l.projectileObjId === ASCENSION_CROSSBOWS.boltItem)).toBe(
            true,
        );
        expect(getPlayerStance(ASCENSION_CROSSBOWS.objId)).toMatchObject({
            idle: ASCENSION_CROSSBOWS.ready,
            run: ASCENSION_CROSSBOWS.run,
        });
    });

    test("fires left and right in turn at Ocellus, standing on the Heart", () => {
        const sim = createSim();
        expect(sim.weapons.map((w) => [w.def.id, w.level])).toEqual([[ASCENSION_CROSSBOWS_ID, 5]]);
        const seqs: number[] = [];
        let last = -1;
        for (let i = 0; i < 12 * TICKS_PER_SECOND && seqs.length < 4; i++) {
            sim.player.invulnerable = 100;
            sim.step(0, 0.6);
            if (sim.player.attackStart !== last && sim.player.attackSeq !== -1) {
                last = sim.player.attackStart;
                seqs.push(sim.player.attackSeq);
            }
        }
        const { fireLeft, fireRight } = ASCENSION_CROSSBOWS;
        expect(seqs).toEqual([fireLeft, fireRight, fireLeft, fireRight]);
        const boss = sim.enemies.find((e) => e.def.id === OCELLUS_ID)!;
        expect(boss.hp).toBeLessThan(boss.maxHp);
        // He keeps to the Heart
        expect(
            Math.hypot(boss.x - ARCHIVE_HEART_MIDDLE.x, boss.y - ARCHIVE_HEART_MIDDLE.y),
        ).toBeLessThan(1);
        run(sim, 1);
    });
});
